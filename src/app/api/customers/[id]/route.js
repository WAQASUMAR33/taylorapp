import {
    setCustomerOpeningBalance,
    setCustomerCurrentBalance,
    setCustomerUnidentifiedBalance
} from "@/lib/customerOpeningBalance";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

export async function GET(req, { params }) {
    try {
        const { id } = await params;
        if (!id) {
            return NextResponse.json(
                { error: "Customer ID is required" },
                { status: 400 }
            );
        }
        const customer = await prisma.customer.findUnique({
            where: { id: parseInt(id) },
            select: {
                id: true,
                code: true,
                name: true,
                phone: true,
                email: true,
                address: true,
                balance: true,
                measurementNo: true,
                branchId: true,
                branch: true,
            }
        });
        if (!customer) {
            return NextResponse.json(
                { error: "Customer not found" },
                { status: 404 }
            );
        }
        return NextResponse.json(customer);
    } catch (error) {
        console.error("Failed to fetch customer:", error);
        return NextResponse.json(
            { error: "Failed to fetch customer: " + error.message },
            { status: 500 }
        );
    }
}

export async function DELETE(req, { params }) {
    try {
        const { id } = await params;

        if (!id) {
            return NextResponse.json(
                { error: "Customer ID is required" },
                { status: 400 }
            );
        }

        const { searchParams } = new URL(req.url);
        const cascade = searchParams.get("cascade") === "true";

        const protectedAccount = await prisma.customer.findUnique({
            where: { id: parseInt(id) },
            select: { code: true }
        });

        if (protectedAccount?.code === "SYS-VOID-ADJ") {
            return NextResponse.json(
                { error: "System adjustment account cannot be deleted." },
                { status: 403 }
            );
        }


        const voidHistory = await prisma.receivingvoid.findFirst({
            where: { customerId: parseInt(id) },
            select: { id: true }
        });

        const voidLedger = await prisma.ledgerentry.findFirst({
            where: {
                customerId: parseInt(id),
                receivingVoidId: { not: null }
            },
            select: { id: true }
        });

        if (voidHistory || voidLedger) {
            return NextResponse.json(
                { error: "Customer has protected void accounting history." },
                { status: 409 }
            );
        }

        if (cascade) {
            await prisma.$transaction(async (tx) => {
                const customerIdInt = parseInt(id);

                // 1. Delete stitching options mapping for booking items
                // Get all bookings for this customer
                const bookings = await tx.booking.findMany({
                    where: { customerId: customerIdInt },
                    select: { id: true }
                });
                const bookingIds = bookings.map(b => b.id);

                if (bookingIds.length > 0) {
                    // Delete booking item stitching options
                    await tx.booking_item_stitching_option.deleteMany({
                        where: {
                            bookingItem: {
                                bookingId: { in: bookingIds }
                            }
                        }
                    });
                    // Delete booking items
                    await tx.booking_item.deleteMany({
                        where: { bookingId: { in: bookingIds } }
                    });
                    // Delete booking staff
                    await tx.booking_staff.deleteMany({
                        where: { bookingId: { in: bookingIds } }
                    });
                }

                // Delete measurements
                await tx.measurement.deleteMany({ where: { customerId: customerIdInt } });

                // Delete ledger entries
                await tx.ledgerentry.deleteMany({ where: { customerId: customerIdInt } });

                // Delete bookings
                await tx.booking.deleteMany({ where: { customerId: customerIdInt } });

                // Delete bills (this will also delete bill items if schema has Cascade)
                await tx.bill.deleteMany({ where: { customerId: customerIdInt } });

                // Delete orders
                await tx.order.deleteMany({ where: { customerId: customerIdInt } });

                // Delete purchases where customer is the supplier
                await tx.purchase.deleteMany({ where: { supplierId: customerIdInt } });

                // Finally delete the customer
                await tx.customer.delete({
                    where: { id: customerIdInt },
                });
            });

            return NextResponse.json({ message: "Customer and all related records deleted successfully" });
        }

        // Check for related records that prevent deletion
        const customer = await prisma.customer.findUnique({
            where: { id: parseInt(id) },
            include: {
                _count: {
                    select: {
                        bookings: true,
                        measurements: true,
                        ledgerEntries: true,
                        orders: true,
                        bill: true,
                        purchases: true,
                    }
                }
            }
        });

        if (!customer) {
            return NextResponse.json({ error: "Customer not found" }, { status: 404 });
        }

        const counts = customer._count;
        const dependencies = [];
        if (counts.bookings > 0) dependencies.push(`${counts.bookings} booking(s)`);
        if (counts.measurements > 0) dependencies.push(`${counts.measurements} measurement(s)`);
        if (counts.ledgerEntries > 0) dependencies.push(`${counts.ledgerEntries} ledger entry(entries)`);
        if (counts.orders > 0) dependencies.push(`${counts.orders} order(s)`);
        if (counts.bill > 0) dependencies.push(`${counts.bill} bill(s)`);
        if (counts.purchases > 0) dependencies.push(`${counts.purchases} purchase(s)`);

        if (dependencies.length > 0) {
            return NextResponse.json(
                { error: `Cannot delete customer who has existing: ${dependencies.join(", ")}` },
                { status: 400 }
            );
        }

        await prisma.customer.delete({
            where: { id: parseInt(id) },
        });

        return NextResponse.json({ message: "Customer deleted successfully" });
    } catch (error) {
        console.error("Failed to delete customer:", error);
        return NextResponse.json(
            { error: "Failed to delete customer" },
            { status: 500 }
        );
    }
}

export async function PUT(req, { params }) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.id) {
            return NextResponse.json(
                { error: "Authentication required" },
                { status: 401 }
            );
        }
        const isAdmin = String(session?.user?.role || "").trim().toUpperCase() === "ADMIN" || Boolean(session?.user?.isAdmin);

        const { id } = await params;
        const body = await req.json();
        const { name, fatherName, measurementNo, phone, email, address, notes, code, accountCategoryId, balance, image, measurementMode } = body;

        if (!name) {
            return NextResponse.json(
                { error: "Name is required" },
                { status: 400 }
            );
        }

        // Check if category is a tailor or cutter
        let isStaffCategory = false;
        if (accountCategoryId) {
            const cat = await prisma.accountCategory.findUnique({
                where: { id: parseInt(accountCategoryId) },
                select: { name: true }
            });
            const catName = cat?.name?.toLowerCase() || "";
            if (catName.includes("tailor") || catName.includes("cutter")) {
                isStaffCategory = true;
            }
        }

        let trimmedMeasurementNo = measurementNo ? measurementNo.trim() : null;

        if (isStaffCategory) {
            trimmedMeasurementNo = null;
        } else if (measurementMode === "auto") {
            const maxResult = await prisma.$queryRawUnsafe(`
                SELECT MAX(CAST(c.measurementNo AS UNSIGNED)) AS maxNo 
                FROM customer c
                LEFT JOIN accountcategory ac ON c.accountCategoryId = ac.id
                WHERE c.measurementNo IS NOT NULL 
                  AND c.measurementNo REGEXP '^[0-9]+$' 
                  AND CAST(c.measurementNo AS UNSIGNED) < 1000000000
                  AND (ac.name IS NULL OR (LOWER(ac.name) NOT LIKE '%tailor%' AND LOWER(ac.name) NOT LIKE '%cutter%'))
            `);
            let nextNum = (maxResult[0]?.maxNo != null ? Number(maxResult[0].maxNo) : 0) + 1;
            while (await prisma.customer.findFirst({
                where: {
                    measurementNo: String(nextNum),
                    id: { not: parseInt(id) },
                },
                select: { id: true },
            })) {
                nextNum++;
            }
            trimmedMeasurementNo = String(nextNum);
        } else if (trimmedMeasurementNo) {
            const existingMeasurementNo = await prisma.customer.findFirst({
                where: {
                    measurementNo: trimmedMeasurementNo,
                    id: { not: parseInt(id) },
                }
            });
            if (existingMeasurementNo) {
                return NextResponse.json(
                    { error: `M# ${trimmedMeasurementNo} is already assigned to customer '${existingMeasurementNo.name}', please use another number` },
                    { status: 400 }
                );
            }
        }

        const updatedCustomer = await prisma.$transaction(async (tx) => {
            const existingCustomer = await tx.customer.findUnique({
                where: { id: parseInt(id) }
            });

            if (!existingCustomer) {
                throw new Error("Customer not found");
            }

            if (
                existingCustomer.code === "SYS-VOID-ADJ" ||
                String(code || "").trim().toUpperCase() === "SYS-VOID-ADJ"
            ) {
                throw new Error(
                    "System adjustment account cannot be modified."
                );
            }

            if (existingCustomer.accountCategoryId === 364) {
                if (Number(accountCategoryId) !== 364) {
                    throw new Error(
                        "Customer account category cannot be changed directly"
                    );
                }

                const openingBalances = body.openingBalances;
                const currentBalances = body.currentBalances;

                if (body.unidentifiedAdjustment !== undefined) {
                    if (!isAdmin) {
                        throw new Error("Only admin can edit unidentified balance");
                    }

                    if (Object.keys(currentBalances || {}).length ||
                        Object.keys(openingBalances || {}).length) {
                        throw new Error("Save unidentified balance separately");
                    }

                    await setCustomerUnidentifiedBalance(tx, {
                        customerId: existingCustomer.id,
                        value: body.unidentifiedAdjustment.value,
                        expectedBalance: body.unidentifiedAdjustment.expectedBalance,
                        actorId: Number(session.user.id),
                        reason: body.unidentifiedReason
                    });
                }

                if (currentBalances !== undefined) {
                    if (!isAdmin) {
                        throw new Error("Only admin can edit current balances");
                    }

                    if (!currentBalances ||
                        typeof currentBalances !== "object" ||
                        Array.isArray(currentBalances)) {
                        throw new Error("Invalid current balances");
                    }

                    if (Object.keys(currentBalances).length &&
                        Object.keys(openingBalances || {}).length) {
                        throw new Error("Save opening and current balance changes separately");
                    }

                    for (const [key, change] of Object.entries(currentBalances)) {
                        if (!["1", "2"].includes(key) ||
                            !change || change.expectedBalance == null) {
                            throw new Error("Invalid current balance adjustment");
                        }

                        await setCustomerCurrentBalance(tx, {
                            customerId: existingCustomer.id,
                            branchId: Number(key),
                            value: change.value,
                            expectedBalance: change.expectedBalance,
                            actorId: Number(session.user.id),
                            reason: body.currentBalanceReason
                        });
                    }
                }

                if (openingBalances !== undefined) {
                    if (!isAdmin) {
                        throw new Error(
                            "Only admin can edit opening balances"
                        );
                    }

                    if (!openingBalances ||
                        typeof openingBalances !== "object" ||
                        Array.isArray(openingBalances)) {
                        throw new Error("Invalid opening balances");
                    }

                    for (const [key, value] of Object.entries(openingBalances)) {
                        if (!["1", "2"].includes(key)) {
                            throw new Error("Invalid branch");
                        }

                        await setCustomerOpeningBalance(tx, {
                            customerId: existingCustomer.id,
                            branchId: Number(key),
                            value,
                            actorId: Number(session.user.id),
                            reason: body.openingBalanceReason
                        });
                    }
                }

                return await tx.customer.update({
                    where: { id: existingCustomer.id },
                    data: {
                        name,
                        fatherName,
                        measurementNo: trimmedMeasurementNo,
                        phone,
                        email,
                        address,
                        notes,
                        code,
                        ...(image !== undefined && {
                            image: image || null
                        })
                    },
                    include: {
                        accountCategory: true
                    }
                });
            }

            if (Number(accountCategoryId) === 364) {
                throw new Error(
                    "Account conversion requires administrator review"
                );
            }

            const currentBalance = parseFloat(existingCustomer.balance);
            // Only admin account can edit/adjust customer balance
            const newBalance = (isAdmin && balance !== undefined && balance !== null && balance !== "")
                ? parseFloat(balance)
                : currentBalance;
            const adjustment = newBalance - currentBalance;

            if (isAdmin && adjustment !== 0) {
                await tx.ledgerentry.create({
                    data: {
                        customerId: parseInt(id),
                        type: adjustment > 0 ? "DEBIT" : "CREDIT",
                        amount: Math.abs(adjustment),
                        description: "Balance Adjustment",
                        entryDate: new Date(),
                    }
                });
            }

            return await tx.customer.update({
                where: { id: parseInt(id) },
                data: {
                    name,
                    fatherName,
                    measurementNo: trimmedMeasurementNo,
                    phone,
                    email,
                    address,
                    notes,
                    code,
                    balance: newBalance,
                    accountCategoryId: accountCategoryId ? parseInt(accountCategoryId) : null,
                    ...(image !== undefined && { image: image || null }),
                },
                include: {
                    accountCategory: true
                }
            });
        }, {
            isolationLevel: "Serializable",
            timeout: 25000
        });

        return NextResponse.json(updatedCustomer);
    } catch (error) {
        console.error("Failed to update customer:", error);
        return NextResponse.json(
            { error: "Failed to update customer" },
            { status: 500 }
        );
    }
}
