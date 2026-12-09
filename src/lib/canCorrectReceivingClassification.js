export function canCorrectReceivingClassification(actor, receipt) {
    if (!actor?.isActive || !receipt) {
        return false;
    }

    if (actor.role === "ADMIN") {
        return true;
    }

    if (actor.role !== "CASHIER") {
        return false;
    }

    const branchId = Number(actor.branchId);

    if (
        ![1, 2].includes(branchId) ||
        branchId !== Number(receipt.branchId)
    ) {
        return false;
    }

    let permissions = actor.permissions;

    if (typeof permissions === "string") {
        try {
            permissions = JSON.parse(permissions);
        } catch {
            return false;
        }
    }

    return permissions?.["receiving-transactions"]
        ?.classify_receiving === true;
}
