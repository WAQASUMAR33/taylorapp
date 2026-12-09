import { Prisma } from "@prisma/client";

export async function verifyVoidBranchBalances(
    tx, customerId, expectedBalance
) {
    const rows = await tx.$queryRaw`
        SELECT branchId, balance
        FROM customerbranchbalance
        WHERE customerId = ${customerId}
        ORDER BY branchId
        FOR UPDATE
    `;

    if (
        rows.length !== 2 ||
        Number(rows[0].branchId) !== 1 ||
        Number(rows[1].branchId) !== 2
    ) {
        throw new Error("Customer branch records require review.");
    }

    const total = rows.reduce(
        (sum, row) => sum.plus(row.balance),
        new Prisma.Decimal(0)
    );

    if (!total.eq(expectedBalance)) {
        throw new Error(
            "Customer and branch balances do not reconcile."
        );
    }

    return rows;
}
