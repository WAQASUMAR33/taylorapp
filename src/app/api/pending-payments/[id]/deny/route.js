import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { getVerifiedApprovalBranch } from "@/lib/approvalPin";

export async function POST(req, { params }) {
    try {
        const session = await getServerSession(authOptions);

        if (!session?.user?.id) {
            return NextResponse.json(
                { error: "Unauthorized" }, { status: 401 }
            );
        }

        const role = String(session.user.role || "").toUpperCase();

        if (!["ADMIN", "CASHIER"].includes(role)) {
            return NextResponse.json(
                { error: "Permission denied" }, { status: 403 }
            );
        }

        const { id: rawId } = await params;
        const id = Number(rawId);
        const branchId = await getVerifiedApprovalBranch(req, session);

        if (branchId === null) {
            return NextResponse.json({
                error: "Enter your branch PIN to unlock Cashier Approvals.",
                code: "PIN_REQUIRED"
            }, { status: 403 });
        }

        if (!Number.isInteger(id) || id <= 0 || branchId === -1) {
            return NextResponse.json(
                { error: "Invalid request" }, { status: 400 }
            );
        }

        const body = await req.json();
        const reason = typeof body.reason === "string"
            ? body.reason.trim() : "";

        if (!reason || reason.length > 1000) {
            return NextResponse.json(
                { error: "A valid denial reason is required" },
                { status: 400 }
            );
        }

        await prisma.$transaction(async tx => {
            const payment = await tx.pendingpayment.findUnique({
                where: { id }
            });

            if (!payment ||
                payment.status !== "PENDING" ||
                (branchId !== null && payment.branchId !== branchId)) {
                throw new Error("Pending verification not available");
            }

            const payload = payment.payload &&
                typeof payment.payload === "object"
                ? payment.payload : {};

            const updated = await tx.pendingpayment.updateMany({
                where: {
                    id,
                    status: "PENDING",
                    ...(branchId !== null ? { branchId } : {})
                },
                data: {
                    status: "DENIED",
                    approvedAmount: null,
                    payload: {
                        ...payload,
                        denialReason: reason,
                        deniedById: Number(session.user.id),
                        deniedAt: new Date().toISOString(),
                        requiresAdminReview:
                            Array.isArray(payload.deliveries) &&
                            payload.deliveries.length > 0
                    }
                }
            });

            if (updated.count !== 1) {
                throw new Error("Verification already processed");
            }
        }, {
            isolationLevel: "Serializable",
            timeout: 20000
        });

        return NextResponse.json({
            success: true,
            message: "Verification denied successfully"
        });

    } catch (error) {
        return NextResponse.json(
            { error: error.message || "Denial failed" },
            { status: 400 }
        );
    }
}
