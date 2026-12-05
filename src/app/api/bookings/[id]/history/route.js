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

        const editorIds = [...new Set(
            history.map(row => row.editedById)
        )];

        const editors = await prisma.user.findMany({
            where: { id: { in: editorIds } },
            select: { id: true, name: true }
        });

        const editorMap = new Map(
            editors.map(user => [user.id, user.name])
        );

        return NextResponse.json({
            history: history.map(row => ({
                ...row,
                editorName: editorMap.get(row.editedById)
                    || `User #${row.editedById}`
            }))
        });

    } catch (error) {
        console.error("Booking history retrieval failed:", error);

        return NextResponse.json({
            error: "بکنگ کا ریکارڈ نہیں کھل سکا۔ دوبارہ کوشش کریں یا ایڈمن سے رابطہ کریں۔"
        }, { status: 500 });
    }
}
