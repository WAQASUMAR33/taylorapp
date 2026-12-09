import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import ApprovalPinGate from "./ApprovalPinGate";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";

export const metadata = {
    title: "Cashier Approvals | GRACE TAILORS",
    description: "Review and approve customer payments submitted by staff."
};

export default async function CashierApprovalsPage() {
    const session = await getServerSession(authOptions);
    const role = String(session?.user?.role || "").trim().toUpperCase();
    if (!session?.user) redirect("/login");
    if (role !== "CASHIER" && role !== "ADMIN") {
        redirect("/dashboard");
    }
    const branches = role === "ADMIN"
        ? await prisma.branch.findMany({
            where: { isActive: true },
            select: { id: true, name: true },
            orderBy: { name: "asc" }
        })
        : [];

    return (
        <ApprovalPinGate
            initialBranchId={session.user.branchId || ""}
            branches={branches}
        />
    );
}
