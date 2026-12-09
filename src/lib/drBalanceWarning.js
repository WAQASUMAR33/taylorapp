import { Prisma } from "@prisma/client";

export function calculateDrWarning({
    currentBalance,
    newDebt = 0,
    payment = 0,
    discount = 0
}) {
    const before = new Prisma.Decimal(currentBalance);
    const debt = new Prisma.Decimal(newDebt);
    const paid = new Prisma.Decimal(payment);
    const disc = new Prisma.Decimal(discount);

    const available = before.plus(debt);
    const after = available.minus(paid).minus(disc);

    const previousDr = Prisma.Decimal.max(0, before.negated());
    const resultingDr = Prisma.Decimal.max(0, after.negated());

    return {
        requiresWarning: resultingDr.gt(previousDr),
        currentBalance: before.toFixed(2),
        totalOutstanding: Prisma.Decimal.max(0, available).toFixed(2),
        payment: paid.toFixed(2),
        discount: disc.toFixed(2),
        resultingBalance: after.toFixed(2),
        resultingDr: resultingDr.toFixed(2),
        additionalDr: Prisma.Decimal.max(
            0, resultingDr.minus(previousDr)
        ).toFixed(2)
    };
}
