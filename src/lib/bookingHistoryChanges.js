const ignoredFields = new Set([
    "id", "bookingId", "createdAt", "updatedAt",
    "product", "selectedOptions", "booking",
    "costPrice", "cuttingCost", "stitchingCost",
    "materialCost"
]);

const labels = {
    quantity: "Quantity",
    unitPrice: "Unit Price",
    totalPrice: "Total Price",
    discount: "Discount",
    productId: "Product",
    itemStatus: "Item Status",
    itemNote: "Item Notes",
    returnedQuantity: "Returned Quantity",
    lambai: "Length (Lambai)",
    bazoo: "Sleeve (Bazoo)",
    chaati: "Chest (Chaati)",
    teera: "Shoulder (Teera)",
    gala: "Neck (Gala)",
    galaa: "Neck (Gala)",
    gheera: "Gheera",
    kandha: "Kandha",
    kaf: "Cuff",
    puhncha: "Puhncha",
    totalAmount: "Bill Total",
    advanceAmount: "Advance",
    remainingAmount: "Remaining Balance",
    transferredAmount: "Transferred Amount",
    billingCustomerId: "Billing Account",
    customerId: "Customer",
    billStatus: "Bill Status",
    status: "Booking Status",
    notes: "Booking Notes"
};

function label(key) {
    return labels[key] || key
        .replace(/_/g, " ")
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/^./, c => c.toUpperCase());
}

function normalize(value) {
    return value == null || value === ""
        ? ""
        : String(value);
}

function display(value) {
    return normalize(value) || "—";
}

function itemName(item) {
    return item.product?.name ||
        (item.productId
            ? `Product #${item.productId}`
            : "Stitching Item");
}

function options(item) {
    return (item.selectedOptions || []).map(o => ({
        id: String(o.stitchingOptionId),
        price: normalize(o.price),
        name: o.stitchingOption?.name
    })).sort((a, b) =>
        a.id.localeCompare(b.id) ||
        a.price.localeCompare(b.price)
    );
}

function optionKey(item) {
    return JSON.stringify(options(item).map(o => [
        o.id, o.price
    ]));
}

function optionText(item) {
    return options(item).map(o =>
        `${o.name || `Option #${o.id}`} (Rs. ${o.price})`
    ).join(", ") || "None";
}

function compareItems(before, after) {
    const changes = [];
    const keys = new Set([
        ...Object.keys(before),
        ...Object.keys(after)
    ]);

    for (const key of keys) {
        if (ignoredFields.has(key)) continue;

        const a = before[key];
        const b = after[key];

        if (typeof a === "object" && a !== null) continue;
        if (typeof b === "object" && b !== null) continue;

        if (normalize(a) === normalize(b)) continue;

        changes.push({
            field: label(key),
            before: key === "productId"
                ? itemName(before) : display(a),
            after: key === "productId"
                ? itemName(after) : display(b)
        });
    }

    if (optionKey(before) !== optionKey(after)) {
        changes.push({
            field: "Stitching Options",
            before: optionText(before),
            after: optionText(after)
        });
    }

    return changes;
}

export function getBookingHistoryChanges(before, after) {
    const result = {
        bookingChanges: [],
        modified: [],
        added: [],
        removed: [],
        incomplete: false
    };

    if (!before || !after ||
        !Array.isArray(before.items) ||
        !Array.isArray(after.items)) {
        result.incomplete = true;
        return result;
    }

    for (const key of [
        "customerId", "billingCustomerId",
        "totalAmount", "advanceAmount",
        "remainingAmount", "transferredAmount",
        "status", "billStatus", "notes"
    ]) {
        if (normalize(before[key]) !== normalize(after[key])) {
            result.bookingChanges.push({
                field: label(key),
                before: display(before[key]),
                after: display(after[key])
            });
        }
    }

    const previous = [...before.items];
    const revised = [...after.items];

    // Match identical items first, even if IDs changed.
    for (let i = previous.length - 1; i >= 0; i--) {
        const index = revised.findIndex(item =>
            compareItems(previous[i], item).length === 0
        );

        if (index >= 0) {
            previous.splice(i, 1);
            revised.splice(index, 1);
        }
    }

    // Match remaining items only by preserved item ID.
    for (let i = previous.length - 1; i >= 0; i--) {
        const old = previous[i];

        const index = revised.findIndex(item =>
            old.id != null && item.id === old.id
        );

        if (index < 0) continue;

        const current = revised[index];

        result.modified.push({
            name: itemName(current),
            changes: compareItems(old, current)
        });

        previous.splice(i, 1);
        revised.splice(index, 1);
    }

    result.removed = previous.map(item => ({
        name: itemName(item),
        quantity: item.quantity,
        totalPrice: item.totalPrice
    }));

    result.added = revised.map(item => ({
        name: itemName(item),
        quantity: item.quantity,
        totalPrice: item.totalPrice
    }));

    return result;
}
