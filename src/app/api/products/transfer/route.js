import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkPermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";

export async function GET(req) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { searchParams } = new URL(req.url);
        const productId = searchParams.get("productId");
        const branchId = searchParams.get("branchId");
        const limitParam = searchParams.get("limit") || "100";
        const limit = Math.min(Math.max(parseInt(limitParam) || 50, 1), 500);

        const where = {};
        if (productId) {
            where.productId = parseInt(productId);
        }
        if (branchId && branchId !== "ALL") {
            const bId = parseInt(branchId);
            where.OR = [
                { fromBranchId: bId },
                { toBranchId: bId }
            ];
        }

        const transfers = await prisma.stock_transfer.findMany({
            where,
            include: {
                product: { select: { id: true, name: true, sku: true } },
                fromBranch: { select: { id: true, name: true, code: true } },
                toBranch: { select: { id: true, name: true, code: true } },
                user: { select: { id: true, fullName: true } }
            },
            orderBy: { createdAt: "desc" },
            take: limit
        });

        const formatted = transfers.map(st => ({
            id: st.id,
            productId: st.productId,
            fromBranchId: st.fromBranchId,
            toBranchId: st.toBranchId,
            quantity: st.quantity.toString(),
            notes: st.notes,
            userId: st.userId,
            createdAt: st.createdAt.toISOString(),
            productName: st.product?.name,
            productSku: st.product?.sku,
            fromBranchName: st.fromBranch?.name,
            fromBranchCode: st.fromBranch?.code,
            toBranchName: st.toBranch?.name,
            toBranchCode: st.toBranch?.code,
            userName: st.user?.fullName
        }));

        return NextResponse.json(formatted);
    } catch (error) {
        console.error("Failed to fetch stock transfers:", error);
        return NextResponse.json(
            { error: error.message || "Failed to fetch stock transfers" },
            { status: 500 }
        );
    }
}

export async function POST(req) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        if (!checkPermission(session, "products", "edit")) {
            return NextResponse.json(
                { error: "Permission Denied: You do not have permission to transfer stock" },
                { status: 403 }
            );
        }

        const body = await req.json();
        const { productId, fromBranchId, toBranchId, quantity, notes } = body;

        if (!productId) {
            return NextResponse.json({ error: "Product is required" }, { status: 400 });
        }

        const pId = parseInt(productId);
        const fromId = parseInt(fromBranchId);
        const toId = parseInt(toBranchId);
        const transferQty = parseFloat(quantity);

        if (!fromId || !toId) {
            return NextResponse.json({ error: "Both source (From) and destination (To) branch stores are required" }, { status: 400 });
        }

        if (fromId === toId) {
            return NextResponse.json({ error: "Source and destination branch stores cannot be the same" }, { status: 400 });
        }

        if (isNaN(transferQty) || transferQty <= 0) {
            return NextResponse.json({ error: "Transfer quantity must be greater than 0" }, { status: 400 });
        }

        const result = await prisma.$transaction(async (tx) => {
            // Lock product before reading stock balances.
            await tx.$queryRaw`SELECT id FROM product WHERE id = ${pId} FOR UPDATE`;

            // 1. Fetch product with existing branchStocks
            const product = await tx.product.findUnique({
                where: { id: pId },
                include: {
                    branchStocks: {
                        include: { branch: true }
                    }
                }
            });

            if (!product) {
                throw new Error("Product not found");
            }

            // 2. Fetch both branches
            const [fromBranch, toBranch] = await Promise.all([
                tx.branch.findUnique({ where: { id: fromId } }),
                tx.branch.findUnique({ where: { id: toId } })
            ]);

            if (!fromBranch) {
                throw new Error("Source branch not found");
            }
            if (!toBranch) {
                throw new Error("Destination branch not found");
            }

            // 3. Determine available stock at fromBranch
            const fromStockRecord = product.branchStocks?.find(bs => bs.branchId === fromId);
            let currentFromQty = fromStockRecord ? parseFloat(fromStockRecord.quantity || 0) : 0;

            // Handle legacy product with quantity on product model if branchStocks is not yet seeded
            if ((!product.branchStocks || product.branchStocks.length === 0) && fromId === 1) {
                currentFromQty = parseFloat(product.quantity || 0);
            }

            if (currentFromQty < transferQty) {
                throw new Error(`Insufficient stock in "${fromBranch.name}". Available: ${currentFromQty} units, Requested: ${transferQty} units.`);
            }

            // 4. Determine current stock at toBranch
            const toStockRecord = product.branchStocks?.find(bs => bs.branchId === toId);
            let currentToQty = toStockRecord ? parseFloat(toStockRecord.quantity || 0) : 0;

            const newFromQty = Math.max(0, currentFromQty - transferQty);
            const newToQty = currentToQty + transferQty;

            // 5. Update / Upsert source branch stock
            const updatedFromStock = await tx.branch_product_stock.upsert({
                where: {
                    branchId_productId: {
                        branchId: fromId,
                        productId: pId
                    }
                },
                create: {
                    branchId: fromId,
                    productId: pId,
                    quantity: newFromQty
                },
                update: {
                    quantity: newFromQty
                }
            });

            // 6. Update / Upsert destination branch stock
            const updatedToStock = await tx.branch_product_stock.upsert({
                where: {
                    branchId_productId: {
                        branchId: toId,
                        productId: pId
                    }
                },
                create: {
                    branchId: toId,
                    productId: pId,
                    quantity: newToQty
                },
                update: {
                    quantity: newToQty
                }
            });

            // 7. Recalculate total product network quantity
            const allBranchStocks = await tx.branch_product_stock.findMany({
                where: { productId: pId }
            });

            const totalQuantity = allBranchStocks.reduce(
                (sum, bs) => sum + parseFloat(bs.quantity || 0),
                0
            );

            const updatedProduct = await tx.product.update({
                where: { id: pId },
                data: {
                    quantity: totalQuantity
                },
                include: {
                    category: true,
                    branchStocks: {
                        include: {
                            branch: {
                                select: { id: true, name: true, code: true, isActive: true }
                            }
                        }
                    }
                }
            });

            // 8. Record stock movements for audit history
            const unitCost = product.costPrice ? parseFloat(product.costPrice) : null;
            const userId = session?.user?.id ? parseInt(session.user.id) : null;

            // Create linked transfer record
            const stockTransfer = await tx.stock_transfer.create({
                data: {
                    productId: pId,
                    fromBranchId: fromId,
                    toBranchId: toId,
                    quantity: transferQty,
                    notes: notes ? notes.trim() : null,
                    userId
                }
            });

            // OUT from source
            await tx.stockmovement.create({
                data: {
                    productId: pId,
                    branchId: fromId,
                    type: "OUT",
                    quantity: stockTransfer.quantity,
                    stockTransferId: stockTransfer.id,
                    movementReason: "TRANSFER_OUT",
                    previousQuantity: currentFromQty,
                    remainingQuantity: updatedFromStock.quantity,
                    unitCost,
                    notes: `Transfer OUT to ${toBranch.name}${notes ? ` (${notes})` : ""}`,
                    userId
                }
            });

            // IN to destination
            await tx.stockmovement.create({
                data: {
                    productId: pId,
                    branchId: toId,
                    type: "IN",
                    quantity: stockTransfer.quantity,
                    stockTransferId: stockTransfer.id,
                    movementReason: "TRANSFER_IN",
                    previousQuantity: currentToQty,
                    remainingQuantity: updatedToStock.quantity,
                    unitCost,
                    notes: `Transfer IN from ${fromBranch.name}${notes ? ` (${notes})` : ""}`,
                    userId
                }
            });

            return updatedProduct;
        });

        return NextResponse.json({
            success: true,
            message: `Successfully transferred ${transferQty} units of "${result.name}"`,
            product: result
        });
    } catch (error) {
        console.error("Stock transfer error:", error);
        return NextResponse.json(
            { error: error.message || "Failed to transfer stock" },
            { status: 400 }
        );
    }
}
