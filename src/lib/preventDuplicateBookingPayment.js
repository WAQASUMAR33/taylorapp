export async function preventDuplicateBookingPayment(tx, bookingIds) {
    const selected = new Set(bookingIds.map(Number));

    const pending = await tx.pendingpayment.findMany({
        where: {
            status: "PENDING",
            source: {
                in: ["BOOKING_PAY", "CHECKOUT", "DELIVERY", "SALE_RETURN"]
            }
        },
        select: {
            id: true,
            bookingId: true,
            payload: true
        }
    });

    for (const payment of pending) {
        const allocations = Array.isArray(payment.payload?.allocations)
            ? payment.payload.allocations : [];

        const deliveries = Array.isArray(payment.payload?.deliveries)
            ? payment.payload.deliveries : [];

        const affected = [
            payment.bookingId,
            ...allocations.map(a => a.bookingId),
            ...deliveries.map(d => d.bookingId)
        ];

        if (affected.some(id => selected.has(Number(id)))) {
            throw new Error(
                `Verification #${payment.id} is already pending for a selected booking. Please ask the cashier to resolve it before submitting again.`
            );
        }
    }
}
