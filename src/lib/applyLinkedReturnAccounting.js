import {
    adjustCustomerBranchBalance
} from "@/lib/customerBranchAccounting";

export async function applyLinkedReturnAccounting(tx, {
    booking,
    billingId,
    saleReturn,
    calculation,
    returnAmount,
    branchId
}) {
    const refund = calculation.cashRefund;

    const cashAccount = refund.gt(0)
        ? await tx.customer.findFirst({
            where: { name: "Cash Account" }
        })
        : null;

    if (refund.gt(0) && !cashAccount) {
        throw new Error("Cash Account is missing");
    }

    const clothValue = saleReturn.items
        .filter(item => item.productId != null)
        .reduce(
            (sum, item) => sum.plus(item.totalPrice),
            returnAmount.minus(returnAmount)
        );

    const stitchingValue = saleReturn.items
        .filter(item => item.productId == null)
        .reduce(
            (sum, item) => sum.plus(item.totalPrice),
            returnAmount.minus(returnAmount)
        );

    if (!clothValue.plus(stitchingValue).eq(returnAmount)) {
        throw new Error("Return accounting totals do not match");
    }

    for (const [amount, description] of [
        [clothValue, "Product Sale Return"],
        [stitchingValue, "Stitching Cancellation"]
    ]) {
        if (amount.gt(0)) {
            await tx.ledgerentry.create({
                data: {
                    customerId: billingId,
                    bookingId: booking.id,
                    branchId,
                    type: "CREDIT",
                    amount,
                    saleReturnId: saleReturn.id,
                    description:
                        `${description}: ${booking.bookingNumber} | ${saleReturn.returnNumber}`
                }
            });
        }
    }

    if (refund.gt(0)) {
        await tx.ledgerentry.create({
            data: {
                customerId: billingId,
                bookingId: booking.id,
                branchId,
                type: "DEBIT",
                amount: refund,
                saleReturnId: saleReturn.id,
                description:
                    `Refund cash paid for Return: ${saleReturn.returnNumber}`
            }
        });

        await tx.ledgerentry.create({
            data: {
                customerId: cashAccount.id,
                branchId,
                type: "CREDIT",
                amount: refund,
                saleReturnId: saleReturn.id,
                description:
                    `Cash refund: ${saleReturn.returnNumber}`
            }
        });

        await tx.customer.update({
            where: { id: cashAccount.id },
            data: {
                balance: { decrement: refund }
            }
        });
    }

    await tx.customer.update({
        where: { id: billingId },
        data: {
            balance: {
                decrement: calculation.balanceAdjustment
            }
        }
    });

    await adjustCustomerBranchBalance(tx, {
        customerId: billingId,
        branchId,
        adjustment: calculation.balanceAdjustment
            .negated().toFixed(2)
    });

    const updatedItems = await tx.booking_item.findMany({
        where: { bookingId: booking.id }
    });

    const activeItems = updatedItems.filter(
        item => item.quantity.gt(item.returnedQuantity)
    );

    let status = booking.status;

    if (activeItems.length === 0) {
        if (!calculation.newTotal.isZero()) {
            throw new Error("Returned booking total requires review");
        }

        status = updatedItems.some(
            item => item.productId == null
        ) ? "CANCELLED" : "RETURNED";
    } else if (activeItems.every(
        item => item.itemStatus === "DELIVERED"
    )) {
        status = calculation.newRemaining.isZero()
            ? "PAID"
            : "TRANSFERRED_TO_LEDGER";
    } else if (activeItems.some(
        item => item.itemStatus === "DELIVERED"
    )) {
        status = "PARTIALLY_DELIVERED";
    } else {
        status = [
            "PENDING",
            "MEASUREMENT_TAKEN",
            "CUTTING",
            "STITCHING",
            "TRIAL",
            "READY"
        ].includes(booking.status)
            ? booking.status
            : "PENDING";
    }

    const billStatus = calculation.newRemaining.isZero()
        ? "Clear"
        : status === "TRANSFERRED_TO_LEDGER"
            ? "Transferred To Ledger"
            : calculation.newAdvance.isZero()
                ? "Pending"
                : "Partially Pending";

    return tx.booking.update({
        where: { id: booking.id },
        data: {
            totalAmount: calculation.newTotal,
            advanceAmount: calculation.newAdvance,
            remainingAmount: calculation.newRemaining,
            status,
            billStatus
        }
    });
}
