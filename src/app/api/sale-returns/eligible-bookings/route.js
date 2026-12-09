import { priceLinkedSaleReturn } from "@/lib/priceLinkedSaleReturn";
import { canSubmitSaleReturn } from "@/lib/saleReturnPermissions";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import {
    isAdminSession,
    writeBranchId
} from "@/lib/branchScope";

export async function GET(req) {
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

        const { searchParams } = new URL(req.url);

        const customerId = Number(
            searchParams.get("customerId")
        );

        const branchId = writeBranchId(
            session,
            searchParams.get("branchId")
        );

        if (!Number.isInteger(customerId) ||
            customerId <= 0 ||
            ![1, 2].includes(branchId)) {
            return NextResponse.json(
                { error: "Invalid customer or branch" },
                { status: 400 }
            );
        }

        const bookings = await prisma.booking.findMany({
            where: {
                branchId,
                isConfirmed: true,
                stockApplied: true,
                status: {
                    notIn: ["CANCELLED", "RETURNED"]
                },
                OR: [
                    { customerId },
                    { billingCustomerId: customerId }
                ],
                items: {
                    some: {}
                }
            },
            select: {
                id: true,
                bookingNumber: true,
                bookingDate: true,
                customerId: true,
                billingCustomerId: true,
                totalAmount: true,
                advanceAmount: true,
                remainingAmount: true,
                transferredAmount: true,
                status: true,
                items: {
                    select: {
                        stitchingType: true,
                        id: true,
                        productId: true,
                        quantity: true,
                        returnedQuantity: true,
                        unitPrice: true,
                        totalPrice: true,
                        discount: true,
                        itemStatus: true,
                        product: {
                            select: {
                                id: true,
                                name: true,
                                sku: true
                            }
                        }
                    }
                }
            },
            orderBy: [
                { bookingDate: "desc" },
                { id: "desc" }
            ]
        });

        const result = [];

        for (const booking of bookings) {
            const items = [];

            for (const item of booking.items) {
                const available = item.quantity.minus(
                    item.returnedQuantity
                );

                if (available.lte(0) ||
                    (!item.productId &&
                     item.itemStatus === "DELIVERED")) {
                    continue;
                }

                let returnableValue = null;
                let returnableUnitPrice = null;

                try {
                    const priced = await priceLinkedSaleReturn(
                        prisma,
                        booking,
                        [{
                            original: item,
                            bookingItemId: item.id,
                            productId: item.productId,
                            quantity: available,
                            costPrice: null
                        }]
                    );

                    returnableValue =
                        priced.returnTotal.toFixed(2);

                    returnableUnitPrice =
                        priced.items[0].unitPrice.toFixed(2);
                } catch (error) {
                    console.warn(
                        "Return price unavailable:",
                        booking.id, item.id, error.message
                    );
                }

                items.push({
                    ...item,
                    returnableQuantity: available.toFixed(2),
                    returnableValue,
                    returnableUnitPrice
                });
            }

            if (items.length) {
                result.push({ ...booking, items });
            }
        }

        return NextResponse.json(result, {
            headers: {
                "Cache-Control": "private, no-store"
            }
        });

    } catch (error) {
        console.error("Eligible return bookings:", error);

        return NextResponse.json(
            { error: "Failed to load eligible bookings" },
            { status: 500 }
        );
    }
}
