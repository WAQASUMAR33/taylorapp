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

    if (reason.trim().length > 150) {
        throw new Error("Reason must not exceed 150 characters");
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
        await tx.customerbranchbalance.update({
            where: { id: row.id },
            data: {
                openingBalance: next,
                openingBalanceKnown: true
            }
        });

        await tx.customeropeningbalancehistory.create({
            data: {
                customerId,
                branchId,
                previousOpeningBalance: null,
                newOpeningBalance: next,
                adjustmentAmount: new Prisma.Decimal(0),
                ledgerEntryId: null,
                reason: reason.trim(),
                changedById: actorId
            }
        });

        return { adjustment: "0.00", verified: true };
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
            description: `Opening Balance Adjustment - ${reason.trim()}`,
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


export async function setCustomerCurrentBalance(tx, {
    customerId, branchId, value, expectedBalance, actorId, reason
}) {
    const next = parseOpeningBalance(value);
    const expected = new Prisma.Decimal(expectedBalance);

    if (![1, 2].includes(branchId)) {
        throw new Error("Invalid branch");
    }

    if (typeof reason !== "string" ||
        !reason.trim() || reason.trim().length > 150) {
        throw new Error("Adjustment reason required (maximum 150 characters)");
    }

    const actor = await tx.user.findUnique({
        where: { id: actorId },
        select: { role: true }
    });

    if (actor?.role !== "ADMIN") {
        throw new Error("Administrator access required");
    }

    const customer = await tx.customer.findUnique({
        where: { id: customerId }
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

    const previous = new Prisma.Decimal(row.balance);

    if (!previous.equals(expected)) {
        throw new Error("Balance changed. Refresh customer and try again.");
    }

    const adjustment = next.minus(previous);

    if (adjustment.isZero()) return;

    if (adjustment.abs().gt("99999999.99")) {
        throw new Error("Adjustment exceeds ledger amount limit");
    }

    const totalBefore = new Prisma.Decimal(customer.balance);
    const totalAfter = totalBefore.plus(adjustment);

    const entry = await tx.ledgerentry.create({
        data: {
            customerId,
            branchId,
            type: adjustment.gt(0) ? "DEBIT" : "CREDIT",
            amount: adjustment.abs(),
            description: `Current Balance Adjustment - ${reason.trim()}`,
            entryDate: new Date()
        }
    });

    await tx.customerbranchbalance.update({
        where: { id: row.id },
        data: { balance: { increment: adjustment } }
    });

    await tx.customer.update({
        where: { id: customerId },
        data: { balance: { increment: adjustment } }
    });

    await tx.customercurrentbalancehistory.create({
        data: {
            customerId,
            branchId,
            previousBalance: totalBefore,
            newBalance: totalAfter,
            previousBranchBalance: previous,
            newBranchBalance: next,
            adjustmentAmount: adjustment,
            ledgerEntryId: entry.id,
            reason: reason.trim(),
            changedById: actorId
        }
    });
}


export async function setCustomerUnidentifiedBalance(tx, {
    customerId, value, expectedBalance, actorId, reason
}) {
    const next = parseOpeningBalance(value);
    const expected = parseOpeningBalance(expectedBalance);

    if (typeof reason !== "string" ||
        !reason.trim() || reason.trim().length > 150) {
        throw new Error("Adjustment reason required");
    }

    const actor = await tx.user.findUnique({
        where: { id: actorId },
        select: { role: true }
    });

    if (actor?.role !== "ADMIN") {
        throw new Error("Administrator access required");
    }

    const customer = await tx.customer.findUnique({
        where: { id: customerId }
    });

    if (customer?.accountCategoryId !== 364) {
        throw new Error("Not an eligible customer account");
    }

    const legacy = await tx.customerbalancelegacy.findUnique({
        where: { customerId }
    });

    if (!legacy || !legacy.unassignedBalance.isZero()) {
        throw new Error("Unassigned branch balance requires review");
    }

    const previous = legacy.ledgerDifference;

    if (!previous.equals(expected)) {
        throw new Error("Balance changed. Refresh and try again.");
    }

    if (next.equals(previous)) return;

    if (next.abs().gt(previous.abs()) ||
        (!next.isZero() && next.isNegative() !== previous.isNegative())) {
        throw new Error("Correction cannot increase or reverse the historical discrepancy");
    }

    const branches = await tx.customerbranchbalance.findMany({
        where: { customerId }
    });

    const branchTotal = branches.reduce(
        (sum, row) => sum.plus(row.balance),
        new Prisma.Decimal(0)
    );

    const before = new Prisma.Decimal(customer.balance);

    if (!before.minus(branchTotal).equals(previous)) {
        throw new Error("Historical balance requires reconciliation");
    }

    const ledger = await tx.ledgerentry.groupBy({
        by: ["type"],
        where: { customerId },
        _sum: { amount: true }
    });

    const ledgerTotal = ledger.reduce((sum, row) => {
        if (row.type === "DEBIT") return sum.plus(row._sum.amount || 0);
        if (row.type === "CREDIT") return sum.minus(row._sum.amount || 0);
        throw new Error("Unexpected ledger entry type");
    }, new Prisma.Decimal(0));

    if (!before.minus(ledgerTotal).equals(previous)) {
        throw new Error("Live ledger difference does not match historical difference");
    }

    const adjustment = next.minus(previous);
    const after = before.plus(adjustment);

    await tx.customerbalancelegacy.update({
        where: { customerId },
        data: { ledgerDifference: next }
    });

    await tx.customer.update({
        where: { id: customerId },
        data: { balance: after }
    });

    await tx.$executeRaw`
        INSERT INTO customerunidentifiedbalancehistory
        (customerId, previousBalance, newBalance,
         previousTotal, newTotal, adjustmentAmount,
         reason, changedById, createdAt)
        VALUES
        (${customerId}, ${previous}, ${next},
         ${before}, ${after}, ${adjustment},
         ${reason.trim()}, ${actorId}, NOW(3))
    `;
}
