"use client";
import { wholeBooking } from "@/lib/wholeRupees.mjs";

import { useState, useEffect } from "react";
import {
    Box, Typography, TextField, MenuItem,
    Alert, Divider, Button
} from "@mui/material";
import { formatMoney } from "@/lib/formatMoney.mjs";

export default function LinkedReturnForm({
    customerId, branchId, onPreview, disabled
}) {
    const [bookings, setBookings] = useState([]);
    const [bookingId, setBookingId] = useState("");
    const [bookingSearch, setBookingSearch] = useState("");
    const [quantities, setQuantities] = useState({});
    const [refund, setRefund] = useState("0");
    const [preview, setPreview] = useState(null);
    const [maximumRefund, setMaximumRefund] = useState(null);
    const [walkIn, setWalkIn] = useState(false);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const booking = bookings.find(
        b => String(b.id) === bookingId
    );

    const money = n => `Rs. ${formatMoney(Number(n || 0))}`;

    useEffect(() => {
        const controller = new AbortController();

        setMaximumRefund(null);
        setBookingSearch("");
        setWalkIn(false);
        setBookings([]);
        setBookingId("");
        setQuantities({});
        setRefund("0");
        setPreview(null);
        setError("");
        onPreview(null);

        if (!customerId || !branchId) {
            setLoading(false);
            return;
        }

        setLoading(true);

        fetch(
            `/api/sale-returns/eligible-bookings?customerId=${customerId}&branchId=${branchId}`,
            { signal: controller.signal, cache: "no-store" }
        ).then(async res => {
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            if (!controller.signal.aborted) setBookings(data);
        }).catch(err => {
            if (!controller.signal.aborted) setError(err.message);
        }).finally(() => {
            if (!controller.signal.aborted) setLoading(false);
        });

        return () => controller.abort();
    }, [customerId, branchId, onPreview]);

    useEffect(() => {
        const controller = new AbortController();

        setPreview(null);
        onPreview(null);

        if (!booking) return;

        setError("");

        const items = Object.entries(quantities)
            .filter(([, qty]) => Number(qty) > 0)
            .map(([id, qty]) => ({
                bookingItemId: Number(id),
                quantity: qty
            }));

        if (!items.length) return;

        if (Object.values(quantities).some(q =>
            !Number.isFinite(Number(q)) || Number(q) < 0
        )) {
            setError("Invalid return quantity.");
            return;
        }

        if (items.some(i =>
            Number(i.quantity) > Number(
                booking.items.find(x =>
                    x.id === i.bookingItemId
                )?.returnableQuantity || 0
            )
        )) {
            setError("Return quantity exceeds available quantity.");
            return;
        }

        if (refund === "" ||
            !Number.isFinite(Number(refund)) ||
            Number(refund) < 0) {
            setError("Invalid cash refund.");
            return;
        }

        const payload = {
            customerId: Number(customerId),
            branchId: Number(branchId),
            bookingId: Number(bookingId),
            cashRefundAmount: refund,
            items
        };

        const timer = setTimeout(async () => {
            try {
                const res = await fetch(
                    "/api/sale-returns/preview", {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify(payload),
                        signal: controller.signal
                    }
                );

                const data = await res.json();

                if (!res.ok) throw new Error(data.error);

                if (!controller.signal.aborted) {
                    setMaximumRefund(Number(data.maximumRefund));
                    setWalkIn(Boolean(data.walkIn));

                    if (data.walkIn) {
                        const automaticRefund = String(data.cashRefund);

                        if (refund !== automaticRefund) {
                            setRefund(automaticRefund);
                            return;
                        }
                    }
                    setPreview(data);
                    onPreview({ payload, preview: data });
                }
            } catch (err) {
                if (!controller.signal.aborted) {
                    setError(err.message);
                }
            }
        }, 300);

        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [booking, bookingId, quantities, refund,
        customerId, branchId, onPreview]);

    function invalidate() {
        setPreview(null);
        onPreview(null);
    }

    if (!customerId) {
        return <Alert severity="info">Select customer first.</Alert>;
    }

    return (
        <Box sx={{ display: "grid", gap: 2 }}>
            {error && <Alert severity="error">{error}</Alert>}

            <TextField
                fullWidth
                size="small"
                label="Search Booking Number"
                placeholder="Enter full or partial booking number"
                value={bookingSearch}
                disabled={disabled || loading}
                onChange={e => setBookingSearch(e.target.value)}
            />

            <TextField
                select fullWidth size="small"
                label="Original Booking"
                value={bookingId}
                disabled={disabled || loading}
                onChange={e => {
                    invalidate();
                    setWalkIn(false);
                    setBookingId(e.target.value);
                    setQuantities({});
                    setMaximumRefund(null);
                    setRefund("0");
                }}
            >
                <MenuItem value="">Select Booking</MenuItem>
                {bookings.filter(b =>
                    String(b.id) === bookingId ||
                    String(b.bookingNumber || "")
                        .toLowerCase()
                        .includes(bookingSearch.trim().toLowerCase())
                ).map(b => (
                    <MenuItem key={b.id} value={String(b.id)}>
                        {b.bookingNumber} - {money(b.totalAmount)}
                    </MenuItem>
                ))}
            </TextField>

            {loading && <Typography>Loading bookings...</Typography>}

            {!loading && !bookings.length && !error && (
                <Alert severity="info">No eligible bookings found.</Alert>
            )}

            {booking && (
                <>
                    <Box sx={{ p: 2, bgcolor: "action.hover", borderRadius: 2 }}>
                        <Typography>Booking: {money(booking.totalAmount)}</Typography>
                        <Typography>Already paid: {money(booking.advanceAmount)}</Typography>
                        <Typography>Outstanding: {money(booking.remainingAmount)}</Typography>
                    </Box>

                    {booking.items.map(item => (
                        <Box key={item.id} sx={{
                            display: "flex", gap: 2, alignItems: "center"
                        }}>
                            <Box sx={{ flex: 1 }}>
                                <Typography fontWeight={700} fontSize="16px">
                                    {item.productId ? item.product?.name : `Stitching - ${item.stitchingType || "SUIT"}`}
                                </Typography>
                                <Typography component="div" fontSize="14px" color="text.secondary">
                                    {item.productId ? `SKU: ${item.product?.sku || "—"} | ` : "Stitching Cancellation | "}
                                    Available Qty: {Number(item.returnableQuantity)}
                                </Typography>
                                <Typography fontSize="16px"
                                    fontWeight={700}
                                    color="success.main">
                                    {item.returnableValue != null
                                        ? money(item.returnableValue)
                                        : "Price requires review"}
                                </Typography>
                                {item.returnableUnitPrice != null &&
                                    Number(item.returnableQuantity) > 1 && (
                                    <Typography fontSize="14px">
                                        Per unit: {money(item.returnableUnitPrice)}
                                    </Typography>
                                )}
                            </Box>
                            <TextField
                                label={item.productId ? "Return Qty" : "Cancel Suits"}
                                type="number"
                                size="small"
                                disabled={disabled}
                                sx={{
                                    width: 145,
                                    "& .MuiInputBase-input": {
                                        fontSize: "18px",
                                        fontWeight: 700,
                                        py: 1.5
                                    },
                                    "& .MuiInputLabel-root": {
                                        fontSize: "14px"
                                    }
                                }}
                                value={quantities[item.id] ?? ""}
                                inputProps={{
                                    min: 0,
                                    max: Number(item.returnableQuantity),
                                    step: item.productId ? 0.01 : 1
                                }}
                                onChange={e => {
                                    invalidate();
                                    setMaximumRefund(null);
                                    setRefund("0");
                                    setQuantities(prev => ({
                                        ...prev,
                                        [item.id]: e.target.value
                                    }));
                                }}
                            />
                        </Box>
                    ))}

                    <Divider />

                    <Typography dir="rtl" fontWeight={700} fontSize={20}>
                        اب گاہک کو کتنے پیسے نقد واپس دینے ہیں؟
                    </Typography>

                    <TextField
                        label="Cash Refund (Rs.)"
                        sx={{
                            "& .MuiInputBase-input": {
                                fontSize: "20px",
                                fontWeight: 700
                            },
                            "& .MuiInputLabel-root": {
                                fontSize: "15px"
                            }
                        }}
                        type="number"
                        disabled={disabled || walkIn || maximumRefund == null ||
                            maximumRefund === 0 ||
                            Number(booking.advanceAmount) === 0}
                        value={refund}
                        inputProps={{ min: 0, max: maximumRefund ?? 0, step: wholeBooking(booking?.id) ? 1 : 0.01 }}
                        onChange={e => {
                            invalidate();
                            setRefund(e.target.value);
                        }}
                    />

                    {walkIn && (
                        <Alert severity="info">
                            Walk-in return: full eligible refund is
                            calculated automatically.
                        </Alert>
                    )}

                    <Box sx={{ display: "flex", gap: 1 }}>
                        <Button
                            variant="outlined"
                            disabled={disabled || walkIn || maximumRefund == null}
                            onClick={() => {
                                if (refund === "0") return;
                                invalidate();
                                setRefund("0");
                            }}
                        >
                            No Refund
                        </Button>
                        <Button
                            variant="contained"
                            disabled={disabled || walkIn || !(maximumRefund > 0)}
                            onClick={() => {
                                const amount = String(maximumRefund);
                                if (refund === amount) return;
                                invalidate();
                                setRefund(amount);
                            }}
                        >
                            Full Refund
                        </Button>
                    </Box>

                    {maximumRefund != null && (
                        <Typography variant="caption">
                            Maximum Refund: {money(maximumRefund)}
                        </Typography>
                    )}

                    {preview && (
                        <Box sx={{ p: 2, border: "1px solid",
                            borderColor: "divider", borderRadius: 2 }}>
                            <Typography fontWeight={700}>
                                Return Value: {money(preview.returnAmount)}
                            </Typography>
                            <Typography variant="caption">
                                Maximum Refund: {money(preview.maximumRefund)}
                            </Typography>
                            <Divider sx={{ my: 1 }} />

                            <Typography dir="rtl" fontWeight={700}>
                                گاہک کو نقد واپس دیں: {money(preview.cashRefund)}
                            </Typography>

                            {Number(preview.debtCancelled) > 0 && (
                                <Typography dir="rtl">
                                    گاہک کا بقایا کم ہو جائے گا:
                                    {" "}{money(preview.debtCancelled)}
                                </Typography>
                            )}

                            {Number(preview.customerCredit) > 0 && (
                                <Typography dir="rtl">
                                    گاہک کے اپنے پیسے ہمارے پاس باقی رہیں گے:
                                    {" "}{money(preview.customerCredit)}
                                </Typography>
                            )}

                            <Typography dir="rtl">
                                باقی بقایا: {money(preview.newRemaining)}
                            </Typography>

                            {booking.items.some(item =>
                                item.productId &&
                                Number(quantities[item.id] || 0) > 0
                            ) && (
                                <Typography dir="rtl">
                                    واپس کیا گیا مال اسٹاک میں شامل ہو جائے گا۔
                                </Typography>
                            )}

                            {booking.items.some(item =>
                                !item.productId &&
                                Number(quantities[item.id] || 0) > 0
                            ) && (
                                <Typography dir="rtl">
                                    منسوخ کیے گئے سوٹ سلائی کی تعداد سے کم ہو جائیں گے۔
                                </Typography>
                            )}


                        </Box>
                    )}

                    <Alert severity="info">
                        <Typography dir="rtl">
                            گاہک کو جتنے پیسے حقیقت میں نقد واپس دے رہے ہیں،
                            صرف اتنے ہی پیسے درج کریں۔
                            باقی حساب سسٹم خود درست کر دے گا۔
                        </Typography>
                    </Alert>
                </>
            )}
        </Box>
    );
}
