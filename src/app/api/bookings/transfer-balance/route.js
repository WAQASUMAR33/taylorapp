import { wholeBooking } from "@/lib/wholeRupees.mjs";
import { protectReturnedBooking } from "@/lib/protectReturnedBooking";
import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkPermission } from "@/lib/permissions";
import { applyVerifiedBalanceTransfer } from "@/lib/verifiedBalanceTransfer";

export async function POST(req) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.id) {
            return NextResponse.json(
                { error: "Unauthorized" }, { status: 401 }
            );
        }

        const role = String(session.user.role || "").toUpperCase();
        const isAdmin = role === "ADMIN";
        const directTransfer = isAdmin || role === "CASHIER";

        if (!directTransfer &&
            !checkPermission(session, "bookings", "receive_cash")) {
            return NextResponse.json({
                error: "You do not have permission to request balance transfers"
            }, { status: 403 });
        }

        const body = await req.json();
        const {
            bookingId,
            bookingIds,
            targetCustomerId,
            transferAmount = 0,
            note = "",
            itemsDelivery = []
        } = body;

        let targetBookingIds = [];
        if (Array.isArray(bookingIds) && bookingIds.length > 0) {
            targetBookingIds = bookingIds.map(id => parseInt(id)).filter(Boolean);
        } else if (bookingId) {
            targetBookingIds = [parseInt(bookingId)];
        }

        if (targetBookingIds.length === 0) {
            return NextResponse.json(
                { error: "At least one bookingId is required" },
                { status: 400 }
            );
        }

        if (!targetCustomerId) {
            return NextResponse.json(
                { error: "Target customer/account is required for balance transfer" },
                { status: 400 }
            );
        }

        const tCustId = parseInt(targetCustomerId);
        const totalTransferAmt = Number(transferAmount);

        if (!Number.isFinite(totalTransferAmt) ||
            totalTransferAmt <= 0 ||
            totalTransferAmt > 99999999.99 ||
            Math.abs(totalTransferAmt * 100 -
                Math.round(totalTransferAmt * 100)) > 0.00001) {
            return NextResponse.json(
                { error: "Transfer amount must be greater than zero" },
                { status: 400 }
            );
        }

        const result = await prisma.$transaction(async (tx) => {
            const targetCustomer = await tx.customer.findUnique({
                where: { id: tCustId }
            });

            if (!targetCustomer) {
                throw new Error("Target customer not found");
            }

            await protectReturnedBooking(tx, targetBookingIds);

            const bookings = await tx.booking.findMany({
                where: { id: { in: targetBookingIds } },
                include: {
                    items: {
                        include: { selectedOptions: true }
                    },
                    customer: true,
                    billingCustomer: true
                }
            });

            if (!bookings || bookings.length === 0) {
                throw new Error("No matching bookings found");
            }

            const primaryBooking = bookings[0];
            const sourceCustomerId = primaryBooking.billingCustomerId || primaryBooking.customerId;
            const sourceCustomer = primaryBooking.billingCustomer || primaryBooking.customer;

            if (bookings.length !== targetBookingIds.length ||
                !primaryBooking.branchId) {
                throw new Error("Invalid booking selection or branch");
            }

            for (const b of bookings) {
                if (!b.isConfirmed ||
                    ["CANCELLED", "RETURNED"].includes(b.status) ||
                    b.branchId !== primaryBooking.branchId ||
                    (b.billingCustomerId || b.customerId) !== sourceCustomerId) {
                    throw new Error("Selected bookings are not eligible for transfer");
                }

                if (!isAdmin &&
                    Number(session.user.branchId) !== b.branchId) {
                    throw new Error("You cannot transfer balances outside your branch");
                }
            }

            if (targetCustomer.isActive === false ||
                targetCustomer.name === "Cash Account" ||
                targetCustomer.name.startsWith("Bank Account") ||
                sourceCustomer?.name === "Cash Account" ||
                sourceCustomer?.name?.startsWith("Bank Account")) {
                throw new Error("Invalid transfer account");
            }

            const actualDebtCents = Math.round(
                Number(sourceCustomer?.balance) * 100
            );

            if (!Number.isSafeInteger(actualDebtCents) ||
                actualDebtCents < Math.round(totalTransferAmt * 100)) {
                throw new Error(
                    "Transfer exceeds actual customer outstanding balance. Review ledger payments before transferring."
                );
            }

            let requestedCents = Math.round(totalTransferAmt * 100);
            const allocations = [];

            for (const b of bookings) {
                const capacity = Math.round(Number(b.remainingAmount) * 100);
                const cents = Math.min(requestedCents, Math.max(0, capacity));

                if (wholeBooking(b.id) && cents % 100) {
                    throw new Error("Use whole rupees for new booking transfers.");
                }
                if (cents > 0) {
                    allocations.push({
                        bookingId: b.id,
                        amount: cents / 100,
                        changeBillingAccount: cents === capacity
                    });
                    requestedCents -= cents;
                }
            }

            if (requestedCents !== 0) {
                throw new Error("Transfer exceeds outstanding booking balances");
            }

            const selectedIds = new Set(targetBookingIds);
            const pending = await tx.pendingpayment.findMany({
                where: {
                    status: "PENDING",
                    branchId: primaryBooking.branchId
                },
                select: { bookingId: true, payload: true }
            });

            if (pending.some(payment =>
                selectedIds.has(payment.bookingId) ||
                (payment.payload?.allocations || []).some(a =>
                    selectedIds.has(Number(a.bookingId))) ||
                (payment.payload?.deliveries || []).some(d =>
                    selectedIds.has(Number(d.bookingId)))
            )) {
                throw new Error("Complete existing cashier verifications before requesting another transfer");
            }

            if (sourceCustomerId === targetCustomer.id) {
                throw new Error("Target account cannot be the same as the source customer account");
            }

            const deliveryRecords = [];
            const processedItems = new Set();
            const branchId = primaryBooking.branchId || session?.user?.branchId || 1;
            const transferNote = typeof note === "string"
                ? note.trim().slice(0, 1000)
                : "";

            // 1. Process suit delivery quantities (if any specified)
            if (Array.isArray(itemsDelivery) && itemsDelivery.length > 0) {
                for (const delInfo of itemsDelivery) {
                    const itemId = parseInt(delInfo.itemId);
                    const delNow = Number(delInfo.deliverNowQty);

                    if (!Number.isFinite(delNow) || delNow < 0) {
                        throw new Error("Invalid delivery quantity");
                    }

                    if (delNow === 0) continue;

                    if (processedItems.has(itemId)) {
                        throw new Error("Duplicate delivery item");
                    }

                    processedItems.add(itemId);

                    // Find item in any of the target bookings
                    let foundBooking = null;
                    let foundItem = null;
                    for (const b of bookings) {
                        const item = b.items.find(i => i.id === itemId);
                        if (item) {
                            foundBooking = b;
                            foundItem = item;
                            break;
                        }
                    }

                    if (!foundItem || foundItem.itemStatus === "DELIVERED") {
                        throw new Error("Item is not eligible for delivery");
                    }
                    const totalQty = parseFloat(foundItem.quantity) || 1;

                    if (delNow > totalQty) {
                        throw new Error("Delivery exceeds available quantity");
                    }

                    deliveryRecords.push({
                        bookingId: foundBooking.id,
                        bookingNumber: foundBooking.bookingNumber,
                        itemId: foundItem.id,
                        quantity: delNow,
                        outstandingBefore: Number(foundBooking.remainingAmount),
                        outstandingAfter: Number(foundBooking.remainingAmount)
                    });

                    if (delNow === totalQty) {
                        await tx.booking_item.update({
                            where: { id: foundItem.id },
                            data: { itemStatus: "DELIVERED" }
                        });
                    } else {
                        const remainingQty = totalQty - delNow;
                        const unitP = parseFloat(foundItem.unitPrice) || 0;
                        const originalTotalPrice = parseFloat(foundItem.totalPrice) || (totalQty * unitP);
                        const pricePerUnit = totalQty > 0 ? (originalTotalPrice / totalQty) : unitP;

                        const remTotalPrice = Math.round((remainingQty * pricePerUnit) * 100) / 100;
                        const delTotalPrice = Math.round((delNow * pricePerUnit) * 100) / 100;

                        await tx.booking_item.update({
                            where: { id: foundItem.id },
                            data: {
                                quantity: remainingQty,
                                totalPrice: remTotalPrice
                            }
                        });

                        const newDeliveredItem = await tx.booking_item.create({
                            data: {
                                bookingId: foundBooking.id,
                                productId: foundItem.productId,
                                quantity: delNow,
                                unitPrice: foundItem.unitPrice,
                                totalPrice: delTotalPrice,
                                costPrice: foundItem.costPrice,
                                cuttingCost: foundItem.cuttingCost,
                                discount: foundItem.discount,
                                materialCost: foundItem.materialCost,
                                stitchingCost: foundItem.stitchingCost,
                                stitchingType: foundItem.stitchingType,
                                cuffType: foundItem.cuffType,
                                pohnchaType: foundItem.pohnchaType,
                                gheraType: foundItem.gheraType,
                                galaType: foundItem.galaType,
                                galaSize: foundItem.galaSize,
                                pocketType: foundItem.pocketType,
                                shalwarType: foundItem.shalwarType,
                                hasShalwarPocket: foundItem.hasShalwarPocket,
                                hasFrontPockets: foundItem.hasFrontPockets,
                                itemStatus: "DELIVERED",
                                itemNote: foundItem.itemNote,
                                qameez_lambai: foundItem.qameez_lambai,
                                bazoo: foundItem.bazoo,
                                teera: foundItem.teera,
                                galaa: foundItem.galaa,
                                chaati: foundItem.chaati,
                                gheera: foundItem.gheera,
                                kaf: foundItem.kaf,
                                gehra_gird: foundItem.gehra_gird,
                                shalwar_lambai: foundItem.shalwar_lambai,
                                puhncha: foundItem.puhncha,
                                shalwar_gheera: foundItem.shalwar_gheera,
                                chaati_around: foundItem.chaati_around,
                                kamar_around: foundItem.kamar_around,
                                hip_around: foundItem.hip_around,
                                kandha: foundItem.kandha,
                                wskot_lambai: foundItem.wskot_lambai,
                                wskot_teera: foundItem.wskot_teera,
                                wskot_gala: foundItem.wskot_gala,
                                wskot_chaati: foundItem.wskot_chaati,
                                wskot_kamar: foundItem.wskot_kamar,
                                wskot_hip: foundItem.wskot_hip,
                                front_pocket: foundItem.front_pocket,
                                side_pocket: foundItem.side_pocket,
                                shalwar_pocket: foundItem.shalwar_pocket
                            }
                        });

                        if (foundItem.selectedOptions && foundItem.selectedOptions.length > 0) {
                            await tx.booking_item_stitching_option.createMany({
                                data: foundItem.selectedOptions.map(opt => ({
                                    bookingItemId: newDeliveredItem.id,
                                    stitchingOptionId: opt.stitchingOptionId,
                                    price: opt.price
                                }))
                            });
                        }
                    }
                }
            }

            // Record physical delivery independently of financial approval.
            for (const b of bookings) {
                if (!deliveryRecords.some(d => d.bookingId === b.id)) {
                    continue;
                }

                const pendingItems = await tx.booking_item.findMany({
            where: {
                bookingId: b.id,
                NOT: { itemStatus: "DELIVERED" }
            },
            select: {
                quantity: true,
                returnedQuantity: true
            }
        });

        const undelivered = pendingItems.filter(
            item => item.quantity.gt(item.returnedQuantity)
        ).length;

                await tx.booking.update({
                    where: { id: b.id },
                    data: {
                        status: undelivered === 0
                            ? Number(b.remainingAmount) === 0
                                ? "PAID"
                                : "TRANSFERRED_TO_LEDGER"
                            : "PARTIALLY_DELIVERED"
                    }
                });
            }

            if (!directTransfer) {
                const pendingTransfer = await tx.pendingpayment.create({
                    data: {
                        customerId: sourceCustomerId,
                        bookingId: bookings.length === 1
                            ? primaryBooking.id
                            : null,
                        amount: totalTransferAmt,
                        paymentMethod: "TRANSFER",
                        source: "TRANSFER",
                        status: "PENDING",
                        branchId,
                        submittedById: Number(session.user.id),
                        description: `Balance transfer to ${targetCustomer.name}`,
                        payload: {
                            targetCustomerId: targetCustomer.id,
                            targetCustomerName: targetCustomer.name,
                            allocations,
                            deliveries: deliveryRecords,
                            note: transferNote
                        }
                    }
                });

                return {
                    success: true,
                    pendingApproval: true,
                    pendingPaymentId: pendingTransfer.id,
                    message: "Transfer submitted for cashier approval. Delivery recorded."
                };
            }

            const transfer = await applyVerifiedBalanceTransfer(tx, {
                customerId: sourceCustomerId,
                targetCustomerId: targetCustomer.id,
                branchId,
                allocations,
                note: transferNote
            });

            return {
                success: true,
                pendingApproval: false,
                ...transfer
            };
        }, {
            maxWait: 10000,
            timeout: 30000,
            isolationLevel: "Serializable"
        });

        return NextResponse.json(result);
    } catch (error) {
        console.error("Error transferring booking balance:", error);
        return NextResponse.json(
            { error: error.message || "Failed to transfer booking balance" },
            { status: 500 }
        );
    }
}

