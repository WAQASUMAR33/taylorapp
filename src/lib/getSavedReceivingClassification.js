export async function getSavedReceivingClassification(
    prisma, receipts
) {
    const classified = receipts.filter(
        r => r.classificationVersion === 1
    );

    const result = new Map();

    for (const receipt of receipts) {
        if (![2, 3].includes(receipt.classificationVersion)) continue;

        const cents = value =>
            value == null ? NaN : Math.round(Number(value) * 100);

        const total = cents(receipt.amount);
        const product = cents(receipt.productReceivingAmount);
        const stitching = cents(receipt.stitchingReceivingAmount);
        const unclassified = cents(receipt.unclassifiedReceivingAmount);

        const valid =
            [total, product, stitching, unclassified].every(
                n => Number.isSafeInteger(n) && n >= 0
            ) &&
            product + stitching + unclassified === total;

        result.set(receipt.id, {
            productAmount: valid ? product / 100 : 0,
            stitchingAmount: valid ? stitching / 100 : 0,
            ledgerAmount: 0,
            unclassifiedReceivingAmount: valid
                ? unclassified / 100
                : Number(receipt.amount)
        });
    }

    if (!classified.length) return result;

    const allocations = await prisma.ledgerpaymentallocation.findMany({
        where: {
            receivingId: {
                in: classified.map(r => r.id)
            }
        },
        select: {
            receivingId: true,
            amount: true,
            productAmount: true,
            stitchingAmount: true,
            unclassifiedAmount: true
        }
    });

    const grouped = new Map();

    for (const allocation of allocations) {
        if (!grouped.has(allocation.receivingId)) {
            grouped.set(allocation.receivingId, []);
        }

        grouped.get(allocation.receivingId).push(allocation);
    }

    const cents = value => Math.round(Number(value) * 100);

    for (const receipt of classified) {
        const total = cents(receipt.amount);

        let product = 0;
        let stitching = 0;
        let allocated = 0;
        let invalid = false;

        for (const row of grouped.get(receipt.id) || []) {
            const values = [
                row.amount,
                row.productAmount,
                row.stitchingAmount,
                row.unclassifiedAmount
            ];

            if (values.some(v =>
                v == null ||
                !Number.isSafeInteger(cents(v)) ||
                cents(v) < 0
            )) {
                invalid = true;
                break;
            }

            const [a, p, s, u] = values.map(cents);

            if (p + s + u !== a) {
                invalid = true;
                break;
            }

            allocated += a;
            product += p;
            stitching += s;
        }

        if (invalid || allocated > total) {
            product = 0;
            stitching = 0;
        }

        result.set(receipt.id, {
            productAmount: product / 100,
            stitchingAmount: stitching / 100,
            ledgerAmount: 0,
            unclassifiedReceivingAmount:
                (total - product - stitching) / 100
        });
    }

    return result;
}
