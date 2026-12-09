import { adjustCustomerBranchBalance } from "@/lib/customerBranchAccounting";
export async function applyVerifiedBalanceTransfer(tx, {
    customerId,
    targetCustomerId,
    branchId,
    allocations,
    note = ""
}) {
    if (![customerId, targetCustomerId, branchId].every(
        id => Number.isInteger(id) && id > 0
    ) || customerId === targetCustomerId) {
        throw new Error("Invalid transfer accounts or branch");
    }

    if (!Array.isArray(allocations) || !allocations.length) {
        throw new Error("Missing transfer allocations");
    }

    const ids = allocations.map(a => Number(a.bookingId));

    if (ids.some(id => !Number.isInteger(id) || id <= 0) ||
        new Set(ids).size !== ids.length) {
        throw new Error("Invalid or duplicate booking selection");
    }

    const source = await tx.customer.findUnique({
        where: { id: customerId }
    });

    const target = await tx.customer.findUnique({
        where: { id: targetCustomerId }
    });

    if (!source || !target || target.isActive === false) {
        throw new Error("Invalid or inactive customer account");
    }

    for (const account of [source, target]) {
        if (account.name === "Cash Account" ||
            account.name.startsWith("Bank Account")) {
            throw new Error("Cannot transfer debt to or from system accounts");
        }
    }

    const entryDate = new Date();
    let totalCents = 0;
    const updatedBookings = [];

    for (const allocation of allocations) {
        const amount = Number(allocation.amount);
        const cents = Math.round(amount * 100);

        if (!Number.isFinite(amount) || cents <= 0 ||
            amount > 99999999.99 ||
            Math.abs(amount * 100 - cents) > 0.00001) {
            throw new Error("Invalid transfer amount");
        }

        const booking = await tx.booking.findUnique({
            where: { id: Number(allocation.bookingId) }
        });

        if (!booking || !booking.isConfirmed ||
            booking.branchId !== branchId ||
            (booking.billingCustomerId || booking.customerId) !== customerId ||
            ["CANCELLED", "RETURNED"].includes(booking.status)) {
            throw new Error("Booking is no longer eligible for transfer");
        }

        const remainingCents =
            Math.round(Number(booking.remainingAmount) * 100);

        if (cents > remainingCents) {
            throw new Error("Outstanding balance changed. Review the transfer.");
        }

        const fullTransfer = cents === remainingCents;

        if (Boolean(allocation.changeBillingAccount) !== fullTransfer) {
            throw new Error("Outstanding balance changed. Deny and resubmit the transfer.");
        }

        const reference = booking.bookingNumber || booking.id;
        const suffix = note ? ` - ${note}` : "";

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

        const updateData = fullTransfer
            ? {
                billingCustomerId: targetCustomerId
            }
            : {
                remainingAmount: (remainingCents - cents) / 100,
                transferredAmount: {
                    increment: cents / 100
                },
                billStatus: "Partially Pending"
            };

        if (undelivered === 0) {
            updateData.status = "TRANSFERRED_TO_LEDGER";
        }

        const changed = await tx.booking.updateMany({
            where: {
                id: booking.id,
                isConfirmed: true,
                branchId,
                remainingAmount: booking.remainingAmount,
                advanceAmount: booking.advanceAmount,
                transferredAmount: booking.transferredAmount,
                billingCustomerId: booking.billingCustomerId,
                status: booking.status
            },
            data: updateData
        });

        if (changed.count !== 1) {
            throw new Error("Booking changed during transfer");
        }

        await tx.ledgerentry.create({
            data: {
                customerId,
                type: "CREDIT",
                amount: cents / 100,
                description: `Booking #${reference} balance transferred to ${target.name}${suffix}`,
                bookingId: booking.id,
                branchId,
                entryDate
            }
        });

        await tx.ledgerentry.create({
            data: {
                customerId: targetCustomerId,
                type: "DEBIT",
                amount: cents / 100,
                description: `Booking #${reference} balance transferred from ${source.name}${suffix}`,
                bookingId: booking.id,
                branchId,
                entryDate
            }
        });

        totalCents += cents;

        updatedBookings.push({
            bookingId: booking.id,
            bookingNumber: reference,
            transferredAmount: cents / 100,
            billingAccountChanged: fullTransfer
        });
    }

    const transferredAmount = totalCents / 100;

    const actualDebtCents = Math.round(
        Number(source.balance) * 100
    );

    if (!Number.isSafeInteger(actualDebtCents) ||
        totalCents > actualDebtCents) {
        throw new Error(
            "Transfer exceeds actual customer outstanding balance. Deny and resubmit the transfer."
        );
    }

    const sourceUpdated = await tx.customer.updateMany({
        where: {
            id: customerId,
            balance: { gte: transferredAmount }
        },
        data: {
            balance: { decrement: transferredAmount }
        }
    });

    if (sourceUpdated.count !== 1) {
        throw new Error(
            "Customer balance changed. Review the transfer."
        );
    }

    await tx.customer.update({
        where: { id: targetCustomerId },
        data: { balance: { increment: transferredAmount } }
    });

    await adjustCustomerBranchBalance(tx, {
        customerId,
        branchId,
        adjustment: (-transferredAmount).toFixed(2)
    });

    await adjustCustomerBranchBalance(tx, {
        customerId: targetCustomerId,
        branchId,
        adjustment: transferredAmount.toFixed(2)
    });

    return {
        transferredAmount,
        sourceCustomerName: source.name,
        targetCustomerName: target.name,
        updatedBookings
    };
}
