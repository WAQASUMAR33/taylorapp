import { Prisma } from "@prisma/client";
import { getInterbranchBalances } from "@/lib/interbranchAccounting";

export async function buildRosterBranchSummary(
    prisma, receivings, scopedBranchId
) {
    const allocations = await prisma.branchpaymentallocation.findMany({
        where: {
            receivingId: { in: receivings.map(r => r.id) }
        },
        select: {
            receivingId: true,
            receivingBranchId: true,
            owningBranchId: true,
            amount: true
        }
    });

    const allocationMap = new Map();

    for (const a of allocations) {
        if (!allocationMap.has(a.receivingId)) {
            allocationMap.set(a.receivingId, []);
        }

        allocationMap.get(a.receivingId).push({
            receivingBranchId: a.receivingBranchId,
            owningBranchId: a.owningBranchId,
            amount: a.amount.toFixed(2)
        });
    }

    const rows = [1, 2]
        .filter(id => !scopedBranchId || id === Number(scopedBranchId))
        .map(branchId => {
            let collected = new Prisma.Decimal(0);
            let own = new Prisma.Decimal(0);
            let other = new Prisma.Decimal(0);
            let unallocated = new Prisma.Decimal(0);
            let crossCount = 0;

            for (const r of receivings) {
                if (r.voidedAt) continue;
                if (r.branchId !== branchId) continue;
                if (String(r.source).toUpperCase() === "TRANSFER") continue;

                collected = collected.plus(r.amount);

                const parts = allocationMap.get(r.id) || [];
                let allocated = new Prisma.Decimal(0);
                let cross = false;

                for (const a of parts) {
                    allocated = allocated.plus(a.amount);

                    if (a.owningBranchId === branchId) {
                        own = own.plus(a.amount);
                    } else {
                        other = other.plus(a.amount);
                        cross = true;
                    }
                }

                unallocated = unallocated.plus(
                    new Prisma.Decimal(r.amount).minus(allocated)
                );

                if (cross) crossCount++;
            }

            return {
                branchId,
                otherBranchId: branchId === 1 ? 2 : 1,
                collected: collected.toFixed(2),
                own: own.toFixed(2),
                other: other.toFixed(2),
                unallocated: unallocated.toFixed(2),
                crossCount
            };
        });

    const balances = await getInterbranchBalances(prisma);

    return {
        allocationMap,
        interbranchSummary: {
            rows,
            balances: {
                netOutstanding: balances.netOutstanding,
                payableFromBranchId: balances.payableFromBranchId,
                payableToBranchId: balances.payableToBranchId
            }
        }
    };
}
