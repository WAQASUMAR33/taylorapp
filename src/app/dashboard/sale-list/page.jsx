import prisma from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getScopedBranchId, filterBranches } from "@/lib/branchScope";
import SaleListClient from "./SaleListClient";
import { Box, Typography } from "@mui/material";
import { ClipboardList } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata = {
    title: "Sale History | GRACE TAILORS",
    description: "View all product sales from bookings.",
};

export default async function SaleListPage() {
    const session = await getServerSession(authOptions);
    const bid = getScopedBranchId(session);
    const [bookings, allBranches] = await Promise.all([
        prisma.booking.findMany({
            where: {
                isConfirmed: true,
                items: { some: { productId: { not: null } } },
                ...(bid !== null ? { branchId: bid } : {})
            },
            select: {
                id:true, bookingNumber:true, bookingDate:true, customerId:true, branchId:true, notes:true,
                customer: { select: { id: true, name: true, phone: true, address: true } },
                branch: { select: { id: true, name: true, code: true } },
                items: {
                    where: { productId: { not: null } },
                    select: {
                        id:true, quantity:true, unitPrice:true, discount:true, totalPrice:true,
                        product: { select: { id: true, name: true, sku: true } }
                    }
                }
            },
            orderBy: { bookingDate: "desc" },
        }),
        prisma.branch.findMany({
            where: { isActive: true },
            select: { id: true, name: true, code: true, phone: true, address: true, slogan: true, logo: true, notes: true },
            orderBy: { name: "asc" }
        })
    ]);

    // Transform bookings into the bill-shaped records the client expects
    const bills = bookings.map((b) => {
        const items = b.items.map((i) => ({
            id: i.id,
            quantity: parseFloat(i.quantity.toString()),
            unitPrice: parseFloat(i.unitPrice.toString()),
            discount: parseFloat((i.discount || 0).toString()),
            total: parseFloat(i.totalPrice.toString()),
            product: i.product,
        }));

        const subtotal = items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
        const discount = items.reduce((s, i) => s + i.discount, 0);
        const total = items.reduce((s, i) => s + i.total, 0);

        return {
            id: b.id,
            billNumber: b.bookingNumber || `BK-${b.id}`,
            createdAt: b.bookingDate,
            customerId: b.customerId,
            customer: b.customer,
            branchId: b.branchId,
            branch: b.branch,
            items,
            subtotal,
            discount,
            total,
            notes: b.notes || null,
        };
    });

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
                    <Box sx={{ p: 1.5, bgcolor: "primary.light", borderRadius: 3, color: "primary.main", display: "flex", alignItems: "center" }}>
                        <ClipboardList size={28} />
                    </Box>
                    <Box>
                        <Typography variant="h4" fontWeight="bold" color="text.primary">Sale History</Typography>
                        <Typography variant="body1" color="text.secondary" sx={{ mt: 0.5 }}>
                            Product sales from bookings — revenue stats and date-range filters.
                        </Typography>
                    </Box>
                </Box>
            </Box>

            <SaleListClient initialBills={bills} branches={filterBranches(session, allBranches)} />
        </Box>
    );
}
