import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { createHmac } from "node:crypto";

export async function POST(req) {
    try {
        const session = await getServerSession(authOptions);
        const role = session?.user?.role;

        if (!session?.user?.id ||
            !["ADMIN", "CASHIER"].includes(role)) {
            return NextResponse.json(
                { error: "Unauthorized" }, { status: 403 }
            );
        }

        const body = await req.json();
        const { action, pin } = body;

        const branchId = Number(
            role === "ADMIN"
                ? body.branchId
                : session.user.branchId
        );

        if (!Number.isInteger(branchId) || branchId <= 0) {
            return NextResponse.json(
                { error: "Select a valid branch." }, { status: 400 }
            );
        }

        if (typeof pin !== "string" || !/^\d{4}$/.test(pin)) {
            return NextResponse.json(
                { error: "PIN must contain exactly 4 digits." },
                { status: 400 }
            );
        }

        const branch = await prisma.branch.findUnique({
            where: { id: branchId },
            select: { id: true, isActive: true }
        });

        if (!branch?.isActive) {
            return NextResponse.json(
                { error: "Invalid or inactive branch." },
                { status: 400 }
            );
        }

        if (action === "RESET") {
            if (role !== "ADMIN") {
                return NextResponse.json(
                    { error: "Only Admin can reset the PIN." },
                    { status: 403 }
                );
            }

            const pinHash = await bcrypt.hash(pin, 12);

            await prisma.branchapprovalpin.upsert({
                where: { branchId },
                create: {
                    branchId,
                    pinHash,
                    updatedById: Number(session.user.id)
                },
                update: {
                    pinHash,
                    pinVersion: { increment: 1 },
                    updatedById: Number(session.user.id)
                }
            });

            return NextResponse.json({
                success: true,
                message: "Branch PIN updated successfully."
            });
        }

        if (action !== "VERIFY") {
            return NextResponse.json(
                { error: "Invalid action." }, { status: 400 }
            );
        }

        const settings = await prisma.branchapprovalpin.findUnique({
            where: { branchId }
        });

        if (!settings) {
            return NextResponse.json(
                { error: "Branch PIN is not configured. Contact Admin." },
                { status: 400 }
            );
        }

        if (!(await bcrypt.compare(pin, settings.pinHash))) {
            return NextResponse.json(
                { error: "Incorrect PIN. Please try again." },
                { status: 403 }
            );
        }

        const payload = Buffer.from(JSON.stringify({
            userId: String(session.user.id),
            branchId,
            version: settings.pinVersion,
            expiresAt: Date.now() + 8 * 60 * 60 * 1000
        })).toString("base64url");

        const signature = createHmac(
            "sha256", process.env.NEXTAUTH_SECRET
        ).update(payload).digest("base64url");

        return NextResponse.json({
            success: true,
            token: `${payload}.${signature}`
        }, {
            headers: { "Cache-Control": "no-store" }
        });

    } catch (error) {
        console.error("Approval PIN operation failed:", error);
        return NextResponse.json(
            { error: "PIN operation failed." }, { status: 500 }
        );
    }
}
