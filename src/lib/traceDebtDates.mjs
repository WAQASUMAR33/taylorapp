import { accountingDay } from "./normalizeDebtEntries.mjs";

export function traceDebtDates(entries, bookingHistory) {
    const origins = new Map();
    const warnings = new Set();

    for (const entry of bookingHistory) {
        if (
            !entry.bookingId ||
            entry.type !== "DEBIT" ||
            !/^Booking Order:/i.test(
                String(entry.description || "").trim()
            )
        ) {
            continue;
        }

        const day = accountingDay(entry.entryDate);

        if (!day) continue;

        if (!origins.has(entry.bookingId)) {
            origins.set(entry.bookingId, []);
        }

        origins.get(entry.bookingId).push({
            day,
            branchId: entry.branchId,
            id: entry.id
        });
    }

    let traced = 0;
    let unresolved = 0;

    const normalized = entries.map(entry => {
        const transferredIn =
            entry.type === "DEBIT" &&
            /transferred from/i.test(
                entry.description || ""
            );

        if (!transferredIn) return entry;

        const candidates = (
            origins.get(entry.bookingId) || []
        ).filter(origin =>
            origin.branchId === entry.branchId &&
            origin.day <= entry.accountingDay &&
            origin.id < entry.id
        );

        const dates = [...new Set(
            candidates.map(origin => origin.day)
        )];

        if (dates.length !== 1) {
            unresolved++;
            warnings.add("TRANSFER_DATE_REQUIRES_TRACE");

            return {
                ...entry,
                since: null
            };
        }

        traced++;

        return {
            ...entry,
            since: dates[0],
            originalDebtDateRecovered: true
        };
    });

    return {
        entries: normalized,
        warnings: [...warnings],
        traced,
        unresolved
    };
}
