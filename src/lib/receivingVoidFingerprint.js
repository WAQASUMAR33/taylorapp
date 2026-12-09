import { createHash } from "node:crypto";

export function receivingVoidFingerprint(
    verified,
    affected,
    voidType
) {
    const { receipt } = verified;

    const sorted = rows => [...rows].sort(
        (a, b) => a.id - b.id
    );

    const snapshot = {
        voidType,
        receiptId: receipt.id,
        receiptUpdatedAt: receipt.updatedAt,
        amount: String(receipt.amount),
        customerId: receipt.customerId,
        customerBalance: String(receipt.customer.balance),
        customerUpdatedAt: receipt.customer.updatedAt,
        branchId: receipt.branchId,
        paymentMode: receipt.paymentMode,
        bankId: receipt.bankId,

        ledgerEntries: sorted(receipt.ledgerEntries).map(e => ({
            id: e.id,
            customerId: e.customerId,
            type: e.type,
            amount: String(e.amount),
            branchId: e.branchId,
            bookingId: e.bookingId
        })),

        bookingAllocations: sorted(
            verified.bookingAllocations
        ),

        branchAllocations: sorted(
            verified.branchAllocations
        ),

        bookings: affected.map(({ booking, amount }) => ({
            id: booking.id,
            updatedAt: booking.updatedAt,
            status: booking.status,
            total: String(booking.totalAmount),
            advance: String(booking.advanceAmount),
            remaining: String(booking.remainingAmount),
            allocation: String(amount)
        })).sort((a, b) => a.id - b.id)
    };

    return createHash("sha256")
        .update(JSON.stringify(snapshot))
        .digest("hex");
}
