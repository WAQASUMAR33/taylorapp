import { Prisma } from "@prisma/client";

export function decimalAmount(value, label) {
    const amount = new Prisma.Decimal(value ?? 0);

    if (!amount.isFinite() ||
        amount.lt(0) ||
        amount.decimalPlaces() > 2 ||
        amount.gt("99999999.99")) {
        throw new Error(`Invalid ${label}`);
    }

    return amount;
}

export function calculateSaleReturn({
    totalAmount,
    advanceAmount,
    remainingAmount,
    returnAmount,
    cashRefundAmount
}) {
    const total = decimalAmount(totalAmount, "booking total");
    const paid = decimalAmount(advanceAmount, "paid amount");
    const remaining = decimalAmount(remainingAmount, "outstanding amount");
    const returned = decimalAmount(returnAmount, "return amount");
    const refund = decimalAmount(cashRefundAmount, "cash refund");

    if (!total.equals(paid.plus(remaining))) {
        throw new Error("Booking balance requires review before return");
    }

    if (returned.lte(0) || returned.gt(total)) {
        throw new Error("Invalid return value");
    }

    const newTotal = total.minus(returned);

    const maximumRefund = Prisma.Decimal.max(
        0, paid.minus(newTotal)
    );

    if (refund.gt(maximumRefund)) {
        throw new Error("Cash refund exceeds refundable amount");
    }

    const retainedPayment = paid.minus(refund);

    const newAdvance = Prisma.Decimal.min(
        retainedPayment, newTotal
    );

    const newRemaining = newTotal.minus(newAdvance);

    const customerCredit = retainedPayment.minus(newAdvance);

    const debtCancelled = remaining.minus(newRemaining);

    const balanceAdjustment = returned.minus(refund);

    return {
        newTotal,
        newAdvance,
        newRemaining,
        maximumRefund,
        cashRefund: refund,
        customerCredit,
        debtCancelled,
        balanceAdjustment
    };
}
