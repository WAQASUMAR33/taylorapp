import { wholeBooking } from "@/lib/wholeRupees.mjs";
import { neutralEdit, directPlan, savePlan } from "./receivingReconcile.mjs";
import { verifyReturnPayments } from "@/lib/verifyReturnPayments";
import { classifyLedgerPayment } from "./classifyLedgerPayment.mjs";

export async function resolveLedgerClassification(
    tx, booking, amount, receivingId, directWrite = false
) {
    const unknown = {
        productAmount: 0,
        stitchingAmount: 0,
        unclassifiedAmount: amount
    };

    const cents = value => Math.round(Number(value) * 100);

    const rejectClassification = reason => {
        console.warn("[ReceivingClassification]", JSON.stringify({
            bookingId: booking.id,
            bookingNumber: booking.bookingNumber,
            receivingId,
            reason
        }));
        return unknown;
    };


    if (cents(booking.transferredAmount || 0) !== 0) {
        return rejectClassification("RULE_16");
    }

    const items = await tx.booking_item.findMany({
        where: { bookingId: booking.id },
        select: {
            productId: true,
            totalPrice: true,
            returnedQuantity: true
        }
    });

    if (!items.length || items.some(item =>
        Number(item.returnedQuantity) > 0 ||
        Number(item.totalPrice) < 0
    )) {
        return rejectClassification("RULE_32");
    }

    const edits = await tx.bookingedithistory.count({
        where: { bookingId: booking.id }
    });

    const returns = await tx.sale_return.count({
        where: { bookingId: booking.id }
    });

    if (returns) {
        return rejectClassification("LINKED_SALE_RETURN");
    }

    if (edits) {
        const history = await tx.bookingedithistory.findMany({
            where: { bookingId: booking.id },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }]
        });

        const valid = history.length === edits &&
            history.every((h, i) =>
                h.branchId === booking.branchId &&
                h.customerId === booking.customerId &&
                (cents(h.advanceAmount) === 0 || neutralEdit(h, booking)) &&
                cents(h.revisedTotal) - cents(h.previousTotal)
                    === cents(h.adjustment) &&
                (cents(h.adjustment) === 0 || h.ledgerEntryId != null) &&
                (i === 0 ||
                    cents(history[i - 1].revisedTotal)
                    === cents(h.previousTotal))
            );

        if (!valid) {
            return rejectClassification("UNVERIFIED_BOOKING_EDIT");
        }

        for (const h of history) {
            if (cents(h.adjustment) === 0) continue;

            const entry = await tx.ledgerentry.findUnique({
                where: { id: h.ledgerEntryId }
            });

            if (!entry ||
                entry.bookingId !== booking.id ||
                entry.branchId !== booking.branchId ||
                entry.customerId !== h.billingCustomerId ||
                entry.receivingId != null ||
                cents(entry.amount) !== Math.abs(cents(h.adjustment)) ||
                entry.type !== (
                    cents(h.adjustment) > 0 ? "DEBIT" : "CREDIT"
                )) {
                return rejectClassification("INVALID_EDIT_LEDGER");
            }
        }

        const latest = history[history.length - 1];

        if (cents(latest.revisedTotal) <
            cents(booking.totalAmount)) {
            return rejectClassification("EDIT_TOTAL_MISMATCH");
        }
    }

    let product = 0;
    let stitching = 0;

    for (const item of items) {
        if (item.productId) {
            product += cents(item.totalPrice);
        } else {
            stitching += cents(item.totalPrice);
        }
    }

    const total = cents(booking.totalAmount);
    const paid = cents(booking.advanceAmount);

    // Account for additional booking-level discounts.
    const additionalDiscount = product + stitching - total;

    if (!Number.isSafeInteger(additionalDiscount) ||
        additionalDiscount < 0) {
        return rejectClassification("RULE_64");
    }

    const discountEntries = await tx.ledgerentry.findMany({
        where: {
            bookingId: booking.id,
            customerId: booking.billingCustomerId || booking.customerId,
            branchId: booking.branchId,
            type: "CREDIT",
            receivingId: null,
            OR: [
                {
                    description: {
                        startsWith: "Discount granted for Booking #"
                    }
                },
                {
                    description: {
                        startsWith: "Checkout discount for Booking #"
                    }
                }
            ]
        },
        select: { amount: true }
    });

    const recordedDiscount = discountEntries.reduce(
        (sum, entry) => sum + cents(entry.amount),
        0
    );

    const currentDiscount = cents(
        booking.classificationCurrentDiscount || 0
    );

    if (!Number.isSafeInteger(currentDiscount) ||
        currentDiscount < 0 ||
        recordedDiscount + currentDiscount !== additionalDiscount) {
        return rejectClassification("RULE_102");
    }

    const priorProduct = product > 0 ? product - recordedDiscount : 0;
    if (additionalDiscount > 0) {
        if (product > 0) {
            // Mixed bookings: discount applies to product only.
            if (additionalDiscount > product) {
                return rejectClassification("RULE_109");
            }

            product -= additionalDiscount;
        } else {
            // Stitching-only booking.
            if (additionalDiscount > stitching) {
                return rejectClassification("RULE_116");
            }

            stitching -= additionalDiscount;
        }
    }

    if (product + stitching !== total) {
        return rejectClassification("RULE_124");
    }

    const allocations = await tx.ledgerpaymentallocation.findMany({
        where: { bookingId: booking.id }
    });

    const receipts = await tx.receiving.findMany({
        where: {
            OR: [
                { bookingId: booking.id },
                { id: { in: allocations.map(a => a.receivingId) } }
            ],
            id: { not: receivingId }
        }
    });

    const allocationMap = new Map(
        allocations.map(a => [a.receivingId, a])
    );

    const directOnly = directWrite && !allocations.length &&
        (wholeBooking(booking.id) || (currentDiscount > 0 &&
            receipts.every(r => cents(r.unclassifiedReceivingAmount) === 0))) &&
        receipts.every(r => r.classificationVersion === 2 &&
            ["Advance", "Receiving"].includes(r.source));
    let needsReplay = false;
    let verifiedPaid = 0;
    let savedProduct = 0;
    let savedStitching = 0;

    for (const receipt of receipts) {
        if (
            receipt.source === "TRANSFER" &&
            cents(receipt.amount) >= 0 &&
            receipt.branchId === booking.branchId &&
            !receipt.voidedAt &&
            !allocationMap.has(receipt.id)
        ) {
            continue;
        }

        if (receipt.voidedAt) return rejectClassification("RULE_150");

        // Manual receipt-level corrections cannot safely
        // establish the allocation of an individual booking.
        if (receipt.classificationVersion === 3) {
            return rejectClassification("RULE_155");
        }

        const allocation = allocationMap.get(receipt.id);

        if (receipt.classificationVersion === 1 ||
            receipt.classificationVersion === 2) {

            const values = receipt.classificationVersion === 1
                ? [
                    allocation?.productAmount,
                    allocation?.stitchingAmount,
                    allocation?.unclassifiedAmount,
                    allocation?.amount
                ]
                : [
                    receipt.productReceivingAmount,
                    receipt.stitchingReceivingAmount,
                    receipt.unclassifiedReceivingAmount,
                    receipt.amount
                ];

            if (values.some(v => v == null)) {
                return rejectClassification("RULE_178");
            }

            const [p, s, u, a] = values.map(cents);

            if (![p, s, u, a].every(
                n => Number.isSafeInteger(n) && n >= 0
            ) || p + s + u !== a || (u > 0 && !directOnly)) {
                return rejectClassification("RULE_186");
            }

            if (u > 0) needsReplay = true;
            savedProduct += p;
            savedStitching += s;
        }

        if (allocation) {
            if (allocation.unclassifiedAmount != null &&
                Number(allocation.unclassifiedAmount) > 0) {
                return rejectClassification("RULE_196");
            }

            verifiedPaid += cents(allocation.amount);
        } else if (
            ["ADVANCE", "RECEIVING"].includes(
                String(receipt.source).toUpperCase()
            )
        ) {
            verifiedPaid += cents(receipt.amount);
        } else {
            return rejectClassification("RULE_207");
        }
    }

    if (allocations.some(a =>
        !receipts.some(r => r.id === a.receivingId)
    )) {
        return rejectClassification("RULE_214");
    }

    if (verifiedPaid !== paid) return rejectClassification("RULE_217");

    if (savedProduct > Math.min(product, paid) ||
        savedStitching > Math.max(0, paid - product)) {
        if (!directOnly) return rejectClassification("RULE_221");
        needsReplay = true;
    }

    try {
        // Legacy owner changes sometimes moved the booking itself. Reconstruct
        // the two roles for verification only. Never update either account.
        let verificationBooking = booking;
        const moves = receipts.filter(r => r.source === "TRANSFER");
        if (directWrite && !booking.billingCustomerId && !allocations.length &&
            moves.length === 2 && moves.some(r => cents(r.amount) > 0)) {
            const old = moves.find(r => r.customerId !== booking.customerId);
            const dest = moves.find(r => r.customerId === booking.customerId);
            if (!old || !dest || old.id >= dest.id ||
                moves.some(r => r.paymentMode !== "CASH" || r.voidedAt ||
                    r.branchId !== booking.branchId || cents(r.amount) <= 0) ||
                receipts.some(r => r.source !== "TRANSFER" &&
                    (r.customerId === booking.customerId ? r.id <= dest.id :
                     r.customerId !== old.customerId || r.id >= old.id)) ||
                await tx.ledgerpaymentallocation.count({
                    where: { receivingId: { in: receipts.map(r => r.id) } }
                })) return rejectClassification("UNVERIFIED_OWNER_CHANGE");
            const links = await tx.ledgerentry.findMany({
                where: {receivingId: {in: [old.id, dest.id]}}
            });
            const ref = "#" + (booking.bookingNumber || booking.id);
            if (links.length !== 2 || links.some(e => e.receivingVoidId != null ||
                e.description?.split(" (")[0] !==
                (e.receivingId === old.id ? "Advance Payment Reversal: " : "Advance Payment: ") + ref))
                return rejectClassification("UNVERIFIED_OWNER_CHANGE");
            // Existing verifier also checks original cash entries, exact amounts,
            // branches, reversal debit, destination credit and cumulative paid.
            verificationBooking = {...booking, customerId:old.customerId,
                billingCustomerId:booking.customerId};
        }
        const verification = await verifyReturnPayments(tx, verificationBooking, {
            excludeReceivingId: receivingId,
            classificationOnly: true
        });

        if (cents(verification.netPaid) !== paid) {
            return rejectClassification("RULE_231");
        }
    } catch {
        return rejectClassification("RULE_234");
    }

    const result = classifyLedgerPayment({
        amount,
        productTotal: product / 100,
        stitchingTotal: stitching / 100,
        bookingTotal: booking.totalAmount,
        previouslyPaid: booking.advanceAmount,
        outstanding: booking.remainingAmount,
        verified: verifiedPaid === paid
    });
    if (needsReplay && result.unclassifiedAmount === 0) {
        const credits = await tx.ledgerentry.findMany({
            where: { receivingId: { in: receipts.map(r => r.id) }, type: "CREDIT" }
        });
        let plan;
        try {
            plan = directPlan(receipts, product, paid, booking, credits, priorProduct);
        } catch {
            return rejectClassification("UNVERIFIED_PRIOR_SPLIT");
        }
        // The caller owns the payment transaction. A failed write must roll it back.
        await savePlan(tx, plan);
    }
    return result;
}
