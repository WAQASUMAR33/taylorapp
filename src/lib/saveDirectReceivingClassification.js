import { resolveLedgerClassification } from "@/lib/resolveLedgerClassification";

export async function saveDirectReceivingClassification(
    tx, bookingBeforePayment, receipt
) {
    if (
        !receipt.bookingId ||
        receipt.bookingId !== bookingBeforePayment.id ||
        !["Advance", "Receiving"].includes(receipt.source) ||
        receipt.voidedAt
    ) {
        throw new Error("Invalid direct classification receipt");
    }

    const amount = Number(receipt.amount);
    const cents = value => Math.round(Number(value) * 100);

    if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error("Invalid receiving amount");
    }

    const classification = await resolveLedgerClassification(
        tx,
        bookingBeforePayment,
        amount,
        receipt.id,
        true
    );

    const product = cents(classification.productAmount);
    const stitching = cents(classification.stitchingAmount);
    const unclassified = cents(classification.unclassifiedAmount);

    const valid =
        [product, stitching, unclassified].every(
            n => Number.isSafeInteger(n) && n >= 0
        ) &&
        product + stitching + unclassified === cents(amount);

    const updated = await tx.receiving.updateMany({
        where: {
            id: receipt.id,
            classificationVersion: null,
            voidedAt: null
        },
        data: {
            classificationVersion: 2,
            productReceivingAmount: valid ? product / 100 : 0,
            stitchingReceivingAmount: valid ? stitching / 100 : 0,
            unclassifiedReceivingAmount: valid
                ? unclassified / 100
                : amount
        }
    });

    if (updated.count !== 1) {
        throw new Error("Receipt classification already saved");
    }
}
