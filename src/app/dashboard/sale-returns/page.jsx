import { canViewSaleReturns } from "@/lib/saleReturnPermissions";
import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getScopedBranchId, filterBranches } from "@/lib/branchScope";
import SaleReturnsClient from "./SaleReturnsClient";
import { Box, Typography } from "@mui/material";
import { RotateCcw } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata = {
    title: "Sale Returns | GRACE TAILORS",
    description: "Manage product returns, update stock, and balance customer accounts.",
};

export default async function SaleReturnsPage() {
    const session = await getServerSession(authOptions);

    if (!canViewSaleReturns(session)) {
        return (
            <Box sx={{ p: 3 }}>
                <Typography color="error">
                    You do not have permission to view sale returns.
                </Typography>
            </Box>
        );
    }

    const bid = getScopedBranchId(session);
    const [returns, customers, products, banks, allBranches] = await Promise.all([
        prisma.sale_return.findMany({
            where: bid !== null ? { branchId: bid } : undefined,
            include: {
                customer: { select: { id: true, name: true, phone: true, address: true, fatherName: true, measurementNo: true } },
                bank: { select: { id: true, name: true } },
                branch: { select: { id: true, name: true, code: true, slogan: true, phone: true, address: true, logo: true, notes: true } },
                items: {
                    include: {
                        product: { select: { id: true, name: true, sku: true } }
                    }
                }
            },
            orderBy: { returnDate: "desc" }
        }),
        prisma.customer.findMany({
            select: { id: true, name: true, phone: true, address: true, fatherName: true, measurementNo: true },
            orderBy: { name: "asc" }
        }),
        prisma.product.findMany({
            select: { id: true, name: true, sku: true, unitPrice: true },
            orderBy: { name: "asc" }
        }),
        prisma.bank.findMany({
            where: { isActive: true },
            select: { id: true, name: true },
            orderBy: { name: "asc" }
        }),
        prisma.branch.findMany({
            where: { isActive: true },
            select: { id: true, name: true, code: true, phone: true, address: true, slogan: true, logo: true, notes: true },
            orderBy: { name: "asc" }
        })
    ]);

    // Serialize Decimals to string/number
    const serializedReturns = returns.map(r => ({
        ...r,
        totalAmount: parseFloat(r.totalAmount.toString()),
        cashRefundAmount: r.cashRefundAmount == null
            ? null : Number(r.cashRefundAmount),
        items: r.items.map(item => ({
            ...item,
            quantity: parseFloat(item.quantity.toString()),
            unitPrice: parseFloat(item.unitPrice.toString()),
            totalPrice: parseFloat(item.totalPrice.toString()),
            costPrice: item.costPrice == null
                ? null : Number(item.costPrice)
        }))
    }));

    const serializedProducts = products.map(p => ({
        ...p,
        unitPrice: p.unitPrice ? parseFloat(p.unitPrice.toString()) : 0
    }));

    return (
        <Box sx={{ width: "100%" }}>
            <Box sx={{
                py: 3, px: 3, mb: 3,
                bgcolor: "background.paper",
                borderBottom: 1, borderColor: "divider",
                borderRadius: 2,
                boxShadow: "0 1px 3px 0 rgba(0,0,0,0.1)",
            }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                    <Box sx={{ p: 1.5, bgcolor: "warning.light", borderRadius: 3, color: "warning.main", display: "flex", alignItems: "center" }}>
                        <RotateCcw size={28} />
                    </Box>
                    <Box>
                        <Typography variant="h4" fontWeight="bold" color="text.primary">Product Sale Returns</Typography>
                        <Typography variant="body1" color="text.secondary" sx={{ mt: 0.5 }}>
                            Process customer product returns, auto-increment stock quantities, and record ledger offsets.
                        </Typography>
                    </Box>
                </Box>
            </Box>

            <SaleReturnsClient 
                initialReturns={serializedReturns} 
                customers={customers} 
                products={serializedProducts} 
                banks={banks} 
                branches={filterBranches(session, allBranches)}
            />
        </Box>
    );
}
