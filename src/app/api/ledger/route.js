import { wholeInput } from "@/lib/wholeRupees.mjs";
import { phoneSearchConditions } from "@/lib/customerPhoneSearch.mjs";

import { enforceDrWarning, drWarningResponse } from "@/lib/checkDrBalance";
import { planBranchPayment } from "@/lib/planBranchPayment";
import { recordBranchPaymentAllocation } from "@/lib/branchPaymentAllocation";
import { adjustCustomerBranchBalance } from "@/lib/customerBranchAccounting";
import { allocateLedgerPayment } from "@/lib/allocateLedgerPayment";
import { NextResponse } from "next/server";
import {gzip} from "node:zlib";
import {promisify} from "node:util";

const compressLedger = promisify(gzip);
async function ledgerResponse(req, result) {
    const plain = NextResponse.json(result);
    plain.headers.set("Cache-Control","private, no-store");
    plain.headers.set("Vary","Accept-Encoding, X-Grace-Compact");
    if(req.headers.get("X-Grace-Compact")!=="1") return plain;
    const accepts = (req.headers.get("accept-encoding")||"").split(",").some(value=>{
        const [coding,...params]=value.trim().toLowerCase().split(";");
        return coding.trim()==="gzip" && params.every(p=>/^q=/.test(p.trim()) && Number(p.trim().slice(2))>0);
    });
    if(!accepts) return plain;
    try {
        const bytes = new Uint8Array(await plain.clone().arrayBuffer());
        if(bytes.length<4096) return plain;
        const compressed = await compressLedger(bytes,{level:3});
        if(compressed.length>=bytes.length) return plain;
        const headers = new Headers(plain.headers);
        headers.delete("content-length");
        headers.set("Content-Encoding","gzip");
        return new Response(compressed,{headers});
    } catch { return plain; }
}
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { scopeBranchParam, writeBranchId } from "@/lib/branchScope";
import { checkPermission } from "@/lib/permissions";
import { getNextCustomerId } from "@/lib/customerHelper";

async function getOrCreateCashAccount(tx) {
    let acc = await tx.customer.findFirst({ where: { name: 'Cash Account' } });
    if (!acc) {
        const nextId = await getNextCustomerId(tx);
        acc = await tx.customer.create({
            data: { id: nextId, name: 'Cash Account', code: 'CASH-SYS-001', notes: 'System cash ledger account' }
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

// GET - Fetch paginated and filtered ledger entries
export async function GET(req) {
    try {
        const session = await getServerSession(authOptions);

        if (!session?.user?.id) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 }
            );
        }

        const { searchParams } = new URL(req.url);
        const page = searchParams.get("page") || "1";
        const limit = searchParams.get("limit") || "50";
        const search = searchParams.get("search") || "";
        const searchName = searchParams.get("searchName") || "";
        const searchFatherName = searchParams.get("searchFatherName") || "";
        const searchPhone = searchParams.get("searchPhone") || "";
        const customerId = searchParams.get("customerId") || "";
        const dateFrom = searchParams.get("dateFrom") || "";
        const dateTo = searchParams.get("dateTo") || "";

        const pageNum = parseInt(page) || 1;
        const limitNum = parseInt(limit) || 50;
        const skip = (pageNum - 1) * limitNum;

        // Base where filter
        const where = {
            customer: {
                name: { not: "Cash Account" }
            }
        };

        if (customerId) {
            where.customerId = parseInt(customerId);
        }

        let sharedCustomerLedger = false;

        if (customerId) {
            const id = Number(customerId);

            if (!Number.isInteger(id) || id <= 0) {
                return NextResponse.json(
                    { error: "Invalid customer ID" },
                    { status: 400 }
                );
            }

            const account = await prisma.customer.findUnique({
                where: { id },
                select: {
                    accountCategoryId: true,
                    name: true
                }
            });

            sharedCustomerLedger =
                account?.accountCategoryId === 364 &&
                account.name !== "Cash Account" &&
                !account.name.startsWith("Bank Account -") &&
                (
                    checkPermission(session, "customers", "view") ||
                    checkPermission(session, "ledger", "view")
                );
        }

        if (!sharedCustomerLedger &&
            !checkPermission(session, "ledger", "view")) {
            return NextResponse.json(
                { error: "Access denied" },
                { status: 403 }
            );
        }

        const branchId = sharedCustomerLedger
            ? null
            : scopeBranchParam(session, searchParams.get("branchId"));
        if (branchId && branchId !== "ALL") {
            const bId = parseInt(branchId);
            if (!isNaN(bId)) {
                where.branchId = bId;
            }
        }

        if (dateFrom || dateTo) {
            where.entryDate = {};
            if (dateFrom) {
                where.entryDate.gte = new Date(dateFrom);
            }
            if (dateTo) {
                const toDate = new Date(dateTo);
                toDate.setHours(23, 59, 59, 999);
                where.entryDate.lte = toDate;
            }
        }

        if (search) {
            const searchOr = [
                { description: { contains: search } },
                {
                    customer: {
                        OR: [
                            { name: { contains: search } },
                            { fatherName: { contains: search } },
                            ...phoneSearchConditions(search),
                            { address: { contains: search } },
                            { measurementNo: { contains: search } }
                        ]
                    }
                }
            ];

            const searchId = parseInt(search);
            if (!isNaN(searchId)) {
                searchOr.push({ id: searchId });
            }

            where.AND = where.AND || [];
            where.AND.push({ OR: searchOr });
        }

        if (searchName) {
            where.AND = where.AND || [];
            where.AND.push({ customer: { name: { contains: searchName } } });
        }

        if (searchFatherName) {
            where.AND = where.AND || [];
            where.AND.push({ customer: { fatherName: { contains: searchFatherName } } });
        }

        if (searchPhone) {
            where.AND = where.AND || [];
            where.AND.push({ customer: { OR: phoneSearchConditions(searchPhone) } });
        }

        // Fetch paginated entries and total count
        const [entries, totalCount] = await Promise.all([
            prisma.ledgerentry.findMany({
                where,
                include: {
                    customer: true,
                    branch: true,
                    purchase: true,
                    receiving: {
                        include: {
                            branch: true
                        }
                    },
                    booking: {
                        include: {
                            customer: true,
                            branch: true,
                            items: {
                                include: {
                                    product: true,
                                    selectedOptions: {
                                        include: {
                                            stitchingOption: true
                                        }
                                    }
                                }
                            },
                            staff: {
                                include: {
                                    customer: true
                                }
                            }
                        }
                    },
                    saleReturn: {
                        include: {
                            customer: true,
                            items: {
                                include: {
                                    product: true
                                }
                            }
                        }
                    }
                },
                orderBy: [
                    { entryDate: "asc" },
                    { createdAt: "asc" },
                    { id: "asc" }
                ],
                skip,
                take: limitNum,
            }),
            prisma.ledgerentry.count({ where })
        ]);

        // Calculate total debit and credit matching current filter, plus today's received and payments
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        const todayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

        const [debitSum, creditSum, todayReceivedSum, todayPaymentsSum] = await Promise.all([
            prisma.ledgerentry.aggregate({
                where: { ...where, type: "DEBIT" },
                _sum: { amount: true }
            }),
            prisma.ledgerentry.aggregate({
                where: { ...where, type: "CREDIT" },
                _sum: { amount: true }
            }),
            prisma.ledgerentry.aggregate({
                where: {
                    OR: [
                        { description: null },
                        { description: { not: { startsWith: "BALANCE-CORRECTION-20261129" } } }
                    ],
                    customer: { name: { not: "Cash Account" } },
                    type: "CREDIT",
                    entryDate: { gte: todayStart, lte: todayEnd }
                },
                _sum: { amount: true }
            }),
            prisma.ledgerentry.aggregate({
                where: {
                    AND: [{
                        OR: [
                            { description: null },
                            { description: { not: { startsWith: "BALANCE-CORRECTION-20261129" } } }
                        ]
                    }],
                    OR: [
                        {
                            customer: { name: "Cash Account" },
                            type: "CREDIT",
                            entryDate: { gte: todayStart, lte: todayEnd }
                        },
                        {
                            customer: {
                                OR: [
                                    { accountCategory: { name: { contains: "supplier" } } },
                                    { accountCategory: { name: { contains: "vendor" } } },
                                    { accountCategory: { name: { contains: "expense" } } },
                                    { accountCategory: { name: { contains: "employee" } } },
                                    { accountCategory: { name: { contains: "tailor" } } },
                                    { accountCategory: { name: { contains: "cutter" } } }
                                ]
                            },
                            type: "DEBIT",
                            entryDate: { gte: todayStart, lte: todayEnd }
                        }
                    ]
                },
                _sum: { amount: true }
            })
        ]);

        const totals = {
            debit: parseFloat(debitSum._sum.amount || 0),
            credit: parseFloat(creditSum._sum.amount || 0),
            todayReceived: sharedCustomerLedger ? 0 : parseFloat(todayReceivedSum._sum.amount || 0),
            todayPayments: sharedCustomerLedger ? 0 : parseFloat(todayPaymentsSum._sum.amount || 0)
        };

        // Calculate initial balance (running balance of all matching entries before current page)
        let initialBalance = 0;
        if (entries.length > 0) {
            const firstEntry = entries[0];
            const priorWhere = {
                customer: {
                    name: { not: "Cash Account" }
                }
            };

            if (customerId) {
                priorWhere.customerId = parseInt(customerId);
            }

            if (where.branchId) {
                priorWhere.branchId = where.branchId;
            }

            if (search) {
                const searchOr = [
                    { description: { contains: search } },
                    {
                        customer: {
                            OR: [
                                { name: { contains: search } },
                                { fatherName: { contains: search } },
                                ...phoneSearchConditions(search),
                                { address: { contains: search } },
                                { measurementNo: { contains: search } }
                            ]
                        }
                    }
                ];

                const searchId = parseInt(search);
                if (!isNaN(searchId)) {
                    searchOr.push({ id: searchId });
                }

                priorWhere.AND = priorWhere.AND || [];
                priorWhere.AND.push({ OR: searchOr });
            }

            if (searchName) {
                priorWhere.AND = priorWhere.AND || [];
                priorWhere.AND.push({ customer: { name: { contains: searchName } } });
            }

            if (searchFatherName) {
                priorWhere.AND = priorWhere.AND || [];
                priorWhere.AND.push({ customer: { fatherName: { contains: searchFatherName } } });
            }

            if (searchPhone) {
                priorWhere.AND = priorWhere.AND || [];
                priorWhere.AND.push({ customer: { OR: phoneSearchConditions(searchPhone) } });
            }

            priorWhere.AND = priorWhere.AND || [];
            priorWhere.AND.push({
                OR: [
                    { entryDate: { lt: firstEntry.entryDate } },
                    {
                        AND: [
                            { entryDate: firstEntry.entryDate },
                            { createdAt: { lt: firstEntry.createdAt } }
                        ]
                    },
                    {
                        AND: [
                            { entryDate: firstEntry.entryDate },
                            { createdAt: firstEntry.createdAt },
                            { id: { lt: firstEntry.id } }
                        ]
                    }
                ]
            });

            const [priorDebit, priorCredit] = await Promise.all([
                prisma.ledgerentry.aggregate({
                    where: { ...priorWhere, type: "DEBIT" },
                    _sum: { amount: true }
                }),
                prisma.ledgerentry.aggregate({
                    where: { ...priorWhere, type: "CREDIT" },
                    _sum: { amount: true }
                })
            ]);

            initialBalance = parseFloat(priorDebit._sum.amount || 0) - parseFloat(priorCredit._sum.amount || 0);
        }

        // Serialize decimal values for clean delivery
        const serializedEntries = entries.map(entry => ({
            ...entry,
            amount: entry.amount.toString(),
            receiving: entry.receiving ? {
                ...entry.receiving,
                amount: entry.receiving.amount.toString()
            } : null,
            customer: entry.customer ? {
                ...entry.customer,
                balance: entry.customer.balance ? parseFloat(entry.customer.balance.toString()) : 0
            } : null,
            purchase: entry.purchase ? {
                ...entry.purchase,
                totalAmount: entry.purchase.totalAmount.toString()
            } : null,
            booking: entry.booking ? {
                ...entry.booking,
                totalAmount: entry.booking.totalAmount.toString(),
                advanceAmount: entry.booking.advanceAmount.toString(),
                remainingAmount: entry.booking.remainingAmount.toString(),
                items: (entry.booking.items || []).map(i => ({
                    ...i,
                    unitPrice: i.unitPrice.toString(),
                    totalPrice: i.totalPrice.toString(),
                    discount: i.discount.toString()
                }))
            } : null
        }));

        return await ledgerResponse(req,{
            entries: serializedEntries,
            totalCount,
            totals,
            initialBalance
        });
    } catch (error) {
        console.error("Failed to fetch ledger entries:", error);
        return NextResponse.json(
            { error: "Failed to fetch ledger entries", details: error.message },
            { status: 500 }
        );
    }
}

// POST - Create a new ledger entry
export async function POST(req) {
    try {
        const session = await getServerSession(authOptions);
        const body = await req.json();
        const { customerId, type, amount, description, purchaseId, bookingId, paymentMethod, bankId, entryDate, branchId: reqBranchId } = body;
        if (!session?.user?.id) {
            return NextResponse.json(
                { error: "Authentication required" },
                { status: 401 }
            );
        }

        const adminTransaction =
            String(session.user.role || "").trim().toUpperCase() === "ADMIN" ||
            Boolean(session.user.isAdmin);

        if (adminTransaction && ![1, 2].includes(Number(reqBranchId))) {
            return NextResponse.json(
                { error: "Select a receiving branch (GR or GC)" },
                { status: 400 }
            );
        }

        const branchId = writeBranchId(session, reqBranchId);

        if (!Number.isInteger(branchId) || branchId <= 0) {
            return NextResponse.json(
                { error: "A valid branch is required" },
                { status: 403 }
            );
        }

        const activeBranch = await prisma.branch.findUnique({
            where: { id: branchId }
        });

        if (!activeBranch || activeBranch.isActive === false) {
            return NextResponse.json(
                { error: "Invalid or inactive branch" },
                { status: 403 }
            );
        }

        if (!customerId || !type || !amount) {
            return NextResponse.json(
                { error: "Customer ID, type, and amount are required" },
                { status: 400 }
            );
        }

        if (!wholeInput(amount)) {
            return NextResponse.json({ error: "Enter whole rupees only. Refresh the form and check the total." }, { status: 400 });
        }
        const parsedAmount = Number(amount);
        if (!Number.isFinite(parsedAmount) ||
            parsedAmount <= 0 ||
            parsedAmount > 99999999.99 ||
            Math.abs(parsedAmount * 100 - Math.round(parsedAmount * 100)) > 0.00001) {
            return NextResponse.json(
                { error: "Amount must be a positive number" },
                { status: 400 }
            );
        }

        const protectedAccount = await prisma.customer.findUnique({
            where: { id: parseInt(customerId, 10) },
            select: { code: true }
        });

        if (protectedAccount?.code === "SYS-VOID-ADJ") {
            return NextResponse.json(
                { error: "Direct transactions against this system account are prohibited." },
                { status: 403 }
            );
        }

        const resolvedDate = entryDate ? new Date(entryDate) : new Date();

        // Staff customer receipts wait for cashier verification.
        const userRole = String(session?.user?.role || "").trim().toUpperCase();
        if (!session?.user) {
            return NextResponse.json({ error: "Authentication required" }, { status: 401 });
        }
        if (type === "CREDIT" &&
            !["ADMIN", "CASHIER", "STAFF"].includes(userRole)) {
            return NextResponse.json(
                { error: "You are not authorized to receive payments" },
                { status: 403 }
            );
        }

        if (userRole === "STAFF" && type === "CREDIT") {
            const submittedById = parseInt(session.user.id, 10);
            if (!Number.isInteger(submittedById)) {
                return NextResponse.json({ error: "Unable to identify submitting staff member" }, { status: 400 });
            }

            const customer = await prisma.customer.findUnique({
                where: { id: parseInt(customerId, 10) },
                select: {
                    id: true,
                    name: true,
                    branchId: true,
                    accountCategoryId: true
                }
            });
            if (!customer) {
                return NextResponse.json({ error: "Customer not found" }, { status: 404 });
            }
            if (customer.accountCategoryId !== 364 &&
                (!customer.branchId || Number(customer.branchId) !== Number(branchId))) {
                return NextResponse.json({ error: "You can only submit payments for customers in your own branch" }, { status: 403 });
            }

            const cleanDesc = (description && description.trim())
                ? description.trim()
                : "Payment received through Ledger";
            const isBank = paymentMethod === "CASH" ? false : paymentMethod === "BANK" ? true : /bank/i.test(cleanDesc);
            const resolvedMethod = isBank ? "BANK" : "CASH";
            const resolvedBankId = isBank && bankId ? parseInt(bankId, 10) : null;

            if (resolvedMethod === "BANK" && !resolvedBankId) {
                return NextResponse.json({ error: "Please select a bank for this payment" }, { status: 400 });
            }
            if (resolvedMethod === "BANK") {
                const bank = await prisma.bank.findUnique({
                    where: { id: resolvedBankId },
                    select: { id: true, isActive: true }
                });
                if (!bank || !bank.isActive) {
                    return NextResponse.json({ error: "Selected bank is unavailable" }, { status: 400 });
                }
            }

            const pending = await prisma.$transaction(async tx => {
                await enforceDrWarning(tx, body, {
                    customerId,
                    payment: parsedAmount
                });

                return tx.pendingpayment.create({
                data: {
                    customerId: parseInt(customerId, 10),
                    amount: parsedAmount,
                    paymentMethod: resolvedMethod,
                    bankId: resolvedBankId,
                    source: "LEDGER",
                    status: "PENDING",
                    description: cleanDesc,
                    branchId,
                    submittedById,
                    payload: {
                        purchaseId: purchaseId ? parseInt(purchaseId, 10) : null,
                        bookingId: bookingId ? parseInt(bookingId, 10) : null,
                        entryDate: resolvedDate.toISOString()
                    }
                }
            });

            }, { isolationLevel: "Serializable" });

            return NextResponse.json({
                pending: true,
                message: "Payment submitted for cashier approval",
                pendingPayment: { id: pending.id, amount: String(pending.amount) }
            }, { status: 202 });
        }

        // Run only the atomic writes inside the transaction.
        const { id: newEntryId } = await prisma.$transaction(async (tx) => {
            if (type === "CREDIT") {
                await enforceDrWarning(tx, body, {
                    customerId,
                    payment: parsedAmount
                });
            }

            let receivingId = null;
            const cleanDesc = (description && description.trim()) ? description.trim() : (type === 'CREDIT' ? 'Payment received through Ledger' : 'Ledger Entry');

            // If entry is CREDIT (money received from customer), record in the new receiving model
            if (type === 'CREDIT') {
                const today = new Date();
                const datePrefix = `REC-${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`;
                const countToday = await tx.receiving.count({
                    where: { receiptNo: { startsWith: datePrefix } }
                });

                let receiptNo;
                let suffix = countToday + 1;
                do {
                    receiptNo = `${datePrefix}-${String(suffix).padStart(4, '0')}`;
                    const existing = await tx.receiving.findUnique({
                        where: { receiptNo }
                    });
                    if (!existing) break;
                    suffix++;
                } while (true);

                const isBank = paymentMethod === 'CASH' ? false : paymentMethod === 'BANK' ? true : /bank/i.test(cleanDesc);
                const paymentMode = isBank ? 'BANK' : 'CASH';

                const receiving = await tx.receiving.create({
                    data: {
                        receiptNo,
                        customerId: parseInt(customerId),
                        bookingId: bookingId ? parseInt(bookingId) : null,
                        amount: parsedAmount,
                        paymentMode,
                        bankId: (isBank && bankId) ? parseInt(bankId) : null,
                        source: 'Ledger',
                        branchId: branchId || null,
                        receivingDate: resolvedDate,
                        description: cleanDesc
                    }
                });
                receivingId = receiving.id;
            }

            // 1. Create the customer ledger entry
            const ledgerEntry = await tx.ledgerentry.create({
                data: {
                    customerId: parseInt(customerId),
                    type,
                    amount: parsedAmount,
                    description: cleanDesc,
                    purchaseId: purchaseId ? parseInt(purchaseId) : null,
                    bookingId: bookingId ? parseInt(bookingId) : null,
                    receivingId: receivingId || null,
                    branchId: branchId || null,
                    entryDate: resolvedDate,
                },
            });

            // 2. Update customer balance
            const balanceAdjustment = type === 'DEBIT' ? parsedAmount : -parsedAmount;
            await tx.customer.update({
                where: { id: parseInt(customerId) },
                data: { balance: { increment: balanceAdjustment } },
            });

            let branchAllocations = null;

            if (type === "CREDIT") {
                branchAllocations = await planBranchPayment(tx, {
                    customerId: Number(customerId),
                    receivingBranchId: Number(branchId),
                    amount: parsedAmount
                });

                await recordBranchPaymentAllocation(tx, {
                    receivingId,
                    customerId: Number(customerId),
                    receivingBranchId: Number(branchId),
                    allocations: branchAllocations,
                    actorId: Number(session.user.id)
                });
            } else {
                await adjustCustomerBranchBalance(tx, {
                    customerId: Number(customerId),
                    branchId: Number(branchId),
                    adjustment: Number(balanceAdjustment).toFixed(2)
                });
            }

            // 3. If CREDIT (receiving) and not Cash/Bank account itself, sync double-entry to Cash Account or Bank Account
            if (type === 'CREDIT') {
                const cust = await tx.customer.findUnique({ where: { id: parseInt(customerId) } });
                if (cust && cust.name !== 'Cash Account' && !cust.name.startsWith('Bank Account')) {
                    const isBank = paymentMethod === 'CASH' ? false : paymentMethod === 'BANK' ? true : /bank/i.test(cleanDesc);
                    if (isBank && bankId) {
                        const { acc: bankAcc, bank } = await getOrCreateBankAccount(tx, parseInt(bankId));
                        await tx.ledgerentry.create({
                            data: {
                                customerId: bankAcc.id,
                                type: 'DEBIT',
                                amount: parsedAmount,
                                description: `Bank Received from ${cust.name} - ${cleanDesc}`,
                                bookingId: bookingId ? parseInt(bookingId) : null,
                                receivingId: receivingId || null,
                                branchId: branchId || null,
                                entryDate: resolvedDate
                            }
                        });
                        await tx.customer.update({ where: { id: bankAcc.id }, data: { balance: { increment: parsedAmount } } });
                        await tx.bank.update({ where: { id: parseInt(bankId) }, data: { balance: { increment: parsedAmount } } });
                    } else {
                        const cashAcc = await getOrCreateCashAccount(tx);
                        await tx.ledgerentry.create({
                            data: {
                                customerId: cashAcc.id,
                                type: 'DEBIT',
                                amount: parsedAmount,
                                description: `Cash Received from ${cust.name} - ${cleanDesc}`,
                                bookingId: bookingId ? parseInt(bookingId) : null,
                                receivingId: receivingId || null,
                                branchId: branchId || null,
                                entryDate: resolvedDate
                            }
                        });
                        await tx.customer.update({ where: { id: cashAcc.id }, data: { balance: { increment: parsedAmount } } });
                    }
                }
            }

            if (type === "CREDIT" && !purchaseId) {
                const customer = await tx.customer.findUnique({
                    where: { id: parseInt(customerId, 10) }
                });

                if (customer &&
                    customer.name !== "Cash Account" &&
                    !customer.name.startsWith("Bank Account")) {

                    await allocateLedgerPayment(tx, {
                        branchAllocations,
                        customerId: customer.id,
                        branchId: Number(branchId),
                        amount: parsedAmount,
                        receivingId,
                        allocatedById: Number(session.user.id),
                        preferredBookingId: bookingId
                            ? Number(bookingId) : null
                    });
                }
            }

            return ledgerEntry;
        }, {
            timeout: 25000,
            maxWait: 15000,
            isolationLevel: "Serializable"
        });

        // Fetch the full entry with relations OUTSIDE the transaction
        const result = await prisma.ledgerentry.findUnique({
            where: { id: newEntryId },
            include: { customer: true, purchase: true, booking: true, receiving: true },
        });

        return NextResponse.json(result, { status: 201 });
    } catch (error) {
        const warningResponse = drWarningResponse(error);
        if (warningResponse) return warningResponse;
        console.error("Failed to create ledger entry:", error);
        return NextResponse.json(
            { error: error.message || "Internal Server Error" },
            { status: 500 }
        );
    }
}

// DELETE - Delete a ledger entry (Disabled: ledger entries cannot be deleted)
export async function DELETE(req) {
    return NextResponse.json(
        { error: "Ledger entries cannot be deleted." },
        { status: 403 }
    );
}
