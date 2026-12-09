"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { isUserAdmin } from "@/lib/permissions";
import {
    Dialog, DialogTitle, DialogContent, DialogActions,
    Button, Typography, Box, Alert, Checkbox,
    FormControlLabel, CircularProgress, Divider
} from "@mui/material";

export default function MeasurementSyncDialog({
    customerId,
    branchId: requestedBranchId,
    onClose,
    onUpdated,
    bookingId = null
}) {
    const { data: session } = useSession();
    const isAdmin = isUserAdmin(session);
    const [chosenBranch, setChosenBranch] = useState("");
    const [branches, setBranches] = useState([]);

    const branchId = isAdmin
        ? (bookingId ? requestedBranchId : chosenBranch)
        : session?.user?.branchId;

    useEffect(() => {
        if (!isAdmin || bookingId) return;

        const controller = new AbortController();

        fetch("/api/branches", {
            cache: "no-store",
            signal: controller.signal
        })
            .then(res => {
                if (!res.ok) throw new Error("Unable to load branches.");
                return res.json();
            })
            .then(data => {
                setBranches(Array.isArray(data)
                    ? data.filter(b => b.isActive !== false)
                    : []);
            })
            .catch(err => {
                if (err.name !== "AbortError") {
                    setError(err.message);
                }
            });

        return () => controller.abort();
    }, [isAdmin, bookingId]);

    const [preview, setPreview] = useState(null);
    const [selected, setSelected] = useState([]);
    const [otherBranch, setOtherBranch] = useState(null);
    const [acknowledged, setAcknowledged] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const loadPreview = async () => {
        if (!branchId || !Number.isInteger(Number(branchId))) {
            setError("Please select one branch before updating measurements.");
            return;
        }

        setLoading(true);
        setError("");
        try {
            const res = await fetch(
                `/api/measurements/sync?customerId=${customerId}&branchId=${encodeURIComponent(branchId)}`,
                { cache: "no-store" }
            );
            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.error);
            }

            const bookings = bookingId
                ? data.bookings.filter(
                    b => Number(b.bookingId) === Number(bookingId)
                )
                : data.bookings;

            setPreview({ ...data, bookings });
            setSelected(bookings.map(b => b.bookingId));
        } catch (err) {
            setError(err.message || "ناپ چیک نہیں ہو سکے۔");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (!customerId) return;

        setPreview(null);
        setSelected([]);
        setOtherBranch(null);
        setAcknowledged(false);
        setError("");

        if (Number(branchId) > 0) {
            loadPreview();
        }
    }, [customerId, bookingId, branchId]);

    const ready = Boolean(bookingId) ||
        (otherBranch !== null &&
            (otherBranch === false || acknowledged));

    const updateSelected = async () => {
        if (!preview || Number(preview.branchId) !== Number(branchId)) {
            setError("Please reload the selected branch.");
            return;
        }

        setLoading(true);
        setError("");

        try {
            const res = await fetch("/api/measurements/sync", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    customerId,
                    branchId: Number(branchId),
                    bookingIds: selected,
                    revision: preview.revision
                })
            });

            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.error);
            }

            onUpdated?.(data);

            onClose();
        } catch (err) {
            setError(err.message || "ناپ تبدیل نہیں ہو سکے۔");
        } finally {
            setLoading(false);
        }
    };

    return (
        <Dialog
            open={Boolean(customerId)}
            fullWidth
            maxWidth="md"
            disableEscapeKeyDown
        >
            <DialogTitle sx={{
                fontSize: "24px",
                fontWeight: 700,
                px: 3,
                py: 2.5,
                borderBottom: "1px solid",
                borderColor: "divider"
            }}>
                {bookingId
                    ? "Refresh Measurements"
                    : "Update Booking Measurements"}
            </DialogTitle>

            <DialogContent sx={{
                px: { xs: 2, sm: 3 },
                py: 3,
                "& [dir='rtl']": {
                    fontFamily: "'Noto Nastaliq Urdu', 'Noto Naskh Arabic', 'Urdu Typesetting', 'Segoe UI', Tahoma, sans-serif",
                    fontSize: "22px",
                    fontWeight: 500,
                    lineHeight: 2.4,
                    textAlign: "right",
                    direction: "rtl",
                    letterSpacing: "normal",
                    width: "100%"
                },
                "& .MuiAlert-root": {
                    p: 2,
                    borderRadius: 2
                },
                "& .MuiAlert-message": {
                    width: "100%",
                    fontSize: "17px"
                },
                "& .MuiButton-root": {
                    fontSize: "16px",
                    fontWeight: 600,
                    minHeight: "46px",
                    minWidth: "100px",
                    px: 2.5,
                    textTransform: "none"
                },
                "& .MuiCheckbox-root .MuiSvgIcon-root": {
                    fontSize: "28px"
                },
                "& .MuiFormControlLabel-label": {
                    fontSize: "16px"
                },
                "& .MuiTypography-body2:not([dir='rtl'])": {
                    fontSize: "16px"
                },
                "& .MuiTypography-caption": {
                    fontSize: "14px"
                }
            }}>
                {Boolean(preview?.blockedBookings?.filter(b =>
                    !bookingId ||
                    Number(b.bookingId) === Number(bookingId)
                ).length) && (
                    <Alert severity="warning" sx={{ mb: 2 }}>
                        <Typography variant="body2" dir="rtl">
                            درج ذیل بکنگز میں پہلے واپس یا منسوخ کیے گئے
                            سوٹوں کے پرانے ناپ محفوظ نہیں ہیں۔
                            اس لیے باقی متعلقہ سوٹوں کے ناپ تبدیل نہیں کیے جا سکتے۔
                        </Typography>

                        {preview.blockedBookings
                            .filter(b => !bookingId ||
                                Number(b.bookingId) === Number(bookingId))
                            .map(b => (
                                <Typography
                                    key={b.bookingId}
                                    variant="body2"
                                    sx={{ mt: 1, fontWeight: 600 }}
                                >
                                    {b.bookingNumber} — {b.blockedSuits} suits
                                </Typography>
                            ))}
                    </Alert>
                )}

                {isAdmin && !bookingId && (
                    <Box sx={{ mb: 2 }}>
                        <Typography dir="rtl" sx={{ mb: 1 }}>
                            وہ برانچ منتخب کریں جس کی بکنگز کے ناپ تبدیل کرنے ہیں۔
                        </Typography>

                        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                            {branches.map(branch => (
                                <Button
                                    key={branch.id}
                                    variant={String(chosenBranch) === String(branch.id)
                                        ? "contained" : "outlined"}
                                    disabled={loading}
                                    onClick={() => setChosenBranch(String(branch.id))}
                                >
                                    {branch.code || branch.name}
                                </Button>
                            ))}
                        </Box>
                    </Box>
                )}

                {!bookingId && (
                    <>
                        <Alert severity="warning" sx={{ mb: 2 }}>
                            <Typography dir="rtl">
                                گاہک سے ضرور پوچھیں کہ کیا ان کا
                                دوسری برانچ میں بھی کوئی آرڈر
                                سلائی کے لیے موجود ہے؟
                            </Typography>
                        </Alert>

                        <Box sx={{ display: "flex", gap: 2, mb: 2 }}>
                            <Button
                                fullWidth
                                variant={otherBranch === true
                                    ? "contained" : "outlined"}
                                disabled={loading}
                                onClick={() => {
                                    setOtherBranch(true);
                                    setAcknowledged(false);
                                }}
                            >
                                Yes
                            </Button>

                            <Button
                                fullWidth
                                variant={otherBranch === false
                                    ? "contained" : "outlined"}
                                disabled={loading}
                                onClick={() => setOtherBranch(false)}
                            >
                                No
                            </Button>
                        </Box>

                        {otherBranch === true && (
                            <Alert severity="warning" sx={{ mb: 2 }}>
                                <Typography dir="rtl">
                                    دوسری برانچ کے عملے کو لازمی
                                    اطلاع دیں کہ اس گاہک کے ناپ
                                    تبدیل ہو گئے ہیں۔
                                </Typography>

                                <Typography dir="rtl" sx={{ mt: 1 }}>
                                    دوسری برانچ کی پہلے سے موجود
                                    بکنگز کے ناپ خود بخود تبدیل
                                    نہیں ہوں گے۔
                                </Typography>

                                <Button
                                    sx={{ mt: 1 }}
                                    variant={acknowledged
                                        ? "contained" : "outlined"}
                                    disabled={acknowledged}
                                    onClick={() => setAcknowledged(true)}
                                >
                                    {acknowledged
                                        ? "Acknowledged"
                                        : "OK, Understood"}
                                </Button>
                            </Alert>
                        )}

                        <Divider sx={{ my: 2 }} />
                    </>
                )}

                {error && (
                    <Alert severity="error" sx={{ mb: 2 }}>
                        {error}
                        <Button
                            disabled={loading}
                            onClick={loadPreview}
                        >
                            Retry
                        </Button>
                    </Alert>
                )}

                {loading && (
                    <Box sx={{ textAlign: "center", p: 2 }}>
                        <CircularProgress size={25} />
                    </Box>
                )}

                {preview && (
                    <>
                        <Alert severity="info" sx={{ mb: 2 }}>
                            <Typography dir="rtl">
                                {preview.isAdmin
                                    ? "صرف منتخب بکنگز کے باقی سوٹوں کے ناپ تبدیل ہوں گے۔"
                                    : "صرف موجودہ برانچ کی منتخب بکنگز کے ناپ تبدیل ہوں گے۔ دوسری برانچ کی پہلے سے موجود بکنگز کے ناپ تبدیل نہیں ہوں گے۔"}
                            </Typography>

                            <Typography dir="rtl" sx={{ mt: 1 }}>
                                ڈیلیور یا واپس کیے گئے سوٹوں،
                                قیمتوں اور حساب کتاب میں کوئی
                                تبدیلی نہیں ہوگی۔
                            </Typography>
                        </Alert>

                        {preview.bookings.length === 0 ? (
                            <Typography dir="rtl" sx={{ py: 2 }}>
                                کوئی ایسی بکنگ موجود نہیں جس کے
                                ناپ تبدیل کرنے کی ضرورت ہو۔
                            </Typography>
                        ) : (
                            <>
                                <Typography dir="rtl" sx={{ mb: 1 }}>
                                    وہ بکنگز منتخب کریں جن کے باقی
                                    سوٹوں کے ناپ تبدیل کرنے ہیں۔
                                </Typography>

                                {preview.bookings.map(b => (
                                    <Box
                                        key={b.bookingId}
                                        sx={{
                                            border: "1px solid",
                                            borderColor: "divider",
                                            borderRadius: 2,
                                            p: 1.5,
                                            mb: 1
                                        }}
                                    >
                                        <FormControlLabel
                                            control={
                                                <Checkbox
                                                    checked={selected.includes(
                                                        b.bookingId
                                                    )}
                                                    disabled={loading}
                                                    onChange={e => {
                                                        setSelected(prev =>
                                                            e.target.checked
                                                                ? [...prev, b.bookingId]
                                                                : prev.filter(
                                                                    id => id !== b.bookingId
                                                                )
                                                        );
                                                    }}
                                                />
                                            }
                                            label={
                                                <Box>
                                                    <Typography fontWeight={700}>
                                                        {b.bookingNumber}
                                                    </Typography>
                                                    <Typography variant="body2">
                                                        {String(b.bookingDate || "").slice(0, 10)}
                                                        {" · "}
                                                        {b.eligibleSuits} of {b.totalSuits} suits
                                                    </Typography>
                                                    <Typography
                                                        variant="caption"
                                                        color="text.secondary"
                                                    >
                                                        {b.branchId === 1
                                                            ? "GR — Dinga"
                                                            : b.branchId === 2
                                                                ? "GC — Kharian"
                                                                : `Branch ${b.branchId}`}
                                                    </Typography>
                                                </Box>
                                            }
                                        />
                                    </Box>
                                ))}
                            </>
                        )}
                    </>
                )}
            </DialogContent>

            <DialogActions sx={{
                px: 3,
                py: 2.5,
                gap: 1,
                borderTop: "1px solid",
                borderColor: "divider",
                "& .MuiButton-root": {
                    fontSize: "16px",
                    fontWeight: 600,
                    minHeight: "46px",
                    px: 3,
                    textTransform: "none"
                }
            }}>
                <Button
                    disabled={!ready || loading}
                    onClick={onClose}
                >
                    {bookingId
                        ? "Cancel"
                        : preview?.bookings.length === 0
                            ? "Done" : "Skip"}
                </Button>

                {Boolean(preview?.bookings.length) && (
                    <Button
                        variant="contained"
                        disabled={
                            !ready || loading ||
                            !selected.length || Boolean(error)
                        }
                        onClick={updateSelected}
                    >
                        {bookingId
                            ? "Refresh Measurements"
                            : `Update Selected (${selected.length})`}
                    </Button>
                )}
            </DialogActions>
        </Dialog>
    );
}
