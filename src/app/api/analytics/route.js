import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";

export async function GET(req) {
    try {
        const { searchParams } = new URL(req.url);
        const from = searchParams.get("from");
        const to = searchParams.get("to");
        const tailorId = searchParams.get("tailorId");
        const cutterId = searchParams.get("cutterId");
        const branchId = searchParams.get("branchId");

        // Fetch active branches for reference and breakdown
        const branches = await prisma.branch.findMany({
            where: { isActive: true },
            select: { id: true, name: true, code: true },
            orderBy: { name: "asc" }
        });

        const where = {};

        // Build date filter
        let fromDate = null;
        let toDate = null;
        if (from || to) {
            where.bookingDate = {};
            if (from) {
                fromDate = new Date(`${from}T00:00:00.000Z`);
                where.bookingDate.gte = fromDate;
            }
            if (to) {
                toDate = new Date(`${to}T23:59:59.999Z`);
                where.bookingDate.lte = toDate;
            }
        }
        if (tailorId) where.tailorId = parseInt(tailorId);
        if (cutterId) where.cutterId = parseInt(cutterId);
        if (branchId && branchId !== "ALL") {
            where.branchId = parseInt(branchId);
        }

        // Include confirmed bookings for linked return reconciliation
        where.isConfirmed = true;


        // --- Bookings with full relations including stitching options and branch ---
        let bookings = await prisma.booking.findMany({
            where,
            include: {
                branch: { select: { id: true, name: true, code: true } },
                customer: { select: { id: true, name: true, phone: true } },
                tailor: { select: { id: true, name: true } },
                cutter: { select: { id: true, name: true } },
                items: {
                    include: {
                        product: { select: { id: true, name: true, sku: true } },
                        selectedOptions: {
                            include: {
                                stitchingOption: {
                                    select: {
                                        id: true,
                                        name: true,
                                        stitching_cost: true,
                                        material_cost: true,
                                    }
                                }
                            }
                        }
                    }
                }
            },
            orderBy: { bookingDate: "desc" }
        });

        // --- Expenses between dates and by branch ---
        const expenseWhere = {};
        if (fromDate || toDate) {
            expenseWhere.date = {};
            if (fromDate) expenseWhere.date.gte = fromDate;
            if (toDate) expenseWhere.date.lte = toDate;
        }
        if (branchId && branchId !== "ALL") {
            expenseWhere.branchId = parseInt(branchId);
        }
        const expenses = await prisma.expense.findMany({
            where: expenseWhere,
            include: { branch: { select: { id: true, name: true, code: true } } }
        });
        const totalExpenses = expenses.reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);

        // --- Sale Returns between dates ---
        const returnWhere = {};

        if (branchId && branchId !== "ALL") {
            returnWhere.branchId = parseInt(branchId);
        }
        if (fromDate || toDate) {
            returnWhere.returnDate = {};
            if (fromDate) returnWhere.returnDate.gte = fromDate;
            if (toDate) returnWhere.returnDate.lte = toDate;
        }
        const saleReturns = await prisma.sale_return.findMany({
            where: {
                OR: [
                    {
                        bookingId: {
                            in: bookings.map(b => b.id)
                        }
                    },
                    {
                        ...returnWhere,
                        bookingId: null
                    }
                ]
            },
            include: {
                items: {
                    include: {
                        product: { select: { id: true, costPrice: true } }
                    }
                }
            }
        });
        const linkedReturnBookingIds = new Set(
            saleReturns
                .filter(r => r.bookingId != null)
                .map(r => r.bookingId)
        );

        bookings = bookings.filter(b =>
            !["CANCELLED", "RETURNED"].includes(b.status) ||
            linkedReturnBookingIds.has(b.id)
        );

        const returnValue = (returns, stitching) =>
            returns.reduce((sum, r) =>
                sum + r.items
                    .filter(item =>
                        stitching
                            ? item.productId == null
                            : item.productId != null
                    )
                    .reduce((total, item) =>
                        total + Number(item.totalPrice || 0), 0
                    ), 0
            );

        const totalSaleReturns = returnValue(saleReturns, false);
        const totalStitchingReturns = returnValue(saleReturns, true);

        // Calculate the cost price of returned items
        let totalReturnedCostPrice = 0;
        for (const r of saleReturns) {
            for (const item of r.items) {
                const qty = parseFloat(item.quantity) || 0;
                const cost = parseFloat(
                    item.costPrice ?? item.product?.costPrice ?? 0
                ) || 0;
                totalReturnedCostPrice += qty * cost;
            }
        }

        // --- Purchases (for payables) ---
        const purchases = await prisma.purchase.findMany({
            include: {
                payments: true,
                supplierRel: { select: { id: true, name: true } }
            },
            orderBy: { purchaseDate: "desc" }
        });

        // --- Customers receivables (non-supplier, positive balance) ---
        const customers = await prisma.customer.findMany({
            where: { balance: { gt: 0 } },
            select: { id: true, name: true, balance: true }
        });

        // --- Aggregate booking totals ---
        let totalBookingAmount = 0;
        let totalReceived = 0;
        let totalPending = 0;
        let totalCost = 0;
        let suitCount = 0;
        let stitchingRevenue = 0;   // total stitchingCost charged to customer
        let productRevenue = 0;     // total unitPrice for cloth items

        // Stitching profit breakdown
        let totalStitchingAmount = 0;        // Gross stitching revenue before discount
        let totalStitchingDiscountAmount = 0; // Total discount applied to stitching items
        let totalActualStitchingCost = 0;   // sum of stitching_cost from stitching_options
        let totalActualMaterialCost = 0;    // sum of material_cost from stitching_options

        // Cloth profit breakdown
        let totalClothUnitPrice = 0;        // sum of unitPrice * quantity for cloth items
        let totalClothCostPrice = 0;        // sum of costPrice * quantity for cloth items
        let totalClothDiscountAmount = 0;   // sum of discount for cloth items

        // Tailor map: tailorId → { name, amount, count }
        const tailorMap = {};
        // Cutter map: cutterId → { name, amount, count }
        const cutterMap = {};

        const processedBookings = [];

        for (const b of bookings) {
            const total = parseFloat(b.totalAmount) || 0;
            const advance = parseFloat(b.advanceAmount) || 0;
            const rawRemaining = parseFloat(b.remainingAmount) || 0;
            const itemCost = b.items.reduce((sum, i) => sum + (parseFloat(i.costPrice) || 0), 0);

            // Determine if bill is cleared or fully paid
            const isCleared = b.billStatus === "Clear" || b.billStatus === "Clear Bill" || b.status === "PAID" || rawRemaining <= 0 || (advance >= total && total > 0);
            const remaining = isCleared ? 0 : Math.max(0, Math.min(rawRemaining, total));
            const received = isCleared ? total : Math.max(advance, Math.max(0, total - remaining));

            processedBookings.push({
                ...b,
                advanceAmount: received,
                remainingAmount: remaining,
            });

            totalBookingAmount += total;
            totalReceived += received;
            totalPending += remaining;
            totalCost += itemCost;

            // Process each item
            for (const item of b.items) {
                const itemTotal = parseFloat(item.totalPrice) || 0;
                const qty = parseFloat(item.quantity) || 1;
                const itemDiscount = parseFloat(item.discount) || 0;

                if (!item.productId) {
                    // ── Stitching item ──
                    suitCount += Math.max(
                        0, qty - Number(item.returnedQuantity || 0)
                    );
                    stitchingRevenue += itemTotal;

                    // Gross stitching amount is itemTotal + itemDiscount
                    totalStitchingAmount += itemTotal + itemDiscount;
                    totalStitchingDiscountAmount += itemDiscount;

                    if (item.selectedOptions && item.selectedOptions.length > 0) {
                        for (const opt of item.selectedOptions) {
                            if (opt.stitchingOption) {
                                totalActualStitchingCost += (parseFloat(opt.stitchingOption.stitching_cost) || 0) * Math.max(0, qty - Number(item.returnedQuantity || 0));
                                totalActualMaterialCost += (parseFloat(opt.stitchingOption.material_cost) || 0) * Math.max(0, qty - Number(item.returnedQuantity || 0));
                            }
                        }
                    }
                } else {
                    // ── Cloth / product item ──
                    productRevenue += itemTotal;
                    totalClothUnitPrice += (parseFloat(item.unitPrice) || 0) * qty;
                    totalClothCostPrice += (parseFloat(item.costPrice) || 0) * qty;
                    totalClothDiscountAmount += itemDiscount;
                }
            }

            // Tailor breakdown
            if (b.tailor &&
                !["CANCELLED", "RETURNED"].includes(b.status)) {
                if (!tailorMap[b.tailorId]) {
                    tailorMap[b.tailorId] = { id: b.tailorId, name: b.tailor.name, amount: 0, count: 0 };
                }
                tailorMap[b.tailorId].amount += total;
                tailorMap[b.tailorId].count += 1;
            }

            // Cutter breakdown
            if (b.cutter &&
                !["CANCELLED", "RETURNED"].includes(b.status)) {
                if (!cutterMap[b.cutterId]) {
                    cutterMap[b.cutterId] = { id: b.cutterId, name: b.cutter.name, amount: 0, count: 0 };
                }
                cutterMap[b.cutterId].amount += total;
                cutterMap[b.cutterId].count += 1;
            }
        }

        // ── Stitching Profit = total stitching amount - total stitching discount amount - total material cost - total stitching cost ──
        const stitchingProfit = totalStitchingAmount -
            totalStitchingDiscountAmount -
            totalStitchingReturns -
            totalActualMaterialCost -
            totalActualStitchingCost;

        // Deduct cost price of returned items from total cost price of products
        const totalClothCostPriceNet =
            totalClothCostPrice - totalReturnedCostPrice;

        // ── Cloth Profit = total unitPrice - total discount - (total costPrice (net) + total expenses + total sale returns) ──
        const clothProfit = totalClothUnitPrice - totalClothDiscountAmount - (totalClothCostPriceNet + totalExpenses + totalSaleReturns);

        // ── Overall Shop Profit = Stitching Profit + Cloth Profit ──
        const overallShopProfit = stitchingProfit + clothProfit;

        totalCost = totalClothCostPriceNet + totalActualStitchingCost + totalActualMaterialCost;
        const totalProfit = overallShopProfit;

        // --- Payables from purchases ---
        let totalPayable = 0;
        for (const p of purchases) {
            const paid = p.payments.reduce((s, pay) => s + parseFloat(pay.amount), 0);
            const payable = parseFloat(p.totalAmount) - paid;
            if (payable > 0) totalPayable += payable;
        }

        // --- Receivables from customer balances ---
        const totalReceivables = customers.reduce((s, c) => s + parseFloat(c.balance), 0);

        // --- Branch-Wise Breakdown for multi-branch comparison ---
        const branchBreakdown = branches.map(br => {
            const brBookings = processedBookings.filter(b => b.branchId === br.id || (!b.branchId && br.id === 1));
            const brExpenses = expenses.filter(e => e.branchId === br.id || (!e.branchId && br.id === 1));

            let brBookingAmount = 0;
            let brReceived = 0;
            let brPending = 0;
            let brSuitCount = 0;
            let brStitchingAmount = 0;
            let brStitchingDiscount = 0;
            let brActualStitchingCost = 0;
            let brActualMaterialCost = 0;
            let brClothUnitPrice = 0;
            let brClothCostPrice = 0;
            let brClothDiscount = 0;

            for (const b of brBookings) {
                brBookingAmount += parseFloat(b.totalAmount) || 0;
                brReceived += parseFloat(b.advanceAmount) || 0;
                brPending += parseFloat(b.remainingAmount) || 0;

                for (const item of (b.items || [])) {
                    const itemTotal = parseFloat(item.totalPrice) || 0;
                    const qty = parseFloat(item.quantity) || 1;
                    const itemDiscount = parseFloat(item.discount) || 0;

                    if (!item.productId) {
                        brSuitCount += Math.max(
                            0, qty - Number(item.returnedQuantity || 0)
                        );
                        brStitchingAmount += itemTotal + itemDiscount;
                        brStitchingDiscount += itemDiscount;
                        for (const opt of (item.selectedOptions || [])) {
                            if (opt.stitchingOption) {
                                brActualStitchingCost += (parseFloat(opt.stitchingOption.stitching_cost) || 0) * Math.max(0, qty - Number(item.returnedQuantity || 0));
                                brActualMaterialCost += (parseFloat(opt.stitchingOption.material_cost) || 0) * Math.max(0, qty - Number(item.returnedQuantity || 0));
                            }
                        }
                    } else {
                        brClothUnitPrice += (parseFloat(item.unitPrice) || 0) * qty;
                        brClothCostPrice += (parseFloat(item.costPrice) || 0) * qty;
                        brClothDiscount += itemDiscount;
                    }
                }
            }

            const brExpensesTotal = brExpenses.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
            const brStitchingProfit = brStitchingAmount - brStitchingDiscount - brActualMaterialCost - brActualStitchingCost;
            const brReturns = saleReturns.filter(
                r => r.branchId === br.id ||
                    (!r.branchId && br.id === 1)
            );

            const brReturnValue = returnValue(brReturns, false);
            const brStitchingReturns = returnValue(brReturns, true);

            const brReturnedCost = brReturns.reduce(
                (sum, r) => sum + r.items.reduce(
                    (itemSum, item) => itemSum +
                        Number(item.quantity || 0) *
                        Number(item.costPrice ?? item.product?.costPrice ?? 0),
                    0
                ),
                0
            );

            const brClothProfit =
                brClothUnitPrice -
                brClothDiscount -
                brClothCostPrice +
                brReturnedCost -
                brExpensesTotal -
                brReturnValue;
            const brNetProfit = brStitchingProfit -
                brStitchingReturns + brClothProfit;

            return {
                branchId: br.id,
                name: br.name,
                code: br.code,
                bookingCount: brBookings.filter(
                    b => !["CANCELLED", "RETURNED"].includes(b.status)
                ).length,
                totalBookingAmount: brBookingAmount,
                totalReceived: brReceived,
                totalPending: brPending,
                suitCount: brSuitCount,
                stitchingProfit: brStitchingProfit - brStitchingReturns,
                clothProfit: brClothProfit,
                expenses: brExpensesTotal,
                saleReturns: brReturnValue,
                returnedCost: brReturnedCost,
                netProfit: brNetProfit,
            };
        });

        return NextResponse.json({
            bookings: JSON.parse(JSON.stringify(processedBookings)),
            branches,
            branchBreakdown,
            summary: {
                totalBookingAmount,
                totalReceived,
                totalPending,
                totalCost,
                totalProfit,
                totalPayable,
                totalReceivables,
                bookingCount: bookings.filter(
                    b => !["CANCELLED", "RETURNED"].includes(b.status)
                ).length,
                suitCount,
                stitchingRevenue: stitchingRevenue - totalStitchingReturns,
                productRevenue: productRevenue - totalSaleReturns,
                // Stitching profit breakdown
                totalStitchingCostCharged: totalStitchingAmount,
                totalStitchingDiscountAmount,
                totalActualStitchingCost,
                totalActualMaterialCost,
                stitchingProfit,
                // Cloth profit breakdown
                totalClothUnitPrice,
                totalClothCostPrice: totalClothCostPriceNet,
                totalClothDiscountAmount,
                totalExpenses,
                totalSaleReturns,
                totalStitchingReturns,
                clothProfit,
                // Overall shop profit
                overallShopProfit,
            },
            tailorBreakdown: Object.values(tailorMap).sort((a, b) => b.amount - a.amount),
            cutterBreakdown: Object.values(cutterMap).sort((a, b) => b.amount - a.amount),
        });
    } catch (error) {
        console.error("Analytics error:", error);
        return NextResponse.json({ error: "Failed to fetch analytics: " + error.message }, { status: 500 });
    }
}
