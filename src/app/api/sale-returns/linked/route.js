import { wholeBooking, wholeInput } from "@/lib/wholeRupees.mjs";
import { enforceWalkInRefund } from "@/lib/walkInCustomer";
import { canSubmitSaleReturn } from "@/lib/saleReturnPermissions";
import { validateLinkedSaleReturn } from "@/lib/validateLinkedSaleReturn";
import { priceLinkedSaleReturn } from "@/lib/priceLinkedSaleReturn";
import { calculateSaleReturn } from "@/lib/saleReturnAccounting.mjs";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import {
    isAdminSession,
    writeBranchId
} from "@/lib/branchScope";
import {
    processLinkedSaleReturn
} from "@/lib/processLinkedSaleReturn";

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

        const isStaff = session.user.role === "STAFF";

        if (!isAdminSession(session) &&
            session.user.role !== "CASHIER" &&
            !isStaff) {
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

        const actorId = Number(session.user.id);

        const requestId = String(body.requestId || "");

        if (!/^[a-zA-Z0-9-]{16,64}$/.test(requestId)) {
            return NextResponse.json(
                { error: "Invalid return request identifier" },
                { status: 400 }
            );
        }

        if (![1, 2].includes(branchId) ||
            !Number.isSafeInteger(actorId) ||
            actorId <= 0 ||
            body.bankId ||
            body.cashRefundAmount == null) {
            return NextResponse.json(
                { error: "Invalid return details" },
                { status: 400 }
            );
        }

        const result = await prisma.$transaction(
            async tx => {
                const bookingId = Number(body.bookingId);

                if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
                    throw new Error("Invalid original booking");
                }

                await tx.$queryRaw`
                    SELECT id FROM booking
                    WHERE id = ${bookingId}
                    FOR UPDATE
                `;

                const existingReturn = await tx.sale_return.findUnique({
                    where: { requestId }
                });

                if (existingReturn) {
                    if (existingReturn.bookingId !== bookingId ||
                        existingReturn.branchId !== branchId ||
                        existingReturn.customerId !== Number(body.customerId)) {
                        throw new Error("Return request identifier conflict");
                    }

                    return {
                        alreadyProcessed: true,
                        saleReturn: existingReturn
                    };
                }

                const existingSubmission = await tx.pendingpayment.findFirst({
                    where: {
                        source: "SALE_RETURN",
                        bookingId,
                        branchId,
                        payload: {
                            path: "$.requestId",
                            equals: requestId
                        }
                    }
                });

                if (existingSubmission) {
                    if (existingSubmission.submittedById !== actorId ||
                        existingSubmission.customerId !== Number(body.customerId)) {
                        throw new Error("Return request identifier conflict");
                    }

                    if (existingSubmission.status === "DENIED") {
                        throw new Error(
                            "This return was denied. Prepare a new return request."
                        );
                    }

                    return {
                        pending: existingSubmission.status === "PENDING",
                        alreadyProcessed: true,
                        pendingPaymentId: existingSubmission.id
                    };
                }

                if (isStaff && !isAdminSession(session)) {
                    const validated = await validateLinkedSaleReturn(tx, {
                        bookingId: body.bookingId,
                        customerId: body.customerId,
                        branchId,
                        items: body.items
                    });

                    const { booking, billingId } = validated;

                    const priced = await priceLinkedSaleReturn(
                        tx, booking, validated.items
                    );

                    const expected = body.expected;

                    if (!expected ||
                        !booking.totalAmount.eq(expected.totalAmount) ||
                        !booking.advanceAmount.eq(expected.advanceAmount) ||
                        !booking.remainingAmount.eq(expected.remainingAmount) ||
                        !priced.returnTotal.eq(expected.returnAmount)) {
                        throw new Error(
                            "Booking changed. Review the return again."
                        );
                    }

                    const calculation = calculateSaleReturn({
                        totalAmount: booking.totalAmount,
                        advanceAmount: booking.advanceAmount,
                        remainingAmount: booking.remainingAmount,
                        returnAmount: priced.returnTotal,
                        cashRefundAmount: body.cashRefundAmount
                    });

        enforceWalkInRefund(validated.walkIn, calculation);

                    const pending = await tx.pendingpayment.create({
                        data: {
                            customerId: billingId,
                            bookingId: booking.id,
                            amount: calculation.cashRefund,
                            paymentMethod: "CASH",
                            bankId: null,
                            source: "SALE_RETURN",
                            status: "PENDING",
                            branchId,
                            submittedById: actorId,
                            description: `Sale Return: ${booking.bookingNumber}`,
                            payload: {
                                requestId,
                                bookingNumber: booking.bookingNumber,
                                items: validated.items.map(item => ({
                                    bookingItemId: item.bookingItemId,
                                    quantity: item.quantity.toFixed(2)
                                })),
                                expected: {
                                    totalAmount: booking.totalAmount.toFixed(2),
                                    advanceAmount: booking.advanceAmount.toFixed(2),
                                    remainingAmount: booking.remainingAmount.toFixed(2),
                                    returnAmount: priced.returnTotal.toFixed(2)
                                },
                                returnAmount: priced.returnTotal.toFixed(2),
                                maximumRefund: calculation.maximumRefund.toFixed(2),
                                notes: String(body.notes || "").trim()
                            }
                        }
                    });

                    return {
                        pending: true,
                        pendingPaymentId: pending.id,
                        message: "Sale return submitted for cashier approval"
                    };
                }

                return processLinkedSaleReturn(tx, {
                    body,
                    branchId,
                    actorId,
                    requestId
                });
            },
            {
                isolationLevel: "Serializable",
                maxWait: 5000,
                timeout: 20000
            }
        );

        return NextResponse.json(result, {
            status: result.pending ? 202 : 201
        });

    } catch (error) {
        console.error("Linked sale return:", error);

        if (["P2034", "P2002"].includes(error.code)) {
            return NextResponse.json(
                { error: "Concurrent transaction. Refresh before retrying." },
                { status: 409 }
            );
        }

        return NextResponse.json(
            { error: error.message },
            { status: 400 }
        );
    }
}
