const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
});

export function accountingDay(value) {
    if (!value) return null;

    const date = new Date(value);

    if (!Number.isFinite(date.getTime())) {
        return null;
    }

    const iso = date.toISOString();

    if (iso.endsWith("T00:00:00.000Z")) {
        return iso.slice(0, 10);
    }

    const parts = formatter.formatToParts(date);
    const get = type =>
        parts.find(p => p.type === type)?.value;

    return `${get("year")}-${get("month")}-${get("day")}`;
}

export function normalizeDebtEntries(entries) {
    const warnings = new Set();
    const returns = new Map();
    const ignored = new Set();
    const adjusted = new Map();

    for (const entry of entries) {
        if (!entry.saleReturnId) continue;

        const key = [
            entry.customerId,
            entry.branchId,
            entry.saleReturnId
        ].join(":");

        if (!returns.has(key)) {
            returns.set(key, []);
        }

        returns.get(key).push(entry);
    }

    for (const group of returns.values()) {
        const mode = group[0].saleReturn?.paymentMode;

        if (!["CASH", "BANK"].includes(mode)) {
            continue;
        }

        const debit = group.filter(e => e.type === "DEBIT");
        const credit = group.filter(e => e.type === "CREDIT");

        const ret = group[0].saleReturn;

        if (ret?.bookingId && ret.cashRefundAmount != null) {
            const cents = value =>
                Math.round(Number(value) * 100);

            const refund = cents(ret.cashRefundAmount);
            const returned = cents(ret.totalAmount);

            const creditTotal = credit.reduce(
                (sum, entry) => sum + cents(entry.amount),
                0
            );

            if (
                debit.length === 1 &&
                credit.length >= 1 &&
                refund > 0 &&
                refund <= returned &&
                cents(debit[0].amount) === refund &&
                creditTotal === returned &&
                debit[0].bookingId === ret.bookingId &&
                accountingDay(debit[0].entryDate) != null &&
                credit.every(entry =>
                    entry.bookingId === ret.bookingId &&
                    cents(entry.amount) > 0 &&
                    accountingDay(entry.entryDate) ===
                    accountingDay(debit[0].entryDate)
                )
            ) {
                ignored.add(debit[0].id);

                let refundLeft = refund;

                for (const entry of credit) {
                    const amount = cents(entry.amount);
                    const deduction = Math.min(
                        amount, refundLeft
                    );

                    refundLeft -= deduction;

                    const net = amount - deduction;

                    if (net === 0) {
                        ignored.add(entry.id);
                    } else {
                        adjusted.set(
                            entry.id,
                            (net / 100).toFixed(2)
                        );
                    }
                }
            } else {
                warnings.add("UNMATCHED_REFUND");
            }

            continue;
        }

        if (
            debit.length === 1 &&
            credit.length === 1 &&
            Math.round(Number(debit[0].amount) * 100) ===
            Math.round(Number(credit[0].amount) * 100) &&
            accountingDay(debit[0].entryDate) ===
            accountingDay(credit[0].entryDate)
        ) {
            ignored.add(debit[0].id);
            ignored.add(credit[0].id);
        } else {
            warnings.add("UNMATCHED_REFUND");
        }
    }

    const normalized = entries
        .filter(entry => !ignored.has(entry.id))
        .map(entry => {
            const description = String(
                entry.description || ""
            ).trim();

            const day = accountingDay(entry.entryDate);

            let since = day;

            const historical =
                /BALANCE-CORRECTION/i.test(description) ||
                /opening balance/i.test(description) ||
                /balance adjustment/i.test(description) ||
                /سابقہ/.test(description);

            const transferredIn =
                entry.type === "DEBIT" &&
                /transferred from/i.test(description);

            if (entry.type === "DEBIT" && historical) {
                since = null;
            }

            if (transferredIn) {
                since = null;
                warnings.add("TRANSFER_DATE_REQUIRES_TRACE");
            }

            if (!day) {
                warnings.add("INVALID_ENTRY_DATE");
            }

            return {
                ...entry,
                amount: adjusted.get(entry.id) ?? entry.amount,
                accountingDay: day,
                since
            };
        })
        .sort((a, b) =>
            String(a.accountingDay || "")
                .localeCompare(String(b.accountingDay || "")) ||
            new Date(a.createdAt) - new Date(b.createdAt) ||
            a.id - b.id
        );

    return {
        entries: normalized,
        warnings: [...warnings],
        ignoredRefundEntries: ignored.size
    };
}
