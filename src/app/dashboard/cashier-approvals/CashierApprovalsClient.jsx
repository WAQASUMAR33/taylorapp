"use client";

import { formatMoney } from "@/lib/formatMoney.mjs";

import { submitWithDrWarning } from "@/lib/submitWithDrWarning";

import { Fragment, useCallback, useEffect, useState } from "react";
import {
    Alert, Box, Button, CircularProgress, Paper, Stack,
    TextField, Typography, Chip, Divider,
    Table, TableBody, TableCell, TableContainer,
    TableHead, TableRow, TablePagination,
    Collapse, IconButton, Tooltip, MenuItem
} from "@mui/material";
import { RefreshCw, CheckCircle2, Banknote, Eye, ChevronUp } from "lucide-react";

const money = value => `Rs. ${formatMoney(Number(value || 0))}`;

export default function CashierApprovalsClient({
    approvalToken,
    onLock
}) {
    const [payments, setPayments] = useState([]);
    const [expandedId, setExpandedId] = useState(null);
    const [page, setPage] = useState(0);
    const [dateFilter, setDateFilter] = useState("ALL");
    const [fromDate, setFromDate] = useState("");
    const [toDate, setToDate] = useState("");
    const [search, setSearch] = useState("");
    const [staffFilter, setStaffFilter] = useState("ALL");
    const [cashierFilter, setCashierFilter] = useState("ALL");
    const [typeFilter, setTypeFilter] = useState("ALL");
    const [rowsPerPage, setRowsPerPage] = useState(25);
    const [statusFilter, setStatusFilter] = useState("PENDING");
    const [amounts, setAmounts] = useState({});
    const [loading, setLoading] = useState(true);
    const [workingId, setWorkingId] = useState(null);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const loadPayments = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            const response = await fetch(`/api/pending-payments?status=${statusFilter}`, { cache: "no-store",
                headers: {
                    "x-approval-token": approvalToken
                } });
            const data = await response.json();

            if (data.code === "PIN_REQUIRED") {
                onLock();
                return;
            }
            if (!response.ok) throw new Error(data.error || "Could not load pending payments");
            setPayments(data.payments || []);
            setExpandedId(null);
            setPage(0);
            setAmounts(Object.fromEntries((data.payments || []).map(p => [p.id, p.amount])));
        } catch (err) {
            setError(err.message || "Could not load pending payments");
        } finally {
            setLoading(false);
        }
    }, [statusFilter, approvalToken, onLock]);

    useEffect(() => { loadPayments(); }, [loadPayments]);

    const deny = async payment => {
        const input = window.prompt(
            "Enter the reason for denying this verification:"
        );

        if (input === null) return;

        const reason = input.trim();

        if (!reason || reason.length > 1000) {
            setError("A valid denial reason is required.");
            return;
        }

        if (!window.confirm(
            "Deny this verification? No payment will be recorded. Existing delivery status will remain unchanged."
        )) return;

        setWorkingId(payment.id);
        setError("");
        setNotice("");

        try {
            const response = await fetch(
                `/api/pending-payments/${payment.id}/deny`,
                {
                    method: "POST",
                    headers: {
                    "Content-Type": "application/json",
                    "x-approval-token": approvalToken
                },
                    body: JSON.stringify({ reason })
                }
            );

            const data = await response.json();

            if (data.code === "PIN_REQUIRED") {
                onLock();
                return;
            }

            if (!response.ok) {
                throw new Error(data.error || "Denial failed");
            }

            setNotice("Verification denied. Original submission preserved.");
            window.dispatchEvent(
                new Event("cashier-approvals-updated")
            );
            await loadPayments();
        } catch (err) {
            setError(err.message || "Denial failed");
        } finally {
            setWorkingId(null);
        }
    };

    const approve = async payment => {
        const isDeliveryOnly = payment.source === "DELIVERY";
        const isTransfer = payment.source === "TRANSFER";
        const isSaleReturn = payment.source === "SALE_RETURN";

        if (isSaleReturn &&
            String(amounts[payment.id] ?? "").trim() === "") {
            setError("Enter the actual cash refund amount. Enter 0 if no cash is returned.");
            return;
        }

        const hasDelivery = payment.payload?.deliveries?.length > 0;
        const approvedAmount = isDeliveryOnly
            ? 0
            : isTransfer
                ? Number(payment.amount)
                : Number(amounts[payment.id]);

        if (Number.isInteger(Number(payment.amount)) && !Number.isInteger(approvedAmount)) {
            setError("Enter whole rupees only.");
            return;
        }
        if (!isDeliveryOnly &&
            (!Number.isFinite(approvedAmount) ||
            (isSaleReturn ? approvedAmount < 0 : approvedAmount <= 0) ||
            approvedAmount > 99999999.99 ||
            Math.abs(approvedAmount * 100 - Math.round(approvedAmount * 100)) > 0.00001)) {
            setError("Enter a valid positive payment amount.");
            return;
        }

        if (isSaleReturn &&
            approvedAmount > Number(payment.payload?.maximumRefund ?? -1)) {
            setError("Refund exceeds the maximum refundable amount.");
            return;
        }

        const customerName = payment.customer?.name || "this customer";

        const confirmation = isSaleReturn
            ? `Approve sale return for ${customerName}? Return value: ${money(payment.payload?.returnAmount)}. Actual cash to give back: ${money(approvedAmount)}. Stock and customer balance will be adjusted.`
            : isTransfer
            ? `Approve balance transfer of ${money(approvedAmount)} from ${customerName} to ${payment.payload?.targetCustomerName || "the destination account"}? No cash will be recorded.${hasDelivery ? " The recorded suit delivery will also be verified." : ""}`
            : isDeliveryOnly
            ? `Confirm unpaid suit delivery for ${customerName}? No payment will be recorded.`
            : hasDelivery
                ? `Confirm delivery and that you physically received ${money(approvedAmount)} from ${customerName}?`
                : `Confirm that you physically received ${money(approvedAmount)} from ${customerName}?`;

        if (!window.confirm(confirmation)) return;

        setWorkingId(payment.id);
        setError("");
        setNotice("");
        try {
            const response = await submitWithDrWarning(`/api/pending-payments/${payment.id}/approve`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-approval-token": approvalToken
                },
                body: JSON.stringify({ approvedAmount })
            });
            const data = await response.json();

            if (data.code === "PIN_REQUIRED") {
                onLock();
                return;
            }
            if (!response.ok) throw new Error(data.error || "Approval failed");
            setNotice(isSaleReturn
                ? "Sale return approved. Stock, booking and customer balance updated."
                : isTransfer
                ? "Balance transfer approved successfully. No cash recorded."
                : isDeliveryOnly
                ? "Delivery verified successfully. No payment recorded."
                : hasDelivery
                    ? "Payment approved and delivery verified successfully."
                    : "Payment approved successfully.");
            window.dispatchEvent(
                new Event("cashier-approvals-updated")
            );
            await loadPayments();
        } catch (err) {
            setError(err.message || "Approval failed");
        } finally {
            setWorkingId(null);
        }
    };

    const pakistanDate = value => new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Karachi",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).format(new Date(value));

    const today = pakistanDate(new Date());
    const yesterday = pakistanDate(Date.now() - 86400000);

    const staffOptions = [...new Map(payments.map(p => [
        String(p.submittedById),
        p.submittedBy?.fullName || p.submittedBy?.username || `Staff #${p.submittedById}`
    ])).entries()];

    const cashierOptions = [...new Map(payments.filter(p =>
        p.approvedById || p.payload?.deniedById
    ).map(p => [
        String(p.approvedById || p.payload?.deniedById),
        p.approvedBy?.fullName || p.approvedBy?.username ||
        p.deniedBy?.fullName || p.deniedBy?.username ||
        `User #${p.approvedById || p.payload?.deniedById}`
    ])).entries()];

    const filteredPayments = payments.filter(p => {
        const date = pakistanDate(p.submittedAt);
        if (dateFilter === "TODAY" && date !== today) return false;
        if (dateFilter === "YESTERDAY" && date !== yesterday) return false;
        if (dateFilter === "MONTH" && date.slice(0, 7) !== today.slice(0, 7)) return false;

        if (dateFilter === "CUSTOM") {
            if (fromDate && date < fromDate) return false;
            if (toDate && date > toDate) return false;
        }

        if (staffFilter !== "ALL" &&
            String(p.submittedById) !== staffFilter) return false;

        if (cashierFilter !== "ALL" &&
            String(p.approvedById || p.payload?.deniedById) !== cashierFilter) return false;

        const type = p.source === "BOOKING_DENIAL" ? "PAYMENT"
            : p.source === "SALE_RETURN" ? "SALE_RETURN"
            : p.source === "TRANSFER" ? "TRANSFER"
            : p.source === "DELIVERY" ? "DELIVERY"
            : p.payload?.deliveries?.length > 0 ? "COMBINED"
            : "PAYMENT";

        if (typeFilter !== "ALL" && type !== typeFilter) return false;

        const query = search.trim().toLowerCase();
        const searchable = [
            p.customer?.name,
            p.customer?.measurementNo,
            p.customer?.phone,
            p.customer?.address,
            p.booking?.bookingNumber,
            p.description,
            p.submittedBy?.fullName,
            p.approvedBy?.fullName,
            p.deniedBy?.fullName,
            p.payload?.targetCustomerName,
            ...(p.payload?.deliveries || []).map(d => d.bookingNumber)
        ].filter(Boolean).join(" ").toLowerCase();

        return !query || searchable.includes(query);
    });

    const printReport = () => {
        const escapeHtml = value => String(value ?? "").replace(
            /[&<>"']/g,
            c => ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            })[c]
        );

        const rows = filteredPayments.map((p, index) => {
            const type = p.source === "BOOKING_DENIAL" ? "Denied Booking"
                : p.source === "SALE_RETURN" ? "Sale Return"
                : p.source === "TRANSFER" ? "Balance Transfer"
                : p.source === "DELIVERY" ? "Unpaid Delivery"
                : p.payload?.deliveries?.length > 0
                    ? "Payment & Delivery" : "Payment";

            const values = [
                index + 1,
                new Date(p.submittedAt).toLocaleString("en-PK", {
                    timeZone: "Asia/Karachi"
                }),
                p.customer?.name || "",
                p.customer?.measurementNo || "",
                p.relatedBookings?.length
                    ? p.relatedBookings.map(b => b.bookingNumber).join(", ")
                    : p.booking?.bookingNumber || "",
                p.submittedBy?.fullName || p.submittedBy?.username || "",
                p.approvedBy?.fullName || p.approvedBy?.username ||
                    p.deniedBy?.fullName || p.deniedBy?.username || "",
                type,
                money(p.amount),
                p.approvedAmount == null ? "-" : money(p.approvedAmount),
                p.status
            ];

            const mainRow = "<tr>" + values.map(v =>
                "<td>" + escapeHtml(v) + "</td>"
            ).join("") + "</tr>";

            if (p.source === "BOOKING_DENIAL") {
                return mainRow + `<tr><td colspan="11">
                    <b>Denied booking — No sale or payment recorded</b><br>
                    Original bill: ${escapeHtml(money(p.payload?.totalAmount))}<br>
                    Proposed advance: ${escapeHtml(money(p.amount))}<br>
                    Reason: ${escapeHtml(p.payload?.denialReason)}<br>
                    Denied at: ${escapeHtml(new Date(p.payload.deniedAt).toLocaleString("en-PK", { timeZone: "Asia/Karachi" }))}
                </td></tr>`;
            }

            if (p.source !== "TRANSFER") return mainRow;

            const customerDetails = (c, fallback) => [
                c?.name || fallback || "Unknown customer",
                "M#: " + (c?.measurementNo || "Not recorded"),
                "Phone: " + (c?.phone || "Not recorded"),
                "Address: " + (c?.address || "Not recorded")
            ].map(escapeHtml).join("<br>");

            const allocations = (p.payload?.allocations || [])
                .map(a => {
                    const booking = p.relatedBookings?.find(
                        b => Number(b.id) === Number(a.bookingId)
                    );
                    return escapeHtml(
                        (booking?.bookingNumber || "Booking #" + a.bookingId)
                        + " — " + money(a.amount)
                        + " — " + (a.changeBillingAccount ? "Full" : "Partial")
                    );
                }).join("<br>");

            return mainRow + `
                <tr>
                    <td colspan="11" class="transfer-details">
                        <div class="transfer-grid">
                            <div>
                                <b>TRANSFER FROM</b><br>
                                ${customerDetails(p.customer)}
                            </div>
                            <div>
                                <b>TRANSFER TO</b><br>
                                ${customerDetails(p.targetCustomer, p.payload?.targetCustomerName)}
                            </div>
                            <div>
                                <b>BOOKING ALLOCATIONS</b><br>
                                ${allocations}
                            </div>
                        </div>
                        <b>Non-cash balance transfer</b>
                    </td>
                </tr>
            `;
        }).join("");

        const cashRecords = filteredPayments.filter(p =>
            !["DELIVERY", "TRANSFER", "BOOKING_DENIAL", "SALE_RETURN"].includes(p.source)
        );

        const approvedCash = cashRecords.filter(p =>
            p.status === "APPROVED" && p.paymentMethod === "CASH"
        ).reduce((sum, p) => sum + Number(p.approvedAmount || 0), 0);

        const approvedBank = cashRecords.filter(p =>
            p.status === "APPROVED" && p.paymentMethod === "BANK"
        ).reduce((sum, p) => sum + Number(p.approvedAmount || 0), 0);

        const approvedTransfers = filteredPayments.filter(p =>
            p.status === "APPROVED" && p.source === "TRANSFER"
        ).reduce((sum, p) => sum + Number(p.approvedAmount || 0), 0);

        const report = window.open("", "_blank", "width=1200,height=800");

        if (!report) {
            setError("Allow pop-ups to print the report.");
            return;
        }

        report.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>Cashier Verification Report</title>
                <style>
                    @page { size: A4 landscape; margin: 10mm; }
                    body { font-family: Arial, sans-serif; font-size: 11px; }
                    h2, .subtitle { text-align: center; }
                    table { width: 100%; border-collapse: collapse; }
                    th, td { border: 1px solid #bbb; padding: 6px; }
                    th { background: #eee; text-align: left; }
                    thead { display: table-header-group; }
                    tr { break-inside: avoid; }
                    .summary { margin-top: 15px; line-height: 1.8; }
                    .transfer-details {
                        background: #f8f8f8;
                        padding: 10px;
                    }
                    .transfer-grid {
                        display: grid;
                        grid-template-columns: 1fr 1fr 1.3fr;
                        gap: 15px;
                        margin-bottom: 8px;
                        line-height: 1.6;
                        overflow-wrap: anywhere;
                    }
                </style>
            </head>
            <body>
                <h2>Cashier Verification Report</h2>
                <p class="subtitle">
                    Status: ${escapeHtml(statusFilter)} |
                    Date filter: ${escapeHtml(dateFilter)} |
                    Records: ${filteredPayments.length}
                </p>
                <p>
                    Date range: ${escapeHtml(dateFilter === "CUSTOM"
                        ? (fromDate || "Any") + " to " + (toDate || "Any")
                        : dateFilter)}
                    | Pakistan Time
                </p>
                <table>
                    <thead><tr>
                        <th>#</th><th>Date & Time</th>
                        <th>Customer</th><th>M#</th>
                        <th>Booking</th><th>Staff</th>
                        <th>Verified By</th><th>Type</th>
                        <th>Submitted</th><th>Approved</th>
                        <th>Status</th>
                    </tr></thead>
                    <tbody>${rows}</tbody>
                </table>
                <div class="summary">
                    <b>Pending:</b> ${filteredPayments.filter(p => p.status === "PENDING").length}<br>
                    <b>Approved:</b> ${filteredPayments.filter(p => p.status === "APPROVED").length}<br>
                    <b>Denied:</b> ${filteredPayments.filter(p => p.status === "DENIED").length}<br>
                    <b>Approved cash:</b> ${money(approvedCash)}<br>
                    <b>Approved bank:</b> ${money(approvedBank)}<br>
                    <b>Approved balance transfers (non-cash):</b> ${money(approvedTransfers)}
                </div>
            </body>
            </html>
        `);

        report.document.close();
        report.focus();
        report.print();
    };

    const changeFilter = (setter, value) => {
        setter(value);
        setPage(0);
        setExpandedId(null);
    };

    return (
        <Box sx={{ p: { xs: 2, md: 3 }, maxWidth: "100%", mx: "auto" }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
                <Box>
                    <Typography variant="h5" fontWeight={800}>Cashier Approvals</Typography>
                    <Typography color="text.secondary" variant="body2">
                        Verify staff payments and unpaid suit deliveries.
                    </Typography>
                </Box>
                <Button onClick={loadPayments} startIcon={<RefreshCw size={17} />} variant="outlined">
                    Refresh
                </Button>
            </Stack>

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={2}>
                {["PENDING", "APPROVED", "DENIED", "REVERSED", "ALL"].map(status => (
                    <Button
                        key={status}
                        variant={statusFilter === status ? "contained" : "outlined"}
                        disabled={workingId !== null}
                        onClick={() => {
                            setStatusFilter(status);
                            setDateFilter("ALL");
                            setStaffFilter("ALL");
                            setCashierFilter("ALL");
                            setPage(0);
                            setExpandedId(null);
                        }}
                    >
                        {status.charAt(0) + status.slice(1).toLowerCase()}
                    </Button>
                ))}
            </Stack>

            <Paper variant="outlined" sx={{ p: 1.5, mb: 2 }}>
                <Stack direction="row" gap={1.5} flexWrap="wrap" useFlexGap>
                    <TextField select size="small" label="Date"
                        value={dateFilter}
                        onChange={e => changeFilter(setDateFilter, e.target.value)}
                        sx={{ minWidth: 150 }}>
                        <MenuItem value="ALL">All Dates</MenuItem>
                        <MenuItem value="TODAY">Today</MenuItem>
                        <MenuItem value="YESTERDAY">Yesterday</MenuItem>
                        <MenuItem value="MONTH">This Month</MenuItem>
                        <MenuItem value="CUSTOM">Custom Range</MenuItem>
                    </TextField>

                    {dateFilter === "CUSTOM" && (
                        <>
                            <TextField type="date" size="small" label="From"
                                InputLabelProps={{ shrink: true }}
                                value={fromDate}
                                onChange={e => changeFilter(setFromDate, e.target.value)} />
                            <TextField type="date" size="small" label="To"
                                InputLabelProps={{ shrink: true }}
                                value={toDate}
                                onChange={e => changeFilter(setToDate, e.target.value)} />
                        </>
                    )}

                    <TextField select size="small" label="Staff"
                        value={staffFilter}
                        onChange={e => changeFilter(setStaffFilter, e.target.value)}
                        sx={{ minWidth: 150 }}>
                        <MenuItem value="ALL">All Staff</MenuItem>
                        {staffOptions.map(([id, name]) => (
                            <MenuItem key={id} value={id}>{name}</MenuItem>
                        ))}
                    </TextField>

                    <TextField select size="small" label="Cashier"
                        value={cashierFilter}
                        onChange={e => changeFilter(setCashierFilter, e.target.value)}
                        sx={{ minWidth: 150 }}>
                        <MenuItem value="ALL">All Cashiers</MenuItem>
                        {cashierOptions.map(([id, name]) => (
                            <MenuItem key={id} value={id}>{name}</MenuItem>
                        ))}
                    </TextField>

                    <TextField select size="small" label="Type"
                        value={typeFilter}
                        onChange={e => changeFilter(setTypeFilter, e.target.value)}
                        sx={{ minWidth: 170 }}>
                        <MenuItem value="ALL">All Types</MenuItem>
                        <MenuItem value="PAYMENT">Payment</MenuItem>
                        <MenuItem value="DELIVERY">Unpaid Delivery</MenuItem>
                        <MenuItem value="COMBINED">Payment & Delivery</MenuItem>
                        <MenuItem value="TRANSFER">Balance Transfer</MenuItem>
                        <MenuItem value="SALE_RETURN">Sale Return</MenuItem>
                    </TextField>

                    <TextField size="small" label="Search"
                        placeholder="Customer, M#, booking, phone"
                        value={search}
                        onChange={e => changeFilter(setSearch, e.target.value)}
                        sx={{ flex: 1, minWidth: 230 }} />

                    <Button onClick={() => {
                        setDateFilter("ALL");
                        setFromDate("");
                        setToDate("");
                        setStaffFilter("ALL");
                        setCashierFilter("ALL");
                        setTypeFilter("ALL");
                        setSearch("");
                        setPage(0);
                        setExpandedId(null);
                    }}>Clear Filters</Button>

                    <Button variant="outlined"
                        disabled={loading || workingId !== null || filteredPayments.length === 0}
                        onClick={printReport}>
                        Print Report
                    </Button>
                </Stack>

                <Typography variant="caption" color="text.secondary"
                    sx={{ display: "block", mt: 1 }}>
                    Showing {filteredPayments.length} of {payments.length} records.
                    Dates use Pakistan time.
                </Typography>

                {statusFilter === "PENDING" && dateFilter !== "ALL" && (
                    <Alert severity="warning" sx={{ mt: 1 }}>
                        Date filter active. Older pending approvals may be hidden.
                    </Alert>
                )}
            </Paper>

            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}

            {loading ? (
                <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>
            ) : filteredPayments.length === 0 ? (
                <Paper variant="outlined" sx={{ p: 5, textAlign: "center" }}>
                    <CheckCircle2 size={36} />
                    <Typography fontWeight={700} mt={1}>No matching verifications</Typography>
                    <Typography color="text.secondary" variant="body2">
                        Verification records matching the selected status will appear here.
                    </Typography>
                </Paper>
            ) : (
                <Paper variant="outlined">
                    <TableContainer>
                        <Table size="small">
                            <TableHead>
                                <TableRow sx={{ bgcolor: "action.hover" }}>
                                    {["Date & Time", "Customer", "M#", "Booking", "Staff", "Type", "Amount", "Status", "Actions"].map(h => (
                                        <TableCell key={h} sx={{ fontWeight: 800, whiteSpace: "nowrap" }}>
                                            {h}
                                        </TableCell>
                                    ))}
                                </TableRow>
                            </TableHead>
                            <TableBody>
                    {filteredPayments.slice(page * rowsPerPage, (page + 1) * rowsPerPage).map(payment => (
                        <Fragment key={payment.id}>
                            <TableRow hover>
                                <TableCell sx={{ whiteSpace: "nowrap" }}>
                                    {new Date(payment.submittedAt).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })}
                                </TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>
                                    {payment.customer?.name || `Customer #${payment.customerId}`}
                                </TableCell>
                                <TableCell>{payment.customer?.measurementNo || "—"}</TableCell>
                                <TableCell>
                                    {payment.relatedBookings?.length > 0
                                        ? payment.relatedBookings.map(b => (
                                            <Typography key={b.id} variant="body2" sx={{ whiteSpace: "nowrap" }}>
                                                {b.bookingNumber}
                                            </Typography>
                                        ))
                                        : payment.booking?.bookingNumber || "—"}
                                </TableCell>
                                <TableCell>
                                    {payment.submittedBy?.fullName || payment.submittedBy?.username || "—"}
                                </TableCell>
                                <TableCell>
                                    {payment.source === "BOOKING_DENIAL" ? "Denied Booking"
                                        : payment.source === "SALE_RETURN" ? "Sale Return"
                : payment.source === "TRANSFER" ? "Balance Transfer"
                                        : payment.source === "DELIVERY" ? "Unpaid Delivery"
                                        : payment.payload?.deliveries?.length > 0 ? "Payment & Delivery"
                                        : `${payment.paymentMethod || "CASH"} Payment`}
                                </TableCell>
                                <TableCell sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                                    {payment.status === "APPROVED" &&
                                    payment.approvedAmount != null ? (
                                        <Box>
                                            <Typography fontWeight={700} color="success.main">
                                                {money(payment.approvedAmount)}
                                            </Typography>
                                            {Number(payment.amount) !== Number(payment.approvedAmount) && (
                                                <>
                                                    <Typography variant="caption" color="text.secondary" display="block">
                                                        Submitted: {money(payment.amount)}
                                                    </Typography>
                                                    <Typography variant="caption" color="error.main" display="block">
                                                        Difference: {money(Math.abs(Number(payment.amount) - Number(payment.approvedAmount)))}
                                                    </Typography>
                                                </>
                                            )}
                                        </Box>
                                    ) : money(payment.amount)}
                                </TableCell>
                                <TableCell>
                                    <Chip size="small" label={payment.status}
                                        color={payment.status === "APPROVED" ? "success"
                                            : payment.status === "DENIED" ? "error" : "warning"} />
                                </TableCell>
                                <TableCell>
                                    <Tooltip title={expandedId === payment.id ? "Hide details" : "View details"}>
                                        <IconButton size="small" color="primary"
                                            onClick={() => setExpandedId(old => old === payment.id ? null : payment.id)}>
                                            {expandedId === payment.id ? <ChevronUp size={18} /> : <Eye size={18} />}
                                        </IconButton>
                                    </Tooltip>
                                </TableCell>
                            </TableRow>
                            <TableRow>
                                <TableCell colSpan={9} sx={{ p: 0, borderBottom: expandedId === payment.id ? undefined : 0 }}>
                                    <Collapse in={expandedId === payment.id} timeout="auto" unmountOnExit>
                        <Paper variant="outlined" sx={{ m: 1, p: 2 }}>
                            <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" gap={1}>
                                <Box>
                                    <Typography fontWeight={800} variant="h6">
                                        {payment.customer?.name || `Customer #${payment.customerId}`}
                                    </Typography>
                                    <Typography variant="body2" color="text.secondary">
                                        {payment.customer?.phone || "No phone recorded"}
                                        <br />
                                        <strong>Address:</strong> {payment.customer?.address || "Not recorded"}
                                        <br />
                                        <strong>Measurement No:</strong> {payment.customer?.measurementNo || "Not recorded"}
                                        <br />
                                        {" • "}Submitted by: {payment.submittedBy?.fullName || payment.submittedBy?.username || `Staff #${payment.submittedById}`}
                                    </Typography>
                                    <Typography variant="caption" color="text.secondary">
                                        {new Date(payment.submittedAt).toLocaleString("en-PK", { timeZone: "Asia/Karachi" })}
                                    </Typography>
                                </Box>
                                <Chip
                                    icon={<Banknote size={15} />}
                                    label={payment.source === "BOOKING_DENIAL"
                                        ? "Denied Booking"
                                        : payment.source === "TRANSFER"
                                        ? "Balance Transfer"
                                        : payment.source === "DELIVERY"
                                        ? "Unpaid Delivery"
                                        : payment.payload?.deliveries?.length > 0
                                            ? "Payment & Delivery"
                                            : `${payment.paymentMethod || "CASH"} • Payment`}
                                    color="warning"
                                    variant="outlined"
                                />
                            </Stack>

                            {Array.isArray(payment.payload?.deliveries) &&
                                payment.payload.deliveries.length > 0 && (
                                <Alert severity="warning" sx={{ mt: 2 }}>
                                    <Typography fontWeight={700}>
                                        Delivery Details
                                    </Typography>
                                    {payment.payload.deliveries.map((delivery, index) => (
                                        <Box key={index} sx={{ mt: 1 }}>
                                            <Typography variant="body2">
                                                Booking: {delivery.bookingNumber}
                                            </Typography>
                                            <Typography variant="body2">
                                                Delivered quantity: {delivery.quantity}
                                            </Typography>
                                            <Typography variant="body2">
                                                Outstanding before: {money(delivery.outstandingBefore)}
                                            </Typography>
                                            <Typography variant="body2">
                                                Outstanding before payment approval: {money(delivery.outstandingAfter)}
                                            </Typography>
                                        </Box>
                                    ))}
                                </Alert>
                            )}

                            <Stack direction="row" spacing={1} mt={2}>
                                <Chip
                                    label={payment.status}
                                    color={payment.status === "APPROVED"
                                        ? "success"
                                        : payment.status === "DENIED"
                                            ? "error"
                                            : "warning"}
                                    size="small"
                                />
                            </Stack>

                            {payment.status === "APPROVED" && (
                                <Alert severity="success" sx={{ mt: 2 }}>
                                    <Typography variant="body2">
                                        Approved amount: {money(payment.approvedAmount)}
                                    </Typography>
                                    <Typography variant="body2">
                                        Approved by: {payment.approvedBy?.fullName ||
                                            payment.approvedBy?.username ||
                                            `User #${payment.approvedById}`}
                                    </Typography>
                                    <Typography variant="body2">
                                        {payment.approvedAt
                                            ? new Date(payment.approvedAt).toLocaleString("en-PK", {
                                                timeZone: "Asia/Karachi"
                                            })
                                            : ""}
                                    </Typography>
                                </Alert>
                            )}

                            {payment.status === "DENIED" && (
                                <Alert severity="error" sx={{ mt: 2 }}>
                                    <Typography variant="body2">
                                        Reason: {payment.payload?.denialReason || "Not recorded"}
                                    </Typography>
                                    {payment.source === "BOOKING_DENIAL" && (
                                        <Typography variant="body2">
                                            Original bill: {money(payment.payload?.totalAmount)}
                                            {" | "}Proposed advance: {money(payment.amount)}
                                            {" | "}No sale or payment recorded.
                                        </Typography>
                                    )}
                                    <Typography variant="body2">
                                        {payment.source === "BOOKING_DENIAL"
                                            ? `Booking: ${payment.booking?.bookingNumber}`
                                            : ""}
                                    </Typography>
                                    <Typography variant="body2">
                                        Denied by: {payment.deniedBy?.fullName ||
                                            payment.deniedBy?.username ||
                                            `User #${payment.payload?.deniedById}`}
                                    </Typography>
                                    <Typography variant="body2">
                                        {payment.payload?.deniedAt
                                            ? new Date(payment.payload.deniedAt).toLocaleString("en-PK", {
                                                timeZone: "Asia/Karachi"
                                            })
                                            : ""}
                                    </Typography>
                                    {payment.payload?.requiresAdminReview && (
                                        <Typography fontWeight={700} variant="body2">
                                            Requires Admin Review — suits already delivered.
                                        </Typography>
                                    )}
                                </Alert>
                            )}

                            {payment.source === "TRANSFER" && (
                                <Alert severity="info" sx={{ mt: 2 }}>
                                    <Typography fontWeight={700}>
                                        Balance Transfer — No Cash Received
                                    </Typography>
                                    <Box sx={{
                                        display: "grid",
                                        gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
                                        gap: 2,
                                        my: 2
                                    }}>
                                        <Paper variant="outlined" sx={{ p: 2 }}>
                                            <Typography variant="caption" color="text.secondary" fontWeight={700}>
                                                TRANSFER FROM
                                            </Typography>
                                            <Typography fontWeight={800}>
                                                {payment.customer?.name || "Unknown customer"}
                                            </Typography>
                                            <Typography variant="body2">
                                                Measurement No: {payment.customer?.measurementNo || "Not recorded"}
                                            </Typography>
                                            <Typography variant="body2">
                                                Phone: {payment.customer?.phone || "Not recorded"}
                                            </Typography>
                                            <Typography variant="body2">
                                                Address: {payment.customer?.address || "Not recorded"}
                                            </Typography>
                                        </Paper>
                                        <Paper variant="outlined" sx={{ p: 2 }}>
                                            <Typography variant="caption" color="text.secondary" fontWeight={700}>
                                                TRANSFER TO
                                            </Typography>
                                            <Typography fontWeight={800}>
                                                {payment.targetCustomer?.name || payment.payload?.targetCustomerName || "Unknown customer"}
                                            </Typography>
                                            <Typography variant="body2">
                                                Measurement No: {payment.targetCustomer?.measurementNo || "Not recorded"}
                                            </Typography>
                                            <Typography variant="body2">
                                                Phone: {payment.targetCustomer?.phone || "Not recorded"}
                                            </Typography>
                                            <Typography variant="body2">
                                                Address: {payment.targetCustomer?.address || "Not recorded"}
                                            </Typography>
                                        </Paper>
                                    </Box>
                                    <Typography variant="body2">
                                        Transfer amount: {money(payment.amount)}
                                    </Typography>
                                    {(payment.payload?.allocations || []).map(a => (
                                        <Typography key={a.bookingId} variant="body2">
                                            <strong>
                                                {payment.relatedBookings?.find(b => Number(b.id) === Number(a.bookingId))?.bookingNumber || `Booking #${a.bookingId}`}
                                            </strong>
                                            {" — "}{money(a.amount)} — {a.changeBillingAccount
                                                ? "Full billing account change"
                                                : "Partial balance transfer"}
                                        </Typography>
                                    ))}
                                    {payment.payload?.note && (
                                        <Typography variant="body2">
                                            Note: {payment.payload.note}
                                        </Typography>
                                    )}
                                </Alert>
                            )}

                            {payment.source === "SALE_RETURN" && (
                                <Alert severity="info" sx={{ mt: 2 }}>
                                    <Typography fontWeight={700}>
                                        Sale Return — {payment.payload?.bookingNumber}
                                    </Typography>
                                    <Typography variant="body2">
                                        Original bill: {money(payment.payload?.expected?.totalAmount)}
                                    </Typography>
                                    <Typography variant="body2">
                                        Already paid: {money(payment.payload?.expected?.advanceAmount)}
                                    </Typography>
                                    <Typography variant="body2">
                                        Outstanding: {money(payment.payload?.expected?.remainingAmount)}
                                    </Typography>
                                    <Typography variant="body2">
                                        Return value: {money(payment.payload?.returnAmount)}
                                    </Typography>
                                    <Typography variant="body2" fontWeight={700}>
                                        Maximum cash refund: {money(payment.payload?.maximumRefund)}
                                    </Typography>
                                    {payment.status === "PENDING" && (
                                        <Typography sx={{ mt: 1 }} dir="rtl">
                                            گاہک کو جتنے پیسے نقد واپس دینے ہیں، صرف اتنے ہی درج کریں۔
                                        </Typography>
                                    )}
                                    {payment.payload?.returnNumber && (
                                        <Typography variant="body2">
                                            Return: {payment.payload.returnNumber}
                                        </Typography>
                                    )}
                                </Alert>
                            )}

                            <Divider sx={{ my: 1.5 }} />
                            <Stack direction={{ xs: "column", sm: "row" }} alignItems={{ sm: "center" }} gap={2}>
                                <Box sx={{ flex: 1 }}>
                                    <Typography variant="caption" color="text.secondary">{payment.source === "SALE_RETURN"
                                        ? "Proposed cash refund"
                                        : "Submitted amount"}</Typography>
                                    <Typography fontWeight={800} variant="h6">{money(payment.amount)}</Typography>
                                    {payment.description && (
                                        <Typography variant="body2" color="text.secondary">{payment.description}</Typography>
                                    )}
                                    {payment.booking?.bookingNumber && (
                                        <Typography variant="caption" color="text.secondary">
                                            Booking: {payment.booking.bookingNumber}
                                        </Typography>
                                    )}
                                </Box>
                                {payment.status === "PENDING" &&
                                !["DELIVERY", "TRANSFER"].includes(payment.source) && (
                                <TextField
                                    label={payment.source === "SALE_RETURN"
                                        ? "Actual cash to refund"
                                        : "Amount actually received"}
                                    type="number"
                                    size="small"
                                    value={amounts[payment.id] ?? ""}
                                    onChange={e => setAmounts(old => ({ ...old, [payment.id]: e.target.value }))}
                                    inputProps={{
                                        min: payment.source === "SALE_RETURN" ? 0 : 0.01,
                                        max: payment.source === "SALE_RETURN"
                                            ? Number(payment.payload?.maximumRefund ?? 0)
                                            : 99999999.99,
                                        step: Number.isInteger(Number(payment.amount)) ? 1 : 0.01
                                    }}
                                    sx={{ width: { xs: "100%", sm: 230 } }}
                                />
                                )}
                                {payment.status === "PENDING" && (
                                <>
                                <Button
                                    variant="outlined"
                                    color="error"
                                    disabled={workingId !== null}
                                    onClick={() => deny(payment)}
                                >
                                    Deny
                                </Button>

                                <Button
                                    variant="contained"
                                    color="success"
                                    disabled={workingId !== null}
                                    onClick={() => approve(payment)}
                                    startIcon={workingId === payment.id ? <CircularProgress size={16} color="inherit" /> : <CheckCircle2 size={17} />}
                                >
                                    {workingId === payment.id
                                        ? "Verifying..."
                                        : payment.source === "DELIVERY"
                                            ? "Verify Delivery"
                                            : payment.source === "TRANSFER"
                                                ? "Approve Transfer"
                                                : payment.source === "SALE_RETURN"
                                                    ? "Approve Return"
                                                    : "Verify & Approve"}
                                </Button>
                                </>
                                )}
                            </Stack>
                        </Paper>
                                    </Collapse>
                                </TableCell>
                            </TableRow>
                        </Fragment>
                    ))}
                            </TableBody>
                        </Table>
                    </TableContainer>
                    <TablePagination
                        component="div"
                        count={filteredPayments.length}
                        page={page}
                        rowsPerPage={rowsPerPage}
                        rowsPerPageOptions={[10, 25, 50, 100]}
                        onPageChange={(_, nextPage) => {
                            setPage(nextPage);
                            setExpandedId(null);
                        }}
                        onRowsPerPageChange={e => {
                            setRowsPerPage(Number(e.target.value));
                            setPage(0);
                            setExpandedId(null);
                        }}
                    />
                </Paper>
            )}
        </Box>
    );
}
