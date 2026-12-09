const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { Prisma } = require("@prisma/client");

const source = fs.readFileSync(
    "src/lib/saleReturnAccounting.mjs", "utf8"
)
.replace('import { Prisma } from "@prisma/client";', "")
.replace(/export function /g, "function ");

const { calculateSaleReturn } = new Function(
    "Prisma",
    source + "\nreturn { calculateSaleReturn };"
)(Prisma);

function calculate(total, paid, remaining, returned, refund) {
    return calculateSaleReturn({
        totalAmount: total,
        advanceAmount: paid,
        remainingAmount: remaining,
        returnAmount: returned,
        cashRefundAmount: refund
    });
}

const cases = [
    ["Unpaid full return", 7600, 0, 7600, 7600, 0,
        [0, 0, 0, 0, 0, 7600, 7600]],

    ["Fully paid full refund", 7600, 7600, 0, 7600, 7600,
        [0, 0, 0, 7600, 0, 0, 0]],

    ["Partially paid full return", 7600, 3000, 4600, 7600, 3000,
        [0, 0, 0, 3000, 0, 4600, 4600]],

    ["Partial refund with retained credit", 7600, 3000, 4600, 7600, 1000,
        [0, 0, 0, 3000, 2000, 4600, 6600]],

    ["Paid return without cash refund", 7600, 3000, 4600, 7600, 0,
        [0, 0, 0, 3000, 3000, 4600, 7600]],

    ["Partial return against outstanding debt", 10000, 3000, 7000, 2000, 0,
        [8000, 3000, 5000, 0, 0, 2000, 2000]],

    ["Partial return with cash refund", 10000, 8000, 2000, 5000, 3000,
        [5000, 5000, 0, 3000, 0, 2000, 2000]],

    ["Partial return retaining customer credit", 10000, 8000, 2000, 5000, 1000,
        [5000, 5000, 0, 3000, 2000, 2000, 4000]],

    ["Decimal precision", 100.25, 40.10, 60.15, 100.25, 40.10,
        [0, 0, 0, 40.10, 0, 60.15, 60.15]]
];

const fields = [
    "newTotal",
    "newAdvance",
    "newRemaining",
    "maximumRefund",
    "customerCredit",
    "debtCancelled",
    "balanceAdjustment"
];

for (const [name, total, paid, remaining, returned, refund, expected] of cases) {
    test(name, () => {
        const result = calculate(
            total, paid, remaining, returned, refund
        );

        assert.deepEqual(
            fields.map(field => Number(result[field])),
            expected
        );

        assert.ok(
            result.newAdvance.plus(result.newRemaining)
                .eq(result.newTotal)
        );
    });
}

const invalidCases = [
    ["Refund without payment", 7600, 0, 7600, 7600, 100],
    ["Refund exceeds paid amount", 7600, 3000, 4600, 7600, 3001],
    ["Return exceeds original bill", 7600, 3000, 4600, 7601, 0],
    ["Inconsistent booking balance", 7600, 3000, 4000, 7600, 0],
    ["Negative refund", 7600, 3000, 4600, 7600, -1],
    ["Zero return value", 7600, 3000, 4600, 0, 0],
    ["Invalid decimal precision", 7600, 3000, 4600, 7600, 10.001],
    ["Refund while debt remains", 10000, 3000, 7000, 2000, 100]
];

for (const [name, ...args] of invalidCases) {
    test(name, () => {
        assert.throws(() => calculate(...args));
    });
}
