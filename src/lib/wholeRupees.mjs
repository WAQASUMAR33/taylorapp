// Decimal text in, integer rupees out. Half ties round away from zero.
function parts(value) {
    if (typeof value === "number" && !Number.isFinite(value)) throw RangeError("Invalid number");
    const match = /^(-?)([0-9]+)(?:\.([0-9]+))?$/.exec(String(value).trim());
    if (!match || match[2].length > 18 || (match[3]?.length || 0) > 18)
        throw RangeError("Invalid decimal");
    return [BigInt(match[1] + match[2] + (match[3] || "")), 10n ** BigInt(match[3]?.length || 0)];
}
function nearest(amount, scale) {
    const a = amount < 0n ? -amount : amount;
    const result = (2n * a + scale) / (2n * scale);
    const value = Number(amount < 0n ? -result : result);
    if (!Number.isSafeInteger(value)) throw RangeError("Amount exceeds safe range");
    return value;
}
export function wholeRupees(value) {
    return nearest(...parts(value));
}
export function lineRupees(rate, quantity, discount = 0) {
    const [r, rs] = parts(rate), [q, qs] = parts(quantity), [d, ds] = parts(discount);
    const net = r*q*ds - d*rs*qs;
    if (r < 0n || q <= 0n || d < 0n || net < 0n) throw RangeError("Invalid line");
    return nearest(net,rs*qs*ds);
}
export function splitRupees(total, quantity, delivered) {
    const [t, ts] = parts(total), [q, qs] = parts(quantity), [a, as] = parts(delivered);
    if (t < 0n || t%ts || q <= 0n || a < 0n || a*qs > q*as) throw RangeError("Invalid split");
    const first = nearest(t*a*qs,ts*q*as);
    return [first, nearest(t,ts)-first];
}

// Captured once from the primary database when preparing the release.
// Do not move the boundary on later builds.
export const lastLegacyBookingId = 5333;
export function wholeBooking(id) {
    return Number.isSafeInteger(Number(id)) && Number(id) > lastLegacyBookingId;
}

// Cash actually tendered must never be silently changed by the server.
export function wholeInput(value) {
    if (value == null || value === "") return true;
    return ["string","number"].includes(typeof value) &&
        /^\d+(?:\.0+)?$/.test(String(value).trim()) &&
        Number.isSafeInteger(Number(value)) && Number(value) <= 99999999;
}

export function grossRupees(price, qty, enabled) {
    if (!enabled) return Number(price) * Number(qty);
    // A number field can be incomplete while the operator is typing.
    try { return lineRupees(price, qty); }
    catch { return 0; }
}

export function divideLine(value, quantity, part, enabled) {
    if (enabled) return splitRupees(value, quantity, part);
    const first = Math.round(Number(value) * (part / quantity) * 100) / 100;
    return [first, Math.round((Number(value)-first)*100)/100];
}

// Allocate the discount exactly once. Any remainder stays on the final line.
export function returnShares(items, total) {
    const result = new Map();
    const sorted = [...items].sort((a,b) => a.id - b.id);
    let weight = sorted.reduce((n,i) => n + Number(i.totalPrice), 0);
    let due = Number(total);
    if (!Number.isSafeInteger(due) || due < 0 || due > weight) throw Error("Invalid original total");
    for (const i of sorted) {
        const price = Number(i.totalPrice);
        if (!Number.isSafeInteger(price) || price < 0) throw Error("Invalid original line");
        const share = weight ? splitRupees(due, weight, price)[0] : 0;
        result.set(i.id, share);
        weight -= price;
        due -= share;
    }
    return result;
}
