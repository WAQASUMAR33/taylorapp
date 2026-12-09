import {
    checkPermission,
    isUserAdmin
} from "@/lib/permissions";

export function canViewSaleReturns(session) {
    if (!session?.user) return false;

    return isUserAdmin(session) ||
        session.user.role === "CASHIER" ||
        checkPermission(session, "sale-returns", "view");
}

export function canSubmitSaleReturn(session) {
    if (!session?.user) return false;

    if (isUserAdmin(session)) return true;
    if (session.user.role === "CASHIER") return true;

    return session.user.role === "STAFF" &&
        checkPermission(session, "sale-returns", "create");
}
