import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

export async function POST(req) {
    try {
        const session = await getServerSession(authOptions);

        if (!session?.user?.id) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 }
            );
        }

        const isAdmin = session.user.role === "ADMIN";

        if (!isAdmin && session.user.role !== "CASHIER") {
            return NextResponse.json(
                { error: "Only cashier or admin can deny bookings" },
                { status: 403 }
            );
        }

        const body = await req.json();
        const bookingId = Number(body.bookingId);
        const reason = String(body.reason || "").trim();

        if (!Number.isSafeInteger(bookingId) ||
            bookingId <= 0 ||
            !reason ||
            reason.length > 1000) {
            return NextResponse.json(
                { error: "Valid booking ID and denial reason required" },
                { status: 400 }
            );
        }

        const result = await prisma.$transaction(async (tx) => {
            const booking = await tx.booking.findUnique({
                where: { id: bookingId },
                include: { items: true, customer: true }
            });

            if (!booking) {
                throw new Error("BOOKING_NOT_FOUND");
            }

            if (!isAdmin && (
                !Number(session.user.branchId) ||
                Number(session.user.branchId) !== booking.branchId
            )) {
                throw new Error("BRANCH_DENIED");
            }

            if (booking.isConfirmed) {
                throw new Error("ALREADY_CONFIRMED");
            }

            if (booking.status !== "PENDING" ||
                booking.items.some(i => i.itemStatus === "DELIVERED")) {
                throw new Error("BOOKING_STATUS_REVIEW");
            }

            const ledgerCount = await tx.ledgerentry.count({
                where: { bookingId }
            });

            const receiptCount = await tx.receiving.count({
                where: { bookingId }
            });

            const paymentCount = await tx.pendingpayment.count({
                where: { bookingId }
            });

            const relatedPayments = await tx.$queryRaw`
                SELECT id FROM pendingpayment
                WHERE payload IS NOT NULL
                AND (
                    JSON_SEARCH(payload, 'one',
                        ${String(bookingId)}, NULL,
                        '$.allocations[*].bookingId',
                        '$.deliveries[*].bookingId'
                    ) IS NOT NULL
                    OR JSON_CONTAINS(
                        JSON_EXTRACT(payload, '$.allocations[*].bookingId'),
                        ${String(bookingId)}
                    )
                    OR JSON_CONTAINS(
                        JSON_EXTRACT(payload, '$.deliveries[*].bookingId'),
                        ${String(bookingId)}
                    )
                )
            `;

            if (ledgerCount || receiptCount ||
                paymentCount || relatedPayments.length) {
                throw new Error("RELATED_TRANSACTIONS_EXIST");
            }

            const movements = await tx.stockmovement.findMany({
                where: {
                    notes: {
                        in: [
                            `Booking Order: ${booking.bookingNumber}`,
                            `Booking Update: ${booking.bookingNumber}`,
                            `Booking Update Reversal: ${booking.bookingNumber}`
                        ]
                    }
                }
            });

            if (booking.stockApplied) {
                const totals = new Map();
                const branchTotals = new Map();

                for (const m of movements) {
                    if (!["IN", "OUT"].includes(m.type)) {
                        throw new Error("STOCK_REVIEW_REQUIRED");
                    }

                    const quantity = Number(m.quantity);
                    const delta = m.type === "OUT"
                        ? quantity : -quantity;

                    totals.set(
                        m.productId,
                        (totals.get(m.productId) || 0) + delta
                    );

                    if (m.branchId) {
                        const key = `${m.branchId}:${m.productId}`;

                        branchTotals.set(
                            key,
                            (branchTotals.get(key) || 0) + delta
                        );
                    }
                }

                const expected = new Map();

                for (const item of booking.items) {
                    if (!item.productId) continue;

                    expected.set(
                        item.productId,
                        (expected.get(item.productId) || 0)
                        + Number(item.quantity)
                    );
                }

                for (const productId of new Set([
                    ...expected.keys(),
                    ...totals.keys()
                ])) {
                    if (Math.abs(
                        (expected.get(productId) || 0) -
                        (totals.get(productId) || 0)
                    ) > 0.00001) {
                        throw new Error("STOCK_REVIEW_REQUIRED");
                    }
                }

                for (const [productId, quantity] of totals) {
                    if (!quantity) continue;

                    await tx.product.update({
                        where: { id: productId },
                        data: {
                            quantity: { increment: quantity }
                        }
                    });
                }

                for (const [key, quantity] of branchTotals) {
                    if (!quantity) continue;

                    const [branchId, productId] =
                        key.split(":").map(Number);

                    await tx.branch_product_stock.update({
                        where: {
                            branchId_productId: {
                                branchId,
                                productId
                            }
                        },
                        data: {
                            quantity: { increment: quantity }
                        }
                    });
                }

                await tx.stockmovement.deleteMany({
                    where: {
                        id: { in: movements.map(m => m.id) }
                    }
                });
            } else if (movements.length) {
                throw new Error("STOCK_REVIEW_REQUIRED");
            }

            const originalCreator = movements.find(
                m => m.userId &&
                m.notes === `Booking Order: ${booking.bookingNumber}`
            );

            await tx.bookingdenial.create({
                data: {
                    bookingId: booking.id,
                    bookingNumber: booking.bookingNumber,
                    branchId: booking.branchId,
                    customerId: booking.customerId,
                    customerName: booking.customer?.name || null,
                    submittedById: booking.createdById
                        || originalCreator?.userId || null,
                    deniedById: Number(session.user.id),
                    totalAmount: booking.totalAmount,
                    advanceAmount: booking.advanceAmount,
                    denialReason: reason,
                    submittedAt: booking.createdAt
                }
            });

            await tx.booking.delete({
                where: { id: bookingId }
            });

            return {
                success: true,
                message: "Booking denied successfully",
                bookingNumber: booking.bookingNumber
            };
        }, {
            isolationLevel: "Serializable",
            timeout: 20000
        });

        return NextResponse.json(result);

    } catch (error) {
        console.error("Booking denial failed:", error);

        const messages = {
            BOOKING_NOT_FOUND: "Booking not found",
            BOOKING_STATUS_REVIEW:
                "Booking status requires administrator review.",
            BRANCH_DENIED: "Booking belongs to another branch",
            ALREADY_CONFIRMED: "Confirmed bookings cannot be denied",
            RELATED_TRANSACTIONS_EXIST:
                "Related transactions exist. Administrator review required.",
            STOCK_REVIEW_REQUIRED:
                "Stock records require administrator review."
        };

        return NextResponse.json(
            {
                error: messages[error.message]
                    || "Failed to deny booking"
            },
            { status: messages[error.message] ? 409 : 500 }
        );
    }
}
