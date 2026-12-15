import { wholeBooking, returnShares, splitRupees } from "@/lib/wholeRupees.mjs";
import { Prisma } from "@prisma/client";

export async function priceLinkedSaleReturn(tx, booking, items) {
    const D = Prisma.Decimal;
    const zero = new D(0);

    const previousReturns = await tx.sale_return.findMany({
        where: { bookingId: booking.id },
        include: { items: true }
    });

    const previousTotal = previousReturns.reduce(
        (sum, r) => sum.plus(r.totalAmount),
        zero
    );

    const originalTotal = new D(
        booking.totalAmount
    ).plus(previousTotal);

    const originalItemsTotal = booking.items.reduce(
        (sum, item) => sum.plus(item.totalPrice),
        zero
    );

    if (originalItemsTotal.lte(0) ||
        originalTotal.gt(originalItemsTotal)) {
        throw new Error(
            "Original booking pricing requires review"
        );
    }

    const discountRatio = originalTotal.div(
        originalItemsTotal
    );

    const shares = wholeBooking(booking.id)
        ? returnShares(booking.items, originalTotal) : null;
    let returnTotal = zero;
    const pricedItems = [];

    for (const item of items) {
        const original = item.original;

        const fullValue = shares ? new D(shares.get(original.id)) : new D(original.totalPrice)
            .times(discountRatio)
            .toDecimalPlaces(2);

        const previousValue = previousReturns
            .flatMap(r => r.items)
            .filter(r => r.bookingItemId === original.id)
            .reduce(
                (sum, r) => sum.plus(r.totalPrice),
                zero
            );

        const available = original.quantity.minus(
            original.returnedQuantity
        );

        const remainingValue = fullValue.minus(previousValue);

        if (remainingValue.lt(0)) {
            throw new Error("Previous return pricing requires review");
        }

        const value = item.quantity.equals(available)
            ? remainingValue
            : shares ? new D(splitRupees(remainingValue, available, item.quantity)[0])
            : remainingValue.times(item.quantity)
                .div(available)
                .toDecimalPlaces(2);

        if (value.lte(0)) {
            throw new Error("Return value must be positive");
        }

        pricedItems.push({
            bookingItemId: item.bookingItemId,
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: value.div(item.quantity)
                .toDecimalPlaces(2),
            totalPrice: value,
            costPrice: item.costPrice
        });

        returnTotal = returnTotal.plus(value);
    }

    if (returnTotal.gt(booking.totalAmount)) {
        throw new Error("Return exceeds remaining booking value");
    }

    return {
        items: pricedItems,
        returnTotal
    };
}
