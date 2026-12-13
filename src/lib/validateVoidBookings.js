import { verifyReturnPayments } from "@/lib/verifyReturnPayments";
import { Prisma } from "@prisma/client";
import { protectReturnedBooking } from "@/lib/protectReturnedBooking";

export async function validateVoidBookings(tx, verified) {
    const { receipt, bookingAllocations, branchAllocations } = verified;
    const D = Prisma.Decimal;
    const amounts = new Map();

    const pending = await tx.pendingpayment.count({
        where: {
            customerId: receipt.customerId,
            status: "PENDING"
        }
    });

    if (pending > 0) {
        throw new Error("Resolve pending cashier approvals first.");
    }

    for (const allocation of branchAllocations) {
        if (allocation.customerId !== receipt.customerId ||
            allocation.receivingBranchId !== receipt.branchId ||
            !allocation.amount.gt(0)) {
            throw new Error("Invalid branch allocation.");
        }

        if (allocation.owningBranchId !== receipt.branchId) {
            throw new Error(
                "Cross-branch payment requires accounting review."
            );
        }
    }

    for (const allocation of bookingAllocations) {
        if (allocation.customerId !== receipt.customerId ||
            allocation.branchId !== receipt.branchId ||
            !allocation.amount.gt(0)) {
            throw new Error("Invalid booking allocation.");
        }

        amounts.set(
            allocation.bookingId,
            (amounts.get(allocation.bookingId) || new D(0))
                .plus(allocation.amount)
        );
    }

    if (receipt.bookingId && !bookingAllocations.length) {
        if (receipt.source === "Ledger") {
            throw new Error("Missing ledger payment allocations.");
        }

        amounts.set(receipt.bookingId, receipt.amount);
    }

    if (receipt.bookingId && bookingAllocations.length &&
        receipt.source !== "Ledger") {
        throw new Error("Ambiguous booking payment references.");
    }

    const ids = [...amounts.keys()].sort((a, b) => a - b);

    if (ids.length) {
        await protectReturnedBooking(tx, ids);
    }

    const bookings = [];

    for (const id of ids) {
        const booking = await tx.booking.findUnique({
            where: { id },
            include: { items: true }
        });

        const amount = amounts.get(id);

        if (!booking ||
            !booking.isConfirmed ||
            booking.branchId !== receipt.branchId ||
            (booking.billingCustomerId || booking.customerId)
                !== receipt.customerId ||
            booking.transferredAmount.gt(0) ||
            ["CANCELLED", "RETURNED"].includes(booking.status)) {
            throw new Error("Booking requires accounting review.");
        }

        if (booking.advanceAmount.lt(amount) ||
            !booking.advanceAmount.plus(booking.remainingAmount)
                .eq(booking.totalAmount)) {
            throw new Error("Booking payment does not reconcile.");
        }

        const paymentHistory = await verifyReturnPayments(
            tx, booking, {
                allowZeroBillingTransferVoid: true
            }
        );

        if (!paymentHistory.netPaid.eq(booking.advanceAmount)) {
            throw new Error(
                "Booking contains excess or unreconciled payments."
            );
        }

        if (paymentHistory.netPaid.lt(amount)) {
            throw new Error(
                "Void amount exceeds verified booking payments."
            );
        }

        const revisedAdvance = booking.advanceAmount.minus(amount);
        const revisedRemaining = booking.remainingAmount.plus(amount);

        bookings.push({
            booking,
            amount,
            revisedAdvance,
            revisedRemaining
        });
    }

    return bookings;
}
