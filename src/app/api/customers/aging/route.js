import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { isAdminSession } from "@/lib/branchScope";
import { getCustomerBalanceAging } from "@/lib/customerBalanceAging.mjs";
import { phoneSearchConditions } from "@/lib/customerPhoneSearch.mjs";

export const dynamic = "force-dynamic";

export async function GET(req) {
    try {
        const session = await getServerSession(authOptions);

        if (!session?.user?.id) {
            return NextResponse.json(
                { error: "Authentication required" },
                { status: 401 }
            );
        }

        if (!isAdminSession(session)) {
            return NextResponse.json(
                { error: "Access denied" },
                { status: 403 }
            );
        }

        const params = new URL(req.url).searchParams;

        const page = Number(params.get("page") || 1);
        const limit = Number(params.get("limit") || 50);
        const ageFilter = params.get("age") || "ALL";
        const sort = params.get("sort") || "OLDEST";
        const search = (params.get("search") || "").trim();
        const customerId = params.get("customerId");
        const branch = params.get("branchId") || "ALL";

        if (
            !Number.isSafeInteger(page) ||
            page < 1 || page > 100000 ||
            ![25, 50, 100].includes(limit) ||
            !["ALL", "REVIEW", "30", "60", "90",
              "180", "365"].includes(ageFilter) ||
            !["OLDEST", "NEWEST", "HIGHEST",
              "LOWEST"].includes(sort) ||
            !["ALL", "1", "2"].includes(branch) ||
            search.length > 200 ||
            (customerId !== null &&
                (!Number.isSafeInteger(Number(customerId)) ||
                 Number(customerId) <= 0))
        ) {
            return NextResponse.json(
                { error: "Invalid report parameters" },
                { status: 400 }
            );
        }

        const where = {
            accountCategoryId: 364
        };

        if (branch === "ALL") {
            where.balance = { gt: 0 };
        }

        if (customerId !== null) {
            where.id = Number(customerId);
        }

        if (search) {
            where.OR = [
                { name: { contains: search } },
                { fatherName: { contains: search } },
                { measurementNo: { contains: search } },
                { address: { contains: search } },
                ...phoneSearchConditions(search)
            ];
        }

        const result = await prisma.$transaction(
            async tx => {
                if (branch !== "ALL") {
                    const branchCustomers =
                        await tx.customerbranchbalance.findMany({
                            where: {
                                branchId: Number(branch),
                                balance: { gt: 0 },
                                ...(customerId !== null
                                    ? { customerId: Number(customerId) }
                                    : {})
                            },
                            select: { customerId: true }
                        });

                    where.id = {
                        in: branchCustomers.map(
                            row => row.customerId
                        )
                    };
                }

                const customers = await tx.customer.findMany({
                    where,
                    select: {
                        id: true,
                        name: true,
                        fatherName: true,
                        measurementNo: true,
                        address: true,
                        phone: true,
                        balance: true,
                        accountCategoryId: true
                    }
                });

                const aging = await getCustomerBalanceAging(
                    tx, customers
                );

                const rows = customers.map(customer => {
                    const result = aging.get(customer.id);

                    const selected = branch === "ALL"
                        ? result
                        : result?.branchAging?.[branch];

                    if (!selected) {
                        throw new Error(
                            "Missing customer aging result"
                        );
                    }

                    return {
                        ...customer,
                        combinedBalance: Number(customer.balance),
                        ...result,
                        ...selected,
                        branchId: branch
                    };
                }).filter(row => row.balance > 0);

                const reviewCount = rows.filter(
                    row => row.status === "REVIEW"
                ).length;

                const filtered = rows.filter(row => {
                    if (ageFilter === "ALL") return true;

                    if (ageFilter === "REVIEW") {
                        return row.status === "REVIEW";
                    }

                    return row.ageDays !== null &&
                        row.ageDays > Number(ageFilter);
                });

                filtered.sort((a, b) => {
                    if (sort === "HIGHEST") {
                        return b.balance - a.balance ||
                            a.id - b.id;
                    }

                    if (sort === "LOWEST") {
                        return a.balance - b.balance ||
                            a.id - b.id;
                    }

                    if (
                        a.ageDays === null &&
                        b.ageDays === null
                    ) {
                        return b.balance - a.balance ||
                            a.id - b.id;
                    }

                    if (a.ageDays === null) return 1;
                    if (b.ageDays === null) return -1;

                    return (
                        sort === "OLDEST"
                            ? b.ageDays - a.ageDays
                            : a.ageDays - b.ageDays
                    ) || a.id - b.id;
                });

                const totalCents = filtered.reduce(
                    (sum, row) => sum +
                        Math.round(row.balance * 100),
                    0
                );

                const skip = (page - 1) * limit;

                return {
                    customers: filtered.slice(
                        skip, skip + limit
                    ),
                    totalCount: filtered.length,
                    totalOutstanding: totalCents / 100,
                    reviewCount,
                    calculatedCount:
                        rows.length - reviewCount,
                    branchId: branch,
                    page,
                    limit
                };
            },
            {
                isolationLevel: "RepeatableRead",
                timeout: 60000
            }
        );

        return NextResponse.json(result, {
            headers: {
                "Cache-Control": "private, no-store"
            }
        });

    } catch (error) {
        console.error("Balance aging error:", error);

        return NextResponse.json(
            { error: "Failed to calculate balance aging" },
            { status: 500 }
        );
    }
}
