"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
    Box, Paper, Typography, Button, TextField,
    MenuItem, Alert, Stack, Table, TableHead,
    TableBody, TableRow, TableCell, TableContainer,
    Dialog, DialogTitle, DialogContent, DialogActions,
    CircularProgress, Chip
} from "@mui/material";

const branchName = id =>
    Number(id) === 1 ? "Dinga" :
    Number(id) === 2 ? "Kharian" : "-";

const urduBranch = id =>
    Number(id) === 1 ? "ڈنگہ" :
    Number(id) === 2 ? "کھاریاں" : "-";

const money = value => "Rs. " + Number(value || 0).toLocaleString("en-PK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});

const dateTime = value => value
    ? new Date(value).toLocaleString("en-GB", {
        timeZone: "Asia/Karachi"
    })
    : "-";

export default function SettlementClient() {
    const [data, setData] = useState(null);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [busy, setBusy] = useState(false);
    const [open, setOpen] = useState(false);
    const [amount, setAmount] = useState("");
    const [method, setMethod] = useState("CASH");
    const [referenceNo, setReferenceNo] = useState("");
    const [remarks, setRemarks] = useState("");
    const [reverseId, setReverseId] = useState(null);
    const [reason, setReason] = useState("");
    const requestId = useRef(null);
    const submitting = useRef(false);

    const load = useCallback(async () => {
        try {
            const res = await fetch("/api/interbranch-settlements", {
                cache: "no-store"
            });
            const result = await res.json();
            if (!res.ok) throw new Error(result.error);
            setData(result);
        } catch (e) {
            setError(e.message);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const b = data?.balances;

    const printReport = () => {
        const escape = value => String(value ?? "-")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#39;");

        const rows = data.settlements.map(s => `
            <tr>
                <td>${s.id}</td>
                <td>${escape(dateTime(s.settledAt))}</td>
                <td>${branchName(s.fromBranchId)}</td>
                <td>${branchName(s.toBranchId)}</td>
                <td>${money(s.amount)}</td>
                <td>${escape(s.paymentMethod)}</td>
                <td>${escape(s.referenceNo)}</td>
                <td>${escape(s.remarks)}</td>
                <td>${escape(s.createdByName)}</td>
                <td>${s.reversedAt
                    ? "REVERSED - " + escape(dateTime(s.reversedAt)) +
                      " - Admin: " + escape(s.reversedByName) +
                      " - " + escape(s.reversalReason)
                    : "SETTLED"}</td>
            </tr>
        `).join("");

        const win = window.open("", "_blank");
        if (!win) {
            setError("Please allow pop-ups to print the report.");
            return;
        }

        win.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>Interbranch Settlement Report</title>
                <style>
                    @page { size: A4 landscape; margin: 10mm; }
                    body { font-family: Arial, sans-serif; font-size: 11px; }
                    h1, h2, .center { text-align: center; }
                    table { width: 100%; border-collapse: collapse; }
                    th, td { border: 1px solid #777; padding: 6px;
                        overflow-wrap: anywhere; }
                    th { background: #eee; }
                    thead { display: table-header-group; }
                    tr { break-inside: avoid; }
                    .summary { margin: 20px 0; line-height: 1.8; }
                </style>
            </head>
            <body>
                <h1>GRACE TAILORS &amp; CLOTH HOUSE</h1>
                <h2>Interbranch Settlement Report</h2>
                <div class="center">
                    Dinga (GR) &amp; Kharian (GC)
                </div>
                <div class="center">
                    Printed: ${escape(dateTime(new Date()))}
                </div>

                <div class="summary">
                    Dinga collected for Kharian: ${money(b.dingaCollected)}<br>
                    Dinga settled: ${money(b.dingaSettled)}<br>
                    Kharian collected for Dinga: ${money(b.kharianCollected)}<br>
                    Kharian settled: ${money(b.kharianSettled)}<br>
                    <strong>Net outstanding: ${money(b.netOutstanding)}</strong><br>
                    ${b.payableFromBranchId
                        ? branchName(b.payableFromBranchId) +
                          " payable to " + branchName(b.payableToBranchId)
                        : "دونوں برانچوں کا حساب برابر ہے۔"}
                </div>

                <table>
                    <thead>
                        <tr>
                            <th>ID</th><th>Date &amp; Time</th>
                            <th>From</th><th>To</th>
                            <th>Amount</th><th>Method</th>
                            <th>Reference</th><th>Remarks</th>
                            <th>Admin</th><th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${rows || '<tr><td colspan="10">No settlements recorded</td></tr>'}
                    </tbody>
                </table>
            </body>
            </html>
        `);

        win.document.close();
        win.focus();
        win.print();
    };

    const startSettlement = () => {
        requestId.current = crypto.randomUUID();
        setAmount(b.netOutstanding);
        setMethod("CASH");
        setReferenceNo("");
        setRemarks("");
        setError("");
        setSuccess("");
        setOpen(true);
    };

    const submit = async () => {
        if (submitting.current) return;
        submitting.current = true;
        setBusy(true);
        setError("");
        try {
            const res = await fetch("/api/interbranch-settlements", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    requestId: requestId.current,
                    fromBranchId: b.payableFromBranchId,
                    toBranchId: b.payableToBranchId,
                    amount,
                    paymentMethod: method,
                    referenceNo,
                    remarks
                })
            });
            const result = await res.json();
            if (!res.ok) throw new Error(result.error);
            setOpen(false);
            setSuccess("Settlement recorded successfully.");
            await load();
        } catch (e) {
            setError(e.message);
        } finally {
            submitting.current = false;
            setBusy(false);
        }
    };

    const reverse = async () => {
        if (submitting.current) return;
        submitting.current = true;
        setBusy(true);
        setError("");
        try {
            const res = await fetch(
                `/api/interbranch-settlements/${reverseId}/reverse`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ reason })
                }
            );
            const result = await res.json();
            if (!res.ok) throw new Error(result.error);
            setReverseId(null);
            setSuccess("Settlement reversed successfully.");
            await load();
        } catch (e) {
            setError(e.message);
        } finally {
            submitting.current = false;
            setBusy(false);
        }
    };

    return (
        <Box sx={{ p: 2 }}>
            <Stack direction="row" justifyContent="space-between"
                alignItems="center" sx={{ mb: 3 }}>
                <Typography variant="h5" fontWeight={700}>
                    Interbranch Settlements
                </Typography>
                <Stack direction="row" spacing={1}>
                    <Button onClick={load} disabled={busy || open || reverseId !== null}>Refresh</Button>
                    <Button variant="outlined"
                        disabled={!data || busy}
                        onClick={printReport}>
                        Print Report
                    </Button>
                </Stack>
            </Stack>

            {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}

            {!b ? <CircularProgress /> : <>
                <Box sx={{
                    display: "grid",
                    gridTemplateColumns: {
                        xs: "1fr", md: "repeat(3, 1fr)"
                    },
                    gap: 2, mb: 3
                }}>
                    {[{
                        title: "ڈنگہ نے کھاریاں کے لیے رقم وصول کی",
                        collected: b.dingaCollected,
                        settled: b.dingaSettled,
                        outstanding: b.dingaOutstanding
                    }, {
                        title: "کھاریاں نے ڈنگہ کے لیے رقم وصول کی",
                        collected: b.kharianCollected,
                        settled: b.kharianSettled,
                        outstanding: b.kharianOutstanding
                    }].map(item => (
                        <Paper key={item.title} variant="outlined" sx={{ p: 2 }}>
                            <Typography lang="ur" dir="rtl" sx={{
                                fontFamily: '"Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", Tahoma, sans-serif',
                                fontSize: 22,
                                fontWeight: 600,
                                lineHeight: 2.4,
                                color: "text.primary",
                                textAlign: "right"
                            }}>
                                {item.title}
                            </Typography>
                            <Typography variant="h5" fontWeight={700}>
                                {money(item.collected)}
                            </Typography>
                            <Typography variant="body2">
                                Amount Settled: {money(item.settled)}
                            </Typography>
                            <Typography variant="body2">
                                Collection minus settlement: {money(item.outstanding)}
                            </Typography>
                        </Paper>
                    ))}

                    <Paper variant="outlined" sx={{ p: 2 }}>
                        <Typography color="text.secondary">
                            Net Outstanding
                        </Typography>
                        <Typography variant="h5" fontWeight={700}>
                            {money(b.netOutstanding)}
                        </Typography>
                        <Typography lang="ur" dir="rtl" sx={{
                            mb: 2,
                            fontFamily: '"Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", Tahoma, sans-serif',
                            fontSize: 22,
                            fontWeight: 600,
                            lineHeight: 2.4,
                            color: "text.primary"
                        }}>
                            {b.payableFromBranchId
                                ? `${urduBranch(b.payableFromBranchId)} برانچ نے ${urduBranch(b.payableToBranchId)} برانچ کو یہ رقم دینی ہے۔`
                                : "دونوں برانچوں کا حساب برابر ہے۔"}
                        </Typography>
                        <Button variant="contained"
                            disabled={!b.payableFromBranchId || busy}
                            onClick={startSettlement}>
                            Record Settlement
                        </Button>
                    </Paper>
                </Box>

                <Typography variant="h6" sx={{ mb: 2 }}>
                    Settlement History
                </Typography>

                <TableContainer component={Paper} variant="outlined">
                    <Table size="small">
                        <TableHead>
                            <TableRow>
                                {["ID", "Date & Time", "From", "To",
                                    "Amount", "Method", "Reference",
                                    "Remarks", "Admin", "Status",
                                    "Action"].map(h =>
                                    <TableCell key={h}>{h}</TableCell>
                                )}
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {data.settlements.map(s => (
                                <TableRow key={s.id}>
                                    <TableCell>{s.id}</TableCell>
                                    <TableCell>{dateTime(s.settledAt)}</TableCell>
                                    <TableCell>{branchName(s.fromBranchId)}</TableCell>
                                    <TableCell>{branchName(s.toBranchId)}</TableCell>
                                    <TableCell>{money(s.amount)}</TableCell>
                                    <TableCell>{s.paymentMethod}</TableCell>
                                    <TableCell>{s.referenceNo || "-"}</TableCell>
                                    <TableCell>{s.remarks || "-"}</TableCell>
                                    <TableCell>{s.createdByName}</TableCell>
                                    <TableCell>
                                        <Chip size="small"
                                            color={s.reversedAt ? "error" : "success"}
                                            label={s.reversedAt ? "Reversed" : "Settled"} />
                                        {s.reversedAt && <Box sx={{ mt: 1 }}>
                                            <Typography variant="caption" display="block">
                                                {dateTime(s.reversedAt)}
                                            </Typography>
                                            <Typography variant="caption" display="block">
                                                Admin: {s.reversedByName}
                                            </Typography>
                                            <Typography variant="caption">
                                                {s.reversalReason}
                                            </Typography>
                                        </Box>}
                                    </TableCell>
                                    <TableCell>
                                        {!s.reversedAt && <Button
                                            size="small" color="error"
                                            disabled={busy}
                                            onClick={() => {
                                                setError("");
                                                setReason("");
                                                setReverseId(s.id);
                                            }}>
                                            Reverse
                                        </Button>}
                                    </TableCell>
                                </TableRow>
                            ))}
                            {!data.settlements.length && <TableRow>
                                <TableCell colSpan={11} align="center">
                                    No settlements recorded
                                </TableCell>
                            </TableRow>}
                        </TableBody>
                    </Table>
                </TableContainer>
            </>}

            <Dialog open={open} fullWidth maxWidth="sm"
                onClose={() => !busy && setOpen(false)}>
                <DialogTitle>Record Interbranch Settlement</DialogTitle>
                <DialogContent>
                    <Stack spacing={2} sx={{ pt: 1 }}>
                        {error && <Alert severity="error">{error}</Alert>}
                        <Alert severity="info">
                            {branchName(b?.payableFromBranchId)} to {branchName(b?.payableToBranchId)}
                            {" - Outstanding: "}{money(b?.netOutstanding)}
                        </Alert>
                        <TextField label="Settlement Amount" type="number"
                            value={amount}
                            disabled={busy}
                            onChange={e => setAmount(e.target.value)}
                            inputProps={{ min: 0.01, step: 0.01 }} />
                        <TextField select label="Payment Method"
                            value={method} disabled={busy}
                            onChange={e => setMethod(e.target.value)}>
                            <MenuItem value="CASH">Cash</MenuItem>
                            <MenuItem value="BANK">Bank Transfer</MenuItem>
                        </TextField>
                        <TextField label="Reference Number"
                            required={method === "BANK"}
                            value={referenceNo} disabled={busy}
                            onChange={e => setReferenceNo(e.target.value)} />
                        <TextField label="Remarks" multiline rows={3}
                            value={remarks} disabled={busy}
                            onChange={e => setRemarks(e.target.value)} />
                        <Paper variant="outlined" sx={{ p: 2 }}>
                            <Typography>Remaining After Payment</Typography>
                            <Typography variant="h5" fontWeight={700}>
                                {Number(amount) > 0 &&
                                 Number(amount) <= Number(b?.netOutstanding)
                                    ? money(Number(b.netOutstanding) - Number(amount))
                                    : "—"}
                            </Typography>
                        </Paper>
                        <Alert severity="warning">
                            Confirm only after the money has actually been transferred.
                        </Alert>
                    </Stack>
                </DialogContent>
                <DialogActions>
                    <Button disabled={busy} onClick={() => setOpen(false)}>
                        Cancel
                    </Button>
                    <Button variant="contained" onClick={submit}
                        disabled={busy || !(Number(amount) > 0) ||
                            Number(amount) > Number(b?.netOutstanding) ||
                            (method === "BANK" && !referenceNo.trim())}>
                        Confirm Settlement
                    </Button>
                </DialogActions>
            </Dialog>

            <Dialog open={reverseId !== null} fullWidth maxWidth="sm"
                onClose={() => !busy && setReverseId(null)}>
                <DialogTitle>Reverse Settlement #{reverseId}</DialogTitle>
                <DialogContent>
                    <Stack spacing={2} sx={{ pt: 1 }}>
                        {error && <Alert severity="error">{error}</Alert>}
                        <Alert severity="warning">
                            This restores the outstanding liability.
                            It does not physically return money.
                            The original record will remain in history.
                        </Alert>
                        <TextField label="Reversal Reason" required
                            multiline rows={3} value={reason}
                            disabled={busy}
                            onChange={e => setReason(e.target.value)} />
                    </Stack>
                </DialogContent>
                <DialogActions>
                    <Button disabled={busy} onClick={() => setReverseId(null)}>
                        Cancel
                    </Button>
                    <Button color="error" variant="contained"
                        disabled={busy || reason.trim().length < 5}
                        onClick={reverse}>
                        Confirm Reversal
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}
