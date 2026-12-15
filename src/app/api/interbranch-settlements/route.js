import prisma from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getInterbranchBalances } from "@/lib/interbranchAccounting";

export async function GET() {
    const session = await getServerSession(authOptions);

    if (session?.user?.role !== "ADMIN") {
        return NextResponse.json(
            { error: "Admin access required" },
            { status: 403 }
        );
    }

    try {
        const result = await prisma.$transaction(async tx => {
            const balances = await getInterbranchBalances(tx);

            const settlements = await tx.interbranchsettlement.findMany({
                orderBy: [
                    { settledAt: "desc" },
                    { id: "desc" }
                ]
            });

            const adminIds = [...new Set(
                settlements.flatMap(s => [
                    s.createdById, s.reversedById
                ]).filter(Boolean)
            )];

            const admins = await tx.user.findMany({
                where: { id: { in: adminIds } },
                select: { id: true, fullName: true }
            });

            const names = new Map(
                admins.map(u => [u.id, u.fullName])
            );

            return {
                balances,
                settlements: settlements.map(s => ({
                    ...s,
                    createdByName: names.get(s.createdById) ||
                        `Admin #${s.createdById}`,
                    reversedByName: s.reversedById
                        ? names.get(s.reversedById) ||
                          `Admin #${s.reversedById}`
                        : null
                }))
            };
        }, { isolationLevel: "RepeatableRead" });

        return NextResponse.json(result);
    } catch (error) {
        console.error("Settlement lookup failed:", error);
        return NextResponse.json(
            { error: "Unable to load settlements" },
            { status: 500 }
        );
    }
}

export async function POST(req) {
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
        const body = await req.json();
        const requestId = String(body.requestId || "").trim();

        if (!/^[a-zA-Z0-9-]{16,64}$/.test(requestId)) {
            throw new Error("Invalid settlement request ID");
        }
        const fromBranchId = Number(body.fromBranchId);
        const toBranchId = Number(body.toBranchId);
        const rawAmount = String(body.amount ?? "");
        const paymentMethod = String(body.paymentMethod || "").toUpperCase();
        const remarks = String(body.remarks || "").trim();
        const referenceNo = String(body.referenceNo || "").trim();

        if (![1, 2].includes(fromBranchId) ||
            ![1, 2].includes(toBranchId) ||
            fromBranchId === toBranchId) {
            throw new Error("Invalid settlement branches");
        }

        if (!/^\d{1,12}(\.\d{1,2})?$/.test(rawAmount)) {
            throw new Error("Invalid settlement amount");
        }

        const amount = new Prisma.Decimal(rawAmount);

        if (amount.lte(0)) {
            throw new Error("Settlement amount must be positive");
        }

        if (!["CASH", "BANK"].includes(paymentMethod)) {
            throw new Error("Invalid payment method");
        }

        if (paymentMethod === "BANK" && !referenceNo) {
            throw new Error("Bank transfer reference is required");
        }

        if (referenceNo.length > 191 || remarks.length > 2000) {
            throw new Error("Reference or remarks are too long");
        }

        const result = await prisma.$transaction(async tx => {
            const existing = await tx.interbranchsettlement.findUnique({
                where: { requestId }
            });

            if (existing) {
                if (existing.fromBranchId !== fromBranchId ||
                    existing.toBranchId !== toBranchId ||
                    !existing.amount.equals(amount) ||
                    existing.paymentMethod !== paymentMethod ||
                    existing.createdById !== actorId ||
                    (existing.referenceNo || "") !== referenceNo ||
                    (existing.remarks || "") !== remarks) {
                    throw new Error("Settlement request ID conflict");
                }

                return {
                    settlement: existing,
                    balances: await getInterbranchBalances(tx),
                    duplicate: true
                };
            }

            const balances = await getInterbranchBalances(tx);

            if (balances.payableFromBranchId !== fromBranchId ||
                balances.payableToBranchId !== toBranchId) {
                throw new Error("Settlement direction does not match outstanding balance");
            }

            if (!amount.isInteger() && !amount.eq(balances.netOutstanding)) {
                throw new Error("Use whole rupees unless clearing an exact older balance.");
            }
            if (amount.gt(balances.netOutstanding)) {
                throw new Error("Settlement exceeds net outstanding amount");
            }

            const settlement = await tx.interbranchsettlement.create({
                data: {
                    fromBranchId,
                    toBranchId,
                    amount,
                    paymentMethod,
                    remarks: remarks || null,
                    referenceNo: referenceNo || null,
                    createdById: actorId,
                    requestId,
                    settledAt: new Date()
                }
            });

            return {
                settlement,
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
        console.error("Settlement creation failed:", error);
        return NextResponse.json(
            { error: error.message || "Settlement failed" },
            { status: 400 }
        );
    }
}
