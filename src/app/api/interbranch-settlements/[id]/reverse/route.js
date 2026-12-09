import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getInterbranchBalances } from "@/lib/interbranchAccounting";

export async function POST(req, { params }) {
    const session = await getServerSession(authOptions);
    const actorId = Number(session?.user?.id);

    if (session?.user?.role !== "ADMIN" ||
        !Number.isInteger(actorId) || actorId <= 0) {
        return NextResponse.json(
            { error: "Admin access required" },
            { status: 403 }
        );
    }

    try {
        const { id } = await params;
        const settlementId = Number(id);
        const body = await req.json();
        const reason = String(body.reason || "").trim();

        if (!Number.isInteger(settlementId) || settlementId <= 0) {
            throw new Error("Invalid settlement ID");
        }

        if (reason.length < 5 || reason.length > 2000) {
            throw new Error("A valid reversal reason is required");
        }

        const result = await prisma.$transaction(async tx => {
            const settlement = await tx.interbranchsettlement.findUnique({
                where: { id: settlementId }
            });

            if (!settlement) {
                throw new Error("Settlement not found");
            }

            if (settlement.reversedAt) {
                throw new Error("Settlement already reversed");
            }

            const changed = await tx.interbranchsettlement.updateMany({
                where: {
                    id: settlementId,
                    reversedAt: null
                },
                data: {
                    reversedAt: new Date(),
                    reversedById: actorId,
                    reversalReason: reason
                }
            });

            if (changed.count !== 1) {
                throw new Error("Settlement already reversed");
            }

            return {
                settlement: await tx.interbranchsettlement.findUnique({
                    where: { id: settlementId }
                }),
                balances: await getInterbranchBalances(tx)
            };
        }, {
            isolationLevel: "Serializable",
            maxWait: 15000,
            timeout: 30000
        });

        return NextResponse.json({
            success: true,
            ...result
        });
    } catch (error) {
        console.error("Settlement reversal failed:", error);
        return NextResponse.json(
            { error: error.message || "Reversal failed" },
            { status: 400 }
        );
    }
}
