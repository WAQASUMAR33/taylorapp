import { calculateDrWarning } from "./drBalanceWarning";

export async function checkDrBalance(tx, {
    customerId,
    newDebt = 0,
    payment = 0,
    discount = 0
}) {
    const id = Number(customerId);

    if (!Number.isInteger(id) || id <= 0) {
        throw new Error("Invalid customer account");
    }

    const customer = await tx.customer.findUnique({
        where: { id },
        select: {
            id: true,
            name: true,
            balance: true,
            accountCategoryId: true
        }
    });

    if (!customer) {
        throw new Error("Customer account not found");
    }

    // Apply only to ordinary customer accounts.
    if (customer.accountCategoryId !== 364) {
        return { requiresWarning: false };
    }

    const warning = calculateDrWarning({
        currentBalance: customer.balance,
        newDebt,
        payment,
        discount
    });

    return {
        ...warning,
        customerId: customer.id,
        customerName: customer.name
    };
}

export async function enforceDrWarning(tx, body, details) {
    const warning = await checkDrBalance(tx, details);

    if (!warning.requiresWarning) {
        return warning;
    }

    const acknowledged =
        body.drWarningAcknowledged === true &&
        String(body.drWarningBalance) === warning.currentBalance &&
        String(body.drWarningResult) === warning.resultingBalance;

    if (!acknowledged) {
        const error = new Error(
            "Please confirm the resulting customer Dr balance."
        );

        error.code = "DR_BALANCE_WARNING";
        error.warning = warning;
        throw error;
    }

    return warning;
}

export function drWarningResponse(error) {
    if (error?.code !== "DR_BALANCE_WARNING") {
        return null;
    }

    return Response.json({
        code: error.code,
        error: error.message,
        warning: error.warning
    }, { status: 409 });
}
