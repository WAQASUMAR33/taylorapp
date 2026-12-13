import { saveDirectReceivingClassification } from "@/lib/saveDirectReceivingClassification";
import { allocateLedgerPayment } from "@/lib/allocateLedgerPayment";
import { planBranchPayment } from "@/lib/planBranchPayment";
import { preventDuplicateBookingPayment } from "@/lib/preventDuplicateBookingPayment";
import { enforceDrWarning, drWarningResponse } from "@/lib/checkDrBalance";
import { recordBranchPaymentAllocation } from "@/lib/branchPaymentAllocation";
import { adjustCustomerBranchBalance } from "@/lib/customerBranchAccounting";
import { randomUUID } from "node:crypto";
import prisma from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkPermission } from "@/lib/permissions";

export async function POST(req) {
    try {
        const session = await getServerSession(authOptions);
        const body = await req.json();
        const { bookingId, itemsToDeliver, discount = 0, cashReceived = 0 } = body;

        if (!bookingId || !itemsToDeliver) {
            return NextResponse.json(
                { error: "bookingId and itemsToDeliver are required" },
                { status: 400 }
            );
        }

        const bId = parseInt(bookingId);
        const discAmt = parseFloat(discount) || 0;
        if (!session?.user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const userRole = String(session.user.role || "").trim().toUpperCase();
        const isStaffSubmission = userRole === "STAFF";
        const submittedCash = Number(cashReceived);

        if (!Number.isFinite(submittedCash) || submittedCash < 0 ||
            !Number.isFinite(Number(discount)) || Number(discount) < 0) {
            return NextResponse.json({ error: "Invalid payment or discount amount" }, { status: 400 });
        }

        const cashAmt = isStaffSubmission ? 0 : submittedCash;

        const isAdmin = userRole === "ADMIN" || Boolean(session.user.isAdmin);
        const canReceivePayment = isAdmin || userRole === "CASHIER" ||
            Boolean(checkPermission(session, "bookings", "receive_cash"));

        if (!canReceivePayment) {
            return NextResponse.json(
                { error: "You do not have payment receiving permission" },
                { status: 403 }
            );
        }

        const result = await prisma.$transaction(async (tx) => {
            // 1. Fetch booking with items
            const booking = await tx.booking.findUnique({
                where: { id: bId },
                include: {
                    items: {
                        include: {
                            selectedOptions: true
                        }
                    },
                    customer: true,
                    billingCustomer: true
                }
            });

            if (!booking) {
                throw new Error("Booking not found");
            }

            if (!isAdmin) {
                const ownBranchId = Number(session.user.branchId);
                if (!Number.isInteger(ownBranchId) || ownBranchId <= 0 ||
                    Number(booking.branchId) !== ownBranchId) {
                    throw new Error("You can only process bookings in your own branch");
                }
            }

            if (!booking.isConfirmed ||
                ["CANCELLED", "RETURNED"].includes(booking.status)) {
                throw new Error("Booking is not eligible for checkout");
            }

            const effectiveBillingId = booking.billingCustomerId || booking.customerId;
            const billingName = booking.billingCustomer?.name || booking.customer.name;

            await preventDuplicateBookingPayment(tx, [bId]);

            if (Number(discount) > 0) {
                const previousReturn = await tx.sale_return.findFirst({
                    where: { bookingId: bId },
                    select: { id: true }
                });

                if (previousReturn) {
                    throw new Error(
                        "Additional discount after a sale return requires accounting review."
                    );
                }
            }

            // 2. Process items
            let itemsLeftBehind = false;
            const deliveryRecords = [];
            const counterReceipts = [];
            const processedDeliveryItems = new Set();

            for (const deliverInfo of itemsToDeliver) {
                const item = booking.items.find(i => i.id === parseInt(deliverInfo.itemId));
                if (!item || item.itemStatus === "DELIVERED") continue;

                if (Number(item.returnedQuantity || 0) >= Number(item.quantity)) {
                    continue;
                }

                const qtyToDeliver = Number(deliverInfo.quantityToDeliver ?? 0);
                const originalQty = Number(item.quantity);
                const qtyRemaining = originalQty -
                    Number(item.returnedQuantity || 0);

                if (qtyToDeliver === 0) {
                    if (qtyRemaining > 0) {
                        itemsLeftBehind = true;
                    }
                    continue;
                }

                if (!Number.isFinite(qtyToDeliver) ||
                    qtyToDeliver < 0 ||
                    qtyToDeliver > qtyRemaining ||
                    processedDeliveryItems.has(item.id)) {
                    throw new Error("Invalid or duplicate delivery quantity");
                }

                processedDeliveryItems.add(item.id);

                deliveryRecords.push({
                    bookingId: bId,
                    bookingNumber: booking.bookingNumber,
                    itemId: item.id,
                    quantity: qtyToDeliver,
                    outstandingBefore: Number(booking.remainingAmount)
                });

                if (qtyToDeliver < qtyRemaining) {
                    itemsLeftBehind = true;

                    // Split item:
                    // A. Update original item's quantity to qtyRemaining - qtyToDeliver
                    const newQtyOriginal = originalQty - qtyToDeliver;
                    const ratio = qtyToDeliver / originalQty;
                    const itemDiscountTotal = Number(item.discount || 0);
                    const originalPrice = Number(item.totalPrice);

                    const deliveredDiscount = Math.round(
                        itemDiscountTotal * ratio * 100
                    ) / 100;

                    const newOriginalDiscount = Math.round(
                        (itemDiscountTotal - deliveredDiscount) * 100
                    ) / 100;

                    const deliveredPrice = Math.round(
                        originalPrice * ratio * 100
                    ) / 100;

                    const newOriginalPrice = Math.round(
                        (originalPrice - deliveredPrice) * 100
                    ) / 100;

                    await tx.booking_item.update({
                        where: { id: item.id },
                        data: {
                            quantity: newQtyOriginal,
                            discount: newOriginalDiscount,
                            totalPrice: newOriginalPrice
                        }
                    });

                    // B. Create a new booking_item that is fully DELIVERED


                    const newDeliveredItem = await tx.booking_item.create({
                        data: {
                            bookingId: bId,
                            productId: item.productId,
                            quantity: qtyToDeliver,
                            unitPrice: item.unitPrice,
                            totalPrice: deliveredPrice,
                            costPrice: item.costPrice,
                            cuttingCost: item.cuttingCost,
                            discount: deliveredDiscount,
                            materialCost: item.materialCost,
                            stitchingCost: item.stitchingCost,
                            stitchingType: item.stitchingType,
                            cuffType: item.cuffType,
                            pohnchaType: item.pohnchaType,
                            gheraType: item.gheraType,
                            galaType: item.galaType,
                            galaSize: item.galaSize,
                            pocketType: item.pocketType,
                            shalwarType: item.shalwarType,
                            hasShalwarPocket: item.hasShalwarPocket,
                            hasFrontPockets: item.hasFrontPockets,
                            itemStatus: "DELIVERED",
                            itemNote: item.itemNote,
                            qameez_lambai: item.qameez_lambai,
                            bazoo: item.bazoo,
                            teera: item.teera,
                            galaa: item.galaa,
                            chaati: item.chaati,
                            gheera: item.gheera,
                            kaf: item.kaf,
                            gehra_gird: item.gehra_gird,
                            shalwar_lambai: item.shalwar_lambai,
                            puhncha: item.puhncha,
                            shalwar_gheera: item.shalwar_gheera,
                            chaati_around: item.chaati_around,
                            kamar_around: item.kamar_around,
                            hip_around: item.hip_around,
                            kandha: item.kandha,
                            wskot_lambai: item.wskot_lambai,
                            wskot_teera: item.wskot_teera,
                            wskot_gala: item.wskot_gala,
                            wskot_chaati: item.wskot_chaati,
                            wskot_kamar: item.wskot_kamar,
                            wskot_hip: item.wskot_hip,
                            front_pocket: item.front_pocket,
                            side_pocket: item.side_pocket,
                            shalwar_pocket: item.shalwar_pocket
                        }
                    });

                    // C. Copy selected options
                    deliveryRecords[deliveryRecords.length - 1].deliveredItemId = newDeliveredItem.id;
                    if (item.selectedOptions && item.selectedOptions.length > 0) {
                        await tx.booking_item_stitching_option.createMany({
                            data: item.selectedOptions.map(opt => ({
                                bookingItemId: newDeliveredItem.id,
                                stitchingOptionId: opt.stitchingOptionId,
                                price: opt.price
                            }))
                        });
                    }
                } else {
                    // qtyToDeliver === qtyRemaining: Mark item as DELIVERED
                    await tx.booking_item.update({
                        where: { id: item.id },
                        data: {
                            itemStatus: "DELIVERED"
                        }
                    });
                }
            }

            // Also check if there are other undelivered items in the booking that weren't in itemsToDeliver
            const remainingUndeliveredItems = await tx.booking_item.findMany({
                where: {
                    bookingId: bId,
                    NOT: { itemStatus: "DELIVERED" }
                }
            });

            if (remainingUndeliveredItems.some(item =>
                Number(item.quantity) > Number(item.returnedQuantity || 0)
            )) {
                itemsLeftBehind = true;
            }

            // 3. Calculate new financial state of the booking
            const currentTotal = parseFloat(booking.totalAmount || 0);
            const currentAdvance = parseFloat(booking.advanceAmount || 0);
            const currentRemaining = parseFloat(booking.remainingAmount || 0);

            if (!Number.isFinite(discAmt) ||
                discAmt < 0 ||
                discAmt > currentRemaining ||
                Math.abs(discAmt * 100 - Math.round(discAmt * 100)) > 0.000001) {
                throw new Error("Discount cannot exceed outstanding booking balance");
            }

            // Additional discount directly reduces the booking's total amount
            const newTotalAmount = Math.max(0, currentTotal - discAmt);
            const appliedCash = Math.min(
                cashAmt,
                Math.max(0, currentRemaining - discAmt)
            );
            const newAdvanceAmount = currentAdvance + appliedCash;
            const newRemainingAmount = Math.max(0, currentRemaining - appliedCash - discAmt);

            // Determine status
            let newStatus = booking.status;
            let newBillStatus = booking.billStatus;

            if (itemsLeftBehind) {
                newStatus = "PARTIALLY_DELIVERED";
                newBillStatus = newRemainingAmount <= 0 ? "Clear" : (newAdvanceAmount <= 0 ? "Pending" : "Partially Pending");
            } else {
                // All items delivered
                if (newRemainingAmount === 0) {
                    newStatus = "PAID";
                    newBillStatus = "Clear";
                } else {
                    newStatus = "TRANSFERRED_TO_LEDGER";
                    newBillStatus = "Transferred To Ledger";
                }
            }

            // 4. Update the Booking record
            const updatedBooking = await tx.booking.update({
                where: { id: bId },
                data: {
                    totalAmount: newTotalAmount,
                    advanceAmount: newAdvanceAmount,
                    remainingAmount: newRemainingAmount,
                    status: newStatus,
                    billStatus: newBillStatus
                }
            });

            if (submittedCash > 0) {
                await enforceDrWarning(tx, body, {
                    customerId: effectiveBillingId,
                    payment: submittedCash,
                    discount: discAmt
                });
            }

            // 5. Update Ledger Bookkeeping
            // Pure receiving: credit only the actual cash received
            const branchId = Number(
                isAdmin ? body.branchId : session.user.branchId
            );
            if (![1, 2].includes(branchId)) {
                throw new Error("Select a valid receiving branch (GR or GC)");
            }

            const receivingBranch = await tx.branch.findUnique({
                where: { id: branchId }
            });

            if (!receivingBranch || receivingBranch.isActive === false) {
                throw new Error("Invalid or inactive receiving branch");
            }

            for (const payment of [
                { amount: appliedCash, bookingId: bId },
                {
                    amount: Math.max(0, cashAmt - appliedCash),
                    bookingId: null
                }
            ]) {
                if (payment.amount <= 0) continue;
                const checkoutEntryDate = new Date();
                const descNotes = payment.bookingId
                    ? `Checkout Payment - Booking #${booking.bookingNumber || booking.id}`
                    : "Excess checkout payment - customer balance allocation";

                // Record in dedicated receiving model
                const receiving = await tx.receiving.create({
                    data: {
                        receiptNo: `REC-${randomUUID()}`,
                        customerId: effectiveBillingId,
                        bookingId: payment.bookingId,
                        amount: payment.amount,
                        paymentMode: 'CASH',
                        source: payment.bookingId ? 'Receiving' : 'Ledger',
                        branchId: branchId || null,
                        receivingDate: checkoutEntryDate,
                        description: descNotes
                    }
                });

                if (payment.bookingId) {
                    counterReceipts.push(receiving.id);
                    await saveDirectReceivingClassification(
                        tx,
                        {
                            ...booking,
                            classificationCurrentDiscount: discAmt,
                            totalAmount: newTotalAmount,
                            advanceAmount: currentAdvance,
                            remainingAmount:
                                Math.max(0, currentRemaining - discAmt)
                        },
                        receiving
                    );
                }

                await tx.ledgerentry.create({
                    data: {
                        customerId: effectiveBillingId,
                        type: 'CREDIT',
                        amount: payment.amount,
                        description: descNotes,
                        bookingId: payment.bookingId,
                        receivingId: receiving.id,
                        branchId: payment.bookingId ? booking.branchId : branchId,
                        entryDate: checkoutEntryDate
                    }
                });

                await tx.customer.update({
                    where: { id: effectiveBillingId },
                    data: {
                        balance: { decrement: payment.amount }
                    }
                });

                const branchAllocations = payment.bookingId
                    ? [{
                        owningBranchId: booking.branchId,
                        amount: Number(payment.amount).toFixed(2)
                    }]
                    : await planBranchPayment(tx, {
                        customerId: effectiveBillingId,
                        receivingBranchId: branchId,
                        amount: payment.amount
                    });

                await recordBranchPaymentAllocation(tx, {
                    receivingId: receiving.id,
                    customerId: effectiveBillingId,
                    receivingBranchId: branchId,
                    allocations: branchAllocations,
                    actorId: Number(session.user.id)
                });

                if (!payment.bookingId) {
                    await allocateLedgerPayment(tx, {
                        customerId: effectiveBillingId,
                        branchId,
                        amount: payment.amount,
                        receivingId: receiving.id,
                        allocatedById: Number(session.user.id),
                        branchAllocations
                    });
                }

                // B. Debit Cash Account (for cash received)
                const cashAccount = await tx.customer.findFirst({ where: { name: 'Cash Account' } });
                if (!cashAccount) {
                    throw new Error("Cash Account is missing");
                }
                {
                    await tx.ledgerentry.create({
                        data: {
                            customerId: cashAccount.id,
                            type: 'DEBIT',
                            amount: payment.amount,
                            description: `Cash received at Checkout from ${billingName} (Booking #${booking.bookingNumber || booking.id})`,
                            bookingId: payment.bookingId,
                            receivingId: receiving.id,
                            branchId: branchId || null,
                            entryDate: checkoutEntryDate
                        }
                    });

                    await tx.customer.update({
                        where: { id: cashAccount.id },
                        data: {
                            balance: { increment: payment.amount }
                        }
                    });
                }
            }

            // If a discount is granted, adjust customer balance with a separate discount entry if needed, or don't mix it with receivings
            if (discAmt > 0) {
                await tx.ledgerentry.create({
                    data: {
                        customerId: effectiveBillingId,
                        type: "CREDIT",
                        amount: discAmt,
                        description: `Checkout discount for Booking #${booking.bookingNumber || booking.id}`,
                        bookingId: bId,
                        branchId: booking.branchId || null,
                        entryDate: new Date()
                    }
                });

                await tx.customer.update({
                    where: { id: effectiveBillingId },
                    data: {
                        balance: { decrement: discAmt }
                    }
                });

                await adjustCustomerBranchBalance(tx, {
                    customerId: effectiveBillingId,
                    branchId: booking.branchId,
                    adjustment: (-Number(discAmt)).toFixed(2)
                });
            }

            // Confirmed booking debt is already recorded in the customer ledger.
            // Delivery changes booking status without posting the debt again.

            for (const record of deliveryRecords) {
                record.outstandingAfter = newRemainingAmount;
            }

            const requiresDeliveryVerification =
                deliveryRecords.length > 0 && newRemainingAmount > 0;

            if (isStaffSubmission &&
                (submittedCash > 0 || requiresDeliveryVerification)) {
                if (!effectiveBillingId) {
                    throw new Error("Booking has no billing customer");
                }

                await tx.pendingpayment.create({
                    data: {
                        customerId: effectiveBillingId,
                        bookingId: bId,
                        amount: submittedCash,
                        paymentMethod: "CASH",
                        source: submittedCash > 0 ? "CHECKOUT" : "DELIVERY",
                        status: "PENDING",
                        description: `Checkout payment for Booking #${booking.bookingNumber || bId}`,
                        payload: {
                            allocations: submittedCash > 0
                                ? [{ bookingId: bId, amount: submittedCash }]
                                : [],
                            deliveries: deliveryRecords
                        },
                        branchId,
                        submittedById: Number(session.user.id)
                    }
                });

                return {
                    ...updatedBooking,
                    pending: true,
                    message: "Submitted for cashier verification"
                };
            }

            // Direct handover evidence only. No cash or ledger posting.
            if (!isStaffSubmission && deliveryRecords.length && effectiveBillingId) {
                const now = new Date();
                await tx.pendingpayment.create({ data: {
                    customerId: effectiveBillingId, bookingId: booking.id, branchId,
                    source: "DELIVERY", status: "APPROVED", amount: 0, approvedAmount: 0,
                    submittedAt: now, approvedAt: now, submittedById: Number(session.user.id),
                    approvedById: Number(session.user.id), description: "Direct handover record",
                    payload: { deliveries: deliveryRecords, direct: true, counterReceipts }
                } });
            }
            return updatedBooking;
        }, {
            maxWait: 5000,
            timeout: 20000, isolationLevel: "Serializable"
        });

        return NextResponse.json(result);
    } catch (err) {
        const warningResponse = drWarningResponse(err);
        if (warningResponse) return warningResponse;

        console.error("Checkout process failed:", err);
        return NextResponse.json(
            { error: err.message || "Checkout process failed" },
            { status: 500 }
        );
    }
}
