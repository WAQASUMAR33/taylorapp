function cents(value) {
    const amount = Math.round(Number(value) * 100);

    if (!Number.isSafeInteger(amount) || amount < 0) {
        throw new Error("Invalid payment amount");
    }

    return amount;
}

export function normalizeDebtPayments({
    entries,
    bookingAllocations = [],
    branchAllocations = []
}) {
    const warnings = new Set();
    const bookingMap = new Map();
    const branchMap = new Map();
    const receiptCounts = new Map();

    function group(map, row) {
        if (!map.has(row.receivingId)) {
            map.set(row.receivingId, []);
        }

        map.get(row.receivingId).push(row);
    }

    for (const row of bookingAllocations) {
        group(bookingMap, row);
    }

    for (const row of branchAllocations) {
        group(branchMap, row);
    }

    for (const entry of entries) {
        if (entry.type === "CREDIT" && entry.receivingId) {
            receiptCounts.set(
                entry.receivingId,
                (receiptCounts.get(entry.receivingId) || 0) + 1
            );
        }
    }

    const normalized = [];

    for (const entry of entries) {
        if (entry.type !== "CREDIT" || !entry.receivingId) {
            normalized.push(entry);
            continue;
        }

        const receiptId = entry.receivingId;
        const total = cents(entry.amount);
        const bookings = bookingMap.get(receiptId) || [];
        const branches = branchMap.get(receiptId) || [];

        if (!bookings.length && !branches.length) {
            normalized.push(entry);
            continue;
        }

        if (receiptCounts.get(receiptId) !== 1) {
            warnings.add("DUPLICATE_RECEIPT_CREDIT");
            normalized.push(entry);
            continue;
        }

        const budgets = new Map();
        const pieces = [];

        let valid = true;

        for (const row of branches) {
            if (
                row.customerId !== entry.customerId ||
                ![1, 2].includes(row.owningBranchId)
            ) {
                valid = false;
                break;
            }

            budgets.set(
                row.owningBranchId,
                (budgets.get(row.owningBranchId) || 0)
                    + cents(row.amount)
            );
        }

        if (!branches.length) {
            budgets.set(entry.branchId, total);
        }

        const budgetTotal = [...budgets.values()]
            .reduce((sum, value) => sum + value, 0);

        if (budgetTotal !== total) {
            valid = false;
        }

        for (const row of bookings) {
            const amount = cents(row.amount);
            const available = budgets.get(row.branchId) || 0;

            if (
                row.customerId !== entry.customerId ||
                !row.bookingId ||
                amount <= 0 ||
                amount > available
            ) {
                valid = false;
                break;
            }

            pieces.push({
                ...entry,
                bookingId: row.bookingId,
                branchId: row.branchId,
                amount: amount / 100
            });

            budgets.set(row.branchId, available - amount);
        }

        if (!valid) {
            warnings.add("PAYMENT_ALLOCATION_MISMATCH");
            normalized.push(entry);
            continue;
        }

        for (const [branchId, remaining] of budgets) {
            if (remaining <= 0) continue;

            pieces.push({
                ...entry,
                branchId,
                bookingId: bookings.length
                    ? null
                    : branchId === entry.branchId
                        ? entry.bookingId
                        : null,
                amount: remaining / 100
            });
        }

        normalized.push(...pieces);
    }

    return {
        entries: normalized,
        warnings: [...warnings]
    };
}
