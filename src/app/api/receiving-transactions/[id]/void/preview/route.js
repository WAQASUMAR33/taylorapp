import { verifyVoidBranchBalances } from "@/lib/verifyVoidBranchBalances";
import { receivingVoidFingerprint } from "@/lib/receivingVoidFingerprint";
import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { validateReceivingVoid } from "@/lib/validateReceivingVoid";
import { validateVoidBookings } from "@/lib/validateVoidBookings";
import { calculateReceivingVoid } from "@/lib/receivingVoidAccounting.mjs";

export async function POST(req, { params }) {
    try {
        const session = await getServerSession(authOptions);
        const actorId = Number(session?.user?.id);

        if (!Number.isSafeInteger(actorId) || actorId <= 0) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 }
            );
        }

        const { id } = await params;
        const receivingId = Number(id);
        const { voidType } = await req.json();

        if (!Number.isSafeInteger(receivingId) ||
            receivingId <= 0 ||
            !["RESTORE_BALANCE", "KEEP_BALANCE"].includes(voidType)) {
            return NextResponse.json(
                { error: "Invalid preview request." },
                { status: 400 }
            );
        }

        const result = await prisma.$transaction(async tx => {
            const actor = await tx.user.findUnique({
                where: { id: actorId },
                select: { role: true, isActive: true }
            });

            if (!actor?.isActive || actor.role !== "ADMIN") {
                throw new Error("ADMIN_REQUIRED");
            }

            const verified = await validateReceivingVoid(
                tx, receivingId
            );

            const affected = await validateVoidBookings(
                tx, verified
            );

            const { receipt, cashAmount, bankAmount } = verified;

            await verifyVoidBranchBalances(
                tx, receipt.customerId, receipt.customer.balance
            );

            const existingReturn = await tx.sale_return.findFirst({
                where: {
                    customerId: receipt.customerId,
                    ...(receipt.bookingId
                        ? {
                            OR: [
                                { bookingId: null },
                                { bookingId: receipt.bookingId }
                            ]
                        }
                        : {})
                },
                select: { id: true }
            });

            if (existingReturn) {
                throw new Error(
                    "Related or unlinked sale return requires accounting review."
                );
            }

            if (
        voidType === "RESTORE_BALANCE" &&
        ["CUST-4455", "CUST-7200"].includes(receipt.customer.code)
    ) {
        throw new Error(
            "Cannot restore outstanding debt to a walk-in customer."
        );
    }

    const calculation = calculateReceivingVoid({
                amount: receipt.amount,
                customerBalance: receipt.customer.balance,
                voidType
            });

            const restore = voidType === "RESTORE_BALANCE";

            return {
                receivingId,
                fingerprint: receivingVoidFingerprint(
                    verified, affected, voidType
                ),
                receiptNo: receipt.receiptNo,
                customerName: receipt.customer.name,
                branchId: receipt.branchId,
                voidType,
                ...calculation,
                cashAdjustment: -Number(cashAmount),
                bankAdjustment: -Number(bankAmount),
                bookings: affected.map(row => ({
                    id: row.booking.id,
                    bookingNumber: row.booking.bookingNumber,
                    advanceBefore: Number(row.booking.advanceAmount),
                    advanceAfter: Number(
                        restore
                            ? row.revisedAdvance
                            : row.booking.advanceAmount
                    ),
                    remainingBefore: Number(row.booking.remainingAmount),
                    remainingAfter: Number(
                        restore
                            ? row.revisedRemaining
                            : row.booking.remainingAmount
                    )
                }))
            };
        }, {
            isolationLevel: "Serializable",
            maxWait: 10000,
            timeout: 20000
        });

        return NextResponse.json(result);

    } catch (error) {
        if (error.message === "ADMIN_REQUIRED") {
            return NextResponse.json(
                { error: "Only an Admin can preview a void." },
                { status: 403 }
            );
        }

        console.error("Void preview failed:", error);

        return NextResponse.json(
            { error: "Transaction requires accounting review before voiding." },
            { status: 409 }
        );
    }
}
