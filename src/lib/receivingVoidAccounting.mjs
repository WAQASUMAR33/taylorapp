function cents(value) {
    const number = Number(value);
    const result = Math.round(number * 100);

    if (value == null || !Number.isFinite(number) ||
        !Number.isSafeInteger(result) ||
        Math.abs(number * 100 - result) > 0.00001) {
        throw new Error("Invalid accounting amount");
    }

    return result;
}

export function calculateReceivingVoid({
    amount,
    customerBalance,
    voidType
}) {
    const payment = cents(amount);
    const balance = cents(customerBalance);

    if (payment <= 0) {
        throw new Error("Invalid receiving amount");
    }

    if (!["RESTORE_BALANCE", "KEEP_BALANCE"].includes(voidType)) {
        throw new Error("Select a valid void type");
    }

    const restore = voidType === "RESTORE_BALANCE";

    return {
        originalAmount: payment / 100,
        receivingAdjustment: -payment / 100,
        cashBankAdjustment: -payment / 100,
        customerBalanceBefore: balance / 100,
        customerBalanceAfter:
            (balance + (restore ? payment : 0)) / 100,
        customerAdjustment: restore ? payment / 100 : 0,
        nonCashAdjustment: restore ? 0 : payment / 100
    };
}
