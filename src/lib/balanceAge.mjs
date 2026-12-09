export function accountingToday(now = new Date()) {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Karachi",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(now);

    const get = type =>
        parts.find(p => p.type === type)?.value;

    return `${get("year")}-${get("month")}-${get("day")}`;
}

function parseDay(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) {
        return null;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    if (!Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== value) {
        return null;
    }

    return date;
}

function addMonths(date, months) {
    const result = new Date(date);
    const originalDay = result.getUTCDate();

    result.setUTCDate(1);
    result.setUTCMonth(result.getUTCMonth() + months);

    const lastDay = new Date(result);
    lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);

    result.setUTCDate(
        Math.min(originalDay, lastDay.getUTCDate())
    );

    return result;
}

export function calculateBalanceAge(
    since,
    asOf = accountingToday()
) {
    const start = parseDay(since);
    const end = parseDay(asOf);

    if (!start || !end || start > end) {
        return null;
    }

    const dayMs = 86400000;

    const totalDays = Math.round(
        (end - start) / dayMs
    );

    let totalMonths =
        (end.getUTCFullYear() - start.getUTCFullYear()) * 12
        + end.getUTCMonth() - start.getUTCMonth();

    if (addMonths(start, totalMonths) > end) {
        totalMonths--;
    }

    const anchor = addMonths(start, totalMonths);

    const years = Math.floor(totalMonths / 12);
    const months = totalMonths % 12;
    const days = Math.round((end - anchor) / dayMs);

    const parts = [];

    if (years) {
        parts.push(`${years} year${years === 1 ? "" : "s"}`);
    }

    if (months) {
        parts.push(`${months} month${months === 1 ? "" : "s"}`);
    }

    if (days || parts.length === 0) {
        parts.push(`${days} day${days === 1 ? "" : "s"}`);
    }

    return {
        since,
        asOf,
        years,
        months,
        days,
        totalDays,
        label: parts.join(", ")
    };
}
