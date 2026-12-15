import { wholeBooking } from "@/lib/wholeRupees.mjs";
import { resolveLedgerClassification } from "@/lib/resolveLedgerClassification";
import { preventDuplicateBookingPayment } from "@/lib/preventDuplicateBookingPayment";
export async function allocateLedgerPayment(tx, {
    customerId,
    branchId,
    amount,
    preferredBookingId = null,
    receivingId,
    allocatedById,
    pendingPaymentId = null,
    branchAllocations = null
}) {
    const cents = Math.round(Number(amount) * 100);

    if (!Number.isSafeInteger(cents) || cents <= 0) {
        throw new Error("Invalid ledger payment amount");
    }

    if (!Number.isInteger(branchId) || branchId <= 0) {
        throw new Error("Invalid payment branch");
    }

    if (![receivingId, allocatedById].every(
        id => Number.isInteger(id) && id > 0
    )) {
        throw new Error("Missing payment allocation reference");
    }

    const receipt = await tx.receiving.findUnique({
        where: { id: receivingId }
    });

    if (!receipt ||
        receipt.voidedAt ||
        receipt.customerId !== customerId ||
        receipt.branchId !== branchId ||
        Math.round(Number(receipt.amount) * 100) !== cents) {
        throw new Error("Invalid allocation receipt");
    }

    const existing = await tx.ledgerpaymentallocation.count({
        where: { receivingId }
    });

    if (existing > 0) {
        throw new Error("Payment has already been allocated");
    }

    const budgets = new Map();

    for (const allocation of branchAllocations || [{
        owningBranchId: branchId,
        amount
    }]) {
        const owningBranchId = Number(allocation.owningBranchId);
        const allocatedCents = Math.round(Number(allocation.amount) * 100);

        if (![1, 2].includes(owningBranchId) ||
            !Number.isSafeInteger(allocatedCents) ||
            allocatedCents <= 0) {
            throw new Error("Invalid branch payment allocation");
        }

        budgets.set(
            owningBranchId,
            (budgets.get(owningBranchId) || 0) + allocatedCents
        );
    }

    if (Array.from(budgets.values()).reduce(
        (sum, value) => sum + value, 0
    ) !== cents) {
        throw new Error("Branch allocations do not match receipt");
    }

    const bookings = await tx.booking.findMany({
        where: {
            branchId: { in: Array.from(budgets.keys()) },
            isConfirmed: true,
            remainingAmount: { gt: 0 },
            status: { notIn: ["CANCELLED", "RETURNED"] },
            OR: [
                { billingCustomerId: customerId },
                { billingCustomerId: null, customerId }
            ]
        },
        orderBy: [
            { bookingDate: "asc" },
            { id: "asc" }
        ]
    });

    if (bookings.length > 0) {
        await preventDuplicateBookingPayment(
            tx,
            bookings.map(booking => booking.id)
        );
    }

    if (preferredBookingId) {
        const index = bookings.findIndex(
            b => b.id === Number(preferredBookingId)
        );

        if (index === -1) {
            throw new Error("Selected booking is not eligible for payment");
        }

        bookings.unshift(bookings.splice(index, 1)[0]);
    }

    let remaining = cents;
    const allocations = [];

    for (const booking of bookings) {
        if (remaining <= 0) break;

        const outstanding = Math.round(
            Number(booking.remainingAmount) * 100
        );

        const branchBudget = budgets.get(booking.branchId) || 0;
        const available = Math.min(remaining, outstanding, branchBudget);
        // Fractional legacy credit stays on its account instead of being lost.
        const applied = wholeBooking(booking.id) ? available - available % 100 : available;

        if (applied <= 0) continue;

        const newRemaining = (outstanding - applied) / 100;

        const pendingItems = await tx.booking_item.findMany({
            where: {
                bookingId: booking.id,
                NOT: { itemStatus: "DELIVERED" }
            },
            select: {
                quantity: true,
                returnedQuantity: true
            }
        });

        const undelivered = pendingItems.filter(
            item => item.quantity.gt(item.returnedQuantity)
        ).length;

        const classification = await resolveLedgerClassification(
            tx, booking, applied / 100, receivingId
        );

        const changed = await tx.booking.updateMany({
            where: {
                id: booking.id,
                branchId: booking.branchId,
                isConfirmed: true,
                customerId: booking.customerId,
                billingCustomerId: booking.billingCustomerId,
                remainingAmount: booking.remainingAmount,
                advanceAmount: booking.advanceAmount,
                transferredAmount: booking.transferredAmount,
                status: booking.status
            },
            data: {
                advanceAmount: { increment: applied / 100 },
                remainingAmount: newRemaining,
                billStatus: newRemaining === 0
                    ? "Clear"
                    : "Partially Pending",
                status: newRemaining === 0 && undelivered === 0
                    ? "PAID"
                    : booking.status
            }
        });

        if (changed.count !== 1) {
            throw new Error("Booking balance changed. Please retry.");
        }

        await tx.ledgerpaymentallocation.create({
            data: {
                receivingId,
                bookingId: booking.id,
                bookingNumber: booking.bookingNumber,
                customerId,
                branchId: booking.branchId,
                amount: applied / 100,
                ...classification,
                balanceBefore: outstanding / 100,
                balanceAfter: newRemaining,
                allocatedById,
                pendingPaymentId
            }
        });

        allocations.push({
            bookingId: booking.id,
            bookingNumber: booking.bookingNumber,
            branchId: booking.branchId,
            amount: applied / 100,
            remainingAmount: newRemaining
        });

        budgets.set(
            booking.branchId,
            branchBudget - applied
        );

        remaining -= applied;
    }

    await tx.receiving.update({
        where: { id: receivingId },
        data: { classificationVersion: 1 }
    });

    return {
        allocatedAmount: (cents - remaining) / 100,
        unallocatedAmount: remaining / 100,
        allocations
    };
}
