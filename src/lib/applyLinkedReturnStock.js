export async function applyLinkedReturnStock(tx, {
    booking,
    saleReturn,
    items,
    branchId,
    actorId
}) {
    for (const item of items) {
        const original = await tx.booking_item.findUnique({
            where: { id: item.bookingItemId }
        });

        if (!original ||
            original.bookingId !== booking.id ||
            original.productId !== item.productId) {
            throw new Error("Original booking item mismatch");
        }

        const available = original.quantity.minus(
            original.returnedQuantity
        );

        if (item.quantity.lte(0) ||
            item.quantity.gt(available)) {
            throw new Error("Return quantity exceeds available stock");
        }

        const updated = await tx.booking_item.updateMany({
            where: {
                id: original.id,
                returnedQuantity: original.returnedQuantity
            },
            data: {
                returnedQuantity: {
                    increment: item.quantity
                }
            }
        });

        if (updated.count !== 1) {
            throw new Error("Item changed. Refresh and try again");
        }

        // Stitching cancellation has no inventory impact.
        if (item.productId == null) {
            continue;
        }

        await tx.product.update({
            where: { id: item.productId },
            data: {
                quantity: { increment: item.quantity }
            }
        });

        const branchStock = await tx.branch_product_stock.upsert({
            where: {
                branchId_productId: {
                    branchId,
                    productId: item.productId
                }
            },
            create: {
                branchId,
                productId: item.productId,
                quantity: item.quantity
            },
            update: {
                quantity: { increment: item.quantity }
            }
        });

        await tx.stockmovement.create({
            data: {
                productId: item.productId,
                branchId,
                type: "IN",
                quantity: item.quantity,
                bookingId: booking.id,
                saleReturnId: saleReturn.id,
                customerId: booking.customerId,
                movementReason: "SALE_RETURN",
                userId: actorId,
                previousQuantity: branchStock.quantity.minus(
                    item.quantity
                ),
                remainingQuantity: branchStock.quantity,
                notes: `Sale Return: ${saleReturn.returnNumber} | Booking: ${booking.bookingNumber}`
            }
        });
    }
}
