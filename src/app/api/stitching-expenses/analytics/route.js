import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { checkPermission } from "@/lib/permissions";
import { scopeBranchParam } from "@/lib/branchScope";
import prisma from "@/lib/prisma";
import { calculateReceivingSummary } from "@/lib/receivingBreakdown";
import { rosterMap } from "@/app/dashboard/analytics-v2/guide.mjs";
import { loadProfitReport } from "@/app/dashboard/analytics-v2/report.mjs";
import { summarize } from "@/app/dashboard/analytics-v2/totals.mjs";

export const dynamic = "force-dynamic";

export async function GET(req) {
    const fail = (error, status) => NextResponse.json({ error }, { status });
    try {
        const session = await getServerSession(authOptions);
        const id = Number(session?.user?.id);
        if (!Number.isSafeInteger(id) || id < 1) return fail("Sign in required", 401);
        const user = await prisma.user.findUnique({
            where: { id }, select: { isActive: true, role: true, permissions: true, branchId: true }
        });
        if (!user?.isActive || !(checkPermission(user, "stitching-expenses", "view") ||
            checkPermission(user, "stitching", "view"))) return fail("Access denied", 403);

        const params = new URL(req.url).searchParams;
        const from = params.get("dateFrom"), to = params.get("dateTo");
        const valid = s => !s || (/^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s)) &&
            new Date(s).toISOString().slice(0, 10) === s);
        if (!valid(from) || !valid(to) || (from && to && from > to)) return fail("Invalid dates", 400);
        const scoped = scopeBranchParam({ user }, params.get("branchId"));
        const branchId = !scoped || scoped === "ALL" ? null : Number(scoped);
        if (branchId !== null && (!Number.isSafeInteger(branchId) || branchId <= 0)) return fail("Invalid branch", 400);

        const { data, branches } = await loadProfitReport(prisma, rosterMap, calculateReceivingSummary);
        const branch = branches.find(b => b.id === branchId);
        if (branchId !== null && !branch) return fail("Unknown branch", 400);
        const z = summarize(data, branch ? branch.code || ("#" + branch.id) : "", from || "0001-01-01", to || "9999-12-31");
        const where = branchId ? { branchId } : {};
        if (from || to) {
            where.date = {};
            if (from) where.date.gte = new Date(from + "T00:00:00.000Z");
            if (to) where.date.lte = new Date(to + "T23:59:59.999Z");
        }
        const expenses = await prisma.stitchingExpense.findMany({ where, select: { amount: true } });
        const cost = expenses.reduce((sum, e) => sum + Math.round(Number(e.amount) * 100), 0);
        const unavailable = z.events.length > 0 && !z.valid.length;
        return NextResponse.json({
            totalStitchingAmount: z.tailorSales / 100,
            totalStitchingExpenses: cost / 100,
            totalStitchingProfit: unavailable ? null : z.sp / 100,
            profit: unavailable ? null : (z.sp - cost) / 100,
            partial: z.partial
        }, { headers: { "Cache-Control": "private, no-store" } });
    } catch {
        return fail("Unable to calculate stitching totals", 500);
    }
}
