import { Prisma } from "@prisma/client";

export function parseOpeningBalance(value) {
    const text = String(value ?? "").trim();

    if (!/^-?\d{1,8}(\.\d{1,2})?$/.test(text)) {
        throw new Error("Invalid opening balance");
    }

    return new Prisma.Decimal(text);
}

export async function setCustomerOpeningBalance(tx, {
    customerId,
    branchId,
    value,
    actorId,
    reason
}) {
    const next = parseOpeningBalance(value);

    if (![1, 2].includes(branchId)) {
        throw new Error("Invalid branch");
    }

    if (!Number.isInteger(actorId) || actorId <= 0) {
        throw new Error("Invalid administrator");
    }

    if (typeof reason !== "string" || !reason.trim()) {
        throw new Error("Adjustment reason is required");
    }

    const actor = await tx.user.findUnique({
        where: { id: actorId },
        select: { role: true }
    });

    if (actor?.role !== "ADMIN") {
        throw new Error("Administrator access required");
    }

    const customer = await tx.customer.findUnique({
        where: { id: customerId },
        select: { accountCategoryId: true }
    });

    if (customer?.accountCategoryId !== 364) {
        throw new Error("Not an eligible customer account");
    }

    const row = await tx.customerbranchbalance.findUnique({
        where: {
            customerId_branchId: { customerId, branchId }
        }
    });

    if (!row) {
        throw new Error("Branch balance record missing");
    }

    if (!row.openingBalanceKnown) {
        throw new Error(
            "Historical opening balance requires verification first"
        );
    }

    const previous = new Prisma.Decimal(row.openingBalance);
    const adjustment = next.minus(previous);

    if (adjustment.isZero()) {
        return { adjustment: "0.00" };
    }

    const entry = await tx.ledgerentry.create({
        data: {
            customerId,
            branchId,
            type: adjustment.gt(0) ? "DEBIT" : "CREDIT",
            amount: adjustment.abs(),
            description: "Opening Balance Adjustment",
            entryDate: new Date()
        }
    });

    await tx.customerbranchbalance.update({
        where: { id: row.id },
        data: {
            openingBalance: next,
            balance: { increment: adjustment }
        }
    });

    await tx.customer.update({
        where: { id: customerId },
        data: {
            balance: { increment: adjustment }
        }
    });

    await tx.customeropeningbalancehistory.create({
        data: {
            customerId,
            branchId,
            previousOpeningBalance: previous,
            newOpeningBalance: next,
            adjustmentAmount: adjustment,
            ledgerEntryId: entry.id,
            reason: reason.trim(),
            changedById: actorId
        }
    });

    return {
        adjustment: adjustment.toFixed(2)
    };
}
