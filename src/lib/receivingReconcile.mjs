// All calculations are in paisa. Never round a malformed database value into a match.
export function paisa(v) {
    if (v == null || String(v).trim() === "") throw Error("Missing amount");
    const n = Number(v) * 100;
    const x = Math.round(n);
    if (!Number.isSafeInteger(x) || Math.abs(n - x) > 0.00001) throw Error("Invalid amount");
    return x;
}

export function itemSplit(items) {
    const split = [0, 0];
    if (!Array.isArray(items) || !items.length) throw Error("Missing items");
    for (const item of items) {
        const price = paisa(item.totalPrice);
        if (price < 0 || Number(item.returnedQuantity) !== 0 ||
            item.productId === undefined) throw Error("Invalid item");
        split[item.productId == null ? 1 : 0] += price;
    }
    return split;
}

// A non-financial edit can change notes, measurements or status after an advance.
export function neutralEdit(h, b) {
    try {
        const a = h.beforeData, z = h.afterData;
        const owner = b.billingCustomerId || b.customerId;
        return h.bookingId === b.id && h.customerId === b.customerId &&
            h.billingCustomerId === owner && h.branchId === b.branchId &&
            paisa(h.adjustment) === 0 && h.ledgerEntryId == null &&
            paisa(h.previousDiscount) === paisa(h.revisedDiscount) &&
            paisa(h.previousBalance) === paisa(h.revisedBalance) &&
            paisa(h.previousTotal) === paisa(h.revisedTotal) &&
            [a, z].every(s => s.bookingId === b.id && s.branchId === b.branchId &&
                s.customerId === b.customerId && (s.billingCustomerId || s.customerId) === owner &&
                paisa(s.totalAmount) === paisa(h.previousTotal) &&
                paisa(s.advanceAmount) === paisa(h.advanceAmount) &&
                paisa(s.remainingAmount) === paisa(h.previousBalance) &&
                paisa(s.transferredAmount) === 0) &&
            itemSplit(a.items).join() === itemSplit(z.items).join();
    } catch { return false; }
}

export function directPlan(rows, product, paid, booking, credits, oldProduct) {
    const ordered = [...rows].sort((a,b) => +a.createdAt - +b.createdAt || a.id - b.id);
    let used = 0;
    const changes = [];
    for (const r of ordered) {
        const amount = paisa(r.amount);
        const p = paisa(r.productReceivingAmount), s = paisa(r.stitchingReceivingAmount);
        const u = paisa(r.unclassifiedReceivingAmount);
        const owner = booking.billingCustomerId || booking.customerId;
        const matches = credits.filter(c => c.receivingId === r.id);
        if (r.bookingId !== booking.id || r.customerId !== owner || r.voidedAt ||
            !Number.isFinite(+r.createdAt) || r.classificationVersion !== 2 ||
            !["Advance","Receiving"].includes(r.source) || amount <= 0 ||
            Math.min(p,s,u) < 0 || p+s+u !== amount ||
            matches.length !== 1 || matches[0].customerId !== owner ||
            matches[0].bookingId !== booking.id || matches[0].type !== "CREDIT" ||
            matches[0].receivingVoidId != null || paisa(matches[0].amount) !== amount)
            throw Error("Unverified receipt or credit");
        const share = cap => Math.min(amount, Math.max(0, cap - used));
        const next = share(product);
        if (u !== amount && (u !== 0 || (p !== share(oldProduct) && p !== next)))
            throw Error("Unexpected earlier split");
        if (p !== next || u) changes.push({r, product:next, stitching:amount-next});
        used += amount;
    }
    if (used !== paid) throw Error("Payment mismatch");
    return changes;
}

export async function savePlan(tx, changes) {
    for (const {r,product,stitching} of changes) {
        const result = await tx.receiving.updateMany({
            where: {id:r.id, bookingId:r.bookingId, customerId:r.customerId, amount:r.amount,
                updatedAt:r.updatedAt, classificationVersion:2, voidedAt:null,
                productReceivingAmount:r.productReceivingAmount,
                stitchingReceivingAmount:r.stitchingReceivingAmount,
                unclassifiedReceivingAmount:r.unclassifiedReceivingAmount},
            data: {productReceivingAmount:product/100, stitchingReceivingAmount:stitching/100,
                unclassifiedReceivingAmount:0}
        });
        if (result.count !== 1) throw Error("Receipt changed during reconciliation");
    }
}
