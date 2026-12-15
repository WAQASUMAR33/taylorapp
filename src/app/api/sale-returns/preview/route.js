import { wholeBooking, wholeInput } from "@/lib/wholeRupees.mjs";
import { enforceWalkInRefund } from "@/lib/walkInCustomer";
import { canSubmitSaleReturn } from "@/lib/saleReturnPermissions";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import {
    isAdminSession,
    writeBranchId
} from "@/lib/branchScope";
import {
    validateLinkedSaleReturn
} from "@/lib/validateLinkedSaleReturn";
import {
    priceLinkedSaleReturn
} from "@/lib/priceLinkedSaleReturn";
import {
    calculateSaleReturn
} from "@/lib/saleReturnAccounting.mjs";

export async function POST(req) {
    try {
        const session = await getServerSession(authOptions);

        if (!canSubmitSaleReturn(session)) {
            return NextResponse.json(
                { error: "Sale return permission denied" },
                { status: session?.user ? 403 : 401 }
            );
        }


        if (!session?.user) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 }
            );
        }

        if (!isAdminSession(session) &&
            !["CASHIER", "STAFF"].includes(session.user.role)) {
            return NextResponse.json(
                { error: "Cashier or admin access required" },
                { status: 403 }
            );
        }

        const body = await req.json();
        if (wholeBooking(body.bookingId) && !wholeInput(body.cashRefundAmount)) {
            return NextResponse.json({ error: "Enter refund in whole rupees." }, {status: 400});
        }

        const branchId = writeBranchId(
            session, body.branchId
        );

        if (![1, 2].includes(branchId)) {
            return NextResponse.json(
                { error: "Invalid branch" },
                { status: 400 }
            );
        }

        const result = await prisma.$transaction(
            async tx => {
                const validated =
                    await validateLinkedSaleReturn(tx, {
                        bookingId: body.bookingId,
                        customerId: body.customerId,
                        branchId,
                        items: body.items
                    });

                const { booking, billingId } = validated;

                const priced = await priceLinkedSaleReturn(
                    tx, booking, validated.items
                );

                let calculation = calculateSaleReturn({
                    totalAmount: booking.totalAmount,
                    advanceAmount: booking.advanceAmount,
                    remainingAmount: booking.remainingAmount,
                    returnAmount: priced.returnTotal,
                    cashRefundAmount: body.cashRefundAmount ?? 0
                });

                if (validated.walkIn) {
                    calculation = calculateSaleReturn({
                        totalAmount: booking.totalAmount,
                        advanceAmount: booking.advanceAmount,
                        remainingAmount: booking.remainingAmount,
                        returnAmount: priced.returnTotal,
                        cashRefundAmount: calculation.maximumRefund
                    });
                }

                enforceWalkInRefund(validated.walkIn, calculation);

                return {
                    bookingId: booking.id,
                    bookingNumber: booking.bookingNumber,
                    billingCustomerId: billingId,
                    branchId,
                    totalAmount: booking.totalAmount,
                    alreadyPaid: booking.advanceAmount,
                    outstandingBefore: booking.remainingAmount,
                    returnAmount: priced.returnTotal,
                    items: priced.items,
                    walkIn: validated.walkIn,
                    ...calculation
                };
            },
            { isolationLevel: "Serializable" }
        );

        return NextResponse.json(result, {
            headers: {
                "Cache-Control": "private, no-store"
            }
        });

    } catch (error) {
        console.error("Sale return preview:", error);

        return NextResponse.json(
            { error: error.message },
            { status: 400 }
        );
    }
}
