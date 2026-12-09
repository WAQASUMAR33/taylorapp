const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { Prisma } = require("@prisma/client");

const source = fs.readFileSync(
    "src/lib/walkInCustomer.js", "utf8"
).replace(/export /g, "");

const {
    isWalkInCustomer,
    validateWalkInReturn,
    enforceWalkInRefund
} = new Function(source + `
    return {
        isWalkInCustomer,
        validateWalkInReturn,
        enforceWalkInRefund
    };
`)();

const D = value => new Prisma.Decimal(value);

function booking(overrides = {}) {
    return {
        customerId: 46733,
        billingCustomerId: null,
        totalAmount: D(10000),
        advanceAmount: D(10000),
        remainingAmount: D(0),
        items: [{ productId: 178 }],
        ...overrides
    };
}

function tx(code = "CUST-4455") {
    return {
        customer: {
            findMany: async () => [
                { id: 46733, code }
            ]
        }
    };
}

test("Dinga walk-in recognized", () => {
    assert.equal(
        isWalkInCustomer({ code: "CUST-4455" }), true
    );
});

test("Kharian walk-in recognized", () => {
    assert.equal(
        isWalkInCustomer({ code: "CUST-7200" }), true
    );
});

test("Regular customer unaffected", async () => {
    assert.equal(
        await validateWalkInReturn(
            tx("CUST-9999"), booking()
        ), false
    );
});

test("Fully paid walk-in eligible", async () => {
    assert.equal(
        await validateWalkInReturn(tx(), booking()), true
    );
});

test("Unpaid walk-in blocked", async () => {
    await assert.rejects(
        validateWalkInReturn(tx(), booking({
            advanceAmount: D(0),
            remainingAmount: D(10000)
        })), /incomplete or inconsistent/
    );
});

test("Inconsistent walk-in balance blocked", async () => {
    await assert.rejects(
        validateWalkInReturn(tx(), booking({
            remainingAmount: D(10000)
        })), /incomplete or inconsistent/
    );
});

test("Historical stitching blocked", async () => {
    await assert.rejects(
        validateWalkInReturn(tx(), booking({
            items: [{ productId: null }]
        })), /stitching/
    );
});

test("Changed billing account blocked", async () => {
    await assert.rejects(
        validateWalkInReturn(tx(), booking({
            billingCustomerId: 999
        })), /billing transfer/
    );
});

test("Full eligible refund accepted", () => {
    assert.doesNotThrow(() =>
        enforceWalkInRefund(true, {
            cashRefund: D(4000),
            maximumRefund: D(4000),
            customerCredit: D(0)
        })
    );
});

test("Partial walk-in refund rejected", () => {
    assert.throws(() =>
        enforceWalkInRefund(true, {
            cashRefund: D(2000),
            maximumRefund: D(4000),
            customerCredit: D(2000)
        }), /full eligible refund/
    );
});

test("Zero walk-in refund rejected", () => {
    assert.throws(() =>
        enforceWalkInRefund(true, {
            cashRefund: D(0),
            maximumRefund: D(4000),
            customerCredit: D(4000)
        }), /full eligible refund/
    );
});

test("Regular customer can retain credit", () => {
    assert.doesNotThrow(() =>
        enforceWalkInRefund(false, {
            cashRefund: D(0),
            maximumRefund: D(4000),
            customerCredit: D(4000)
        })
    );
});
