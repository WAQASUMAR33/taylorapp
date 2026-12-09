"use client";

import LinkedReturnForm from "./LinkedReturnForm";
import { formatMoney } from "@/lib/formatMoney.mjs";

import React, { useState, useMemo, useRef, useEffect } from "react";
import { useSession } from "next-auth/react";
import { checkPermission } from "@/lib/permissions";
import {
    canViewSaleReturns,
    canSubmitSaleReturn
} from "@/lib/saleReturnPermissions";

import {
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Paper,
    Button,
    IconButton,
    Box,
    TextField,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Typography,
    MenuItem,
    Select,
    FormControl,
    InputLabel,
    Grid,
    Snackbar,
    Alert,
    TablePagination,
    Autocomplete
} from "@mui/material";
import { Plus, Search, Eye, Trash2, RotateCcw, Printer } from "lucide-react";


function escapeCustomerHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function actualCashRefund(ret) {
    if (ret.paymentMode !== "CASH") return 0;
    return Number(ret.cashRefundAmount ?? ret.totalAmount ?? 0);
}

function returnPaymentLabel(ret) {
    if (ret.paymentMode === "BANK") return "Bank Refund (Historical)";
    const refund = actualCashRefund(ret);

    if (refund === 0) return "No Cash Refund";
    if (refund < Number(ret.totalAmount)) return "Partial Cash Refund";

    return "Full Cash Refund";
}

export default function SaleReturnsClient({ initialReturns, customers, products, branches = [] }) {
    const { data: session } = useSession();
    const isAdmin = String(session?.user?.role || "").trim().toUpperCase() === "ADMIN" || Boolean(session?.user?.isAdmin);
    const userBranchId = session?.user?.branchId;
    const canView = canViewSaleReturns(session);
    const canCreate = canSubmitSaleReturn(session);
    const canEdit = isAdmin || checkPermission(session, "sale-returns", "edit") || checkPermission(session, "bookings", "edit");
    const canDelete = isAdmin || checkPermission(session, "sale-returns", "delete") || checkPermission(session, "bookings", "delete");

    const [returns, setReturns] = useState(initialReturns || []);
    const [openAddDialog, setOpenAddDialog] = useState(false);
    const [openViewDialog, setOpenViewDialog] = useState(false);
    const [selectedReturn, setSelectedReturn] = useState(null);

    // Filters
    const [searchQuery, setSearchQuery] = useState("");
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [filterBranchId, setFilterBranchId] = useState(isAdmin ? "ALL" : (userBranchId ? String(userBranchId) : "ALL"));
    const [selectedBranchId, setSelectedBranchId] = useState(userBranchId ? String(userBranchId) : (branches[0]?.id ? String(branches[0].id) : "1"));

    // Pagination
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(10);

    // Alerts
    const [snackbar, setSnackbar] = useState({ open: false, message: "", severity: "success" });

    // Add Form State
    const [selectedCustomer, setSelectedCustomer] = useState(null);
    const emptyCustomerFilters = {
        name: "",
        fatherName: "",
        phone: "",
        address: "",
        measurementNo: ""
    };

    const [customerFilters, setCustomerFilters] =
        useState(emptyCustomerFilters);
    const [customerResults, setCustomerResults] = useState([]);
    const [searchingCustomer, setSearchingCustomer] = useState(false);
    const [customerSearchError, setCustomerSearchError] = useState("");

    const hasActiveCustomerSearch = Object.values(customerFilters)
        .some(value => value.trim() !== "");

    useEffect(() => {
        setCustomerResults([]);
        setCustomerSearchError("");

        if (!openAddDialog || selectedCustomer || !hasActiveCustomerSearch) {
            setSearchingCustomer(false);
            return;
        }

        const controller = new AbortController();
        setSearchingCustomer(true);

        const timer = setTimeout(async () => {
            try {
                const params = new URLSearchParams({ limit: "100" });

                Object.entries(customerFilters).forEach(([key, value]) => {
                    if (value.trim()) params.set(key, value.trim());
                });

                const res = await fetch(`/api/customers?${params}`, {
                    signal: controller.signal,
                    cache: "no-store"
                });

                if (!res.ok) throw new Error("Customer search failed.");

                const data = await res.json();

                if (!controller.signal.aborted) {
                    setCustomerResults(data.customers || []);
                }
            } catch (error) {
                if (!controller.signal.aborted) {
                    setCustomerSearchError("Customer search failed. Please try again.");
                }
            } finally {
                if (!controller.signal.aborted) {
                    setSearchingCustomer(false);
                }
            }
        }, 300);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [customerFilters, selectedCustomer, openAddDialog, hasActiveCustomerSearch]);

    const [notes, setNotes] = useState("");
    const [linkedPreview, setLinkedPreview] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    const submissionLock = useRef(false);
    const requestRef = useRef(null);

    const triggerAlert = (message, severity = "success") => {
        setSnackbar({ open: true, message, severity });
    };

    const handleSubmitReturn = async () => {
        if (submissionLock.current || !linkedPreview) return;

        const payload = {
            ...linkedPreview.payload,
            expected: {
                totalAmount: linkedPreview.preview.totalAmount,
                advanceAmount: linkedPreview.preview.alreadyPaid,
                remainingAmount: linkedPreview.preview.outstandingBefore,
                returnAmount: linkedPreview.preview.returnAmount
            },
            notes
        };

        if (
            payload.customerId !== Number(selectedCustomer?.id) ||
            payload.branchId !== Number(selectedBranchId)
        ) {
            triggerAlert("Please refresh the return calculation.", "error");
            return;
        }

        const fingerprint = JSON.stringify(payload);

        if (requestRef.current?.fingerprint !== fingerprint) {
            requestRef.current = {
                fingerprint,
                id: crypto.randomUUID()
            };
        }

        submissionLock.current = true;
        setSubmitting(true);

        try {
            const res = await fetch("/api/sale-returns/linked", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...payload,
                    requestId: requestRef.current.id
                })
            });

            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.error || "Unable to record return");
            }

            setOpenAddDialog(false);
            setLinkedPreview(null);
            setSelectedCustomer(null);
            setCustomerFilters(emptyCustomerFilters);
            setNotes("");
            requestRef.current = null;

            triggerAlert(data.pending
                ? "Sale return submitted for cashier approval."
                : "Sale return recorded successfully!");

            if (data.pending) return;

            try {
                const refresh = await fetch("/api/sale-returns", {
                    cache: "no-store"
                });

                if (!refresh.ok) throw new Error("Refresh failed");

                setReturns(await refresh.json());
            } catch {
                triggerAlert(
                    "Return saved. Refresh the page to see it.",
                    "warning"
                );
            }

        } catch (err) {
            triggerAlert(err.message, "error");
        } finally {
            submissionLock.current = false;
            setSubmitting(false);
        }
    };

    // Filters logic
    const filteredReturns = useMemo(() => {
        return returns.filter(r => {
            const matchesQuery = r.returnNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
                [r.customer.name, r.customer.fatherName, r.customer.measurementNo]
                    .some(value => String(value || "").toLowerCase().includes(searchQuery.toLowerCase()));
            
            const rDate = new Date(r.returnDate);
            let matchesFrom = true;
            let matchesTo = true;

            if (dateFrom) {
                const start = new Date(dateFrom);
                start.setHours(0, 0, 0, 0);
                matchesFrom = rDate >= start;
            }
            if (dateTo) {
                const end = new Date(dateTo);
                end.setHours(23, 59, 59, 999);
                matchesTo = rDate <= end;
            }

            const matchesBranch = filterBranchId === "ALL" || String(r.branchId || "") === String(filterBranchId);

            return matchesQuery && matchesFrom && matchesTo && matchesBranch;
        });
    }, [returns, searchQuery, dateFrom, dateTo, filterBranchId]);

    const paginatedReturns = useMemo(() => {
        const start = page * rowsPerPage;
        return filteredReturns.slice(start, start + rowsPerPage);
    }, [filteredReturns, page, rowsPerPage]);

    // Print Receipt with Dynamic Branding
    const handlePrintReceipt = (ret) => {
        const fmt = (d) => d ? new Date(d).toLocaleDateString('en-GB') : '—';
        const activeBranch = ret.branch || branches?.find(b => String(b.id) === String(ret.branchId)) || branches?.[0];
        const brandName = activeBranch?.name || "Grace Cloth and Tailors";
        const brandSlogan = activeBranch?.slogan || "";
        const brandPhone = activeBranch?.phone || "";
        const brandAddress = activeBranch?.address || "";
        const brandLogo = activeBranch?.logo || "/logo.png";

        const itemsHtml = ret.items.map(item => `
            <tr style="border-bottom: 1px dotted #ddd">
                <td style="padding: 6px 0; font-size: 10px; vertical-align: top; line-height: 1.3">
                    <strong>${(item.product?.name || "Stitching Cancellation")}</strong>
                    <div style="font-size: 9px; color: #666">
                        ${item.quantity} x Rs. ${formatMoney(parseFloat(item.unitPrice))}
                    </div>
                </td>
                <td style="padding: 6px 0; font-size: 10px; vertical-align: top; text-align: center">
                    ${item.quantity}
                </td>
                <td style="padding: 6px 0; font-size: 10px; vertical-align: top; text-align: right; font-weight: bold">
                    Rs. ${formatMoney(parseFloat(item.totalPrice))}
                </td>
            </tr>
        `).join('');

        const html = `
        <html>
        <head>
            <title>Return Receipt - ${ret.returnNumber}</title>
            <style>
                @media print {
                    body { margin: 0; padding: 10px; font-family: 'Arial', sans-serif; color: #000; width: 80mm }
                }
                body { font-family: 'Arial', sans-serif; margin: 0; padding: 20px }
            </style>
        </head>
        <body onload="window.print()">
            <div style="text-align: center; margin-bottom: 8px">
                ${brandLogo ? `<img src="${brandLogo}" alt="Logo" onerror="this.src='/logo.png'" style="max-height: 44px; object-fit: contain; margin-bottom: 4px;" />` : ''}
                <div style="font-size: 15px; font-weight: 900; text-transform: uppercase">${brandName}</div>
                ${brandSlogan ? `<div style="font-size: 9px; color: #555; font-style: italic">${brandSlogan}</div>` : ''}
                ${brandPhone ? `<div style="font-size: 10px; font-weight: 600; margin-top: 2px">📞 ${brandPhone}</div>` : ''}
                ${brandAddress ? `<div style="font-size: 9px; color: #333">${brandAddress}</div>` : ''}
                <div style="border-bottom: 1px dashed #000; margin: 8px 0 6px 0"></div>
                <div style="font-size: 12px; font-weight: bold; text-transform: uppercase">Sale Return Invoice</div>
                <div style="border-bottom: 1px dashed #000; margin: 6px 0 8px 0"></div>
            </div>
            <div style="font-size: 10px; line-height: 1.4; margin-bottom: 8px">
                <table style="width: 100%">
                    <tr><td>Return No:</td><td style="text-align: right">#${ret.returnNumber}</td></tr>
                    <tr><td>Return Date:</td><td style="text-align: right">${fmt(ret.returnDate)}</td></tr>
                    <tr><td>Customer:</td><td style="text-align: right; font-weight: bold">${escapeCustomerHtml(ret.customer.name)}</td></tr>
                    ${ret.customer.fatherName ? `<tr><td>Father Name:</td><td style="text-align: right">${escapeCustomerHtml(ret.customer.fatherName)}</td></tr>` : ''}
                    <tr><td>M#</td><td style="text-align: right">${escapeCustomerHtml(ret.customer.measurementNo || "—")}</td></tr>
                    ${ret.customer.address ? `<tr><td>Address:</td><td style="text-align: right">${escapeCustomerHtml(ret.customer.address)}</td></tr>` : ''}
                    <tr><td>Payment Mode:</td><td style="text-align: right">${returnPaymentLabel(ret)}</td></tr>
                    <tr><td>Return Value:</td><td style="text-align: right">Rs. ${formatMoney(ret.totalAmount)}</td></tr>
                    <tr><td>Cash Refunded:</td><td style="text-align: right; font-weight: bold">Rs. ${formatMoney(actualCashRefund(ret))}</td></tr>
                    ${ret.bookingId ? `<tr><td>Booking ID:</td><td style="text-align: right">${escapeCustomerHtml(ret.bookingId)}</td></tr>` : ""}
                    ${ret.bank ? `<tr><td>Bank:</td><td style="text-align: right">${ret.bank.name}</td></tr>` : ''}
                </table>
                <div style="border-bottom: 1px dashed #000; margin: 6px 0"></div>
            </div>
            <table style="width: 100%; border-collapse: collapse">
                <thead>
                    <tr style="border-bottom: 1px dashed #000">
                        <th style="text-align: left; font-size: 10px">Item</th>
                        <th style="text-align: center; font-size: 10px; width: 30px">Qty</th>
                        <th style="text-align: right; font-size: 10px; width: 70px">Total</th>
                    </tr>
                </thead>
                <tbody>
                    ${itemsHtml}
                </tbody>
            </table>
            <div style="border-bottom: 1px dashed #000; margin: 8px 0"></div>
            <table style="width: 100%">
                <tr>
                    <td style="font-size: 11px; font-weight: bold">Return Amount:</td>
                    <td style="font-size: 11px; font-weight: bold; text-align: right; color: #dc2626">Rs. ${formatMoney(parseFloat(ret.totalAmount))}</td>
                </tr>
            </table>
            ${ret.notes ? `<div style="border: 1px dotted #aaa; font-size: 9px; padding: 4px; margin: 8px 0"><strong>Note:</strong> ${ret.notes}</div>` : ''}
            <div style="text-align: center; font-size: 9px; margin-top: 12px">
                <div style="border-bottom: 1px dashed #000; margin-bottom: 6px"></div>
                <div>Returns processed successfully. Thank you!</div>
            </div>
        </body>
        </html>`;

        const win = window.open('', '_blank');
        win.document.write(html);
        win.document.close();
    };

    if (!canView && !isAdmin && session) {
        return (
            <Box sx={{ p: 4, display: "flex", justifyContent: "center" }}>
                <Alert severity="error" variant="filled" sx={{ borderRadius: 2, maxWidth: 600 }}>
                    Access Denied: You do not have permission to view Sale Returns.
                </Alert>
            </Box>
        );
    }


    return (
        <Box sx={{ p: 3 }}>
            {/* Filter controls */}
            <Paper sx={{ p: 2, mb: 3 }}>
                <Grid container spacing={2} alignItems="center">
                    {isAdmin && branches && branches.length > 0 && (
                        <Grid item xs={12} sm={3}>
                            <TextField
                                select
                                fullWidth
                                size="small"
                                label="Branch Store"
                                value={filterBranchId}
                                onChange={(e) => setFilterBranchId(e.target.value)}
                            >
                                <MenuItem value="ALL">All Branches</MenuItem>
                                {branches.map(b => (
                                    <MenuItem key={b.id} value={String(b.id)}>
                                        {b.name} {b.code ? `(${b.code})` : ""}
                                    </MenuItem>
                                ))}
                            </TextField>
                        </Grid>
                    )}
                    <Grid item xs={12} sm={isAdmin && branches.length > 0 ? 3 : 4}>
                        <TextField
                            fullWidth
                            variant="outlined"
                            size="small"
                            placeholder="Search by Return No, Customer..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            InputProps={{
                                startAdornment: <Search size={18} style={{ marginRight: 8, color: "#666" }} />
                            }}
                        />
                    </Grid>
                    <Grid item xs={6} sm={isAdmin && branches.length > 0 ? 2 : 3}>
                        <TextField
                            fullWidth
                            type="date"
                            size="small"
                            label="From"
                            InputLabelProps={{ shrink: true }}
                            value={dateFrom}
                            onChange={(e) => setDateFrom(e.target.value)}
                        />
                    </Grid>
                    <Grid item xs={6} sm={isAdmin && branches.length > 0 ? 2 : 3}>
                        <TextField
                            fullWidth
                            type="date"
                            size="small"
                            label="To"
                            InputLabelProps={{ shrink: true }}
                            value={dateTo}
                            onChange={(e) => setDateTo(e.target.value)}
                        />
                    </Grid>
                    <Grid item xs={12} sm={2} style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <Button
                            variant="contained"
                            color="primary"
                            startIcon={<Plus size={18} />}
                            onClick={() => setOpenAddDialog(true)}
                            fullWidth
                        >
                            New Return
                        </Button>
                    </Grid>
                </Grid>
            </Paper>

            {/* List Table */}
            <TableContainer component={Paper}>
                <Table>
                    <TableHead sx={{ bgcolor: "grey.100" }}>
                        <TableRow>
                            <TableCell>Return Number</TableCell>
                            <TableCell>Customer Name</TableCell>
                            <TableCell>Date</TableCell>
                            <TableCell>Payment Mode</TableCell>
                            <TableCell align="center">Returned Qty</TableCell>
                            <TableCell align="right">Return Amount</TableCell>
                            <TableCell align="center">Actions</TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {paginatedReturns.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={7} align="center">
                                    No sale returns found.
                                </TableCell>
                            </TableRow>
                        ) : (
                            paginatedReturns.map((ret) => {
                                const totalQty = ret.items.reduce((s, i) => s + i.quantity, 0);
                                return (
                                    <TableRow key={ret.id}>
                                        <TableCell style={{ fontWeight: 700, color: '#f59e0b' }}>#{ret.returnNumber}</TableCell>
                                        <TableCell>
                                            <Typography variant="body2" fontWeight={600}>{ret.customer.name}</Typography>
                                            {ret.customer.fatherName && (
                                                <Typography variant="caption" color="text.secondary" display="block">S/O {ret.customer.fatherName}</Typography>
                                            )}
                                            <Box><Typography component="span" variant="caption" sx={{ bgcolor: "#e0e7ff", color: "#4338ca", px: 1, py: 0.2, borderRadius: 1, fontWeight: 700 }}>M# {ret.customer.measurementNo || "—"}</Typography></Box>
                                {ret.customer.address && (
                                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5, whiteSpace: "normal", overflowWrap: "anywhere" }}>
                                        {ret.customer.address}
                                    </Typography>
                                )}
                                        </TableCell>
                                        <TableCell>{new Date(ret.returnDate).toLocaleDateString('en-GB')}</TableCell>
                                        <TableCell>
                                            <Typography variant="body2">
                                                {returnPaymentLabel(ret)}
                                            </Typography>
                                            <Typography variant="caption">
                                                Cash: Rs. {formatMoney(actualCashRefund(ret))}
                                            </Typography>
                                        </TableCell>
                                        <TableCell align="center">{totalQty}</TableCell>
                                        <TableCell align="right" style={{ fontWeight: 700, color: '#dc2626' }}>
                                            Rs. {formatMoney(ret.totalAmount)}
                                        </TableCell>
                                        <TableCell align="center">
                                            <IconButton color="primary" onClick={() => { setSelectedReturn(ret); setOpenViewDialog(true); }}>
                                                <Eye size={18} />
                                            </IconButton>
                                            <IconButton color="warning" onClick={() => handlePrintReceipt(ret)}>
                                                <Printer size={18} />
                                            </IconButton>
                                        </TableCell>
                                    </TableRow>
                                );
                            })
                        )}
                    </TableBody>
                </Table>
                <TablePagination
                    rowsPerPageOptions={[5, 10, 25]}
                    component="div"
                    count={filteredReturns.length}
                    rowsPerPage={rowsPerPage}
                    page={page}
                    onPageChange={(e, newPage) => setPage(newPage)}
                    onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
                />
            </TableContainer>

            {/* Dialog Add Return */}
            <Dialog open={openAddDialog} onClose={() => {
                    if (!submitting) {
                        setLinkedPreview(null);
                        setOpenAddDialog(false);
                    }
                }} maxWidth="md" fullWidth>
                <DialogTitle style={{ fontWeight: 800 }}>Sale Return / Booking Cancellation</DialogTitle>
                <DialogContent dividers>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, width: '100%', pt: 1 }}>
                        
                        <Box sx={{ width: "100%" }}>
                            <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 2 }}>
                                Customer Information
                            </Typography>

                            <Box sx={{
                                display: "grid",
                                gridTemplateColumns: {
                                    xs: "1fr",
                                    sm: "repeat(2, minmax(0, 1fr))",
                                    md: "1.1fr 1fr 1.1fr 1.5fr 0.9fr"
                                },
                                gap: 1.5
                            }}>
                                {[
                                    ["name", "Name"],
                                    ["fatherName", "Father Name"],
                                    ["phone", "Phone Number"],
                                    ["address", "Address"],
                                    ["measurementNo", "Measurement No"]
                                ].map(([field, label]) => (
                                    <TextField
                                        key={field}
                                        fullWidth
                                        size="small"
                                        label={label}
                                        disabled={submitting}
                                        value={selectedCustomer
                                            ? selectedCustomer[field] || ""
                                            : customerFilters[field]}
                                        onChange={e => {
                                            const value = e.target.value;
                                            setLinkedPreview(null);
                                            setCustomerResults([]);
                                            setSelectedCustomer(null);
                                            setCustomerFilters(prev => ({
                                                ...(selectedCustomer
                                                    ? emptyCustomerFilters
                                                    : prev),
                                                [field]: value
                                            }));
                                        }}
                                    />
                                ))}
                            </Box>

                            {selectedCustomer && (
                                <Box sx={{
                                    mt: 1.5,
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    flexWrap: "wrap",
                                    gap: 1
                                }}>
                                    <Typography variant="body2" fontWeight={600}>
                                        Selected: {selectedCustomer.name}
                                        {" "}
                                        <Box component="span" sx={{ color: "#2563eb", fontWeight: 700 }}>
                                            M# {selectedCustomer.measurementNo || "—"}
                                        </Box>
                                    </Typography>
                                    <Button
                                        size="small"
                                        disabled={submitting}
                                        onClick={() => {
                                            setLinkedPreview(null);
                                            setSelectedCustomer(null);
                                            setCustomerFilters(emptyCustomerFilters);
                                            setCustomerResults([]);
                                        }}
                                    >
                                        Change Customer
                                    </Button>
                                </Box>
                            )}

                            {!selectedCustomer && hasActiveCustomerSearch && (
                                <Paper variant="outlined" sx={{ mt: 2, borderRadius: 2, overflow: "hidden" }}>
                                    {searchingCustomer ? (
                                        <Typography sx={{ p: 2 }} color="text.secondary">
                                            Searching customers...
                                        </Typography>
                                    ) : customerSearchError ? (
                                        <Alert severity="error">{customerSearchError}</Alert>
                                    ) : customerResults.length === 0 ? (
                                        <Typography sx={{ p: 2 }} color="text.secondary">
                                            No customers found.
                                        </Typography>
                                    ) : (
                                        <TableContainer sx={{ maxHeight: 250 }}>
                                            <Table size="small" stickyHeader>
                                                <TableHead>
                                                    <TableRow>
                                                        {["Name", "Father Name", "Address", "Measurement No"].map(label => (
                                                            <TableCell key={label} sx={{
                                                                fontWeight: 700,
                                                                bgcolor: "#f3f4f6"
                                                            }}>
                                                                {label}
                                                            </TableCell>
                                                        ))}
                                                    </TableRow>
                                                </TableHead>
                                                <TableBody>
                                                    {customerResults.map(c => (
                                                        <TableRow
                                                            key={c.id}
                                                            hover
                                                            sx={{ cursor: "pointer" }}
                                                            onClick={() => {
                                                                if (submitting) return;
                                                                setLinkedPreview(null);
                                                                setSelectedCustomer(c);
                                                                setCustomerResults([]);
                                                            }}
                                                        >
                                                            <TableCell sx={{ fontWeight: 600 }}>
                                                                {c.name}
                                                            </TableCell>
                                                            <TableCell>{c.fatherName || "—"}</TableCell>
                                                            <TableCell sx={{ overflowWrap: "anywhere" }}>
                                                                {c.address || "—"}
                                                            </TableCell>
                                                            <TableCell sx={{ color: "#2563eb", fontWeight: 700 }}>
                                                                M# {c.measurementNo || "—"}
                                                            </TableCell>
                                                        </TableRow>
                                                    ))}
                                                </TableBody>
                                            </Table>
                                        </TableContainer>
                                    )}
                                </Paper>
                            )}

                            {isAdmin && branches.length > 0 && (
                                <FormControl fullWidth size="small" sx={{ mt: 2 }}>
                                    <InputLabel>Branch Store</InputLabel>
                                    <Select
                                        label="Branch Store"
                                        value={selectedBranchId}
                                        disabled={submitting}
                                        onChange={e => {
                                            setLinkedPreview(null);
                                            setSelectedBranchId(e.target.value);
                                        }}
                                    >
                                        {branches.map(b => (
                                            <MenuItem key={b.id} value={String(b.id)}>
                                                {b.name} {b.code ? `(${b.code})` : ""}
                                            </MenuItem>
                                        ))}
                                    </Select>
                                </FormControl>
                            )}
                        </Box>

                        <LinkedReturnForm
                            key={`${selectedCustomer?.id || 0}-${selectedBranchId}`}
                            customerId={selectedCustomer?.id}
                            branchId={selectedBranchId}
                            onPreview={setLinkedPreview}
                            disabled={submitting}
                        />

                        <TextField
                            fullWidth
                            multiline
                            rows={2}
                            label="Notes"
                            value={notes}
                            disabled={submitting}
                            onChange={e => setNotes(e.target.value)}
                        />

                    </Box>
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2 }}>
                    <Button disabled={submitting} onClick={() => {
                        setLinkedPreview(null);
                        setOpenAddDialog(false);
                    }} color="secondary" sx={{ fontWeight: 600 }}>Cancel</Button>
                    <Button onClick={handleSubmitReturn}
                        disabled={submitting || !linkedPreview}
                        color="primary" variant="contained" sx={{ fontWeight: 600, px: 3 }}>{submitting ? "Saving..." : "Submit Return"}</Button>
                </DialogActions>
            </Dialog>

            {/* Dialog View Return details */}
            <Dialog open={openViewDialog} onClose={() => setOpenViewDialog(false)} maxWidth="sm" fullWidth>
                {selectedReturn && (
                    <>
                        <DialogTitle style={{ fontWeight: 800 }}>Sale Return Details</DialogTitle>
                        <DialogContent dividers>
                            <Box sx={{ mb: 2 }}>
                                <Typography variant="caption" color="textSecondary" display="block">Return ID / Number</Typography>
                                <Typography variant="body1" fontWeight="bold">#{selectedReturn.returnNumber}</Typography>
                            </Box>
                            <Box sx={{ mb: 2 }}>
                                <Typography variant="caption" color="textSecondary" display="block">Customer Name</Typography>
                                <Typography variant="body1" fontWeight="bold">{selectedReturn.customer.name}</Typography>
                                {selectedReturn.customer.fatherName && (
                                    <Typography variant="body2" color="text.secondary">S/O {selectedReturn.customer.fatherName}</Typography>
                                )}
                                <Box><Typography component="span" variant="caption" sx={{ bgcolor: "#e0e7ff", color: "#4338ca", px: 1, py: 0.2, borderRadius: 1, fontWeight: 700 }}>M# {selectedReturn.customer.measurementNo || "—"}</Typography></Box>
                                {selectedReturn.customer.address && (
                                    <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5, whiteSpace: "normal", overflowWrap: "anywhere" }}>
                                        {selectedReturn.customer.address}
                                    </Typography>
                                )}
                            </Box>
                            <Grid container spacing={2} sx={{ mb: 2 }}>
                                <Grid item xs={6}>
                                    <Typography variant="caption" color="textSecondary" display="block">Date</Typography>
                                    <Typography variant="body1">{new Date(selectedReturn.returnDate).toLocaleDateString('en-GB')}</Typography>
                                </Grid>
                                <Grid item xs={6}>
                                    <Typography variant="caption" color="textSecondary" display="block">Payment Mode</Typography>
                                    <Typography variant="body1">{returnPaymentLabel(selectedReturn)} {selectedReturn.bank ? `(${selectedReturn.bank.name})` : ""}</Typography>
                                </Grid>
                            </Grid>

                            <Typography variant="subtitle2" style={{ fontWeight: 800, marginBottom: '6px' }}>Returned Products</Typography>
                            <TableContainer component={Paper} variant="outlined" sx={{ mb: 2 }}>
                                <Table size="small">
                                    <TableHead sx={{ bgcolor: 'grey.50' }}>
                                        <TableRow>
                                            <TableCell>Product</TableCell>
                                            <TableCell align="center">Qty</TableCell>
                                            <TableCell align="right">Price</TableCell>
                                            <TableCell align="right">Total</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {selectedReturn.items.map((item) => (
                                            <TableRow key={item.id}>
                                                <TableCell>{(item.product?.name || "Stitching Cancellation")}</TableCell>
                                                <TableCell align="center">{item.quantity}</TableCell>
                                                <TableCell align="right">Rs. {formatMoney(parseFloat(item.unitPrice))}</TableCell>
                                                <TableCell align="right" style={{ fontWeight: 700 }}>Rs. {formatMoney(parseFloat(item.totalPrice))}</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>

                            <Box sx={{ mb: 2, textAlign: 'right' }}>
                                <Typography variant="caption" color="textSecondary" display="block">Return Total</Typography>
                                <Typography variant="h6" fontWeight="bold" color="error.main">Rs. {formatMoney(selectedReturn.totalAmount)}</Typography>
                                <Typography variant="subtitle2" sx={{ mt: 1 }}>
                                    Actual Cash Refunded
                                </Typography>
                                <Typography variant="h6" fontWeight="bold">
                                    Rs. {formatMoney(actualCashRefund(selectedReturn))}
                                </Typography>
                                {selectedReturn.bookingId && (
                                    <Typography variant="caption">
                                        Linked Booking ID: {selectedReturn.bookingId}
                                    </Typography>
                                )}
                            </Box>

                            {selectedReturn.notes && (
                                <Box sx={{ p: 1.5, border: '1px dotted #ccc', borderRadius: 2, bgcolor: 'grey.50' }}>
                                    <Typography variant="caption" color="textSecondary" display="block">Notes</Typography>
                                    <Typography variant="body2">{selectedReturn.notes}</Typography>
                                </Box>
                            )}
                        </DialogContent>
                        <DialogActions>
                            <Button startIcon={<Printer />} variant="outlined" color="primary" onClick={() => handlePrintReceipt(selectedReturn)}>Print Receipt</Button>
                            <Button onClick={() => setOpenViewDialog(false)} color="secondary">Close</Button>
                        </DialogActions>
                    </>
                )}
            </Dialog>

            {/* Notification Snackbar */}
            <Snackbar
                open={snackbar.open}
                autoHideDuration={4000}
                onClose={() => setSnackbar(prev => ({ ...prev, open: false }))}
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            >
                <Alert severity={snackbar.severity} sx={{ width: "100%" }}>
                    {snackbar.message}
                </Alert>
            </Snackbar>
        </Box>
    );
}
