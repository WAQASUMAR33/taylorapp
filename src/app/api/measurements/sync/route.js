import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkPermission, isUserAdmin } from "@/lib/permissions";
import { createHash } from "node:crypto";

import {
    measurementSnapshot,
    outdatedMeasurementItems
} from "@/lib/bookingMeasurementSync.mjs";

async function getActor() {
    const session = await getServerSession(authOptions);

    if (!session?.user?.id) return null;

    const isAdmin = isUserAdmin(session);
    const branchId = Number(session.user.branchId);

    const allowed = isAdmin ||
        checkPermission(session, "measurements", "edit") ||
        checkPermission(session, "measurements", "create") ||
        checkPermission(session, "customers", "edit");

    if (!allowed) return null;


    return {
        id: Number(session.user.id),
        isAdmin,
        branchId
    };
}

async function resolveSelectedBranch(db, actor, rawBranchId) {
    const branchId = Number(rawBranchId);

    if (!Number.isInteger(branchId) || branchId <= 0) {
        return { error: "A valid branch must be selected.", status: 400 };
    }

    if (!actor.isAdmin && branchId !== actor.branchId) {
        return {
            error: "آپ صرف اپنے برانچ کی بکنگ تبدیل کر سکتے ہیں۔",
            status: 403
        };
    }

    const branch = await db.branch.findUnique({
        where: { id: branchId },
        select: { id: true, isActive: true }
    });

    if (!branch || !branch.isActive) {
        return { error: "Selected branch is unavailable.", status: 400 };
    }

    return { branchId };
}

async function getCandidates(tx, customerId, branchId) {
    const latest = await tx.measurement.findFirst({
        where: { customerId },
        orderBy: [
            { takenAt: "desc" },
            { id: "desc" }
        ]
    });

    if (!latest) {
        return {
            latest: null,
            revision: null,
            bookings: []
        };
    }

    const bookings = await tx.booking.findMany({
        where: {
            customerId,
            branchId,
            status: {
                notIn: ["CANCELLED", "RETURNED"]
            }
        },
        include: {
            items: { orderBy: { id: "asc" } }
        },
        orderBy: { id: "desc" }
    });

    const partialItems = bookings.flatMap(b => b.items)
        .filter(i => i.productId == null &&
            Number(i.returnedQuantity) > 0 &&
            Number(i.quantity) > Number(i.returnedQuantity));

    const snapshots = partialItems.length
        ? await tx.sale_return_item.findMany({
            where: {
                bookingItemId: {
                    in: partialItems.map(i => i.id)
                },
                productId: null
            },
            select: {
                bookingItemId: true,
                quantity: true,
                measurementSnapshot: true
            }
        })
        : [];

    const safePartialIds = new Set(
        partialItems.filter(item => {
            const returns = snapshots.filter(
                r => r.bookingItemId === item.id
            );

            return returns.length > 0 &&
                returns.every(r =>
                    r.measurementSnapshot &&
                    typeof r.measurementSnapshot === "object" &&
                    !Array.isArray(r.measurementSnapshot)
                ) &&
                returns.reduce(
                    (sum, r) => sum.plus(r.quantity),
                    item.returnedQuantity.minus(item.returnedQuantity)
                ).eq(item.returnedQuantity);
        }).map(i => i.id)
    );

    const blockedIds = new Set(
        partialItems.filter(i => !safePartialIds.has(i.id))
            .map(i => i.id)
    );

    const blockedBookings = bookings.flatMap(booking => {
        const blocked = outdatedMeasurementItems(booking, latest)
            .filter(i => blockedIds.has(i.itemId));

        return blocked.length ? [{
            bookingId: booking.id,
            bookingNumber: booking.bookingNumber,
            blockedSuits: blocked.reduce(
                (sum, item) => sum + item.quantity, 0
            )
        }] : [];
    });

    const candidates = bookings.map(booking => {
        const items = outdatedMeasurementItems(booking, latest)
            .filter(i => !blockedIds.has(i.itemId));

        return {
            bookingId: booking.id,
            bookingNumber: booking.bookingNumber,
            bookingDate: booking.bookingDate,
            branchId: booking.branchId,
            totalSuits: booking.items
                .filter(item => item.productId == null)
                .reduce((sum, item) =>
                    sum + Number(item.quantity), 0),
            eligibleSuits: items.reduce(
                (sum, item) => sum + item.quantity, 0
            ),
            items
        };
    }).filter(booking => booking.items.length > 0);

    const revision = createHash("sha256")
        .update(JSON.stringify({
            measurementId: latest.id,
            branchId,
            updatedAt: latest.updatedAt,
            measurements: measurementSnapshot(latest),
            candidates
        }))
        .digest("hex");

    return {
        latest,
        revision,
        bookings: candidates,
        blockedBookings
    };
}

export async function GET(req) {
    try {
        const actor = await getActor();

        if (!actor) {
            return NextResponse.json(
                { error: "آپ کو ناپ تبدیل کرنے کی اجازت نہیں ہے۔" },
                { status: 403 }
            );
        }

        const params = new URL(req.url).searchParams;
        const customerId = Number(params.get("customerId"));
        const branchResult = await resolveSelectedBranch(
            prisma, actor, params.get("branchId")
        );

        if (branchResult.error) {
            return NextResponse.json(
                { error: branchResult.error },
                { status: branchResult.status }
            );
        }

        if (!Number.isInteger(customerId) || customerId <= 0) {
            return NextResponse.json(
                { error: "Invalid customer." },
                { status: 400 }
            );
        }

        const result = await getCandidates(
            prisma, customerId, branchResult.branchId
        );

        return NextResponse.json({
            ...result,
            isAdmin: actor.isAdmin,
            branchId: branchResult.branchId
        });
    } catch (error) {
        console.error("Measurement preview failed:", error);

        return NextResponse.json(
            { error: "بکنگز کے ناپ چیک نہیں ہو سکے۔" },
            { status: 500 }
        );
    }
}

export async function POST(req) {
    try {
        const actor = await getActor();

        if (!actor) {
            return NextResponse.json(
                { error: "آپ کو ناپ تبدیل کرنے کی اجازت نہیں ہے۔" },
                { status: 403 }
            );
        }

        const body = await req.json();
        const customerId = Number(body.customerId);
        const branchResult = await resolveSelectedBranch(
            prisma, actor, body.branchId
        );

        if (branchResult.error) {
            return NextResponse.json(
                { error: branchResult.error },
                { status: branchResult.status }
            );
        }

        if (!Number.isInteger(customerId) ||
            customerId <= 0 ||
            !Array.isArray(body.bookingIds) ||
            !body.bookingIds.length ||
            typeof body.revision !== "string") {
            return NextResponse.json(
                { error: "Invalid measurement update request." },
                { status: 400 }
            );
        }

        const bookingIds = [...new Set(
            body.bookingIds.map(Number)
        )];

        if (bookingIds.some(id =>
            !Number.isInteger(id) || id <= 0
        )) {
            return NextResponse.json(
                { error: "Invalid booking selection." },
                { status: 400 }
            );
        }

        const result = await prisma.$transaction(async tx => {
            const preview = await getCandidates(
                tx, customerId, branchResult.branchId
            );

            if (!preview.latest ||
                preview.revision !== body.revision) {
                throw new Error(
                    "ناپ یا بکنگ کی معلومات تبدیل ہو گئی ہیں۔ دوبارہ چیک کریں۔"
                );
            }

            const selected = preview.bookings.filter(
                booking => bookingIds.includes(booking.bookingId)
            );

            if (selected.length !== bookingIds.length) {
                throw new Error(
                    "منتخب بکنگز میں سے کچھ اب تبدیل نہیں ہو سکتیں۔"
                );
            }

            const latestData = measurementSnapshot(preview.latest);
            let updatedSuits = 0;

            for (const booking of selected) {
                if (booking.branchId !== branchResult.branchId) {
                    throw new Error("Booking branch validation failed.");
                }

                const beforeData = [];
                const afterData = [];

                for (const item of booking.items) {
                    const current = await tx.booking_item.findUnique({
                        where: { id: item.itemId }
                    });

                    if (!current ||
                        current.bookingId !== booking.bookingId ||
                        current.productId != null ||
                        current.itemStatus !== "PENDING") {
                        throw new Error(
                            "بکنگ کی حالت تبدیل ہو گئی ہے۔ دوبارہ کوشش کریں۔"
                        );
                    }

                    beforeData.push({
                        itemId: item.itemId,
                        quantity: item.quantity,
                        measurements: measurementSnapshot(current)
                    });

                    const changedFields = Object.fromEntries(
                        item.changes.map(change => [
                            change.field,
                            latestData[change.field]
                        ])
                    );

                    await tx.booking_item.update({
                        where: { id: item.itemId },
                        data: changedFields
                    });

                    afterData.push({
                        itemId: item.itemId,
                        quantity: item.quantity,
                        measurements: {
                            ...measurementSnapshot(current),
                            ...changedFields
                        }
                    });

                    updatedSuits += item.quantity;
                }

                await tx.booking.update({
                    where: { id: booking.bookingId },
                    data: { updatedAt: new Date() }
                });

                const historyData = {
                    customerId,
                    branchId: booking.branchId,
                    updatedById: actor.id,
                    measurementId: preview.latest.id,
                    beforeData,
                    afterData,
                    updatedSuits: booking.eligibleSuits,
                    updatedAt: new Date()
                };

                await tx.bookingmeasurementhistory.upsert({
                    where: {
                        bookingId: booking.bookingId
                    },
                    create: {
                        bookingId: booking.bookingId,
                        ...historyData
                    },
                    update: historyData
                });
            }

            return {
                updatedBookings: selected.length,
                updatedSuits
            };
        }, {
            isolationLevel: "Serializable",
            timeout: 20000
        });

        return NextResponse.json({
            success: true,
            ...result
        });

    } catch (error) {
        console.error("Measurement synchronization failed:", error);

        return NextResponse.json(
            {
                error: "ناپ تبدیل نہیں ہو سکے۔ معلومات دوبارہ چیک کریں۔"
            },
            { status: 409 }
        );
    }
}
