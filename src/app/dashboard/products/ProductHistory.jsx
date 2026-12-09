"use client";

import { useState, useEffect } from "react";
import {
    Box,
    Typography,
    Button,
    Chip,
    Alert,
    CircularProgress,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    TablePagination,
    TextField,
    MenuItem
} from "@mui/material";
import { History, RefreshCw } from "lucide-react";

const labels = {
    BOOKING_SALE: "Sale",
    SALE_RETURN: "Sale Return",
    TRANSFER_IN: "Transfer In",
    TRANSFER_OUT: "Transfer Out",
    INITIAL_STOCK: "Initial Stock",
    MANUAL_ADJUSTMENT: "Stock Adjustment",
    GLOBAL_ADJUSTMENT: "Global Stock Adjustment",
    PURCHASE: "Purchase",
    PURCHASE_REVERSAL: "Purchase Reversal",
    BOOKING_EDIT: "Booking Modification",
    BOOKING_EDIT_REVERSAL: "Booking Stock Restored",
    OTHER: "Stock Movement"
};

function quantity(value) {
    if (value === null || value === undefined) return "—";
    return Number(value).toLocaleString("en-US", {
        maximumFractionDigits: 2
    });
}

function formatDate(value) {
    return new Date(value).toLocaleString("en-GB", {
        timeZone: "Asia/Karachi",
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
    });
}

export default function ProductHistory({
    product,
    branches,
    isAdmin,
    selectedBranchId
}) {
    const [branchId, setBranchId] = useState(
        selectedBranchId || "ALL"
    );
    const [page, setPage] = useState(0);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [refresh, setRefresh] = useState(0);

    useEffect(() => {
        const controller = new AbortController();

        async function load() {
            setLoading(true);
            setError("");

            try {
                const params = new URLSearchParams({
                    page: String(page),
                    branchId: String(branchId)
                });

                const response = await fetch(
                    `/api/products/${product.id}/history?${params}`,
                    {
                        signal: controller.signal,
                        cache: "no-store"
                    }
                );

                const result = await response.json();

                if (!response.ok) {
                    throw new Error(
                        result.error || "Unable to load history"
                    );
                }

                if (!controller.signal.aborted) {
                    setData(result);
                }
            } catch (err) {
                if (!controller.signal.aborted) {
                    setError(err.message);
                    setData(null);
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }

        load();

        return () => controller.abort();
    }, [product.id, page, branchId, refresh]);

    return (
        <Box sx={{
            p: 2,
            border: "1px solid",
            borderColor: "divider",
            borderRadius: 2,
            bgcolor: "background.paper"
        }}>
            <Box sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: 2,
                mb: 2
            }}>
                <Box>
                    <Typography
                        fontWeight={700}
                        sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 1
                        }}
                    >
                        <History size={19} />
                        {product.name} — Stock History
                    </Typography>

                    <Typography
                        variant="caption"
                        color="text.secondary"
                    >
                        Product code: {product.sku}
                        {" · "}
                        {data?.total ?? 0} movements
                    </Typography>
                </Box>

                <Box sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1
                }}>
                    {isAdmin && (
                        <TextField
                            select
                            size="small"
                            label="Branch"
                            value={branchId}
                            onChange={e => {
                                setBranchId(e.target.value);
                                setPage(0);
                            }}
                            sx={{ minWidth: 170 }}
                        >
                            <MenuItem value="ALL">
                                All Branches
                            </MenuItem>

                            {branches.map(branch => (
                                <MenuItem
                                    key={branch.id}
                                    value={String(branch.id)}
                                >
                                    {branch.name}
                                </MenuItem>
                            ))}
                        </TextField>
                    )}

                    <Button
                        size="small"
                        variant="outlined"
                        disabled={loading}
                        startIcon={<RefreshCw size={15} />}
                        onClick={() => setRefresh(v => v + 1)}
                        sx={{ textTransform: "none" }}
                    >
                        Refresh
                    </Button>
                </Box>
            </Box>

            {error ? (
                <Alert severity="error">{error}</Alert>
            ) : loading ? (
                <Box sx={{
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    gap: 1.5,
                    py: 4
                }}>
                    <CircularProgress size={22} />
                    <Typography color="text.secondary">
                        Loading product history...
                    </Typography>
                </Box>
            ) : !data?.movements?.length ? (
                <Typography
                    color="text.secondary"
                    align="center"
                    sx={{ py: 4 }}
                >
                    No stock history found for this product.
                </Typography>
            ) : (
                <>
                    <TableContainer>
                        <Table size="small" sx={{ minWidth: 950 }}>
                            <TableHead>
                                <TableRow sx={{
                                    bgcolor: "action.hover"
                                }}>
                                    {[
                                        "Date / Branch",
                                        "Activity",
                                        "Customer",
                                        "Description",
                                        "Previous",
                                        "Change",
                                        "Remaining",
                                        "Performed By"
                                    ].map(label => (
                                        <TableCell
                                            key={label}
                                            sx={{ fontWeight: 700 }}
                                        >
                                            {label}
                                        </TableCell>
                                    ))}
                                </TableRow>
                            </TableHead>

                            <TableBody>
                                {data.movements.map(row => {
                                    const incoming = row.type === "IN";
                                    const customer = row.customer;

                                    return (
                                        <TableRow
                                            key={row.id}
                                            hover
                                            sx={{
                                                "& td": {
                                                    verticalAlign: "top",
                                                    py: 1.5
                                                }
                                            }}
                                        >
                                            <TableCell sx={{
                                                minWidth: 130
                                            }}>
                                                <Typography variant="body2">
                                                    {formatDate(row.date)}
                                                </Typography>

                                                <Chip
                                                    size="small"
                                                    variant="outlined"
                                                    label={
                                                        row.branchName ||
                                                        "Global Stock"
                                                    }
                                                    sx={{ mt: 0.5 }}
                                                />
                                            </TableCell>

                                            <TableCell>
                                                <Chip
                                                    size="small"
                                                    color={
                                                        incoming
                                                            ? "success"
                                                            : "error"
                                                    }
                                                    variant="outlined"
                                                    label={
                                                        labels[row.reason] ||
                                                        "Stock Movement"
                                                    }
                                                />
                                            </TableCell>

                                            <TableCell sx={{
                                                minWidth: 180,
                                                maxWidth: 250
                                            }}>
                                                {customer ? (
                                                    <>
                                                        <Typography
                                                            variant="body2"
                                                            fontWeight={700}
                                                        >
                                                            {customer.name}
                                                        </Typography>

                                                        {customer.fatherName && (
                                                            <Typography
                                                                variant="caption"
                                                                display="block"
                                                                color="text.secondary"
                                                            >
                                                                S/O {customer.fatherName}
                                                            </Typography>
                                                        )}

                                                        <Chip
                                                            size="small"
                                                            label={
                                                                `M# ${customer.measurementNo || "—"}`
                                                            }
                                                            sx={{
                                                                bgcolor: "#e0e7ff",
                                                                color: "#4338ca",
                                                                fontWeight: 700,
                                                                height: 21,
                                                                mt: 0.5
                                                            }}
                                                        />

                                                        {customer.address && (
                                                            <Typography
                                                                variant="caption"
                                                                display="block"
                                                                color="text.secondary"
                                                                sx={{
                                                                    mt: 0.5,
                                                                    overflowWrap: "anywhere"
                                                                }}
                                                            >
                                                                {customer.address}
                                                            </Typography>
                                                        )}
                                                    </>
                                                ) : "—"}
                                            </TableCell>

                                            <TableCell sx={{
                                                minWidth: 180,
                                                maxWidth: 260
                                            }}>
                                                <Typography
                                                    variant="body2"
                                                    sx={{
                                                        overflowWrap: "anywhere"
                                                    }}
                                                >
                                                    {row.description || "—"}
                                                </Typography>

                                                {row.stockTransferId && (
                                                    <Typography
                                                        variant="caption"
                                                        color="text.secondary"
                                                    >
                                                        Transfer #{row.stockTransferId}
                                                    </Typography>
                                                )}
                                            </TableCell>

                                            <TableCell>
                                                {quantity(row.previousQuantity)}
                                            </TableCell>

                                            <TableCell>
                                                <Typography
                                                    fontWeight={700}
                                                    variant="body2"
                                                    color={
                                                        incoming
                                                            ? "success.main"
                                                            : "error.main"
                                                    }
                                                >
                                                    {incoming ? "+" : "−"}
                                                    {quantity(row.quantity)}
                                                </Typography>
                                            </TableCell>

                                            <TableCell>
                                                <Typography
                                                    variant="body2"
                                                    fontWeight={700}
                                                >
                                                    {quantity(row.remainingQuantity)}
                                                </Typography>

                                                <Typography
                                                    variant="caption"
                                                    fontWeight={700}
                                                    sx={{
                                                        display: "block",
                                                        color: row.quantityScope === "GLOBAL"
                                                            ? "text.secondary"
                                                            : "#4338ca"
                                                    }}
                                                >
                                                    {row.quantityScope === "GLOBAL"
                                                        ? "Global"
                                                        : row.branchCode || row.branchName || "Branch"}
                                                </Typography>
                                            </TableCell>

                                            <TableCell>
                                                <Typography variant="body2">
                                                    {row.performedBy || "—"}
                                                </Typography>
                                            </TableCell>
                                        </TableRow>
                                    );
                                })}
                            </TableBody>
                        </Table>
                    </TableContainer>

                    <TablePagination
                        component="div"
                        count={data.total}
                        page={page}
                        rowsPerPage={25}
                        rowsPerPageOptions={[25]}
                        onPageChange={(_, nextPage) => {
                            setPage(nextPage);
                        }}
                    />
                </>
            )}

            <Typography
                variant="caption"
                color="text.secondary"
                display="block"
                sx={{ mt: 1 }}
            >
                Historical quantities marked — were not recorded
                at the time of the transaction.
            </Typography>
        </Box>
    );
}
