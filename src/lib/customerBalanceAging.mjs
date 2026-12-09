import { accountingToday } from "./balanceAge.mjs";
import { normalizeDebtEntries } from "./normalizeDebtEntries.mjs";
import { normalizeDebtPayments } from "./normalizeDebtPayments.mjs";
import { traceDebtDates } from "./traceDebtDates.mjs";
import { calculateOutstandingDebt } from "./outstandingDebt.mjs";

function groupBy(rows, field) {
    const map = new Map();

    for (const row of rows) {
        const key = row[field];

        if (key == null) continue;

        if (!map.has(key)) map.set(key, []);

        map.get(key).push(row);
    }

    return map;
}

export async function getCustomerBalanceAging(
    tx,
    customers,
    { asOf = accountingToday() } = {}
) {
    const eligible = customers.filter(
        c => Number(c.accountCategoryId) === 364
    );

    const results = new Map();

    if (!eligible.length) return results;

    const customerIds = eligible.map(c => c.id);

    const entries = await tx.ledgerentry.findMany({
        where: {
            customerId: { in: customerIds }
        },
        include: {
            saleReturn: {
                select: {
                    paymentMode: true,
                    bookingId: true,
                    totalAmount: true,
                    cashRefundAmount: true
                }
            }
        }
    });

    const bookingIds = [...new Set(
        entries.map(e => e.bookingId).filter(Boolean)
    )];

    const receiptIds = [...new Set(
        entries.map(e => e.receivingId).filter(Boolean)
    )];

    const [
        bookingHistory,
        bookingAllocations,
        branchAllocations,
        receipts,
        branchBalances
    ] = await Promise.all([
        tx.ledgerentry.findMany({
            where: {
                bookingId: { in: bookingIds }
            }
        }),
        tx.ledgerpaymentallocation.findMany({
            where: {
                receivingId: { in: receiptIds }
            }
        }),
        tx.branchpaymentallocation.findMany({
            where: {
                receivingId: { in: receiptIds }
            }
        }),
        tx.receiving.findMany({
            where: {
                customerId: { in: customerIds },
                amount: { gt: 0 },
                voidedAt: null,
                paymentMode: { in: ["CASH", "BANK", "BOTH"] },
                source: { not: "TRANSFER" }
            },
            select: {
                id: true,
                customerId: true,
                receivingDate: true,
                amount: true
            },
            orderBy: [
                { receivingDate: "desc" },
                { id: "desc" }
            ]
        }),
        tx.customerbranchbalance.findMany({
            where: {
                customerId: { in: customerIds }
            }
        })
    ]);

    const voidRecords = await tx.receivingvoid.findMany({
        where: {
            customerId: { in: customerIds }
        }
    });

    const voidByReceipt = new Map(
        voidRecords.map(row => [row.receivingId, row])
    );

    const voidById = new Map(
        voidRecords.map(row => [row.id, row])
    );

    // Normalize voids for debt aging only.
    // Original ledger entries remain intact.
    const agingEntries = entries.filter(entry => {
        const originalVoid = voidByReceipt.get(
            entry.receivingId
        );

        if (originalVoid?.voidType === "RESTORE_BALANCE" &&
            entry.type === "CREDIT") {
            return false;
        }

        const reversalVoid = voidById.get(
            entry.receivingVoidId
        );

        if (reversalVoid &&
            ["RESTORE_BALANCE", "KEEP_BALANCE"]
                .includes(reversalVoid.voidType) &&
            ["REVERSAL", "NON_CASH_ADJUSTMENT"]
                .includes(entry.voidEntryType)) {
            return false;
        }

        return true;
    });

    const entriesByCustomer = groupBy(
        agingEntries, "customerId"
    );

    const allocationsByCustomer = groupBy(
        bookingAllocations, "customerId"
    );

    const branchAllocationsByCustomer = groupBy(
        branchAllocations, "customerId"
    );

    const receiptsByCustomer = groupBy(
        receipts, "customerId"
    );

    const balancesByCustomer = groupBy(
        branchBalances, "customerId"
    );

    for (const customer of eligible) {
        const normalized = normalizeDebtEntries(
            entriesByCustomer.get(customer.id) || []
        );

        const traced = traceDebtDates(
            normalized.entries,
            bookingHistory
        );

        const payments = normalizeDebtPayments({
            entries: traced.entries,
            bookingAllocations:
                allocationsByCustomer.get(customer.id) || [],
            branchAllocations:
                branchAllocationsByCustomer.get(customer.id) || []
        });

        const debt = calculateOutstandingDebt({
            entries: payments.entries,
            expectedBalance: customer.balance,
            asOf
        });

        const warnings = new Set([
            ...normalized.warnings.filter(
                w => w !== "TRANSFER_DATE_REQUIRES_TRACE"
            ),
            ...traced.warnings,
            ...payments.warnings,
            ...debt.warnings
        ]);

        const customerBranches =
            balancesByCustomer.get(customer.id) || [];

        for (const branch of customerBranches) {
            const branchCents = payments.entries
                .filter(e => e.branchId === branch.branchId)
                .reduce((sum, e) => {
                    const amount = Math.round(
                        Number(e.amount) * 100
                    );

                    return sum + (
                        e.type === "DEBIT"
                            ? amount
                            : -amount
                    );
                }, 0);

            if (
                branchCents !==
                Math.round(Number(branch.balance) * 100)
            ) {
                warnings.add("BRANCH_BALANCE_MISMATCH");
            }
        }

        if (
            ![1, 2].every(id =>
                customerBranches.some(b => b.branchId === id)
            )
        ) {
            warnings.add("BRANCH_BALANCE_UNAVAILABLE");
        }

        if (debt.unknownAmount > 0) {
            warnings.add("UNKNOWN_DEBT_DATE");
        }

        const age = warnings.size ? null : debt.age;

        const lastReceipt =
            receiptsByCustomer.get(customer.id)?.[0];

        const branchAging = {};

        for (const branch of customerBranches) {
            const branchId = branch.branchId;
            const balance = Number(branch.balance);

            const branchDebt = calculateOutstandingDebt({
                entries: payments.entries.filter(
                    e => e.branchId === branchId
                ),
                expectedBalance: branch.balance,
                asOf
            });

            const branchWarnings = new Set([
                ...normalized.warnings.filter(
                    w => w !== "TRANSFER_DATE_REQUIRES_TRACE"
                ),
                ...traced.warnings,
                ...payments.warnings,
                ...branchDebt.warnings
            ]);

            if (branchDebt.unknownAmount > 0) {
                branchWarnings.add("UNKNOWN_DEBT_DATE");
            }

            if (warnings.has("BALANCE_MISMATCH")) {
                branchWarnings.add("ACCOUNT_BALANCE_MISMATCH");
            }

            const branchAge = branchWarnings.size
                ? null : branchDebt.age;

            branchAging[branchId] = {
                balance,
                status: balance <= 0
                    ? "NO_DEBT"
                    : branchAge ? "CALCULATED" : "REVIEW",
                oldestDebtDate: branchAge
                    ? branchDebt.oldestKnownDate
                    : null,
                ageLabel: balance <= 0
                    ? "No outstanding balance"
                    : branchAge?.label || "Requires verification",
                ageDays: branchAge?.totalDays ?? null,
                unknownAmount: branchDebt.unknownAmount,
                warnings: [...branchWarnings]
            };
        }

        results.set(customer.id, {
            branchAging,
            status: age ? "CALCULATED" : "REVIEW",
            balance: Number(customer.balance),
            calculatedBalance: debt.calculatedBalance,
            oldestDebtDate: age
                ? debt.oldestKnownDate
                : null,
            oldestKnownDate: debt.oldestKnownDate,
            ageLabel: age?.label || "Requires verification",
            ageDays: age?.totalDays ?? null,
            unknownAmount: debt.unknownAmount,
            lastReceiptDate:
                lastReceipt?.receivingDate || null,
            lastReceiptAmount: lastReceipt
                ? Number(lastReceipt.amount)
                : null,
            warnings: [...warnings],
            asOf
        });
    }

    return results;
}
