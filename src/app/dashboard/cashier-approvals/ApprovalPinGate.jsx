"use client";

import { useState } from "react";
import {
    Alert, Box, Button, Paper, TextField,
    Typography, CircularProgress, MenuItem
} from "@mui/material";
import { LockKeyhole } from "lucide-react";
import CashierApprovalsClient from "./CashierApprovalsClient";

export default function ApprovalPinGate({
    branches = [],
    initialBranchId = ""
}) {
    const [pin, setPin] = useState("");
    const [token, setToken] = useState("");
    const [branchId, setBranchId] = useState(
        String(initialBranchId || "")
    );
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const unlock = async e => {
        e.preventDefault();

        if (loading) return;

        if (!/^\d{4}$/.test(pin)) {
            setError("Enter your 4-digit PIN.");
            return;
        }

        if (!branchId) {
            setError("Select a branch.");
            return;
        }

        setLoading(true);
        setError("");

        try {
            const response = await fetch("/api/approval-pin", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    action: "VERIFY",
                    branchId: Number(branchId),
                    pin
                })
            });

            const data = await response.json();

            if (!response.ok || !data.token) {
                throw new Error(
                    data.error || "Could not unlock page."
                );
            }

            setToken(data.token);
            setPin("");
        } catch (err) {
            setError(err.message);
            setPin("");
        } finally {
            setLoading(false);
        }
    };

    if (token) {
        return (
            <CashierApprovalsClient
                approvalToken={token}
                approvalBranchId={Number(branchId)}
                onLock={() => setToken("")}
            />
        );
    }

    return (
        <Box sx={{
            minHeight: "65vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            p: 2
        }}>
            <Paper
                variant="outlined"
                sx={{
                    width: "100%",
                    maxWidth: 380,
                    p: 4,
                    textAlign: "center",
                    borderRadius: 3
                }}
            >
                <LockKeyhole size={42} />

                <Typography variant="h5"
                    fontWeight={800} mt={2}>
                    Cashier Approvals
                </Typography>

                <Typography color="text.secondary"
                    variant="body2" mt={1} mb={3}>
                    Enter your branch security PIN.
                </Typography>

                <Box component="form" onSubmit={unlock}>
                    {branches.length > 0 && (
                        <TextField
                            select
                            fullWidth
                            label="Branch"
                            value={branchId}
                            disabled={loading}
                            onChange={e => {
                                setBranchId(e.target.value);
                                setPin("");
                                setError("");
                            }}
                            sx={{ mb: 2 }}
                        >
                            {branches.map(branch => (
                                <MenuItem key={branch.id}
                                    value={String(branch.id)}>
                                    {branch.name}
                                </MenuItem>
                            ))}
                        </TextField>
                    )}

                    <TextField
                        fullWidth
                        autoFocus
                        label="4-digit PIN"
                        type="password"
                        value={pin}
                        disabled={loading}
                        onChange={e => setPin(
                            e.target.value
                                .replace(/\D/g, "")
                                .slice(0, 4)
                        )}
                        inputProps={{
                            maxLength: 4,
                            inputMode: "numeric",
                            autoComplete: "off",
                            style: {
                                textAlign: "center",
                                fontSize: 26,
                                letterSpacing: 12
                            }
                        }}
                    />

                    {error && (
                        <Alert severity="error"
                            sx={{ mt: 2 }}>
                            {error}
                        </Alert>
                    )}

                    <Button
                        type="submit"
                        variant="contained"
                        fullWidth
                        disabled={loading || pin.length !== 4}
                        sx={{ mt: 2, py: 1.3 }}
                    >
                        {loading
                            ? <CircularProgress size={22} />
                            : "Unlock"}
                    </Button>
                </Box>

                <Typography variant="caption"
                    color="text.secondary"
                    display="block" mt={3}>
                    Forgot your PIN? Contact Admin.
                </Typography>
            </Paper>
        </Box>
    );
}
