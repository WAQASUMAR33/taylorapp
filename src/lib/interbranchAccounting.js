import { Prisma } from "@prisma/client";

export async function getInterbranchBalances(tx) {
    const zero = new Prisma.Decimal(0);

    const collections = await tx.branchpaymentallocation.groupBy({
        by: ["receivingBranchId", "owningBranchId"],
        where: {
            OR: [
                { receivingBranchId: 1, owningBranchId: 2 },
                { receivingBranchId: 2, owningBranchId: 1 }
            ]
        },
        _sum: { amount: true }
    });

    const settlements = await tx.interbranchsettlement.groupBy({
        by: ["fromBranchId", "toBranchId"],
        where: { reversedAt: null },
        _sum: { amount: true }
    });

    const collected = (from, to) =>
        collections.find(row =>
            row.receivingBranchId === from &&
            row.owningBranchId === to
        )?._sum.amount || zero;

    const settled = (from, to) =>
        settlements.find(row =>
            row.fromBranchId === from &&
            row.toBranchId === to
        )?._sum.amount || zero;

    const dingaCollected = collected(1, 2);
    const kharianCollected = collected(2, 1);

    const dingaSettled = settled(1, 2);
    const kharianSettled = settled(2, 1);

    const dingaOutstanding = dingaCollected.minus(dingaSettled);
    const kharianOutstanding = kharianCollected.minus(kharianSettled);

    const net = dingaOutstanding.minus(kharianOutstanding);

    return {
        dingaCollected: dingaCollected.toFixed(2),
        kharianCollected: kharianCollected.toFixed(2),
        dingaSettled: dingaSettled.toFixed(2),
        kharianSettled: kharianSettled.toFixed(2),
        dingaOutstanding: dingaOutstanding.toFixed(2),
        kharianOutstanding: kharianOutstanding.toFixed(2),
        netOutstanding: net.abs().toFixed(2),
        payableFromBranchId: net.gt(0) ? 1 : net.lt(0) ? 2 : null,
        payableToBranchId: net.gt(0) ? 2 : net.lt(0) ? 1 : null
    };
}
