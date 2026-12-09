import { calculateBalanceAge, accountingToday } from "./balanceAge.mjs";

function cents(value) {
    const result = Math.round(Number(value) * 100);

    if (!Number.isSafeInteger(result) || result < 0) {
        throw new Error("Invalid accounting amount");
    }

    return result;
}

export function calculateOutstandingDebt({
    entries,
    expectedBalance,
    asOf = accountingToday()
}) {
    const debts = [];
    const advances = new Map();

    function advanceKey(entry, bookingId = null) {
        return `${entry.branchId ?? "GLOBAL"}:${bookingId ?? "GENERAL"}`;
    }

    function useAdvance(key, amount) {
        const available = advances.get(key) || 0;
        const applied = Math.min(available, amount);
        advances.set(key, available - applied);
        return amount - applied;
    }
    const warnings = new Set();

    function consume(amount, candidates) {
        for (const debt of candidates) {
            if (amount <= 0) break;

            const applied = Math.min(amount, debt.remaining);
            debt.remaining -= applied;
            amount -= applied;
        }

        return amount;
    }

    for (const entry of entries) {
        let amount = cents(entry.amount);

        if (entry.type === "DEBIT") {
            if (entry.bookingId != null) {
                amount = useAdvance(
                    advanceKey(entry, entry.bookingId),
                    amount
                );
            }

            amount = useAdvance(
                advanceKey(entry),
                amount
            );

            if (amount > 0) {
                debts.push({
                    id: entry.id,
                    bookingId: entry.bookingId ?? null,
                    branchId: entry.branchId ?? null,
                    since: entry.since ?? null,
                    remaining: amount
                });
            }
        } else if (entry.type === "CREDIT") {
            const outstanding = debts.filter(
                debt => debt.remaining > 0 &&
                    debt.branchId === (entry.branchId ?? null)
            );

            if (entry.bookingId != null) {
                amount = consume(
                    amount,
                    outstanding.filter(
                        debt => debt.bookingId === entry.bookingId
                    )
                );

                if (amount > 0) {
                    const key = advanceKey(
                        entry, entry.bookingId
                    );

                    advances.set(
                        key,
                        (advances.get(key) || 0) + amount
                    );

                    amount = 0;
                }
            }

            amount = consume(amount, outstanding);
            const key = advanceKey(entry);

            advances.set(
                key,
                (advances.get(key) || 0) + amount
            );
        } else {
            throw new Error("Invalid ledger entry type");
        }
    }

    const unpaid = debts.filter(debt => debt.remaining > 0);

    const outstandingCents = unpaid.reduce(
        (sum, debt) => sum + debt.remaining, 0
    );

    const advance = [...advances.values()]
        .reduce((sum, amount) => sum + amount, 0);

    for (const [key, amount] of advances) {
        if (amount > 0 && !key.endsWith(":GENERAL")) {
            warnings.add("UNMATCHED_BOOKING_CREDIT");
        }
    }

    if (advance > 0 && outstandingCents > 0) {
        warnings.add("UNALLOCATED_CREDIT_WITH_DEBT");
    }

    const calculatedBalance = outstandingCents - advance;
    const expectedCents = Math.round(
        Number(expectedBalance) * 100
    );

    if (!Number.isSafeInteger(expectedCents)) {
        throw new Error("Invalid expected balance");
    }

    if (calculatedBalance !== expectedCents) {
        warnings.add("BALANCE_MISMATCH");
    }

    const unknownCents = unpaid.reduce(
        (sum, debt) => sum + (
            calculateBalanceAge(debt.since, asOf)
                ? 0 : debt.remaining
        ), 0
    );

    const knownDates = unpaid
        .filter(debt => calculateBalanceAge(debt.since, asOf))
        .map(debt => debt.since)
        .sort();

    const oldestKnownDate = knownDates[0] ?? null;

    const age = expectedCents > 0 &&
        unknownCents === 0 &&
        warnings.size === 0
        ? calculateBalanceAge(oldestKnownDate, asOf)
        : null;

    return {
        balance: expectedCents / 100,
        calculatedBalance: calculatedBalance / 100,
        unknownAmount: unknownCents / 100,
        oldestKnownDate,
        age,
        warnings: [...warnings],
        debts: unpaid.map(debt => ({
            ...debt,
            remaining: debt.remaining / 100
        }))
    };
}
