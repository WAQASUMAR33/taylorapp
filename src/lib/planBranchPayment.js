import { Prisma } from "@prisma/client";

export async function planBranchPayment(tx, {
    customerId,
    receivingBranchId,
    amount
}) {
    customerId = Number(customerId);
    receivingBranchId = Number(receivingBranchId);

    if (!Number.isInteger(customerId) || customerId <= 0) {
        throw new Error("Invalid customer");
    }

    if (![1, 2].includes(receivingBranchId)) {
        throw new Error("Invalid receiving branch");
    }

    const total = new Prisma.Decimal(amount);

    if (!total.isFinite() || total.lte(0) ||
        total.decimalPlaces() > 2) {
        throw new Error("Invalid payment amount");
    }

    const customer = await tx.customer.findUnique({
        where: { id: customerId },
        select: { accountCategoryId: true }
    });

    if (!customer) {
        throw new Error("Customer not found");
    }

    if (customer.accountCategoryId !== 364) {
        return [{
            owningBranchId: receivingBranchId,
            amount: total.toFixed(2)
        }];
    }

    const rows = await tx.customerbranchbalance.findMany({
        where: { customerId }
    });

    const balances = new Map(
        rows.map(row => [
            row.branchId,
            new Prisma.Decimal(row.balance)
        ])
    );

    if (!balances.has(1) || !balances.has(2)) {
        throw new Error("Customer branch balances unavailable");
    }

    const otherBranchId = receivingBranchId === 1 ? 2 : 1;
    const grouped = new Map();
    let remaining = total;

    for (const branchId of [receivingBranchId, otherBranchId]) {
        const outstanding = Prisma.Decimal.max(
            balances.get(branchId), 0
        );

        const applied = Prisma.Decimal.min(
            remaining, outstanding
        );

        if (applied.gt(0)) {
            grouped.set(branchId, applied);
            remaining = remaining.minus(applied);
        }
    }

    if (remaining.gt(0)) {
        grouped.set(
            receivingBranchId,
            (grouped.get(receivingBranchId) ||
                new Prisma.Decimal(0)).plus(remaining)
        );
    }

    return Array.from(grouped, ([owningBranchId, value]) => ({
        owningBranchId,
        amount: value.toFixed(2)
    }));
}
