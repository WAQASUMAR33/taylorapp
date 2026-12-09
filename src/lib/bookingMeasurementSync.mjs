export const MEASUREMENT_FIELDS = Object.freeze([
    "qameez_lambai", "bazoo", "teera", "galaa",
    "chaati", "gheera", "kaf", "gehra_gird",
    "shalwar_lambai", "puhncha", "shalwar_gheera",
    "chaati_around", "kamar_around", "hip_around",
    "kandha", "wskot_lambai", "wskot_teera",
    "wskot_gala", "wskot_chaati", "wskot_kamar",
    "wskot_hip", "front_pocket", "side_pocket",
    "shalwar_pocket"
]);

export function measurementSnapshot(source) {
    return Object.fromEntries(
        MEASUREMENT_FIELDS.map(key => [
            key,
            String(source?.[key] ?? "").trim() || null
        ])
    );
}

export function measurementChanges(previous, latest) {
    const before = measurementSnapshot(previous);
    const after = measurementSnapshot(latest);

    const isWaistcoat =
        String(previous?.stitchingType || "").toUpperCase() === "WAISTCOAT";

    const relevantFields = MEASUREMENT_FIELDS.filter(key =>
        isWaistcoat
            ? key.startsWith("wskot_")
            : !key.startsWith("wskot_")
    );

    return relevantFields
        .filter(key => before[key] !== after[key])
        .map(key => ({
            field: key,
            previous: before[key],
            current: after[key]
        }));
}

export function eligibleMeasurementItem(item) {
    const quantity = Number(item.quantity);
    const returned = Number(item.returnedQuantity ?? 0);

    return item.productId == null &&
        String(item.itemStatus ?? "").toUpperCase() === "PENDING" &&
        Number.isFinite(quantity) &&
        Number.isFinite(returned) &&
        returned >= 0 &&
        quantity > returned;
}

export function eligibleMeasurementBooking(booking) {
    return ![
        "CANCELLED", "RETURNED", "DENIED"
    ].includes(String(booking.status ?? "").toUpperCase());
}

export function outdatedMeasurementItems(booking, latest) {
    if (!latest || !eligibleMeasurementBooking(booking)) {
        return [];
    }

    return (booking.items ?? [])
        .filter(eligibleMeasurementItem)
        .map(item => ({
            itemId: item.id,
            quantity: Number(item.quantity) -
                Number(item.returnedQuantity ?? 0),
            changes: measurementChanges(item, latest)
        }))
        .filter(item => item.changes.length > 0);
}
