import { Prisma } from "@prisma/client";

export async function validateReceivingVoid(tx, receivingId) {
    const D = Prisma.Decimal;
    const zero = new D(0);

    if (!Number.isSafeInteger(receivingId) || receivingId <= 0) {
        throw new Error("Invalid transaction ID");
    }

    const receipt = await tx.receiving.findUnique({
        where: { id: receivingId },
        include: {
            customer: true,
            voidRecord: true,
            ledgerEntries: {
                include: { customer: true }
            }
        }
    });

    if (!receipt) {
        throw new Error("Transaction not found");
    }

    if (receipt.voidedAt || receipt.voidRecord) {
        throw new Error("Transaction is already voided");
    }

    if (!["Advance", "Receiving", "Ledger"].includes(receipt.source) ||
        !["CASH", "BANK", "BOTH"].includes(receipt.paymentMode) ||
        !receipt.amount.gt(0)) {
        throw new Error("Transaction requires accounting review");
    }

    if (![1, 2].includes(receipt.branchId)) {
        throw new Error("Invalid transaction branch");
    }

    // Only verified regular customer accounts are supported.
    if (receipt.customer.accountCategoryId !== 364) {
        throw new Error(
            "This account requires manual accounting review."
        );
    }

    if (receipt.ledgerEntries.some(
        e => e.branchId !== receipt.branchId
    )) {
        throw new Error(
            "Ledger branch does not match receiving branch."
        );
    }

    const customerCredits = receipt.ledgerEntries.filter(
        e => e.customerId === receipt.customerId &&
            e.type === "CREDIT"
    );

    const accountDebits = receipt.ledgerEntries.filter(
        e => e.customerId !== receipt.customerId &&
            e.type === "DEBIT"
    );

    const sum = rows => rows.reduce(
        (total, row) => total.plus(row.amount),
        zero
    );

    if (!sum(customerCredits).eq(receipt.amount) ||
        !sum(accountDebits).eq(receipt.amount) ||
        customerCredits.length + accountDebits.length !==
            receipt.ledgerEntries.length ||
        receipt.ledgerEntries.some(e => !e.amount.gt(0))) {
        throw new Error("Original ledger entries do not reconcile");
    }

    const cashEntries = accountDebits.filter(
        e => e.customer.name === "Cash Account" &&
            ["CASH-001", "CASH-SYS-001"].includes(
                e.customer.code
            ) &&
            e.customer.accountCategoryId !== 364
    );

    const bankEntries = accountDebits.filter(
        e => receipt.bankId &&
            e.customer.code === `BANK-${receipt.bankId}`
    );

    if (cashEntries.length + bankEntries.length !==
        accountDebits.length) {
        throw new Error("Unknown receiving account");
    }

    const cashAmount = sum(cashEntries);
    const bankAmount = sum(bankEntries);

    if (
        (receipt.paymentMode === "CASH" &&
            !cashAmount.eq(receipt.amount)) ||
        (receipt.paymentMode === "BANK" &&
            !bankAmount.eq(receipt.amount)) ||
        (receipt.paymentMode === "BOTH" &&
            (!cashAmount.gt(0) || !bankAmount.gt(0)))
    ) {
        throw new Error("Payment method does not match ledger");
    }

    const bookingAllocations =
        await tx.ledgerpaymentallocation.findMany({
            where: { receivingId }
        });

    const branchAllocations =
        await tx.branchpaymentallocation.findMany({
            where: { receivingId }
        });

    if (sum(bookingAllocations).gt(receipt.amount)) {
        throw new Error("Booking allocations exceed receipt amount");
    }

    if (receipt.customer.accountCategoryId === 364 &&
        !sum(branchAllocations).eq(receipt.amount)) {
        throw new Error("Branch allocations do not reconcile");
    }

    return {
        receipt,
        customerCredits,
        accountDebits,
        cashAmount,
        bankAmount,
        bookingAllocations,
        branchAllocations
    };
}
