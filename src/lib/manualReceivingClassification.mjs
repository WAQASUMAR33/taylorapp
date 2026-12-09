function cents(value) {
    if (value == null || value === "") {
        throw new Error("Amount is required");
    }

    const n = Number(value);
    const rounded = Math.round(n * 100);

    if (!Number.isFinite(n) ||
        !Number.isSafeInteger(rounded) ||
        n < 0 ||
        Math.abs(n * 100 - rounded) > 0.00001) {
        throw new Error("Invalid classification amount");
    }

    return rounded;
}

export function calculateManualClassification({
    receiptAmount,
    currentProduct,
    currentStitching,
    currentUnclassified,
    addProduct,
    addStitching
}) {
    const total = cents(receiptAmount);
    const product = cents(currentProduct);
    const stitching = cents(currentStitching);
    const unknown = cents(currentUnclassified);

    const p = cents(addProduct);
    const s = cents(addStitching);

    if (product + stitching + unknown !== total) {
        throw new Error("Existing classification is inconsistent");
    }

    if (unknown <= 0) {
        throw new Error("No unclassified amount remaining");
    }

    if (p + s <= 0 || p + s > unknown) {
        throw new Error("Invalid correction amount");
    }

    return {
        productAmount: (product + p) / 100,
        stitchingAmount: (stitching + s) / 100,
        unclassifiedAmount: (unknown - p - s) / 100
    };
}
