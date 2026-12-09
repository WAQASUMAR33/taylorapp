import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { processReceivingClassification } from "@/lib/processReceivingClassification";

export async function POST(req, { params }) {
    try {
        const session = await getServerSession(authOptions);

        if (!session?.user) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 }
            );
        }

        const actorId = Number(session.user.id);
        const { id } = await params;
        const receivingId = Number(id);

        if (!Number.isSafeInteger(actorId) ||
            actorId <= 0 ||
            !Number.isSafeInteger(receivingId) ||
            receivingId <= 0) {
            return NextResponse.json(
                { error: "Invalid request" },
                { status: 400 }
            );
        }

        const body = await req.json();

        const result = await prisma.$transaction(
            async tx => processReceivingClassification(tx, {
                receivingId,
                actorId,
                addProduct: body.addProduct,
                addStitching: body.addStitching,
                reason: body.reason,
                expectedUnclassified: body.expectedUnclassified
            }),
            {
                isolationLevel: "Serializable"
            }
        );

        return NextResponse.json({
            success: true,
            classification: result
        });

    } catch (error) {
        if (error.message === "FORBIDDEN") {
            return NextResponse.json(
                { error: "Permission denied" },
                { status: 403 }
            );
        }

        console.error("Classification correction failed:", error);

        return NextResponse.json(
            { error: "Correction failed. Refresh and verify the receipt before retrying." },
            { status: 409 }
        );
    }
}

export async function GET(req, { params }) {
    try {
        const session = await getServerSession(authOptions);

        if (!session?.user) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 }
            );
        }

        const actorId = Number(session.user.id);
        const { id } = await params;
        const receivingId = Number(id);

        if (!Number.isSafeInteger(actorId) || actorId <= 0 ||
            !Number.isSafeInteger(receivingId) || receivingId <= 0) {
            return NextResponse.json(
                { error: "Invalid request" },
                { status: 400 }
            );
        }

        const actor = await prisma.user.findUnique({
            where: { id: actorId },
            select: {
                role: true,
                isActive: true,
                branchId: true
            }
        });

        if (!actor?.isActive || actor.role !== "ADMIN") {
            return NextResponse.json(
                { error: "Permission denied" },
                { status: 403 }
            );
        }

        const history =
            await prisma.receivingclassificationhistory.findMany({
                where: { receivingId },
                orderBy: [
                    { createdAt: "desc" },
                    { id: "desc" }
                ]
            });

        const users = await prisma.user.findMany({
            where: {
                id: {
                    in: [...new Set(
                        history.map(h => h.correctedById)
                    )]
                }
            },
            select: {
                id: true,
                fullName: true
            }
        });

        const names = new Map(
            users.map(u => [u.id, u.fullName])
        );

        return NextResponse.json({
            history: history.map(h => ({
                ...h,
                correctedByName:
                    names.get(h.correctedById) ||
                    `User #${h.correctedById}`
            }))
        });

    } catch (error) {
        console.error("Classification history failed:", error);

        return NextResponse.json(
            { error: "Unable to load classification history" },
            { status: 500 }
        );
    }
}
