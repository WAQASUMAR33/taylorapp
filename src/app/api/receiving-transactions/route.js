import { phoneSearchConditions } from "@/lib/customerPhoneSearch.mjs";

import { checkPermission } from "@/lib/permissions";
import { pakistanDateRange } from "@/lib/pakistanDates";
import { buildRosterBranchSummary } from "@/lib/rosterBranchSummary";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { scopeBranchParam } from "@/lib/branchScope";
import { calculateReceivingSummary, buildSaleReturnWhere, mapSaleReturnToTransaction } from "@/lib/receivingBreakdown";

export async function GET(req) {
    try {
        const session = await getServerSession(authOptions);

        if (!session?.user) {
            return NextResponse.json(
                { error: "Unauthorized" }, { status: 401 }
            );
        }

        if (!checkPermission(session, "receiving-transactions", "view") &&
            !checkPermission(session, "ledger", "view")) {
            return NextResponse.json(
                { error: "Forbidden" }, { status: 403 }
            );
        }

        const { searchParams } = new URL(req.url);
        const page = parseInt(searchParams.get("page") || "1", 10);
        const limit = parseInt(searchParams.get("limit") || "12", 10);
        const search = (searchParams.get("search") || "").trim();
        const source = (searchParams.get("source") || "ALL").toUpperCase();
        const dateFrom = searchParams.get("dateFrom") || "";
        const dateTo = searchParams.get("dateTo") || "";
        const sortBy = searchParams.get("sortBy") || "date";
        const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";
        const branchIdParam = scopeBranchParam(session, searchParams.get("branchId"));

        const skip = Math.max(0, (page - 1) * limit);

        // Base filter on receiving model
        const baseWhere = {
            customer: {
                name: { not: "Cash Account" }
            }
        };

        if (branchIdParam && branchIdParam !== "ALL") {
            const bId = parseInt(branchIdParam, 10);
            if (!isNaN(bId)) {
                baseWhere.branchId = bId;
            }
        }

        // Pakistan business date range
        if (dateFrom || dateTo) {
            try {
                baseWhere.receivingDate = pakistanDateRange(dateFrom, dateTo);
            } catch {
                return NextResponse.json(
                    { error: "Invalid date range" }, { status: 400 }
                );
            }
        }

        // Search filter
        if (search) {
            const searchOr = [
                { receiptNo: { contains: search } },
                { description: { contains: search } },
                {
                    customer: {
                        OR: [
                            { name: { contains: search } },
                            ...phoneSearchConditions(search),
                            { code: { contains: search } },
                            { fatherName: { contains: search } },
                            { measurementNo: { contains: search } },
                            { address: { contains: search } }
                        ]
                    }
                },
                {
                    booking: {
                        bookingNumber: { contains: search }
                    }
                }
            ];

            const searchNum = parseFloat(search.replace(/[^0-9.]/g, ""));
            if (!isNaN(searchNum) && searchNum > 0) {
                searchOr.push({ amount: searchNum });
            }

            const searchClean = search.replace(/^(TR|REC|TXN)-?/i, "").trim();
            const searchId = parseInt(searchClean, 10);
            if (!isNaN(searchId) && searchId > 0) {
                searchOr.push({ id: searchId });
            }

            baseWhere.AND = baseWhere.AND || [];
            baseWhere.AND.push({ OR: searchOr });
        }

        // Calculate receiving breakdown and summary (deducts sale returns)
        const { summary, bookingAllocationMap } = await calculateReceivingSummary(prisma, baseWhere, search);

        // Build where filter for specific source
        const where = { ...baseWhere };

        if (source === "PRODUCT") {
            const prodRecIds = [];
            for (const [id, alloc] of bookingAllocationMap.entries()) {
                if (alloc.productAmount > 0) {
                    prodRecIds.push(id);
                }
            }
            where.id = { in: prodRecIds };
        } else if (source === "STITCHING") {
            const stitchRecIds = [];
            for (const [id, alloc] of bookingAllocationMap.entries()) {
                if (alloc.stitchingAmount > 0) {
                    stitchRecIds.push(id);
                }
            }
            where.id = { in: stitchRecIds };
        } else if (
            source === "UNCLASSIFIED" || source === "LEDGER"
        ) {
            const ids = [];

            for (const [id, alloc] of bookingAllocationMap) {
                if (alloc.unclassifiedReceivingAmount > 0) {
                    ids.push(id);
                }
            }

            where.AND = [
                ...(where.AND || []),
                { voidedAt: null },
                {
                    OR: [
                        { id: { in: ids } },
                        {
                            classificationVersion: null,
                            bookingId: null
                        }
                    ]
                }
            ];
        } else if (source === "ADVANCE") {
            where.source = "Advance";
        } else if (source === "RECEIVING") {
            where.source = "Receiving";
        } else if (source === "BOOKING") {
            where.OR = [
                { source: { in: ["Advance", "Receiving"] } },
                { bookingId: { not: null } }
            ];
        }

        const saleReturnWhere = buildSaleReturnWhere(baseWhere, search);
        const shouldIncludeReturns = source === "ALL" || source === "PRODUCT";

        const [receivings, saleReturns] = await Promise.all([
            prisma.receiving.findMany({
                where,
                include: {
                    customer: true,
                    bank: true,
                    branch: true,
                    voidRecord: true,
                    booking: {
                        select: {
                            id: true,
                            bookingNumber: true,
                            totalAmount: true,
                            remainingAmount: true,
                            advanceAmount: true,
                            status: true
                        }
                    }
                }
            }),
            shouldIncludeReturns
                ? prisma.sale_return.findMany({
                    where: saleReturnWhere,
                    include: {
                        customer: true,
                        bank: true,
                        branch: true,
                        items: {
                            include: {
                                product: { select: { id: true, name: true, sku: true } }
                            }
                        }
                    }
                })
                : Promise.resolve([])
        ]);

        const {
            allocationMap: branchAllocationMap,
            interbranchSummary
        } = await buildRosterBranchSummary(
            prisma,
            receivings,
            baseWhere.branchId
        );

        const mappedReceivings = receivings.map(rec => {
            const isBooking = !!rec.bookingId;
            const recSource = rec.source || (isBooking ? "Advance" : "Ledger");
            const isTransfer = (recSource || "").toUpperCase() === "TRANSFER";
            const receivingType = isTransfer ? "Billing Transfer" : (isBooking ? "From Booking" : "Received through Ledger");

            let bookingNum = rec.booking?.bookingNumber;
            if (!bookingNum && rec.description) {
                const match = rec.description.match(/Booking[#:\s]+([A-Za-z0-9-]+)/i);
                if (match) bookingNum = match[1];
            }

            const fatherName = rec.customer?.fatherName || "";
            const measurementNo = rec.customer?.measurementNo || "";
            const accountOver = [fatherName ? `S/O ${fatherName}` : "", `M# ${measurementNo || "—"}`].filter(Boolean).join(" · ");

            const rawPending = rec.booking?.remainingAmount !== undefined && rec.booking?.remainingAmount !== null
                ? parseFloat(rec.booking.remainingAmount.toString())
                : (rec.customer?.balance !== undefined && rec.customer?.balance !== null
                    ? parseFloat(rec.customer.balance.toString())
                    : 0);

            const pendingBalance = Math.max(0, rawPending);
            const amountNum = parseFloat(rec.amount.toString());

            // Simple Transaction Roster ID (e.g. TR-0001)
            const simpleId = `TR-${String(rec.id).padStart(4, "0")}`;
            const rawReceipt = rec.receiptNo || `REC-${rec.id}`;

            const sourceRef = isBooking 
                ? (bookingNum ? `Booking #${bookingNum}` : `Booking #${rec.bookingId}`)
                : "Customer Ledger";

            const actualDescription = (rec.description && rec.description.trim())
                ? rec.description.trim()
                : (isBooking ? `Payment received for ${sourceRef}` : "Payment received through Ledger");

            const paymentMethod = isTransfer
                ? "Transfer"
                : rec.paymentMode === "BANK"
                    ? (rec.bank ? `Bank (${rec.bank.name})` : "Bank Account")
                    : rec.paymentMode === "CASH"
                        ? "Cash"
                        : "Unidentified";

            // Exact timestamp when transaction occurred in Pakistan Standard Time (Asia/Karachi)
            const exactDate = rec.createdAt || rec.receivingDate || new Date();
            const d = new Date(exactDate);
            const formattedDate = new Date(
                rec.receivingDate || exactDate
            ).toLocaleDateString("en-GB", {
                timeZone: "Asia/Karachi",
                day: "2-digit",
                month: "2-digit",
                year: "numeric"
            });
            const formattedTime = d.toLocaleTimeString("en-US", {
                timeZone: "Asia/Karachi",
                hour: "2-digit",
                minute: "2-digit",
                hour12: true
            });

            const alloc = bookingAllocationMap.get(rec.id) || {
                productAmount: 0,
                stitchingAmount: isBooking ? amountNum : 0,
                ledgerAmount: !isBooking ? amountNum : 0
            };

            return {
                id: rec.id,
                isReturn: false,
                isVoided: Boolean(rec.voidedAt),
                voidedAt: rec.voidedAt,
                voidType: rec.voidRecord?.voidType || null,
                voidReason: rec.voidRecord?.reason || null,
                voidedById: rec.voidRecord?.voidedById || null,
                originalAmount: amountNum,
                effectiveAmount: rec.voidedAt ? 0 : amountNum,
                receiptNo: simpleId,
                rawReceiptNo: rawReceipt,
                rawDate: d.toISOString(),
                formattedDate,
                formattedTime,
                enteredAt: d.toISOString(),
                source: recSource,
                receivingType,
                sourceRef,
                accountName: rec.customer?.name || "Customer",
                accountOver,
                fatherName,
                measurementNo,
                address: rec.customer?.address || "",
                description: actualDescription,
                rawDescription: rec.description || "",
                paymentMethod,
                amount: amountNum,
                amountDisplay: `${amountNum.toLocaleString()} PKR`,
                productAmount: rec.voidedAt ? 0 : alloc.productAmount,
                stitchingAmount: rec.voidedAt ? 0 : alloc.stitchingAmount,
                ledgerAmount: rec.voidedAt ? 0 : alloc.ledgerAmount,
                unclassifiedReceivingAmount: rec.voidedAt
                    ? 0
                    : (alloc.unclassifiedReceivingAmount || 0),
                pendingBalance,
                bookingId: rec.bookingId,
                bookingNumber: bookingNum || null,
                customerId: rec.customerId,
                receivingId: rec.id,
                classificationVersion: rec.classificationVersion,
                branchId: rec.branchId,
                receivingBranchId: rec.branchId,
                branchAllocations: branchAllocationMap.get(rec.id) || [],
                branch: rec.branch ? { id: rec.branch.id, name: rec.branch.name, code: rec.branch.code } : null
            };
        });

        const mappedReturns = (shouldIncludeReturns ? saleReturns : []).map(mapSaleReturnToTransaction);

        // Merge receivings and returns
        const allTransactions = [...mappedReceivings, ...mappedReturns];

        // Sort all transactions
        if (sortBy === "amount") {
            allTransactions.sort((a, b) => sortOrder === "asc" ? a.amount - b.amount : b.amount - a.amount);
        } else if (sortBy === "receiptNo") {
            allTransactions.sort((a, b) => sortOrder === "asc" ? a.receiptNo.localeCompare(b.receiptNo) : b.receiptNo.localeCompare(a.receiptNo));
        } else {
            // default: date desc
            allTransactions.sort((a, b) => {
                const diff = new Date(b.rawDate).getTime() - new Date(a.rawDate).getTime();
                return sortOrder === "asc" ? -diff : diff;
            });
        }

        const totalCount = allTransactions.length;
        const totalPages = Math.ceil(totalCount / limit) || 1;
        const transactions = allTransactions.slice(skip, skip + limit);

        return NextResponse.json({
            transactions,
            totalCount,
            page,
            limit,
            totalPages,
            totalReceivedSum: summary.total.amount,
            interbranchSummary,
            summary
        });
    } catch (error) {
        console.error("Error in receiving-transactions API:", error);
        return NextResponse.json(
            { error: "Failed to fetch receiving transactions", details: error.message },
            { status: 500 }
        );
    }
}
