import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkPermission } from "@/lib/permissions";
import { getScopedBranchId } from "@/lib/branchScope";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

function bookingReference(notes) {
    return notes?.match(
        /^Booking (?:Order|Update Reversal|Update): (.+)$/
    )?.[1] || null;
}

function returnReference(notes) {
    return notes?.match(/^Sale Return: (.+)$/)?.[1] || null;
}

function movementReason(row) {
    if (row.movementReason) return row.movementReason;

    const notes = row.notes || "";

    if (notes.startsWith("Booking Order:")) return "BOOKING_SALE";
    if (notes.startsWith("Booking Update Reversal:")) return "BOOKING_EDIT_REVERSAL";
    if (notes.startsWith("Booking Update:")) return "BOOKING_EDIT";
    if (notes.startsWith("Sale Return:")) return "SALE_RETURN";
    if (notes.startsWith("Transfer OUT")) return "TRANSFER_OUT";
    if (notes.startsWith("Transfer IN")) return "TRANSFER_IN";
    if (notes.startsWith("Initial branch")) return "INITIAL_STOCK";
    if (notes.startsWith("Purchase Invoice:")) return "PURCHASE";
    if (notes.startsWith("Purchase Deletion Reversal:")) return "PURCHASE_REVERSAL";

    return "OTHER";
}

const unique = values => [...new Set(
    values.filter(v => v !== null && v !== undefined)
)];

export async function GET(req, { params }) {
    try {
        const session = await getServerSession(authOptions);

        if (!session?.user) {
            return NextResponse.json(
                { error: "Authentication required" },
                { status: 401 }
            );
        }

        if (!checkPermission(session, "products", "view")) {
            return NextResponse.json(
                { error: "Permission denied" },
                { status: 403 }
            );
        }

        const canViewCustomers = checkPermission(session, "customers", "view");
        const scopedBranch = getScopedBranchId(session);

        if (scopedBranch !== null && scopedBranch <= 0) {
            return NextResponse.json(
                { error: "No authorized branch assigned" },
                { status: 403 }
            );
        }

        const { id } = await params;
        const productId = Number(id);

        if (!Number.isSafeInteger(productId) || productId <= 0) {
            return NextResponse.json(
                { error: "Invalid product ID" },
                { status: 400 }
            );
        }

        const url = new URL(req.url);

        const page = Number(url.searchParams.get("page") || 0);
        const requestedBranch = url.searchParams.get("branchId");

        if (!Number.isSafeInteger(page) || page < 0 || page > 100000) {
            return NextResponse.json(
                { error: "Invalid page" },
                { status: 400 }
            );
        }

        const where = { productId };

        if (scopedBranch !== null) {
            where.branchId = scopedBranch;
        } else if (requestedBranch && requestedBranch !== "ALL") {
            const branchId = Number(requestedBranch);

            if (!Number.isSafeInteger(branchId) || branchId <= 0) {
                return NextResponse.json(
                    { error: "Invalid branch" },
                    { status: 400 }
                );
            }

            where.branchId = branchId;
        }

        const product = await prisma.product.findUnique({
            where: { id: productId },
            select: { id: true, name: true, sku: true }
        });

        if (!product) {
            return NextResponse.json(
                { error: "Product not found" },
                { status: 404 }
            );
        }

        const [total, rows] = await prisma.$transaction([
            prisma.stockmovement.count({ where }),
            prisma.stockmovement.findMany({
                where,
                orderBy: [
                    { movedAt: "desc" },
                    { id: "desc" }
                ],
                skip: page * PAGE_SIZE,
                take: PAGE_SIZE,
                select: {
                    id: true,
                    productId: true,
                    branchId: true,
                    userId: true,
                    type: true,
                    quantity: true,
                    notes: true,
                    movedAt: true,
                    customerId: true,
                    bookingId: true,
                    saleReturnId: true,
                    stockTransferId: true,
                    movementReason: true,
                    previousQuantity: true,
                    remainingQuantity: true,
                    branch: {
                        select: { id: true, name: true, code: true }
                    }
                }
            })
        ]);

        // Resolve older records using their original references.
        const bookingIds = unique(rows.map(r => r.bookingId));
        const bookingNumbers = unique(
            rows.filter(r => !r.bookingId)
                .map(r => bookingReference(r.notes))
        );

        const returnIds = unique(rows.map(r => r.saleReturnId));
        const returnNumbers = unique(
            rows.filter(r => !r.saleReturnId)
                .map(r => returnReference(r.notes))
        );

        const userIds = unique(rows.map(r => r.userId));

        const sourceScope = scopedBranch === null
            ? {}
            : { branchId: scopedBranch };

        const [bookings, returns, users] = await Promise.all([
            bookingIds.length || bookingNumbers.length
                ? prisma.booking.findMany({
                    where: {
                        ...sourceScope,
                        OR: [
                            { id: { in: bookingIds } },
                            { bookingNumber: { in: bookingNumbers } }
                        ]
                    },
                    select: {
                        id: true,
                        bookingNumber: true,
                        customerId: true,
                        branchId: true
                    }
                })
                : [],

            returnIds.length || returnNumbers.length
                ? prisma.sale_return.findMany({
                    where: {
                        ...sourceScope,
                        OR: [
                            { id: { in: returnIds } },
                            { returnNumber: { in: returnNumbers } }
                        ]
                    },
                    select: {
                        id: true,
                        returnNumber: true,
                        customerId: true,
                        branchId: true
                    }
                })
                : [],

            userIds.length
                ? prisma.user.findMany({
                    where: { id: { in: userIds } },
                    select: { id: true, fullName: true }
                })
                : []
        ]);

        const bookingsById = new Map(bookings.map(b => [b.id, b]));
        const bookingsByNumber = new Map(
            bookings.map(b => [b.bookingNumber, b])
        );

        const returnsById = new Map(returns.map(r => [r.id, r]));
        const returnsByNumber = new Map(
            returns.map(r => [r.returnNumber, r])
        );

        const usersById = new Map(users.map(u => [u.id, u.fullName]));

        const linkedRows = rows.map(row => {
            const booking = row.bookingId
                ? bookingsById.get(row.bookingId)
                : bookingsByNumber.get(bookingReference(row.notes));

            const saleReturn = row.saleReturnId
                ? returnsById.get(row.saleReturnId)
                : returnsByNumber.get(returnReference(row.notes));

            const source = booking || saleReturn;

            const customerId = !canViewCustomers
                ? null
                : scopedBranch === null
                    ? row.customerId ?? source?.customerId ?? null
                    : source?.customerId ?? null;

            return { row, booking, saleReturn, customerId };
        });

        const customerIds = unique(
            linkedRows.map(r => r.customerId)
        );

        const customers = customerIds.length
            ? await prisma.customer.findMany({
                where: { id: { in: customerIds } },
                select: {
                    id: true,
                    name: true,
                    fatherName: true,
                    measurementNo: true,
                    address: true
                }
            })
            : [];

        const customersById = new Map(
            customers.map(c => [c.id, c])
        );

        const movements = linkedRows.map(
            ({ row, booking, saleReturn, customerId }) => ({
                id: row.id,
                productId: row.productId,
                date: row.movedAt,
                branchId: row.branchId,
                branchName: row.branch?.name || null,
                branchCode: row.branch?.code || null,
                quantityScope: row.branchId ? "BRANCH" : "GLOBAL",
                type: row.type,
                reason: movementReason(row),
                quantity: row.quantity.toString(),
                previousQuantity: row.previousQuantity?.toString() ?? null,
                remainingQuantity: row.remainingQuantity?.toString() ?? null,
                description: row.notes,
                bookingNumber: booking?.bookingNumber || null,
                returnNumber: saleReturn?.returnNumber || null,
                stockTransferId: row.stockTransferId,
                customer: customersById.get(customerId) || null,
                performedBy: usersById.get(row.userId) || null
            })
        );

        return NextResponse.json({
            product,
            movements,
            total,
            page,
            pageSize: PAGE_SIZE,
            hasMore: (page + 1) * PAGE_SIZE < total
        }, {
            headers: { "Cache-Control": "private, no-store" }
        });

    } catch (error) {
        console.error("Product history failed:", error);

        return NextResponse.json(
            { error: "Failed to load product history" },
            { status: 500 }
        );
    }
}
