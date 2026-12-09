const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { Prisma } = require("@prisma/client");

const D = value => new Prisma.Decimal(value);

const accounting = fs.readFileSync(
    "src/lib/saleReturnAccounting.mjs", "utf8"
)
.replace('import { Prisma } from "@prisma/client";', "")
.replace(/export function /g, "function ");

const { decimalAmount } = new Function(
    "Prisma",
    accounting + "\nreturn { decimalAmount };"
)(Prisma);

const source = fs.readFileSync(
    "src/lib/verifyReturnPayments.js", "utf8"
)
.replace(/^import .*;$/gm, "")
.replace("export async function", "async function");

const verify = new Function(
    "decimalAmount",
    source + "\nreturn verifyReturnPayments;"
)(decimalAmount);

function booking(paid = 0, total = 7600) {
    return {
        id: 100,
        customerId: 10,
        billingCustomerId: null,
        branchId: 1,
        advanceAmount: D(paid),
        totalAmount: D(total)
    };
}

function receipt(amount, extra = {}) {
    return {
        id: 1,
        bookingId: 100,
        customerId: 10,
        branchId: 1,
        paymentMode: "CASH",
        source: "Advance",
        amount: D(amount),
        ...extra
    };
}

function allocation(amount, extra = {}) {
    return {
        receivingId: 1,
        bookingId: 100,
        customerId: 10,
        branchId: 1,
        amount: D(amount),
        ...extra
    };
}

function mockTx(receipts = [], allocations = [], returns = []) {
    return {
        receiving: {
            findMany: async ({ where }) =>
                receipts.filter(r =>
                    where.bookingId !== undefined
                        ? r.bookingId === where.bookingId &&
                          r.id !== where.id?.not
                        : where.id.in.includes(r.id)
                )
        },
        ledgerpaymentallocation: {
            findMany: async ({ where }) =>
                allocations.filter(a =>
                    where.bookingId !== undefined
                        ? a.bookingId === where.bookingId &&
                          a.receivingId !== where.receivingId?.not
                        : a.receivingId === where.receivingId
                )
        },
        sale_return: {
            findMany: async () => returns
        }
    };
}

test("Unpaid booking", async () => {
    const result = await verify(mockTx(), booking());
    assert.equal(Number(result.verifiedAdvance), 0);
});

test("Direct advance payment", async () => {
    const result = await verify(
        mockTx([receipt(3000)]),
        booking(3000)
    );
    assert.equal(Number(result.verifiedAdvance), 3000);
});

test("Multiple direct payments", async () => {
    const result = await verify(
        mockTx([
            receipt(3000),
            receipt(4600, { id: 2 })
        ]),
        booking(7600)
    );
    assert.equal(Number(result.paid), 7600);
});

test("Allocated ledger payment", async () => {
    const result = await verify(
        mockTx(
            [receipt(3000, {
                bookingId: null,
                source: "Ledger"
            })],
            [allocation(3000)]
        ),
        booking(3000)
    );
    assert.equal(Number(result.paid), 3000);
});

test("Recorded advance without receipt rejected", async () => {
    await assert.rejects(
        verify(mockTx(), booking(3000)),
        /does not match actual payments/
    );
});

test("Incorrect advance rejected", async () => {
    await assert.rejects(
        verify(mockTx([receipt(3000)]), booking(7600)),
        /does not match actual payments/
    );
});

test("Cross-branch receipt rejected", async () => {
    await assert.rejects(
        verify(
            mockTx([receipt(3000, { branchId: 2 })]),
            booking(3000)
        ),
        /accounting review/
    );
});

test("Incorrect customer receipt rejected", async () => {
    await assert.rejects(
        verify(
            mockTx([receipt(3000, { customerId: 99 })]),
            booking(3000)
        ),
        /accounting review/
    );
});

test("Transferred payment rejected", async () => {
    await assert.rejects(
        verify(
            mockTx([receipt(3000, { source: "TRANSFER" })]),
            booking(3000)
        ),
        /accounting review/
    );
});

test("Changed billing account rejected", async () => {
    await assert.rejects(
        verify(mockTx(), {
            ...booking(),
            billingCustomerId: 99
        }),
        /accounting review/
    );
});

test("Duplicate direct and allocated receipt rejected", async () => {
    await assert.rejects(
        verify(
            mockTx(
                [receipt(3000)],
                [allocation(3000)]
            ),
            booking(3000)
        ),
        /accounting review/
    );
});

test("Overallocated receipt rejected", async () => {
    await assert.rejects(
        verify(
            mockTx(
                [receipt(3000, { bookingId: null })],
                [
                    allocation(2000),
                    allocation(2000, { bookingId: 101 })
                ]
            ),
            booking(2000)
        ),
        /overallocated/
    );
});

test("Previous cash refund deducted", async () => {
    const result = await verify(
        mockTx(
            [receipt(7600)],
            [],
            [{
                customerId: 10,
                branchId: 1,
                cashRefundAmount: D(3000)
            }]
        ),
        booking(4600, 4600)
    );
    assert.equal(Number(result.netPaid), 4600);
});

test("Previous retained customer credit", async () => {
    const result = await verify(
        mockTx(
            [receipt(7600)],
            [],
            [{
                customerId: 10,
                branchId: 1,
                cashRefundAmount: D(1000)
            }]
        ),
        booking(4600, 4600)
    );
    assert.equal(Number(result.netPaid), 6600);
    assert.equal(Number(result.verifiedAdvance), 4600);
});

test("Refund exceeding actual payments rejected", async () => {
    await assert.rejects(
        verify(
            mockTx(
                [receipt(3000)],
                [],
                [{
                    customerId: 10,
                    branchId: 1,
                    cashRefundAmount: D(4000)
                }]
            ),
            booking()
        ),
        /exceed actual payments/
    );
});

test("Classification excludes current receipt", async () => {
    const result = await verify(
        mockTx([
            receipt(3000),
            receipt(4600, { id: 2 })
        ]),
        booking(3000),
        {
            classificationOnly: true,
            excludeReceivingId: 2
        }
    );
    assert.equal(Number(result.paid), 3000);
});

test("Classification ignores zero-value transfer", async () => {
    const result = await verify(
        mockTx([
            receipt(0, { source: "TRANSFER" })
        ]),
        booking(),
        { classificationOnly: true }
    );
    assert.equal(Number(result.paid), 0);
});

test("Refund still rejects zero-value transfer", async () => {
    await assert.rejects(
        verify(
            mockTx([
                receipt(0, { source: "TRANSFER" })
            ]),
            booking()
        ),
        /accounting review/
    );
});

test("Classification rejects cross-branch transfer", async () => {
    await assert.rejects(
        verify(
            mockTx([
                receipt(0, {
                    source: "TRANSFER",
                    branchId: 2
                })
            ]),
            booking(),
            { classificationOnly: true }
        ),
        /accounting review/
    );
});

test("Unverified nonzero transfer remains blocked", async () => {
    await assert.rejects(
        verify(
            mockTx([
                receipt(5000, { source: "TRANSFER" })
            ]),
            booking(5000),
            { classificationOnly: true }
        ),
        /accounting review/
    );
});

function historicalTransferFixture() {
    const b = {
        ...booking(5000, 9400),
        billingCustomerId: 20
    };

    const receipts = [
        receipt(5000, { id: 1 }),
        receipt(5000, {
            id: 2,
            source: "TRANSFER"
        }),
        receipt(5000, {
            id: 3,
            customerId: 20,
            source: "TRANSFER"
        })
    ];

    const entry = (customerId, type, extra = {}) => ({
        bookingId: 100,
        branchId: 1,
        customerId,
        type,
        amount: D(5000),
        ...extra
    });

    const entries = {
        1: [
            entry(10, "CREDIT"),
            entry(99, "DEBIT", {
                customer: { name: "Cash Account" }
            })
        ],
        2: [
            entry(10, "DEBIT", {
                description: "Advance Payment Reversal: #100"
            })
        ],
        3: [
            entry(20, "CREDIT", {
                description: "Advance Payment: #100"
            })
        ]
    };

    const tx = mockTx(receipts);

    tx.ledgerentry = {
        findMany: async ({ where }) =>
            entries[where.receivingId] || []
    };

    return { b, receipts, entries, tx };
}

test("Verified historical transfer counts cash only once", async () => {
    const { b, tx } = historicalTransferFixture();

    const result = await verify(tx, b, {
        classificationOnly: true
    });

    assert.equal(Number(result.paid), 5000);
});

test("Historical transfer missing ledger credit rejected", async () => {
    const { b, tx, entries } = historicalTransferFixture();
    entries[3] = [];

    await assert.rejects(
        verify(tx, b, { classificationOnly: true }),
        /accounting review/
    );
});

test("Historical transfer mismatched amount rejected", async () => {
    const { b, tx, receipts } = historicalTransferFixture();
    receipts[2].amount = D(4000);

    await assert.rejects(
        verify(tx, b, { classificationOnly: true }),
        /accounting review/
    );
});

test("Historical transfer without original cash entry rejected", async () => {
    const { b, tx, entries } = historicalTransferFixture();
    entries[1].pop();

    await assert.rejects(
        verify(tx, b, { classificationOnly: true }),
        /accounting review/
    );
});

test("Verified historical transfer remains blocked for refunds", async () => {
    const { b, tx } = historicalTransferFixture();

    await assert.rejects(
        verify(tx, b),
        /accounting review/
    );
});

function currentTransferFixture() {
    const b = {
        ...booking(1900, 8900),
        billingCustomerId: 20,
        bookingNumber: "TEST-TRANSFER"
    };

    const before = new Date("2026-12-09T01:00:00Z");
    const transferred = new Date("2026-12-09T02:00:00Z");

    const receipts = [
        receipt(1900, {
            id: 1,
            createdAt: before
        })
    ];

    const entry = (id, customerId, type, amount, extra = {}) => ({
        id,
        bookingId: 100,
        branchId: 1,
        customerId,
        type,
        amount: D(amount),
        ...extra
    });

    const entries = [
        entry(10, 10, "DEBIT", 8900, {
            description: "Booking Order: TEST-TRANSFER"
        }),
        entry(13, 10, "CREDIT", 7000, {
            description: "Booking #TEST-TRANSFER balance transferred to B",
            entryDate: transferred
        }),
        entry(14, 20, "DEBIT", 7000, {
            description: "Booking #TEST-TRANSFER balance transferred from A",
            entryDate: transferred
        })
    ];

    const paymentEntries = [
        entry(11, 10, "CREDIT", 1900),
        entry(12, 99, "DEBIT", 1900, {
            customer: { name: "Cash Account" }
        })
    ];

    const tx = mockTx(receipts);

    tx.ledgerentry = {
        findMany: async ({ where }) =>
            where.receivingId === null
                ? entries
                : where.receivingId === 1
                    ? paymentEntries
                    : []
    };

    return { b, tx, entries, receipts, paymentEntries };
}

test("Current billing transfer preserves original advance", async () => {
    const { b, tx } = currentTransferFixture();

    const result = await verify(tx, b, {
        classificationOnly: true
    });

    assert.equal(Number(result.paid), 1900);
});

test("Current transfer counts subsequent payment only once", async () => {
    const { b, tx, receipts } = currentTransferFixture();

    receipts.push(receipt(7000, {
        id: 2,
        customerId: 20,
        source: "Receiving",
        createdAt: new Date("2026-12-09T03:00:00Z")
    }));

    b.advanceAmount = D(8900);

    const result = await verify(tx, b, {
        classificationOnly: true
    });

    assert.equal(Number(result.paid), 8900);
});

test("Current transfer missing debit rejected", async () => {
    const { b, tx, entries } = currentTransferFixture();
    entries.pop();

    await assert.rejects(
        verify(tx, b, { classificationOnly: true }),
        /accounting review/
    );
});

test("Current transfer incorrect outstanding amount rejected", async () => {
    const { b, tx, entries } = currentTransferFixture();

    entries[1].amount = D(6000);
    entries[2].amount = D(6000);

    await assert.rejects(
        verify(tx, b, { classificationOnly: true }),
        /accounting review/
    );
});

test("Current transfer cross-branch entry rejected", async () => {
    const { b, tx, entries } = currentTransferFixture();
    entries[2].branchId = 2;

    await assert.rejects(
        verify(tx, b, { classificationOnly: true }),
        /accounting review/
    );
});

test("Current transfer missing cash evidence rejected", async () => {
    const { b, tx, paymentEntries } = currentTransferFixture();
    paymentEntries.pop();

    await assert.rejects(
        verify(tx, b, { classificationOnly: true }),
        /accounting review/
    );
});

test("Current transfer remains restricted for refunds", async () => {
    const { b, tx } = currentTransferFixture();

    await assert.rejects(
        verify(tx, b),
        /accounting review/
    );
});
