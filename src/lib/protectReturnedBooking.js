import {
    preventDuplicateBookingPayment
} from "@/lib/preventDuplicateBookingPayment";

export async function protectReturnedBooking(tx, bookingIds) {
    const ids = [...new Set(bookingIds.map(Number))]
        .sort((a, b) => a - b);

    if (!ids.length ||
        ids.some(id => !Number.isSafeInteger(id) || id <= 0)) {
        throw new Error("Invalid booking selection");
    }

    for (const id of ids) {
        await tx.$queryRaw`
            SELECT id FROM booking
            WHERE id = ${id}
            FOR UPDATE
        `;
    }

    await preventDuplicateBookingPayment(tx, ids);

    const existingReturn = await tx.sale_return.findFirst({
        where: {
            bookingId: { in: ids }
        },
        select: {
            returnNumber: true
        }
    });

    if (existingReturn) {
        throw new Error(
            `Booking has an approved sale return (${existingReturn.returnNumber}). Financial editing or billing transfer requires accounting review.`
        );
    }
}
