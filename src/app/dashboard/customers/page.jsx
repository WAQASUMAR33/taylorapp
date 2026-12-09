import prisma from "@/lib/prisma";
import CustomerManagementClient from "./CustomerManagementClient";
import { Box, Typography } from "@mui/material";
import { Users } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata = {
    title: "Customer Management - GRACE TAILORS",
};

export default async function CustomersPage() {
    const where = {
        AND: [
            {
                OR: [
                    { accountCategory: null },
                    {
                        accountCategory: {
                            name: {
                                not: { contains: "cutter" }
                            }
                        }
                    }
                ]
            },
            {
                OR: [
                    { accountCategory: null },
                    {
                        accountCategory: {
                            name: {
                                not: { contains: "tailor" }
                            }
                        }
                    }
                ]
            }
        ]
    };

    // Customers list is shared across all branches for all user roles

    const [customers, totalCount, accountCategories, maxMeasResult] = await Promise.all([
        prisma.customer.findMany({
            where,
            include: {
                accountCategory: true
            },
            orderBy: { createdAt: "desc" },
            take: 50,
        }),
        prisma.customer.count({ where }),
        prisma.accountCategory.findMany({
            include: {
                _count: {
                    select: { customers: true }
                }
            },
            orderBy: { name: "asc" },
        }),
        prisma.$queryRawUnsafe(`
            SELECT MAX(CAST(c.measurementNo AS UNSIGNED)) AS maxNo 
            FROM customer c
            LEFT JOIN accountcategory ac ON c.accountCategoryId = ac.id
            WHERE c.measurementNo IS NOT NULL 
              AND c.measurementNo REGEXP '^[0-9]+$' 
              AND CAST(c.measurementNo AS UNSIGNED) < 1000000000
              AND (ac.name IS NULL OR (LOWER(ac.name) NOT LIKE '%tailor%' AND LOWER(ac.name) NOT LIKE '%cutter%'))
        `)
    ]);

    const maxMeasurementNo = maxMeasResult[0]?.maxNo != null ? Number(maxMeasResult[0].maxNo) : 0;

    const branchBalances = await prisma.customerbranchbalance.findMany({
        where: {
            customerId: { in: customers.map(c => c.id) }
        }
    });

    const legacyBalances = await prisma.customerbalancelegacy.findMany({
            where: {
                customerId: { in: customers.map(c => c.id) }
            }
        });

        const legacyMap = new Map(
            legacyBalances.map(row => [
                row.customerId,
                row.unassignedBalance.plus(row.ledgerDifference).toString()
            ])
        );

        const balanceMap = new Map();

    for (const row of branchBalances) {
        if (!balanceMap.has(row.customerId)) {
            balanceMap.set(row.customerId, {});
        }

        balanceMap.get(row.customerId)[row.branchId] = {
            balance: row.balance.toString(),
            openingBalance: row.openingBalanceKnown
                ? row.openingBalance.toString()
                : null,
            openingBalanceKnown: row.openingBalanceKnown
        };
    }

    // Serialize decimals and dates
    const serializedCustomers = customers.map(customer => ({
        ...customer,
        unidentifiedBalance: legacyMap.get(customer.id) || "0",
        branchBalances: balanceMap.get(customer.id) || {},
        balance: customer.balance ? parseFloat(customer.balance.toString()) : 0,
        createdAt: customer.createdAt.toISOString(),
        updatedAt: customer.updatedAt.toISOString(),
    }));

    const serializedCategories = accountCategories.map(cat => ({
        ...cat,
        createdAt: cat.createdAt.toISOString(),
        updatedAt: cat.updatedAt.toISOString(),
    }));

    return (
        <Box sx={{ width: '100%' }}>
            <Box sx={{
                py: 3,
                px: 3,
                mb: 3,
                bgcolor: 'background.paper',
                borderBottom: 1,
                borderColor: 'divider',
                borderRadius: 2,
                boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.1), 0 1px 2px 0 rgba(0, 0, 0, 0.06)'
            }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                     <Box sx={{
                        p: 1.5,
                        bgcolor: 'primary.light',
                        borderRadius: 3,
                        color: 'primary.main',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                    }}>
                        <Users size={28} />
                    </Box>
                    <Box sx={{ flexGrow: 1 }}>
                        <Typography variant="h4" fontWeight="bold" color="text.primary">
                            Customer Management
                        </Typography>
                        <Typography variant="body1" color="text.secondary" sx={{ mt: 0.5 }}>
                            Manage your customer database and records.
                        </Typography>
                    </Box>
                </Box>
            </Box>

            <CustomerManagementClient
                initialCustomers={serializedCustomers}
                initialTotalCount={totalCount}
                initialMaxMeasurementNo={maxMeasurementNo}
                accountCategories={serializedCategories}
            />
        </Box>
    );
}
