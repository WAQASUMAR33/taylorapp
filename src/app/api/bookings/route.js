import { wholeInput, wholeBooking, lineRupees } from "@/lib/wholeRupees.mjs";
import { validateBookingStock, deductBookingStock } from "@/lib/bookingStockGuard";
import { saveDirectReceivingClassification } from "@/lib/saveDirectReceivingClassification";
import { attachBookingHistorySummary } from "@/lib/bookingHistorySummary";
import { protectReturnedBooking } from "@/lib/protectReturnedBooking";
import { phoneSearchConditions } from "@/lib/customerPhoneSearch.mjs";

import { enforceDrWarning, drWarningResponse } from "@/lib/checkDrBalance";
import { adjustCustomerBranchBalance } from "@/lib/customerBranchAccounting";
import { recordBranchPaymentAllocation } from "@/lib/branchPaymentAllocation";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkPermission } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { scopeBranchParam } from "@/lib/branchScope";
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

// Sync advance payment to the appropriate ledger account(s).
// paymentMethod: 'CASH' | 'BANK' | 'BOTH'
async function syncPaymentToAccounts(tx, { paymentMethod, bankId, advAmt, cashAmt, bankAmt, description, bookingId, entryDate, receivingId, branchId }) {
    if (advAmt <= 0) return;
    const resolvedDate = entryDate ? new Date(entryDate) : new Date();

    if (paymentMethod === 'CASH' || paymentMethod === 'BOTH' || !paymentMethod) {
        const amount = paymentMethod === 'BOTH' ? cashAmt : advAmt;
        if (amount > 0) {
            const cashAcc = await getOrCreateCashAccount(tx);
            await tx.ledgerentry.create({
                data: {
                    customerId: cashAcc.id,
                    type: 'DEBIT',
                    amount,
                    description: `Cash Received - ${description}`,
                    bookingId: bookingId || null,
                    receivingId: receivingId || null,
                    branchId: branchId || null,
                    entryDate: resolvedDate
                }
            });
            await tx.customer.update({ where: { id: cashAcc.id }, data: { balance: { increment: amount } } });
        }
    }

    if ((paymentMethod === 'BANK' || paymentMethod === 'BOTH') && bankId) {
        const amount = paymentMethod === 'BOTH' ? bankAmt : advAmt;
        if (amount > 0) {
            const { acc: bankAcc, bank } = await getOrCreateBankAccount(tx, bankId);
            await tx.ledgerentry.create({
                data: {
                    customerId: bankAcc.id,
                    type: 'DEBIT',
                    amount,
                    description: `Bank Received via ${bank.name} - ${description}`,
                    bookingId: bookingId || null,
                    receivingId: receivingId || null,
                    branchId: branchId || null,
                    entryDate: resolvedDate
                }
            });
            await tx.customer.update({ where: { id: bankAcc.id }, data: { balance: { increment: amount } } });
            await tx.bank.update({ where: { id: bankId }, data: { balance: { increment: amount } } });
        }
    }
}

// Reverse a previously-synced payment from ledger accounts.
async function reversePaymentFromAccounts(tx, { paymentMethod, bankId, advAmt, cashAmt, bankAmt }) {
    if (advAmt <= 0) return;

    if (paymentMethod === 'CASH' || paymentMethod === 'BOTH') {
        const amount = paymentMethod === 'BOTH' ? cashAmt : advAmt;
        if (amount > 0) {
            const cashAcc = await tx.customer.findFirst({ where: { name: 'Cash Account' } });
            if (cashAcc) {
                await tx.customer.update({ where: { id: cashAcc.id }, data: { balance: { decrement: amount } } });
            }
        }
    }

    if ((paymentMethod === 'BANK' || paymentMethod === 'BOTH') && bankId) {
        const amount = paymentMethod === 'BOTH' ? bankAmt : advAmt;
        if (amount > 0) {
            const bankAcc = await tx.customer.findFirst({ where: { name: { startsWith: `Bank Account -` } } });
            if (bankAcc) {
                await tx.customer.update({ where: { id: bankAcc.id }, data: { balance: { decrement: amount } } });
            }
            await tx.bank.update({ where: { id: bankId }, data: { balance: { decrement: amount } } });
        }
    }
}

// Reverse/restore all booking-related ledger entries when status becomes or exits RETURNED
async function handleReturnedStatusTransition(tx, bookingId, currentBooking, newStatus) {
    if (currentBooking.status !== "RETURNED" && newStatus === "RETURNED") {
        const entries = await tx.ledgerentry.findMany({
            where: { bookingId },
            include: { customer: true }
        });

        const originalEntries = entries.filter(e => !e.description.startsWith("Reversal:") && !e.description.startsWith("Restore:"));

        for (const entry of originalEntries) {
            const amount = parseFloat(entry.amount);
            const reverseType = entry.type === "DEBIT" ? "CREDIT" : "DEBIT";
            const reverseDesc = `Reversal: ${entry.description}`;

            await tx.ledgerentry.create({
                data: {
                    customerId: entry.customerId,
                    type: reverseType,
                    amount,
                    description: reverseDesc,
                    bookingId
                }
            });

            const isDebit = reverseType === "DEBIT";
            await tx.customer.update({
                where: { id: entry.customerId },
                data: {
                    balance: { [isDebit ? "increment" : "decrement"]: amount }
                }
            });

            if (entry.customer?.code && entry.customer.code.startsWith("BANK-")) {
                const bankId = parseInt(entry.customer.code.split("-")[1]);
                if (bankId) {
                    await tx.bank.update({
                        where: { id: bankId },
                        data: {
                            balance: { [isDebit ? "increment" : "decrement"]: amount }
                        }
                    });
                }
            }
        }
    } else if (currentBooking.status === "RETURNED" && newStatus !== "RETURNED") {
        const entries = await tx.ledgerentry.findMany({
            where: { bookingId },
            include: { customer: true }
        });

        const reversalEntries = entries.filter(e => e.description.startsWith("Reversal:"));

        for (const entry of reversalEntries) {
            const amount = parseFloat(entry.amount);
            const restoreType = entry.type === "DEBIT" ? "CREDIT" : "DEBIT";
            const restoreDesc = `Restore: ${entry.description}`;

            await tx.ledgerentry.create({
                data: {
                    customerId: entry.customerId,
                    type: restoreType,
                    amount,
                    description: restoreDesc,
                    bookingId
                }
            });

            const isDebit = restoreType === "DEBIT";
            await tx.customer.update({
                where: { id: entry.customerId },
                data: {
                    balance: { [isDebit ? "increment" : "decrement"]: amount }
                }
            });

            if (entry.customer?.code && entry.customer.code.startsWith("BANK-")) {
                const bankId = parseInt(entry.customer.code.split("-")[1]);
                if (bankId) {
                    await tx.bank.update({
                        where: { id: bankId },
                        data: {
                            balance: { [isDebit ? "increment" : "decrement"]: amount }
                        }
                    });
                }
            }
        }
    }
}

// Query constants for bookings
const STAFF_INCLUDE = {
    staff: { include: { customer: { select: { id: true, name: true, accountCategory: { select: { name: true } } } } } }
};
const TAILOR_CUTTER_SELECT = { select: { id: true, name: true, accountCategory: { select: { name: true } } } };
const BILLING_SELECT = {
    select: {
        id: true,
        code: true,
        name: true,
        fatherName: true,
        phone: true,
        address: true,
        measurementNo: true,
        balance: true
    }
};
const CUSTOMER_SELECT = {
    select: {
        id: true,
        code: true,
        name: true,
        fatherName: true,
        phone: true,
        email: true,
        address: true,
        balance: true,
        measurementNo: true,
        measurements: {
            orderBy: [{ takenAt: "desc" }, { id: "desc" }],
            take: 1
        }
    }
};

// GET - Fetch all bookings or a specific booking
export async function GET(req) {
    try {
        const session = await getServerSession(authOptions);
        const userBranchId = session?.user?.branchId;
        const isAdmin = session?.user?.role === "ADMIN";

        const { searchParams } = new URL(req.url);
        const id = searchParams.get("id");
        const customerId = searchParams.get("customerId");
        const branchId = scopeBranchParam(session, searchParams.get("branchId"));
        const dateFrom = searchParams.get("dateFrom") || searchParams.get("from");
        const dateTo = searchParams.get("dateTo") || searchParams.get("to");
        const deliveryFrom = searchParams.get("deliveryFrom");
        const deliveryTo = searchParams.get("deliveryTo");
        const search = searchParams.get("search");
        const all = searchParams.get("all") === "true";

        if (id) {
            const booking = await prisma.booking.findUnique({
                where: { id: parseInt(id) },
                include: {
                    customer: CUSTOMER_SELECT,
                    billingCustomer: BILLING_SELECT,
                    tailor: TAILOR_CUTTER_SELECT,
                    cutter: TAILOR_CUTTER_SELECT,
                    branch: true,
                    ...STAFF_INCLUDE,
                    items: {
                        include: {
                            product: { select: { id: true, name: true, sku: true } },
                            selectedOptions: { include: { stitchingOption: true } }
                        }
                    },
                    ledgerEntries: {
                        select: {
                            id: true,
                            type: true,
                            amount: true,
                            description: true,
                            entryDate: true,
                            customerId: true
                        },
                        orderBy: { entryDate: "desc" }
                    }
                }
            });
            return NextResponse.json(booking);
        }

        const ITEMS_INCLUDE = {
            items: {
                include: {
                    product: { select: { id: true, name: true, sku: true } },
                    selectedOptions: { include: { stitchingOption: true } }
                }
            }
        };

        const where = {};

        if (customerId) {
            const cid = parseInt(customerId);
            where.AND = where.AND || [];
            where.AND.push({
                OR: [
                    { customerId: cid },
                    { billingCustomerId: cid }
                ]
            });
        }

        const unpaidOnly = searchParams.get("unpaidOnly") === "true";
        if (unpaidOnly) {
            where.remainingAmount = { gt: 0 };
            where.status = { notIn: ["CANCELLED"] };
        }

        if (branchId && branchId !== "ALL") {
            where.branchId = parseInt(branchId);
        } else if (!isAdmin && userBranchId) {
            where.branchId = userBranchId;
        }

        if (dateFrom || dateTo) {
            where.bookingDate = {};
            if (dateFrom) {
                where.bookingDate.gte = new Date(`${dateFrom}T00:00:00.000Z`);
            }
            if (dateTo) {
                where.bookingDate.lte = new Date(`${dateTo}T23:59:59.999Z`);
            }
        } else if (!all && !customerId && !deliveryFrom && !deliveryTo && !search) {
            // Default to today's date when no filters are provided and all is not requested
            const now = new Date();
            const y = now.getFullYear();
            const m = String(now.getMonth() + 1).padStart(2, '0');
            const d = String(now.getDate()).padStart(2, '0');
            const todayStr = `${y}-${m}-${d}`;
            where.bookingDate = {
                gte: new Date(`${todayStr}T00:00:00.000Z`),
                lte: new Date(`${todayStr}T23:59:59.999Z`),
            };
        }

        if (deliveryFrom || deliveryTo) {
            where.deliveryDate = {};
            if (deliveryFrom) {
                where.deliveryDate.gte = new Date(`${deliveryFrom}T00:00:00.000Z`);
            }
            if (deliveryTo) {
                where.deliveryDate.lte = new Date(`${deliveryTo}T23:59:59.999Z`);
            }
        }

        if (search && search.trim()) {
            const q = search.trim();
            const customerConditions = [
                { name: { contains: q } },
                { fatherName: { contains: q } },
                ...phoneSearchConditions(q),
                { address: { contains: q } },
                { measurementNo: { contains: q } }
            ];

            where.OR = [
                { bookingNumber: { contains: q } },
                ...customerConditions.map(condition => ({
                    customer: condition
                })),
                ...customerConditions.map(condition => ({
                    billingCustomer: condition
                }))
            ];
        }

        const bookings = await prisma.booking.findMany({
            where,
            include: {
                customer: CUSTOMER_SELECT,
                billingCustomer: BILLING_SELECT,
                tailor: {
                    select: { id: true, name: true }
                },
                cutter: {
                    select: { id: true, name: true }
                },
                branch: true,
                staff: {
                    include: { customer: { select: { id: true, name: true, accountCategory: { select: { name: true } } } } }
                },
                ledgerEntries: {
                    select: {
                        id: true,
                        type: true,
                        amount: true,
                        description: true,
                        entryDate: true,
                        customerId: true
                    },
                    orderBy: { entryDate: "desc" }
                },
                ...ITEMS_INCLUDE
            },
            orderBy: { bookingDate: "desc" }
        });

        return NextResponse.json(
            await attachBookingHistorySummary(prisma, bookings)
        );
    } catch (error) {
        console.error("Failed to fetch bookings:", error);
        return NextResponse.json(
            { error: "Failed to fetch bookings: " + error.message, details: error.stack },
            { status: 500 }
        );
    }
}

// POST - Create a new booking

function validateBookingItemTotals(items, totalAmount, whole = true) {
    const toCents = value => {
        if (value == null || value === "" ||
            !["number", "string"].includes(typeof value)) {
            throw new Error("Invalid booking financial amount.");
        }

        const n = Number(value);

        if (!Number.isFinite(n) || n < 0 ||
            !Number.isSafeInteger(Math.round(n * 100)) ||
            Math.abs(n * 100 - Math.round(n * 100)) > 0.00001) {
            throw new Error("Invalid booking financial amount.");
        }

        return Math.round(n * 100);
    };

    let verifiedTotal = 0;

    for (const item of items) {
        const quantity = Number(item.quantity);

        if (!Number.isFinite(quantity) || quantity <= 0) {
            throw new Error("Invalid booking item quantity.");
        }

        const rate = toCents(item.unitPrice);
        if (whole && Math.abs(quantity * 100 - Math.round(quantity * 100)) > 0.000001) {
            throw new Error("Quantity supports two decimal places.");
        }
        const gross = whole ? lineRupees(item.unitPrice, quantity) * 100 : Math.round(rate * quantity);

        const discount = toCents(item.discount ?? 0);
        const net = toCents(item.totalPrice);

        if ((whole && discount % 100) || discount > gross || net !== gross - discount) {
            throw new Error(
                "Invalid item total. Price reductions must use the discount field."
            );
        }

        verifiedTotal += net;
    }

    if (verifiedTotal !== toCents(totalAmount)) {
        throw new Error("Booking total does not match verified item totals.");
    }
}

export async function POST(req) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user?.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        const userRole = String(session?.user?.role || "").trim().toUpperCase();
        const body = await req.json();
        const {
            customerId,
            billingCustomerId,
            bookingType,
            bookingDate,
            returnDate,
            deliveryDate,
            trialDate,
            tailorId,
            cutterId,
            tailorIds,   // array of employee IDs for tailors
            cutterIds,   // array of employee IDs for cutters
            totalAmount,
            advanceAmount,
            notes,
            items,
            // Payment method fields
            paymentMethod,
            bankId,
            cashAmount,
            bankAmount,
            branchId: reqBranchId,
            // Stitching Details
            cuffType,
            pohnchaType,
            gheraType,
            galaType,
            galaSize,
            pocketType,
            shalwarType,
            hasShalwarPocket,
            hasFrontPockets,
            confirmNow = false
        } = body;

        const isBookingAdmin = userRole === "ADMIN" ||
            Boolean(session?.user?.isAdmin);

        const resolvedBranchId = isBookingAdmin
            ? Number(reqBranchId)
            : Number(session.user.branchId);

        if (!Number.isInteger(resolvedBranchId) || resolvedBranchId <= 0) {
            return NextResponse.json(
                { error: "A valid booking branch must be selected." },
                { status: 400 }
            );
        }

        if (!isBookingAdmin && reqBranchId != null &&
            Number(reqBranchId) !== resolvedBranchId) {
            return NextResponse.json(
                { error: "You can only create bookings for your assigned branch." },
                { status: 403 }
            );
        }

        const validBookingBranch = await prisma.branch.findUnique({
            where: { id: resolvedBranchId },
            select: { id: true, isActive: true }
        });

        if (!validBookingBranch || !validBookingBranch.isActive) {
            return NextResponse.json(
                { error: "Selected booking branch does not exist." },
                { status: 400 }
            );
        }
        const resolvedPaymentMethod = paymentMethod || 'CASH';
        const resolvedBankId = bankId ? parseInt(bankId) : null;
        if (![advanceAmount, totalAmount, cashAmount, bankAmount].every(wholeInput)) {
            return NextResponse.json({ error: "Enter whole rupees only. Refresh the form and check the total." }, { status: 400 });
        }
        const resolvedCashAmt = parseFloat(cashAmount || 0);
        const resolvedBankAmt = parseFloat(bankAmount || 0);

        // The account that gets debited/credited is the billing customer (or booking customer if none)
        const effectiveBillingId = billingCustomerId ? parseInt(billingCustomerId) : parseInt(customerId);

        // Normalise staff arrays — fall back to legacy single fields
        const resolvedTailorIds = Array.isArray(tailorIds) && tailorIds.length > 0
            ? tailorIds.map(Number).filter(Boolean)
            : tailorId ? [parseInt(tailorId)] : [];
        const resolvedCutterIds = Array.isArray(cutterIds) && cutterIds.length > 0
            ? cutterIds.map(Number).filter(Boolean)
            : cutterId ? [parseInt(cutterId)] : [];

        if (!customerId || !bookingType || !totalAmount || !items || items.length === 0) {
            return NextResponse.json(
                { error: "Customer, booking type, total amount, and at least one item are required" },
                { status: 400 }
            );
        }

        const productIds = items.map(item => parseInt(item.productId)).filter(Boolean);
        const products = productIds.length > 0 ? await prisma.product.findMany({
            where: { id: { in: productIds } },
            select: { id: true, unitPrice: true, costPrice: true, materialCost: true, cuttingCost: true, stitchingCost: true }
        }) : [];

        const productsMap = new Map();
        products.forEach(p => productsMap.set(p.id, p));

        for (const item of items) {
            if (!item.productId) continue;

            const product = productsMap.get(Number(item.productId));

            if (!product || product.unitPrice == null ||
                item.unitPrice == null ||
                !Number.isFinite(Number(item.unitPrice)) ||
                Number(item.unitPrice) !== Number(product.unitPrice)) {
                return NextResponse.json(
                    { error: "Product price mismatch. Refresh the product list and use the discount field for price reductions." },
                    { status: 400 }
                );
            }
        }


        // Use transaction to ensure data integrity
        const result = await prisma.$transaction(async (tx) => {
            const latestBookingMeasurement = await tx.measurement.findFirst({
                where: { customerId: parseInt(customerId) },
                orderBy: [
                    { takenAt: "desc" },
                    { id: "desc" }
                ]
            });

            // Fetch branch to get branch short code
            const targetBranch = resolvedBranchId 
                ? await tx.branch.findUnique({ where: { id: resolvedBranchId }, select: { id: true, code: true, name: true } })
                : null;
            const branchCode = (targetBranch?.code || "GR").trim().toUpperCase();

            // Generate monthly-reset booking number with branch short code: [CODE]-YYYYMM-NNNN
            const now = new Date();
            const year = now.getFullYear();
            const month = now.getMonth(); // 0-indexed
            const mm = String(month + 1).padStart(2, "0");
            const prefix = `${branchCode}-${year}${mm}-`;

            // Find the last booking number for this branch and this month
            const lastBooking = await tx.booking.findFirst({
                where: {
                    OR: [
                        { bookingNumber: { startsWith: prefix } },
                        ...(branchCode === "GR" ? [{ bookingNumber: { startsWith: `${year}${mm}-` } }] : [])
                    ]
                },
                orderBy: { bookingNumber: "desc" },
                select: { bookingNumber: true }
            });

            let nextSeq = 1;
            if (lastBooking && lastBooking.bookingNumber) {
                const parts = lastBooking.bookingNumber.split("-");
                const lastNum = parseInt(parts[parts.length - 1], 10);
                if (!isNaN(lastNum)) {
                    nextSeq = lastNum + 1;
                }
            }
            // Never reuse a denied booking number
            const deniedBookings = await tx.bookingdenial.findMany({
                where: {
                    bookingNumber: { startsWith: prefix }
                },
                select: { bookingNumber: true }
            });

            for (const denied of deniedBookings) {
                const deniedSeq = Number(
                    denied.bookingNumber.split("-").pop()
                );

                if (Number.isInteger(deniedSeq)) {
                    nextSeq = Math.max(nextSeq, deniedSeq + 1);
                }
            }

            const seq = String(nextSeq).padStart(4, "0");
            const bookingNumber = `${prefix}${seq}`;

            validateBookingItemTotals(items, totalAmount);
            await validateBookingStock(tx, items, resolvedBranchId);

            const parsedTotal = parseFloat(totalAmount || 0);
            const parsedAdvance = parseFloat(advanceAmount || 0);
            const calcRemaining = Math.round(
                Math.max(0, parsedTotal - parsedAdvance) * 100
            ) / 100;

            const canConfirmDirectly = userRole === "ADMIN" || userRole === "CASHIER" || Boolean(session?.user?.isAdmin);
            if (!Number.isFinite(parsedTotal) ||
                !Number.isFinite(parsedAdvance) ||
                parsedTotal < 0 ||
                parsedAdvance < 0 ||
                parsedAdvance > parsedTotal) {
                throw new Error("Invalid booking total or advance amount.");
            }

            // Bookings without advance do not require cashier verification.
            const shouldConfirmNow = parsedAdvance === 0 ||
                (Boolean(confirmNow) && canConfirmDirectly);
            const isConfirmed = shouldConfirmNow;
            const confirmedAt = shouldConfirmNow ? new Date() : null;
            const confirmedById = shouldConfirmNow && session?.user?.id ? parseInt(session.user.id) : null;
            const initialBillStatus = !shouldConfirmNow
                ? "Awaiting Confirmation"
                : (calcRemaining <= 0 ? "Clear" : (parsedAdvance <= 0 ? "Pending" : "Partially Pending"));

            // 1. Create the booking
            const booking = await tx.booking.create({
                data: {
                    bookingNumber,
                    customerId: parseInt(customerId),
                    billingCustomerId: billingCustomerId ? parseInt(billingCustomerId) : null,
                    bookingType,
                    bookingDate: bookingDate ? new Date(bookingDate) : new Date(),
                    returnDate: returnDate ? new Date(returnDate) : null,
                    deliveryDate: deliveryDate ? new Date(deliveryDate) : null,
                    trialDate: trialDate ? new Date(trialDate) : null,
                    tailorId: resolvedTailorIds[0] || null,
                    cutterId: resolvedCutterIds[0] || null,
                    totalAmount: parsedTotal,
                    advanceAmount: parsedAdvance,
                    remainingAmount: calcRemaining,
                    billStatus: initialBillStatus,
                    notes,
                    status: "PENDING",
                    branchId: resolvedBranchId || null,
                    isConfirmed: isConfirmed,
                    stockApplied: shouldConfirmNow,
                    createdById: session?.user?.id
                        ? Number(session.user.id) : null,
                    confirmedAt: confirmedAt,
                    confirmedById: confirmedById,
                    staff: {
                        create: [
                            ...resolvedTailorIds.map(id => ({ customerId: id, role: "TAILOR" })),
                            ...resolvedCutterIds.map(id => ({ customerId: id, role: "CUTTER" })),
                        ]
                    },
                    items: {
                        create: items.map(item => {
                            const pid = item.productId ? parseInt(item.productId) : null;
                            const product = pid ? productsMap.get(pid) : null;
                            return {
                                ...(pid ? { product: { connect: { id: pid } } } : {}),
                                quantity: parseFloat(item.quantity) || 1,
                                unitPrice: parseFloat(item.unitPrice || item.totalPrice || 0),
                                totalPrice: parseFloat(item.totalPrice || 0),
                                discount: parseFloat(item.discount || 0),
                                costPrice: product?.costPrice ? parseFloat(product.costPrice) : null,
                                materialCost: product?.materialCost ? parseFloat(product.materialCost) : null,
                                cuttingCost: product?.cuttingCost ? parseFloat(product.cuttingCost) : null,
                                stitchingCost: product?.stitchingCost ? parseFloat(product.stitchingCost) : null,
                                // Stitching Details
                                stitchingType: item.stitchingType || "SUIT",
                                cuffType: item.cuffType,
                                pohnchaType: item.pohnchaType,
                                gheraType: item.gheraType,
                                galaType: item.galaType,
                                galaSize: item.galaSize,
                                pocketType: item.pocketType,
                                shalwarType: item.shalwarType,
                                hasShalwarPocket: item.hasShalwarPocket || false,
                                hasFrontPockets: item.hasFrontPockets || false,
                                itemStatus: item.itemStatus || "PENDING",
                                itemNote: item.itemNote || null,
                                // Per-item measurements
                                qameez_lambai: pid ? null : (latestBookingMeasurement?.qameez_lambai ?? null),
                                bazoo: pid ? null : (latestBookingMeasurement?.bazoo ?? null),
                                teera: pid ? null : (latestBookingMeasurement?.teera ?? null),
                                galaa: pid ? null : (latestBookingMeasurement?.galaa ?? null),
                                chaati: pid ? null : (latestBookingMeasurement?.chaati ?? null),
                                gheera: pid ? null : (latestBookingMeasurement?.gheera ?? null),
                                kaf: pid ? null : (latestBookingMeasurement?.kaf ?? null),
                                gehra_gird: pid ? null : (latestBookingMeasurement?.gehra_gird ?? null),
                                shalwar_lambai: pid ? null : (latestBookingMeasurement?.shalwar_lambai ?? null),
                                puhncha: pid ? null : (latestBookingMeasurement?.puhncha ?? null),
                                shalwar_gheera: pid ? null : (latestBookingMeasurement?.shalwar_gheera ?? null),
                                chaati_around: pid ? null : (latestBookingMeasurement?.chaati_around ?? null),
                                kamar_around: pid ? null : (latestBookingMeasurement?.kamar_around ?? null),
                                hip_around: pid ? null : (latestBookingMeasurement?.hip_around ?? null),
                                kandha: pid ? null : (latestBookingMeasurement?.kandha ?? null),
                                wskot_lambai: pid ? null : (latestBookingMeasurement?.wskot_lambai ?? null),
                                wskot_teera: pid ? null : (latestBookingMeasurement?.wskot_teera ?? null),
                                wskot_gala: pid ? null : (latestBookingMeasurement?.wskot_gala ?? null),
                                wskot_chaati: pid ? null : (latestBookingMeasurement?.wskot_chaati ?? null),
                                wskot_kamar: pid ? null : (latestBookingMeasurement?.wskot_kamar ?? null),
                                wskot_hip: pid ? null : (latestBookingMeasurement?.wskot_hip ?? null),
                                front_pocket: pid ? null : (latestBookingMeasurement?.front_pocket ?? null),
                                side_pocket: pid ? null : (latestBookingMeasurement?.side_pocket ?? null),
                                shalwar_pocket: pid ? null : (latestBookingMeasurement?.shalwar_pocket ?? null),
                            };
                        })
                    }
                },
                include: {
                    customer: CUSTOMER_SELECT,
                    billingCustomer: BILLING_SELECT,
                    tailor: TAILOR_CUTTER_SELECT,
                    cutter: TAILOR_CUTTER_SELECT,
                    branch: true,
                    ...STAFF_INCLUDE,
                    items: {
                        include: {
                            product: { select: { id: true, name: true, sku: true } },
                            selectedOptions: { include: { stitchingOption: true } }
                        }
                    }
                }
            });

            // Save selected stitching options per item
            for (let i = 0; i < items.length; i++) {
                const item = items[i];
                const bookingItem = booking.items[i];
                const selectedOptionIds = Array.isArray(item.selectedOptionIds) ? item.selectedOptionIds : [];
                if (selectedOptionIds.length > 0 && bookingItem) {
                    // Fetch option prices
                    const opts = await tx.stitching_option.findMany({
                        where: { id: { in: selectedOptionIds.map(Number) } }
                    });
                    await tx.booking_item_stitching_option.createMany({
                        data: opts.map(opt => ({
                            bookingItemId: bookingItem.id,
                            stitchingOptionId: opt.id,
                            price: parseFloat(opt.price)
                        }))
                    });
                }
            }

            // Deduct stock only for confirmed bookings
            for (const item of (shouldConfirmNow ? items : [])) {
                if (!item.productId) continue;
                const productId = parseInt(item.productId);
                const quantity = parseFloat(item.quantity);

                // Update total product stock
                const stockAfter = await deductBookingStock(
                    tx, productId, resolvedBranchId, quantity
                );

                // Create stock movement record with branchId
                await tx.stockmovement.create({
                    data: {
                        productId,
                        branchId: resolvedBranchId || null,
                        type: 'OUT',
                        quantity: quantity,
                        unitCost: null,
                        bookingId: booking.id,
                        customerId: booking.customerId,
                        movementReason: "BOOKING_SALE",
                        previousQuantity: stockAfter.plus(quantity),
                        remainingQuantity: stockAfter,
                        notes: `Booking Order: ${bookingNumber}`,
                        userId: session?.user?.id ? parseInt(session.user.id) : null
                    }
                });
            }

            if (Number(advanceAmount || 0) > 0) {
                await enforceDrWarning(tx, body, {
                    customerId: effectiveBillingId,
                    newDebt: Number(totalAmount),
                    payment: Number(advanceAmount)
                });
            }

            // 3. Create ledger entries for this booking (only when confirmed immediately)
            if (shouldConfirmNow && parseFloat(totalAmount) > 0) {
                const billingName = effectiveBillingId !== parseInt(customerId)
                    ? (await tx.customer.findUnique({ where: { id: effectiveBillingId }, select: { name: true } }))?.name
                    : booking.customer.name;

                const bookingEntryDate = booking.bookingDate ? new Date(booking.bookingDate) : new Date();

                // A. Debit for full booking amount
                await tx.ledgerentry.create({
                    data: {
                        customerId: effectiveBillingId,
                        type: 'DEBIT',
                        amount: parseFloat(totalAmount),
                        description: `Booking Order: ${bookingNumber} - ${bookingType}`,
                        bookingId: booking.id,
                        branchId: resolvedBranchId || null,
                        entryDate: bookingEntryDate
                    }
                });

                // B. Credit for advance payment if any (Receiving Transaction)
                const advAmt = parseFloat(advanceAmount || 0);
                if (advAmt > 0) {
                    // Record in dedicated receiving model
                    const receiving = await tx.receiving.create({
                        data: {
                            receiptNo: `REC-${bookingNumber}-ADV`,
                            customerId: effectiveBillingId,
                            bookingId: booking.id,
                            amount: advAmt,
                            paymentMode: resolvedPaymentMethod,
                            bankId: resolvedBankId,
                            source: 'Advance',
                            branchId: resolvedBranchId || null,
                            receivingDate: bookingEntryDate,
                            description: `Advance Payment for Booking: ${bookingNumber}`
                        }
                    });

                    await saveDirectReceivingClassification(
                        tx,
                        {
                            ...booking,
                            advanceAmount: 0,
                            remainingAmount: booking.totalAmount
                        },
                        receiving
                    );

                    await tx.ledgerentry.create({
                        data: {
                            customerId: effectiveBillingId,
                            type: 'CREDIT',
                            amount: advAmt,
                            description: `Advance Payment for Booking: ${bookingNumber}`,
                            bookingId: booking.id,
                            receivingId: receiving.id,
                            branchId: resolvedBranchId || null,
                            entryDate: bookingEntryDate
                        }
                    });

                    await recordBranchPaymentAllocation(tx, {
                        receivingId: receiving.id,
                        customerId: effectiveBillingId,
                        receivingBranchId: Number(resolvedBranchId),
                        allocations: [{
                            owningBranchId: Number(resolvedBranchId),
                            amount: advAmt.toFixed(2)
                        }],
                        actorId: Number(session.user.id)
                    });

                    // SYNC TO CASH / BANK ACCOUNT(S)
                    await syncPaymentToAccounts(tx, {
                        paymentMethod: resolvedPaymentMethod,
                        bankId: resolvedBankId,
                        advAmt,
                        cashAmt: resolvedCashAmt,
                        bankAmt: resolvedBankAmt,
                        description: `Advance from ${billingName} (Booking #${bookingNumber})`,
                        bookingId: booking.id,
                        receivingId: receiving.id,
                        branchId: resolvedBranchId || null,
                        entryDate: bookingEntryDate
                    });
                }

                // 4. Update Billing Customer Balance
                const balanceAdjustment = parseFloat(totalAmount) - advAmt;
                await tx.customer.update({
                    where: { id: effectiveBillingId },
                    data: {
                        balance: { increment: balanceAdjustment }
                    }
                });

                await adjustCustomerBranchBalance(tx, {
                    customerId: effectiveBillingId,
                    branchId: resolvedBranchId,
                    adjustment: parsedTotal.toFixed(2)
                });
            }

            return booking;
        }, {
            maxWait: 5000,
            timeout: 20000, isolationLevel: "Serializable"
        });

        return NextResponse.json(result, { status: 201 });
    } catch (error) {
        const warningResponse = drWarningResponse(error);
        if (warningResponse) return warningResponse;

        console.error("Failed to create booking:", error);
        return NextResponse.json(
            { error: "Failed to create booking: " + error.message, details: error.stack },
            { status: 500 }
        );
    }
}

// PUT - Update a booking
export async function PUT(req) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        const isAdmin = session.user.role === "ADMIN";
        if (!isAdmin && !checkPermission(session, "bookings", "edit")) {
            return NextResponse.json({
                error: "You do not have permission to edit bookings."
            }, { status: 403 });
        }
        const body = await req.json();
        const {
            id,
            status,
            customerId,
            bookingType,
            bookingDate,
            deliveryDate,
            trialDate,
            returnDate,
            totalAmount,
            advanceAmount,
            billingCustomerId,
            tailorId,
            cutterId,
            tailorIds,
            cutterIds,
            notes,
            items  // full items array for edit mode
        } = body;

        if (!id) {
            return NextResponse.json(
                { error: "Booking ID is required" },
                { status: 400 }
            );
        }

        // Resolve staff arrays — prefer arrays, fall back to legacy single fields
        const hasStaffUpdate = tailorIds !== undefined || cutterIds !== undefined || tailorId !== undefined || cutterId !== undefined;
        const resolvedTailorIds = Array.isArray(tailorIds)
            ? tailorIds.map(Number).filter(Boolean)
            : tailorId !== undefined ? (tailorId ? [parseInt(tailorId)] : []) : undefined;
        const resolvedCutterIds = Array.isArray(cutterIds)
            ? cutterIds.map(Number).filter(Boolean)
            : cutterId !== undefined ? (cutterId ? [parseInt(cutterId)] : []) : undefined;

        const updateData = {};
        if (status) updateData.status = status;
        if (customerId) updateData.customerId = parseInt(customerId);
        if (bookingType) updateData.bookingType = bookingType;
        if (bookingDate) updateData.bookingDate = new Date(bookingDate);
        if (deliveryDate !== undefined) updateData.deliveryDate = deliveryDate ? new Date(deliveryDate) : null;
        if (trialDate !== undefined) updateData.trialDate = trialDate ? new Date(trialDate) : null;
        if (returnDate !== undefined) updateData.returnDate = returnDate ? new Date(returnDate) : null;
        if (notes !== undefined) updateData.notes = notes;
        if (billingCustomerId !== undefined) updateData.billingCustomerId = billingCustomerId ? parseInt(billingCustomerId) : null;
        if (body.branchId !== undefined && body.branchId !== null && body.branchId !== "") {
            updateData.branchId = parseInt(body.branchId) || 1;
        }

        const booking = await prisma.$transaction(async (tx) => {
            await protectReturnedBooking(tx, [Number(id)]);

            const currentBooking = await tx.booking.findUnique({
                where: { id: parseInt(id) },
                include: { customer: true, billingCustomer: true, items: true }
            });

            if (!currentBooking) {
                throw new Error("Booking not found");
            }

            if (["CANCELLED", "RETURNED"].includes(currentBooking.status)) {
                throw new Error(
                    "Cancelled or returned bookings cannot be modified."
                );
            }

            if (["CANCELLED", "RETURNED"].includes(status)) {
                throw new Error(
                    "Use the Sale Returns workflow to cancel or return bookings."
                );
            }

            const currentStitchItems = (currentBooking.items || []).filter(i => !i.productId);
            const totalSuitQty = currentStitchItems.reduce((s, i) => s + (parseFloat(i.quantity) || 1), 0);
            const deliveredQty = currentStitchItems.filter(i => i.itemStatus === "DELIVERED").reduce((s, i) => s + (parseFloat(i.quantity) || 1), 0);
            const remainingSuitQty = Math.max(0, totalSuitQty - deliveredQty);

            const areAllItemsDelivered = currentStitchItems.length === 0 || remainingSuitQty === 0;
            const isPaymentCleared = parseFloat(currentBooking.remainingAmount || 0) <= 0;

            if (!isAdmin && (
                !Number(session.user.branchId) ||
                Number(currentBooking.branchId) !== Number(session.user.branchId) ||
                (updateData.branchId !== undefined &&
                 Number(updateData.branchId) !== Number(session.user.branchId))
            )) {
                throw new Error("You cannot edit bookings outside your branch.");
            }

            if (Array.isArray(items)) {
                const expectedVersion = new Date(body.expectedUpdatedAt || 0).getTime();
                const currentVersion = new Date(currentBooking.updatedAt).getTime();

                if (!body.expectedUpdatedAt ||
                    !Number.isFinite(expectedVersion) ||
                    expectedVersion !== currentVersion) {
                    throw new Error(
                        "Booking has changed. Refresh and reopen it before editing."
                    );
                }
            }

            const isClosedBooking =
                ["PAID", "TRANSFERRED_TO_LEDGER"].includes(currentBooking.status) ||
                (areAllItemsDelivered && isPaymentCleared);

            const isStaffAssignmentOnly = hasStaffUpdate &&
                Object.keys(body).every(key =>
                    ["id", "tailorId", "cutterId", "tailorIds", "cutterIds"].includes(key)
                );

            if (isClosedBooking && isStaffAssignmentOnly) {
                const existingStaff = await tx.booking_staff.findMany({
                    where: { bookingId: currentBooking.id }
                });

                const nextTailors = resolvedTailorIds ??
                    existingStaff.filter(s => s.role === "TAILOR").map(s => s.customerId);

                const nextCutters = resolvedCutterIds ??
                    existingStaff.filter(s => s.role === "CUTTER").map(s => s.customerId);

                await tx.booking_staff.deleteMany({
                    where: { bookingId: currentBooking.id }
                });

                const assignments = [
                    ...[...new Set(nextTailors)].map(customerId => ({
                        bookingId: currentBooking.id,
                        customerId,
                        role: "TAILOR"
                    })),
                    ...[...new Set(nextCutters)].map(customerId => ({
                        bookingId: currentBooking.id,
                        customerId,
                        role: "CUTTER"
                    }))
                ];

                if (assignments.length > 0) {
                    await tx.booking_staff.createMany({
                        data: assignments
                    });
                }

                return await tx.booking.update({
                    where: { id: currentBooking.id },
                    data: {
                        tailorId: nextTailors[0] ?? null,
                        cutterId: nextCutters[0] ?? null
                    }
                });
            }

            if (!isAdmin && isClosedBooking) {
                throw new Error("Only an Admin can edit a closed booking.");
            }

            const isClosingStatus = status === "COMPLETED" || status === "PAID" || status === "TRANSFERRED_TO_LEDGER";
            if (isClosingStatus && !areAllItemsDelivered) {
                throw new Error("Booking cannot be closed or completed while suits/items are still pending delivery.");
            }

            if ((currentBooking.status === "COMPLETED" || currentBooking.status === "RETURNED") && status && status !== currentBooking.status) {
                if (!isAdmin) {
                    throw new Error("Only an admin can change the status of a completed or returned booking.");
                }
            }

            const wholeMode = wholeBooking(currentBooking.id);
            if (wholeMode && (!wholeInput(totalAmount) || !wholeInput(advanceAmount))) {
                throw new Error("Enter whole rupees only.");
            }
            if (advanceAmount !== undefined) {
                const parsedAdvance = parseFloat(advanceAmount);
                const currentAdvance = parseFloat(currentBooking.advanceAmount);
                if (currentBooking.isConfirmed && parsedAdvance !== currentAdvance) {
                    throw new Error("Confirmed payments cannot be changed through booking editing. Use the payment or authorized correction process.");
                }
            }

            const newTotal = totalAmount !== undefined ? parseFloat(totalAmount) : parseFloat(currentBooking.totalAmount);
            const newAdvance = advanceAmount !== undefined ? parseFloat(advanceAmount) : parseFloat(currentBooking.advanceAmount);

            // Determine previous billing customer and new billing customer
            const prevBillingCustomerId = currentBooking.billingCustomerId || currentBooking.customerId;
            const resolvedCustomerId = customerId !== undefined && customerId !== null ? parseInt(customerId) : currentBooking.customerId;
            const resolvedBillingCustomerId = billingCustomerId !== undefined
                ? (billingCustomerId ? parseInt(billingCustomerId) : resolvedCustomerId)
                : (currentBooking.billingCustomerId || resolvedCustomerId);

            if (currentBooking.isConfirmed &&
                resolvedCustomerId !== currentBooking.customerId) {
                throw new Error(
                    "The original customer of a confirmed booking cannot be changed through booking editing."
                );
            }

            const isBillingCustomerChanged = prevBillingCustomerId !== resolvedBillingCustomerId;

            const existingTransferred = Number(currentBooking.transferredAmount || 0);

            let editHistoryBefore = null;
            let editLedgerEntryId = null;

            if (currentBooking.isConfirmed && Array.isArray(items)) {
                const account = await tx.customer.findUniqueOrThrow({
                    where: { id: prevBillingCustomerId },
                    select: { balance: true }
                });

                const originalItems = await tx.booking_item.findMany({
                    where: { bookingId: currentBooking.id },
                    include: {
                        product: {
                            select: { id: true, name: true, sku: true }
                        },
                        selectedOptions: {
                            include: { stitchingOption: true }
                        }
                    },
                    orderBy: { id: "asc" }
                });

                editHistoryBefore = {
                    balance: account.balance,
                    items: originalItems
                };
            }


            if (currentBooking.isConfirmed && Array.isArray(items)) {
                const pendingPayments = await tx.pendingpayment.findMany({
                    where: { status: "PENDING" },
                    select: {
                        id: true,
                        bookingId: true,
                        customerId: true,
                        source: true,
                        payload: true
                    }
                });

                for (const payment of pendingPayments) {
                    const payload = payment.payload || {};

                    const affectedIds = [
                        payment.bookingId,
                        payload.bookingId,
                        ...(Array.isArray(payload.bookingIds)
                            ? payload.bookingIds : []),
                        ...(Array.isArray(payload.allocations)
                            ? payload.allocations.map(a => a.bookingId) : []),
                        ...(Array.isArray(payload.deliveries)
                            ? payload.deliveries.map(d => d.bookingId) : [])
                    ];

                    const relatedAccount =
                        ["LEDGER", "TRANSFER"].includes(payment.source) &&
                        [prevBillingCustomerId, currentBooking.customerId]
                            .includes(payment.customerId);

                    if (affectedIds.some(
                        bid => Number(bid) === currentBooking.id
                    ) || relatedAccount) {
                        throw new Error(
                            `Verification #${payment.id} is pending. Resolve it before editing this booking.`
                        );
                    }
                }
            }

            if (currentBooking.isConfirmed &&
                Math.round(newTotal * 100) !==
                Math.round(Number(currentBooking.totalAmount) * 100) &&
                (!Array.isArray(items) || items.length === 0)) {
                throw new Error(
                    "Financial booking adjustments require complete booking item details."
                );
            }

            if (currentBooking.isConfirmed &&
                Math.round(newTotal * 100) !==
                Math.round(Number(currentBooking.totalAmount) * 100)) {

                const legacyTransfer = await tx.ledgerentry.findFirst({
                    where: {
                        bookingId: currentBooking.id,
                        type: "CREDIT",
                        description: {
                            contains: "remaining balance transferred to"
                        }
                    },
                    select: { id: true }
                });

                if (legacyTransfer) {
                    throw new Error(
                        "Historical balance transfer detected. Verify the original accounting before changing this booking total."
                    );
                }
            }

            if (currentBooking.isConfirmed &&
                existingTransferred > 0 &&
                Math.round(newTotal * 100) !==
                Math.round(Number(currentBooking.totalAmount) * 100)) {
                throw new Error(
                    "This booking has a partially transferred balance. Financial editing requires verified debt allocation."
                );
            }

            if (!Number.isFinite(newTotal) ||
                !Number.isFinite(newAdvance) ||
                !Number.isFinite(existingTransferred) ||
                newTotal < 0 ||
                newAdvance < 0 ||
                existingTransferred < 0 ||
                ((!currentBooking.isConfirmed || existingTransferred > 0) &&
                    Math.round(newAdvance * 100) +
                    Math.round(existingTransferred * 100) >
                    Math.round(newTotal * 100))) {
                throw new Error("Invalid booking total or advance. Existing payments must be preserved.");
            }

            if (currentBooking.isConfirmed && isBillingCustomerChanged) {
                throw new Error("Use the authorized billing account transfer process.");
            }

            if (currentBooking.isConfirmed && updateData.branchId !== undefined &&
                Number(updateData.branchId) !== Number(currentBooking.branchId)) {
                throw new Error("The branch of a confirmed booking cannot be changed through ordinary editing.");
            }

            if (currentBooking.isConfirmed) {
                if (isBillingCustomerChanged) {
                // Fetch customer names for descriptions
                const [bookingCust, prevBillingCust, newBillingCust] = await Promise.all([
                    tx.customer.findUnique({ where: { id: resolvedCustomerId }, select: { id: true, name: true } }),
                    tx.customer.findUnique({ where: { id: prevBillingCustomerId }, select: { id: true, name: true } }),
                    tx.customer.findUnique({ where: { id: resolvedBillingCustomerId }, select: { id: true, name: true } })
                ]);

                const bookingCustName = bookingCust?.name || currentBooking.customer?.name || "Booking Account";
                const prevBillingCustName = prevBillingCust?.name || currentBooking.billingCustomer?.name || currentBooking.customer?.name || "Account A";
                const newBillingCustName = newBillingCust?.name || "Account B";

                const now = new Date();
                const branchId = currentBooking.branchId || null;

                // 1. Reverse Account A (Previous Billing Account)
                const prevTotal = parseFloat(currentBooking.totalAmount || 0);
                const prevAdvance = parseFloat(currentBooking.advanceAmount || 0);
                const prevNet = prevTotal - prevAdvance;

                // A. Reverse Booking Order Total on Account A (Credit)
                if (prevTotal > 0) {
                    await tx.ledgerentry.create({
                        data: {
                            customerId: prevBillingCustomerId,
                            type: "CREDIT",
                            amount: prevTotal,
                            description: `Booking Order Reversal: #${currentBooking.bookingNumber} (Booking Account: ${bookingCustName}, Billing Account: ${newBillingCustName})`,
                            bookingId: currentBooking.id,
                            branchId,
                            entryDate: now
                        }
                    });
                }

                // B. Reverse Advance Payment on Account A (Debit) & Create Roster Reversal Entry
                if (prevAdvance > 0) {
                    const revReceiptNo = `REC-${currentBooking.bookingNumber}-REV-${Date.now().toString().slice(-4)}-${Math.floor(Math.random() * 1000)}`;
                    const revReceiving = await tx.receiving.create({
                        data: {
                            receiptNo: revReceiptNo,
                            customerId: prevBillingCustomerId,
                            bookingId: currentBooking.id,
                            amount: prevAdvance,
                            paymentMode: "CASH",
                            source: "TRANSFER",
                            branchId,
                            receivingDate: now,
                            description: `Advance Payment Reversal for Booking #${currentBooking.bookingNumber} (Booking Account: ${bookingCustName}, Billing Account: ${newBillingCustName})`
                        }
                    });

                    await tx.ledgerentry.create({
                        data: {
                            customerId: prevBillingCustomerId,
                            type: "DEBIT",
                            amount: prevAdvance,
                            description: `Advance Payment Reversal: #${currentBooking.bookingNumber} (Booking Account: ${bookingCustName}, Billing Account: ${newBillingCustName})`,
                            bookingId: currentBooking.id,
                            receivingId: revReceiving.id,
                            branchId,
                            entryDate: now
                        }
                    });
                } else {
                    // Create zero-amount roster audit entry for transfer reversal
                    const revReceiptNo = `REC-${currentBooking.bookingNumber}-REV-${Date.now().toString().slice(-4)}-${Math.floor(Math.random() * 1000)}`;
                    await tx.receiving.create({
                        data: {
                            receiptNo: revReceiptNo,
                            customerId: prevBillingCustomerId,
                            bookingId: currentBooking.id,
                            amount: 0,
                            paymentMode: "CASH",
                            source: "TRANSFER",
                            branchId,
                            receivingDate: now,
                            description: `Billing Account Transfer (Reversal) for Booking #${currentBooking.bookingNumber} (Booking Account: ${bookingCustName}, Billing Account: ${newBillingCustName})`
                        }
                    });
                }

                // C. Update Balance of Account A
                if (prevNet !== 0) {
                    await tx.customer.update({
                        where: { id: prevBillingCustomerId },
                        data: {
                            balance: { decrement: prevNet }
                        }
                    });

                    await adjustCustomerBranchBalance(tx, {
                        customerId: prevBillingCustomerId,
                        branchId: branchId,
                        adjustment: (-prevNet).toFixed(2)
                    });
                }

                // 2. Post to Account B (New Billing Account)
                const newNet = newTotal - newAdvance;

                // A. Post Booking Order Total to Account B (Debit)
                if (newTotal > 0) {
                    await tx.ledgerentry.create({
                        data: {
                            customerId: resolvedBillingCustomerId,
                            type: "DEBIT",
                            amount: newTotal,
                            description: `Booking Order: #${currentBooking.bookingNumber} (Booking Account: ${bookingCustName}, Billing Account: ${newBillingCustName})`,
                            bookingId: currentBooking.id,
                            branchId,
                            entryDate: now
                        }
                    });
                }

                // B. Post Advance Payment to Account B (Credit) & Create Roster Transfer Entry
                if (newAdvance > 0) {
                    const trfReceiptNo = `REC-${currentBooking.bookingNumber}-TRF-${Date.now().toString().slice(-4)}-${Math.floor(Math.random() * 1000)}`;
                    const trfReceiving = await tx.receiving.create({
                        data: {
                            receiptNo: trfReceiptNo,
                            customerId: resolvedBillingCustomerId,
                            bookingId: currentBooking.id,
                            amount: newAdvance,
                            paymentMode: "CASH",
                            source: "TRANSFER",
                            branchId,
                            receivingDate: now,
                            description: `Advance Payment for Booking #${currentBooking.bookingNumber} (Booking Account: ${bookingCustName}, Billing Account: ${newBillingCustName})`
                        }
                    });

                    await tx.ledgerentry.create({
                        data: {
                            customerId: resolvedBillingCustomerId,
                            type: "CREDIT",
                            amount: newAdvance,
                            description: `Advance Payment: #${currentBooking.bookingNumber} (Booking Account: ${bookingCustName}, Billing Account: ${newBillingCustName})`,
                            bookingId: currentBooking.id,
                            receivingId: trfReceiving.id,
                            branchId,
                            entryDate: now
                        }
                    });
                } else {
                    // Create zero-amount roster audit entry for transfer
                    const trfReceiptNo = `REC-${currentBooking.bookingNumber}-TRF-${Date.now().toString().slice(-4)}-${Math.floor(Math.random() * 1000)}`;
                    await tx.receiving.create({
                        data: {
                            receiptNo: trfReceiptNo,
                            customerId: resolvedBillingCustomerId,
                            bookingId: currentBooking.id,
                            amount: 0,
                            paymentMode: "CASH",
                            source: "TRANSFER",
                            branchId,
                            receivingDate: now,
                            description: `Billing Account Transfer for Booking #${currentBooking.bookingNumber} (Booking Account: ${bookingCustName}, Billing Account: ${newBillingCustName})`
                        }
                    });
                }

                // C. Update Balance of Account B
                if (newNet !== 0) {
                    await tx.customer.update({
                        where: { id: resolvedBillingCustomerId },
                        data: {
                            balance: { increment: newNet }
                        }
                    });

                    await adjustCustomerBranchBalance(tx, {
                        customerId: resolvedBillingCustomerId,
                        branchId: branchId,
                        adjustment: newNet.toFixed(2)
                    });
                }

                // 3. Sync Cash difference if advance was modified during edit
                const advanceDiff = newAdvance - prevAdvance;
                if (advanceDiff !== 0) {
                    const cashAccount = await tx.customer.findFirst({ where: { name: 'Cash Account' } });
                    if (cashAccount) {
                        await tx.ledgerentry.create({
                            data: {
                                customerId: cashAccount.id,
                                type: advanceDiff > 0 ? 'DEBIT' : 'CREDIT',
                                amount: Math.abs(advanceDiff),
                                description: `Booking Advance Adjustment - ${newBillingCustName} (Booking #${currentBooking.bookingNumber})`,
                                bookingId: currentBooking.id,
                                entryDate: now
                            }
                        });
                        await tx.customer.update({
                            where: { id: cashAccount.id },
                            data: { balance: { [advanceDiff > 0 ? 'increment' : 'decrement']: Math.abs(advanceDiff) } }
                        });
                    }
                }
            } else {
                // Billing customer did NOT change — run normal diff adjustment on the current billing account
                const effectiveBillingId = prevBillingCustomerId;
                const billingName = currentBooking.billingCustomer?.name || currentBooking.customer.name;

                // 1. Calculate Adjustments
                const totalDiff = (
                    Math.round(newTotal * 100) -
                    Math.round(Number(currentBooking.totalAmount) * 100)
                ) / 100;
                const advanceDiff = (
                    Math.round(newAdvance * 100) -
                    Math.round(Number(currentBooking.advanceAmount) * 100)
                ) / 100;
                const balanceAdjustment = Math.round((totalDiff - advanceDiff) * 100) / 100;

                const previousExcess = Math.max(0,
                    Math.round(Number(currentBooking.advanceAmount) * 100) -
                    Math.round(Number(currentBooking.totalAmount) * 100)
                );

                const revisedExcess = Math.max(0,
                    Math.round(newAdvance * 100) -
                    Math.round(newTotal * 100)
                );

                if (revisedExcess > previousExcess) {
                    const warningKey = [
                        currentBooking.id,
                        currentBooking.updatedAt.toISOString(),
                        effectiveBillingId,
                        Math.round(newTotal * 100),
                        Math.round(newAdvance * 100)
                    ].join(":");

                    if (body.bookingCreditConfirmation !== warningKey) {
                        const error = new Error("Confirm booking overpayment.");
                        error.code = "BOOKING_CREDIT_WARNING";
                        error.warning = {
                            confirmationKey: warningKey,
                            bookingNumber: currentBooking.bookingNumber,
                            customerName: currentBooking.customer.name,
                            billingName,
                            revisedTotal: newTotal,
                            paid: newAdvance,
                            excess: revisedExcess / 100,
                            additionalCredit:
                                (revisedExcess - previousExcess) / 100
                        };
                        throw error;
                    }
                }

                if (totalDiff < 0) {
                    await enforceDrWarning(tx, body, {
                        customerId: effectiveBillingId,
                        newDebt: 0,
                        payment: 0,
                        discount: Math.abs(totalDiff)
                    });
                }

                // 2. Create Ledger Entries for Adjustments
                if (totalDiff !== 0) {
                    const adjustmentEntry = await tx.ledgerentry.create({
                        data: {
                            customerId: effectiveBillingId,
                            type: totalDiff > 0 ? "DEBIT" : "CREDIT",
                            amount: Math.abs(totalDiff),
                            description: `Booking #${currentBooking.bookingNumber} - ${currentBooking.customer.name} - Bill adjustment`.slice(0, 191),
                            branchId: currentBooking.branchId,
                            entryDate: new Date(),
                            bookingId: currentBooking.id
                        }
                    });
                    editLedgerEntryId = adjustmentEntry.id;
                }

                if (advanceDiff !== 0) {
                    await tx.ledgerentry.create({
                        data: {
                            customerId: effectiveBillingId,
                            type: advanceDiff > 0 ? "CREDIT" : "DEBIT",
                            amount: Math.abs(advanceDiff),
                            description: `Booking Adjustment (Advance): ${currentBooking.bookingNumber}`,
                            bookingId: currentBooking.id
                        }
                    });

                    // SYNC TO CASH ACCOUNT
                    const cashAccount = await tx.customer.findFirst({ where: { name: 'Cash Account' } });
                    if (cashAccount) {
                        await tx.ledgerentry.create({
                            data: {
                                customerId: cashAccount.id,
                                type: advanceDiff > 0 ? 'DEBIT' : 'CREDIT',
                                amount: Math.abs(advanceDiff),
                                description: `Booking Advance Adjustment - ${billingName} (Booking #${currentBooking.bookingNumber})`,
                                bookingId: currentBooking.id,
                                entryDate: new Date()
                            }
                        });
                        await tx.customer.update({
                            where: { id: cashAccount.id },
                            data: { balance: { [advanceDiff > 0 ? 'increment' : 'decrement']: Math.abs(advanceDiff) } }
                        });
                    }
                }

                // 3. Update Billing Customer Balance
                if (balanceAdjustment !== 0) {
                    await tx.customer.update({
                        where: { id: effectiveBillingId },
                        data: {
                            balance: { [balanceAdjustment > 0 ? 'increment' : 'decrement']: Math.abs(balanceAdjustment) }
                        }
                    });

                    await adjustCustomerBranchBalance(tx, {
                        customerId: effectiveBillingId,
                        branchId: currentBooking.branchId,
                        adjustment: balanceAdjustment.toFixed(2)
                    });
                }
            }
            } else {
                // Booking is not yet confirmed by cashier — no ledger entries exist, keep status awaiting
                updateData.billStatus = "Awaiting Confirmation";
            }

            // 4. Update staff assignments if provided
            if (resolvedTailorIds !== undefined || resolvedCutterIds !== undefined) {
                await tx.booking_staff.deleteMany({ where: { bookingId: parseInt(id) } });
                const newTailorIds = resolvedTailorIds ?? [];
                const newCutterIds = resolvedCutterIds ?? [];
                if (newTailorIds.length > 0 || newCutterIds.length > 0) {
                    await tx.booking_staff.createMany({
                        data: [
                            ...newTailorIds.map(custId => ({ bookingId: parseInt(id), customerId: custId, role: "TAILOR" })),
                            ...newCutterIds.map(custId => ({ bookingId: parseInt(id), customerId: custId, role: "CUTTER" })),
                        ]
                    });
                }
                updateData.tailorId = newTailorIds[0] ?? null;
                updateData.cutterId = newCutterIds[0] ?? null;
            }

            // 5. Replace booking items if provided
            if (Array.isArray(items) && items.length > 0) {
                // A. Revert stock and log movements for existing items in this booking
                const priorItems = await tx.booking_item.findMany({
                    where: { bookingId: parseInt(id) },
                    include: { selectedOptions: true }
                });

                if (currentBooking.isConfirmed) {
                    const toCents = value => {
                        const n = Number(value);
                        if (!Number.isFinite(n) || n < 0) {
                            throw new Error("Invalid booking financial amount.");
                        }
                        return Math.round(n * 100);
                    };

                    const previousItemTotal = priorItems.reduce(
                        (sum, item) => sum + toCents(item.totalPrice), 0
                    );

                    let revisedItemTotal = 0;

                    for (const item of items) {
                        const quantity = Number(item.quantity);

                        if (!Number.isFinite(quantity) || quantity <= 0) {
                            throw new Error("Invalid item quantity.");
                        }

                        const gross = wholeMode
                            ? lineRupees(item.unitPrice, quantity) * 100
                            : Math.round(toCents(item.unitPrice) * quantity);

                        const discount = toCents(item.discount ?? 0);

                        const originalItem = priorItems.find(
                            i => i.id === Number(item.bookingItemId)
                        );

                        if (!originalItem ||
                            discount !== toCents(originalItem.discount ?? 0)) {
                            throw new Error(
                                "پرانی رعایت تبدیل نہیں کی جا سکتی۔ ایڈمن سے رابطہ کریں۔"
                            );
                        }

                        const net = toCents(item.totalPrice);

                        const sameLine = wholeMode &&
                            Number(originalItem.unitPrice) === Number(item.unitPrice) &&
                            Number(originalItem.quantity) === quantity &&
                            toCents(originalItem.totalPrice) === net;
                        if (!sameLine && (discount > gross || net !== gross - discount)) {
                            throw new Error("Invalid item discount or net total.");
                        }

                        revisedItemTotal += net;
                    }

                    const expectedTotal =
                        toCents(currentBooking.totalAmount) +
                        revisedItemTotal - previousItemTotal;

                    if (expectedTotal < 0 ||
                        toCents(newTotal) !== expectedTotal) {
                        throw new Error(
                            "Revised bill does not match verified item adjustments."
                        );
                    }

                    const oldStitching = priorItems.filter(i => !i.productId);
                    const newStitching = items.filter(i => !Number(i.productId));

                    if (oldStitching.length !== newStitching.length) {
                        throw new Error("Confirmed stitching rows cannot be added or removed. Edit their stitching options instead.");
                    }

                    const seenStitching = new Set();

                    for (const item of newStitching) {
                        const itemId = Number(item.bookingItemId);
                        const original = oldStitching.find(i => i.id === itemId);

                        if (!original || seenStitching.has(itemId)) {
                            throw new Error("Invalid or duplicate stitching item.");
                        }

                        if (Number(original.quantity) !== Number(item.quantity)) {
                            throw new Error("Confirmed stitching quantities cannot be changed.");
                        }

                        if (original.itemStatus !== (item.itemStatus || "PENDING")) {
                            throw new Error("Use the delivery process to change item status.");
                        }

                        const optionIds = (item.selectedOptionIds || []).map(Number);

                        if (optionIds.some(id => !Number.isInteger(id) || id <= 0) ||
                            new Set(optionIds).size !== optionIds.length) {
                            throw new Error("Invalid or duplicate stitching options.");
                        }

                        const savedOptions = new Map(
                            original.selectedOptions.map(o => [
                                o.stitchingOptionId,
                                Math.round(Number(o.price) * 100)
                            ])
                        );

                        const addedIds = optionIds.filter(id => !savedOptions.has(id));

                        const addedOptions = await tx.stitching_option.findMany({
                            where: { id: { in: addedIds }, isActive: true },
                            select: { id: true, price: true }
                        });

                        if (addedOptions.length !== addedIds.length) {
                            throw new Error("Invalid or inactive stitching option.");
                        }

                        let expectedPrice = Math.round(Number(original.unitPrice) * 100);

                        for (const [optionId, price] of savedOptions) {
                            if (!optionIds.includes(optionId)) {
                                expectedPrice -= price;
                            }
                        }

                        for (const option of addedOptions) {
                            expectedPrice += Math.round(Number(option.price) * 100);
                        }

                        if (expectedPrice < 0 ||
                            !Number.isFinite(Number(item.unitPrice)) ||
                            Math.round(Number(item.unitPrice) * 100) !== expectedPrice) {
                            throw new Error("Stitching price mismatch. Refresh the booking before editing.");
                        }

                        seenStitching.add(itemId);
                    }

                    const oldProducts = priorItems.filter(i => i.productId);
                    const newProducts = items.filter(i => Number(i.productId) > 0);

                    if (oldProducts.length !== newProducts.length) {
                        throw new Error("Products cannot be added or removed from confirmed bookings.");
                    }

                    const seen = new Set();

                    for (const item of newProducts) {
                        const itemId = Number(item.bookingItemId);
                        const original = oldProducts.find(i => i.id === itemId);

                        if (!original || seen.has(itemId) ||
                            Number(original.productId) !== Number(item.productId) ||
                            Number(original.quantity) !== Number(item.quantity) ||
                            Number(original.unitPrice) !== Number(item.unitPrice) ||
                            Number(original.discount) !== Number(item.discount || 0) ||
                            Number(original.totalPrice) !== Number(item.totalPrice)) {
                            throw new Error("Confirmed product details are locked.");
                        }

                        seen.add(itemId);
                    }
                }

                if (!currentBooking.isConfirmed) {
                    if (currentBooking.stockApplied) {
                        throw new Error(
                            "Legacy booking has stock already applied. Contact administrator before editing items."
                        );
                    }
                    await validateBookingStock(
                        tx, items, currentBooking.branchId
                    );
                }

                for (const priorItem of (currentBooking.stockApplied && !currentBooking.isConfirmed ? priorItems : [])) {
                    if (!priorItem.productId) continue;
                    
                    const updatedStock = await tx.product.update({
                        where: { id: priorItem.productId },
                        data: {
                            quantity: { increment: priorItem.quantity }
                        }
                    });

                    await tx.stockmovement.create({
                        data: {
                            productId: priorItem.productId,
                            type: 'IN',
                            quantity: priorItem.quantity,
                            bookingId: currentBooking.id,
                            customerId: currentBooking.customerId,
                            movementReason: "BOOKING_EDIT_REVERSAL",
                            previousQuantity: updatedStock.quantity.minus(priorItem.quantity),
                            remainingQuantity: updatedStock.quantity,
                            notes: `Booking Update Reversal: ${currentBooking.bookingNumber}`
                        }
                    });
                }

                // Protect existing physical delivery quantities.
                const deliveredQuantities = rows => {
                    const quantities = new Map();

                    for (const item of rows) {
                        if (item.itemStatus !== "DELIVERED") continue;

                        const key = JSON.stringify([
                            Number(item.productId) || null,
                            item.stitchingType || "SUIT"
                        ]);

                        const quantity = Number(item.quantity);

                        if (!Number.isFinite(quantity) || quantity <= 0) {
                            throw new Error("Invalid delivered item quantity.");
                        }

                        quantities.set(
                            key,
                            (quantities.get(key) || 0) + quantity
                        );
                    }

                    return JSON.stringify(
                        [...quantities.entries()].sort(
                            (a, b) => a[0].localeCompare(b[0])
                        )
                    );
                };

                if (deliveredQuantities(currentBooking.items) !==
                    deliveredQuantities(items)) {
                    throw new Error(
                        "Delivered quantities cannot be changed through booking editing. Use the delivery workflow."
                    );
                }

                // B. Delete existing items
                if (!currentBooking.isConfirmed) {
                    await tx.booking_item.deleteMany({
                        where: { bookingId: parseInt(id) }
                    });
                }

                // C. Recreate new items
                const productIds = items.map(i => parseInt(i.productId)).filter(Boolean);
                const products = productIds.length > 0 ? await tx.product.findMany({
                    where: { id: { in: productIds } },
                    select: { id: true, unitPrice: true, costPrice: true, materialCost: true, cuttingCost: true, stitchingCost: true }
                }) : [];
                const productsMap = new Map(products.map(p => [p.id, p]));

                if (!currentBooking.isConfirmed) {
                    validateBookingItemTotals(items, newTotal, wholeMode);

                    for (const item of items) {
                        if (!item.productId) continue;

                        const pid = Number(item.productId);

                        const original = priorItems.find(
                            row => row.id === Number(item.bookingItemId) &&
                                row.productId === pid
                        );

                        const expectedPrice = original
                            ? original.unitPrice
                            : productsMap.get(pid)?.unitPrice;

                        if (expectedPrice == null ||
                            item.unitPrice == null ||
                            !Number.isFinite(Number(item.unitPrice)) ||
                            Number(item.unitPrice) !== Number(expectedPrice)) {
                            throw new Error(
                                "Product unit price cannot be changed. Use the discount field."
                            );
                        }
                    }
                }


                for (const item of items) {
                    const pid = item.productId ? parseInt(item.productId) : null;
                    const product = pid ? productsMap.get(pid) : null;
                    const selectedOptionIds = (item.selectedOptionIds || []).map(Number).filter(Boolean);

                    if (currentBooking.isConfirmed && pid) continue;

                    if (currentBooking.isConfirmed) {
                        const original = priorItems.find(
                            i => i.id === Number(item.bookingItemId)
                        );

                        if (!original || original.productId) {
                            throw new Error("Invalid stitching item.");
                        }

                        await tx.booking_item.update({
                            where: { id: original.id },
                            data: {
                                unitPrice: Number(item.unitPrice),
                                totalPrice: Number(item.totalPrice),
                                discount: Number(item.discount || 0),
                                ...(typeof item.hasShalwarPocket === "boolean"
                                    ? { hasShalwarPocket: item.hasShalwarPocket }
                                    : {}),
                                ...(typeof item.hasFrontPockets === "boolean"
                                    ? { hasFrontPockets: item.hasFrontPockets }
                                    : {}),

                                ...Object.fromEntries(
                                    [
                                        "cuffType", "pohnchaType",
                                        "gheraType", "galaType",
                                        "galaSize", "pocketType",
                                        "shalwarType", "itemNote"
                                    ]
                                    .filter(key => item[key] !== undefined)
                                    .map(key => [key, item[key] || null])
                                )
                            }
                        });

                        const existingIds = original.selectedOptions.map(
                            opt => opt.stitchingOptionId
                        );

                        const removedIds = existingIds.filter(
                            oid => !selectedOptionIds.includes(oid)
                        );

                        const addedIds = selectedOptionIds.filter(
                            oid => !existingIds.includes(oid)
                        );

                        if (removedIds.length) {
                            await tx.booking_item_stitching_option.deleteMany({
                                where: {
                                    bookingItemId: original.id,
                                    stitchingOptionId: { in: removedIds }
                                }
                            });
                        }

                        if (addedIds.length) {
                            const options = await tx.stitching_option.findMany({
                                where: { id: { in: addedIds }, isActive: true },
                                select: { id: true, price: true }
                            });

                            if (options.length !== addedIds.length) {
                                throw new Error("Invalid stitching options.");
                            }

                            await tx.booking_item_stitching_option.createMany({
                                data: options.map(opt => ({
                                    bookingItemId: original.id,
                                    stitchingOptionId: opt.id,
                                    price: opt.price
                                }))
                            });
                        }

                        continue;
                    }


                    const originalMeasurementItem = priorItems.find(
                        i => i.id === Number(item.bookingItemId) &&
                            i.productId == null
                    );

                    const savedMeasurementSource = pid
                        ? null
                        : originalMeasurementItem || await tx.measurement.findFirst({
                            where: {
                                customerId: currentBooking.customerId
                            },
                            orderBy: [
                                { takenAt: "desc" },
                                { id: "desc" }
                            ]
                        });

                    const createdItem = await tx.booking_item.create({
                        data: {
                            bookingId: parseInt(id),
                            ...(pid ? { productId: pid } : {}),
                            quantity: parseFloat(item.quantity) || 1,
                            unitPrice: parseFloat(item.unitPrice || 0),
                            totalPrice: parseFloat(item.totalPrice || 0),
                            discount: parseFloat(item.discount || 0),
                            costPrice: product?.costPrice ? parseFloat(product.costPrice) : null,
                            materialCost: product?.materialCost ? parseFloat(product.materialCost) : null,
                            cuttingCost: product?.cuttingCost ? parseFloat(product.cuttingCost) : null,
                            stitchingCost: product?.stitchingCost ? parseFloat(product.stitchingCost) : null,
                            cuffType: item.cuffType || null,
                            pohnchaType: item.pohnchaType || null,
                            gheraType: item.gheraType || null,
                            galaType: item.galaType || null,
                            galaSize: item.galaSize || null,
                            pocketType: item.pocketType || null,
                            shalwarType: item.shalwarType || null,
                            hasShalwarPocket: item.hasShalwarPocket || false,
                            hasFrontPockets: item.hasFrontPockets || false,
                            itemStatus: item.itemStatus || "PENDING",
                            itemNote: item.itemNote || null,
                            stitchingType: item.stitchingType || "SUIT",
                            qameez_lambai: savedMeasurementSource?.qameez_lambai ?? null,
                            bazoo: savedMeasurementSource?.bazoo ?? null,
                            teera: savedMeasurementSource?.teera ?? null,
                            galaa: savedMeasurementSource?.galaa ?? null,
                            chaati: savedMeasurementSource?.chaati ?? null,
                            gheera: savedMeasurementSource?.gheera ?? null,
                            kaf: savedMeasurementSource?.kaf ?? null,
                            gehra_gird: savedMeasurementSource?.gehra_gird ?? null,
                            shalwar_lambai: savedMeasurementSource?.shalwar_lambai ?? null,
                            puhncha: savedMeasurementSource?.puhncha ?? null,
                            shalwar_gheera: savedMeasurementSource?.shalwar_gheera ?? null,
                            chaati_around: savedMeasurementSource?.chaati_around ?? null,
                            kamar_around: savedMeasurementSource?.kamar_around ?? null,
                            hip_around: savedMeasurementSource?.hip_around ?? null,
                            kandha: savedMeasurementSource?.kandha ?? null,
                            wskot_lambai: savedMeasurementSource?.wskot_lambai ?? null,
                            wskot_teera: savedMeasurementSource?.wskot_teera ?? null,
                            wskot_gala: savedMeasurementSource?.wskot_gala ?? null,
                            wskot_chaati: savedMeasurementSource?.wskot_chaati ?? null,
                            wskot_kamar: savedMeasurementSource?.wskot_kamar ?? null,
                            wskot_hip: savedMeasurementSource?.wskot_hip ?? null,
                            front_pocket: savedMeasurementSource?.front_pocket ?? null,
                            side_pocket: savedMeasurementSource?.side_pocket ?? null,
                            shalwar_pocket: savedMeasurementSource?.shalwar_pocket ?? null,
                        }
                    });

                    if (selectedOptionIds.length > 0) {
                        const validOptions = await tx.stitching_option.findMany({ where: { id: { in: selectedOptionIds } }, select: { id: true, price: true } });
                        await tx.booking_item_stitching_option.createMany({
                            data: validOptions.map(opt => ({ bookingItemId: createdItem.id, stitchingOptionId: opt.id, price: (
                                currentBooking.isConfirmed
                                    ? priorItems.find(
                                        i => i.id === Number(item.bookingItemId)
                                    )?.selectedOptions.find(
                                        so => so.stitchingOptionId === opt.id
                                    )?.price ?? opt.price
                                    : opt.price
                            ) }))
                        });
                    }

                    // D. Decrement stock and log movements for new items
                    if (pid && currentBooking.stockApplied && !currentBooking.isConfirmed) {
                        const quantity = parseFloat(item.quantity) || 1;
                        const updatedStock = await tx.product.update({
                            where: { id: pid },
                            data: {
                                quantity: { decrement: quantity }
                            }
                        });

                        await tx.stockmovement.create({
                            data: {
                                productId: pid,
                                type: 'OUT',
                                quantity: quantity,
                                bookingId: currentBooking.id,
                                customerId: currentBooking.customerId,
                                movementReason: "BOOKING_EDIT",
                                previousQuantity: updatedStock.quantity.plus(quantity),
                                remainingQuantity: updatedStock.quantity,
                                notes: `Booking Update: ${currentBooking.bookingNumber}`
                            }
                        });
                    }
                }
            }

            if (!currentBooking.isConfirmed &&
                status && status !== currentBooking.status) {
                throw new Error("Confirm booking before changing its status");
            }

            if (status && status !== currentBooking.status) {
                await handleReturnedStatusTransition(tx, currentBooking.id, currentBooking, status);
            }

            // 6. Perform the actual update
            const calcPutRemaining = Math.max(
                0,
                Math.round(newTotal * 100) -
                Math.round(newAdvance * 100) -
                Math.round(existingTransferred * 100)
            ) / 100;

            if (["PAID", "TRANSFERRED_TO_LEDGER"].includes(currentBooking.status) &&
                (!status || ["PAID", "TRANSFERRED_TO_LEDGER"].includes(status))) {
                updateData.status = calcPutRemaining === 0 ? "PAID" : "TRANSFERRED_TO_LEDGER";
            }
            updateData.totalAmount = newTotal;
            updateData.advanceAmount = newAdvance;
            updateData.remainingAmount = calcPutRemaining;
            updateData.billStatus = !currentBooking.isConfirmed
                ? "Awaiting Confirmation"
                : calcPutRemaining <= 0 ? "Clear" : (newAdvance + existingTransferred <= 0 ? "Pending" : "Partially Pending");

            const revisedBooking = await tx.booking.update({
                where: { id: parseInt(id) },
                data: updateData,
                include: {
                    customer: CUSTOMER_SELECT,
                    billingCustomer: BILLING_SELECT,
                    tailor: TAILOR_CUTTER_SELECT,
                    cutter: TAILOR_CUTTER_SELECT,
                    branch: true,
                    ...STAFF_INCLUDE,
                    items: {
                        include: {
                            product: { select: { id: true, name: true, sku: true } },
                            selectedOptions: { include: { stitchingOption: true } }
                        }
                    }
                }
            });
            if (editHistoryBefore) {
                const editorId = Number(session.user.id);

                if (!Number.isInteger(editorId) || editorId <= 0) {
                    throw new Error("Unable to identify booking editor.");
                }

                const accountAfter = await tx.customer.findUniqueOrThrow({
                    where: { id: prevBillingCustomerId },
                    select: { balance: true }
                });

                const toCentsForHistory = row => (Number(row.totalPrice) + Number(row.discount || 0)) * 100;
                const effectiveDiscount = (rows, total) =>
                    (rows.reduce((sum, row) =>
                        sum + (wholeMode ? toCentsForHistory(row) : Math.round(
                            Number(row.unitPrice) *
                            Number(row.quantity) * 100
                        )), 0
                    ) - Math.round(Number(total) * 100)) / 100;

                const snapshot = (b, rows) => JSON.parse(JSON.stringify({
                    bookingId: b.id,
                    bookingNumber: b.bookingNumber,
                    customerId: b.customerId,
                    billingCustomerId: b.billingCustomerId,
                    branchId: b.branchId,
                    totalAmount: b.totalAmount,
                    advanceAmount: b.advanceAmount,
                    remainingAmount: b.remainingAmount,
                    transferredAmount: b.transferredAmount,
                    status: b.status,
                    billStatus: b.billStatus,
                    notes: b.notes,
                    items: rows
                }));

                await tx.bookingedithistory.create({
                    data: {
                        bookingId: currentBooking.id,
                        bookingNumber: currentBooking.bookingNumber,
                        branchId: currentBooking.branchId,
                        customerId: currentBooking.customerId,
                        billingCustomerId: prevBillingCustomerId,
                        editedById: editorId,
                        previousTotal: currentBooking.totalAmount,
                        revisedTotal: revisedBooking.totalAmount,
                        adjustment: (
                            Math.round(Number(revisedBooking.totalAmount) * 100) -
                            Math.round(Number(currentBooking.totalAmount) * 100)
                        ) / 100,
                        previousBalance: editHistoryBefore.balance,
                        revisedBalance: accountAfter.balance,
                        previousDiscount: effectiveDiscount(
                            editHistoryBefore.items,
                            currentBooking.totalAmount
                        ),
                        revisedDiscount: effectiveDiscount(
                            revisedBooking.items,
                            revisedBooking.totalAmount
                        ),
                        advanceAmount: currentBooking.advanceAmount,
                        ledgerEntryId: editLedgerEntryId,
                        beforeData: snapshot(
                            currentBooking,
                            editHistoryBefore.items
                        ),
                        afterData: snapshot(
                            revisedBooking,
                            revisedBooking.items
                        )
                    }
                });
            }

            return revisedBooking;
        }, {
            maxWait: 5000,
            timeout: 20000,
            isolationLevel: "Serializable"
        });

        return NextResponse.json(booking);
    } catch (error) {
        const warningResponse = drWarningResponse(error);
        if (warningResponse) return warningResponse;

        if (error.code === "BOOKING_CREDIT_WARNING") {
            return NextResponse.json({
                code: error.code,
                warning: error.warning
            }, { status: 409 });
        }

        console.error("Failed to update booking:", error);
        return NextResponse.json(
            { error: (() => {
                const translations = {
    "Booking not found": "بکنگ نہیں ملی۔ دوبارہ تلاش کریں۔",
    "You cannot edit bookings outside your branch.": "آپ دوسری برانچ کی بکنگ تبدیل نہیں کر سکتے۔",
    "Booking has changed. Refresh and reopen it before editing.": "بکنگ تبدیل ہو چکی ہے۔ صفحہ ریفریش کر کے دوبارہ کوشش کریں۔",
    "Only an Admin can edit a closed booking.": "بند بکنگ میں تبدیلی کے لیے ایڈمن سے رابطہ کریں۔",
    "Confirmed payments cannot be changed through booking editing. Use the payment or authorized correction process.": "پہلے سے تصدیق شدہ ادائیگی تبدیل نہیں ہو سکتی۔ کیشیئر یا ایڈمن سے رابطہ کریں۔",
    "Historical balance transfer detected. Verify the original accounting before changing this booking total.": "اس بکنگ کا پرانا بقایا منتقل ہو چکا ہے۔ رقم تبدیل کرنے سے پہلے ایڈمن سے حساب کی تصدیق کروائیں۔",
    "This booking has a partially transferred balance. Financial editing requires verified debt allocation.": "اس بکنگ کا کچھ بقایا دوسرے اکاؤنٹ میں منتقل ہو چکا ہے۔ رقم تبدیل کرنے کے لیے ایڈمن سے رابطہ کریں۔",
    "Invalid booking total or advance. Existing payments must be preserved.": "بل یا ادا شدہ رقم درست نہیں ہے۔ رقم دوبارہ چیک کریں۔",
    "Use the authorized billing account transfer process.": "بلنگ اکاؤنٹ تبدیل کرنے کے لیے بیلنس ٹرانسفر کا طریقہ استعمال کریں۔",
    "Stitching price mismatch. Refresh the booking before editing.": "سلائی کی قیمت درست نہیں ہے۔ صفحہ ریفریش کر کے دوبارہ کوشش کریں۔",
    "Confirmed product details are locked.": "تصدیق شدہ کپڑے کی تفصیلات تبدیل نہیں کی جا سکتیں۔",
    "Invalid item discount or net total.": "رعایت یا بل کی رقم درست نہیں ہے۔ دوبارہ چیک کریں۔",
    "Revised bill does not match verified item adjustments.": "نیا بل سلائی کی تبدیلیوں سے مطابقت نہیں رکھتا۔ دوبارہ کوشش کریں۔",
    "Use the delivery process to change item status.": "سوٹ کی حالت تبدیل کرنے کے لیے ڈیلیوری کا طریقہ استعمال کریں۔"
};
                const message = String(error.message || "");
                if (translations[message]) return translations[message];

                if (/^Verification #\d+ is pending/.test(message)) {
                    return "ادائیگی کی تصدیق باقی ہے۔ پہلے کیشیئر سے تصدیق کروائیں۔";
                }

                if (/^[\u0600-\u06FF]/.test(message)) {
                    return message;
                }

                return "بکنگ محفوظ نہیں ہو سکی۔ دوبارہ کوشش کریں یا ایڈمن سے رابطہ کریں۔";
            })() },
            { status: 500 }
        );
    }
}

// DELETE - Delete a booking
export async function DELETE(req) {
    const session = await getServerSession(authOptions);

    if (session?.user?.role !== "ADMIN") {
        return NextResponse.json(
            { error: "Unauthorized" },
            { status: 403 }
        );
    }

    return NextResponse.json(
        {
            error: "Permanent deletion is disabled. Use Deny Booking for unconfirmed bookings. Confirmed bookings must be preserved."
        },
        { status: 409 }
    );
}

// PATCH - Update a single booking item's status and/or note
export async function PATCH(req) {
    try {
        const session = await getServerSession(authOptions);
        if (!session?.user) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        const isAdmin = session.user.role === "ADMIN";
        if (!isAdmin && !checkPermission(session, "bookings", "edit")) {
            return NextResponse.json({
                error: "You do not have permission to edit bookings."
            }, { status: 403 });
        }
        const { itemId, itemStatus, itemNote } = await req.json();
        if (!itemId) {
            return NextResponse.json({ error: "itemId is required" }, { status: 400 });
        }
        const data = {};
        if (itemStatus !== undefined) data.itemStatus = itemStatus;
        if (itemNote !== undefined) data.itemNote = itemNote;

        return await prisma.$transaction(async (tx) => {
        const itemRef = await tx.booking_item.findUnique({
            where: { id: parseInt(itemId) },
            select: { bookingId: true }
        });

        if (!itemRef) {
            return NextResponse.json(
                { error: "Item not found" },
                { status: 404 }
            );
        }

        await tx.$queryRaw`
            SELECT id FROM booking
            WHERE id = ${itemRef.bookingId}
            FOR UPDATE
        `;

        const existingItem = await tx.booking_item.findUnique({
            where: { id: parseInt(itemId) }
        });

        if (!existingItem) {
            return NextResponse.json({ error: "Item not found" }, { status: 404 });
        }

        const parentBooking = await tx.booking.findUnique({
            where: { id: existingItem.bookingId },
            include: { items: true }
        });

        if (!parentBooking) {
            return NextResponse.json({ error: "Booking not found" }, { status: 404 });
        }

        if (["CANCELLED", "RETURNED"].includes(parentBooking.status)) {
            return NextResponse.json({
                error: "Cancelled or returned bookings cannot be modified."
            }, { status: 409 });
        }

        if (Number(existingItem.returnedQuantity || 0) >=
            Number(existingItem.quantity)) {
            return NextResponse.json({
                error: "Cancelled or returned items cannot be modified."
            }, { status: 409 });
        }

        if (["CANCELLED", "RETURNED"].includes(itemStatus)) {
            return NextResponse.json({
                error: "Use the Sale Returns workflow to cancel or return items."
            }, { status: 409 });
        }

        if (!parentBooking.isConfirmed &&
            itemStatus !== undefined &&
            itemStatus !== existingItem.itemStatus) {
            return NextResponse.json(
                { error: "Confirm booking before changing item status" },
                { status: 409 }
            );
        }

        const stitchItems = parentBooking.items.filter(i => !i.productId);
        const closed = ["PAID", "TRANSFERRED_TO_LEDGER"].includes(parentBooking.status) ||
            (stitchItems.every(i => i.itemStatus === "DELIVERED") &&
             Number(parentBooking.remainingAmount) <= 0);

        if (!isAdmin && (
            closed ||
            !Number(session.user.branchId) ||
            Number(parentBooking.branchId) !== Number(session.user.branchId)
        )) {
            return NextResponse.json({
                error: "You are not allowed to edit this booking item."
            }, { status: 403 });
        }

        if (itemStatus !== undefined &&
            itemStatus !== existingItem.itemStatus &&
            (itemStatus === "DELIVERED" ||
             existingItem.itemStatus === "DELIVERED")) {
            return NextResponse.json({
                error: "Use the delivery workflow to change delivery status."
            }, { status: 403 });
        }

        const updated = await tx.booking_item.update({
            where: { id: parseInt(itemId) },
            data,
            include: {
                product: { select: { id: true, name: true, sku: true } },
                selectedOptions: { include: { stitchingOption: true } }
            }
        });
        return NextResponse.json(updated);
        }, { isolationLevel: "Serializable" });
    } catch (error) {
        console.error("Failed to update booking item:", error);
        return NextResponse.json({ error: "Failed to update booking item" }, { status: 500 });
    }
}
