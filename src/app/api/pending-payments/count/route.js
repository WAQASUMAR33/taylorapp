import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
    try {
        const session = await getServerSession(authOptions);

        if (!session?.user) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 }
            );
        }

        const role = String(
            session.user.role || ""
        ).trim().toUpperCase();

        if (!["ADMIN", "CASHIER"].includes(role)) {
            return NextResponse.json(
                { error: "Forbidden" },
                { status: 403 }
            );
        }

        const where = { status: "PENDING" };

        if (role === "CASHIER") {
            const branchId = Number(session.user.branchId);

            if (!Number.isInteger(branchId) || branchId <= 0) {
                return NextResponse.json(
                    { error: "Branch required" },
                    { status: 403 }
                );
            }

            where.branchId = branchId;
        }

        const branches = await prisma.branch.findMany({
            where: {
                isActive: true,
                ...(role === "CASHIER"
                    ? { id: where.branchId }
                    : {})
            },
            select: { id: true }
        });

        where.branchId = {
            in: branches.map(branch => branch.id)
        };

        const count = await prisma.pendingpayment.count({
            where
        });

        return NextResponse.json(
            { count },
            {
                headers: {
                    "Cache-Control": "private, no-store"
                }
            }
        );
    } catch (error) {
        console.error("Approval count failed:", error);

        return NextResponse.json(
            { error: "Could not load approval count" },
            { status: 500 }
        );
    }
}
