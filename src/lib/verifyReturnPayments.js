import { decimalAmount } from "@/lib/saleReturnAccounting.mjs";

export async function verifyReturnPayments(
    tx, booking, {
        excludeReceivingId = null,
        classificationOnly = false,
        allowZeroBillingTransferVoid = false
    } = {}
) {
    const billingId = booking.billingCustomerId || booking.customerId;
    const branchId = booking.branchId;

    if (!classificationOnly &&
        !allowZeroBillingTransferVoid &&
        billingId !== booking.customerId) {
        throw new Error(
            "Booking with changed billing account requires accounting review."
        );
    }

    const direct = await tx.receiving.findMany({
        where: {
            bookingId: booking.id,
            ...(excludeReceivingId != null
                ? { id: { not: excludeReceivingId } }
                : {})
        },
        include: { voidRecord: true }
    });

    const allocations = await tx.ledgerpaymentallocation.findMany({
        where: {
            bookingId: booking.id,
            ...(excludeReceivingId != null
                ? { receivingId: { not: excludeReceivingId } }
                : {})
        }
    });

    const allocatedReceipts = allocations.length
        ? await tx.receiving.findMany({
            where: {
                id: {
                    in: allocations.map(a => a.receivingId)
                }
            },
            include: { voidRecord: true }
        })
        : [];

    const receiptMap = new Map(
        allocatedReceipts.map(r => [r.id, r])
    );

    const safeVoidTransfers = new Set();

    if (allowZeroBillingTransferVoid &&
        billingId !== booking.customerId) {

        const transfers = direct.filter(
            r => r.source === "TRANSFER"
        );

        const reversal = transfers.find(
            r => r.customerId === booking.customerId
        );

        const target = transfers.find(
            r => r.customerId === billingId
        );

        if (transfers.length !== 2 ||
            !reversal || !target ||
            transfers.some(r =>
                !r.amount.eq(0) ||
                r.voidedAt ||
                r.branchId !== branchId
            ) ||
            direct.some(r =>
                r.source !== "TRANSFER" &&
                (r.customerId !== billingId ||
                 r.id <= Math.max(reversal.id, target.id))
            ) ||
            allocations.some(a =>
                a.customerId !== billingId ||
                a.receivingId <= Math.max(
                    reversal.id, target.id
                )
            )) {
            throw new Error(
                "Billing transfer requires accounting review."
            );
        }

        safeVoidTransfers.add(reversal.id);
        safeVoidTransfers.add(target.id);
    }

    const verifiedTransfers = new Set();
    const verifiedOldPayments = new Set();

    if (classificationOnly && billingId !== booking.customerId) {
        const transfers = direct.filter(r => r.source === "TRANSFER");
        const oldPayments = direct.filter(r =>
            r.source !== "TRANSFER" &&
            r.customerId === booking.customerId
        );

        if (transfers.length === 0 && oldPayments.length) {
            const fail = () => {
                throw new Error(
                    "Billing transfer requires accounting review."
                );
            };

            if (allocations.length) fail();

            const reference = booking.bookingNumber || booking.id;

            const entries = await tx.ledgerentry.findMany({
                where: {
                    bookingId: booking.id,
                    receivingId: null
                }
            });

            const transferEntries = entries.filter(e =>
                e.description?.startsWith(
                    `Booking #${reference} balance transferred `
                )
            );

            if (transferEntries.length !== 2) fail();

            const debit = transferEntries.find(e =>
                e.type === "DEBIT" &&
                e.customerId === billingId &&
                e.description.startsWith(
                    `Booking #${reference} balance transferred from `
                )
            );

            const credit = transferEntries.find(e =>
                e.type === "CREDIT" &&
                e.customerId === booking.customerId &&
                e.description.startsWith(
                    `Booking #${reference} balance transferred to `
                )
            );

            if (!debit || !credit ||
                debit.branchId !== branchId ||
                credit.branchId !== branchId ||
                !debit.amount.gt(0) ||
                !debit.amount.eq(credit.amount) ||
                new Date(debit.entryDate).getTime() !==
                    new Date(credit.entryDate).getTime()) fail();

            let originalPaid = decimalAmount(0, "original payments");

            for (const r of oldPayments) {
                if (r.branchId !== branchId ||
                    r.voidedAt ||
                    r.paymentMode !== "CASH" ||
                    !["Advance", "Receiving"].includes(r.source) ||
                    !r.amount.gt(0) ||
                    !r.createdAt ||
                    !(new Date(r.createdAt).getTime() <=
                      new Date(credit.entryDate).getTime())) fail();

                const paymentEntries =
                    await tx.ledgerentry.findMany({
                        where: { receivingId: r.id },
                        include: { customer: true }
                    });

                if (paymentEntries.length !== 2 ||
                    paymentEntries.some(e =>
                        e.bookingId !== booking.id ||
                        e.branchId !== branchId ||
                        !e.amount.eq(r.amount)
                    ) ||
                    !paymentEntries.some(e =>
                        e.type === "CREDIT" &&
                        e.customerId === booking.customerId
                    ) ||
                    !paymentEntries.some(e =>
                        e.type === "DEBIT" &&
                        e.customerId !== booking.customerId &&
                        e.customer?.name === "Cash Account"
                    )) fail();

                originalPaid = originalPaid.plus(r.amount);
                verifiedOldPayments.add(r.id);
            }

            const sourceEntries = entries.filter(e =>
                e.customerId === booking.customerId &&
                e.branchId === branchId &&
                e.id < credit.id
            );

            let sourceDebt = decimalAmount(0, "source debt");

            for (const e of sourceEntries) {
                if (!["DEBIT", "CREDIT"].includes(e.type) ||
                    !e.amount.gt(0)) fail();

                sourceDebt = e.type === "DEBIT"
                    ? sourceDebt.plus(e.amount)
                    : sourceDebt.minus(e.amount);
            }

            if (!sourceDebt.minus(originalPaid).eq(credit.amount)) {
                fail();
            }

            if (direct.some(r =>
                r.customerId === billingId &&
                (!r.createdAt ||
                 !(new Date(r.createdAt).getTime() >=
                   new Date(debit.entryDate).getTime()))
            )) fail();

        } else if (transfers.some(r => r.amount.gt(0)) ||
            oldPayments.length) {

            const fail = () => {
                throw new Error("Billing transfer requires accounting review.");
            };

            if (transfers.length !== 2 || allocations.length) fail();

            const reversal = transfers.find(r =>
                r.customerId === booking.customerId
            );

            const credit = transfers.find(r =>
                r.customerId === billingId
            );

            if (!reversal || !credit ||
                transfers.some(r =>
                    r.branchId !== branchId ||
                    r.voidedAt ||
                    !r.amount.gt(0)
                ) ||
                !reversal.amount.eq(credit.amount)) fail();

            let originalPaid = decimalAmount(0, "original payments");

            for (const r of oldPayments) {
                if (r.branchId !== branchId ||
                    r.voidedAt ||
                    r.paymentMode !== "CASH" ||
                    !["Advance", "Receiving"].includes(r.source) ||
                    !r.amount.gt(0) ||
                    r.id >= reversal.id ||
                    r.id >= credit.id) fail();

                const entries = await tx.ledgerentry.findMany({
                    where: { receivingId: r.id },
                    include: { customer: true }
                });

                if (entries.length !== 2 ||
                    entries.some(e =>
                        e.branchId !== branchId ||
                        e.bookingId !== booking.id ||
                        !e.amount.eq(r.amount)
                    ) ||
                    !entries.some(e =>
                        e.type === "CREDIT" &&
                        e.customerId === booking.customerId
                    ) ||
                    !entries.some(e =>
                        e.type === "DEBIT" &&
                        e.customerId !== booking.customerId &&
                        e.customer?.name === "Cash Account"
                    )) fail();

                originalPaid = originalPaid.plus(r.amount);
                verifiedOldPayments.add(r.id);
            }

            if (!originalPaid.eq(reversal.amount)) fail();

            for (const [r, type, prefix] of [
                [reversal, "DEBIT", "Advance Payment Reversal:"],
                [credit, "CREDIT", "Advance Payment:"]
            ]) {
                const entries = await tx.ledgerentry.findMany({
                    where: { receivingId: r.id }
                });

                if (entries.length !== 1) fail();

                const e = entries[0];

                if (e.bookingId !== booking.id ||
                    e.branchId !== branchId ||
                    e.customerId !== r.customerId ||
                    e.type !== type ||
                    !e.amount.eq(r.amount) ||
                    !e.description?.startsWith(prefix)) fail();

                verifiedTransfers.add(r.id);
            }
        }
    }

    const seen = new Set();
    let paid = decimalAmount(0, "verified payments");

    function validateReceipt(receipt) {
        if (!receipt ||
            (receipt.customerId !== billingId &&
             !verifiedOldPayments.has(receipt.id)) ||
            receipt.branchId !== branchId ||
            !["CASH", "BANK", "BOTH"].includes(receipt.paymentMode) ||
            receipt.source === "TRANSFER" ||
            !receipt.amount.gt(0)) {
            throw new Error(
                "Payment history requires accounting review."
            );
        }
    }

    function skipVoidedReceipt(receipt) {
        if (!receipt?.voidedAt) return false;

        if (receipt.voidRecord?.voidType !== "RESTORE_BALANCE") {
            throw new Error(
                "Booking contains a voided payment with a non-cash adjustment. Accounting review required before refund."
            );
        }

        return true;
    }

    for (const receipt of direct) {
        if (skipVoidedReceipt(receipt)) continue;

        if (
            classificationOnly &&
            receipt.source === "Ledger" &&
            allocations.some(a => a.receivingId === receipt.id)
        ) {
            continue;
        }

        if (receipt.source === "TRANSFER") {
            if (allowZeroBillingTransferVoid &&
                safeVoidTransfers.has(receipt.id)) {
                continue;
            }

            if (classificationOnly &&
                verifiedTransfers.has(receipt.id)) {
                continue;
            }

            if (
                classificationOnly &&
                receipt.amount.eq(0) &&
                receipt.branchId === branchId &&
                !receipt.voidedAt &&
                [booking.customerId, billingId].includes(receipt.customerId) &&
                !allocations.some(a => a.receivingId === receipt.id)
            ) {
                continue;
            }

            throw new Error(
                "Transferred payment requires accounting review."
            );
        }

        validateReceipt(receipt);

        if (seen.has(receipt.id)) {
            throw new Error("Duplicate payment reference");
        }

        seen.add(receipt.id);
        paid = paid.plus(receipt.amount);
    }

    for (const allocation of allocations) {
        const receipt = receiptMap.get(allocation.receivingId);

        if (skipVoidedReceipt(receipt)) continue;

        validateReceipt(receipt);

        if (seen.has(receipt.id) ||
            (receipt.bookingId != null &&
                !(classificationOnly &&
                  receipt.source === "Ledger" &&
                  receipt.bookingId === booking.id)) ||
            allocation.customerId !== billingId ||
            allocation.branchId !== branchId ||
            !allocation.amount.gt(0) ||
            allocation.amount.gt(receipt.amount)) {
            throw new Error(
                "Payment allocation requires accounting review."
            );
        }

        const allAllocations =
            await tx.ledgerpaymentallocation.findMany({
                where: { receivingId: receipt.id }
            });

        const allocatedTotal = allAllocations.reduce(
            (sum, item) => sum.plus(item.amount),
            decimalAmount(0, "allocated payments")
        );

        if (allocatedTotal.gt(receipt.amount)) {
            throw new Error("Receipt is overallocated");
        }

        seen.add(receipt.id);
        paid = paid.plus(allocation.amount);
    }

    const previousReturns = await tx.sale_return.findMany({
        where: { bookingId: booking.id }
    });

    let refunded = decimalAmount(0, "previous refunds");

    for (const ret of previousReturns) {
        if (ret.cashRefundAmount == null ||
            ret.customerId !== billingId ||
            ret.branchId !== branchId) {
            throw new Error(
                "Previous return requires accounting review."
            );
        }

        refunded = refunded.plus(ret.cashRefundAmount);
    }

    const netPaid = paid.minus(refunded);

    if (netPaid.lt(0)) {
        throw new Error("Previous refunds exceed actual payments");
    }

    const expectedAdvance = netPaid.gt(booking.totalAmount)
        ? booking.totalAmount
        : netPaid;

    if (!expectedAdvance.eq(booking.advanceAmount)) {
        throw new Error(
            "Recorded advance does not match actual payments. Accounting review required."
        );
    }

    return {
        paid,
        refunded,
        netPaid,
        verifiedAdvance: expectedAdvance
    };
}
