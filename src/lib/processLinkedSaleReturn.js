import { wholeBooking, wholeInput } from "@/lib/wholeRupees.mjs";
import { measurementSnapshot } from "@/lib/bookingMeasurementSync.mjs";
import { enforceWalkInRefund } from "@/lib/walkInCustomer";
import {
    validateLinkedSaleReturn
} from "@/lib/validateLinkedSaleReturn";
import {
    priceLinkedSaleReturn
} from "@/lib/priceLinkedSaleReturn";
import {
    calculateSaleReturn
} from "@/lib/saleReturnAccounting.mjs";
import {
    applyLinkedReturnStock
} from "@/lib/applyLinkedReturnStock";
import {
    applyLinkedReturnAccounting
} from "@/lib/applyLinkedReturnAccounting";

export async function processLinkedSaleReturn(
    tx, { body, branchId, actorId, requestId }
) {
    const validated =
        await validateLinkedSaleReturn(tx, {
            bookingId: body.bookingId,
            customerId: body.customerId,
            branchId,
            items: body.items
        });

    const { booking, billingId } = validated;

    if (wholeBooking(booking.id) && !wholeInput(body.cashRefundAmount)) {
        throw new Error("Enter refund in whole rupees.");
    }
    const priced = await priceLinkedSaleReturn(
        tx, booking, validated.items
    );

    const returnItemsWithSnapshots = await Promise.all(
        priced.items.map(async item => {
            if (item.productId != null) return item;

            const original = await tx.booking_item.findUnique({
                where: { id: item.bookingItemId }
            });

            if (!original ||
                original.bookingId !== booking.id ||
                original.productId != null) {
                throw new Error("Invalid stitching return item");
            }

            return {
                ...item,
                measurementSnapshot: measurementSnapshot(original)
            };
        })
    );

    const expected = body.expected;

    if (!expected ||
        expected.totalAmount == null ||
        expected.advanceAmount == null ||
        expected.remainingAmount == null ||
        expected.returnAmount == null ||
        !booking.totalAmount.eq(expected.totalAmount) ||
        !booking.advanceAmount.eq(expected.advanceAmount) ||
        !booking.remainingAmount.eq(expected.remainingAmount) ||
        !priced.returnTotal.eq(expected.returnAmount)) {
        throw new Error(
            "Booking amounts have changed. Reopen the return and review the updated calculation."
        );
    }

    const calculation = calculateSaleReturn({
        totalAmount: booking.totalAmount,
        advanceAmount: booking.advanceAmount,
        remainingAmount: booking.remainingAmount,
        returnAmount: priced.returnTotal,
        cashRefundAmount: body.cashRefundAmount
    });

        enforceWalkInRefund(validated.walkIn, calculation);

    const now = new Date();

    const prefix =
        `RET-${now.getFullYear()}${String(
            now.getMonth() + 1
        ).padStart(2, "0")}-`;

    const previous = await tx.sale_return.findFirst({
        where: {
            returnNumber: { startsWith: prefix }
        },
        orderBy: { returnNumber: "desc" },
        select: { returnNumber: true }
    });

    const sequence = previous
        ? Number(previous.returnNumber.split("-").pop()) + 1
        : 1;

    if (!Number.isSafeInteger(sequence) ||
        sequence < 1 || sequence > 9999) {
        throw new Error("Return numbering requires review");
    }

    const returnNumber = prefix +
        String(sequence).padStart(4, "0");

    const saleReturn = await tx.sale_return.create({
        data: {
            returnNumber,
            requestId,
            bookingId: booking.id,
            customerId: billingId,
            branchId,
            createdById: actorId,
            returnDate: now,
            totalAmount: priced.returnTotal,
            cashRefundAmount: calculation.cashRefund,
            paymentMode: calculation.cashRefund.gt(0)
                ? "CASH" : "LEDGER",
            bankId: null,
            notes: String(body.notes || "").trim() || null,
            items: {
                create: returnItemsWithSnapshots
            }
        },
        include: { items: true }
    });

    await applyLinkedReturnStock(tx, {
        booking,
        saleReturn,
        items: priced.items,
        branchId,
        actorId
    });

    const updatedBooking =
        await applyLinkedReturnAccounting(tx, {
            booking,
            billingId,
            saleReturn,
            calculation,
            returnAmount: priced.returnTotal,
            branchId
        });

    return {
        saleReturn,
        booking: updatedBooking,
        calculation
    };
}
