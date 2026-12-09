import { getSavedReceivingClassification } from "@/lib/getSavedReceivingClassification";
import { phoneSearchConditions } from "@/lib/customerPhoneSearch.mjs";

/**
 * Helper to compute receiving breakdown according to the business logic:
 * "Developer Notes - Receiving Logic:
 *  First put amount in Product Receiving, and when that gets cleared, add amount in Stitching Receiving.
 *  Formula:
 *  Total Receiving = Product Receiving + Stitching Receiving + Ledger Receiving.
 *  Sale returns:
 *  Only monetary refunds are subtracted from receiving totals."
 */

export function getActualRefundAmount(ret) {
    const mode = String(ret.paymentMode || "").toUpperCase();

    if (!["CASH", "BANK"].includes(mode)) {
        return 0;
    }

    // New returns: use the actual monetary refund.
    // Historical returns: preserve the recorded refund.
    return Number(ret.cashRefundAmount ?? ret.totalAmount ?? 0);
}

export function buildSaleReturnWhere(baseWhere = {}, search = "") {
    const saleReturnWhere = {
        paymentMode: { in: ["CASH", "BANK"] },
        OR: [
            { cashRefundAmount: { gt: 0 } },
            {
                cashRefundAmount: null,
                totalAmount: { gt: 0 }
            }
        ],
        customer: {
            name: { not: "Cash Account" }
        }
    };

    if (baseWhere.branchId) {
        saleReturnWhere.branchId = baseWhere.branchId;
    }

    if (baseWhere.receivingDate) {
        saleReturnWhere.returnDate = baseWhere.receivingDate;
    }

    if (search && search.trim()) {
        const q = search.trim();
        const searchOr = [
            { returnNumber: { contains: q } },
            { notes: { contains: q } },
            {
                customer: {
                    OR: [
                        { name: { contains: q } },
                        ...phoneSearchConditions(q),
                        { code: { contains: q } },
                        { fatherName: { contains: q } },
                        { measurementNo: { contains: q } },
                        { address: { contains: q } }
                    ]
                }
            }
        ];
        const searchNum = parseFloat(q.replace(/[^0-9.]/g, ""));
        if (!isNaN(searchNum) && searchNum > 0) {
            searchOr.push({ totalAmount: searchNum });
            searchOr.push({ cashRefundAmount: searchNum });
        }
        const cleanRet = q.replace(/^(RET|TR|REC|TXN)-?/i, "").trim();
        const retNum = parseInt(cleanRet, 10);
        if (!isNaN(retNum) && retNum > 0) {
            searchOr.push({ id: retNum });
        }
        saleReturnWhere.AND = [{ OR: searchOr }];
    }

    return saleReturnWhere;
}

export function mapSaleReturnToTransaction(ret) {
    const amtNum = getActualRefundAmount(ret);
    const negativeAmt = -Math.abs(amtNum);
    const exactDate = ret.createdAt || ret.returnDate || new Date();
    const d = new Date(exactDate);
    const formattedDate = new Date(
        ret.returnDate || exactDate
    ).toLocaleDateString("en-GB", {
        timeZone: "Asia/Karachi",
        day: "2-digit",
        month: "2-digit",
        year: "numeric"
    });
    const formattedTime = d.toLocaleTimeString("en-US", {
        timeZone: "Asia/Karachi",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
    });

    const simpleId = `RET-${String(ret.id).padStart(4, "0")}`;

    const fatherName = ret.customer?.fatherName || "";
    const measurementNo = ret.customer?.measurementNo || "";
    const accountOver = [fatherName ? `S/O ${fatherName}` : "", `M# ${measurementNo || "—"}`].filter(Boolean).join(" · ");

    const itemsSummary = (ret.items || [])
        .map(i => `${i.product?.name || 'Product'} (x${i.quantity})`)
        .join(', ');

    const actualDescription = ret.notes 
        ? `Sale Return: ${ret.notes}${itemsSummary ? ` [${itemsSummary}]` : ''}`
        : (itemsSummary ? `Product Sale Return: ${itemsSummary}` : `Product Sale Return #${simpleId}`);

    let paymentMethod = "Cash";
    if (ret.paymentMode === "BANK" || (ret.bank && ret.bank.name)) {
        paymentMethod = ret.bank ? `Bank (${ret.bank.name})` : "Bank Account";
    } else if (ret.paymentMode === "LEDGER") {
        paymentMethod = "Ledger Adjustment";
    }

    return {
        id: `return-${ret.id}`,
        returnId: ret.id,
        isReturn: true,
        receiptNo: simpleId,
        rawReceiptNo: ret.returnNumber,
        rawDate: d.toISOString(),
        formattedDate,
        formattedTime,
        source: "Sale Return",
        receivingType: "Sale Return (Refund)",
        sourceRef: `Return #${simpleId}`,
        accountName: ret.customer?.name || "Customer",
        accountOver,
        fatherName,
        measurementNo,
        address: ret.customer?.address || "",
        description: actualDescription,
        rawDescription: ret.notes || "",
        paymentMethod,
        amount: negativeAmt,
        amountDisplay: `-${amtNum.toLocaleString()} PKR`,
        productAmount: negativeAmt,
        stitchingAmount: 0,
        ledgerAmount: 0,
        pendingBalance: 0,
        bookingId: ret.bookingId ?? null,
        bookingNumber: null,
        returnValue: Number(ret.totalAmount || 0),
        cashRefundAmount: amtNum,
        customerId: ret.customerId,
        receivingId: null,
        branch: ret.branch ? { id: ret.branch.id, name: ret.branch.name, code: ret.branch.code } : null
    };
}

export async function calculateReceivingSummary(prisma, baseWhere, search = "") {
    // 1. Fetch matching receivings
    const receivings = await prisma.receiving.findMany({
        where: { ...baseWhere, voidedAt: null },
        select: {
            id: true,
            amount: true,
            bookingId: true,
            receivingDate: true,
            paymentMode: true,
            bankId: true,
            customerId: true,
            source: true,
            classificationVersion: true,
            productReceivingAmount: true,
            stitchingReceivingAmount: true,
            unclassifiedReceivingAmount: true,
            ledgerEntries: {
                where: { type: "DEBIT" },
                select: {
                    amount: true,
                    customerId: true,
                    customer: {
                        select: {
                            code: true,
                            name: true
                        }
                    }
                }
            }
        },
        orderBy: [
            { receivingDate: "desc" },
            { id: "desc" }
        ]
    });

    const bookingIds = [...new Set(receivings.map(r => r.bookingId).filter(Boolean))];

    // 2. Fetch bookings with product items and receivings for sequential allocation
    const bookings = bookingIds.length > 0 ? await prisma.booking.findMany({
        where: { id: { in: bookingIds } },
        select: {
            id: true,
            items: {
                where: { productId: { not: null } },
                select: { totalPrice: true }
            },
            receivings: {
                where: {
                    voidedAt: null,
                    classificationVersion: null
                },
                select: { id: true, amount: true, receivingDate: true, source: true },
                orderBy: [
                    { receivingDate: "asc" },
                    { id: "asc" }
                ]
            }
        }
    }) : [];

    const bookingAllocationMap = new Map(); // recId -> { productAmount, stitchingAmount, ledgerAmount }

    for (const b of bookings) {
        let productTotal = 0;
        for (const it of b.items) {
            productTotal += parseFloat(it.totalPrice || 0);
        }
        let productRemaining = productTotal;

        for (const rec of b.receivings) {

            if ((rec.source || "").toUpperCase() === "TRANSFER") {
                continue;
            }
            const amt = parseFloat(rec.amount || 0);
            const toProd = Math.min(amt, productRemaining);
            const toStitch = amt - toProd;
            productRemaining = Math.max(0, productRemaining - toProd);

            bookingAllocationMap.set(rec.id, {
                productAmount: toProd,
                stitchingAmount: toStitch,
                ledgerAmount: 0
            });
        }
    }

    const savedClassifications =
        await getSavedReceivingClassification(prisma, receivings);

    for (const [id, classification] of savedClassifications) {
        bookingAllocationMap.set(id, classification);
    }

    let unclassifiedReceivingAmount = 0;
    let unclassifiedReceivingCount = 0;

    let totalAmount = 0;
    let totalCount = 0;
    let prodAmount = 0;
    let prodCount = 0;
    let stitchAmount = 0;
    let stitchCount = 0;
    let ledgerAmount = 0;
    let ledgerCount = 0;
    let cashAmount = 0;
    let bankAmount = 0;
    let unclassifiedAmount = 0;
    let unclassifiedCount = 0;


    for (const rec of receivings) {
        if ((rec.source || "").toUpperCase() === "TRANSFER") {
            continue;
        }

        totalCount++;
        const amt = parseFloat(rec.amount || 0);
        totalAmount += amt;

        const mode = (rec.paymentMode || "").toUpperCase();

        if (mode === "BANK") {
            bankAmount += amt;
        } else if (mode === "CASH") {
            cashAmount += amt;
        } else if (mode === "BOTH") {
            let cash = 0;
            let bank = 0;
            let unknown = false;

            for (const entry of rec.ledgerEntries) {
                if (entry.customerId === rec.customerId) {
                    unknown = true;
                    continue;
                }

                const value = Math.round(Number(entry.amount) * 100);

                if (!Number.isSafeInteger(value) || value <= 0) {
                    unknown = true;
                    continue;
                }

                if (
                    entry.customer.name === "Cash Account" &&
                    ["CASH-001", "CASH-SYS-001"].includes(
                        entry.customer.code
                    )
                ) {
                    cash += value;
                } else if (
                    rec.bankId &&
                    entry.customer.code === `BANK-${rec.bankId}` &&
                    entry.customer.name.startsWith("Bank Account -")
                ) {
                    bank += value;
                } else {
                    unknown = true;
                }
            }

            if (
                !unknown &&
                cash > 0 &&
                bank > 0 &&
                cash + bank === Math.round(amt * 100)
            ) {
                cashAmount += cash / 100;
                bankAmount += bank / 100;
            } else {
                unclassifiedAmount += amt;
                unclassifiedCount++;
            }
        } else {
            unclassifiedAmount += amt;
            unclassifiedCount++;
        }

        if (savedClassifications.has(rec.id)) {
            const alloc = savedClassifications.get(rec.id);

            prodAmount += alloc.productAmount;
            stitchAmount += alloc.stitchingAmount;

            unclassifiedReceivingAmount +=
                alloc.unclassifiedReceivingAmount;

            if (alloc.productAmount > 0) prodCount++;
            if (alloc.stitchingAmount > 0) stitchCount++;

            if (alloc.unclassifiedReceivingAmount > 0) {
                unclassifiedReceivingCount++;
            }
        } else if (!rec.bookingId) {
            ledgerAmount += amt;
            ledgerCount++;
        } else {
            const alloc = bookingAllocationMap.get(rec.id) || { productAmount: 0, stitchingAmount: amt, ledgerAmount: 0 };
            prodAmount += alloc.productAmount;
            stitchAmount += alloc.stitchingAmount;
            if (alloc.productAmount > 0) prodCount++;
            if (alloc.stitchingAmount > 0) stitchCount++;
        }
    }

    // 3. Fetch matching sale returns to deduct from receiving totals
    const saleReturnWhere = buildSaleReturnWhere(baseWhere, search);
    const saleReturns = await prisma.sale_return.findMany({
        where: saleReturnWhere,
        select: {
            id: true,
            totalAmount: true,
            cashRefundAmount: true,
            paymentMode: true,
            returnDate: true
        }
    });

    let returnTotalAmount = 0;
    let returnCashAmount = 0;
    let returnBankAmount = 0;
    const returnCount = saleReturns.length;

    for (const ret of saleReturns) {
        const amt = getActualRefundAmount(ret);
        returnTotalAmount += amt;
        if ((ret.paymentMode || "").toUpperCase() === "BANK") {
            returnBankAmount += amt;
        } else {
            returnCashAmount += amt;
        }
    }

    // Subtract sale returns from totals (reflect in minus)
    const finalTotalAmount = totalAmount - returnTotalAmount;
    const finalProductAmount = prodAmount - returnTotalAmount;
    const finalCashAmount = cashAmount - returnCashAmount;
    const finalBankAmount = bankAmount - returnBankAmount;
    const finalTotalCount = totalCount + returnCount;

    return {
        summary: {
            total: { amount: finalTotalAmount, count: finalTotalCount },
            product: { amount: finalProductAmount, count: prodCount + returnCount },
            stitching: { amount: stitchAmount, count: stitchCount },
            ledger: { amount: ledgerAmount, count: ledgerCount },
            cash: { amount: finalCashAmount, count: 0 },
            bank: { amount: finalBankAmount, count: 0 },
            unclassifiedReceiving: {
                amount: unclassifiedReceivingAmount,
                count: unclassifiedReceivingCount
            },
            unclassified: {
                amount: unclassifiedAmount,
                count: unclassifiedCount
            },
            returns: { amount: returnTotalAmount, count: returnCount }
        },
        bookingAllocationMap
    };
}
