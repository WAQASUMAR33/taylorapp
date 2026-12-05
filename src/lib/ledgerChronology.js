export function ledgerAccountingDay(value) {
    if (!value) return "";

    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return "";

    // Preserve historical date-only accounting entries.
    const iso = date.toISOString();
    if (iso.endsWith("T00:00:00.000Z")) {
        return iso.slice(0, 10);
    }

    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Karachi",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(date);

    const get = type => parts.find(p => p.type === type)?.value;
    return `${get("year")}-${get("month")}-${get("day")}`;
}

export function compareLedgerEntries(a, b) {
    return ledgerAccountingDay(a.entryDate)
        .localeCompare(ledgerAccountingDay(b.entryDate))
        || new Date(a.createdAt) - new Date(b.createdAt)
        || a.id - b.id;
}
