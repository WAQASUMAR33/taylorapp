import { validateWalkInReturn } from "@/lib/walkInCustomer";
import { verifyReturnPayments } from "@/lib/verifyReturnPayments";
import { decimalAmount } from "@/lib/saleReturnAccounting.mjs";
import { preventDuplicateBookingPayment } from "@/lib/preventDuplicateBookingPayment";

export async function validateLinkedSaleReturn(tx, {
    bookingId,
    customerId,
    branchId,
    items
}) {
    const id = Number(bookingId);

    if (!Number.isSafeInteger(id) || id <= 0) {
        throw new Error("Invalid original booking");
    }

    if (!Array.isArray(items) || items.length === 0) {
        throw new Error("Select products or stitching to cancel");
    }

    await tx.$queryRaw`
        SELECT id FROM booking
        WHERE id = ${id}
        FOR UPDATE
    `;

    const booking = await tx.booking.findUnique({
        where: { id },
        include: { items: true }
    });

    if (!booking ||
        !booking.isConfirmed ||
        !booking.stockApplied ||
        ["CANCELLED", "RETURNED"].includes(booking.status)) {
        throw new Error("Booking is not eligible for return");
    }

    if (Number(booking.branchId) !== Number(branchId)) {
        throw new Error("Return must be processed in the original branch");
    }

    const billingId = booking.billingCustomerId ||
        booking.customerId;

    if (![booking.customerId, billingId].includes(
        Number(customerId)
    )) {
        throw new Error("Customer does not match original booking");
    }

    if (Number(booking.transferredAmount || 0) !== 0) {
        throw new Error("Transferred booking requires accounting review");
    }

    await preventDuplicateBookingPayment(tx, [id]);

    await verifyReturnPayments(tx, booking);
    const walkIn = await validateWalkInReturn(tx, booking);


    const pendingLedger = await tx.pendingpayment.findFirst({
        where: {
            customerId: billingId,
            status: "PENDING"
        },
        select: { id: true }
    });

    if (pendingLedger) {
        throw new Error(
            `Resolve pending payment #${pendingLedger.id} before return`
        );
    }

    // Legacy returns have no original booking reference.
    // Do not risk restoring the same stock twice.
    const historicalReturn = await tx.sale_return.findFirst({
        where: {
            bookingId: null,
            customerId: {
                in: [...new Set([booking.customerId, billingId])]
            },
            returnDate: {
                gte: booking.bookingDate
            },
            items: {
                some: {
                    productId: {
                        in: booking.items
                            .filter(i => i.productId)
                            .map(i => i.productId)
                    }
                }
            }
        },
        select: { returnNumber: true }
    });

    if (historicalReturn) {
        throw new Error(
            `Previous unlinked return ${historicalReturn.returnNumber} requires review`
        );
    }

    const seen = new Set();
    const validatedItems = [];

    for (const requested of items) {
        const itemId = Number(requested.bookingItemId);

        if (seen.has(itemId)) {
            throw new Error("Duplicate return item");
        }

        seen.add(itemId);

        const original = booking.items.find(
            item => item.id === itemId
        );

        if (!original) {
            throw new Error("Invalid original booking item");
        }

        if (!original.productId &&
            original.itemStatus === "DELIVERED") {
            throw new Error(
                "Delivered stitching cannot be cancelled through this form"
            );
        }

        const quantity = decimalAmount(
            requested.quantity, "return quantity"
        );

        if (!original.productId &&
            !quantity.isInteger()) {
            throw new Error(
                "Stitching cancellation requires a whole suit quantity"
            );
        }

        const available = original.quantity.minus(
            original.returnedQuantity
        );

        if (quantity.lte(0) || quantity.gt(available)) {
            throw new Error("Return exceeds available quantity");
        }

        validatedItems.push({
            original,
            bookingItemId: original.id,
            productId: original.productId,
            quantity,
            costPrice: original.productId ? original.costPrice : null
        });
    }

    return {
        booking,
        billingId,
        walkIn,
        items: validatedItems
    };
}
