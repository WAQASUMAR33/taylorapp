import { Prisma } from "@prisma/client";
import { adjustCustomerBranchBalance } from "@/lib/customerBranchAccounting";

export async function recordBranchPaymentAllocation(tx, {
    receivingId,
    customerId,
    receivingBranchId,
    allocations,
    actorId
}) {
    receivingId = Number(receivingId);
    customerId = Number(customerId);
    receivingBranchId = Number(receivingBranchId);
    actorId = Number(actorId);

    if (![receivingId, customerId, actorId].every(
        id => Number.isInteger(id) && id > 0
    )) {
        throw new Error("Invalid payment allocation identifiers");
    }

    if (![1, 2].includes(receivingBranchId)) {
        throw new Error("Invalid receiving branch");
    }

    const receipt = await tx.receiving.findUnique({
        where: { id: receivingId }
    });

    if (!receipt ||
        receipt.customerId !== customerId ||
        receipt.branchId !== receivingBranchId) {
        throw new Error("Receipt allocation mismatch");
    }

    const customer = await tx.customer.findUnique({
        where: { id: customerId },
        select: { accountCategoryId: true }
    });

    if (!customer) {
        throw new Error("Customer not found");
    }

    if (customer.accountCategoryId !== 364) {
        return { skipped: true };
    }

    if (!Array.isArray(allocations) || !allocations.length) {
        throw new Error("Payment allocations required");
    }

    const grouped = new Map();
    let total = new Prisma.Decimal(0);

    for (const allocation of allocations) {
        const branch = Number(allocation.owningBranchId);
        const amount = new Prisma.Decimal(allocation.amount);

        if (![1, 2].includes(branch) ||
            !amount.isFinite() ||
            amount.lte(0) ||
            amount.decimalPlaces() > 2) {
            throw new Error("Invalid branch allocation");
        }

        grouped.set(
            branch,
            (grouped.get(branch) || new Prisma.Decimal(0)).plus(amount)
        );

        total = total.plus(amount);
    }

    if (!total.equals(receipt.amount)) {
        throw new Error("Allocations must equal receipt amount");
    }

    const existing = await tx.branchpaymentallocation.count({
        where: { receivingId }
    });

    if (existing > 0) {
        throw new Error("Receipt already allocated");
    }

    for (const [branch, amount] of grouped) {
        await tx.branchpaymentallocation.create({
            data: {
                receivingId,
                customerId,
                receivingBranchId,
                owningBranchId: branch,
                amount,
                createdById: actorId
            }
        });

        await adjustCustomerBranchBalance(tx, {
            customerId,
            branchId: branch,
            adjustment: amount.negated()
        });
    }

    return {
        allocatedAmount: total.toFixed(2)
    };
}
