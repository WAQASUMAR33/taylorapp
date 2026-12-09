export function pakistanDateString(date = new Date()) {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Karachi",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(date);

    const get = type => parts.find(p => p.type === type).value;
    return `${get("year")}-${get("month")}-${get("day")}`;
}

export function pakistanDateRange(from, to) {
    const range = {};

    for (const value of [from, to]) {
        if (!value) continue;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            throw new Error("Invalid date");
        }

        const d = new Date(`${value}T00:00:00+05:00`);
        if (!Number.isFinite(d.getTime()) ||
            pakistanDateString(d) !== value) {
            throw new Error("Invalid date");
        }
    }

    if (from && to && from > to) {
        throw new Error("Invalid date range");
    }

    if (from) range.gte = new Date(`${from}T00:00:00+05:00`);
    if (to) range.lt = new Date(
        new Date(`${to}T00:00:00+05:00`).getTime() + 86400000
    );

    return range;
}
