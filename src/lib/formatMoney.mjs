const wholeRupeeFormatter = new Intl.NumberFormat("en-PK", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
    useGrouping: true
});

export function formatMoney(value) {
    if (value === null || value === undefined || value === "") {
        return "0";
    }

    const amount = Number(value);

    if (!Number.isFinite(amount)) {
        return "—";
    }

    return wholeRupeeFormatter.format(
        Math.abs(amount) < 0.5 ? 0 : amount
    );
}

export function formatRupees(value) {
    return `Rs. ${formatMoney(value)}`;
}
