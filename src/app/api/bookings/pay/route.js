import { wholeBooking, wholeInput, divideLine } from "@/lib/wholeRupees.mjs";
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
import { getNextCustomerId } from "@/lib/customerHelper";

// ── Account helpers ───────────────────────────────────────────────────────────
async function getOrCreateCashAccount(tx) {
    let acc = await tx.customer.findFirst({ where: { name: 'Cash Account' } });
    if (!acc) {
        const nextId = await getNextCustomerId(tx);
        acc = await tx.customer.create({
            data: { id: nextId, name: 'Cash Account', code: 'CASH-001', notes: 'System account for cash transactions' }
        });
    }
    return acc;
}

async function getOrCreateBankAccount(tx, bankId) {
    const bank = await tx.bank.findUnique({ where: { id: bankId } });
    if (!bank) throw new Error(`Bank with ID ${bankId} not found`);
    const accountName = `Bank Account - ${bank.name}`;
    let acc = await tx.customer.findFirst({ where: { name: accountName } });
    if (!acc) {
        const nextId = await getNextCustomerId(tx);
        acc = await tx.customer.create({
            data: { id: nextId, name: accountName, code: `BANK-${bankId}`, notes: `System receiving account for ${bank.name}` }
        });
    }
    return { acc, bank };
}

export async function POST(req) {
    try {
        const session = await getServerSession(authOptions);
        const body = await req.json();
        const {
            bookingId,
            bookingIds,
            bookingAllocations,
            paymentAmount = 0,
            discountAmount = 0,
            itemsDelivery,
            paymentMethod = 'CASH',
            bankId = null
        } = body;

        let targetBookingIds = [];
        if (Array.isArray(bookingAllocations) && bookingAllocations.length > 0) {
            targetBookingIds = bookingAllocations.map(a => parseInt(a.bookingId)).filter(Boolean);
        } else if (Array.isArray(bookingIds) && bookingIds.length > 0) {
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

        const validMoney = value => {
            const n = Number(value);
            return Number.isFinite(n) &&
                n >= 0 &&
                n <= 99999999.99 &&
                Math.abs(n * 100 - Math.round(n * 100)) < 0.000001;
        };

        if (!validMoney(paymentAmount) || !validMoney(discountAmount)) {
            return NextResponse.json(
                { error: "Invalid payment or discount amount" },
                { status: 400 }
            );
        }

        if (Array.isArray(bookingAllocations) &&
            bookingAllocations.some(a =>
                !a || !validMoney(a.paymentAmount ?? 0) ||
                !validMoney(a.discountAmount ?? 0))) {
            return NextResponse.json(
                { error: "Invalid booking allocation amount" },
                { status: 400 }
            );
        }

        let totalPayAmt = Number(paymentAmount);
        let totalDiscountAmt = Number(discountAmount);
        const resolvedBankId = bankId ? parseInt(bankId) : null;
        const resolvedMethod = (paymentMethod || 'CASH').toUpperCase();
        const userRole = String(session?.user?.role || '').trim().toUpperCase();
        const isStaffSubmission = userRole === 'STAFF';

        if (!session?.user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (isStaffSubmission && totalPayAmt > 0 && !['CASH', 'BANK'].includes(resolvedMethod)) {
            return NextResponse.json({ error: 'Unsupported payment method' }, { status: 400 });
        }
        if (isStaffSubmission && resolvedMethod === 'BANK' && !resolvedBankId) {
            return NextResponse.json({ error: 'A bank must be selected for bank payments' }, { status: 400 });
        }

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
            if (bookings.some(b => !b.isConfirmed ||
                ["CANCELLED", "RETURNED"].includes(b.status))) {
                throw new Error("One or more bookings are not eligible for payment");
            }

            if (!isAdmin) {
                const ownBranchId = Number.parseInt(session.user.branchId, 10);
                if (!Number.isInteger(ownBranchId) || ownBranchId <= 0 || bookings.some(b => Number(b.branchId) !== ownBranchId)) {
                    throw new Error('You can only submit payments for bookings in your own branch');
                }
            }

            await preventDuplicateBookingPayment(tx, targetBookingIds);

            // Preserve the caller's requested order
            const orderedBookings = targetBookingIds
                .map(id => bookings.find(b => b.id === id))
                .filter(Boolean);

            if (bookings.every(b => wholeBooking(b.id)) &&
                (![paymentAmount, discountAmount].every(wholeInput) ||
                 (bookingAllocations || []).some(a => !wholeInput(a.paymentAmount) || !wholeInput(a.discountAmount)))) {
                throw new Error("Enter payments and discounts in whole rupees.");
            }

            // Build allocation map: bookingId -> { paymentAmount, discountAmount, itemsDelivery }
            const allocationMap = new Map();

            if (Array.isArray(bookingAllocations) && bookingAllocations.length > 0) {
                let sumAllocPay = 0;
                let sumAllocDisc = 0;
                for (const alloc of bookingAllocations) {
                    const bId = parseInt(alloc.bookingId);
                    const p = Math.max(0, parseFloat(alloc.paymentAmount) || 0);
                    const d = Math.max(0, parseFloat(alloc.discountAmount) || 0);
                    sumAllocPay += p;
                    sumAllocDisc += d;
                    allocationMap.set(bId, {
                        paymentAmount: p,
                        discountAmount: d,
                        itemsDelivery: alloc.itemsDelivery || []
                    });
                }
                if (totalPayAmt === 0 && sumAllocPay > 0) totalPayAmt = sumAllocPay;
                if (totalDiscountAmt === 0 && sumAllocDisc > 0) totalDiscountAmt = sumAllocDisc;
            } else {
                let remDisc = totalDiscountAmt;
                let remPay = totalPayAmt;

                for (let i = 0; i < orderedBookings.length; i++) {
                    const b = orderedBookings[i];
                    const bRem = parseFloat(b.remainingAmount || 0);

                    const allocD = Math.min(bRem, remDisc);
                    remDisc -= allocD;

                    const remAfterD = Math.max(0, bRem - allocD);
                    const isLast = (i === orderedBookings.length - 1);
                    const allocP = isLast ? remPay : Math.min(remAfterD, remPay);
                    remPay -= allocP;

                    const bItemsDelivery = Array.isArray(itemsDelivery)
                        ? itemsDelivery.filter(del => b.items.some(it => it.id === parseInt(del.itemId)))
                        : [];

                    allocationMap.set(b.id, {
                        paymentAmount: Math.max(0, allocP),
                        discountAmount: Math.max(0, allocD),
                        itemsDelivery: bItemsDelivery
                    });
                }
            }

            // Apply financial validation to all user roles.
            {
                const billingId = orderedBookings[0].billingCustomerId || orderedBookings[0].customerId;
                if (!billingId || orderedBookings.some(b => (b.billingCustomerId || b.customerId) !== billingId)) {
                    throw new Error("Selected bookings must belong to the same billing customer");
                }

                if (bookings.length !== targetBookingIds.length) {
                    throw new Error("Invalid or duplicate booking selection");
                }

                const allocated = Array.from(allocationMap.values()).reduce(
                    (sum, a) => sum + Number(a.paymentAmount || 0), 0
                );

                if (!Number.isFinite(allocated) || Math.abs(allocated - totalPayAmt) > 0.005) {
                    throw new Error("Payment allocation does not match the submitted amount");
                }

                if (allocated > 0 && !["CASH", "BANK"].includes(resolvedMethod)) {
                    throw new Error("Unsupported payment method");
                }

                if (allocated > 0 && resolvedMethod === "BANK") {
                    const bank = resolvedBankId
                        ? await tx.bank.findUnique({ where: { id: resolvedBankId } })
                        : null;
                    if (!bank || !bank.isActive) {
                        throw new Error("Invalid or inactive bank account");
                    }
                }
            }

            // Validate discounts for every user role.
            const selectedIds = new Set(orderedBookings.map(b => b.id));

            let validatedDiscount = 0;

            for (const [id, alloc] of allocationMap) {
                if (!selectedIds.has(id)) {
                    throw new Error("Invalid booking allocation");
                }

                const booking = orderedBookings.find(b => b.id === id);
                const discount = Number(alloc.discountAmount);
                const remaining = Number(booking.remainingAmount);
                if (wholeBooking(id) && (!wholeInput(discount) || !wholeInput(alloc.paymentAmount))) {
                    throw new Error("Pay older fractional balances separately from new bookings.");
                }

                if (!Number.isFinite(discount) ||
                    discount < 0 ||
                    discount > remaining ||
                    Math.abs(discount * 100 - Math.round(discount * 100)) > 0.000001) {
                    throw new Error("Invalid discount for selected booking");
                }

                if (discount > 0) {
                    const previousReturn = await tx.sale_return.findFirst({
                        where: { bookingId: id },
                        select: { id: true }
                    });

                    if (previousReturn) {
                        throw new Error(
                            "Additional discount after a sale return requires accounting review."
                        );
                    }
                }

                validatedDiscount += discount;
            }

            if (!Number.isFinite(totalDiscountAmt) ||
                Math.abs(validatedDiscount - totalDiscountAmt) > 0.005) {
                throw new Error("Discount allocation does not match submitted discount");
            }

            if (totalPayAmt > 0) {
                const warningBooking = orderedBookings[0];

                await enforceDrWarning(tx, body, {
                    customerId: warningBooking.billingCustomerId || warningBooking.customerId,
                    payment: totalPayAmt,
                    discount: Number(validatedDiscount.toFixed(2))
                });
            }

            const updatedBookings = [];
            const deliveryRecords = [];
            const counterReceipts = [];
            const processedDeliveryItems = new Set();

            // 1. Process delivery and financial updates for each target booking
            for (const booking of orderedBookings) {
                const bId = booking.id;
                const alloc = allocationMap.get(bId) || { paymentAmount: 0, discountAmount: 0, itemsDelivery: [] };
                // Staff payments remain pending until cashier approval.
                const bPayAmt = isStaffSubmission ? 0 : Math.min(
                    alloc.paymentAmount,
                    Math.max(0, Number(booking.remainingAmount) - alloc.discountAmount)
                );
                const bDiscountAmt = alloc.discountAmount;
                const bTotalDeduction = bPayAmt + bDiscountAmt;
                const bItemsDelivery = alloc.itemsDelivery || (Array.isArray(itemsDelivery)
                    ? itemsDelivery.filter(del => booking.items.some(it => it.id === parseInt(del.itemId)))
                    : []);

                // A. Process suit delivery quantities (INDEPENDENT of payment)
                if (Array.isArray(bItemsDelivery) && bItemsDelivery.length > 0) {
                    for (const delInfo of bItemsDelivery) {
                        const item = booking.items.find(i => i.id === parseInt(delInfo.itemId));
                        if (!item) continue;

                        const delNow = Number(delInfo.deliverNowQty ?? 0);
                        const originalQty = Number(item.quantity);
                        const totalQty = originalQty -
                            Number(item.returnedQuantity || 0);

                        if (item.itemStatus === "DELIVERED") continue;

                        if (Number(item.returnedQuantity || 0) >= Number(item.quantity)) {
                            continue;
                        }

                        if (delNow === 0) continue;
                        if (delNow < 0) {
                            throw new Error("Invalid delivery quantity");
                        }

                        if (!Number.isFinite(delNow) ||
                            delNow > totalQty ||
                            processedDeliveryItems.has(item.id)) {
                            throw new Error("Invalid or duplicate delivery quantity");
                        }

                        processedDeliveryItems.add(item.id);

                        deliveryRecords.push({
                            bookingId: bId,
                            bookingNumber: booking.bookingNumber,
                            itemId: item.id,
                            quantity: delNow,
                            outstandingBefore: Number(booking.remainingAmount)
                        });

                        if (delNow >= totalQty) {
                            await tx.booking_item.update({
                                where: { id: item.id },
                                data: { itemStatus: "DELIVERED" }
                            });
                        } else {
                            const remainingQty = originalQty - delNow;
                            const whole = wholeBooking(booking.id);
                            const [delTotalPrice, remTotalPrice] = divideLine(
                                item.totalPrice, originalQty, delNow, whole);
                            const [deliveredDiscount, remainingDiscount] = divideLine(
                                item.discount || 0, originalQty, delNow, whole);

                            await tx.booking_item.update({
                                where: { id: item.id },
                                data: {
                                    quantity: remainingQty,
                                    totalPrice: remTotalPrice,
                                    discount: remainingDiscount
                                }
                            });

                            const newDeliveredItem = await tx.booking_item.create({
                                data: {
                                    bookingId: bId,
                                    productId: item.productId,
                                    quantity: delNow,
                                    unitPrice: item.unitPrice,
                                    totalPrice: delTotalPrice,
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
                        }
                    }
                }

                // B. Financial calculations for this booking
                const currentTotal = parseFloat(booking.totalAmount || 0);
                const currentRemaining = parseFloat(booking.remainingAmount || 0);
                const currentAdvance = parseFloat(booking.advanceAmount || 0);

                const updatedTotal = Math.max(0, currentTotal - bDiscountAmt);
                const updatedRemaining = Math.max(0, currentRemaining - bTotalDeduction);
                const updatedAdvance = currentAdvance + bPayAmt;
                const updatedBillStatus = updatedRemaining <= 0 ? "Clear" : (updatedAdvance <= 0 ? "Pending" : "Partially Pending");

                // Check item delivery status for booking status
                const allBookingItems = await tx.booking_item.findMany({
                    where: { bookingId: bId },
                    select: { id: true, itemStatus: true, quantity: true, returnedQuantity: true }
                });
                const activeBookingItems = allBookingItems.filter(i =>
                    Number(i.quantity) > Number(i.returnedQuantity || 0)
                );

                const hasUndelivered = activeBookingItems.some(
                    i => i.itemStatus !== "DELIVERED"
                );

                let newBookingStatus = booking.status;
                if (!hasUndelivered && allBookingItems.length > 0) {
                    newBookingStatus = updatedRemaining === 0 ? "PAID" : "TRANSFERRED_TO_LEDGER";
                } else if (activeBookingItems.some(i => i.itemStatus === "DELIVERED")) {
                    newBookingStatus = "PARTIALLY_DELIVERED";
                }

                const updatedB = await tx.booking.update({
                    where: { id: bId },
                    data: {
                        totalAmount: updatedTotal,
                        remainingAmount: updatedRemaining,
                        advanceAmount: updatedAdvance,
                        billStatus: updatedBillStatus,
                        status: newBookingStatus
                    }
                });

                for (const record of deliveryRecords) {
                    if (record.bookingId === bId) {
                        record.outstandingAfter = updatedRemaining;
                    }
                }

                updatedBookings.push(updatedB);
            }

            // 2. Ledger and Receiving Entries for all paid bookings
            const primaryBooking = orderedBookings[0];
            const effectiveBillingId = primaryBooking.billingCustomerId || primaryBooking.customerId;
            const billingName = primaryBooking.billingCustomer?.name || primaryBooking.customer?.name || "Customer";
            const payEntryDate = new Date();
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

            const submittedBookingPay = Array.from(allocationMap.values()).reduce((sum, a) => sum + (a.paymentAmount || 0), 0);
            const actualTotalPay = isStaffSubmission ? 0 : orderedBookings.reduce((sum, booking) => {
                const alloc = allocationMap.get(booking.id);
                if (!alloc) return sum;
                return sum + Math.min(
                    alloc.paymentAmount,
                    Math.max(0, Number(booking.remainingAmount) - alloc.discountAmount)
                );
            }, 0);
            const actualTotalDiscount = Array.from(allocationMap.values()).reduce((sum, a) => sum + (a.discountAmount || 0), 0);

            const requiresDeliveryVerification = deliveryRecords.some(
                record => record.outstandingAfter > 0
            );

            if (isStaffSubmission &&
                (submittedBookingPay > 0 || requiresDeliveryVerification)) {
                const pendingAllocations = orderedBookings
                    .map(booking => ({ bookingId: booking.id, amount: Number(allocationMap.get(booking.id)?.paymentAmount || 0) }))
                    .filter(item => item.amount > 0);
                await tx.pendingpayment.create({
                    data: {
                        customerId: effectiveBillingId,
                        bookingId: primaryBooking.id,
                        amount: submittedBookingPay,
                        paymentMethod: resolvedMethod,
                        bankId: resolvedMethod === 'BANK' ? resolvedBankId : null,
                        source: submittedBookingPay > 0 ? 'BOOKING_PAY' : 'DELIVERY',
                        status: 'PENDING',
                        description: deliveryRecords.length > 0
                            ? (submittedBookingPay > 0
                                ? "Payment and delivery verification"
                                : "Unpaid delivery verification")
                            : "Booking payment submitted for approval",
                        payload: {
                            allocations: pendingAllocations,
                            deliveries: deliveryRecords,
                            entryDate: payEntryDate.toISOString()
                        },
                        branchId,
                        submittedById: Number.parseInt(session.user.id, 10)
                    }
                });
            }

            if (actualTotalPay > 0) {
                for (const booking of orderedBookings) {
                    const alloc = allocationMap.get(booking.id);
                    const bPayAmt = alloc ? Math.min(
                        alloc.paymentAmount,
                        Math.max(0, Number(booking.remainingAmount) - alloc.discountAmount)
                    ) : 0;
                    if (bPayAmt <= 0) continue;

                    const descNotes = `Payment received for Booking #${booking.bookingNumber || booking.id}`;

                    const receiving = await tx.receiving.create({
                        data: {
                            receiptNo: `REC-${randomUUID()}`,
                            customerId: effectiveBillingId,
                            bookingId: booking.id,
                            amount: bPayAmt,
                            paymentMode: resolvedMethod,
                            bankId: resolvedBankId,
                            source: 'Receiving',
                            branchId,
                            receivingDate: payEntryDate,
                            description: descNotes
                        }
                    });

                    counterReceipts.push(receiving.id);
                    await saveDirectReceivingClassification(
                        tx,
                        {
                            ...booking,
                            classificationCurrentDiscount:
                                Number(alloc.discountAmount || 0),
                            totalAmount: Number(booking.totalAmount)
                                - Number(alloc.discountAmount || 0),
                            remainingAmount: Number(booking.remainingAmount)
                                - Number(alloc.discountAmount || 0)
                        },
                        receiving
                    );

                    await tx.ledgerentry.create({
                        data: {
                            customerId: effectiveBillingId,
                            type: 'CREDIT',
                            amount: bPayAmt,
                            description: descNotes,
                            bookingId: booking.id,
                            receivingId: receiving.id,
                            branchId: booking.branchId || branchId || null,
                            entryDate: payEntryDate
                        }
                    });

                    await recordBranchPaymentAllocation(tx, {
                        receivingId: receiving.id,
                        customerId: effectiveBillingId,
                        receivingBranchId: branchId,
                        allocations: [{
                            owningBranchId: booking.branchId,
                            amount: bPayAmt.toFixed(2)
                        }],
                        actorId: Number(session.user.id)
                    });

                    if (resolvedMethod === 'BANK' && resolvedBankId) {
                        const { acc: bankAcc, bank } = await getOrCreateBankAccount(tx, resolvedBankId);
                        await tx.ledgerentry.create({
                            data: {
                                customerId: bankAcc.id,
                                type: 'DEBIT',
                                amount: bPayAmt,
                                description: `Bank Received via ${bank.name} from ${billingName} for Booking #${booking.bookingNumber || booking.id}`,
                                bookingId: booking.id,
                                receivingId: receiving.id,
                                branchId,
                                entryDate: payEntryDate
                            }
                        });
                        await tx.customer.update({
                            where: { id: bankAcc.id },
                            data: { balance: { increment: bPayAmt } }
                        });
                        await tx.bank.update({
                            where: { id: resolvedBankId },
                            data: { balance: { increment: bPayAmt } }
                        });
                    } else {
                        const cashAcc = await getOrCreateCashAccount(tx);
                        await tx.ledgerentry.create({
                            data: {
                                customerId: cashAcc.id,
                                type: 'DEBIT',
                                amount: bPayAmt,
                                description: `Cash received from ${billingName} for Booking #${booking.bookingNumber || booking.id}`,
                                bookingId: booking.id,
                                receivingId: receiving.id,
                                branchId,
                                entryDate: payEntryDate
                            }
                        });
                        await tx.customer.update({
                            where: { id: cashAcc.id },
                            data: { balance: { increment: bPayAmt } }
                        });
                    }
                }

                // Decrement customer balance by total paid
                await tx.customer.update({
                    where: { id: effectiveBillingId },
                    data: { balance: { decrement: actualTotalPay } }
                });
            }

            // Adjust customer ledger balance for discount granted
            if (actualTotalDiscount > 0) {
                for (const booking of orderedBookings) {
                    const discount = Number(
                        allocationMap.get(booking.id)?.discountAmount || 0
                    );
                    if (discount <= 0) continue;

                    await tx.ledgerentry.create({
                        data: {
                            customerId: effectiveBillingId,
                            type: "CREDIT",
                            amount: discount,
                            description: `Discount granted for Booking #${booking.bookingNumber || booking.id}`,
                            bookingId: booking.id,
                            branchId: booking.branchId || null,
                            entryDate: new Date()
                        }
                    });

                    await adjustCustomerBranchBalance(tx, {
                        customerId: effectiveBillingId,
                        branchId: booking.branchId,
                        adjustment: (-Number(discount)).toFixed(2)
                    });
                }

                await tx.customer.update({
                    where: { id: effectiveBillingId },
                    data: { balance: { decrement: actualTotalDiscount } }
                });
            }

            // Apply surplus to outstanding debt before retaining customer credit.
            const excessPayment = Math.round(
                Math.max(0, totalPayAmt - actualTotalPay) * 100
            ) / 100;

            if (!isStaffSubmission && excessPayment > 0) {
                const description = "Excess booking payment - customer balance allocation";

                const receiving = await tx.receiving.create({
                    data: {
                        receiptNo: `REC-${randomUUID()}`,
                        customerId: effectiveBillingId,
                        amount: excessPayment,
                        paymentMode: resolvedMethod,
                        bankId: resolvedMethod === "BANK" ? resolvedBankId : null,
                        source: "Ledger",
                        branchId,
                        receivingDate: payEntryDate,
                        description
                    }
                });

                await tx.ledgerentry.create({
                    data: {
                        customerId: effectiveBillingId,
                        type: "CREDIT",
                        amount: excessPayment,
                        description,
                        receivingId: receiving.id,
                        branchId,
                        entryDate: payEntryDate
                    }
                });

                await tx.customer.update({
                    where: { id: effectiveBillingId },
                    data: { balance: { decrement: excessPayment } }
                });

                // Allocate surplus against outstanding debt across branches.
                const excessBranchAllocations = await planBranchPayment(tx, {
                    customerId: effectiveBillingId,
                    receivingBranchId: Number(branchId),
                    amount: excessPayment
                });

                await recordBranchPaymentAllocation(tx, {
                    receivingId: receiving.id,
                    customerId: effectiveBillingId,
                    receivingBranchId: Number(branchId),
                    allocations: excessBranchAllocations,
                    actorId: Number(session.user.id)
                });

                await allocateLedgerPayment(tx, {
                    customerId: effectiveBillingId,
                    branchId: Number(branchId),
                    amount: excessPayment,
                    receivingId: receiving.id,
                    allocatedById: Number(session.user.id),
                    branchAllocations: excessBranchAllocations
                });

                const account = resolvedMethod === "BANK"
                    ? (await getOrCreateBankAccount(tx, resolvedBankId)).acc
                    : await getOrCreateCashAccount(tx);

                await tx.ledgerentry.create({
                    data: {
                        customerId: account.id,
                        type: "DEBIT",
                        amount: excessPayment,
                        description,
                        receivingId: receiving.id,
                        branchId,
                        entryDate: payEntryDate
                    }
                });

                await tx.customer.update({
                    where: { id: account.id },
                    data: { balance: { increment: excessPayment } }
                });

                if (resolvedMethod === "BANK") {
                    await tx.bank.update({
                        where: { id: resolvedBankId },
                        data: { balance: { increment: excessPayment } }
                    });
                }
            }

            if (isStaffSubmission &&
                (submittedBookingPay > 0 || requiresDeliveryVerification)) {
                return { success: true, pending: true, message: 'Submitted for cashier verification', bookings: updatedBookings };
            }
            // Direct handover evidence only. No cash or ledger posting.
            if (!isStaffSubmission && deliveryRecords.length && effectiveBillingId) {
                const now = new Date();
                await tx.pendingpayment.create({ data: {
                    customerId: effectiveBillingId, bookingId: primaryBooking.id, branchId,
                    source: "DELIVERY", status: "APPROVED", amount: 0, approvedAmount: 0,
                    submittedAt: now, approvedAt: now, submittedById: Number(session.user.id),
                    approvedById: Number(session.user.id), description: "Direct handover record",
                    payload: { deliveries: deliveryRecords, direct: true, counterReceipts }
                } });
            }
            return updatedBookings.length === 1 ? updatedBookings[0] : { success: true, count: updatedBookings.length, bookings: updatedBookings };
        }, {
            maxWait: 10000,
            timeout: 30000, isolationLevel: "Serializable"
        });

        return NextResponse.json(result);
    } catch (error) {
        const warningResponse = drWarningResponse(error);
        if (warningResponse) return warningResponse;

        console.error("Error processing booking payment:", error);
        return NextResponse.json(
            { error: error.message || "Failed to process payment" },
            { status: 500 }
        );
    }
}
