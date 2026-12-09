import { canViewSaleReturns } from "@/lib/saleReturnPermissions";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { scopeBranchParam } from "@/lib/branchScope";

// GET - Retrieve all sale returns
export async function GET(req) {
    try {
        const { searchParams } = new URL(req.url);
        const session = await getServerSession(authOptions);

        if (!canViewSaleReturns(session)) {
            return NextResponse.json(
                { error: "Sale return viewing permission denied" },
                { status: session?.user ? 403 : 401 }
            );
        }


        if (!session?.user) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 }
            );
        }

        const branchId = scopeBranchParam(
            session, searchParams.get("branchId")
        );

        const where = {};
        if (branchId && branchId !== "ALL") {
            where.branchId = parseInt(branchId);
        }

        const returns = await prisma.sale_return.findMany({
            where,
            include: {
                customer: { select: { id: true, name: true, phone: true, address: true, fatherName: true, measurementNo: true } },
                bank: { select: { id: true, name: true } },
                branch: { select: { id: true, name: true, code: true, slogan: true, phone: true, address: true, logo: true } },
                items: {
                    include: {
                        product: { select: { id: true, name: true, sku: true } }
                    }
                }
            },
            orderBy: { returnDate: "desc" }
        });
        return NextResponse.json(returns);
    } catch (error) {
        console.error("Failed to fetch sale returns:", error);
        return NextResponse.json({ error: "Failed to fetch sale returns: " + error.message }, { status: 500 });
    }
}

// Legacy return creation is disabled.
export async function POST() {
    return NextResponse.json(
        {
            error: "Please select the original booking and use the linked sale return form."
        },
        { status: 405 }
    );
}
