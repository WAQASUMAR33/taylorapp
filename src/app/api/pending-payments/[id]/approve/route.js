import { wholeBooking, wholeInput } from "@/lib/wholeRupees.mjs";
import { saveDirectReceivingClassification } from "@/lib/saveDirectReceivingClassification";
import { processLinkedSaleReturn } from "@/lib/processLinkedSaleReturn";
import { decimalAmount } from "@/lib/saleReturnAccounting.mjs";
import { enforceDrWarning, drWarningResponse } from "@/lib/checkDrBalance";
import { planBranchPayment } from "@/lib/planBranchPayment";
import { recordBranchPaymentAllocation } from "@/lib/branchPaymentAllocation";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { applyVerifiedBalanceTransfer } from "@/lib/verifiedBalanceTransfer";
import { getVerifiedApprovalBranch } from "@/lib/approvalPin";
import { getNextCustomerId } from "@/lib/customerHelper";
import { allocateLedgerPayment } from "@/lib/allocateLedgerPayment";

function canApprove(session) {
    const role = String(session?.user?.role || "").trim().toUpperCase();
    return role === "ADMIN" || role === "CASHIER" || Boolean(session?.user?.isAdmin);
}

async function getOrCreateCashAccount(tx) {
    let account = await tx.customer.findFirst({ where: { name: "Cash Account" } });
    if (!account) {
        const id = await getNextCustomerId(tx);
        account = await tx.customer.create({
            data: {
                id,
                name: "Cash Account",
                code: "CASH-SYS-001",
                notes: "System cash ledger account"
            }
        });
    }
    return account;
}

async function getOrCreateBankAccount(tx, bankId) {
    const bank = await tx.bank.findUnique({ where: { id: bankId } });
    if (!bank) throw new Error("Selected bank account was not found");

    const name = `Bank Account - ${bank.name}`;
    let account = await tx.customer.findFirst({ where: { name } });
    if (!account) {
        const id = await getNextCustomerId(tx);
        account = await tx.customer.create({
            data: {
                id,
                name,
                code: `BANK-${bankId}`,
                notes: `System receiving account for ${bank.name}`
            }
        });
    }
    return { account, bank };
}

export async function POST(req, { params }) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        if (!canApprove(session)) {
            return NextResponse.json({ error: "Only Cashier or Admin can approve payments" }, { status: 403 });
        }

        const { id: rawId } = await params;
        const id = Number.parseInt(rawId, 10);
        if (!Number.isInteger(id) || id <= 0) {
            return NextResponse.json({ error: "Invalid payment ID" }, { status: 400 });
        }

        const body = await req.json().catch(() => ({}));
        const branchId = await getVerifiedApprovalBranch(req, session);

        if (branchId === null) {
            return NextResponse.json({
                error: "Enter your branch PIN to unlock Cashier Approvals.",
                code: "PIN_REQUIRED"
            }, { status: 403 });
        }
        if (branchId === -1) {
            return NextResponse.json({ error: "Your account has no assigned branch" }, { status: 403 });
        }

        const result = await prisma.$transaction(async tx => {
            const payment = await tx.pendingpayment.findUnique({ where: { id } });
            if (!payment || (branchId !== null && payment.branchId !== branchId)) {
                throw new Error("Pending payment not found in your branch");
            }
            if (payment.status !== "PENDING") {
                throw new Error("This payment has already been processed");
            }

            if (payment.source === "SALE_RETURN") {
                if (wholeBooking(payment.bookingId) && !wholeInput(body.approvedAmount)) {
                    throw new Error("Enter cash refund in whole rupees.");
                }
                const payload = payment.payload || {};

                const approvedAmount = decimalAmount(
                    body.approvedAmount ?? payment.amount,
                    "cash refund"
                );

                if (![1, 2].includes(payment.branchId) ||
                    !payment.bookingId ||
                    !payload.requestId ||
                    !payload.expected ||
                    !Array.isArray(payload.items) ||
                    !payload.items.length) {
                    throw new Error("Invalid pending sale return");
                }

                const claimed = await tx.pendingpayment.updateMany({
                    where: {
                        id: payment.id,
                        status: "PENDING",
                        branchId: payment.branchId
                    },
                    data: {
                        status: "APPROVED",
                        approvedAmount,
                        approvedById: Number(session.user.id),
                        approvedAt: new Date()
                    }
                });

                if (claimed.count !== 1) {
                    throw new Error("Return already processed");
                }

                const result = await processLinkedSaleReturn(tx, {
                    body: {
                        bookingId: payment.bookingId,
                        customerId: payment.customerId,
                        items: payload.items,
                        expected: payload.expected,
                        notes: payload.notes || "",
                        cashRefundAmount: approvedAmount.toFixed(2)
                    },
                    branchId: payment.branchId,
                    actorId: Number(session.user.id),
                    requestId: payload.requestId
                });

                await tx.pendingpayment.update({
                    where: { id: payment.id },
                    data: {
                        payload: {
                            ...payload,
                            saleReturnId: result.saleReturn.id,
                            returnNumber: result.saleReturn.returnNumber,
                            actualCashRefund: approvedAmount.toFixed(2)
                        }
                    }
                });

                return {
                    id: payment.id,
                    status: "APPROVED",
                    source: "SALE_RETURN",
                    approvedAmount,
                    saleReturnId: result.saleReturn.id,
                    returnNumber: result.saleReturn.returnNumber
                };
            }

            if (payment.source === "TRANSFER") {
                const payload = payment.payload || {};
                const submittedAmount = Number(payment.amount);
                const approvedAmount = Number(
                    body.approvedAmount ?? submittedAmount
                );

                if (!Number.isFinite(submittedAmount) ||
                    submittedAmount <= 0 ||
                    approvedAmount !== submittedAmount) {
                    throw new Error(
                        "Transfer amount cannot be changed during approval. Deny and resubmit if correction is required."
                    );
                }

                if (!Array.isArray(payload.allocations) ||
                    !payload.allocations.length) {
                    throw new Error("Missing transfer allocations");
                }

                const allocatedCents = payload.allocations.reduce(
                    (sum, a) => sum + Math.round(Number(a.amount) * 100),
                    0
                );

                if (allocatedCents !== Math.round(submittedAmount * 100)) {
                    throw new Error("Invalid transfer allocation total");
                }

                const claimed = await tx.pendingpayment.updateMany({
                    where: {
                        id,
                        status: "PENDING",
                        ...(branchId !== null ? { branchId } : {})
                    },
                    data: {
                        status: "APPROVED",
                        approvedAmount: submittedAmount,
                        approvedById: Number(session.user.id),
                        approvedAt: new Date()
                    }
                });

                if (claimed.count !== 1) {
                    throw new Error("Transfer has already been processed");
                }

                const transfer = await applyVerifiedBalanceTransfer(tx, {
                    customerId: payment.customerId,
                    targetCustomerId: Number(payload.targetCustomerId),
                    branchId: payment.branchId,
                    allocations: payload.allocations,
                    note: payload.note || ""
                });

                return {
                    id: payment.id,
                    status: "APPROVED",
                    submittedAmount,
                    approvedAmount: submittedAmount,
                    ...transfer
                };
            }

            // Delivery-only verification must not create financial entries.
            if (payment.source === "DELIVERY") {
                if (Number(payment.amount) !== 0 ||
                    Number(body.approvedAmount ?? 0) !== 0) {
                    throw new Error("Delivery-only verification cannot include payment.");
                }

                const verified = await tx.pendingpayment.updateMany({
                    where: {
                        id,
                        status: "PENDING",
                        ...(branchId !== null ? { branchId } : {})
                    },
                    data: {
                        status: "APPROVED",
                        approvedAmount: 0,
                        approvedById: Number(session.user.id),
                        approvedAt: new Date()
                    }
                });

                if (verified.count !== 1) {
                    throw new Error("Delivery has already been verified.");
                }

                return {
                    success: true,
                    message: "Delivery verified successfully",
                    approvedAmount: 0
                };
            }

            if (!["LEDGER", "BOOKING_PAY", "CHECKOUT"].includes(payment.source)) {
                throw new Error("Unsupported payment source");
            }

            const submittedAmount = Number(payment.amount);
            const approvedAmount = body.approvedAmount === undefined || body.approvedAmount === null || body.approvedAmount === ""
                ? submittedAmount
                : Number(body.approvedAmount);

            if (Number.isInteger(submittedAmount) && !wholeInput(approvedAmount)) {
                throw new Error("Enter approval in whole rupees.");
            }
            if (!Number.isFinite(approvedAmount) || approvedAmount <= 0 ||
                approvedAmount > 99999999.99 ||
                Math.abs(approvedAmount * 100 - Math.round(approvedAmount * 100)) > 0.00001) {
                throw new Error("Enter a valid positive payment amount with at most two decimal places");
            }

            const paymentMethod = String(payment.paymentMethod || "CASH").toUpperCase();
            if (!["CASH", "BANK"].includes(paymentMethod)) {
                throw new Error("Unsupported payment method");
            }
            if (paymentMethod === "BANK" && !payment.bankId) {
                throw new Error("A bank must be selected for bank payments");
            }

            await enforceDrWarning(tx, body, {
                customerId: payment.customerId,
                payment: approvedAmount
            });

            const updated = await tx.pendingpayment.updateMany({
                where: {
                    id,
                    status: "PENDING",
                    ...(branchId !== null ? { branchId } : {})
                },
                data: {
                    status: "APPROVED",
                    approvedAmount,
                    approvedById: Number.parseInt(session.user.id, 10),
                    approvedAt: new Date()
                }
            });

            if (updated.count !== 1) {
                throw new Error("This payment was already approved by another cashier");
            }

            const payload = payment.payload && typeof payment.payload === "object"
                ? payment.payload
                : {};
            const customer = await tx.customer.findUnique({
                where: { id: payment.customerId }
            });
            if (!customer) throw new Error("Customer account was not found");

            if (paymentMethod === "BANK") {
                const bank = await tx.bank.findUnique({ where: { id: payment.bankId } });
                if (!bank || !bank.isActive) throw new Error("Invalid or inactive bank account");
            }

            if (payment.source !== "LEDGER") {
                const allocations = payload.allocations;
                if (!Array.isArray(allocations) || allocations.length === 0) {
                    throw new Error("Missing booking allocations");
                }

                let remaining = Math.round(approvedAmount * 100);
                const allocatedTotal = allocations.reduce(
                    (sum, a) => sum + Math.round(Number(a.amount) * 100), 0
                );

                if (allocatedTotal !== Math.round(submittedAmount * 100)) {
                    throw new Error("Invalid payment allocation total");
                }

                const selectedBookings = await tx.booking.findMany({
                    where: {
                        id: { in: allocations.map(a => Number(a.bookingId)) }
                    }
                });

                if (selectedBookings.length !== allocations.length ||
                    selectedBookings.some(b =>
                        !b.isConfirmed ||
                        b.branchId !== payment.branchId ||
                        (b.billingCustomerId || b.customerId) !== payment.customerId ||
                        ["CANCELLED", "RETURNED"].includes(b.status)
                    )) {
                    throw new Error("Invalid or ineligible booking selection");
                }

                const planned = allocations.map(a => {
                    const booking = selectedBookings.find(b => b.id === Number(a.bookingId));
                    const capacity = Math.max(0, Math.round(Number(booking.remainingAmount) * 100));
                    return {
                        ...a,
                        capacity,
                        cents: Math.min(capacity, Math.round(Number(a.amount) * 100))
                    };
                });

                let surplus = Math.max(0, remaining -
                    planned.reduce((sum, a) => sum + a.cents, 0));

                for (const allocation of planned) {
                    const extra = Math.min(surplus, allocation.capacity - allocation.cents);
                    allocation.cents += extra;
                    surplus -= extra;
                }

                for (const allocation of planned) {
                    if (remaining <= 0) break;

                    const booking = await tx.booking.findUnique({
                        where: { id: Number(allocation.bookingId) }
                    });

                    if (!booking ||
                        booking.branchId !== payment.branchId ||
                        (booking.billingCustomerId || booking.customerId) !== payment.customerId ||
                        !booking.isConfirmed ||
                        ["CANCELLED", "RETURNED"].includes(booking.status)) {
                        throw new Error("Booking no longer eligible for payment");
                    }

                    const cents = Math.min(
                        remaining,
                        allocation.cents,
                        Math.max(0, Math.round(Number(booking.remainingAmount) * 100))
                    );

                    if (wholeBooking(booking.id) && cents % 100) {
                        throw new Error("Pay legacy fractional balances separately.");
                    }
                    if (cents === 0) continue;
                    if (!Number.isInteger(cents) || cents < 0) {
                        throw new Error("Invalid booking allocation");
                    }

                    const amount = cents / 100;
                    const oldRemaining = Number(booking.remainingAmount);
                    const oldAdvance = Number(booking.advanceAmount);

                    if (amount > oldRemaining) {
                        throw new Error("Booking balance is insufficient; review payment before approval");
                    }

                    const newRemaining = Math.round((oldRemaining - amount) * 100) / 100;
                    const newAdvance = Math.round((oldAdvance + amount) * 100) / 100;

                    const pendingItems = await tx.booking_item.findMany({
                        where: {
                            bookingId: booking.id,
                            NOT: { itemStatus: "DELIVERED" }
                        },
                        select: {
                            quantity: true,
                            returnedQuantity: true
                        }
                    });

                    const undelivered = pendingItems.filter(
                        item => item.quantity.gt(item.returnedQuantity)
                    ).length;

                    const changed = await tx.booking.updateMany({
                        where: {
                            id: booking.id,
                            isConfirmed: true,
                            branchId: booking.branchId,
                            customerId: booking.customerId,
                            billingCustomerId: booking.billingCustomerId,
                            remainingAmount: booking.remainingAmount,
                            advanceAmount: booking.advanceAmount,
                            status: booking.status
                        },
                        data: {
                            remainingAmount: newRemaining,
                            advanceAmount: newAdvance,
                            billStatus: newRemaining === 0
                                ? "Clear"
                                : booking.status === "TRANSFERRED_TO_LEDGER"
                                    ? booking.billStatus
                                    : "Partially Pending",
                            status: newRemaining === 0 && undelivered === 0
                                ? "PAID"
                                : booking.status
                        }
                    });

                    if (changed.count !== 1) {
                        throw new Error("Booking balance changed; retry approval");
                    }

                    const description = `Approved payment for Booking #${booking.bookingNumber || booking.id}`;
                    const entryDate = new Date();

                    const receiving = await tx.receiving.create({
                        data: {
                            receiptNo: `REC-AP-${payment.id}-${booking.id}`,
                            customerId: customer.id,
                            bookingId: booking.id,
                            amount,
                            paymentMode: paymentMethod,
                            bankId: paymentMethod === "BANK" ? payment.bankId : null,
                            source: "Receiving",
                            branchId: payment.branchId,
                            receivingDate: entryDate,
                            description
                        }
                    });

                    await saveDirectReceivingClassification(
                        tx,
                        booking,
                        receiving
                    );

                    await tx.ledgerentry.create({
                        data: {
                            customerId: customer.id,
                            type: "CREDIT",
                            amount,
                            description,
                            bookingId: booking.id,
                            receivingId: receiving.id,
                            branchId: payment.branchId,
                            entryDate
                        }
                    });

                    await tx.customer.update({
                        where: { id: customer.id },
                        data: { balance: { decrement: amount } }
                    });

                    await recordBranchPaymentAllocation(tx, {
                        receivingId: receiving.id,
                        customerId: customer.id,
                        receivingBranchId: Number(payment.branchId),
                        allocations: [{
                            owningBranchId: Number(payment.branchId),
                            amount: Number(amount).toFixed(2)
                        }],
                        actorId: Number(session.user.id)
                    });

                    const account = paymentMethod === "BANK"
                        ? (await getOrCreateBankAccount(tx, payment.bankId)).account
                        : await getOrCreateCashAccount(tx);

                    await tx.ledgerentry.create({
                        data: {
                            customerId: account.id,
                            type: "DEBIT",
                            amount,
                            description,
                            bookingId: booking.id,
                            receivingId: receiving.id,
                            branchId: payment.branchId,
                            entryDate
                        }
                    });

                    await tx.customer.update({
                        where: { id: account.id },
                        data: { balance: { increment: amount } }
                    });

                    if (paymentMethod === "BANK") {
                        await tx.bank.update({
                            where: { id: payment.bankId },
                            data: { balance: { increment: amount } }
                        });
                    }

                    remaining -= cents;
                }

                if (remaining > 0) {
                    const amount = remaining / 100;
                    const receivingBranchId = Number(payment.branchId);
                    const description =
                        "Approved excess booking payment - customer balance allocation";
                    const entryDate = new Date();

                    const branchAllocations = await planBranchPayment(tx, {
                        customerId: customer.id,
                        receivingBranchId,
                        amount
                    });

                    const receiving = await tx.receiving.create({
                        data: {
                            receiptNo: `REC-AP-${payment.id}-EXCESS`,
                            customerId: customer.id,
                            bookingId: null,
                            amount,
                            paymentMode: paymentMethod,
                            bankId: paymentMethod === "BANK" ? payment.bankId : null,
                            source: "Ledger",
                            branchId: receivingBranchId,
                            receivingDate: entryDate,
                            description
                        }
                    });

                    await tx.ledgerentry.create({
                        data: {
                            customerId: customer.id,
                            type: "CREDIT",
                            amount,
                            description,
                            receivingId: receiving.id,
                            branchId: receivingBranchId,
                            entryDate
                        }
                    });

                    await tx.customer.update({
                        where: { id: customer.id },
                        data: { balance: { decrement: amount } }
                    });

                    await recordBranchPaymentAllocation(tx, {
                        receivingId: receiving.id,
                        customerId: customer.id,
                        receivingBranchId,
                        allocations: branchAllocations,
                        actorId: Number(session.user.id)
                    });

                    const allocationResult = await allocateLedgerPayment(tx, {
                        customerId: customer.id,
                        branchId: receivingBranchId,
                        amount,
                        receivingId: receiving.id,
                        allocatedById: Number(session.user.id),
                        pendingPaymentId: payment.id,
                        branchAllocations
                    });

                    const account = paymentMethod === "BANK"
                        ? (await getOrCreateBankAccount(tx, payment.bankId)).account
                        : await getOrCreateCashAccount(tx);

                    await tx.ledgerentry.create({
                        data: {
                            customerId: account.id,
                            type: "DEBIT",
                            amount,
                            description,
                            receivingId: receiving.id,
                            branchId: receivingBranchId,
                            entryDate
                        }
                    });

                    await tx.customer.update({
                        where: { id: account.id },
                        data: { balance: { increment: amount } }
                    });

                    if (paymentMethod === "BANK") {
                        await tx.bank.update({
                            where: { id: payment.bankId },
                            data: { balance: { increment: amount } }
                        });
                    }

                    await tx.pendingpayment.update({
                        where: { id: payment.id },
                        data: {
                            payload: {
                                ...payload,
                                excessReceivingId: receiving.id,
                                excessAmount: amount,
                                excessAllocations: allocationResult.allocations,
                                excessAllocatedAmount: allocationResult.allocatedAmount,
                                excessUnallocatedAmount: allocationResult.unallocatedAmount
                            }
                        }
                    });

                    remaining = 0;
                }

                return {
                    id: payment.id,
                    status: "APPROVED",
                    submittedAmount,
                    approvedAmount
                };
            }

            const description = payment.description?.trim() || "Payment received through Ledger";
            const entryDate = payload.entryDate ? new Date(payload.entryDate) : payment.submittedAt;
            if (Number.isNaN(entryDate.getTime())) throw new Error("Invalid payment date");

            const today = new Date();
            const datePrefix = `REC-${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, "0")}${String(today.getDate()).padStart(2, "0")}`;
            let suffix = (await tx.receiving.count({
                where: { receiptNo: { startsWith: datePrefix } }
            })) + 1;
            let receiptNo;
            while (true) {
                receiptNo = `${datePrefix}-${String(suffix).padStart(4, "0")}`;
                const exists = await tx.receiving.findUnique({ where: { receiptNo } });
                if (!exists) break;
                suffix++;
            }

            const receiving = await tx.receiving.create({
                data: {
                    receiptNo,
                    customerId: customer.id,
                    bookingId: payment.bookingId || (payload.bookingId ? Number(payload.bookingId) : null),
                    amount: approvedAmount,
                    paymentMode: paymentMethod,
                    bankId: paymentMethod === "BANK" ? payment.bankId : null,
                    source: "Ledger",
                    branchId: payment.branchId,
                    receivingDate: entryDate,
                    description
                }
            });

            await tx.ledgerentry.create({
                data: {
                    customerId: customer.id,
                    type: "CREDIT",
                    amount: approvedAmount,
                    description,
                    purchaseId: payload.purchaseId ? Number(payload.purchaseId) : null,
                    bookingId: payment.bookingId || (payload.bookingId ? Number(payload.bookingId) : null),
                    receivingId: receiving.id,
                    branchId: payment.branchId,
                    entryDate
                }
            });

            await tx.customer.update({
                where: { id: customer.id },
                data: { balance: { decrement: approvedAmount } }
            });

            const branchAllocations = await planBranchPayment(tx, {
                customerId: customer.id,
                receivingBranchId: Number(payment.branchId),
                amount: approvedAmount
            });

            await recordBranchPaymentAllocation(tx, {
                receivingId: receiving.id,
                customerId: customer.id,
                receivingBranchId: Number(payment.branchId),
                allocations: branchAllocations,
                actorId: Number(session.user.id)
            });

            if (customer.name !== "Cash Account" && !customer.name.startsWith("Bank Account")) {
                if (paymentMethod === "BANK") {
                    const { account, bank } = await getOrCreateBankAccount(tx, payment.bankId);
                    await tx.ledgerentry.create({
                        data: {
                            customerId: account.id,
                            type: "DEBIT",
                            amount: approvedAmount,
                            description: `Bank Received from ${customer.name} - ${description}`,
                            bookingId: payment.bookingId || null,
                            receivingId: receiving.id,
                            branchId: payment.branchId,
                            entryDate
                        }
                    });
                    await tx.customer.update({
                        where: { id: account.id },
                        data: { balance: { increment: approvedAmount } }
                    });
                    await tx.bank.update({
                        where: { id: bank.id },
                        data: { balance: { increment: approvedAmount } }
                    });
                } else {
                    const account = await getOrCreateCashAccount(tx);
                    await tx.ledgerentry.create({
                        data: {
                            customerId: account.id,
                            type: "DEBIT",
                            amount: approvedAmount,
                            description: `Cash Received from ${customer.name} - ${description}`,
                            bookingId: payment.bookingId || null,
                            receivingId: receiving.id,
                            branchId: payment.branchId,
                            entryDate
                        }
                    });
                    await tx.customer.update({
                        where: { id: account.id },
                        data: { balance: { increment: approvedAmount } }
                    });
                }
            }

            let allocationResult = null;

            if (customer.name !== "Cash Account" &&
                !customer.name.startsWith("Bank Account") &&
                !payload.purchaseId) {

                allocationResult = await allocateLedgerPayment(tx, {
                    branchAllocations,
                    customerId: customer.id,
                    branchId: payment.branchId,
                    amount: approvedAmount,
                    receivingId: receiving.id,
                    allocatedById: Number(session.user.id),
                    pendingPaymentId: payment.id,
                    preferredBookingId: payment.bookingId ||
                        (payload.bookingId ? Number(payload.bookingId) : null)
                });

                await tx.pendingpayment.update({
                    where: { id: payment.id },
                    data: {
                        payload: {
                            ...payload,
                            ledgerAllocations: allocationResult.allocations,
                            allocatedAmount: allocationResult.allocatedAmount,
                            unallocatedAmount: allocationResult.unallocatedAmount,
                            receivingId: receiving.id
                        }
                    }
                });
            }

            return {
                id: payment.id,
                status: "APPROVED",
                submittedAmount,
                approvedAmount,
                receiptNo,
                allocationResult
            };
        }, { maxWait: 15000, timeout: 30000, isolationLevel: "Serializable" });

        return NextResponse.json({ success: true, payment: result });
    } catch (error) {
        const warningResponse = drWarningResponse(error);
        if (warningResponse) return warningResponse;

        console.error("Pending payment approval failed:", error);
        const message = error.message || "Could not approve payment";
        const status = /not found|already|cannot exceed|greater than zero|unsupported|must be selected|not enabled|invalid payment date/i.test(message)
            ? 400
            : 500;
        return NextResponse.json({ error: message }, { status });
    }
}
