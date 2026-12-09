export async function attachBookingHistorySummary(prisma, bookings) {
    if (!bookings.length) return bookings;

    const ids = bookings.map(b => b.id);
    const summaries = new Map(ids.map(id => [
        id, { edits: 0, returns: 0, voids: 0, measurements: 0 }
    ]));

    const [edits, returns, allocations, measurements] = await Promise.all([
        prisma.bookingedithistory.groupBy({
            by: ["bookingId"],
            where: { bookingId: { in: ids } },
            _count: { _all: true }
        }),
        prisma.sale_return.groupBy({
            by: ["bookingId"],
            where: { bookingId: { in: ids } },
            _count: { _all: true }
        }),
        prisma.ledgerpaymentallocation.findMany({
            where: { bookingId: { in: ids } },
            select: { bookingId: true, receivingId: true }
        }),
        prisma.bookingmeasurementhistory.groupBy({
            by: ["bookingId"],
            where: { bookingId: { in: ids } },
            _count: { _all: true }
        })
    ]);

    for (const row of edits) {
        summaries.get(row.bookingId).edits = row._count._all;
    }

    for (const row of returns) {
        summaries.get(row.bookingId).returns = row._count._all;
    }

    for (const row of measurements) {
        summaries.get(row.bookingId).measurements = row._count._all;
    }

    const receipts = await prisma.receiving.findMany({
        where: {
            voidedAt: { not: null },
            voidRecord: { isNot: null },
            OR: [
                { bookingId: { in: ids } },
                {
                    id: {
                        in: [...new Set(
                            allocations.map(a => a.receivingId)
                        )]
                    }
                }
            ]
        },
        select: { id: true, bookingId: true }
    });

    const voidedIds = new Set(receipts.map(r => r.id));
    const bookingVoids = new Map(ids.map(id => [id, new Set()]));

    for (const receipt of receipts) {
        bookingVoids.get(receipt.bookingId)?.add(receipt.id);
    }

    for (const allocation of allocations) {
        if (voidedIds.has(allocation.receivingId)) {
            bookingVoids.get(allocation.bookingId)
                ?.add(allocation.receivingId);
        }
    }

    return bookings.map(booking => {
        const summary = summaries.get(booking.id);
        summary.voids = bookingVoids.get(booking.id).size;

        return {
            ...booking,
            historyCount:
                summary.edits + summary.returns + summary.voids + summary.measurements,
            historyHasWarning:
                summary.returns > 0 || summary.voids > 0,
            historySummary: summary
        };
    });
}
