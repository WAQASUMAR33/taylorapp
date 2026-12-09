import { verifyVoidBranchBalances } from "@/lib/verifyVoidBranchBalances";
import { receivingVoidFingerprint } from "@/lib/receivingVoidFingerprint";
import { getNextCustomerId } from "@/lib/customerHelper";
import { validateReceivingVoid } from "@/lib/validateReceivingVoid";
import { validateVoidBookings } from "@/lib/validateVoidBookings";
import { calculateReceivingVoid } from "@/lib/receivingVoidAccounting.mjs";
import { adjustCustomerBranchBalance } from "@/lib/customerBranchAccounting";

export async function processReceivingVoid(tx, {
    receivingId,
    actorId,
    voidType,
    reason,
    fingerprint
}) {
    reason = String(reason || "").trim();

    if (!reason || reason.length > 2000) {
        throw new Error("A valid void reason is required.");
    }

    await tx.$queryRaw`
        SELECT id FROM receiving
        WHERE id = ${receivingId}
        FOR UPDATE
    `;

    const initial = await validateReceivingVoid(tx, receivingId);

    // Lock the customer and all affected financial accounts.
    const accountIds = [...new Set([
        initial.receipt.customerId,
        ...initial.accountDebits.map(e => e.customerId)
    ])].sort((a, b) => a - b);

    for (const accountId of accountIds) {
        const locked = await tx.$queryRaw`
            SELECT id FROM customer
            WHERE id = ${accountId}
            FOR UPDATE
        `;

        if (locked.length !== 1) {
            throw new Error("Financial account not found.");
        }
    }

    if (initial.bankAmount.gt(0)) {
        const lockedBank = await tx.$queryRaw`
            SELECT id FROM bank
            WHERE id = ${initial.receipt.bankId}
            FOR UPDATE
        `;

        if (lockedBank.length !== 1) {
            throw new Error("Bank account not found.");
        }
    }

    // Revalidate after acquiring financial account locks.
    const verified = await validateReceivingVoid(tx, receivingId);
    const affected = await validateVoidBookings(tx, verified);

    const currentFingerprint = receivingVoidFingerprint(
        verified,
        affected,
        voidType
    );

    if (fingerprint !== currentFingerprint) {
        throw new Error("STALE_VOID_PREVIEW");
    }


    const {
        receipt,
        customerCredits,
        accountDebits,
        bankAmount,
        branchAllocations
    } = verified;

    // Protect payments affected by related or unlinked returns.
    const existingReturn = await tx.sale_return.findFirst({
        where: {
                    customerId: receipt.customerId,
                    ...(receipt.bookingId
                        ? {
                            OR: [
                                { bookingId: null },
                                { bookingId: receipt.bookingId }
                            ]
                        }
                        : {})
                },
        select: { id: true }
    });

    if (existingReturn) {
        throw new Error(
            "Related or unlinked sale return requires accounting review."
        );
    }

    if (
        voidType === "RESTORE_BALANCE" &&
        ["CUST-4455", "CUST-7200"].includes(receipt.customer.code)
    ) {
        throw new Error(
            "Cannot restore outstanding debt to a walk-in customer."
        );
    }

    const calculation = calculateReceivingVoid({
        amount: receipt.amount,
        customerBalance: receipt.customer.balance,
        voidType
    });

    const branchBalancesBefore = await verifyVoidBranchBalances(
        tx, receipt.customerId, receipt.customer.balance
    );

    const restore = voidType === "RESTORE_BALANCE";
    const now = new Date();

    const audit = await tx.receivingvoid.create({
        data: {
            receivingId,
            customerId: receipt.customerId,
            branchId: receipt.branchId,
            voidType,
            originalAmount: receipt.amount,
            reason,
            voidedById: actorId,
            voidedAt: now,
            customerBalanceBefore: calculation.customerBalanceBefore,
            customerBalanceAfter: calculation.customerBalanceAfter,
            beforeData: JSON.parse(JSON.stringify({
                receipt,
                affected,
                branchAllocations
            })),
            afterData: {}
        }
    });

    const changed = await tx.receiving.updateMany({
        where: { id: receivingId, voidedAt: null },
        data: { voidedAt: now }
    });

    if (changed.count !== 1) {
        throw new Error("Transaction is already voided.");
    }

    // Reverse the original ledger entries.
    for (const entry of [...customerCredits, ...accountDebits]) {
        const type = entry.type === "CREDIT" ? "DEBIT" : "CREDIT";

        await tx.ledgerentry.create({
            data: {
                customerId: entry.customerId,
                type,
                amount: entry.amount,
                description: `Void receipt ${receipt.receiptNo || receipt.id}`,
                bookingId: entry.bookingId,
                branchId: entry.branchId,
                receivingVoidId: audit.id,
                voidEntryType: "REVERSAL",
                entryDate: now
            }
        });

        await tx.customer.update({
            where: { id: entry.customerId },
            data: {
                balance: {
                    increment: type === "DEBIT"
                        ? entry.amount
                        : entry.amount.negated()
                }
            }
        });
    }

    if (bankAmount.gt(0)) {
        await tx.bank.update({
            where: { id: receipt.bankId },
            data: {
                balance: { decrement: bankAmount }
            }
        });
    }

    if (restore) {
        for (const allocation of branchAllocations) {
            await adjustCustomerBranchBalance(tx, {
                customerId: receipt.customerId,
                branchId: allocation.owningBranchId,
                adjustment: allocation.amount
            });
        }

        for (const row of affected) {
            const { booking } = row;

            await tx.booking.update({
                where: { id: booking.id },
                data: {
                    advanceAmount: row.revisedAdvance,
                    remainingAmount: row.revisedRemaining,
                    billStatus: row.revisedAdvance.eq(0)
                        ? "Pending"
                        : "Partially Pending",
                    status: booking.status === "PAID"
                        ? "TRANSFERRED_TO_LEDGER"
                        : booking.status
                }
            });
        }
    } else {
        // Record a matching non-cash adjustment debit.
        const accounts = await tx.customer.findMany({
            where: { code: "SYS-VOID-ADJ" }
        });

        if (accounts.length > 1) {
            throw new Error("Duplicate void adjustment accounts.");
        }

        let adjustmentAccount = accounts[0];

        if (!adjustmentAccount) {
            adjustmentAccount = await tx.customer.create({
                data: {
                    id: await getNextCustomerId(tx),
                    name: "Payment Void Adjustment Account",
                    code: "SYS-VOID-ADJ",
                    notes: "System account for non-cash payment void adjustments"
                }
            });
        }

        if (
            adjustmentAccount.name !== "Payment Void Adjustment Account" ||
            adjustmentAccount.accountCategoryId === 364 ||
            adjustmentAccount.id === receipt.customerId
        ) {
            throw new Error("Invalid void adjustment account.");
        }

        await tx.ledgerentry.create({
            data: {
                customerId: adjustmentAccount.id,
                type: "DEBIT",
                amount: receipt.amount,
                description: `Non-cash adjustment for voided receipt ${receipt.receiptNo || receipt.id}`,
                branchId: receipt.branchId,
                receivingVoidId: audit.id,
                voidEntryType: "ADJUSTMENT_OFFSET",
                entryDate: now
            }
        });

        await tx.customer.update({
            where: { id: adjustmentAccount.id },
            data: {
                balance: { increment: receipt.amount }
            }
        });

        // Preserve the customer balance without recording cash.
        await tx.ledgerentry.create({
            data: {
                customerId: receipt.customerId,
                type: "CREDIT",
                amount: receipt.amount,
                description: `Non-cash adjustment for voided receipt ${receipt.receiptNo || receipt.id}`,
                branchId: receipt.branchId,
                receivingVoidId: audit.id,
                voidEntryType: "NON_CASH_ADJUSTMENT",
                entryDate: now
            }
        });

        await tx.customer.update({
            where: { id: receipt.customerId },
            data: {
                balance: { decrement: receipt.amount }
            }
        });
    }

    const customer = await tx.customer.findUnique({
        where: { id: receipt.customerId },
        select: { balance: true }
    });

    if (!customer.balance.eq(calculation.customerBalanceAfter)) {
        throw new Error("Void balance verification failed.");
    }

    const branchBalancesAfter = await verifyVoidBranchBalances(
        tx, receipt.customerId, customer.balance
    );

    for (const before of branchBalancesBefore) {
        const after = branchBalancesAfter.find(
            row => Number(row.branchId) === Number(before.branchId)
        );

        let expected = before.balance;

        if (restore) {
            for (const allocation of branchAllocations) {
                if (
                    Number(allocation.owningBranchId) ===
                    Number(before.branchId)
                ) {
                    expected = expected.plus(allocation.amount);
                }
            }
        }

        if (!after || !after.balance.eq(expected)) {
            throw new Error("Void branch adjustment verification failed.");
        }
    }

    await tx.receivingvoid.update({
        where: { id: audit.id },
        data: {
            afterData: JSON.parse(JSON.stringify({
                calculation,
                customerBalance: customer.balance,
                branchBalancesBefore,
                branchBalancesAfter,
                bookings: await tx.booking.findMany({
                    where: {
                        id: {
                            in: affected.map(row => row.booking.id)
                        }
                    }
                })
            }))
        }
    });

    return {
        success: true,
        voidId: audit.id,
        calculation
    };
}
