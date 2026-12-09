"use client";

import { useEffect, useState } from "react";
import {
    Dialog, DialogTitle, DialogContent,
    DialogActions, Button, Box, Stack,
    Typography, TextField, MenuItem,
    Table, TableHead, TableBody, TableRow,
    TableCell, TableContainer, TablePagination,
    Chip, Alert, LinearProgress, Tooltip
} from "@mui/material";

const money = value => Number(value || 0).toLocaleString(
    "en-PK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }
);

export default function BalanceAging({ open, onClose }) {
    const [branch, setBranch] = useState("ALL");
    const [age, setAge] = useState("ALL");
    const [sort, setSort] = useState("OLDEST");
    const [search, setSearch] = useState("");
    const [page, setPage] = useState(0);
    const [limit, setLimit] = useState(50);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [refresh, setRefresh] = useState(0);

    useEffect(() => {
        if (!open) return;

        const controller = new AbortController();

        setLoading(true);
        setError("");
        setData(null);

        const timer = setTimeout(async () => {
            try {
                const params = new URLSearchParams({
                    branchId: branch,
                    age,
                    sort,
                    search,
                    page: String(page + 1),
                    limit: String(limit)
                });

                const response = await fetch(
                    `/api/customers/aging?${params}`,
                    {
                        cache: "no-store",
                        signal: controller.signal
                    }
                );

                const result = await response.json();

                if (!response.ok) {
                    throw new Error(
                        result.error || "Unable to load report"
                    );
                }

                if (!controller.signal.aborted) {
                    setData(result);
                }
            } catch (err) {
                if (!controller.signal.aborted) {
                    setError(err.message);
                }
            } finally {
                if (!controller.signal.aborted) {
                    setLoading(false);
                }
            }
        }, 350);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [open, branch, age, sort, search, page, limit, refresh]);

    const changeFilter = setter => event => {
        setter(event.target.value);
        setPage(0);
    };

    return (
        <Dialog
            open={open}
            onClose={onClose}
            fullWidth
            maxWidth="xl"
        >
            <DialogTitle sx={{ fontWeight: 700 }}>
                Customer Balance Aging
            </DialogTitle>

            <DialogContent dividers>
                <Stack
                    direction={{ xs: "column", md: "row" }}
                    spacing={2}
                    sx={{ mb: 2, pt: 1 }}
                >
                    <TextField
                        size="small"
                        label="Search Customer"
                        placeholder="Name, M#, phone, address"
                        value={search}
                        onChange={changeFilter(setSearch)}
                        sx={{ flex: 1 }}
                    />

                    <TextField
                        select
                        size="small"
                        label="Branch"
                        value={branch}
                        onChange={changeFilter(setBranch)}
                        sx={{ minWidth: 160 }}
                    >
                        <MenuItem value="ALL">
                            All Branches
                        </MenuItem>
                        <MenuItem value="1">
                            GR - Dinga
                        </MenuItem>
                        <MenuItem value="2">
                            GC - Kharian
                        </MenuItem>
                    </TextField>

                    <TextField
                        select
                        size="small"
                        label="Balance Age"
                        value={age}
                        onChange={changeFilter(setAge)}
                        sx={{ minWidth: 190 }}
                    >
                        <MenuItem value="ALL">
                            All Outstanding
                        </MenuItem>

                        {[30, 60, 90, 180, 365].map(days => (
                            <MenuItem
                                key={days}
                                value={String(days)}
                            >
                                Older than {days} days
                            </MenuItem>
                        ))}

                        <MenuItem value="REVIEW">
                            Requires Verification
                        </MenuItem>
                    </TextField>

                    <TextField
                        select
                        size="small"
                        label="Sort By"
                        value={sort}
                        onChange={changeFilter(setSort)}
                        sx={{ minWidth: 190 }}
                    >
                        <MenuItem value="OLDEST">
                            Oldest Balance First
                        </MenuItem>
                        <MenuItem value="NEWEST">
                            Newest Balance First
                        </MenuItem>
                        <MenuItem value="HIGHEST">
                            Highest Balance First
                        </MenuItem>
                        <MenuItem value="LOWEST">
                            Lowest Balance First
                        </MenuItem>
                    </TextField>
                </Stack>

                {error && (
                    <Alert severity="error" sx={{ mb: 2 }}>
                        {error}
                    </Alert>
                )}

                {loading && <LinearProgress sx={{ mb: 2 }} />}

                {data && (
                    <>
                        <Stack
                            direction={{ xs: "column", sm: "row" }}
                            spacing={2}
                            sx={{ mb: 2 }}
                        >
                            {[
                                ["Matching Customers", data.totalCount],
                                ["Total Outstanding",
                                    `Rs. ${money(data.totalOutstanding)}`],
                                ["Accounts Requiring Review",
                                    data.reviewCount]
                            ].map(([label, value]) => (
                                <Box
                                    key={label}
                                    sx={{
                                        flex: 1,
                                        border: "1px solid",
                                        borderColor: "divider",
                                        borderRadius: 2,
                                        p: 2
                                    }}
                                >
                                    <Typography
                                        variant="caption"
                                        color="text.secondary"
                                    >
                                        {label}
                                    </Typography>
                                    <Typography
                                        variant="h5"
                                        fontWeight={700}
                                    >
                                        {value}
                                    </Typography>
                                </Box>
                            ))}
                        </Stack>

                        <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ display: "block", mb: 2 }}
                        >
                            Age is based on the oldest remaining
                            unpaid debt. General payments without
                            explicit allocations use FIFO.
                            Totals include the full outstanding
                            balance of matching customers.
                            Review count is before the age filter.
                        </Typography>

                        <TableContainer>
                            <Table size="small"
                                sx={{ minWidth: 850 }}>
                                <TableHead>
                                    <TableRow>
                                        {[
                                            "Customer",
                                            "Father's Name",
                                            "M#",
                                            "Address",
                                            "Outstanding",
                                            "Balance Age",
                                            "Outstanding Since"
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
                                    {data.customers.map(customer => (
                                        <TableRow
                                            key={customer.id}
                                            hover
                                        >
                                            <TableCell>
                                                <Typography
                                                    fontWeight={600}
                                                >
                                                    {customer.name}
                                                </Typography>
                                            </TableCell>

                                            <TableCell>
                                                {customer.fatherName || "—"}
                                            </TableCell>

                                            <TableCell>
                                                {customer.measurementNo
                                                    ? <Chip
                                                        size="small"
                                                        label={`M# ${customer.measurementNo}`}
                                                        sx={{
                                                            bgcolor: "#e0e7ff",
                                                            color: "#4338ca",
                                                            fontWeight: 700
                                                        }}
                                                    />
                                                    : "—"}
                                            </TableCell>

                                            <TableCell
                                                sx={{
                                                    maxWidth: 220,
                                                    overflowWrap: "anywhere"
                                                }}
                                            >
                                                {customer.address || "—"}
                                            </TableCell>

                                            <TableCell
                                                sx={{
                                                    fontWeight: 700,
                                                    color: "success.main",
                                                    whiteSpace: "nowrap"
                                                }}
                                            >
                                                Rs. {money(customer.balance)}
                                            </TableCell>

                                            <TableCell>
                                                <Tooltip title={
                                                    customer.status === "REVIEW"
                                                        ? (customer.warnings || [])
                                                            .join(", ") ||
                                                            "Historical debt date unavailable"
                                                        : "Calculated oldest unpaid debt"
                                                }>
                                                    <Chip
                                                        size="small"
                                                        label={customer.ageLabel}
                                                        color={
                                                            customer.status === "REVIEW"
                                                                ? "warning"
                                                                : customer.ageDays > 90
                                                                    ? "error"
                                                                    : customer.ageDays > 30
                                                                        ? "warning"
                                                                        : "default"
                                                        }
                                                        variant="outlined"
                                                    />
                                                </Tooltip>
                                            </TableCell>

                                            <TableCell>
                                                {customer.oldestDebtDate || "—"}
                                            </TableCell>
                                        </TableRow>
                                    ))}

                                    {!data.customers.length && (
                                        <TableRow>
                                            <TableCell
                                                colSpan={7}
                                                align="center"
                                                sx={{ py: 4 }}
                                            >
                                                No matching outstanding balances
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </TableContainer>

                        <TablePagination
                            component="div"
                            count={data.totalCount}
                            page={page}
                            rowsPerPage={limit}
                            rowsPerPageOptions={[25, 50, 100]}
                            onPageChange={(_, value) => setPage(value)}
                            onRowsPerPageChange={event => {
                                setLimit(Number(event.target.value));
                                setPage(0);
                            }}
                        />
                    </>
                )}
            </DialogContent>

            <DialogActions>
                <Button
                    onClick={() => {
                        setBranch("ALL");
                        setAge("ALL");
                        setSort("OLDEST");
                        setSearch("");
                        setPage(0);
                    }}
                >
                    Clear Filters
                </Button>

                <Button
                    onClick={() => setRefresh(value => value + 1)}
                    disabled={loading}
                >
                    Refresh
                </Button>

                <Button variant="contained" onClick={onClose}>
                    Close
                </Button>
            </DialogActions>
        </Dialog>
    );
}
