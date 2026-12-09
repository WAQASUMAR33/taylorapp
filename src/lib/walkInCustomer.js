const WALK_IN_CODES = new Set([
    "CUST-4455",
    "CUST-7200"
]);

export function isWalkInCustomer(customer) {
    return WALK_IN_CODES.has(
        String(customer?.code || "").trim().toUpperCase()
    );
}

export async function validateWalkInReturn(tx, booking) {
    const billingId = booking.billingCustomerId ||
        booking.customerId;

    const customers = await tx.customer.findMany({
        where: {
            id: {
                in: [...new Set([
                    booking.customerId,
                    billingId
                ].filter(Boolean))]
            }
        },
        select: { id: true, code: true }
    });

    if (!customers.some(isWalkInCustomer)) return false;

    if (billingId !== booking.customerId) {
        throw new Error("Walk-in billing transfer requires review");
    }

    if (booking.items.some(i => i.productId == null)) {
        throw new Error("Walk-in stitching booking requires review");
    }

    if (!booking.remainingAmount.isZero() ||
        !booking.advanceAmount.eq(booking.totalAmount)) {
        throw new Error("Walk-in payment incomplete or inconsistent");
    }

    return true;
}

export function enforceWalkInRefund(walkIn, calculation) {
    if (walkIn && (
        !calculation.cashRefund.eq(calculation.maximumRefund) ||
        !calculation.customerCredit.isZero()
    )) {
        throw new Error("Walk-in returns require full eligible refund");
    }
}
