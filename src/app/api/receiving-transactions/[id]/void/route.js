import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { processReceivingVoid } from "@/lib/processReceivingVoid";

export async function POST(req, { params }) {
    try {
        const session = await getServerSession(authOptions);

        if (!session?.user) {
            return NextResponse.json(
                { error: "Please sign in again." },
                { status: 401 }
            );
        }

        const actorId = Number(session.user.id);

        if (!Number.isSafeInteger(actorId) || actorId <= 0) {
            return NextResponse.json(
                { error: "Invalid user session." },
                { status: 403 }
            );
        }

        const { id } = await params;
        const receivingId = Number(id);

        const body = await req.json();
        const { voidType, reason, fingerprint } = body;

        if (!Number.isSafeInteger(receivingId) ||
            receivingId <= 0 ||
            !["RESTORE_BALANCE", "KEEP_BALANCE"].includes(voidType) ||
            typeof fingerprint !== "string" ||
            !/^[a-f0-9]{64}$/.test(fingerprint) ||
            typeof reason !== "string" ||
            !reason.trim() ||
            reason.length > 2000) {
            return NextResponse.json(
                { error: "Select a void type and enter a valid reason." },
                { status: 400 }
            );
        }

        const result = await prisma.$transaction(async tx => {
            const actor = await tx.user.findUnique({
                where: { id: actorId },
                select: {
                    role: true,
                    isActive: true
                }
            });

            if (!actor?.isActive || actor.role !== "ADMIN") {
                throw new Error("ADMIN_REQUIRED");
            }

            // Allow voiding only on the verified production database.
            const [database] = await tx.$queryRaw`
                SELECT DATABASE() AS db, @@server_uuid AS uuid
            `;

            if (
                database.db !== "gracetailors" ||
                database.uuid !== "f33b7739-6144-11f1-8aff-bc2411da03e3"
            ) {
                throw new Error("VOID_NOT_ENABLED");
            }

            return processReceivingVoid(tx, {
                receivingId,
                actorId,
                voidType,
                reason: reason.trim(),
                fingerprint
            });
        }, {
            isolationLevel: "Serializable",
            maxWait: 15000,
            timeout: 30000
        });

        return NextResponse.json(result);

    } catch (error) {
        if (error.message === "ADMIN_REQUIRED") {
            return NextResponse.json(
                { error: "Only an Admin can void transactions." },
                { status: 403 }
            );
        }

        if (error.message === "STALE_VOID_PREVIEW") {
            return NextResponse.json(
                {
                    error: "Financial details have changed. Please refresh the preview before confirming.",
                    code: "STALE_VOID_PREVIEW"
                },
                { status: 409 }
            );
        }

        if (error.message === "VOID_NOT_ENABLED") {
            return NextResponse.json(
                { error: "Transaction void is not enabled yet." },
                { status: 503 }
            );
        }

        console.error("Transaction void failed:", error);

        return NextResponse.json(
            { error: "Transaction could not be voided. Accounting review required." },
            { status: 409 }
        );
    }
}
