import { Prisma } from "@prisma/client";

export async function adjustCustomerBranchBalance(tx, {
    customerId,
    branchId,
    adjustment
}) {
    const id = Number(customerId);
    const branch = Number(branchId);

    if (!Number.isInteger(id) || id <= 0) {
        throw new Error("Invalid customer");
    }

    const amount = new Prisma.Decimal(adjustment);

    if (!amount.isFinite() || amount.decimalPlaces() > 2) {
        throw new Error("Invalid balance adjustment");
    }

    const customer = await tx.customer.findUnique({
        where: { id },
        select: { accountCategoryId: true }
    });

    if (!customer) {
        throw new Error("Customer not found");
    }

    if (customer.accountCategoryId !== 364) {
        return { skipped: true };
    }

    if (![1, 2].includes(branch)) {
        throw new Error("Invalid accounting branch");
    }

    const result = await tx.customerbranchbalance.updateMany({
        where: {
            customerId: id,
            branchId: branch
        },
        data: {
            balance: { increment: amount }
        }
    });

    if (result.count !== 1) {
        throw new Error("Customer branch balance record missing");
    }

    return {
        adjustment: amount.toFixed(2),
        branchId: branch
    };
}
