import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getVerifiedApprovalBranch } from "@/lib/approvalPin";

function canApprove(session) {
    const role = String(session?.user?.role || "").trim().toUpperCase();
    return role === "ADMIN" || role === "CASHIER" || Boolean(session?.user?.isAdmin);
}

export async function GET(req) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        if (!canApprove(session)) {
            return NextResponse.json({ error: "Only Cashier or Admin can view pending payments" }, { status: 403 });
        }

        const branchId = await getVerifiedApprovalBranch(req, session);

        if (branchId === null) {
            return NextResponse.json({
                error: "Enter your branch PIN to unlock Cashier Approvals.",
                code: "PIN_REQUIRED"
            }, { status: 403 });
        }
        if (branchId === -1) {
            return NextResponse.json({ payments: [] });
        }

        const requestedStatus = new URL(req.url)
            .searchParams.get("status") || "PENDING";

        const status = requestedStatus.toUpperCase();

        if (!["PENDING", "APPROVED", "DENIED", "REVERSED", "ALL"].includes(status)) {
            return NextResponse.json(
                { error: "Invalid verification status" },
                { status: 400 }
            );
        }

        const payments = await prisma.pendingpayment.findMany({
            where: {
                ...(status !== "ALL" ? { status } : {}),
                ...(branchId !== null ? { branchId } : {})
            },
            orderBy: [
                { submittedAt: status === "PENDING" ? "asc" : "desc" },
                { id: status === "PENDING" ? "asc" : "desc" }
            ]
        });

        const bookingDenials = ["DENIED", "ALL"].includes(status)
            ? await prisma.bookingdenial.findMany({
                where: { branchId },
                orderBy: { deniedAt: "desc" }
            })
            : [];

        const customerIds = [...new Set(
            payments.flatMap(p => [
                p.customerId,
                p.source === "TRANSFER"
                    ? Number(p.payload?.targetCustomerId)
                    : null
            ]).filter(id => Number.isInteger(id) && id > 0)
        )];
        customerIds.push(...bookingDenials
            .map(d => d.customerId)
            .filter(Boolean));

        const userIds = [...new Set(
            payments.flatMap(p => [
                p.submittedById,
                p.approvedById,
                p.payload?.deniedById
            ]).filter(Boolean)
        )];
        userIds.push(...bookingDenials
            .flatMap(d => [d.submittedById, d.deniedById])
            .filter(Boolean));

        const bookingIds = [...new Set(
            payments.flatMap(p => [
                p.bookingId,
                ...(Array.isArray(p.payload?.allocations)
                    ? p.payload.allocations.map(a => Number(a.bookingId))
                    : []),
                ...(Array.isArray(p.payload?.deliveries)
                    ? p.payload.deliveries.map(a => Number(a.bookingId))
                    : [])
            ]).filter(id => Number.isInteger(id) && id > 0)
        )];

        const [customers, users, bookings] = await Promise.all([
            prisma.customer.findMany({
                where: { id: { in: customerIds } },
                select: { id: true, name: true, phone: true, address: true, measurementNo: true }
            }),
            prisma.user.findMany({
                where: { id: { in: userIds } },
                select: { id: true, fullName: true, username: true }
            }),
            prisma.booking.findMany({
                where: { id: { in: bookingIds }, branchId },
                select: { id: true, bookingNumber: true }
            })
        ]);

        const customerMap = new Map(customers.map(x => [x.id, x]));
        const userMap = new Map(users.map(x => [x.id, x]));
        const bookingMap = new Map(bookings.map(x => [x.id, x]));

        return NextResponse.json({
            payments: [...payments.map(p => ({
                ...p,
                amount: p.amount.toString(),
                approvedAmount: p.approvedAmount?.toString() ?? null,
                customer: customerMap.get(p.customerId) || null,
                submittedBy: userMap.get(p.submittedById) || null,
                approvedBy: userMap.get(p.approvedById) || null,
                deniedBy: userMap.get(p.payload?.deniedById) || null,
                booking: p.bookingId ? bookingMap.get(p.bookingId) || null : null,
                targetCustomer: p.source === "TRANSFER"
                    ? customerMap.get(Number(p.payload?.targetCustomerId)) || null
                    : null,
                relatedBookings: [...new Set([
                    p.bookingId,
                    ...(Array.isArray(p.payload?.allocations)
                        ? p.payload.allocations.map(a => Number(a.bookingId))
                        : []),
                    ...(Array.isArray(p.payload?.deliveries)
                        ? p.payload.deliveries.map(a => Number(a.bookingId))
                        : [])
                ].filter(Boolean))]
                    .map(id => bookingMap.get(id))
                    .filter(Boolean)
            })),
            ...bookingDenials.map(d => ({
                id: `booking-denial-${d.id}`,
                source: "BOOKING_DENIAL",
                status: "DENIED",
                branchId: d.branchId,
                customerId: d.customerId,
                customer: {
                    ...(customerMap.get(d.customerId) || {}),
                    name: d.customerName || "Unknown customer"
                },
                bookingId: d.bookingId,
                booking: {
                    id: d.bookingId,
                    bookingNumber: d.bookingNumber
                },
                relatedBookings: [],
                amount: d.advanceAmount.toString(),
                approvedAmount: null,
                paymentMethod: null,
                submittedById: d.submittedById,
                submittedBy: userMap.get(d.submittedById) || null,
                submittedAt: d.submittedAt,
                approvedById: null,
                approvedBy: null,
                deniedBy: userMap.get(d.deniedById) || null,
                description: "Denied booking",
                payload: {
                    denialReason: d.denialReason,
                    deniedById: d.deniedById,
                    deniedAt: d.deniedAt,
                    totalAmount: d.totalAmount.toString()
                }
            }))].sort((a, b) =>
                status === "PENDING"
                    ? new Date(a.submittedAt) - new Date(b.submittedAt)
                    : new Date(b.submittedAt) - new Date(a.submittedAt)
            )
        });
    } catch (error) {
        console.error("Pending payment list failed:", error);
        return NextResponse.json({ error: "Could not load pending payments" }, { status: 500 });
    }
}
