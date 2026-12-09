function cents(value) {
    if (value == null || value === "") return null;

    const n = Number(value);
    const c = Math.round(n * 100);

    return Number.isSafeInteger(c) &&
        n >= 0 &&
        Math.abs(n * 100 - c) < 0.00001
        ? c : null;
}

export function classifyLedgerPayment({
    amount,
    productTotal,
    stitchingTotal,
    bookingTotal,
    previouslyPaid,
    outstanding,
    verified = false
}) {
    const payment = cents(amount);

    if (payment === null || payment <= 0) {
        throw new Error("Invalid classification amount");
    }

    const unknown = {
        productAmount: 0,
        stitchingAmount: 0,
        unclassifiedAmount: payment / 100
    };

    const product = cents(productTotal);
    const stitching = cents(stitchingTotal);
    const total = cents(bookingTotal);
    const paid = cents(previouslyPaid);
    const due = cents(outstanding);

    if (!verified ||
        [product, stitching, total, paid, due]
            .some(v => v === null) ||
        product + stitching !== total ||
        paid + due !== total ||
        payment > due) {
        return unknown;
    }

    // Preserve the existing product-first rule.
    const productRemaining = Math.max(0, product - paid);

    const stitchingPaid = Math.max(0, paid - product);

    const stitchingRemaining = Math.max(
        0, stitching - stitchingPaid
    );

    const toProduct = Math.min(payment, productRemaining);

    const toStitching = Math.min(
        payment - toProduct,
        stitchingRemaining
    );

    return {
        productAmount: toProduct / 100,
        stitchingAmount: toStitching / 100,
        unclassifiedAmount:
            (payment - toProduct - toStitching) / 100
    };
}
