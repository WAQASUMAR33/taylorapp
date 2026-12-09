import prisma from "@/lib/prisma";
import { checkPermission } from "@/lib/permissions";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function GET(req, { params }) {
    try {
        const session = await getServerSession(authOptions);

        if (!session?.user) {
            return NextResponse.json({
                error: "براہِ کرم دوبارہ لاگ اِن کریں۔"
            }, { status: 401 });
        }

        const role = String(session.user.role || "").trim().toUpperCase();
        const isAdmin = role === "ADMIN";
        const canView = isAdmin ||
            role === "CASHIER" ||
            Boolean(checkPermission(session, "bookings", "view")) ||
            Boolean(checkPermission(session, "bookings", "receive_cash"));

        if (!canView) {
            return NextResponse.json({
                error: "آپ کو بکنگ کا ریکارڈ دیکھنے کی اجازت نہیں ہے۔"
            }, { status: 403 });
        }

        const { id } = await params;
        const bookingId = Number(id);

        if (!Number.isInteger(bookingId) || bookingId <= 0) {
            return NextResponse.json({
                error: "بکنگ نمبر درست نہیں ہے۔"
            }, { status: 400 });
        }

        const booking = await prisma.booking.findUnique({
            where: { id: bookingId },
            select: { id: true, branchId: true }
        });

        if (!booking) {
            return NextResponse.json({
                error: "بکنگ نہیں ملی۔"
            }, { status: 404 });
        }

        if (!isAdmin && (
            !Number(session.user.branchId) ||
            Number(session.user.branchId) !== Number(booking.branchId)
        )) {
            return NextResponse.json({
                error: "آپ صرف اپنی برانچ کی بکنگ کا ریکارڈ دیکھ سکتے ہیں۔"
            }, { status: 403 });
        }

        const history = await prisma.bookingedithistory.findMany({
            where: { bookingId },
            orderBy: [
                { createdAt: "desc" },
                { id: "desc" }
            ]
        });

        const returns = await prisma.sale_return.findMany({
            where: { bookingId },
            include: {
                items: {
                    include: {
                        product: {
                            select: { id: true, name: true }
                        }
                    }
                }
            },
            orderBy: { returnDate: "desc" }
        });

        const allocations = await prisma.ledgerpaymentallocation.findMany({
            where: { bookingId },
            select: { receivingId: true, amount: true }
        });

        const allocationMap = new Map(
            allocations.map(row => [row.receivingId, row.amount])
        );

        const voidedReceipts = await prisma.receiving.findMany({
            where: {
                voidedAt: { not: null },
                OR: [
                    { bookingId },
                    {
                        id: {
                            in: allocations.map(row => row.receivingId)
                        }
                    }
                ]
            },
            include: { voidRecord: true }
        });

        const voids = voidedReceipts.filter(row => row.voidRecord);

        const measurementHistory =
            await prisma.bookingmeasurementhistory.findUnique({
                where: { bookingId }
            });

        const editorIds = [...new Set([
            measurementHistory?.updatedById,
            ...history.map(row => row.editedById),
            ...returns.map(row => row.createdById),
            ...voids.map(row => row.voidRecord.voidedById)
        ].filter(Boolean))];

        const editors = await prisma.user.findMany({
            where: { id: { in: editorIds } },
            select: { id: true, fullName: true }
        });

        const editorMap = new Map(
            editors.map(user => [user.id, user.fullName])
        );

        const editEvents = history.map(row => ({
            ...row,
            id: `edit-${row.id}`,
            eventType: "BOOKING_EDIT",
            editorName: editorMap.get(row.editedById)
                || `User #${row.editedById}`
        }));

        const returnEvents = returns.map(row => ({
            id: `return-${row.id}`,
            eventType: "SALE_RETURN",
            createdAt: row.returnDate,
            editorName: editorMap.get(row.createdById)
                || (row.createdById
                    ? `User #${row.createdById}`
                    : "Not recorded"),
            returnNumber: row.returnNumber,
            returnAmount: row.totalAmount,
            cashRefundAmount: row.cashRefundAmount,
            notes: row.notes,
            items: row.items.map(item => ({
                id: item.id,
                bookingItemId: item.bookingItemId,
                name: item.productId
                    ? (item.product?.name || `Product #${item.productId}`)
                    : "Stitching Cancellation",
                quantity: item.quantity,
                totalPrice: item.totalPrice,
                productId: item.productId
            }))
        }));

        const voidEvents = voids.map(receipt => {
            const row = receipt.voidRecord;

            return {
                id: `void-${row.id}`,
                eventType: "PAYMENT_VOID",
                createdAt: row.voidedAt,
                editorName: editorMap.get(row.voidedById)
                    || `User #${row.voidedById}`,
                receiptNo: receipt.receiptNo,
                receivingId: receipt.id,
                voidType: row.voidType,
                originalAmount: row.originalAmount,
                bookingAmount: allocationMap.get(receipt.id)
                    ?? (receipt.source !== "Ledger"
                        ? receipt.amount : null),
                reason: row.reason,
                customerBalanceBefore: row.customerBalanceBefore,
                customerBalanceAfter: row.customerBalanceAfter
            };
        });

        const measurementEvents = measurementHistory ? [{
            id: `measurement-${measurementHistory.id}`,
            eventType: "MEASUREMENT_UPDATE",
            createdAt: measurementHistory.updatedAt,
            editorName: editorMap.get(measurementHistory.updatedById)
                || `User #${measurementHistory.updatedById}`,
            updatedSuits: measurementHistory.updatedSuits,
            beforeData: measurementHistory.beforeData,
            afterData: measurementHistory.afterData
        }] : [];

        return NextResponse.json({
            history: [...editEvents, ...returnEvents, ...voidEvents, ...measurementEvents].sort(
                (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
            )
        });

    } catch (error) {
        console.error("Booking history retrieval failed:", error);

        return NextResponse.json({
            error: "بکنگ کا ریکارڈ نہیں کھل سکا۔ دوبارہ کوشش کریں یا ایڈمن سے رابطہ کریں۔"
        }, { status: 500 });
    }
}
