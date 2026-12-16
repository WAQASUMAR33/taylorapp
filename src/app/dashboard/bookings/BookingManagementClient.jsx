"use client";
import ProductCamera from "@/components/ProductCamera";
import { wholeBooking, grossRupees, splitRupees, wholeInput } from "@/lib/wholeRupees.mjs";
import MeasurementSyncDialog from "@/components/measurements/MeasurementSyncDialog";
import { outdatedMeasurementItems } from "@/lib/bookingMeasurementSync.mjs";
import { History as BookingHistoryIcon } from "lucide-react";

import { getBookingHistoryChanges } from "@/lib/bookingHistoryChanges";


import { formatMoney } from "@/lib/formatMoney.mjs";

import { matchesCustomerPhone } from "@/lib/customerPhoneSearch.mjs";

import { useRef as usePaymentLockRef } from "react";


import { submitWithDrWarning } from "@/lib/submitWithDrWarning";

import React, { useState, useRef, useEffect, Fragment } from "react";
import { useSession } from "next-auth/react";
import { checkPermission } from "@/lib/permissions";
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
    Avatar,
    Box,
    Typography,
    TextField,
    Grid,
    CircularProgress,
    Alert,
    Snackbar,
    MenuItem,
    Chip,
    Card,
    Divider,
    InputAdornment,
    Tooltip,
    Autocomplete,
    Radio,
    RadioGroup,
    FormControlLabel,
    FormControl,
    InputLabel,
    Select,
    Checkbox,
    GlobalStyles,
    LinearProgress,
    TablePagination,
    Tabs,
    Tab,
    Switch
} from "@mui/material";
import Dialog from "@mui/material/Dialog";
import DialogTitle from "@mui/material/DialogTitle";
import DialogContent from "@mui/material/DialogContent";
import DialogActions from "@mui/material/DialogActions";
import {
    Trash2,
    Plus,
    Pencil,
    ShoppingCart,
    Calendar,
    User,
    Search,
    Save,
    X as XIcon,
    Eye,
    Printer,
    BookText,
    Ruler,
    MessageCircle,
    ScanLine,
    Lock,
    Store,
    PackageCheck,
    Check,
    ReceiptText,
    CreditCard,
    ArrowRightLeft,
    Clock,
    CheckCircle2,
    BadgeCheck,
    Send,
    DollarSign,
    Wallet,
} from "lucide-react";


function activeSuitQuantity(item) {
    return Math.max(
        0,
        Number(item.quantity ?? 1) -
        Number(item.returnedQuantity ?? 0)
    );
}


const BOOKING_STATUSES = [
    { value: "CANCELLED", label: "Cancelled", color: "#dc2626" },
    { value: "PENDING", label: "Pending", color: "#f59e0b" },
    { value: "READY", label: "Ready", color: "#10b981" },
    { value: "COMPLETED", label: "Completed", color: "#059669" },
    { value: "RETURNED", label: "Returned", color: "#ef4444" },
    { value: "PARTIALLY_DELIVERED", label: "Partially Delivered", color: "#8b5cf6" },
    { value: "PAID", label: "Paid", color: "#10b981" },
    { value: "TRANSFERRED_TO_LEDGER", label: "Transferred To Ledger", color: "#3b82f6" }
];

// ─── Shared print header ─────────────────────────────────────────────────────
function PrintHeader({ branch, hideSlogan = false }) {
    const brandName = branch?.name || "Grace Cloth and Tailors";
    const slogan = hideSlogan ? "" : (branch?.slogan || "");
    const logo = branch?.logo || "/logo.png";
    const phone = branch?.phone || "";
    const address = branch?.address || "";

    return (
        <div style={{ borderBottom: '3px solid #1a1a2e', paddingBottom: 10, marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <img src={logo} alt="Logo" style={{ width: 72, height: 72, objectFit: 'contain' }} onError={(e) => { e.target.src = "/logo.png"; }} />
                <div style={{ flex: 1, textAlign: 'center' }}>
                    <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: 1, color: '#1a1a2e', textTransform: 'uppercase' }}>
                        {brandName}
                    </div>
                    {slogan && (
                        <div style={{ fontSize: 12, color: '#555', marginTop: 2, fontStyle: 'italic' }}>
                            {slogan}
                        </div>
                    )}
                    {phone && (
                        <div style={{ fontSize: 12, marginTop: 4, color: '#222' }}>
                            📞 {phone}
                        </div>
                    )}
                    {address && (
                        <div style={{ fontSize: 11, color: '#444', marginTop: 2 }}>
                            {address}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

function POSBranchHeader({ branch, title = "Customer Bill / Invoice" }) {
    const brandName = branch?.name || "Grace Cloth and Tailors";
    const slogan = branch?.slogan || "";
    const logo = branch?.logo || "/logo.png";
    const phone = branch?.phone || "";
    const address = branch?.address || "";

    return (
        <div style={{ textAlign: 'center', marginBottom: '8px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                <img src={logo} alt="Logo" style={{ width: '45px', height: '45px', objectFit: 'contain' }} onError={(e) => { e.target.src = "/logo.png"; }} />
                <div style={{ fontSize: '15px', fontWeight: '900', letterSpacing: '0.5px', color: '#000', textTransform: 'uppercase' }}>
                    {brandName}
                </div>
                {slogan && (
                    <div style={{ fontSize: '9px', color: '#555', fontStyle: 'italic', marginTop: '-2px' }}>
                        {slogan}
                    </div>
                )}
                {phone && (
                    <div style={{ fontSize: '10px', fontWeight: '600', color: '#000', marginTop: '2px' }}>
                        📞 {phone}
                    </div>
                )}
                {address && (
                    <div style={{ fontSize: '9px', color: '#333' }}>
                        {address}
                    </div>
                )}
            </div>
            <div style={{ borderBottom: '1px dashed #000', margin: '8px 0 6px 0' }} />
            <div style={{ fontSize: '12px', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                {title}
            </div>
            <div style={{ borderBottom: '1px dashed #000', margin: '6px 0 8px 0' }} />
        </div>
    );
}


// ─── Booking List Print ───────────────────────────────────────────────────────
function BookingListPrint({ bookings, dateFrom, dateTo }) {
    const fmt = (d) => d ? new Date(d).toLocaleDateString('en-GB') : '—';
    const ITEM_STATUS_COLORS = { PENDING: '#f59e0b', READY: '#10b981', COMPLETED: '#059669', RETURNED: '#ef4444', DELIVERED: '#059669', CANCELLED: '#ef4444' };
    const totalAmount = bookings.reduce((s, b) => s + parseFloat(b.totalAmount || 0), 0);
    const totalAdvance = bookings.reduce((s, b) => s + parseFloat(b.advanceAmount || 0), 0);
    const totalRemaining = bookings.reduce((s, b) => s + parseFloat(b.remainingAmount || 0), 0);

    return (
        <div style={{ fontFamily: 'Arial, sans-serif', color: '#000', width: '100%', boxSizing: 'border-box', fontSize: 11 }}>
            <PrintHeader branch={bookings?.[0]?.branch} />
            <div style={{ textAlign: 'center', margin: '8px 0', fontSize: 14, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: '#1a1a2e' }}>
                Booking List Report
            </div>
            {(dateFrom || dateTo) && (
                <div style={{ textAlign: 'center', fontSize: 11, color: '#555', marginBottom: 8 }}>
                    Period: {dateFrom ? fmt(dateFrom) : '—'} &nbsp;to&nbsp; {dateTo ? fmt(dateTo) : '—'}
                </div>
            )}
            <div style={{ textAlign: 'center', fontSize: 11, color: '#555', marginBottom: 10 }}>
                Total Bookings: <strong>{bookings.length}</strong>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 10 }}>
                <thead>
                    <tr style={{ backgroundColor: '#1a1a2e', color: 'white' }}>
                        <th style={{ border: '1px solid #555', padding: '4px 6px', textAlign: 'left', width: '10%' }}>Booking No</th>
                        <th style={{ border: '1px solid #555', padding: '4px 6px', textAlign: 'left', width: '12%' }}>Customer Name</th>
                        <th style={{ border: '1px solid #555', padding: '4px 6px', textAlign: 'left', width: '15%' }}>Address</th>
                        <th style={{ border: '1px solid #555', padding: '4px 6px', textAlign: 'left', width: '10%' }}>Measurement No</th>
                        <th style={{ border: '1px solid #555', padding: '4px 6px', textAlign: 'left', width: '9%' }}>Booking Date</th>
                        <th style={{ border: '1px solid #555', padding: '4px 6px', textAlign: 'left', width: '9%' }}>Delivery Date</th>
                        <th style={{ border: '1px solid #555', padding: '4px 6px', textAlign: 'left', width: '10%' }}>Tailor Name</th>
                        <th style={{ border: '1px solid #555', padding: '4px 6px', textAlign: 'left', width: '10%' }}>Suit Qty</th>
                        <th style={{ border: '1px solid #555', padding: '4px 6px', textAlign: 'left', width: '15%' }}>Notes</th>
                    </tr>
                </thead>
                <tbody>
                    {bookings.map((booking, idx) => {
                        const tailorNames = (booking.staff || []).filter(s => s.role === 'TAILOR').map(s => s.customer?.name).join(', ');
                        const totalQty = (booking.items || []).filter(i => !i.productId).reduce((s, i) => s + activeSuitQuantity(i), 0);
                        return (
                            <tr key={booking.id} style={{ backgroundColor: idx % 2 === 0 ? '#f9f9f9' : 'white' }}>
                                <td style={{ border: '1px solid #ddd', padding: '3px 6px', fontWeight: 700, color: '#7c3aed' }}>#{booking.bookingNumber || booking.id}</td>
                                <td style={{ border: '1px solid #ddd', padding: '3px 6px', fontWeight: 600 }}>{booking.customer?.name || '—'}</td>
                                <td style={{ border: '1px solid #ddd', padding: '3px 6px' }}>{booking.customer?.address || '—'}</td>
                                <td style={{ border: '1px solid #ddd', padding: '3px 6px' }}>{booking.customer?.measurementNo || '—'}</td>
                                <td style={{ border: '1px solid #ddd', padding: '3px 6px' }}>{fmt(booking.bookingDate)}</td>
                                <td style={{ border: '1px solid #ddd', padding: '3px 6px' }}>{fmt(booking.deliveryDate)}</td>
                                <td style={{ border: '1px solid #ddd', padding: '3px 6px' }}>{tailorNames || '—'}</td>
                                <td style={{ border: '1px solid #ddd', padding: '3px 6px' }}>
                                    {totalQty}
                                </td>
                                <td style={{ border: '1px solid #ddd', padding: '3px 6px', fontSize: '9px' }}>
                                    {booking.notes || '—'}
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
                <tfoot>
                    <tr style={{ backgroundColor: '#1a1a2e', color: 'white', fontWeight: 700 }}>
                        <td colSpan={9} style={{ border: '1px solid #555', padding: '4px 6px', textAlign: 'right' }}>TOTAL ({bookings.length} bookings)</td>
                    </tr>
                </tfoot>
            </table>
        </div>
    );
}

// ─── Customer Bill ────────────────────────────────────────────────────────────
function CustomerBill({ booking, branch }) {
    if (!booking) return null;
    const activeBranch = branch || booking.branch;
    const billingCust = booking.billingCustomer || booking.customer;
    const fmt = (d) => d ? new Date(d).toLocaleDateString('en-GB') : '—';

    return (
        <div style={{ fontFamily: 'Arial, sans-serif', color: '#000', width: '100%', maxWidth: '72mm', margin: '0 auto', boxSizing: 'border-box' }}>
            {/* Dynamic printing styles handled by GlobalStyles below */}

            {/* Custom POS Header with Branch Branding */}
            <POSBranchHeader branch={activeBranch} title="Customer Bill / Invoice" />

            {/* Booking & Customer details */}
            <div style={{ fontSize: '10px', lineHeight: '1.4', marginBottom: '8px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <tbody>
                        <tr>
                            <td style={{ padding: '2px 0', verticalAlign: 'top', width: '45%', fontWeight: '600' }}>Bill No:</td>
                            <td style={{ padding: '2px 0', verticalAlign: 'top', textAlign: 'right' }}>#{booking.bookingNumber || booking.id}</td>
                        </tr>
                        <tr>
                            <td style={{ padding: '2px 0', verticalAlign: 'top', fontWeight: '600' }}>Booking Date:</td>
                            <td style={{ padding: '2px 0', verticalAlign: 'top', textAlign: 'right' }}>{fmt(booking.bookingDate)}</td>
                        </tr>
                        <tr>
                            <td style={{ padding: '2px 0', verticalAlign: 'top', fontWeight: '600' }}>Delivery Date:</td>
                            <td style={{ padding: '2px 0', verticalAlign: 'top', textAlign: 'right' }}>{fmt(booking.deliveryDate)}</td>
                        </tr>
                        {booking.trialDate && (
                            <tr>
                                <td style={{ padding: '2px 0', verticalAlign: 'top', fontWeight: '600' }}>Trial Date:</td>
                                <td style={{ padding: '2px 0', verticalAlign: 'top', textAlign: 'right' }}>{fmt(booking.trialDate)}</td>
                            </tr>
                        )}
                        <tr style={{ borderTop: '1px dotted #ccc' }}>
                            <td style={{ padding: '4px 0 2px 0', verticalAlign: 'top', fontWeight: 'bold', fontSize: '12px' }}>Customer:</td>
                            <td style={{ padding: '4px 0 2px 0', verticalAlign: 'top', textAlign: 'right', fontWeight: 'bold', fontSize: '13px' }}>{booking.customer?.name}</td>
                        </tr>
                        {booking.customer?.phone && (
                            <tr>
                                <td style={{ padding: '2px 0', verticalAlign: 'top', fontWeight: '600' }}>Phone:</td>
                                <td style={{ padding: '2px 0', verticalAlign: 'top', textAlign: 'right' }}>{booking.customer.phone}</td>
                            </tr>
                        )}
                        <tr>
                            <td style={{ padding: '2px 0', verticalAlign: 'top', fontWeight: 'bold', fontSize: '12px' }}>Address:</td>
                            <td style={{ padding: '2px 0', verticalAlign: 'top', textAlign: 'right', fontWeight: 'bold', fontSize: '13px' }}>{booking.customer?.address || '—'}</td>
                        </tr>
                        {booking.customer?.measurementNo && (
                            <tr>
                                <td style={{ padding: '2px 0', verticalAlign: 'top', fontWeight: '600' }}>Measurement No:</td>
                                <td style={{ padding: '2px 0', verticalAlign: 'top', textAlign: 'right' }}>{booking.customer.measurementNo}</td>
                            </tr>
                        )}
                        {billingCust?.id !== booking.customer?.id && (
                            <tr>
                                <td style={{ padding: '2px 0', verticalAlign: 'top', fontWeight: '600' }}>Billing Party:</td>
                                <td style={{ padding: '2px 0', verticalAlign: 'top', textAlign: 'right' }}>{billingCust?.name}</td>
                            </tr>
                        )}
                    </tbody>
                </table>
                <div style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />
            </div>

            {/* Items Section */}
            {(() => {
                const stitchItems = (booking.items || []).filter(item => (item.selectedOptions || []).length > 0);
                const prodItems = (booking.items || []).filter(item => (item.selectedOptions || []).length === 0 && item.productId);
                const allItems = [...stitchItems, ...prodItems];
                
                if (allItems.length === 0) return null;

                return (
                    <div style={{ marginBottom: '8px' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <thead>
                                <tr style={{ borderBottom: '1px dashed #000' }}>
                                    <th style={{ textAlign: 'left', padding: '4px 0', fontSize: '10px', fontWeight: 'bold' }}>Description</th>
                                    <th style={{ textAlign: 'center', padding: '4px 0', fontSize: '10px', fontWeight: 'bold', width: '30px' }}>Qty</th>
                                    <th style={{ textAlign: 'right', padding: '4px 0', fontSize: '10px', fontWeight: 'bold', width: '70px' }}>Total</th>
                                </tr>
                            </thead>
                            <tbody>
                                {allItems.map((item, idx) => {
                                    const isStitch = (item.selectedOptions || []).length > 0;
                                    const unitPr = isStitch
                                        ? (item.quantity > 1 ? parseFloat(item.totalPrice || 0) / item.quantity : parseFloat(item.totalPrice || 0))
                                        : parseFloat(item.unitPrice || 0);
                                    
                                    const isWskot = item.stitchingType === "WAISTCOAT" || (!item.qameez_lambai && item.wskot_lambai);
                                    const itemType = isWskot ? "Waistcoat" : "Suit";
                                    const description = isStitch
                                        ? <>
                                            <strong style={{ display: 'block' }}>{itemType} {item.product?.name ? `(${item.product.name})` : ''}</strong>
                                            <span style={{ fontSize: '9px', color: '#444' }}>
                                                {(item.selectedOptions || []).map(so => so.stitchingOption?.name).filter(Boolean).join(', ')}
                                            </span>
                                          </>
                                        : <strong>{item.product?.name || 'Product'}</strong>;
                                    
                                    return (
                                        <tr key={idx} style={{ borderBottom: '1px dotted #ddd' }}>
                                            <td style={{ padding: '6px 0', fontSize: '10px', verticalAlign: 'top', lineHeight: '1.3' }}>
                                                {description}
                                                {item.quantity > 1 && (
                                                    <div style={{ fontSize: '9px', color: '#666' }}>
                                                        {item.quantity} x Rs. {formatMoney(unitPr)}
                                                    </div>
                                                )}
                                            </td>
                                            <td style={{ padding: '6px 0', fontSize: '10px', verticalAlign: 'top', textAlign: 'center' }}>
                                                {item.quantity || 1}
                                            </td>
                                            <td style={{ padding: '6px 0', fontSize: '10px', verticalAlign: 'top', textAlign: 'right', fontWeight: 'bold' }}>
                                                Rs. {formatMoney(parseFloat(item.totalPrice || 0))}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                );
            })()}

            {/* Totals Section */}
            {(() => {
                const totalDiscount = (booking.items || []).reduce((sum, item) => sum + parseFloat(item.discount || 0), 0);
                const netTotal = parseFloat(booking.totalAmount || 0);
                const rawTotal = netTotal + totalDiscount;
                
                return (
                    <div style={{ marginTop: '8px', marginBottom: '8px' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <tbody>
                                <tr style={{ borderTop: '1px dashed #000' }}>
                                    <td style={{ padding: '4px 0', fontSize: '10px', fontWeight: '600' }}>Total Amount:</td>
                                    <td style={{ padding: '4px 0', fontSize: '10px', textAlign: 'right', fontWeight: 'bold' }}>
                                        Rs. {formatMoney(rawTotal)}
                                    </td>
                                </tr>
                                <tr>
                                    <td style={{ padding: '4px 0', fontSize: '10px', fontWeight: '600' }}>Discount Amount:</td>
                                    <td style={{ padding: '4px 0', fontSize: '10px', textAlign: 'right', fontWeight: 'bold', color: '#dc2626' }}>
                                        Rs. {formatMoney(totalDiscount)}
                                    </td>
                                </tr>
                                <tr style={{ borderTop: '1px dotted #ccc' }}>
                                    <td style={{ padding: '4px 0', fontSize: '10px', fontWeight: '600' }}>Net Total:</td>
                                    <td style={{ padding: '4px 0', fontSize: '10px', textAlign: 'right', fontWeight: 'bold' }}>
                                        Rs. {formatMoney(netTotal)}
                                    </td>
                                </tr>
                                <tr>
                                    <td style={{ padding: '4px 0', fontSize: '10px', fontWeight: '600' }}>Advance Amount:</td>
                                    <td style={{ padding: '4px 0', fontSize: '10px', textAlign: 'right', color: '#059669', fontWeight: 'bold' }}>
                                        Rs. {formatMoney(parseFloat(booking.advanceAmount || 0))}
                                    </td>
                                </tr>
                                <tr style={{ borderTop: '1px dashed #000', borderBottom: '1px solid #000', fontWeight: 'bold' }}>
                                    <td style={{ padding: '6px 0', fontSize: '11px' }}>Remaining Balance:</td>
                                    <td style={{ padding: '6px 0', fontSize: '11px', textAlign: 'right', color: '#dc2626' }}>
                                        Rs. {formatMoney(parseFloat(booking.remainingAmount || 0))}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                );
            })()}

            {/* Booking Note */}
            {booking.notes && (
                <div style={{ border: '1px dotted #aaa', borderRadius: '4px', padding: '4px 6px', margin: '8px 0', fontSize: '9px', lineHeight: '1.3' }}>
                    <strong>Note:</strong> {booking.notes}
                </div>
            )}

            {/* Branch Note / Footer Terms */}
            {activeBranch?.notes && (
                <div style={{ borderTop: '1px dashed #000', borderBottom: '1px dashed #000', padding: '6px 4px', margin: '8px 0', fontSize: '8.5px', color: '#000', textAlign: 'center', whiteSpace: 'pre-line', lineHeight: '1.4' }}>
                    {activeBranch.notes}
                </div>
            )}

            {/* Footer */}
            <div style={{ textAlign: 'center', marginTop: '12px', marginBottom: '6px', fontSize: '9px', color: '#555' }}>
                <div style={{ borderBottom: '1px dashed #000', marginBottom: '6px' }} />
                <div>Thank you for choosing {activeBranch?.name || "Grace Cloth and Tailors"}!</div>
            </div>

        </div>
    );
}

// ─── Merged Customer Bill ──────────────────────────────────────────────────────
function MergedCustomerBill({ bookings, branch }) {
    if (!bookings || bookings.length === 0) return null;
    
    // Sort bookings by bookingNumber or id for consistent layout
    const sortedBookings = [...bookings].sort((a, b) => {
        const numA = parseInt(a.bookingNumber?.replace(/-/g, '')) || a.id;
        const numB = parseInt(b.bookingNumber?.replace(/-/g, '')) || b.id;
        return numA - numB;
    });

    const activeBranch = branch || sortedBookings[0]?.branch;
    const firstBooking = sortedBookings[0];
    const allSameCustomer = sortedBookings.every(b => b.customerId === firstBooking.customerId);
    const customer = allSameCustomer ? firstBooking.customer : null;

    const firstBillingCust = firstBooking.billingCustomer || firstBooking.customer;
    const allSameBillingCustomer = sortedBookings.every(b => {
        const bc = b.billingCustomer || b.customer;
        return bc?.id === firstBillingCust?.id;
    });
    const billingCust = allSameBillingCustomer ? firstBillingCust : null;

    const fmt = (d) => d ? new Date(d).toLocaleDateString('en-GB') : '—';
    const billNumbers = sortedBookings.map(b => `#${b.bookingNumber || b.id}`).join(', ');
    const bookingDates = [...new Set(sortedBookings.map(b => fmt(b.bookingDate)))].join(', ');
    const deliveryDates = [...new Set(sortedBookings.map(b => fmt(b.deliveryDate)))].join(', ');
    const trialDates = [...new Set(sortedBookings.filter(b => b.trialDate).map(b => fmt(b.trialDate)))].join(', ');

    const notesList = sortedBookings.filter(b => b.notes).map(b => `[#${b.bookingNumber || b.id}]: ${b.notes}`);

    const totalAmount = sortedBookings.reduce((sum, b) => sum + parseFloat(b.totalAmount || 0), 0);
    const advanceAmount = sortedBookings.reduce((sum, b) => sum + parseFloat(b.advanceAmount || 0), 0);
    const remainingAmount = sortedBookings.reduce((sum, b) => sum + parseFloat(b.remainingAmount || 0), 0);

    return (
        <div style={{ fontFamily: 'Arial, sans-serif', color: '#000', width: '100%', maxWidth: '72mm', margin: '0 auto', boxSizing: 'border-box' }}>
            {/* Custom POS Header with Branch Branding */}
            <POSBranchHeader branch={activeBranch} title="Merged Customer Bill" />

            {/* Booking & Customer details */}
            <div style={{ fontSize: '10px', lineHeight: '1.4', marginBottom: '8px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <tbody>
                        {sortedBookings.map((b, idx) => {
                            const bc = b.customer || {};
                            return (
                                <tr key={b.id} style={{ borderBottom: idx < sortedBookings.length - 1 ? '1px dotted #ccc' : 'none' }}>
                                    <td style={{ padding: '4px 0', verticalAlign: 'top' }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', fontSize: '11px' }}>
                                            <span>Bill No: #{b.bookingNumber || b.id}</span>
                                            <span style={{ fontSize: '10px', fontWeight: 'normal', color: '#555' }}>
                                                Bk Date: {fmt(b.bookingDate)} | Del: {fmt(b.deliveryDate)}
                                            </span>
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginTop: '2px' }}>
                                            <strong>Customer:</strong>
                                            <span style={{ fontWeight: 'bold', fontSize: '13px', textAlign: 'right' }}>
                                                {bc.name || '—'} {bc.phone ? ` (${bc.phone})` : ''}
                                            </span>
                                        </div>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#333' }}>
                                            <strong>Address:</strong>
                                            <span style={{ fontWeight: 'bold', fontSize: '13px', textAlign: 'right' }}>
                                                {bc.address || '—'} {bc.measurementNo ? ` | M#: ${bc.measurementNo}` : ''}
                                            </span>
                                        </div>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
                <div style={{ borderBottom: '1px dashed #000', margin: '6px 0' }} />
            </div>

            {/* Items Section */}
            <div style={{ marginBottom: '8px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                        <tr style={{ borderBottom: '1px dashed #000' }}>
                            <th style={{ textAlign: 'left', padding: '4px 0', fontSize: '10px', fontWeight: 'bold' }}>Description</th>
                            <th style={{ textAlign: 'center', padding: '4px 0', fontSize: '10px', fontWeight: 'bold', width: '30px' }}>Qty</th>
                            <th style={{ textAlign: 'right', padding: '4px 0', fontSize: '10px', fontWeight: 'bold', width: '70px' }}>Total</th>
                        </tr>
                    </thead>
                    <tbody>
                        {sortedBookings.map((booking) => {
                            const stitchItems = (booking.items || []).filter(item => (item.selectedOptions || []).length > 0);
                            const prodItems = (booking.items || []).filter(item => (item.selectedOptions || []).length === 0 && item.productId);
                            const allItems = [...stitchItems, ...prodItems];
                            
                            return allItems.map((item, idx) => {
                                const isStitch = (item.selectedOptions || []).length > 0;
                                const unitPr = isStitch
                                    ? (item.quantity > 1 ? parseFloat(item.totalPrice || 0) / item.quantity : parseFloat(item.totalPrice || 0))
                                    : parseFloat(item.unitPrice || 0);
                                
                                const isWskot = item.stitchingType === "WAISTCOAT" || (!item.qameez_lambai && item.wskot_lambai);
                                const itemType = isWskot ? "Waistcoat" : "Suit";
                                const description = isStitch
                                    ? <>
                                        <strong style={{ display: 'block' }}>{itemType} {item.product?.name ? `(${item.product.name})` : ''}</strong>
                                        <span style={{ fontSize: '9px', color: '#444' }}>
                                            {(item.selectedOptions || []).map(so => so.stitchingOption?.name).filter(Boolean).join(', ')}
                                        </span>
                                      </>
                                    : <strong>{item.product?.name || 'Product'}</strong>;
                                
                                return (
                                    <tr key={`${booking.id}-${idx}`} style={{ borderBottom: '1px dotted #ddd' }}>
                                        <td style={{ padding: '6px 0', fontSize: '10px', verticalAlign: 'top', lineHeight: '1.3' }}>
                                            {description}
                                            <div style={{ fontSize: '9px', color: '#7c3aed', fontWeight: 600 }}>
                                                Bill: #{booking.bookingNumber || booking.id}
                                            </div>
                                            {item.quantity > 1 && (
                                                <div style={{ fontSize: '9px', color: '#666' }}>
                                                    {item.quantity} x Rs. {formatMoney(unitPr)}
                                                </div>
                                            )}
                                        </td>
                                        <td style={{ padding: '6px 0', fontSize: '10px', verticalAlign: 'top', textAlign: 'center' }}>
                                            {item.quantity || 1}
                                        </td>
                                        <td style={{ padding: '6px 0', fontSize: '10px', verticalAlign: 'top', textAlign: 'right', fontWeight: 'bold' }}>
                                            Rs. {formatMoney(parseFloat(item.totalPrice || 0))}
                                        </td>
                                    </tr>
                                );
                            });
                        })}
                    </tbody>
                </table>
            </div>

            {/* Totals Section */}
            {(() => {
                const totalDiscount = sortedBookings.reduce((sum, b) => {
                    return sum + (b.items || []).reduce((s, item) => s + parseFloat(item.discount || 0), 0);
                }, 0);
                const netTotal = totalAmount;
                const rawTotal = netTotal + totalDiscount;
                
                return (
                    <div style={{ marginTop: '8px', marginBottom: '8px' }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                            <tbody>
                                <tr style={{ borderTop: '1px dashed #000' }}>
                                    <td style={{ padding: '4px 0', fontSize: '10px', fontWeight: '600' }}>Total Amount:</td>
                                    <td style={{ padding: '4px 0', fontSize: '10px', textAlign: 'right', fontWeight: 'bold' }}>
                                        Rs. {formatMoney(rawTotal)}
                                    </td>
                                </tr>
                                <tr>
                                    <td style={{ padding: '4px 0', fontSize: '10px', fontWeight: '600' }}>Discount Amount:</td>
                                    <td style={{ padding: '4px 0', fontSize: '10px', textAlign: 'right', fontWeight: 'bold', color: '#dc2626' }}>
                                        Rs. {formatMoney(totalDiscount)}
                                    </td>
                                </tr>
                                <tr style={{ borderTop: '1px dotted #ccc' }}>
                                    <td style={{ padding: '4px 0', fontSize: '10px', fontWeight: '600' }}>Net Total:</td>
                                    <td style={{ padding: '4px 0', fontSize: '10px', textAlign: 'right', fontWeight: 'bold' }}>
                                        Rs. {formatMoney(netTotal)}
                                    </td>
                                </tr>
                                <tr>
                                    <td style={{ padding: '4px 0', fontSize: '10px', fontWeight: '600' }}>Advance Amount:</td>
                                    <td style={{ padding: '4px 0', fontSize: '10px', textAlign: 'right', color: '#059669', fontWeight: 'bold' }}>
                                        Rs. {formatMoney(advanceAmount)}
                                    </td>
                                </tr>
                                <tr style={{ borderTop: '1px dashed #000', borderBottom: '1px solid #000', fontWeight: 'bold' }}>
                                    <td style={{ padding: '6px 0', fontSize: '11px' }}>Remaining Balance:</td>
                                    <td style={{ padding: '6px 0', fontSize: '11px', textAlign: 'right', color: '#dc2626' }}>
                                        Rs. {formatMoney(remainingAmount)}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                );
            })()}

            {/* Booking Notes */}
            {notesList.length > 0 && (
                <div style={{ border: '1px dotted #aaa', borderRadius: '4px', padding: '4px 6px', margin: '8px 0', fontSize: '9px', lineHeight: '1.3' }}>
                    <strong>Notes:</strong>
                    {notesList.map((n, i) => (
                        <div key={i} style={{ marginTop: i > 0 ? '4px' : '0' }}>{n}</div>
                    ))}
                </div>
            )}

            {/* Branch Note / Footer Terms */}
            {(activeBranch?.notes || sortedBookings?.[0]?.branch?.notes) && (
                <div style={{ borderTop: '1px dashed #000', borderBottom: '1px dashed #000', padding: '6px 4px', margin: '8px 0', fontSize: '8.5px', color: '#000', textAlign: 'center', whiteSpace: 'pre-line', lineHeight: '1.4' }}>
                    {activeBranch?.notes || sortedBookings[0]?.branch?.notes}
                </div>
            )}

            {/* Footer */}
            <div style={{ textAlign: 'center', marginTop: '12px', marginBottom: '6px', fontSize: '9px', color: '#555' }}>
                <div style={{ borderBottom: '1px dashed #000', marginBottom: '6px' }} />
                <div>Thank you for choosing {activeBranch?.name || "Grace Cloth and Tailors"}!</div>
            </div>

        </div>
    );
}

// ─── Tailor Ticket ────────────────────────────────────────────────────────────
function TailorTicket({ booking, measurements, branch }) {
    if (!booking) return null;
    const activeBranch = branch || booking.branch;
    const fmt = (d) => d ? new Date(d).toLocaleDateString('en-GB') : '—';
    const tailors = (booking.staff || []).filter(s => s.role === 'TAILOR').map(s => s.customer?.name).join(', ');
    const cutters = (booking.staff || []).filter(s => s.role === 'CUTTER').map(s => s.customer?.name).join(', ');

    const cell = { border: '1px solid #000', padding: '10px 10px', fontSize: 16, verticalAlign: 'middle' };

    const getStitchingBoxes = (item = {}) => {
        const boxes = [];
        if (item?.galaType) boxes.push(item.galaType === 'ban' ? `Gala: Ban${item.galaSize ? ` ${item.galaSize}"` : ''}` : `Gala: Collar${item.galaSize ? ` ${item.galaSize}"` : ''}`);
        if (item?.cuffType) boxes.push(item.cuffType === 'single' ? 'Cuff: Single' : item.cuffType === 'double folding' ? 'Cuff: Double' : 'Cuff: Open');
        if (item?.pohnchaType) boxes.push(`Poncha: ${item.pohnchaType === 'saada' ? 'Saada' : item.pohnchaType === 'jaali' ? 'Jaali' : item.pohnchaType === 'karhaai' ? 'Karhai' : 'J+K'}`);
        if (item?.gheraType) boxes.push(`Ghera: ${item.gheraType === 'seedha' ? 'Seedha' : 'Gol'}`);
        if (item?.pocketType) boxes.push(`Pocket: ${item.pocketType === 'single' ? 'Single' : 'Double'}`);
        if (item?.shalwarType) boxes.push(`Shalwar: ${item.shalwarType === 'pajama' ? 'Pajama' : 'Shalwar'}`);
        if (item?.hasFrontPockets) boxes.push('Front Pockets');
        if (item?.hasShalwarPocket) boxes.push('Shalwar Pocket');
        (item?.selectedOptions || []).forEach(so => { if (so.stitchingOption?.name) boxes.push(so.stitchingOption.name); });
        return boxes;
    };

    const stitchingItems = (booking.items || []).filter(item => !item.productId);
    const totalSuitsQty = stitchingItems.reduce((sum, item) => sum + activeSuitQuantity(item), 0);
    const itemsToRender = stitchingItems.length > 0 
        ? stitchingItems.slice(0, 1) 
        : (booking.items && booking.items.length > 0 ? [booking.items[0]] : [{}]);
    const displaySuitQty = totalSuitsQty > 0 ? totalSuitsQty : (booking.items?.[0]?.quantity || 1);

    return (
        <div style={{ fontFamily: 'Arial, sans-serif', color: '#000', width: '100%', boxSizing: 'border-box' }}>
            <PrintHeader branch={activeBranch} />

            {/* Title */}
            <div style={{ textAlign: 'center', margin: '6px 0 10px', fontSize: 16, fontWeight: 800, letterSpacing: 1, textTransform: 'uppercase', color: '#1a1a2e' }}>
                Stitching Details &nbsp;|&nbsp; بکنگ پرچی
            </div>

            {/* Top Info Table — 4 rows per sketch */}
            <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 8, fontSize: 16, border: '1px solid #000' }}>
                <tbody>
                    <tr>
                        <td style={{ ...cell, width: '50%' }}>
                            <span style={{ fontWeight: 700, marginRight: 4 }}>Customer Name:</span>
                            <span style={{ fontWeight: 700, fontSize: 18 }}>{booking.customer?.name || '—'}</span>
                        </td>
                        <td style={{ ...cell, width: '50%' }}>
                            <span style={{ fontWeight: 700, marginRight: 4 }}>Address:</span>
                            <span>{booking.customer?.address || '—'}</span>
                        </td>
                    </tr>
                    <tr>
                        <td style={{ ...cell, width: '50%' }}>
                            <span style={{ fontWeight: 700, marginRight: 4 }}>Measurement no:</span>
                            <span style={{ fontWeight: 700 }}>{booking.customer?.measurementNo || '—'}</span>
                        </td>
                        <td style={{ ...cell, width: '50%' }}>
                            <span style={{ fontWeight: 700, marginRight: 4 }}>Booking no:</span>
                            <span style={{ fontWeight: 800, color: '#1a1a2e' }}>{booking.bookingNumber || booking.id}</span>
                        </td>
                    </tr>
                    <tr>
                        <td style={{ ...cell, width: '33.33%' }}>
                            <span style={{ fontWeight: 700, marginRight: 4 }}>Booking Date:</span>
                            <span>{fmt(booking.bookingDate)}</span>
                        </td>
                        <td style={{ ...cell, width: '33.33%' }}>
                            <span style={{ fontWeight: 700, marginRight: 4 }}>Delivery Date:</span>
                            <span>{fmt(booking.deliveryDate)}</span>
                        </td>
                        <td style={{ ...cell, width: '33.34%' }}>
                            <span style={{ fontWeight: 700, marginRight: 4 }}>Suit Qty:</span>
                            <span style={{ fontWeight: 800 }}>{displaySuitQty}</span>
                        </td>
                    </tr>
                    <tr>
                        <td style={{ ...cell, width: '50%' }}>
                            <span style={{ fontWeight: 700, marginRight: 4 }}>Tailor name:</span>
                            <span>{tailors || '—'}</span>
                        </td>
                        <td style={{ ...cell, width: '50%' }}>
                            <span style={{ fontWeight: 700, marginRight: 4 }}>Cutter name:</span>
                            <span>{cutters || '—'}</span>
                        </td>
                    </tr>
                </tbody>
            </table>

            {/* Measurements & Notes Grid */}
            {itemsToRender.map((item, idx) => {
                const isWskot = item?.stitchingType === "WAISTCOAT" || (!item?.qameez_lambai && item?.wskot_lambai);
                const src = item || {};

                const rightRows = isWskot ? [
                    ['واسکٹ لمبائی', src?.wskot_lambai || ''],
                    ['تیرہ', src?.wskot_teera || ''],
                    ['گلا', src?.wskot_gala || ''],
                    ['چھاتی', src?.wskot_chaati || ''],
                    ['کمر', src?.wskot_kamar || ''],
                    ['ہپ', src?.wskot_hip || ''],
                ] : [
                    ['قمیض', src?.qameez_lambai || ''],
                    ['تیرہ', src?.teera || ''],
                    ['بازو', src?.bazoo || ''],
                    ['گلا', src?.galaa || ''],
                    ['شلوار لمبائی', src?.shalwar_lambai || ''],
                    ['پائنچہ', src?.puhncha || ''],
                    ['شلوار گھیرا', src?.shalwar_gheera || ''],
                    ['ہپ گرد', src?.hip_around || ''],
                ];

                const middleRows = isWskot ? [] : [
                    ['کندھا', src?.kandha || ''],
                    ['چھاتی', src?.chaati || src?.chaati_around || ''],
                    ['کمر', src?.kamar_around || ''],
                    ['گھیرا', src?.gheera || src?.gehra_gird || ''],
                    ['کف', src?.kaf || ''],
                ];

                const options = getStitchingBoxes(item);
                const measNotes = '';
                const itemNotes = item?.itemNote?.trim() || '';
                const displayNotes = [measNotes, itemNotes && itemNotes !== measNotes ? itemNotes : null].filter(Boolean).join('\n\n');

                return (
                    <div key={idx} style={{ border: '1px solid #000', marginBottom: 8, pageBreakInside: 'avoid', breakInside: 'avoid' }}>
                        <div style={{ display: 'flex', alignItems: 'stretch' }}>
                            {/* ── Left Column: Notes & Order Note ── */}
                            <div style={{ flex: '0 0 28%', borderRight: '1px solid #000', display: 'flex', flexDirection: 'column' }}>
                                <div style={{ flex: 1, padding: 8, display: 'flex', flexDirection: 'column', minHeight: 200 }}>
                                    <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Notes:</div>
                                    <div style={{
                                        fontSize: 18,
                                        fontWeight: 600,
                                        lineHeight: 1.5,
                                        whiteSpace: 'pre-wrap',
                                        fontFamily: "Arial, 'Noto Nastaliq Urdu', 'Alvi Lahori Nastaleeq', sans-serif",
                                        flex: 1
                                    }}>
                                        {displayNotes || ''}
                                    </div>
                                </div>
                                <div style={{ borderTop: '1px solid #000', padding: 8, minHeight: 90 }}>
                                    <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Order note:</div>
                                    <div style={{
                                        fontSize: 16,
                                        fontWeight: 600,
                                        lineHeight: 1.4,
                                        whiteSpace: 'pre-wrap',
                                        fontFamily: "Arial, 'Noto Nastaliq Urdu', 'Alvi Lahori Nastaleeq', sans-serif"
                                    }}>
                                        {booking.notes || ''}
                                    </div>
                                </div>
                            </div>

                            {/* ── Middle Column: کندھا، چھاتی، کمر، گھیرا، کف + Options + Pockets ── */}
                            <div style={{ flex: '0 0 34%', borderRight: '1px solid #000', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                                <div>
                                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                        <tbody>
                                            {middleRows.map(([label, val], i) => (
                                                <tr key={i} style={{ height: 62 }}>
                                                    <td style={{ padding: '0 8px', fontSize: 20, fontWeight: 700, borderBottom: '1px solid #000', textAlign: 'left', verticalAlign: 'middle', width: '50%' }}>
                                                        {val || ''}
                                                    </td>
                                                    <td style={{ padding: '0 8px', fontSize: 20, fontWeight: 700, borderBottom: '1px solid #000', borderLeft: '1px solid #000', width: '50%', whiteSpace: 'nowrap', textAlign: 'right', verticalAlign: 'middle', fontFamily: "'Alvi Lahori Nastaleeq', 'Alvi Nastaleeq', 'Noto Nastaliq Urdu', Urdu, sans-serif" }}>
                                                        {label}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                    {options.length > 0 && (
                                        <div style={{ padding: '4px 6px' }}>
                                            {options.map((val, i) => (
                                                <div key={i} style={{
                                                    border: '1px solid #000',
                                                    margin: '3px 0',
                                                    padding: '4px 6px',
                                                    fontSize: 15,
                                                    minHeight: 40,
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    fontWeight: 700,
                                                    backgroundColor: '#fafafa',
                                                }}>
                                                    {val}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                                {!isWskot && (
                                    <div style={{ borderTop: '1px solid #000', padding: '4px 6px 6px', backgroundColor: '#fff' }}>
                                        <div style={{ textAlign: 'center', fontWeight: 700, fontSize: 15, marginBottom: 4 }}>Pockets</div>
                                        <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'center', fontSize: 15, border: '1px solid #000' }}>
                                            <thead>
                                                <tr style={{ backgroundColor: '#f5f5f5' }}>
                                                    <th style={{ border: '1px solid #000', padding: '3px 2px', fontWeight: 700, width: '33.33%' }}>F</th>
                                                    <th style={{ border: '1px solid #000', padding: '3px 2px', fontWeight: 700, width: '33.33%' }}>Side</th>
                                                    <th style={{ border: '1px solid #000', padding: '3px 2px', fontWeight: 700, width: '33.33%' }}>Shalwar</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                <tr>
                                                    <td style={{ border: '1px solid #000', padding: 4, height: 40, fontWeight: 700, fontSize: 16 }}>{src?.front_pocket || ''}</td>
                                                    <td style={{ border: '1px solid #000', padding: 4, height: 40, fontWeight: 700, fontSize: 16 }}>{src?.side_pocket || ''}</td>
                                                    <td style={{ border: '1px solid #000', padding: 4, height: 40, fontWeight: 700, fontSize: 16 }}>{src?.shalwar_pocket || ''}</td>
                                                </tr>
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>

                            {/* ── Right Column: 8 Measurements ── */}
                            <div style={{ flex: '0 0 38%', display: 'flex', flexDirection: 'column' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                                    <tbody>
                                        {rightRows.map(([label, val], i) => (
                                            <tr key={i} style={{ height: 62 }}>
                                                <td style={{ padding: '0 8px', fontSize: 20, fontWeight: 700, borderBottom: i === rightRows.length - 1 ? 'none' : '1px solid #000', textAlign: 'left', verticalAlign: 'middle', width: '50%' }}>
                                                    {val || ''}
                                                </td>
                                                <td style={{ padding: '0 8px', fontSize: 20, fontWeight: 700, borderBottom: i === rightRows.length - 1 ? 'none' : '1px solid #000', borderLeft: '1px solid #000', width: '50%', whiteSpace: 'nowrap', textAlign: 'right', verticalAlign: 'middle', fontFamily: "'Alvi Lahori Nastaleeq', 'Alvi Nastaleeq', 'Noto Nastaliq Urdu', Urdu, sans-serif" }}>
                                                    {label}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

export default function BookingManagementClient({ initialBookings, customers, products, employees, stitchingOptions: initialStitchingOptions, banks, branches = [], userBranchId = null, initialCustomerId = null, initialOpenNewBooking = false }) {
    const { data: session } = useSession();
    const isAdmin = String(session?.user?.role || "").trim().toUpperCase() === "ADMIN" || Boolean(session?.user?.isAdmin);
    const userRole = String(session?.user?.role || "").trim().toUpperCase();
    const isCashier = userRole === "CASHIER";
    const canMakeBooking = isAdmin || userRole === "STAFF" || userRole === "MANAGER" || userRole === "CASHIER" || checkPermission(session, "bookings", "create");
    const canViewCashierQueues = isCashier || isAdmin;
    const canReceivePayment = isAdmin || isCashier || Boolean(checkPermission(session, "bookings", "receive_cash"));
    const canView = isAdmin || checkPermission(session, "bookings", "view") || isCashier;
    const canCreate = canMakeBooking;
    const canRefreshMeasurements = isAdmin ||
        checkPermission(session, "measurements", "edit") ||
        checkPermission(session, "measurements", "create") ||
        checkPermission(session, "customers", "edit");

    const canEdit = isAdmin || checkPermission(session, "bookings", "edit");
    const canDelete = isAdmin || checkPermission(session, "bookings", "delete");
    const stitchingOptions = initialStitchingOptions || [];

    const [branchList, setBranchList] = useState(branches || []);
    const [showNewBookingBranchDialog, setShowNewBookingBranchDialog] = useState(false);
    const [measurementRefreshBooking, setMeasurementRefreshBooking] = useState(null);
    const [editingMeasurementSource, setEditingMeasurementSource] = useState(null);

    const hasOutdatedMeasurements = booking =>
        outdatedMeasurementItems(
            booking,
            booking?.customer?.measurements?.[0]
        ).length > 0;
    const pendingNewBookingCustomer = React.useRef(null);

    React.useEffect(() => {
        fetch('/api/branches')
            .then(res => res.ok ? res.json() : [])
            .then(data => {
                if (Array.isArray(data) && data.length > 0) {
                    setBranchList(data);
                }
            })
            .catch(err => console.error("Failed to load branches:", err));
    }, []);

    const allBranches = branchList && branchList.length > 0 ? branchList : branches;

    const [selectedBranchId, setSelectedBranchId] = useState(() => {
        if (userBranchId) {
            return String(userBranchId);
        }
        if (branches.length > 0) {
            return String(branches[0].id);
        }
        return "ALL";
    });

    React.useEffect(() => {
        if (session?.user?.branchId) {
            setSelectedBranchId(String(session.user.branchId));
        }
    }, [session?.user?.branchId]);

    const isBookingClosedAndPaid = (booking) => {
        if (!booking || isAdmin) return false;
        if (["PAID", "TRANSFERRED_TO_LEDGER"].includes(booking.status)) return true;
        const items = booking.items || [];
        const stitchItems = items.filter(i => !i.productId);
        const totalSuitQty = stitchItems.reduce((s, i) => s + activeSuitQuantity(i), 0);
        const deliveredQty = stitchItems.filter(i => i.itemStatus === "DELIVERED").reduce((s, i) => s + activeSuitQuantity(i), 0);
        const remainingSuitQty = Math.max(0, totalSuitQty - deliveredQty);

        const areAllItemsDelivered = stitchItems.length === 0 || remainingSuitQty === 0;
        const isPaymentCleared = parseFloat(booking.remainingAmount || 0) <= 0;

        return areAllItemsDelivered && isPaymentCleared;
    };
    
    // Helper to merge initial customers with any customer references inside the bookings list
    const getInitialCustomerOptions = () => {
        const customerMap = new Map();
        if (Array.isArray(customers)) {
            customers.forEach(c => {
                if (c && c.id) customerMap.set(c.id, c);
            });
        }
        if (Array.isArray(initialBookings)) {
            initialBookings.forEach(b => {
                if (b.customer && b.customer.id) {
                    customerMap.set(b.customer.id, b.customer);
                }
                if (b.billingCustomer && b.billingCustomer.id) {
                    customerMap.set(b.billingCustomer.id, b.billingCustomer);
                }
            });
        }
        return Array.from(customerMap.values());
    };

    const [customerOptions, setCustomerOptions] = useState(getInitialCustomerOptions);
    const [customerSearchInput, setCustomerSearchInput] = useState("");
    const [searchingCustomers, setSearchingCustomers] = useState(false);
    const [customerSearchFilters, setCustomerSearchFilters] = useState({
        name: "",
        fatherName: "",
        phone: "",
        address: "",
        measurementNo: ""
    });
    const [showCustomerGrid, setShowCustomerGrid] = useState(false);

    const filteredCustomers = (customerOptions || []).filter(c => {
        if (!c) return false;
        const matchName = !customerSearchFilters.name || (c.name || "").toLowerCase().includes(customerSearchFilters.name.toLowerCase());
        const matchFather = !customerSearchFilters.fatherName || (c.fatherName || "").toLowerCase().includes(customerSearchFilters.fatherName.toLowerCase());
        const matchPhone = !customerSearchFilters.phone || matchesCustomerPhone(c.phone, customerSearchFilters.phone);
        const matchAddress = !customerSearchFilters.address || (c.address || "").toLowerCase().includes(customerSearchFilters.address.toLowerCase());
        const matchMeas = !customerSearchFilters.measurementNo || (c.measurementNo || "").toLowerCase().includes(customerSearchFilters.measurementNo.toLowerCase());
        return matchName && matchFather && matchPhone && matchAddress && matchMeas;
    });

    const hasActiveSearch = Object.values(customerSearchFilters).some(val => val.trim() !== "");

    const handleSearchCustomers = async (query) => {
        if (!query.trim()) return;
        try {
            setSearchingCustomers(true);
            const res = await fetch(`/api/customers?search=${encodeURIComponent(query)}&limit=100`);
            if (res.ok) {
                const data = await res.json();
                const fetched = data.customers || [];
                
                setCustomerOptions(prev => {
                    const map = new Map(prev.map(c => [c.id, c]));
                    fetched.forEach(c => {
                        if (c && c.id) map.set(c.id, c);
                    });
                    return Array.from(map.values());
                });
            }
        } catch (err) {
            console.error("Failed to search customers:", err);
        } finally {
            setSearchingCustomers(false);
        }
    };

    React.useEffect(() => {
        if (!customerSearchInput.trim()) return;
        const timer = setTimeout(() => {
            handleSearchCustomers(customerSearchInput);
        }, 300);
        return () => clearTimeout(timer);
    }, [customerSearchInput]);

    const getTodayStr = () => {
        const d = new Date();
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    };

    const [bookings, setBookings] = useState(Array.isArray(initialBookings) ? initialBookings : []);
    const [searchQuery, setSearchQuery] = useState("");
    const [filterCustomerId, setFilterCustomerId] = useState(null);
    const [filterDateFrom, setFilterDateFrom] = useState(getTodayStr());
    const [filterDateTo, setFilterDateTo] = useState(getTodayStr());
    const [filterDeliveryFrom, setFilterDeliveryFrom] = useState("");
    const [filterDeliveryTo, setFilterDeliveryTo] = useState("");
    const [filterItemStatus, setFilterItemStatus] = useState("");
    const [filterMeasurementNo, setFilterMeasurementNo] = useState("");
    const [sortBy, setSortBy] = useState("bookingDate_desc");
    const [showForm, setShowForm] = useState(false);
    const [loading, setLoading] = useState(false);
    const [loadingBookings, setLoadingBookings] = useState(false);
    const [error, setError] = useState("");
    const [successMessage, setSuccessMessage] = useState("");

    // Billing Account search filters
    const [billingSearchFilters, setBillingSearchFilters] = useState({
        name: "",
        fatherName: "",
        phone: "",
        address: "",
        measurementNo: ""
    });
    const [showBillingGrid, setShowBillingGrid] = useState(false);

    const filteredBillingCustomers = (customerOptions || []).filter(c => {
        if (!c) return false;
        const matchName = !billingSearchFilters.name || (c.name || "").toLowerCase().includes(billingSearchFilters.name.toLowerCase());
        const matchFather = !billingSearchFilters.fatherName || (c.fatherName || "").toLowerCase().includes(billingSearchFilters.fatherName.toLowerCase());
        const matchPhone = !billingSearchFilters.phone || matchesCustomerPhone(c.phone, billingSearchFilters.phone);
        const matchAddress = !billingSearchFilters.address || (c.address || "").toLowerCase().includes(billingSearchFilters.address.toLowerCase());
        const matchMeas = !billingSearchFilters.measurementNo || (c.measurementNo || "").toLowerCase().includes(billingSearchFilters.measurementNo.toLowerCase());
        return matchName && matchFather && matchPhone && matchAddress && matchMeas;
    });

    const hasActiveBillingSearch = Object.values(billingSearchFilters).some(val => val.trim() !== "");

    const loadBookingsData = async (dateFrom, dateTo, search, delivFrom, delivTo, custId, branchId) => {
        try {
            setLoadingBookings(true);
            const params = new URLSearchParams();
            if (dateFrom) params.set("dateFrom", dateFrom);
            if (dateTo) params.set("dateTo", dateTo);
            if (search && search.trim()) params.set("search", search.trim());
            if (delivFrom) params.set("deliveryFrom", delivFrom);
            if (delivTo) params.set("deliveryTo", delivTo);
            if (custId) params.set("customerId", custId);
            const activeBranch = branchId !== undefined ? branchId : selectedBranchId;
            if (activeBranch && activeBranch !== "ALL") {
                params.set("branchId", activeBranch);
            }
            if (!dateFrom && !dateTo && !delivFrom && !delivTo && !search && !custId) {
                params.set("all", "true");
            }
            const res = await fetch(`/api/bookings?${params.toString()}`);
            if (res.ok) {
                const data = await res.json();
                setBookings(Array.isArray(data) ? data : []);
            }
        } catch (err) {
            console.error("Failed to load bookings:", err);
        } finally {
            setLoadingBookings(false);
        }
    };

    const isInitialMount = useRef(true);
    React.useEffect(() => {
        if (isInitialMount.current) {
            isInitialMount.current = false;
            return;
        }
        const timer = setTimeout(() => {
            loadBookingsData(filterDateFrom, filterDateTo, searchQuery, filterDeliveryFrom, filterDeliveryTo, filterCustomerId, selectedBranchId);
        }, 350);
        return () => clearTimeout(timer);
    }, [filterDateFrom, filterDateTo, searchQuery, filterDeliveryFrom, filterDeliveryTo, filterCustomerId, selectedBranchId]);

    // Pagination State
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(25);

    useEffect(() => {
        setPage(0);
    }, [searchQuery, filterDateFrom, filterDateTo, filterDeliveryFrom, filterDeliveryTo, filterCustomerId, filterItemStatus, filterMeasurementNo, selectedBranchId, sortBy]);

    // Payment Modal State
    const [payDialogOpen, setPayDialogOpen] = useState(false);
    const [payBooking, setPayBooking] = useState(null);
    const [payReceived, setPayReceived] = useState("");
    const [payDiscount, setPayDiscount] = useState("0");
    const [payDeliverQuantities, setPayDeliverQuantities] = useState({});
    const [payPaymentMethod, setPayPaymentMethod] = useState("CASH");
    const [payBankId, setPayBankId] = useState("");
    const [payCustomerBalance, setPayCustomerBalance] = useState(null);
    const [loadingPayCustomer, setLoadingPayCustomer] = useState(false);
    const [payCustomerOpenBookings, setPayCustomerOpenBookings] = useState([]);
    const [loadingOpenBookings, setLoadingOpenBookings] = useState(false);
    const [selectedBookingIds, setSelectedBookingIds] = useState([]);
    const [activeItemBookingId, setActiveItemBookingId] = useState(null);
    const [payDialogTab, setPayDialogTab] = useState(0); // 0 = Receive Payment, 1 = Transfer to Other Account
    const [transferTargetCustomer, setTransferTargetCustomer] = useState(null);
    const [transferAmount, setTransferAmount] = useState("");
    const [transferNote, setTransferNote] = useState("");
    const [transferring, setTransferring] = useState(false);
    const [paying, setPaying] = useState(false);
    const paymentSubmitLock = usePaymentLockRef(false);

    // Cashier Confirmation Modal State (Step 2)
    const [confirmBooking, setConfirmBooking] = useState(null);
    const [confirmAdvanceAmount, setConfirmAdvanceAmount] = useState("");
    const [confirmPaymentMethod, setConfirmPaymentMethod] = useState("CASH");
    const [confirmBankId, setConfirmBankId] = useState("");
    const [confirmCashAmount, setConfirmCashAmount] = useState("");
    const [confirmBankAmount, setConfirmBankAmount] = useState("");
    const [confirmNotes, setConfirmNotes] = useState("");
    const [confirming, setConfirming] = useState(false);
    const [confirmError, setConfirmError] = useState("");

    // Booking Creation Confirmation Mode (Step 1 vs 1-step direct)
    const [confirmImmediately, setConfirmImmediately] = useState(false);

    // Confirmation Tab Filter ("ALL" | "UNCONFIRMED" | "CONFIRMED")
    const [filterConfirmationTab, setFilterConfirmationTab] = useState("ALL");

    useEffect(() => {
        if (isCashier && !isAdmin) {
            setFilterConfirmationTab("UNCONFIRMED");
        }
    }, [isCashier, isAdmin]);

    const handleOpenConfirmDialog = (booking) => {
        setConfirmBooking(booking);
        setConfirmAdvanceAmount(booking.advanceAmount ? String(parseFloat(booking.advanceAmount)) : "");
        setConfirmPaymentMethod("CASH");
        setConfirmBankId(banks && banks.length > 0 ? String(banks[0].id) : "");
        setConfirmCashAmount("");
        setConfirmBankAmount("");
        setConfirmNotes("");
        setConfirmError("");
    };

    const handleDenyBooking = async () => {
        if (!confirmBooking || confirming) return;

        const reason = window.prompt(
            "Enter the reason for denying booking #" +
            confirmBooking.bookingNumber
        );

        if (reason === null) return;

        if (!reason.trim()) {
            setConfirmError("Denial reason is required.");
            return;
        }

        if (!window.confirm(
            "Permanently deny this booking? " +
            "Only the cashier denial record will remain."
        )) return;

        setConfirming(true);
        setConfirmError("");

        try {
            const response = await fetch("/api/bookings/deny", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    bookingId: confirmBooking.id,
                    reason: reason.trim()
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || "Failed to deny booking");
            }

            setSuccessMessage(
                "Booking #" + confirmBooking.bookingNumber +
                " denied successfully."
            );

            setConfirmBooking(null);

            await loadBookingsData(
                filterDateFrom,
                filterDateTo,
                searchQuery,
                filterDeliveryFrom,
                filterDeliveryTo,
                filterCustomerId
            );

        } catch (err) {
            setConfirmError(err.message);
        } finally {
            setConfirming(false);
        }
    };

    const handleConfirmSubmit = async () => {
        if (!confirmBooking) return;
        setConfirming(true);
        setConfirmError("");

        try {
            const adv = parseFloat(confirmAdvanceAmount || 0);
            const total = parseFloat(confirmBooking.totalAmount || 0);
            if (adv > total) {
                throw new Error(`Advance amount (Rs. ${formatMoney(adv)}) cannot exceed total bill (Rs. ${formatMoney(total)})`);
            }

            if (confirmPaymentMethod === "BANK" && !confirmBankId) {
                throw new Error("Please select a bank account");
            }
            if (confirmPaymentMethod === "BOTH") {
                const cAmt = parseFloat(confirmCashAmount || 0);
                const bAmt = parseFloat(confirmBankAmount || 0);
                if (cAmt + bAmt !== adv) {
                    throw new Error(`Cash amount (Rs. ${cAmt}) + Bank amount (Rs. ${bAmt}) must equal total advance (Rs. ${adv})`);
                }
                if (bAmt > 0 && !confirmBankId) {
                    throw new Error("Please select a bank account");
                }
            }

            const response = await submitWithDrWarning("/api/bookings/confirm", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    bookingId: confirmBooking.id,
                    advanceAmount: adv,
                    paymentMethod: confirmPaymentMethod,
                    bankId: (confirmPaymentMethod === "BANK" || confirmPaymentMethod === "BOTH") ? parseInt(confirmBankId) : null,
                    cashAmount: confirmPaymentMethod === "BOTH" ? parseFloat(confirmCashAmount || 0) : 0,
                    bankAmount: confirmPaymentMethod === "BOTH" ? parseFloat(confirmBankAmount || 0) : 0,
                    notes: confirmNotes
                })
            });

            const data = await response.json();
            if (!response.ok) {
                throw new Error(data.error || "Failed to confirm booking");
            }

            setSuccessMessage(`Booking #${confirmBooking.bookingNumber} confirmed and advance of Rs. ${formatMoney(adv)} recorded successfully!`);
            setConfirmBooking(null);
            await loadBookingsData(filterDateFrom, filterDateTo, searchQuery, filterDeliveryFrom, filterDeliveryTo, filterCustomerId);
        } catch (err) {
            setConfirmError(err.message);
        } finally {
            setConfirming(false);
        }
    };

    const handleToggleBookingSelect = (bId) => {
        setSelectedBookingIds(prev => {
            if (prev.includes(bId)) {
                if (prev.length <= 1) return prev; // Keep at least one selected
                return prev.filter(id => id !== bId);
            } else {
                return [...prev, bId];
            }
        });
    };

    const handleToggleSelectAllBookings = () => {
        if (!payCustomerOpenBookings || payCustomerOpenBookings.length === 0) return;
        const allIds = payCustomerOpenBookings.map(b => b.id);
        if (selectedBookingIds.length === allIds.length) {
            setSelectedBookingIds([payBooking.id]);
        } else {
            setSelectedBookingIds(allIds);
        }
    };

    const handleSelectOnlyBooking = (targetBooking) => {
        setPayBooking(targetBooking);
        setSelectedBookingIds([targetBooking.id]);
        setActiveItemBookingId(targetBooking.id);
        const rem = parseFloat(targetBooking.remainingAmount || 0);
        setPayReceived(rem.toString());
        setTransferAmount(rem > 0 ? rem.toString() : "0");
    };

    const handleOpenPayDialog = (booking) => {
        if (["CANCELLED", "RETURNED"].includes(booking.status)) {
            alert("This booking is cancelled or returned.");
            return;
        }
        setPayBooking(booking);
        setSelectedBookingIds([booking.id]);
        setActiveItemBookingId(booking.id);
        setPayDiscount("0");
        setPayPaymentMethod("CASH");
        setPayBankId(banks && banks.length > 0 ? String(banks[0].id) : "");
        setPayDialogTab(0);
        setTransferTargetCustomer(null);
        setTransferSearchFilters({ name: "", fatherName: "", phone: "", address: "", measurementNo: "" });
        setShowTransferGrid(false);
        setTransferNote("");

        const effectiveCustomerId = booking.billingCustomerId || booking.customerId;
        const initialBal = booking.billingCustomer?.balance ?? booking.customer?.balance ?? customers.find(c => c.id === effectiveCustomerId)?.balance ?? 0;
        const initialBalNum = parseFloat(initialBal) || 0;
        setPayCustomerBalance(initialBalNum);

        const bookingRem = parseFloat(booking.remainingAmount || 0);
        const defaultPayAmt = initialBalNum > 0 ? initialBalNum : bookingRem;
        setPayReceived(defaultPayAmt.toString());
        setTransferAmount(bookingRem > 0 ? bookingRem.toString() : "0");

        // Initialize delivery quantities for undelivered items of this booking
        const initialDel = {};
        (booking.items || []).forEach(item => {
            if (item.itemStatus !== "DELIVERED") {
                initialDel[item.id] = activeSuitQuantity(item);
            }
        });
        setPayDeliverQuantities(initialDel);

        if (effectiveCustomerId) {
            setLoadingPayCustomer(true);
            fetch(`/api/customers/${effectiveCustomerId}`)
                .then(res => res.ok ? res.json() : null)
                .then(cust => {
                    if (cust && cust.balance !== undefined) {
                        const freshBal = parseFloat(cust.balance) || 0;
                        setPayCustomerBalance(freshBal);
                        if (freshBal > 0) {
                            setPayReceived(freshBal.toString());
                        }
                    }
                })
                .catch(err => console.error("Failed to fetch fresh customer balance", err))
                .finally(() => setLoadingPayCustomer(false));

            setLoadingOpenBookings(true);
            fetch(`/api/bookings?customerId=${effectiveCustomerId}&unpaidOnly=true&all=true`)
                .then(res => res.ok ? res.json() : [])
                .then(data => {
                    const list = Array.isArray(data) ? data : (data?.bookings || []);
                    const unpaidList = list.filter(b => parseFloat(b.remainingAmount || 0) > 0);
                    // Ensure the active booking is in the list
                    if (bookingRem > 0 && !unpaidList.some(b => b.id === booking.id)) {
                        unpaidList.unshift(booking);
                    }
                    setPayCustomerOpenBookings(unpaidList);

                    // Pre-select ALL open unpaid bookings when opened so multiple bookings can be paid together
                    if (unpaidList.length > 0) {
                        setSelectedBookingIds(unpaidList.map(b => b.id));
                        const totUnpaidDue = unpaidList.reduce((sum, b) => sum + (parseFloat(b.remainingAmount || 0)), 0);
                        setTransferAmount(totUnpaidDue > 0 ? totUnpaidDue.toString() : (bookingRem > 0 ? bookingRem.toString() : "0"));
                    }

                    // Prepopulate deliver quantities for items in all open bookings
                    const openDel = {};
                    unpaidList.forEach(b => {
                        (b.items || []).forEach(item => {
                            if (item.itemStatus !== "DELIVERED") {
                                openDel[item.id] = activeSuitQuantity(item);
                            }
                        });
                    });
                    setPayDeliverQuantities(prev => ({ ...openDel, ...prev }));
                })
                .catch(err => console.error("Failed to fetch customer open bookings", err))
                .finally(() => setLoadingOpenBookings(false));
        } else {
            setPayCustomerOpenBookings(bookingRem > 0 ? [booking] : []);
        }

        setPayDialogOpen(true);
    };

    // Checkout Wizard State
    const [checkoutOpen, setCheckoutOpen] = useState(false);
    const [checkoutBooking, setCheckoutBooking] = useState(null);
    const [checkoutStep, setCheckoutStep] = useState(1);
    const [checkoutQuantities, setCheckoutQuantities] = useState({});
    const [checkoutDiscount, setCheckoutDiscount] = useState("");
    const [checkoutCashReceived, setCheckoutCashReceived] = useState("");

    const handleOpenCheckout = (booking) => {
        if (["CANCELLED", "RETURNED"].includes(booking.status)) {
            alert("This booking is cancelled or returned.");
            return;
        }
        setCheckoutBooking(booking);
        setCheckoutStep(1);
        setCheckoutDiscount("");
        setCheckoutCashReceived("");
        
        // Initialize checkout quantities to all remaining undelivered quantities
        const initialQuants = {};
        (booking.items || []).forEach(item => {
            if (item.itemStatus !== "DELIVERED") {
                initialQuants[item.id] = activeSuitQuantity(item);
            }
        });
        setCheckoutQuantities(initialQuants);
        setCheckoutOpen(true);
    };

    const handleCheckoutSubmit = async () => {
        if (!checkoutBooking || paymentSubmitLock.current) return;

        if (isAdmin && ![1, 2].includes(Number(selectedBranchId))) {
            setError("Select GR or GC before processing this transaction.");
            return;
        }
        paymentSubmitLock.current = true;
        setPaying(true);
        setError("");
        try {
            const itemsToDeliver = Object.entries(checkoutQuantities).map(([itemId, qty]) => ({
                itemId: parseInt(itemId),
                quantityToDeliver: parseFloat(qty) || 0
            }));

            const response = await submitWithDrWarning("/api/bookings/checkout", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    bookingId: checkoutBooking.id,
                    branchId: isAdmin
                        ? Number(selectedBranchId)
                        : Number(session?.user?.branchId),
                    itemsToDeliver,
                    discount: parseFloat(checkoutDiscount) || 0,
                    cashReceived: parseFloat(checkoutCashReceived) || 0
                })
            });

            if (!response.ok) {
                const errData = await response.json();
                throw new Error(errData.error || "Failed to process checkout");
            }

            await loadBookingsData(filterDateFrom, filterDateTo, searchQuery, filterDeliveryFrom, filterDeliveryTo, filterCustomerId);

            const checkoutResult = await response.json();
            setSuccessMessage(checkoutResult.pending
                ? "Payment submitted for cashier approval. Delivery updated."
                : "Checkout processed successfully!");
            setCheckoutOpen(false);
        } catch (err) {
            setError(err.message);
        } finally {
            paymentSubmitLock.current = false;
            setPaying(false);
        }
    };

    const handlePaySubmit = async () => {
        if (!payBooking || paymentSubmitLock.current) return;

        if (isAdmin && ![1, 2].includes(Number(selectedBranchId))) {
            setError("Select GR or GC before processing this transaction.");
            return;
        }
        paymentSubmitLock.current = true;
        setPaying(true);
        setError("");
        try {
            const amount = parseFloat(payReceived) || 0;
            const discount = parseFloat(payDiscount) || 0;
            if (amount < 0 || discount < 0) {
                throw new Error("Payment and discount amounts cannot be negative");
            }

            // Target selected bookings
            const selectedBookingsList = payCustomerOpenBookings.length > 0
                ? payCustomerOpenBookings.filter(b => selectedBookingIds.includes(b.id))
                : [payBooking];

            // Allocate discount and payment across selected bookings
            let remD = discount;
            let remP = amount;

            const bookingAllocations = selectedBookingsList.map((b, idx) => {
                const bRem = parseFloat(b.remainingAmount || 0);
                const d = Math.min(bRem, remD);
                remD -= d;

                const remAfterD = Math.max(0, bRem - d);
                const isLast = (idx === selectedBookingsList.length - 1);
                const p = isLast ? remP : Math.min(remAfterD, remP);
                remP -= p;

                const bItemsDelivery = (b.items || []).map(item => ({
                    itemId: item.id,
                    deliverNowQty: payDeliverQuantities[item.id] !== undefined
                        ? parseFloat(payDeliverQuantities[item.id]) || 0
                        : (item.itemStatus === "DELIVERED" ? 0 : activeSuitQuantity(item))
                }));

                return {
                    bookingId: b.id,
                    paymentAmount: Math.max(0, p),
                    discountAmount: Math.max(0, d),
                    itemsDelivery: bItemsDelivery
                };
            });

            const allItemsDelivery = bookingAllocations.flatMap(a => a.itemsDelivery);

            const res = await submitWithDrWarning("/api/bookings/pay", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    bookingId: payBooking.id,
                    branchId: isAdmin
                        ? Number(selectedBranchId)
                        : Number(session?.user?.branchId),
                    bookingIds: selectedBookingIds,
                    bookingAllocations,
                    paymentAmount: amount,
                    discountAmount: discount,
                    itemsDelivery: allItemsDelivery,
                    paymentMethod: payPaymentMethod,
                    bankId: payPaymentMethod === 'BANK' && payBankId ? parseInt(payBankId) : null
                })
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || "Failed to process update");
            }

            // Refresh bookings
            await loadBookingsData(filterDateFrom, filterDateTo, searchQuery, filterDeliveryFrom, filterDeliveryTo, filterCustomerId);

            const paymentResult = await res.json();
            setSuccessMessage(paymentResult.pending
                ? "Payment submitted for cashier approval."
                : "Updated successfully!");
            setPayDialogOpen(false);
        } catch (err) {
            setError(err.message);
        } finally {
            paymentSubmitLock.current = false;
            setPaying(false);
        }
    };

    const handleTransferSubmit = async () => {
        if (!payBooking) return;
        if (!transferTargetCustomer) {
            setError("Please select a target customer account to transfer the balance to");
            return;
        }
        const tAmt = parseFloat(transferAmount) || 0;
        if (tAmt <= 0) {
            setError("Transfer amount must be greater than zero");
            return;
        }

        setTransferring(true);
        setError("");
        try {
            const selectedBookingsList = payCustomerOpenBookings.length > 0
                ? payCustomerOpenBookings.filter(b => selectedBookingIds.includes(b.id))
                : [payBooking];

            const itemsDelivery = [];
            selectedBookingsList.forEach(b => {
                (b.items || []).forEach(item => {
                    if (item.itemStatus !== "DELIVERED") {
                        const val = payDeliverQuantities[item.id] !== undefined
                            ? parseFloat(payDeliverQuantities[item.id]) || 0
                            : 0;
                        itemsDelivery.push({
                            itemId: item.id,
                            deliverNowQty: val
                        });
                    }
                });
            });

            const res = await fetch("/api/bookings/transfer-balance", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    bookingId: payBooking.id,
                    bookingIds: selectedBookingIds,
                    targetCustomerId: transferTargetCustomer.id,
                    transferAmount: tAmt,
                    note: transferNote,
                    itemsDelivery
                })
            });

            const data = await res.json();

            if (!res.ok) {
                throw new Error(data.error || "Failed to transfer balance");
            }

            await loadBookingsData(filterDateFrom, filterDateTo, searchQuery, filterDeliveryFrom, filterDeliveryTo, filterCustomerId);

            if (data.pendingApproval) {
                setSuccessMessage(
                    `Balance transfer of Rs. ${formatMoney(tAmt)} to ${transferTargetCustomer.name} submitted for cashier approval. Any selected deliveries have been recorded.`
                );
            } else {
                setSuccessMessage(
                    `Successfully transferred Rs. ${formatMoney(tAmt)} to ${transferTargetCustomer.name}'s account!`
                );
            }
            setPayDialogOpen(false);
        } catch (err) {
            setError(err.message);
        } finally {
            setTransferring(false);
        }
    };

    // View Modal State
    const [viewOpen, setViewOpen] = useState(false);
    const [selectedBooking, setSelectedBooking] = useState(null);
    const [editingBookingId, setEditingBookingId] = useState(null);
    const [editingBookingVersion, setEditingBookingVersion] = useState(null);
    const [originalBill, setOriginalBill] = useState(null);

    const [printBooking, setPrintBooking] = useState(null);
    const [printType, setPrintType] = useState("BILL"); // 'BILL' or 'STITCHING'
    const [printDialogOpen, setPrintDialogOpen] = useState(false);
    const [customerMeasurements, setCustomerMeasurements] = useState(null);
    const [tempPrintBooking, setTempPrintBooking] = useState(null);

    // Bulk select state
    const [selectedIds, setSelectedIds] = useState(new Set());
    const [isBulkPrint, setIsBulkPrint] = useState(false);
    const [bulkPrintBookings, setBulkPrintBookings] = useState([]);


    const handlePrintList = () => {
        const bookings = filteredBookings;
        if (bookings.length === 0) return;
        const fmt = (d) => d ? new Date(d).toLocaleDateString('en-GB') : '—';
        const dateFrom = filterDateFrom || filterDeliveryFrom || null;
        const dateTo = filterDateTo || filterDeliveryTo || null;

        const totalSuitsSum = bookings.reduce((sum, booking) => {
            const qty = (booking.items || []).filter(i => !i.productId).reduce((s, i) => s + activeSuitQuantity(i), 0);
            return sum + qty;
        }, 0);

        const rowsHtml = bookings.map((booking, idx) => {
            const tailorNames = (booking.staff || []).filter(s => s.role === 'TAILOR').map(s => s.customer?.name).join(', ');
            const totalQty = (booking.items || []).filter(i => !i.productId).reduce((s, i) => s + activeSuitQuantity(i), 0);
            const branchName = booking.branch?.name || (branches.find(b => b.id === booking.branchId)?.name) || 'Main Branch';
            const bg = idx % 2 === 0 ? '#f9f9f9' : '#ffffff';
            return `<tr style="background:${bg}">
                <td style="border:1px solid #ddd;padding:4px 6px;font-weight:700;color:#7c3aed">#${booking.bookingNumber || booking.id}</td>
                <td style="border:1px solid #ddd;padding:4px 6px;font-weight:600">${branchName}</td>
                <td style="border:1px solid #ddd;padding:4px 6px;font-weight:600">${booking.customer?.name || '—'}</td>
                <td style="border:1px solid #ddd;padding:4px 6px">${booking.customer?.address || '—'}</td>
                <td style="border:1px solid #ddd;padding:4px 6px">${booking.customer?.measurementNo || '—'}</td>
                <td style="border:1px solid #ddd;padding:4px 6px">${fmt(booking.bookingDate)}</td>
                <td style="border:1px solid #ddd;padding:4px 6px">${fmt(booking.deliveryDate)}</td>
                <td style="border:1px solid #ddd;padding:4px 6px">${tailorNames || '—'}</td>
                <td style="border:1px solid #ddd;padding:4px 6px">${totalQty}</td>
                <td style="border:1px solid #ddd;padding:4px 6px;font-size:10px">${booking.notes || '—'}</td>
            </tr>`;
        }).join('');

        const periodHtml = (dateFrom || dateTo)
            ? `<div style="text-align:center;font-size:11px;color:#555;margin-bottom:6px">Period: ${dateFrom ? fmt(dateFrom) : '—'} to ${dateTo ? fmt(dateTo) : '—'}</div>`
            : '';

        const bookingBranchId = bookings[0]?.branchId || bookings[0]?.branch?.id;
        const activeBranch = (selectedBranchId && selectedBranchId !== "ALL")
            ? branches.find(b => String(b.id) === String(selectedBranchId))
            : (bookingBranchId ? branches.find(b => String(b.id) === String(bookingBranchId)) : null)
              || bookings[0]?.branch
              || (session?.user?.branchId ? branches.find(b => String(b.id) === String(session.user.branchId)) : null)
              || branches[0];
        const reportBrandName = activeBranch?.name || "Grace Cloth and Tailors";
        const reportLogo = activeBranch?.logo || "/logo.png";
        const reportPhone = activeBranch?.phone || "";
        const reportAddress = activeBranch?.address || "";
        const reportSlogan = activeBranch?.slogan || "";

        const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>Booking List Report</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,sans-serif;color:#000;padding:12px;font-size:11px}
.hdr{border-bottom:3px solid #1a1a2e;padding-bottom:8px;margin-bottom:10px;display:flex;align-items:center;gap:12px}
.hdr img{width:56px;height:56px;object-fit:contain}
.hdr-text{flex:1;text-align:center}
.hdr-text h1{font-size:20px;font-weight:900;letter-spacing:1px;color:#1a1a2e;text-transform:uppercase}
.hdr-text .tagline{font-size:11px;color:#555;font-style:italic;margin-top:2px}
.hdr-text .phone{font-size:11px;color:#222;margin-top:3px}
.hdr-text .address{font-size:10px;color:#444;margin-top:2px}
table{width:100%;border-collapse:collapse}
thead tr{background:#1a1a2e;color:#fff}
th{border:1px solid #555;padding:5px 6px;text-align:left}
tfoot tr{background:#1a1a2e;color:#fff;font-weight:700}
tfoot td{border:1px solid #555;padding:5px 6px;text-align:right}
@media print{body{padding:0}@page{size:A4 portrait;margin:10mm}}
</style>
</head>
<body>
<div class="hdr">
    <img src="${reportLogo}" alt="Logo" onerror="this.src='/logo.png'"/>
    <div class="hdr-text">
        <h1>${reportBrandName}</h1>
        ${reportSlogan ? `<div class="tagline">${reportSlogan}</div>` : ''}
        ${reportPhone ? `<div class="phone">📞 ${reportPhone}</div>` : ''}
        ${reportAddress ? `<div class="address">${reportAddress}</div>` : ''}
    </div>
</div>
<div style="text-align:center;font-size:14px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#1a1a2e;margin:8px 0">Booking List Report</div>
${periodHtml}
<div style="text-align:center;font-size:11px;color:#555;margin-bottom:10px">Total Bookings: <strong>${bookings.length}</strong></div>
<table>
    <thead>
        <tr>
            <th style="width:9%">Booking No</th>
            <th style="width:11%">Branch</th>
            <th style="width:12%">Customer Name</th>
            <th style="width:14%">Address</th>
            <th style="width:9%">Measurement No</th>
            <th style="width:9%">Booking Date</th>
            <th style="width:9%">Delivery Date</th>
            <th style="width:9%">Tailor Name</th>
            <th style="width:8%">Suit Qty</th>
            <th style="width:10%">Notes</th>
        </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
    <tfoot>
        <tr style="background:#1a1a2e;color:#fff;font-weight:700;">
            <td colspan="8" style="border:1px solid #555;padding:5px 6px;text-align:right;">TOTAL (${bookings.length} bookings):</td>
            <td style="border:1px solid #555;padding:5px 6px;text-align:left;">${totalSuitsSum}</td>
            <td style="border:1px solid #555;padding:5px 6px;"></td>
        </tr>
    </tfoot>
</table>
<script>window.onload=()=>{window.print()}<\/script>
</body>
</html>`;

        const win = window.open('', '_blank');
        win.document.write(html);
        win.document.close();
    };

    // Inline staff edit state
    const [staffEditOpen, setStaffEditOpen] = useState(false);
    const [staffEditBooking, setStaffEditBooking] = useState(null);
    const [staffEditTailorIds, setStaffEditTailorIds] = useState([]);
    const [staffEditCutterIds, setStaffEditCutterIds] = useState([]);

    const triggerPrint = React.useCallback(() => {
        const prev = document.title;
        document.title = '';
        setTimeout(() => {
            window.print();
            document.title = prev;
        }, 500);
    }, []);

    // Effect to trigger print when printBooking is set
    React.useEffect(() => {
        if (printBooking) {
            const timer = setTimeout(() => triggerPrint(), 400);
            return () => clearTimeout(timer);
        }
    }, [printBooking, triggerPrint]);

    // Measurement field keys shared between cart items and measurement records
    const SUIT_MEASUREMENT_KEYS = [
        "qameez_lambai", "bazoo", "teera", "galaa", "chaati",
        "gheera", "kaf", "gehra_gird", "kandha", "chaati_around", "kamar_around",
        "hip_around", "shalwar_lambai", "puhncha", "shalwar_gheera",
        "front_pocket", "side_pocket", "shalwar_pocket"
    ];

    const WAISTCOAT_MEASUREMENT_KEYS = [
        "wskot_lambai", "wskot_teera", "wskot_gala", "wskot_chaati", "wskot_kamar", "wskot_hip"
    ];

    const MEASUREMENT_KEYS = [...SUIT_MEASUREMENT_KEYS, ...WAISTCOAT_MEASUREMENT_KEYS];

    const applyMeasurementToItem = (item, measurement) => ({
        ...item,
        ...Object.fromEntries(MEASUREMENT_KEYS.map(k => [k, measurement?.[k] ?? ""])),
        itemNote: item.itemNote || measurement?.notes || "",
    });

    // Fetch measurements by customerId or fallback measurementNo; returns the record for immediate use
    const fetchMeasurements = async (customerId, measurementNo = null) => {
        if (!customerId && !measurementNo) return null;
        try {
            if (customerId) {
                const res = await fetch(`/api/measurements?customerId=${customerId}`);
                if (res.ok) {
                    const data = await res.json();
                    if (Array.isArray(data) && data.length > 0) {
                        return data[0];
                    }
                }
            }
            if (measurementNo && measurementNo.toString().trim()) {
                const res = await fetch(`/api/measurements?measurementNo=${encodeURIComponent(measurementNo.toString().trim())}`);
                if (res.ok) {
                    const data = await res.json();
                    if (Array.isArray(data) && data.length > 0) {
                        return data[0];
                    }
                }
            }
        } catch (error) {
            console.error("Failed to fetch measurements", error);
        }
        return null;
    };

    const handlePrintClick = (booking) => {
        setTempPrintBooking(booking);
        setPrintDialogOpen(true);
    };

    const openStitchingTicketWindow = async (bookingOrBookings, measurements) => {
        const bookingList = Array.isArray(bookingOrBookings) ? bookingOrBookings : [bookingOrBookings];
        if (bookingList.length === 0) return;

        const bookingMeasMap = new Map();
        for (const b of bookingList) {
            const cId = b.customerId || b.customer?.id;
            const mNo = b.customer?.measurementNo;
            let m = null;
            // 1. If passed measurements strictly match this booking's customerId or measurementNo
            if (measurements && (measurements.customerId === cId || (mNo && measurements.customer?.measurementNo === mNo))) {
                m = measurements;
            }
            // 2. If booking already has measurements for this customer
            if (!m && b.customer?.measurements?.length > 0) {
                m = b.customer.measurements[0];
            }
            // 3. Otherwise fetch from API against customerId or measurementNo
            if (!m && (cId || mNo)) {
                m = await fetchMeasurements(cId, mNo);
            }
            bookingMeasMap.set(b.id, m);
        }

        const fmt = (d) => d ? new Date(d).toLocaleDateString('en-GB') : '—';

        const buildBookingHtml = (booking, meas) => {
            const cust = booking.customer || (customerOptions || []).find(c => c.id === booking.customerId);
            const tailors = (booking.staff || []).filter(s => s.role === 'TAILOR').map(s => s.customer?.name).join(', ');
            const cutters = (booking.staff || []).filter(s => s.role === 'CUTTER').map(s => s.customer?.name).join(', ');
            const stitchingItems = (booking.items || []).filter(item => !item.productId);
            const itemsToRender = stitchingItems.length > 0 
                ? stitchingItems.slice(0, 1) 
                : (booking.items && booking.items.length > 0 ? [booking.items[0]] : [{}]);

            const getStitchingBoxes = (item = {}) => {
                const boxes = [];
                if (item?.galaType) boxes.push(item.galaType === 'ban' ? `Gala: Ban${item.galaSize ? ` ${item.galaSize}"` : ''}` : `Gala: Collar${item.galaSize ? ` ${item.galaSize}"` : ''}`);
                if (item?.cuffType) boxes.push(item.cuffType === 'single' ? 'Cuff: Single' : item.cuffType === 'double folding' ? 'Cuff: Double' : 'Cuff: Open');
                if (item?.pohnchaType) boxes.push(`Poncha: ${item.pohnchaType === 'saada' ? 'Saada' : item.pohnchaType === 'jaali' ? 'Jaali' : item.pohnchaType === 'karhaai' ? 'Karhai' : 'J+K'}`);
                if (item?.gheraType) boxes.push(`Ghera: ${item.gheraType === 'seedha' ? 'Seedha' : 'Gol'}`);
                if (item?.pocketType) boxes.push(`Pocket: ${item.pocketType === 'single' ? 'Single' : 'Double'}`);
                if (item?.shalwarType) boxes.push(`Shalwar: ${item.shalwarType === 'pajama' ? 'Pajama' : 'Shalwar'}`);
                if (item?.hasFrontPockets) boxes.push('Front Pockets');
                if (item?.hasShalwarPocket) boxes.push('Shalwar Pocket');
                (item?.selectedOptions || []).forEach(so => { if (so.stitchingOption?.name) boxes.push(so.stitchingOption.name); });
                return boxes;
            };

            const totalSuitsQty = stitchingItems.reduce((sum, item) => sum + activeSuitQuantity(item), 0);

            const itemsHtml = itemsToRender.map((item, idx) => {
                const isWskot = item?.stitchingType === "WAISTCOAT" || (!item?.qameez_lambai && item?.wskot_lambai);
                const src = item || {};

                const rightFields = isWskot ? [
                    ['واسکٹ لمبائی', src?.wskot_lambai],
                    ['تیرہ', src?.wskot_teera],
                    ['گلا', src?.wskot_gala],
                    ['چھاتی', src?.wskot_chaati],
                    ['کمر', src?.wskot_kamar],
                    ['ہپ', src?.wskot_hip],
                ] : [
                    ['قمیض', src?.qameez_lambai],
                    ['تیرہ', src?.teera],
                    ['بازو', src?.bazoo],
                    ['گلا', src?.galaa],
                    ['شلوار لمبائی', src?.shalwar_lambai],
                    ['پائنچہ', src?.puhncha],
                    ['شلوار گھیرا', src?.shalwar_gheera],
                    ['ہپ گرد', src?.hip_around],
                ];

                const middleFields = isWskot ? [] : [
                    ['کندھا', src?.kandha],
                    ['چھاتی', src?.chaati || src?.chaati_around],
                    ['کمر', src?.kamar_around],
                    ['گھیرا', src?.gheera || src?.gehra_gird],
                    ['کف', src?.kaf],
                ];

                const rowsHtml = (fields) => fields.map(([label, val]) => `<tr>
                        <td class="mv">${val ? `<span class="ul">${val}</span>` : '&nbsp;'}</td>
                        <td class="ml">${label}</td>
                    </tr>`).join('');

                const options = getStitchingBoxes(item);
                const boxesHtml = options.map(val => `<div class="sbox">${val}</div>`).join('');

                const measNotes = '';
                const itemNotes = item?.itemNote?.trim() || '';
                const displayNotes = [measNotes, itemNotes && itemNotes !== measNotes ? itemNotes : null].filter(Boolean).join('\n\n');

                return `
                <div class="suit">
                    <div class="suit-body">
                        <div class="col-left">
                            <div class="notes-area">
                                <div class="lbl">Notes:</div>
                                <div class="nbox">${displayNotes || ''}</div>
                            </div>
                            <div class="order-note">
                                <div class="lbl">Order note:</div>
                                <div class="nbox-sm">${booking.notes || ''}</div>
                            </div>
                        </div>
                        <div class="col-stitch">
                            <div>
                                <table class="mt"><tbody>${rowsHtml(middleFields)}</tbody></table>
                                ${boxesHtml ? `<div style="padding:4px 6px;">${boxesHtml}</div>` : ''}
                            </div>
                            ${!isWskot ? `
                            <div class="pockets-section">
                                <div style="text-align:center;font-weight:700;font-size:15px;margin-bottom:4px;">Pockets</div>
                                <table style="width:100%;border-collapse:collapse;text-align:center;font-size:15px;border:1px solid #000;">
                                    <thead>
                                        <tr style="background:#f5f5f5;">
                                            <th style="border:1px solid #000;padding:3px 2px;font-weight:700;width:33.33%;">F</th>
                                            <th style="border:1px solid #000;padding:3px 2px;font-weight:700;width:33.33%;">Side</th>
                                            <th style="border:1px solid #000;padding:3px 2px;font-weight:700;width:33.33%;">Shalwar</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr>
                                            <td style="border:1px solid #000;padding:4px;height:40px;font-weight:700;font-size:16px;">${src?.front_pocket || '&nbsp;'}</td>
                                            <td style="border:1px solid #000;padding:4px;height:40px;font-weight:700;font-size:16px;">${src?.side_pocket || '&nbsp;'}</td>
                                            <td style="border:1px solid #000;padding:4px;height:40px;font-weight:700;font-size:16px;">${src?.shalwar_pocket || '&nbsp;'}</td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            ` : ''}
                        </div>
                        <div class="col-meas">
                            <table class="mt" style="border-top:none;"><tbody>${rowsHtml(rightFields)}</tbody></table>
                        </div>
                    </div>
                </div>`;
            }).join('');


            const bookingBranch = (branches || []).find(b => String(b.id) === String(booking.branchId || booking.branch?.id)) || booking.branch || branches?.[0];
            const brandName = bookingBranch?.name || "Grace Cloth and Tailors";
            const brandLogo = bookingBranch?.logo || "/logo.png";
            const brandSlogan = bookingBranch?.slogan || "";
            const brandPhone = bookingBranch?.phone || "";
            const brandAddress = bookingBranch?.address || "";

            return `
            <div class="booking-page">
                <div class="hdr">
                    <img src="${brandLogo}" alt="Logo" onerror="this.src='/logo.png'"/>
                    <div class="hdr-text">
                        <h1>${brandName}</h1>
                        ${brandSlogan ? `<div class="tagline">${brandSlogan}</div>` : ''}
                        ${brandPhone ? `<div class="phone">📞 ${brandPhone}</div>` : ''}
                        ${brandAddress ? `<div class="address">${brandAddress}</div>` : ''}
                    </div>
                </div>
                <div class="title">Stitching Details &nbsp;|&nbsp; بکنگ پرچی</div>
                <table class="info-table">
                    <tbody>
                        <tr>
                            <td style="width:50%"><b>Customer Name:</b> <span style="font-weight:700;font-size:18px;">${cust?.name || booking.customer?.name || '—'}</span></td>
                            <td style="width:50%"><b>Address:</b> ${cust?.address || booking.customer?.address || '—'}</td>
                        </tr>
                        <tr>
                            <td><b>Measurement no:</b> <b>${cust?.measurementNo || booking.customer?.measurementNo || '—'}</b></td>
                            <td><b>Booking no:</b> <b style="color:#1a1a2e;">${booking.bookingNumber || booking.id}</b></td>
                        </tr>
                        <tr>
                            <td colspan="2" style="padding:0;border:none;">
                                <table style="width:100%;border-collapse:collapse;">
                                    <tr>
                                        <td style="border:1px solid #000;padding:10px 8px;width:33.33%"><b>Booking Date:</b> ${fmt(booking.bookingDate)}</td>
                                        <td style="border:1px solid #000;padding:10px 8px;width:33.33%"><b>Delivery Date:</b> ${fmt(booking.deliveryDate)}</td>
                                        <td style="border:1px solid #000;padding:10px 8px;width:33.34%"><b>Suit Qty:</b> <b>${totalSuitsQty > 0 ? totalSuitsQty : (itemsToRender[0]?.quantity || 1)}</b></td>
                                    </tr>
                                </table>
                            </td>
                        </tr>
                        <tr>
                            <td><b>Tailor name:</b> ${tailors || '—'}</td>
                            <td><b>Cutter name:</b> ${cutters || '—'}</td>
                        </tr>
                    </tbody>
                </table>
                ${itemsHtml}
            </div>`;
        };

        const title = bookingList.length === 1
            ? `Tailor Ticket — ${bookingList[0].bookingNumber || bookingList[0].id}`
            : `Tailor Tickets — ${bookingList.length} Bookings`;

        const allBookingsHtml = bookingList.map(b => {
            const m = bookingMeasMap.get(b.id);
            return buildBookingHtml(b, m);
        }).join('');

        const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>${title}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,sans-serif;color:#000;padding:12px;font-size:16px}
.hdr{border-bottom:3px solid #1a1a2e;padding-bottom:8px;margin-bottom:10px;display:flex;align-items:center;gap:12px}
.hdr img{width:64px;width:64px;object-fit:contain}
.hdr-text{flex:1;text-align:center}
.hdr-text h1{font-size:20px;font-weight:900;letter-spacing:1px;color:#1a1a2e;text-transform:uppercase}
.hdr-text .tagline{font-size:11px;color:#555;font-style:italic;margin-top:2px}
.hdr-text .phone{font-size:11px;color:#222;margin-top:3px}
.hdr-text .address{font-size:10px;color:#444;margin-top:2px}
.title{text-align:center;font-size:16px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:#1a1a2e;margin:6px 0 10px}
.info-table{width:100%;border-collapse:collapse;font-size:16px;border:1px solid #000;margin-bottom:8px}
.info-table td{border:1px solid #000;padding:10px 8px}
.booking-page{
    page-break-after:always;
    break-after:page;
    page-break-inside:avoid;
    width:100%;
    margin-bottom:30px;
}
.booking-page:last-child{
    page-break-after:auto;
    break-after:auto;
}
.suit{border:1px solid #000;margin-bottom:8px;page-break-inside:avoid;break-inside:avoid}
.suit-body{display:flex;align-items:stretch}
.col-left{flex:0 0 28%;border-right:1px solid #000;display:flex;flex-direction:column}
.notes-area{flex:1;padding:8px;min-height:200px;display:flex;flex-direction:column}
.lbl{font-size:16px;font-weight:700;margin-bottom:4px}
.col-stitch{flex:0 0 34%;border-right:1px solid #000;display:flex;flex-direction:column;justify-content:space-between}
.col-meas{flex:0 0 38%}
.mt{width:100%;border-collapse:collapse}
.ml{padding:0 8px;height:62px;font-size:20px;font-weight:700;border-bottom:1px solid #000;border-left:1px solid #000;width:50%;white-space:nowrap;text-align:right;vertical-align:middle;font-family:'Alvi Lahori Nastaleeq', 'Alvi Nastaleeq', 'Noto Nastaliq Urdu', Urdu, sans-serif}
.mv{padding:0 8px;height:62px;font-size:20px;font-weight:700;border-bottom:1px solid #000;text-align:left;vertical-align:middle;width:50%}
.col-meas tr:last-child .ml,.col-meas tr:last-child .mv{border-bottom:none}
.ul{display:inline-block;min-width:50px;font-weight:700;text-decoration:none}
.sbox{border:1px solid #000;margin:3px 0;padding:4px 6px;min-height:40px;font-size:15px;font-weight:700;background:#fafafa;display:flex;align-items:center}
.pockets-section{border-top:1px solid #000;padding:4px 6px 6px}
.nbox{flex:1;font-size:18px;font-weight:600;line-height:1.5;white-space:pre-wrap;font-family:Arial, 'Noto Nastaliq Urdu', 'Alvi Lahori Nastaleeq', sans-serif}
.nbox-sm{font-size:16px;font-weight:600;line-height:1.4;white-space:pre-wrap;font-family:Arial, 'Noto Nastaliq Urdu', 'Alvi Lahori Nastaleeq', sans-serif}
.order-note{border-top:1px solid #000;padding:8px;min-height:90px}
@media print{
    body{padding:0}
    @page{size:A4 portrait;margin:10mm}
}
</style>
</head>
<body>
${allBookingsHtml}
<script>window.onload=()=>{window.print()}<\/script>
</body>
</html>`;

        const win = window.open('', '_blank');
        win.document.write(html);
        win.document.close();
    };

    const openCustomerBillWindow = (bookingOrBookings, isMerged = false, printWindow = null) => {
        const rawList = Array.isArray(bookingOrBookings) ? bookingOrBookings : [bookingOrBookings];
        const bookingList = rawList.filter(Boolean);
        if (bookingList.length === 0) return;

        const fmt = (d) => d ? new Date(d).toLocaleDateString('en-GB') : '—';
        const currentBranches = (branchList && branchList.length > 0) ? branchList : (branches || []);
        const bookingBranchId = bookingList[0]?.branchId || bookingList[0]?.branch?.id;
        const matchedBranch = currentBranches.find(b => String(b.id) === String(bookingBranchId));
        const fallbackBranch = bookingList[0]?.branch || (currentBranches.length > 0 ? currentBranches[0] : null);

        const activeBranch = {
            ...(fallbackBranch || {}),
            ...(matchedBranch || {}),
            notes: matchedBranch?.notes || bookingList[0]?.branch?.notes || fallbackBranch?.notes || ""
        };

        const brandName = activeBranch?.name || "GC CLOTH AND TAILORS";
        const slogan = activeBranch?.slogan || "Proudly Part of Grace Tailor's and Cloth House, Dinga";
        const logo = activeBranch?.logo || "/logo.png";
        const phone = activeBranch?.phone || "0318-6284318";
        const address = activeBranch?.address || "Mohri Chowk, Kharian, Gujrat";
        const branchNotes = activeBranch?.notes || "";
        let currentBranchNotes = branchNotes;

        const renderHeader = (titleText) => `
            <div style="text-align: center; margin-bottom: 6px;">
                ${logo ? `<img src="${logo}" alt="Logo" onerror="this.src='/logo.png';" style="width: 44px; height: 44px; object-fit: contain; margin-bottom: 2px;" />` : ''}
                <div style="font-size: 14px; font-weight: 900; letter-spacing: 0.5px; text-transform: uppercase; color: #000; line-height: 1.2;">${brandName}</div>
                ${slogan ? `<div style="font-size: 8.5px; color: #444; font-style: italic; margin-top: 1px;">${slogan}</div>` : ''}
                ${phone ? `<div style="font-size: 9.5px; font-weight: 600; margin-top: 2px;">📞 ${phone}</div>` : ''}
                ${address ? `<div style="font-size: 9px; color: #333; margin-top: 1px;">${address}</div>` : ''}
                <div style="border-bottom: 1px dashed #000; margin: 5px 0 4px 0;"></div>
                <div style="font-size: 11px; font-weight: bold; text-transform: uppercase; letter-spacing: 0.5px;">${titleText}</div>
                <div style="border-bottom: 1px dashed #000; margin: 4px 0 6px 0;"></div>
            </div>
        `;

        const renderSingleBill = (booking) => {
            const bBranchId = booking.branchId || booking.branch?.id || bookingBranchId;
            const bMatched = currentBranches.find(b => String(b.id) === String(bBranchId));
            const currentBranchNotes = bMatched?.notes || booking.branch?.notes || branchNotes || "";
            const billingCust = booking.billingCustomer || booking.customer;
            const stitchItems = (booking.items || []).filter(item => !item.productId);
            const prodItems = (booking.items || []).filter(item => item.productId);
            const allItems = [...stitchItems, ...prodItems];

            const itemsHtml = allItems.map((item) => {
                const returnedQty = Number(item.returnedQuantity || 0);
                const activeQty = activeSuitQuantity(item);
                const fullyReturned = returnedQty > 0 && activeQty === 0;
                const returnValue = booking.invoiceReturns?.returnedItems?.[item.id]?.value;
                const isStitch = !item.productId;
                const unitPr = isStitch
                    ? (item.quantity > 1 ? parseFloat(item.totalPrice || 0) / item.quantity : parseFloat(item.totalPrice || 0))
                    : parseFloat(item.unitPrice || 0);
                const isWskot = item.stitchingType === "WAISTCOAT" || (!item.qameez_lambai && item.wskot_lambai);
                const itemType = isWskot ? "Waistcoat" : "Suit";
                const optNames = (item.selectedOptions || []).map(so => so.stitchingOption?.name).filter(Boolean).join(', ');
                const desc = isStitch
                    ? `<strong style="display:block;">${itemType} ${item.product?.name ? `(${item.product.name})` : ''}</strong>${optNames ? `<span style="font-size:8.5px;color:#333;">${optNames}</span>` : ''}`
                    : `<strong>${item.product?.name || 'Product'}</strong>`;

                return `
                    <tr style="border-bottom: 1px dotted #ccc;">
                        <td style="padding: 4px 0; font-size: 9.5px; vertical-align: top; line-height: 1.3;">
                            ${desc}
                            ${returnedQty > 0 ? `
                                <div style="color:#dc2626;font-size:10px;font-weight:800;">
                                    ${item.productId ? "RETURNED" : "CANCELLED"}: ${returnedQty}
                                </div>
                                ${returnValue != null ? `
                                    <div style="color:#dc2626;font-size:9px;">
                                        Deduction: Rs. ${formatMoney(returnValue)}
                                    </div>
                                ` : ''}
                            ` : ''}
                            ${item.quantity > 1 ? `<div style="font-size: 8.5px; color: #555;">${item.quantity} x Rs. ${formatMoney(unitPr)}</div>` : ''}
                        </td>
                        <td style="padding: 4px 0; font-size: 9.5px; vertical-align: top; text-align: center;">
                            ${activeQty}
                        </td>
                        <td style="padding: 4px 0; font-size: 9.5px; vertical-align: top; text-align: right; font-weight: bold;">
                            <span style="${fullyReturned
                                ? 'color:#dc2626;text-decoration:line-through;'
                                : ''}">
                                Rs. ${formatMoney(parseFloat(item.totalPrice || 0))}
                            </span>
                            ${returnedQty > 0 && !fullyReturned
                                ? '<div style="font-size:8px;">Original line value</div>'
                                : ''}
                        </td>
                    </tr>
                `;
            }).join('');

            const totalDiscount = (booking.items || []).reduce((sum, item) => sum + parseFloat(item.discount || 0), 0);
            const netTotal = parseFloat(booking.totalAmount || 0);
            const returnedValue = booking.invoiceReturns?.returnedValue || 0;
            const refundedCash = booking.invoiceReturns?.refundedCash;
            const hasReturns = Boolean(booking.invoiceReturns?.count);
            const rawTotal = netTotal + totalDiscount + returnedValue;
            const advanceAmount = parseFloat(booking.advanceAmount || 0);
            const remainingAmount = parseFloat(booking.remainingAmount || 0);

            return `
                <div class="receipt-page">
                    <div class="receipt" style="position: relative;">
                        ${["CANCELLED", "RETURNED"].includes(booking.status) ? `
                            <div style="
                                position: absolute;
                                top: 45%;
                                left: 50%;
                                transform: translate(-50%, -50%) rotate(-35deg);
                                border: 3px solid #dc2626;
                                border-radius: 5px;
                                padding: 6px 10px;
                                color: #dc2626;
                                font-size: 30px;
                                font-weight: 900;
                                letter-spacing: 2px;
                                opacity: 0.35;
                                white-space: nowrap;
                                pointer-events: none;
                                z-index: 100;
                                -webkit-print-color-adjust: exact;
                                print-color-adjust: exact;
                            ">${booking.status}</div>
                        ` : ''}
                        ${renderHeader("CUSTOMER BILL / INVOICE")}
                        ${["CANCELLED", "RETURNED"].includes(booking.status) ? `
                            <div style="text-align:center; color:#dc2626;
                                font-size:13px; font-weight:900;
                                border:2px solid #dc2626;
                                padding:4px; margin:6px 0;">
                                BOOKING ${booking.status}
                            </div>
                        ` : ''}
                        <div style="font-size: 9.5px; line-height: 1.4; margin-bottom: 6px;">
                            <table style="width: 100%; border-collapse: collapse;">
                                <tbody>
                                    <tr>
                                        <td style="padding: 1px 0; vertical-align: top; width: 45%; font-weight: 600;">Bill No:</td>
                                        <td style="padding: 1px 0; vertical-align: top; text-align: right; font-weight: bold;">#${booking.bookingNumber || booking.id}</td>
                                    </tr>
                                    <tr>
                                        <td style="padding: 1px 0; vertical-align: top; font-weight: 600;">Booking Date:</td>
                                        <td style="padding: 1px 0; vertical-align: top; text-align: right;">${fmt(booking.bookingDate)}</td>
                                    </tr>
                                    <tr>
                                        <td style="padding: 1px 0; vertical-align: top; font-weight: 600;">Delivery Date:</td>
                                        <td style="padding: 1px 0; vertical-align: top; text-align: right;">${fmt(booking.deliveryDate)}</td>
                                    </tr>
                                    ${booking.trialDate ? `
                                        <tr>
                                            <td style="padding: 1px 0; vertical-align: top; font-weight: 600;">Trial Date:</td>
                                            <td style="padding: 1px 0; vertical-align: top; text-align: right;">${fmt(booking.trialDate)}</td>
                                        </tr>
                                    ` : ''}
                                    <tr style="border-top: 1px dotted #ccc;">
                                        <td style="padding: 3px 0 1px 0; vertical-align: top; font-weight: bold; font-size: 11px;">Customer:</td>
                                        <td style="padding: 3px 0 1px 0; vertical-align: top; text-align: right; font-weight: bold; font-size: 12px;">${booking.customer?.name || '—'}</td>
                                    </tr>
                                    ${booking.customer?.phone ? `
                                        <tr>
                                            <td style="padding: 1px 0; vertical-align: top; font-weight: 600;">Phone:</td>
                                            <td style="padding: 1px 0; vertical-align: top; text-align: right;">${booking.customer.phone}</td>
                                        </tr>
                                    ` : ''}
                                    <tr>
                                        <td style="padding: 1px 0; vertical-align: top; font-weight: bold; font-size: 10px;">Address:</td>
                                        <td style="padding: 1px 0; vertical-align: top; text-align: right; font-weight: bold; font-size: 11px;">${booking.customer?.address || '—'}</td>
                                    </tr>
                                    ${booking.customer?.measurementNo ? `
                                        <tr>
                                            <td style="padding: 1px 0; vertical-align: top; font-weight: 600;">Measurement No:</td>
                                            <td style="padding: 1px 0; vertical-align: top; text-align: right; font-weight: bold;">${booking.customer.measurementNo}</td>
                                        </tr>
                                    ` : ''}
                                    ${billingCust?.id !== booking.customer?.id && billingCust?.name ? `
                                        <tr>
                                            <td style="padding: 1px 0; vertical-align: top; font-weight: 600;">Billing Party:</td>
                                            <td style="padding: 1px 0; vertical-align: top; text-align: right;">${billingCust.name}</td>
                                        </tr>
                                    ` : ''}
                                </tbody>
                            </table>
                            <div style="border-bottom: 1px dashed #000; margin: 5px 0;"></div>
                        </div>

                        ${allItems.length > 0 ? `
                            <div style="margin-bottom: 6px;">
                                <table style="width: 100%; border-collapse: collapse;">
                                    <thead>
                                        <tr style="border-bottom: 1px dashed #000;">
                                            <th style="text-align: left; padding: 3px 0; font-size: 9.5px; font-weight: bold;">Description</th>
                                            <th style="text-align: center; padding: 3px 0; font-size: 9.5px; font-weight: bold; width: 30px;">Qty</th>
                                            <th style="text-align: right; padding: 3px 0; font-size: 9.5px; font-weight: bold; width: 70px;">Total</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${itemsHtml}
                                    </tbody>
                                </table>
                            </div>
                        ` : ''}

                        <div style="margin-top: 6px; margin-bottom: 6px;">
                            <table style="width: 100%; border-collapse: collapse;">
                                <tbody>
                                    <tr style="border-top: 1px dashed #000;">
                                        <td style="padding: 3px 0; font-size: 9.5px; font-weight: 600;">Total Amount:</td>
                                        <td style="padding: 3px 0; font-size: 9.5px; text-align: right; font-weight: bold;">Rs. ${formatMoney(rawTotal)}</td>
                                    </tr>
                                    <tr>
                                        <td style="padding: 3px 0; font-size: 9.5px; font-weight: 600;">Discount Amount:</td>
                                        <td style="padding: 3px 0; font-size: 9.5px; text-align: right; font-weight: bold; color: #dc2626;">Rs. ${formatMoney(totalDiscount)}</td>
                                    </tr>
                                    ${hasReturns ? `
                                    <tr>
                                        <td style="font-size:10px;color:#dc2626;font-weight:bold;">
                                            Return Deduction:
                                        </td>
                                        <td style="font-size:10px;text-align:right;color:#dc2626;font-weight:bold;">
                                            - Rs. ${formatMoney(returnedValue)}
                                        </td>
                                    </tr>
                                ` : ''}
                                <tr style="border-top: 1px dotted #ccc;">
                                        <td style="padding: 3px 0; font-size: 9.5px; font-weight: 600;">${hasReturns ? "Revised Bill:" : "Net Total:"}</td>
                                        <td style="padding: 3px 0; font-size: 9.5px; text-align: right; font-weight: bold;">Rs. ${formatMoney(netTotal)}</td>
                                    </tr>
                                    <tr>
                                        <td style="padding: 3px 0; font-size: 9.5px; font-weight: 600;">${hasReturns ? "Net Payment Applied:" : "Advance Amount:"}</td>
                                        <td style="padding: 3px 0; font-size: 9.5px; text-align: right; font-weight: bold; color: #059669;">Rs. ${formatMoney(advanceAmount)}</td>
                                    </tr>
                                    ${hasReturns ? `
                                    <tr>
                                        <td style="font-size:10px;color:#dc2626;font-weight:bold;">
                                            Cash Refunded:
                                        </td>
                                        <td style="font-size:10px;text-align:right;color:#dc2626;font-weight:bold;">
                                            ${refundedCash == null
                                                ? "Not recorded"
                                                : `Rs. ${formatMoney(refundedCash)}`}
                                        </td>
                                    </tr>
                                ` : ''}
                                <tr style="border-top: 1px dashed #000; border-bottom: 1px solid #000; font-weight: bold;">
                                        <td style="padding: 5px 0; font-size: 10.5px;">Remaining Balance:</td>
                                        <td style="padding: 5px 0; font-size: 10.5px; text-align: right; color: #dc2626;">Rs. ${formatMoney(remainingAmount)}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        ${booking.notes ? `
                            <div style="border: 1px dotted #aaa; border-radius: 4px; padding: 4px 5px; margin: 6px 0; font-size: 8.5px; line-height: 1.3;">
                                <strong>Note:</strong> ${booking.notes}
                            </div>
                        ` : ''}

                        ${(currentBranchNotes || branchNotes) ? `
                            <div style="border-top: 1px dashed #000; border-bottom: 1px dashed #000; padding: 6px 4px; margin: 6px 0; font-size: 8.5px; color: #000; text-align: center; white-space: pre-line; line-height: 1.4;">
                                ${currentBranchNotes || branchNotes}
                            </div>
                        ` : ''}

                        <div style="text-align: center; margin-top: 8px; margin-bottom: 4px; font-size: 8.5px; color: #555;">
                            <div style="border-bottom: 1px dashed #000; margin-bottom: 5px;"></div>
                            <div>Thank you for choosing ${brandName}!</div>
                        </div>
                    </div>
                </div>
            `;
        };

        const renderMergedBill = (bookings) => {
            const sortedBookings = [...bookings].sort((a, b) => {
                const numA = parseInt(a.bookingNumber?.replace(/-/g, '')) || a.id;
                const numB = parseInt(b.bookingNumber?.replace(/-/g, '')) || b.id;
                return numA - numB;
            });

            const totalAmount = sortedBookings.reduce((sum, b) => sum + parseFloat(b.totalAmount || 0), 0);
            const advanceAmount = sortedBookings.reduce((sum, b) => sum + parseFloat(b.advanceAmount || 0), 0);
            const remainingAmount = sortedBookings.reduce((sum, b) => sum + parseFloat(b.remainingAmount || 0), 0);
            const totalDiscount = sortedBookings.reduce((sum, b) => {
                return sum + (b.items || []).reduce((s, item) => s + parseFloat(item.discount || 0), 0);
            }, 0);
            const returnedValue = sortedBookings.reduce(
                (sum, b) => sum + (b.invoiceReturns?.returnedValue || 0), 0
            );
            const hasReturns = sortedBookings.some(
                b => b.invoiceReturns?.count
            );
            const refundedCash = sortedBookings.some(
                b => b.invoiceReturns?.refundedCash == null
            ) ? null : sortedBookings.reduce(
                (sum, b) => sum + b.invoiceReturns.refundedCash, 0
            );
            const rawTotal = totalAmount + totalDiscount + returnedValue;
            const notesList = sortedBookings.filter(b => b.notes).map(b => `[#${b.bookingNumber || b.id}]: ${b.notes}`);

            const itemsRowsHtml = sortedBookings.map((b) => {
                const stitchItems = (b.items || []).filter(item => !item.productId);
                const prodItems = (b.items || []).filter(item => item.productId);
                const allItems = [...stitchItems, ...prodItems];

                return allItems.map((item) => {
                    const returnedQty = Number(item.returnedQuantity || 0);
                const activeQty = activeSuitQuantity(item);
                const fullyReturned = returnedQty > 0 && activeQty === 0;
                const returnValue = b.invoiceReturns?.returnedItems?.[item.id]?.value;
                const isStitch = !item.productId;
                    const unitPr = isStitch
                        ? (item.quantity > 1 ? parseFloat(item.totalPrice || 0) / item.quantity : parseFloat(item.totalPrice || 0))
                        : parseFloat(item.unitPrice || 0);
                    const isWskot = item.stitchingType === "WAISTCOAT" || (!item.qameez_lambai && item.wskot_lambai);
                    const itemType = isWskot ? "Waistcoat" : "Suit";
                    const optNames = (item.selectedOptions || []).map(so => so.stitchingOption?.name).filter(Boolean).join(', ');
                    const desc = isStitch
                        ? `<strong style="display:block;">${itemType} ${item.product?.name ? `(${item.product.name})` : ''}</strong>${optNames ? `<span style="font-size:8.5px;color:#333;">${optNames}</span>` : ''}`
                        : `<strong>${item.product?.name || 'Product'}</strong>`;

                    return `
                        <tr style="border-bottom: 1px dotted #ddd;">
                            <td style="padding: 4px 0; font-size: 9.5px; vertical-align: top; line-height: 1.3;">
                                ${desc}
                            ${returnedQty > 0 ? `
                                <div style="color:#dc2626;font-size:10px;font-weight:800;">
                                    ${item.productId ? "RETURNED" : "CANCELLED"}: ${returnedQty}
                                </div>
                                ${returnValue != null ? `
                                    <div style="color:#dc2626;font-size:9px;">
                                        Deduction: Rs. ${formatMoney(returnValue)}
                                    </div>
                                ` : ''}
                            ` : ''}
                                <div style="font-size: 8.5px; color: #7c3aed; font-weight: 600;">Bill: #${b.bookingNumber || b.id}</div>
                                ${item.quantity > 1 ? `<div style="font-size: 8.5px; color: #555;">${item.quantity} x Rs. ${formatMoney(unitPr)}</div>` : ''}
                            </td>
                            <td style="padding: 4px 0; font-size: 9.5px; vertical-align: top; text-align: center;">${activeQty}</td>
                            <td style="padding: 4px 0; font-size: 9.5px; vertical-align: top; text-align: right; font-weight: bold;">
                                <span style="${fullyReturned
                                ? 'color:#dc2626;text-decoration:line-through;'
                                : ''}">
                                Rs. ${formatMoney(parseFloat(item.totalPrice || 0))}
                            </span>
                            ${returnedQty > 0 && !fullyReturned
                                ? '<div style="font-size:8px;">Original line value</div>'
                                : ''}
                            </td>
                        </tr>
                    `;
                }).join('');
            }).join('');

            return `
                <div class="receipt-page">
                    <div class="receipt">
                        ${renderHeader("MERGED CUSTOMER BILL")}
                        <div style="font-size: 9.5px; line-height: 1.4; margin-bottom: 6px;">
                            <table style="width: 100%; border-collapse: collapse;">
                                <tbody>
                                    ${sortedBookings.map((b, idx) => {
                                        const bc = b.customer || {};
                                        return `
                                            <tr style="border-bottom: ${idx < sortedBookings.length - 1 ? '1px dotted #ccc' : 'none'};">
                                                <td style="padding: 3px 0; vertical-align: top;">
                                                    <div style="display: flex; justify-content: space-between; font-weight: bold; font-size: 10px;">
                                                        <span>Bill: #${b.bookingNumber || b.id}</span>
                                                        <span style="font-size: 9px; font-weight: normal; color: #555;">Bk: ${fmt(b.bookingDate)} | Del: ${fmt(b.deliveryDate)}</span>
                                                    </div>
                                                    <div style="display: flex; justify-content: space-between; font-size: 10px; margin-top: 1px;">
                                                        <strong>Customer:</strong>
                                                        <span style="font-weight: bold; font-size: 11px;">${bc.name || '—'} ${bc.phone ? `(${bc.phone})` : ''}</span>
                                                    </div>
                                                    <div style="display: flex; justify-content: space-between; font-size: 10px; color: #333;">
                                                        <strong>Address:</strong>
                                                        <span style="font-weight: bold; font-size: 11px;">${bc.address || '—'} ${bc.measurementNo ? `| M#: ${bc.measurementNo}` : ''}</span>
                                                    </div>
                                                </td>
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                            <div style="border-bottom: 1px dashed #000; margin: 5px 0;"></div>
                        </div>

                        <div style="margin-bottom: 6px;">
                            <table style="width: 100%; border-collapse: collapse;">
                                <thead>
                                    <tr style="border-bottom: 1px dashed #000;">
                                        <th style="text-align: left; padding: 3px 0; font-size: 9.5px; font-weight: bold;">Description</th>
                                        <th style="text-align: center; padding: 3px 0; font-size: 9.5px; font-weight: bold; width: 30px;">Qty</th>
                                        <th style="text-align: right; padding: 3px 0; font-size: 9.5px; font-weight: bold; width: 70px;">Total</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${itemsRowsHtml}
                                </tbody>
                            </table>
                        </div>

                        <div style="margin-top: 6px; margin-bottom: 6px;">
                            <table style="width: 100%; border-collapse: collapse;">
                                <tbody>
                                    <tr style="border-top: 1px dashed #000;">
                                        <td style="padding: 3px 0; font-size: 9.5px; font-weight: 600;">Total Amount:</td>
                                        <td style="padding: 3px 0; font-size: 9.5px; text-align: right; font-weight: bold;">Rs. ${formatMoney(rawTotal)}</td>
                                    </tr>
                                    <tr>
                                        <td style="padding: 3px 0; font-size: 9.5px; font-weight: 600;">Discount Amount:</td>
                                        <td style="padding: 3px 0; font-size: 9.5px; text-align: right; font-weight: bold; color: #dc2626;">Rs. ${formatMoney(totalDiscount)}</td>
                                    </tr>
                                    ${hasReturns ? `
                                    <tr>
                                        <td style="font-size:10px;color:#dc2626;font-weight:bold;">
                                            Return Deduction:
                                        </td>
                                        <td style="font-size:10px;text-align:right;color:#dc2626;font-weight:bold;">
                                            - Rs. ${formatMoney(returnedValue)}
                                        </td>
                                    </tr>
                                ` : ''}
                                <tr style="border-top: 1px dotted #ccc;">
                                        <td style="padding: 3px 0; font-size: 9.5px; font-weight: 600;">${hasReturns ? "Revised Bill:" : "Net Total:"}</td>
                                        <td style="padding: 3px 0; font-size: 9.5px; text-align: right; font-weight: bold;">Rs. ${formatMoney(totalAmount)}</td>
                                    </tr>
                                    <tr>
                                        <td style="padding: 3px 0; font-size: 9.5px; font-weight: 600;">${hasReturns ? "Net Payment Applied:" : "Advance Amount:"}</td>
                                        <td style="padding: 3px 0; font-size: 9.5px; text-align: right; font-weight: bold; color: #059669;">Rs. ${formatMoney(advanceAmount)}</td>
                                    </tr>
                                    ${hasReturns ? `
                                    <tr>
                                        <td style="font-size:10px;color:#dc2626;font-weight:bold;">
                                            Cash Refunded:
                                        </td>
                                        <td style="font-size:10px;text-align:right;color:#dc2626;font-weight:bold;">
                                            ${refundedCash == null
                                                ? "Not recorded"
                                                : `Rs. ${formatMoney(refundedCash)}`}
                                        </td>
                                    </tr>
                                ` : ''}
                                <tr style="border-top: 1px dashed #000; border-bottom: 1px solid #000; font-weight: bold;">
                                        <td style="padding: 5px 0; font-size: 10.5px;">Remaining Balance:</td>
                                        <td style="padding: 5px 0; font-size: 10.5px; text-align: right; color: #dc2626;">Rs. ${formatMoney(remainingAmount)}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        ${notesList.length > 0 ? `
                            <div style="border: 1px dotted #aaa; border-radius: 4px; padding: 4px 5px; margin: 6px 0; font-size: 8.5px; line-height: 1.3;">
                                <strong>Notes:</strong>
                                ${notesList.map((n, i) => `<div style="margin-top: ${i > 0 ? '3px' : '0'};">${n}</div>`).join('')}
                            </div>
                        ` : ''}

                        ${(currentBranchNotes || branchNotes) ? `
                            <div style="border-top: 1px dashed #000; border-bottom: 1px dashed #000; padding: 6px 4px; margin: 6px 0; font-size: 8.5px; color: #000; text-align: center; white-space: pre-line; line-height: 1.4;">
                                ${currentBranchNotes || branchNotes}
                            </div>
                        ` : ''}

                        <div style="text-align: center; margin-top: 8px; margin-bottom: 4px; font-size: 8.5px; color: #555;">
                            <div style="border-bottom: 1px dashed #000; margin-bottom: 5px;"></div>
                            <div>Thank you for choosing ${brandName}!</div>
                        </div>
                    </div>
                </div>
            `;
        };

        const contentHtml = isMerged
            ? renderMergedBill(bookingList)
            : bookingList.map(renderSingleBill).join('');

        const pageTitle = isMerged
            ? `Merged Bill — ${bookingList.length} Bookings`
            : (bookingList.length === 1 ? `Bill #${bookingList[0].bookingNumber || bookingList[0].id}` : `Bills — ${bookingList.length}`);

        const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>${pageTitle}</title>
<style>
@page {
    size: 80mm auto;
    margin: 0mm;
}
@media print {
    html, body {
        width: 80mm !important;
        margin: 0 !important;
        padding: 0 !important;
    }
    .receipt-page {
        page-break-after: always;
        break-after: page;
        page-break-inside: avoid;
    }
    .receipt-page:last-child {
        page-break-after: auto;
        break-after: auto;
    }
}
* {
    box-sizing: border-box;
}
html, body {
    margin: 0 auto;
    padding: 0;
    width: 80mm;
    background: #fff;
    color: #000;
    font-family: Arial, Helvetica, sans-serif;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
}
.receipt-page {
    width: 80mm;
    margin: 0 auto;
    padding: 0;
}
.receipt {
    width: 72mm;
    margin: 0 auto;
    padding: 2mm 1mm;
    box-sizing: border-box;
    font-size: 10px;
    line-height: 1.35;
    color: #000;
}
table {
    width: 100%;
    border-collapse: collapse;
}
</style>
</head>
<body>
${contentHtml}
<script>
window.onload = function() {
    window.print();
};
<\/script>
</body>
</html>`;

        const win = printWindow && !printWindow.closed ? printWindow : null;
        if (win) {
            win.document.write(html);
            win.document.close();
        } else {
            let iframe = document.getElementById('thermal-print-iframe');
            if (!iframe) {
                iframe = document.createElement('iframe');
                iframe.id = 'thermal-print-iframe';
                iframe.style.position = 'fixed';
                iframe.style.right = '0';
                iframe.style.bottom = '0';
                iframe.style.width = '0';
                iframe.style.height = '0';
                iframe.style.border = '0';
                document.body.appendChild(iframe);
            }
            const doc = iframe.contentWindow.document;
            doc.open();
            doc.write(html);
            doc.close();
            setTimeout(() => {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            }, 300);
        }
    };

    const loadInvoiceReturnData = async (booking) => {
        const res = await fetch(
            `/api/bookings/${booking.id}/history`,
            { cache: "no-store" }
        );

        const data = await res.json();

        if (!res.ok || !Array.isArray(data.history)) {
            throw new Error("Unable to verify booking return history.");
        }

        const returns = data.history.filter(
            row => row.eventType === "SALE_RETURN"
        );

        const returnedValue = returns.reduce(
            (sum, row) => sum + Number(row.returnAmount || 0), 0
        );

        const refundKnown = returns.every(
            row => row.cashRefundAmount != null
        );

        const refundedCash = refundKnown
            ? returns.reduce(
                (sum, row) => sum + Number(row.cashRefundAmount), 0
            )
            : null;

        const returnedItems = {};

        for (const row of returns) {
            for (const item of row.items || []) {
                if (!item.bookingItemId) continue;

                const key = item.bookingItemId;

                if (!returnedItems[key]) {
                    returnedItems[key] = {
                        quantity: 0,
                        value: 0
                    };
                }

                returnedItems[key].quantity += Number(item.quantity);
                returnedItems[key].value += Number(item.totalPrice);
            }
        }

        return {
            ...booking,
            invoiceReturns: {
                count: returns.length,
                returnedValue,
                refundedCash,
                returnedItems
            }
        };
    };

    const printVerifiedCustomerBill = async (bookings, merged = false) => {
        const printWindow = window.open('', '_blank');

        try {
            if (printWindow) {
                printWindow.document.body.textContent =
                    "Preparing invoice...";
            }
            const list = Array.isArray(bookings)
                ? bookings : [bookings];

            const verified = await Promise.all(
                list.filter(Boolean).map(loadInvoiceReturnData)
            );

            if (!verified.length) {
                throw new Error("No bookings selected.");
            }

            openCustomerBillWindow(verified, merged, printWindow);
        } catch (error) {
            if (printWindow && !printWindow.closed) {
                printWindow.close();
            }
            console.error(error);
            alert("Unable to verify return history. Please try printing again.");
        }
    };

    const handlePrintConfirm = async (type) => {
        setPrintDialogOpen(false);

        // Always reset first so useEffect fires even for the same booking
        setPrintBooking(null);
        setBulkPrintBookings([]);

        if (isBulkPrint) {
            const selected = filteredBookings.filter(b => selectedIds.has(b.id));
            setIsBulkPrint(false);
            if (type === 'STITCHING') {
                await openStitchingTicketWindow(selected, null);
                return;
            }
            if (type === 'MERGED_BILL') {
                await printVerifiedCustomerBill(selected, true);
                return;
            }
            if (type === 'BILL') {
                await printVerifiedCustomerBill(selected, false);
                return;
            }
            return;
        }

        if (type === 'STITCHING') {
            const measurements = (tempPrintBooking?.customerId || tempPrintBooking?.customer?.measurementNo)
                ? await fetchMeasurements(tempPrintBooking.customerId, tempPrintBooking.customer?.measurementNo)
                : null;
            await openStitchingTicketWindow(tempPrintBooking, measurements);
            return;
        }

        if (type === 'BILL') {
            await printVerifiedCustomerBill(tempPrintBooking, false);
            return;
        }
    };


    // Form data
    const [formData, setFormData] = useState({
        customerId: "",
        customerCode: "",
        customerName: "",
        customerAddress: "",
        customerPhone: "",
        billingCustomerId: "",
        sameBilling: true,
        bookingType: "STITCHING",
        bookingDate: "",
        returnDate: "",
        deliveryDate: "",
        trialDate: "",
        tailorIds: [],
        cutterIds: [],
        advanceAmount: "",
        notes: "",
        discount: "",
        branchId: isAdmin ? (selectedBranchId !== "ALL" ? String(selectedBranchId) : "") : String(session?.user?.branchId ?? "")
    });

    // Set today's date client-side only to avoid SSR hydration mismatch
    React.useEffect(() => {
        setFormData(prev => ({
            ...prev,
            bookingDate: new Date().toISOString().split('T')[0]
        }));
    }, []);

    // Cart items for the grid
    const [cartItems, setCartItems] = useState([
        {
            selectedOptionIds: [], unitPrice: 0, quantity: 1, totalPrice: 0,
            bookingType: "STITCHING",
            isStitching: true,
            stitchingType: "SUIT",
            itemStatus: "PENDING", itemNote: "",
            cuffType: "", pohnchaType: "", gheraType: "", galaType: "", galaSize: "",
            pocketType: "", shalwarType: "", hasShalwarPocket: false, hasFrontPockets: false,
            qameez_lambai: "", bazoo: "", teera: "", galaa: "", chaati: "",
            gheera: "", kaf: "", gehra_gird: "", kandha: "", chaati_around: "", kamar_around: "",
            hip_around: "", shalwar_lambai: "", puhncha: "", shalwar_gheera: "",
            wskot_lambai: "", wskot_teera: "", wskot_gala: "", wskot_chaati: "",
            wskot_kamar: "", wskot_hip: "",
            front_pocket: "", side_pocket: "", shalwar_pocket: "",
        }
    ]);

    // Store previous stitching details for reuse
    const [previousStitchingDetails, setPreviousStitchingDetails] = useState(null);

    // Product items added to the bill (non-stitching)
    const [productItems, setProductItems] = useState([]);
    const selectedCust = (customerOptions || []).find(c => c.id === formData.customerId) || null;

    const filterCustomerOptions = (options, { inputValue }) => {
        const q = (inputValue || "").toLowerCase().trim();
        if (!q) return options;
        return options.filter(c => {
            if (!c) return false;
            return (
                (c.name || "").toLowerCase().includes(q) ||
                (c.fatherName || "").toLowerCase().includes(q) ||
                matchesCustomerPhone(c.phone, q) ||
                (c.address || "").toLowerCase().includes(q) ||
                (c.measurementNo || "").toLowerCase().includes(q)
            );
        });
    };

    // Barcode scanner for product items
    const [scanCode, setScanCode] = useState("");
    const [scanStatus, setScanStatus] = useState(null);
    const scanRef = useRef(null);


    // Filter staff customers by accountCategory name (case-insensitive)
    const tailors = (employees || []).filter(e => e.accountCategory?.name?.toLowerCase() === "tailor");
    const cutters = (employees || []).filter(e => e.accountCategory?.name?.toLowerCase() === "cutter");

    const handleCustomerChange = async (customerId, customerObj = null) => {
        if (!customerId) {
            setFormData(prev => ({
                ...prev,
                customerId: "",
                customerCode: "",
                customerName: "",
                customerAddress: "",
                customerPhone: ""
            }));
            setCustomerMeasurements(null);
            return;
        }
        let customer = customerObj || (customerOptions || []).find(c => c.id === parseInt(customerId));
        if (!customer) {
            try {
                const res = await fetch(`/api/customers/${customerId}`);
                if (res.ok) {
                    customer = await res.json();
                    if (customer) {
                        setCustomerOptions(prev => {
                            const exists = prev.some(c => c.id === customer.id);
                            return exists ? prev : [customer, ...prev];
                        });
                    }
                }
            } catch (err) {
                console.error("Failed to fetch customer by ID:", err);
            }
        }
        if (customer) {
            setFormData(prev => ({
                ...prev,
                customerId: customer.id,
                customerCode: customer.code || "",
                customerName: customer.name,
                customerAddress: customer.address || "",
                customerPhone: customer.phone || ""
            }));
            setCustomerSearchFilters({
                name: customer.name || "",
                fatherName: customer.fatherName || "",
                phone: customer.phone || "",
                address: customer.address || "",
                measurementNo: customer.measurementNo || ""
            });
            setShowCustomerGrid(false);

            // Fetch saved measurements and pre-fill any stitching cart items
            const measurement = await fetchMeasurements(customer.id, customer.measurementNo);
            setCustomerMeasurements(measurement);
            if (measurement) {
                setCartItems(prev => prev.map(item =>
                    item.isStitching ? applyMeasurementToItem(item, measurement) : item
                ));
            }
        }
    };

    // Auto-select customer and open booking modal if customerId or new is passed via props or URL
    const hasInitializedFromUrl = React.useRef(false);
    React.useEffect(() => {
        if (!session?.user || hasInitializedFromUrl.current) return;
        const search = typeof window !== "undefined" ? window.location.search : "";
        const urlParams = new URLSearchParams(search);
        const targetCustId = urlParams.get("customerId") || initialCustomerId;
        const shouldOpen = urlParams.get("new") === "true" || urlParams.get("newBooking") === "true" || initialOpenNewBooking;

        if (targetCustId || shouldOpen) {
            hasInitializedFromUrl.current = true;
            openNewBooking(targetCustId || null);
        }
    }, [initialCustomerId, initialOpenNewBooking, session?.user?.id]);

    const handleFilterChange = (field, value) => {
        const updatedFilters = { ...customerSearchFilters, [field]: value };
        setCustomerSearchFilters(updatedFilters);
        
        const isAnyFieldActive = Object.values(updatedFilters).some(v => v.trim() !== "");
        if (!isAnyFieldActive) {
            handleCustomerChange("");
            setShowCustomerGrid(false);
        } else {
            setShowCustomerGrid(true);
            setCustomerSearchInput(value);
        }
    };

    const handleBillingFilterChange = (field, value) => {
        const updatedFilters = { ...billingSearchFilters, [field]: value };
        setBillingSearchFilters(updatedFilters);
        
        const isAnyFieldActive = Object.values(updatedFilters).some(v => v.trim() !== "");
        if (!isAnyFieldActive) {
            setFormData(prev => ({ ...prev, billingCustomerId: "" }));
            setShowBillingGrid(false);
        } else {
            setShowBillingGrid(true);
            setCustomerSearchInput(value);
        }
    };

    // Transfer Target Customer search filters (Payment dialog Tab 1)
    const [transferSearchFilters, setTransferSearchFilters] = useState({
        name: "",
        fatherName: "",
        phone: "",
        address: "",
        measurementNo: ""
    });
    const [showTransferGrid, setShowTransferGrid] = useState(false);

    const filteredTransferCustomers = (customerOptions || []).filter(c => {
        if (!c) return false;
        const currentCustId = payBooking ? (payBooking.billingCustomerId || payBooking.customerId) : null;
        if (c.id === currentCustId) return false;

        const matchName = !transferSearchFilters.name || (c.name || "").toLowerCase().includes(transferSearchFilters.name.toLowerCase());
        const matchFather = !transferSearchFilters.fatherName || (c.fatherName || "").toLowerCase().includes(transferSearchFilters.fatherName.toLowerCase());
        const matchPhone = !transferSearchFilters.phone || matchesCustomerPhone(c.phone, transferSearchFilters.phone);
        const matchAddress = !transferSearchFilters.address || (c.address || "").toLowerCase().includes(transferSearchFilters.address.toLowerCase());
        const matchMeas = !transferSearchFilters.measurementNo || (c.measurementNo || "").toLowerCase().includes(transferSearchFilters.measurementNo.toLowerCase());
        return matchName && matchFather && matchPhone && matchAddress && matchMeas;
    });

    const hasActiveTransferSearch = Object.values(transferSearchFilters).some(val => val.trim() !== "");

    const handleTransferFilterChange = (field, value) => {
        const updatedFilters = { ...transferSearchFilters, [field]: value };
        setTransferSearchFilters(updatedFilters);
        
        const isAnyFieldActive = Object.values(updatedFilters).some(v => v.trim() !== "");
        if (!isAnyFieldActive) {
            setTransferTargetCustomer(null);
            setShowTransferGrid(false);
        } else {
            setShowTransferGrid(true);
            setCustomerSearchInput(value);
        }
    };

    const handleSelectTransferTarget = (cust) => {
        setTransferTargetCustomer(cust);
        setTransferSearchFilters({
            name: cust.name || "",
            fatherName: cust.fatherName || "",
            phone: cust.phone || "",
            address: cust.address || "",
            measurementNo: cust.measurementNo || ""
        });
        setShowTransferGrid(false);
    };

    const handleProductChange = (index, productId) => {
        const newItems = [...cartItems];
        if (!productId) {
            newItems[index] = { ...newItems[index], productId: "", productName: "" };
            setCartItems(newItems);
            return;
        }
        const product = (products || []).find(p => p.id === parseInt(productId));
        if (product) {
            const baseItem = {
                ...newItems[index],
                productId: product.id,
                productName: product.name,
                bookingType: "STITCHING",
                isStitching: true,
                isCollapsed: false,
            };
            newItems[index] = customerMeasurements
                ? applyMeasurementToItem(baseItem, customerMeasurements)
                : baseItem;
            setCartItems(newItems);
        }
    };

    const calculateUnitPrice = (item, opts) => {
        const options = opts || stitchingOptions;
        const selected = (item.selectedOptionIds || []).map(Number);
        const saved = item.originalOptionPrices || {};

        let cents = item.originalUnitPrice !== undefined
            ? Math.round(Number(item.originalUnitPrice) * 100)
            : 0;

        for (const [id, price] of Object.entries(saved)) {
            if (!selected.includes(Number(id))) {
                cents -= Math.round(Number(price) * 100);
            }
        }

        for (const id of selected) {
            if (Object.prototype.hasOwnProperty.call(saved, id)) {
                continue;
            }

            const opt = options.find(o => Number(o.id) === id);
            if (opt) {
                cents += Math.round(Number(opt.price) * 100);
            }
        }

        return cents / 100;
    };

    const wholeMode = !editingBookingId || wholeBooking(editingBookingId);
    const cartGross = item => {
        const rate = Number(item.unitPrice || 0);
        const quantity = parseFloat(item.quantity) || 1;
        const old = originalBill?.items.find(i => i.id === Number(item.bookingItemId));
        if (wholeMode && old && old.unitPrice === rate && old.quantity === quantity) {
            return old.totalPrice + old.discount;
        }
        return grossRupees(rate, quantity, wholeMode);
    };

    const calculateItemTotal = (item, opts) => {
        if (wholeMode) return cartGross({ ...item, unitPrice: calculateUnitPrice(item, opts) });
        return Math.round(
            calculateUnitPrice(item, opts) *
            (parseFloat(item.quantity) || 1) * 100
        ) / 100;
    };

    const handleToggleStitchingOption = (itemIndex, optionId) => {
        const newItems = [...cartItems];
        const item = newItems[itemIndex];
        const ids = item.selectedOptionIds || [];
        const exists = ids.includes(optionId);
        item.selectedOptionIds = exists ? ids.filter(id => id !== optionId) : [...ids, optionId];
        item.unitPrice = calculateUnitPrice(item, stitchingOptions);
        item.totalPrice = cartGross(item);
        setCartItems(newItems);
    };

    const handleQuantityChange = (itemIndex, qty) => {
        const newItems = [...cartItems];
        const item = newItems[itemIndex];
        item.quantity = qty;
        const parsedQty = parseFloat(qty) || 1;
        item.totalPrice = grossRupees(calculateUnitPrice(item, stitchingOptions), parsedQty, wholeMode);
        setCartItems(newItems);
    };

    const handleStitchingTypeChange = (itemIndex, type) => {
        const newItems = [...cartItems];
        newItems[itemIndex].stitchingType = type;
        if (customerMeasurements) {
            const keysToCopy = type === "WAISTCOAT" ? WAISTCOAT_MEASUREMENT_KEYS : SUIT_MEASUREMENT_KEYS;
            keysToCopy.forEach(k => {
                newItems[itemIndex][k] = customerMeasurements[k] ?? "";
            });
        }
        setCartItems(newItems);
    };

    const handleAddRow = () => {
        const newId = cartItems.length > 0 ? Math.max(...cartItems.map(i => i.id || 0)) + 1 : 1;
        setCartItems([
            ...cartItems,
            {
                id: newId,
                productId: "", productName: "",
                selectedOptionIds: [], unitPrice: 0, quantity: 1, totalPrice: 0,
                bookingType: "STITCHING", isStitching: true, isCollapsed: false,
                stitchingType: "SUIT",
                itemStatus: "PENDING", itemNote: "",
                cuffType: "", pohnchaType: "", gheraType: "", galaType: "", galaSize: "",
                pocketType: "", shalwarType: "", hasShalwarPocket: false, hasFrontPockets: false,
                qameez_lambai: "", bazoo: "", teera: "", galaa: "", chaati: "",
                gheera: "", kaf: "", gehra_gird: "", kandha: "", chaati_around: "", kamar_around: "",
                hip_around: "", shalwar_lambai: "", puhncha: "", shalwar_gheera: "",
                wskot_lambai: "", wskot_teera: "", wskot_gala: "", wskot_chaati: "",
                wskot_kamar: "", wskot_hip: "",
                front_pocket: "", side_pocket: "", shalwar_pocket: "",
            }
        ]);
    };

    const handleRemoveRow = (index) => {
        if (cartItems.length > 1) {
            setCartItems(cartItems.filter((_, i) => i !== index));
        }
    };

    const handleAddProductItem = () => {
        setProductItems(prev => [...prev, { id: Date.now(), productId: null, productName: "", quantity: 1, unitPrice: 0, discount: 0, totalPrice: 0 }]);
    };

    const availableProductStock = (product) => {
        if (!product || !formData.branchId) return 0;

        const branchStock = (product.branchStocks || []).find(
            row => Number(row.branchId) === Number(formData.branchId)
        );

        const branchQty = Number(branchStock?.quantity ?? 0);
        if (!Number.isFinite(branchQty)) return 0;

        return Math.max(0, branchQty);
    };

    const remainingProductStock = (product, excludeIndex = -1) => {
        if (!product) return 0;

        const used = productItems.reduce((sum, item, index) => {
            if (index === excludeIndex ||
                Number(item.productId) !== Number(product.id)) {
                return sum;
            }

            return sum + Math.max(0, Number(item.quantity) || 0);
        }, 0);

        return Math.max(
            0,
            Math.round((availableProductStock(product) - used) * 100) / 100
        );
    };

    const showStockError = (product, available) => {
        setScanStatus({
            type: "error",
            msg: `Insufficient stock: ${product.name}. Available: ${available}`
        });
    };

    const addProductToItems = (product) => {
        const available = remainingProductStock(product);

        if (available < 1) {
            showStockError(product, available);
            return;
        }

        setProductItems(prev => {
            const existing = prev.find(i => i.productId === product.id);
            if (existing) {
                return prev.map(i => {
                    if (i.productId !== product.id) return i;
                    const qty = Number(i.quantity) + 1;
                    return { ...i, quantity: qty, totalPrice: grossRupees(i.unitPrice, qty, wholeMode) };
                });
            }
            const price = parseFloat(product.unitPrice || 0);
            return [...prev, { id: Date.now(), productId: product.id, productName: product.name, quantity: 1, unitPrice: price, discount: 0, totalPrice: grossRupees(price, 1, wholeMode) }];
        });
        setScanStatus({ type: "success", msg: `Added: ${product.name}` });
        setTimeout(() => setScanStatus(null), 2500);
    };

    const handleBookingScan = (raw) => {
        const code = (raw || "").trim();
        if (!code) return;
        const q = code.toLowerCase();
        const normalize = value =>
            String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();

        const query = normalize(code);
        const list = products || [];

        // SKU and barcode take priority.
        let product = list.find(p =>
            normalize(p.sku) === query ||
            normalize(p.barcode) === query
        );

        // Search by exact product name.
        if (!product) {
            const matches = list.filter(p =>
                normalize(p.name) === query
            );

            if (matches.length === 1) {
                product = matches[0];
            } else if (matches.length > 1) {
                setScanCode("");
                setScanStatus({
                    type: "error",
                    msg: "Multiple products found. Please use SKU or Add Product."
                });
                return;
            }
        }
        setScanCode("");
        if (product) {
            addProductToItems(product);
        } else {
            setScanStatus({ type: "error", msg: `No product found for "${code}"` });
            setTimeout(() => setScanStatus(null), 2500);
        }
        setTimeout(() => scanRef.current?.focus(), 50);
    };

    const handleRemoveProductItem = (index) => {
        setProductItems(prev => prev.filter((_, i) => i !== index));
    };

    const handleProductSelect = (index, product) => {
        if (product) {
            const available = remainingProductStock(product, index);
            const requested = Number(productItems[index]?.quantity) || 1;

            if (requested <= 0 || requested > available) {
                showStockError(product, available);
                return;
            }
        }

        setProductItems(prev => {
            const next = [...prev];
            if (!product) {
                next[index] = { ...next[index], productId: null, productName: "", unitPrice: 0, totalPrice: 0 };
            } else {
                const qty = parseFloat(next[index].quantity) || 1;
                const price = parseFloat(product.unitPrice || 0);
                next[index] = { ...next[index], productId: product.id, productName: product.name, unitPrice: price, totalPrice: grossRupees(price, qty, wholeMode) };
            }
            return next;
        });
    };

    const handleProductItemChange = (index, field, value) => {
        if (field === "quantity" && productItems[index]?.productId) {
            const product = (products || []).find(
                p => Number(p.id) === Number(productItems[index].productId)
            );

            if (!product) return;

            const available = remainingProductStock(product, index);
            const requested = Number(value);

            if (value !== "" &&
                (!Number.isFinite(requested) ||
                 requested <= 0 ||
                 requested > available ||
                 Math.abs(requested * 100 - Math.round(requested * 100)) > 0.000001)) {
                showStockError(product, available);
                return;
            }
        }

        setProductItems(prev => {
            const next = [...prev];
            next[index] = { ...next[index], [field]: value };
            const qty = parseFloat(field === 'quantity' ? value : next[index].quantity) || 1;
            const price = parseFloat(field === 'unitPrice' ? value : next[index].unitPrice) || 0;
            next[index].totalPrice = grossRupees(price, qty, wholeMode);
            return next;
        });
    };

    // Calculate subtotals
    const stitchingSubtotal = cartItems.reduce((sum, item) => sum + (cartGross(item)), 0);
    const productSubtotal = productItems.reduce((sum, item) => sum + (cartGross(item)), 0);
    const totalSubtotal = stitchingSubtotal + productSubtotal;

    const hasStitchingInCart = stitchingSubtotal > 0;
    const hasProductsInCart = productSubtotal > 0;

    // Discount targeting logic:
    // 1. If booking contains stitching & products both -> apply discount to products only (capped at productSubtotal)
    // 2. If booking contains products only -> apply discount to products (capped at productSubtotal)
    // 3. If booking contains stitching only -> apply discount to stitching (capped at stitchingSubtotal)
    let eligibleDiscountSubtotal = totalSubtotal;
    let discountTargetLabel = "";

    if (hasStitchingInCart && hasProductsInCart) {
        eligibleDiscountSubtotal = productSubtotal;
        discountTargetLabel = "Applied to Products only";
    } else if (hasProductsInCart) {
        eligibleDiscountSubtotal = productSubtotal;
        discountTargetLabel = "Applied to Products";
    } else if (hasStitchingInCart) {
        eligibleDiscountSubtotal = stitchingSubtotal;
        discountTargetLabel = "Applied to Stitching";
    }

    const globalDiscountInput = parseFloat(formData.discount) || 0;
    const appliedDiscount = originalBill
        ? (originalBill.items.reduce(
            (sum, item) => sum + (wholeMode ? (item.totalPrice + item.discount) * 100 : Math.round(item.unitPrice * item.quantity * 100)), 0
        ) - Math.round(originalBill.total * 100)) / 100
        : Math.min(globalDiscountInput, eligibleDiscountSubtotal);

    const totalAmount = Math.max(0, totalSubtotal - appliedDiscount);
    const advanceAmount = parseFloat(formData.advanceAmount) || 0;
    const transferredAmount = editingBookingId
        ? Number(formData.transferredAmount || 0)
        : 0;
    const balanceAmount = Math.max(0, totalAmount - advanceAmount - transferredAmount);

    const handleSubmit = async () => {
        setLoading(true);
        setError("");

        // In edit mode include all stitching items; in create mode only those with selectedOptionIds
        const validItems = editingBookingId
            ? cartItems.filter(item => item.isStitching && item.bookingItemId)
            : cartItems.filter(item => (item.selectedOptionIds || []).length > 0);
        const validProductItems = productItems.filter(p => p.productId);

        if (!formData.customerId) {
            setError("Please select a customer");
            setLoading(false);
            return;
        }

        if (validItems.length === 0 && validProductItems.length === 0) {
            setError("Please add at least one stitching suit or product");
            setLoading(false);
            return;
        }

        try {
            if (wholeMode && (!wholeInput(formData.advanceAmount) || !wholeInput(formData.discount))) {
                throw new Error("Enter advance and discount in whole rupees.");
            }
            const subStitching = validItems.reduce((sum, item) => sum + (cartGross(item)), 0);
            const subProduct = validProductItems.reduce((sum, item) => sum + (cartGross(item)), 0);
            const totalSub = subStitching + subProduct;

            const hasStitchingItems = validItems.length > 0 && subStitching > 0;
            const hasProductItems = validProductItems.length > 0 && subProduct > 0;

            // Target discount according to requirements:
            // 1. If stitching and products both -> apply discount to products only
            // 2. If products only -> apply discount to products
            // 3. If stitching only -> apply discount to stitching
            let discountTarget = "STITCHING";
            let eligibleSub = totalSub;

            if (hasStitchingItems && hasProductItems) {
                discountTarget = "PRODUCTS";
                eligibleSub = subProduct;
            } else if (hasProductItems) {
                discountTarget = "PRODUCTS";
                eligibleSub = subProduct;
            } else if (hasStitchingItems) {
                discountTarget = "STITCHING";
                eligibleSub = subStitching;
            }

            const discountInput = parseFloat(formData.discount) || 0;
            const submitDiscount = Math.min(discountInput, eligibleSub);

            let finalStitchingItems = [];
            let finalProductItems = [];

            if (discountTarget === "PRODUCTS") {
                // Stitching items get NO discount
                finalStitchingItems = validItems.map(item => {
                    const itemSub = cartGross(item);
                    return {
                        ...item,
                        discount: 0,
                        totalPrice: itemSub
                    };
                });

                // Product items absorb the entire discount
                let remainingDiscount = submitDiscount;
                let remainingSubtotal = subProduct;

                finalProductItems = validProductItems.map((item, idx, arr) => {
                    const itemSub = cartGross(item);
                    let itemDisc = 0;
                    if (submitDiscount > 0 && remainingSubtotal > 0) {
                        if (idx === arr.length - 1) {
                            itemDisc = remainingDiscount;
                        } else {
                            itemDisc = wholeMode
                                ? splitRupees(remainingDiscount, remainingSubtotal, itemSub)[0]
                                : Math.round((remainingDiscount * itemSub / remainingSubtotal) * 100) / 100;
                            remainingDiscount -= itemDisc;
                            remainingSubtotal -= itemSub;
                        }
                    }
                    return {
                        ...item,
                        discount: itemDisc,
                        totalPrice: Math.max(0, itemSub - itemDisc)
                    };
                });
            } else {
                // Stitching only: stitching items absorb the discount
                let remainingDiscount = submitDiscount;
                let remainingSubtotal = subStitching;

                finalStitchingItems = validItems.map((item, idx, arr) => {
                    const itemSub = cartGross(item);
                    let itemDisc = 0;
                    if (submitDiscount > 0 && remainingSubtotal > 0) {
                        if (idx === arr.length - 1) {
                            itemDisc = remainingDiscount;
                        } else {
                            itemDisc = wholeMode
                                ? splitRupees(remainingDiscount, remainingSubtotal, itemSub)[0]
                                : Math.round((remainingDiscount * itemSub / remainingSubtotal) * 100) / 100;
                            remainingDiscount -= itemDisc;
                            remainingSubtotal -= itemSub;
                        }
                    }
                    return {
                        ...item,
                        discount: itemDisc,
                        totalPrice: Math.max(0, itemSub - itemDisc)
                    };
                });

                // Products get NO discount
                finalProductItems = validProductItems.map(item => {
                    const itemSub = cartGross(item);
                    return {
                        ...item,
                        discount: 0,
                        totalPrice: itemSub
                    };
                });
            }

            let finalTotal = Math.max(0, totalSub - submitDiscount);

            if (originalBill) {
                const preserveDiscount = item => {
                    const old = originalBill.items.find(
                        i => i.id === Number(item.bookingItemId)
                    );

                    if (!old) {
                        throw new Error("اصل بکنگ آئٹم نہیں ملا۔ بکنگ دوبارہ کھولیں۔");
                    }

                    const gross = Math.round(cartGross(item) * 100);

                    const discount = Math.round(old.discount * 100);

                    if (discount > gross) {
                        throw new Error("نئی قیمت پرانی رعایت سے کم ہے۔ ایڈمن سے رابطہ کریں۔");
                    }

                    return {
                        ...item,
                        discount: old.discount,
                        totalPrice: (gross - discount) / 100
                    };
                };

                finalStitchingItems = finalStitchingItems.map(preserveDiscount);
                finalProductItems = finalProductItems.map(preserveDiscount);

                const oldNet = originalBill.items.reduce(
                    (sum, i) => sum + Math.round(i.totalPrice * 100), 0
                );

                const newNet = [...finalStitchingItems, ...finalProductItems].reduce(
                    (sum, i) => sum + Math.round(i.totalPrice * 100), 0
                );

                finalTotal = (
                    Math.round(originalBill.total * 100) + newNet - oldNet
                ) / 100;

                if (finalTotal < 0) {
                    throw new Error("بکنگ کی نئی رقم درست نہیں ہے۔ ایڈمن سے رابطہ کریں۔");
                }
            }

            const finalAdvance = parseFloat(formData.advanceAmount) || 0;
            const finalBalance = Math.max(0, finalTotal - finalAdvance - transferredAmount);

            const payload = {
                customerId: formData.customerId,
                billingCustomerId: (!formData.sameBilling && formData.billingCustomerId) ? formData.billingCustomerId : null,
                bookingType: formData.bookingType,
                bookingDate: formData.bookingDate,
                returnDate: formData.returnDate || null,
                deliveryDate: formData.deliveryDate || null,
                trialDate: formData.trialDate || null,
                tailorIds: formData.tailorIds || [],
                cutterIds: formData.cutterIds || [],
                totalAmount: finalTotal,
                advanceAmount: finalAdvance,
                remainingAmount: finalBalance,
                notes: formData.notes,
                branchId: formData.branchId ? Number(formData.branchId) : null,
                confirmNow: !editingBookingId && Boolean(confirmImmediately),
                items: [
                    ...finalStitchingItems.map(item => ({
                        bookingItemId: item.bookingItemId || null,
                        stitchingType: item.stitchingType || "SUIT",
                        productId: item.productId || null,
                        quantity: parseFloat(item.quantity) || 1,
                        unitPrice: item.unitPrice || 0,
                        discount: item.discount || 0,
                        totalPrice: item.totalPrice,
                        selectedOptionIds: item.selectedOptionIds || [],
                        itemStatus: item.itemStatus || "PENDING",
                        itemNote: item.itemNote || null,
                        cuffType: item.cuffType,
                        pohnchaType: item.pohnchaType,
                        gheraType: item.gheraType,
                        galaType: item.galaType,
                        galaSize: item.galaSize,
                        pocketType: item.pocketType,
                        shalwarType: item.shalwarType,
                        hasShalwarPocket: item.hasShalwarPocket,
                        hasFrontPockets: item.hasFrontPockets,
                        qameez_lambai: item.qameez_lambai,
                        bazoo: item.bazoo,
                        teera: item.teera,
                        galaa: item.galaa,
                        chaati: item.chaati,
                        gheera: item.gheera,
                        kaf: item.kaf,
                        gehra_gird: item.gehra_gird,
                        kandha: item.kandha,
                        chaati_around: item.chaati_around,
                        kamar_around: item.kamar_around,
                        hip_around: item.hip_around,
                        shalwar_lambai: item.shalwar_lambai,
                        puhncha: item.puhncha,
                        shalwar_gheera: item.shalwar_gheera,
                        front_pocket: item.front_pocket,
                        side_pocket: item.side_pocket,
                        shalwar_pocket: item.shalwar_pocket,
                    })),
                    ...finalProductItems.map(item => ({
                        bookingItemId: item.bookingItemId || null,
                        productId: item.productId,
                        quantity: parseFloat(item.quantity) || 1,
                        unitPrice: parseFloat(item.unitPrice) || 0,
                        discount: parseFloat(item.discount) || 0,
                        totalPrice: parseFloat(item.totalPrice) || 0,
                        selectedOptionIds: [],
                    })),
                ]
            };

            const isEdit = !!editingBookingId;
            const response = await submitWithDrWarning("/api/bookings", {
                method: isEdit ? "PUT" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(isEdit ? { id: editingBookingId, expectedUpdatedAt: editingBookingVersion, ...payload } : payload),
            });

            if (!response.ok) {
                const data = await response.json();
                throw new Error(data.error || (isEdit ? "Failed to update booking" : "Failed to create booking"));
            }

            await loadBookingsData(filterDateFrom, filterDateTo, searchQuery, filterDeliveryFrom, filterDeliveryTo, filterCustomerId);

            setSuccessMessage(
                isEdit 
                    ? "Booking updated successfully!" 
                    : (confirmImmediately 
                        ? "Booking created and confirmed successfully!" 
                        : "Booking created successfully (Sent to Cashier for confirmation)!")
            );
            setShowForm(false);
            resetForm();
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const [historyOpen, setHistoryOpen] = useState(false);
    const [historyRows, setHistoryRows] = useState([]);
    const [historyTitle, setHistoryTitle] = useState("");
    const [historyMessage, setHistoryMessage] = useState("");

    const handleBookingHistory = async (booking) => {
        setHistoryTitle(booking.bookingNumber);
        setHistoryRows([]);
        setHistoryMessage("Loading...");
        setHistoryOpen(true);

        try {
            const res = await fetch(`/api/bookings/${booking.id}/history`);
            const data = await res.json();
            if (!res.ok) throw new Error(data.error);
            setHistoryRows(data.history || []);
            setHistoryMessage(data.history?.length ? "" : "No recorded booking changes.");
        } catch (error) {
            console.error(error);
            setHistoryMessage("ریکارڈ نہیں کھل سکا۔ دوبارہ کوشش کریں۔");
        }
    };

    const handleEdit = (booking) => {
        setEditingMeasurementSource(booking);
        if (!canEdit) {
            alert("You do not have permission to edit bookings.");
            return;
        }
        if (isBookingClosedAndPaid(booking)) {
            alert("Only an Admin can edit a closed booking.");
            return;
        }
        setEditingBookingId(booking.id);
        setEditingBookingVersion(booking.updatedAt);

        setOriginalBill(booking.isConfirmed ? {
            total: Number(booking.totalAmount),
            items: (booking.items || []).map(item => ({
                id: item.id,
                unitPrice: Number(item.unitPrice),
                quantity: Number(item.quantity),
                discount: Number(item.discount || 0),
                totalPrice: Number(item.totalPrice)
            }))
        } : null);

        setFormData({
            customerId: booking.customerId || "",
            customerCode: booking.customer?.code || "",
            customerName: booking.customer?.name || "",
            customerAddress: booking.customer?.address || "",
            customerPhone: booking.customer?.phone || "",
            billingCustomerId: booking.billingCustomerId || "",
            sameBilling: !booking.billingCustomerId,
            bookingType: booking.bookingType || "STITCHING",
            bookingDate: booking.bookingDate ? booking.bookingDate.slice(0, 10) : "",
            returnDate: booking.returnDate ? booking.returnDate.slice(0, 10) : "",
            deliveryDate: booking.deliveryDate ? booking.deliveryDate.slice(0, 10) : "",
            trialDate: booking.trialDate ? booking.trialDate.slice(0, 10) : "",
            tailorIds: (booking.staff || []).filter(s => s.role === 'TAILOR').map(s => s.customerId),
            cutterIds: (booking.staff || []).filter(s => s.role === 'CUTTER').map(s => s.customerId),
            advanceAmount: booking.advanceAmount ? String(parseFloat(booking.advanceAmount)) : "",
            transferredAmount: Number(booking.transferredAmount || 0),
            notes: booking.notes || "",
            discount: (() => {
                const grossTotal = (booking.items || []).reduce(
                    (sum, item) => sum +
                        (wholeBooking(booking.id) ? Number(item.totalPrice) + Number(item.discount || 0) : Number(item.unitPrice || 0) * Number(item.quantity || 1)),
                    0
                );
                const savedTotal = Number(booking.totalAmount || 0);
                const discount = Math.round(
                    Math.max(0, grossTotal - savedTotal) * 100
                ) / 100;
                return discount > 0 ? String(discount) : "";
            })(),
            branchId: booking.branchId ? String(booking.branchId) : "",
        });
        const stitchingBookingItems = (booking.items || []).filter(item => !item.productId);
        const productBookingItems = (booking.items || []).filter(item => !!item.productId);
        setCartItems(stitchingBookingItems.length > 0 ? stitchingBookingItems.map((item, i) => ({
            id: i + 1,
            productId: item.productId || "",
            productName: item.product?.name || "",
            bookingItemId: item.id,
            originalUnitPrice: Number(item.unitPrice),
            originalOptionPrices: Object.fromEntries(
                (item.selectedOptions || []).map(so => [
                    so.stitchingOptionId, Number(so.price)
                ])
            ),
            selectedOptionIds: (item.selectedOptions || []).map(so => so.stitchingOptionId),
            unitPrice: parseFloat(item.unitPrice) || 0,
            quantity: item.quantity || 1,
            totalPrice: parseFloat(item.totalPrice) || 0,
            bookingType: booking.bookingType || "STITCHING",
            isStitching: true,
            isCollapsed: true,
            stitchingType: item.stitchingType || "SUIT",
            itemStatus: item.itemStatus || "PENDING",
            itemNote: item.itemNote || "",
            cuffType: item.cuffType || "",
            pohnchaType: item.pohnchaType || "",
            gheraType: item.gheraType || "",
            galaType: item.galaType || "",
            galaSize: item.galaSize || "",
            pocketType: item.pocketType || "",
            shalwarType: item.shalwarType || "",
            hasShalwarPocket: item.hasShalwarPocket || false,
            hasFrontPockets: item.hasFrontPockets || false,
            front_pocket: item.front_pocket ?? "",
            side_pocket: item.side_pocket ?? "",
            shalwar_pocket: item.shalwar_pocket ?? "",

            qameez_lambai: item.qameez_lambai || "",
            bazoo: item.bazoo || "",
            teera: item.teera || "",
            galaa: item.galaa || "",
            chaati: item.chaati || "",
            gheera: item.gheera || "",
            kaf: item.kaf || "",
            gehra_gird: item.gehra_gird || "",
            kandha: item.kandha || "",
            chaati_around: item.chaati_around || "",
            kamar_around: item.kamar_around || "",
            hip_around: item.hip_around || "",
            shalwar_lambai: item.shalwar_lambai || "",
            puhncha: item.puhncha || "",
            shalwar_gheera: item.shalwar_gheera || "",
            wskot_lambai: item.wskot_lambai || "",
            wskot_teera: item.wskot_teera || "",
            wskot_gala: item.wskot_gala || "",
            wskot_chaati: item.wskot_chaati || "",
            wskot_kamar: item.wskot_kamar || "",
            wskot_hip: item.wskot_hip || "",
        })) : [{
            id: 1, productId: "", productName: "",
            selectedOptionIds: [], unitPrice: 0, quantity: 1, totalPrice: 0,
            bookingType: "STITCHING", isStitching: true, isCollapsed: false,
            stitchingType: "SUIT",
            itemStatus: "PENDING", itemNote: "",
            cuffType: "", pohnchaType: "", gheraType: "", galaType: "", galaSize: "",
            pocketType: "", shalwarType: "", hasShalwarPocket: false, hasFrontPockets: false,
            qameez_lambai: "", bazoo: "", teera: "", galaa: "", chaati: "",
            gheera: "", kaf: "", gehra_gird: "", kandha: "", chaati_around: "", kamar_around: "",
            hip_around: "", shalwar_lambai: "", puhncha: "", shalwar_gheera: "",
            wskot_lambai: "", wskot_teera: "", wskot_gala: "", wskot_chaati: "",
            wskot_kamar: "", wskot_hip: "",
        }]);
        setProductItems(productBookingItems.map((item, i) => ({
            id: i + 1,
            bookingItemId: item.id,
            productId: item.productId,
            productName: item.product?.name || "",
            sku: item.product?.sku || "",
            quantity: item.quantity || 1,
            unitPrice: parseFloat(item.unitPrice) || 0,
            discount: parseFloat(item.discount) || 0,
            totalPrice: parseFloat(item.totalPrice) || 0,
        })));
        setCustomerSearchFilters({
            name: booking.customer?.name || "",
            fatherName: booking.customer?.fatherName || "",
            phone: booking.customer?.phone || "",
            address: booking.customer?.address || "",
            measurementNo: booking.customer?.measurementNo || ""
        });
        setShowCustomerGrid(false);

        if (booking.billingCustomer) {
            setBillingSearchFilters({
                name: booking.billingCustomer.name || "",
                fatherName: booking.billingCustomer.fatherName || "",
                phone: booking.billingCustomer.phone || "",
                address: booking.billingCustomer.address || "",
                measurementNo: booking.billingCustomer.measurementNo || ""
            });
        } else {
            setBillingSearchFilters({
                name: "",
                fatherName: "",
                phone: "",
                address: "",
                measurementNo: ""
            });
        }
        setShowBillingGrid(false);
        setShowForm(true);
    };

    const startNewBooking = async (branchId, customerId = null) => {
        resetForm();
        setCustomerMeasurements(null);
        setError("");
        setFormData(prev => ({ ...prev, branchId: String(branchId) }));
        setShowNewBookingBranchDialog(false);

        if (customerId) {
            await handleCustomerChange(customerId);
        }

        setShowForm(true);
    };

    const openNewBooking = (customerId = null) => {
        if (!session?.user) return;

        if (isAdmin && selectedBranchId === "ALL") {
            pendingNewBookingCustomer.current = customerId;
            setShowNewBookingBranchDialog(true);
            return;
        }

        const branchId = isAdmin
            ? selectedBranchId
            : session.user.branchId;

        if (!branchId || !allBranches.some(b => String(b.id) === String(branchId))) {
            alert("Please select a valid branch.");
            return;
        }

        startNewBooking(branchId, customerId);
    };

    const resetForm = () => {
        setEditingMeasurementSource(null);
        setEditingBookingId(null);
        setEditingBookingVersion(null);
        setOriginalBill(null);
        setConfirmImmediately(false);
        setFormData({
            customerId: "",
            customerCode: "",
            customerName: "",
            customerAddress: "",
            customerPhone: "",
            billingCustomerId: "",
            sameBilling: true,
            bookingType: "STITCHING",
            bookingDate: new Date().toISOString().split('T')[0],
            returnDate: "",
            deliveryDate: "",
            trialDate: "",
            tailorIds: [],
            cutterIds: [],
            advanceAmount: "",
            discount: "",
            notes: "",
            // Stitching Details
            cuffType: "",
            pohnchaType: "",
            gheraType: "",
            galaType: "",
            galaSize: "",
            pocketType: "",
            shalwarType: "",
            hasShalwarPocket: false,
            hasFrontPockets: false,
            branchId: isAdmin ? (selectedBranchId !== "ALL" ? String(selectedBranchId) : "") : String(session?.user?.branchId ?? "")
        });
        setCartItems([
            {
                id: 1, productId: "", productName: "",
                selectedOptionIds: [], unitPrice: 0, quantity: 1, totalPrice: 0,
                bookingType: "STITCHING", isStitching: true, isCollapsed: false,
                stitchingType: "SUIT",
                itemStatus: "PENDING", itemNote: "",
                cuffType: "", pohnchaType: "", gheraType: "", galaType: "", galaSize: "",
                pocketType: "", shalwarType: "", hasShalwarPocket: false, hasFrontPockets: false,
                qameez_lambai: "", bazoo: "", teera: "", galaa: "", chaati: "",
                gheera: "", kaf: "", gehra_gird: "", kandha: "", chaati_around: "", kamar_around: "",
                hip_around: "", shalwar_lambai: "", puhncha: "", shalwar_gheera: "",
                wskot_lambai: "", wskot_teera: "", wskot_gala: "", wskot_chaati: "",
                wskot_kamar: "", wskot_hip: "",
            }
        ]);
        setProductItems([]);
        setCustomerSearchFilters({
            name: "",
            fatherName: "",
            phone: "",
            address: "",
            measurementNo: ""
        });
        setShowCustomerGrid(false);
        setBillingSearchFilters({
            name: "",
            fatherName: "",
            phone: "",
            address: "",
            measurementNo: ""
        });
        setShowBillingGrid(false);
    };

    const handleDelete = async (id) => {
        if (!canDelete && !isAdmin) {
            alert("You do not have permission to delete bookings.");
            return;
        }
        if (!confirm("Are you sure you want to delete this booking?")) return;

        try {
            const response = await fetch(`/api/bookings?id=${id}`, {
                method: "DELETE",
            });

            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                throw new Error(data.error || "Failed to delete");
            }

            setBookings(prev => prev.filter(b => b.id !== id));
            setSuccessMessage("Booking deleted successfully!");
        } catch (err) {
            alert(err.message || "Failed to delete booking");
        }
    };

    const handleStatusUpdate = async (id, newStatus) => {
        const booking = (bookings || []).find(b => b.id === id);
        if (isBookingClosedAndPaid(booking)) {
            alert("Only an Admin can change the status of a closed booking.");
            return;
        }
        const stitchItems = (booking?.items || []).filter(i => !i.productId);
        const totalSuitQty = stitchItems.reduce((s, i) => s + activeSuitQuantity(i), 0);
        const deliveredQty = stitchItems.filter(i => i.itemStatus === "DELIVERED").reduce((s, i) => s + activeSuitQuantity(i), 0);
        const remainingSuitQty = Math.max(0, totalSuitQty - deliveredQty);
        const isClosingStatus = newStatus === "COMPLETED" || newStatus === "PAID" || newStatus === "TRANSFERRED_TO_LEDGER";
        if (isClosingStatus && stitchItems.length > 0 && remainingSuitQty > 0) {
            alert("Booking cannot be closed or set to Completed / Paid / Transferred To Ledger while suits are still pending delivery.");
            return;
        }
        const currentStatus = booking?.status;

        if (["CANCELLED", "RETURNED"].includes(currentStatus) ||
            ["CANCELLED", "RETURNED"].includes(newStatus)) {
            alert("Cancelled or returned bookings cannot be modified here.");
            return;
        }
        if ((currentStatus === "COMPLETED" || currentStatus === "RETURNED") && !isAdmin) {
            alert("Only an admin can change the status of a completed or returned booking.");
            return;
        }

        try {
            const response = await fetch("/api/bookings", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id, status: newStatus }),
            });

            if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                throw new Error(data.error || "Failed to update status");
            }

            await loadBookingsData(filterDateFrom, filterDateTo, searchQuery, filterDeliveryFrom, filterDeliveryTo, filterCustomerId);

            setSuccessMessage("Status updated successfully!");
        } catch (err) {
            alert(err.message);
        }
    };

    const handleViewBooking = (booking) => {
        setSelectedBooking(booking);
        setViewOpen(true);
    };

    const handleOpenStaffEdit = (booking) => {
        if (["CANCELLED", "RETURNED"].includes(booking.status)) return;
        setStaffEditBooking(booking);
        const tailors = (booking.staff || []).filter(s => s.role === "TAILOR").map(s => s.customer);
        const cutters = (booking.staff || []).filter(s => s.role === "CUTTER").map(s => s.customer);
        setStaffEditTailorIds(tailors);
        setStaffEditCutterIds(cutters);
        setStaffEditOpen(true);
    };

    const handleStaffEditSave = async () => {
        if (!staffEditBooking) return;
        try {
            const response = await fetch("/api/bookings", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    id: staffEditBooking.id,
                    tailorIds: staffEditTailorIds.map(e => e.id),
                    cutterIds: staffEditCutterIds.map(e => e.id),
                }),
            });
            if (!response.ok) throw new Error("Failed to update staff");
            await loadBookingsData(filterDateFrom, filterDateTo, searchQuery, filterDeliveryFrom, filterDeliveryTo, filterCustomerId);
            setStaffEditOpen(false);
            setSuccessMessage("Staff updated successfully!");
        } catch (err) {
            alert(err.message);
        }
    };

    const handleBulkPrintClick = () => {
        if (selectedIds.size === 0) return;
        setIsBulkPrint(true);
        setTempPrintBooking(null);
        setPrintDialogOpen(true);
    };

    const handleToggleSelect = (id) => {
        setSelectedIds(prev => {
            const next = new Set(prev);
            if (next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };

    const handleSelectAll = (checked) => {
        if (checked) setSelectedIds(new Set(filteredBookings.map(b => b.id)));
        else setSelectedIds(new Set());
    };

    const filteredBookings = (bookings || []).filter(b => {
        const matchesBranch = selectedBranchId === "ALL" ||
            String(b.branchId) === String(selectedBranchId);
        if (!matchesBranch) return false;

        const q = (searchQuery || "").trim().toLowerCase();

        const matchesPerson = person => Boolean(person) && (
            (person.name || "").toLowerCase().includes(q) ||
            (person.fatherName || "").toLowerCase().includes(q) ||
            matchesCustomerPhone(person.phone, q) ||
            (person.address || "").toLowerCase().includes(q) ||
            (person.measurementNo || "").toLowerCase().includes(q)
        );

        const matchesSearch = !q ||
            matchesPerson(b.customer) ||
            matchesPerson(b.billingCustomer) ||
            (b.branch?.name || "").toLowerCase().includes(q) ||
            (b.id || "").toString().includes(q) ||
            (b.bookingNumber || "").toLowerCase().includes(q);

        const matchesCustomer = !filterCustomerId ||
            String(b.customerId) === String(filterCustomerId) ||
            String(b.billingCustomerId) === String(filterCustomerId);

        const bDate = b.bookingDate ? b.bookingDate.slice(0, 10) : "";
        const matchesFrom = !filterDateFrom || bDate >= filterDateFrom;
        const matchesTo = !filterDateTo || bDate <= filterDateTo;

        const dDate = b.deliveryDate ? b.deliveryDate.slice(0, 10) : "";
        const matchesDeliveryFrom = !filterDeliveryFrom || dDate >= filterDeliveryFrom;
        const matchesDeliveryTo = !filterDeliveryTo || dDate <= filterDeliveryTo;

        const matchesItemStatus = !filterItemStatus ||
            (b.items || []).some(item => (item.itemStatus || "PENDING") === filterItemStatus);

        const measurementQuery = (filterMeasurementNo || "").trim().toLowerCase();
        const matchesMeasurementNo = !measurementQuery ||
            (b.customer?.measurementNo || "").toLowerCase().includes(measurementQuery) ||
            (b.billingCustomer?.measurementNo || "").toLowerCase().includes(measurementQuery);

        const matchesConfirmation = filterConfirmationTab === "ALL" ||
            (filterConfirmationTab === "UNCONFIRMED" && b.isConfirmed === false) ||
            (filterConfirmationTab === "CONFIRMED" && b.isConfirmed !== false);

        return matchesSearch && matchesCustomer && matchesFrom && matchesTo && matchesDeliveryFrom && matchesDeliveryTo && matchesItemStatus && matchesMeasurementNo && matchesConfirmation;
    }).sort((a, b) => {
        if (sortBy === "bookingNo_asc") {
            return (a.bookingNumber || "").localeCompare(b.bookingNumber || "", undefined, { numeric: true });
        }
        if (sortBy === "bookingNo_desc") {
            return (b.bookingNumber || "").localeCompare(a.bookingNumber || "", undefined, { numeric: true });
        }
        if (sortBy === "deliveryDate_desc") {
            const da = a.deliveryDate ? new Date(a.deliveryDate) : null;
            const db = b.deliveryDate ? new Date(b.deliveryDate) : null;
            if (!da && !db) return 0;
            if (!da) return 1;
            if (!db) return -1;
            return db - da;
        }
        if (sortBy === "deliveryDate_asc") {
            const da = a.deliveryDate ? new Date(a.deliveryDate) : null;
            const db = b.deliveryDate ? new Date(b.deliveryDate) : null;
            if (!da && !db) return 0;
            if (!da) return 1;
            if (!db) return -1;
            return da - db;
        }
        // default: bookingDate_desc
        const da = a.bookingDate ? new Date(a.bookingDate) : new Date(0);
        const db = b.bookingDate ? new Date(b.bookingDate) : new Date(0);
        return db - da;
    });

    const filteredSuitCount = filteredBookings.reduce((sum, b) =>
        sum + (["CANCELLED", "RETURNED"].includes(b.status)
            ? 0
            : (b.items || [])
                .filter(i => !i.productId)
                .reduce((s, i) => s + activeSuitQuantity(i), 0)
        ), 0);

    const pendingSuitCount = filteredBookings.reduce((sum, b) =>
        sum + (["CANCELLED", "RETURNED"].includes(b.status)
            ? 0
            : (b.items || [])
                .filter(i => !i.productId &&
                    i.itemStatus !== "DELIVERED")
                .reduce((s, i) => s + activeSuitQuantity(i), 0)
        ), 0);

    const unconfirmedBookingsCount = (bookings || []).filter(b => {
        const matchesBranch = selectedBranchId === "ALL" || String(b.branchId) === String(selectedBranchId);
        return matchesBranch && b.isConfirmed === false;
    }).length;

    const paginatedBookings = filteredBookings.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);

    const getStatusColor = (status) => {
        const statusObj = BOOKING_STATUSES.find(s => s.value === status);
        return statusObj?.color || "#6b7280";
    };

    // --- replaced full-page form with Dialog below ---
    const FIELD_SX = {
        '& .MuiOutlinedInput-root': {
            bgcolor: 'white',
            borderRadius: 2,
            '& fieldset': { borderColor: '#e5e7eb' },
            '&:hover fieldset': { borderColor: '#8b5cf6' },
            '&.Mui-focused fieldset': { borderColor: '#8b5cf6', borderWidth: 2 },
        }
    };
    const DISABLED_SX = { '& .MuiOutlinedInput-root': { bgcolor: '#f3f4f6', borderRadius: 2 } };

    const formDialog = (
        <Dialog
            open={showForm}
            onClose={() => !loading && setShowForm(false)}
            maxWidth="xl"
            fullWidth
            PaperProps={{ sx: { borderRadius: 3, maxHeight: '95vh' } }}
        >
            <DialogTitle className="grace-book-title" sx={{
                fontWeight: 700, borderBottom: '1px solid', borderColor: 'divider', pt: 2.5, pb: 2,
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                background: 'linear-gradient(135deg, #f8fafc 0%, #f0f4ff 100%)'
            }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <Box sx={{ p: 1, bgcolor: '#8b5cf6', borderRadius: 1.5, display: 'flex' }}>
                        <ShoppingCart size={18} color="white" />
                    </Box>
                    <Box>
                        <Typography variant="h6" fontWeight={700}>
                            {editingBookingId ? `Edit Booking #${editingBookingId}` : 'Sales Order / Booking'}
                        </Typography>
                        {!editingBookingId && (
                            <Typography variant="caption" color="text.secondary">
                                Step 1 of 2: Customer, Items & Measurements • Cashier will receive payment & confirm
                            </Typography>
                        )}
                    </Box>
                </Box>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                    {!editingBookingId && (isAdmin || isCashier) && (
                        <FormControlLabel
                            control={
                                <Switch
                                    size="small"
                                    checked={confirmImmediately}
                                    onChange={(e) => setConfirmImmediately(e.target.checked)}
                                    color="success"
                                />
                            }
                            label={
                                <Typography variant="caption" fontWeight={700} color={confirmImmediately ? "#059669" : "text.secondary"}>
                                    {confirmImmediately ? "Confirm Directly (Single Step)" : "2-Step Flow (Send to Cashier)"}
                                </Typography>
                            }
                            sx={{ mr: 1, bgcolor: confirmImmediately ? '#ecfdf5' : '#f8fafc', px: 1.5, py: 0.3, borderRadius: 2, border: '1px solid', borderColor: confirmImmediately ? '#a7f3d0' : '#e2e8f0' }}
                        />
                    )}
                    <Button variant="outlined" color="inherit" startIcon={<XIcon size={16} />} onClick={() => { setShowForm(false); resetForm(); }} disabled={loading}
                        sx={{ borderRadius: 2, textTransform: 'none', borderColor: '#d1d5db', color: '#374151' }}>Cancel</Button>
                    <Button variant="contained" 
                        startIcon={confirmImmediately ? <BadgeCheck size={16} /> : <Save size={16} />} 
                        onClick={handleSubmit} 
                        disabled={loading}
                        sx={{ 
                            borderRadius: 2, textTransform: 'none', 
                            bgcolor: confirmImmediately ? '#059669' : '#8b5cf6', 
                            '&:hover': { bgcolor: confirmImmediately ? '#047857' : '#7c3aed' } 
                        }}>
                        {loading ? <CircularProgress size={18} color="inherit" /> : (
                            editingBookingId 
                                ? 'Update Booking' 
                                : (confirmImmediately ? 'Save & Confirm Directly' : 'Save Booking (Send to Cashier)')
                        )}
                    </Button>
                </Box>
            </DialogTitle>
            <DialogContent sx={{ p: 3, pt: '24px !important' }}>
                {error && <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }} onClose={() => setError('')}>{error}</Alert>}
                {editingBookingId &&
                    editingMeasurementSource &&
                    hasOutdatedMeasurements(editingMeasurementSource) && (
                    <Alert severity="warning" sx={{ mb: 2 }}>
                        <Typography fontWeight={700}>
                            Measurements Outdated
                        </Typography>
                        <Typography dir="rtl">
                            گاہک کے نئے ناپ موجود ہیں لیکن اس بکنگ
                            کے ناپ ابھی تبدیل نہیں کیے گئے۔
                        </Typography>
                        {canRefreshMeasurements && (<Button
                            color="warning"
                            onClick={() => {
                                if (window.confirm(
                                    "ناپ تبدیل کرنے کے بعد بکنگ دوبارہ کھولنی ہوگی۔ فارم میں موجود غیر محفوظ تبدیلیاں ضائع ہو سکتی ہیں۔ کیا آپ جاری رکھنا چاہتے ہیں؟"
                                )) {
                                    setMeasurementRefreshBooking(
                                        editingMeasurementSource
                                    );
                                }
                            }}
                        >
                            Refresh Measurements
                        </Button>)}
                    </Alert>
                )}

                <Box>
                    {/* ── Row 1: Header fields with Branch ── */}
                    <Grid container spacing={2} sx={{ mb: 2 }}>
                        <Grid size={{ xs: 6, md: 2.4 }}>
                            {(() => {
                                const currentBranchId = formData.branchId;
                                const curBranch = allBranches.find(b => String(b.id) === String(currentBranchId));
                                const bCode = (curBranch?.code || "").trim().toUpperCase();
                                return (
                                    <TextField 
                                        fullWidth 
                                        size="small" 
                                        label="Booking #" 
                                        value={editingBookingId ? `Editing #${editingBookingId}` : (bCode ? `${bCode}-YYYYMM-XXXX (Auto)` : "Select Branch")}
                                        disabled 
                                        sx={DISABLED_SX} 
                                    />
                                );
                            })()}
                        </Grid>
                        <Grid size={{ xs: 6, md: 2.4 }}>
                            <FormControl fullWidth size="small" sx={FIELD_SX}>
                                <InputLabel id="booking-form-branch-label">Branch</InputLabel>
                                <Select
                                    labelId="booking-form-branch-label"
                                    label="Branch"
                                    value={formData.branchId || (branches.length > 0 ? String(branches[0].id) : "")}
                                    onChange={(e) => setFormData({ ...formData, branchId: e.target.value })}
                                    disabled={!isAdmin && Boolean(session?.user?.branchId)}
                                    startAdornment={<InputAdornment position="start"><Store size={16} color="#9ca3af" /></InputAdornment>}
                                >
                                    {branches.map(b => (
                                        <MenuItem key={b.id} value={String(b.id)}>
                                            {b.name}
                                        </MenuItem>
                                    ))}
                                </Select>
                            </FormControl>
                        </Grid>
                        <Grid size={{ xs: 6, md: 2.4 }}>
                            <TextField fullWidth size="small" label="Booking Date" type="date" name="bookingDate" required
                                value={formData.bookingDate}
                                onChange={(e) => setFormData({ ...formData, bookingDate: e.target.value })}
                                InputLabelProps={{ shrink: true }}
                                InputProps={{ startAdornment: <InputAdornment position="start"><Calendar size={16} color="#9ca3af" /></InputAdornment> }}
                                sx={FIELD_SX} />
                        </Grid>
                        <Grid size={{ xs: 6, md: 2.4 }}>
                            <TextField fullWidth size="small" label="Order Reference" value="Auto" disabled sx={DISABLED_SX} />
                        </Grid>
                        <Grid size={{ xs: 6, md: 2.4 }}>
                            <TextField fullWidth size="small" label="Delivery Date" type="date" name="deliveryDate" required
                                value={formData.deliveryDate}
                                onChange={(e) => setFormData({ ...formData, deliveryDate: e.target.value })}
                                InputLabelProps={{ shrink: true }}
                                InputProps={{ startAdornment: <InputAdornment position="start"><Calendar size={16} color="#9ca3af" /></InputAdornment> }}
                                sx={FIELD_SX} />
                        </Grid>
                    </Grid>

                    {/* ── Customer Information Card (full-width) ── */}
                    <Card variant="outlined" sx={{ mb: 2, borderRadius: 2, border: '1px solid #e5e7eb', overflow: 'visible' }}>
                        <Box sx={{ px: 2.5, pt: 2, pb: 0.5, display: 'flex', alignItems: 'center', gap: 1.5, borderLeft: '4px solid #8b5cf6' }}>
                            <User size={16} color="#8b5cf6" />
                            <Typography variant="subtitle2" fontWeight={700} color="#1f2937">Customer Information</Typography>
                        </Box>
                        <Box sx={{ p: 2 }}>
                            <Grid container spacing={2}>
                                {/* Customer Search Inputs in a single row */}
                                <Grid size={{ xs: 12 }}>
                                    <Box sx={{ display: 'flex', gap: 2, flexDirection: { xs: 'column', lg: 'row' }, width: '100%', alignItems: 'center' }}>
                                        {/* Name input */}
                                        <Box sx={{ flex: 1.1, minWidth: 0, width: '100%' }}>
                                            <TextField
                                                fullWidth
                                                size="small"
                                                label="Name *"
                                                value={customerSearchFilters.name}
                                                onChange={(e) => handleFilterChange("name", e.target.value)}
                                                disabled={Boolean(editingBookingId)}
                                                required
                                                sx={FIELD_SX}
                                            />
                                        </Box>

                                        {/* Father Name input */}
                                        <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
                                            <TextField
                                                fullWidth
                                                size="small"
                                                label="Father Name"
                                                value={customerSearchFilters.fatherName}
                                                onChange={(e) => handleFilterChange("fatherName", e.target.value)}
                                                disabled={Boolean(editingBookingId)}
                                                sx={FIELD_SX}
                                            />
                                        </Box>

                                        {/* Phone Number input */}
                                        <Box sx={{ flex: 1.1, minWidth: 0, width: '100%' }}>
                                            <TextField
                                                fullWidth
                                                size="small"
                                                label="Phone Number"
                                                value={customerSearchFilters.phone}
                                                onChange={(e) => handleFilterChange("phone", e.target.value)}
                                                disabled={Boolean(editingBookingId)}
                                                sx={FIELD_SX}
                                            />
                                        </Box>

                                        {/* Address input */}
                                        <Box sx={{ flex: 1.6, minWidth: 0, width: '100%' }}>
                                            <TextField
                                                fullWidth
                                                size="small"
                                                label="Address"
                                                value={customerSearchFilters.address}
                                                onChange={(e) => handleFilterChange("address", e.target.value)}
                                                disabled={Boolean(editingBookingId)}
                                                sx={FIELD_SX}
                                            />
                                        </Box>

                                        {/* Measurement No input */}
                                        <Box sx={{ flex: 0.8, minWidth: 0, width: '100%' }}>
                                            <TextField
                                                fullWidth
                                                size="small"
                                                label="Measurement No"
                                                value={customerSearchFilters.measurementNo}
                                                onChange={(e) => handleFilterChange("measurementNo", e.target.value)}
                                                disabled={Boolean(editingBookingId)}
                                                sx={FIELD_SX}
                                            />
                                        </Box>
                                    </Box>

                                    {/* Clickable Customer Search Results Grid */}
                                    {showCustomerGrid && hasActiveSearch && filteredCustomers.length > 0 && (
                                        <Card variant="outlined" sx={{ mt: 2, border: '1px solid #d1d5db', borderRadius: 2, overflow: 'hidden', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}>
                                            <TableContainer sx={{ maxHeight: 250 }}>
                                                <Table size="small" stickyHeader>
                                                    <TableHead>
                                                        <TableRow>
                                                            <TableCell sx={{ fontWeight: 700, backgroundColor: '#f3f4f6', color: '#374151' }}>Name</TableCell>
                                                            <TableCell sx={{ fontWeight: 700, backgroundColor: '#f3f4f6', color: '#374151' }}>Father Name</TableCell>
                                                            <TableCell sx={{ fontWeight: 700, backgroundColor: '#f3f4f6', color: '#374151' }}>Phone Number</TableCell>
                                                            <TableCell sx={{ fontWeight: 700, backgroundColor: '#f3f4f6', color: '#374151' }}>Address</TableCell>
                                                            <TableCell sx={{ fontWeight: 700, backgroundColor: '#f3f4f6', color: '#374151' }}>Measurement No</TableCell>
                                                        </TableRow>
                                                    </TableHead>
                                                    <TableBody>
                                                        {filteredCustomers.map((cust) => (
                                                            <TableRow 
                                                                key={cust.id} 
                                                                hover 
                                                                onClick={() => {
                                                                    handleCustomerChange(cust.id);
                                                                    setCustomerSearchFilters({
                                                                        name: cust.name || "",
                                                                        fatherName: cust.fatherName || "",
                                                                        phone: cust.phone || "",
                                                                        address: cust.address || "",
                                                                        measurementNo: cust.measurementNo || ""
                                                                    });
                                                                    setShowCustomerGrid(false);
                                                                }}
                                                                sx={{ 
                                                                    cursor: 'pointer',
                                                                    '&:hover': {
                                                                        backgroundColor: '#f3e8ff !important'
                                                                    }
                                                                }}
                                                            >
                                                                <TableCell sx={{ fontWeight: 600, color: '#1f2937' }}>{cust.name}</TableCell>
                                                                <TableCell color="text.secondary">{cust.fatherName || "—"}</TableCell>
                                                                <TableCell color="text.secondary">{cust.phone || "—"}</TableCell>
                                                                <TableCell color="text.secondary">{cust.address || "—"}</TableCell>
                                                                <TableCell sx={{ color: '#7c3aed', fontWeight: 700 }}>M# {cust.measurementNo || "—"}</TableCell>
                                                            </TableRow>
                                                        ))}
                                                    </TableBody>
                                                </Table>
                                            </TableContainer>
                                        </Card>
                                    )}
                                </Grid>
                                {/* Billing Account toggle */}
                                <Grid size={{ xs: 12 }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
                                        <Checkbox
                                            size="small"
                                            checked={formData.sameBilling}
                                            onChange={(e) => setFormData(prev => ({ ...prev, sameBilling: e.target.checked, billingCustomerId: "" }))}
                                            sx={{ color: '#8b5cf6', '&.Mui-checked': { color: '#7c3aed' }, p: 0.5 }}
                                        />
                                        <Typography variant="body2" color="#374151">Billing account same as booking customer</Typography>
                                    </Box>
                                </Grid>
                                {!formData.sameBilling && (
                                    <Grid size={{ xs: 12 }}>
                                        <Box sx={{ p: 2, bgcolor: '#fbfbfe', borderRadius: 2, border: '1px solid #e0e7ff', mb: 1 }}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                                                <Typography variant="subtitle2" sx={{ fontWeight: 700, color: '#4338ca' }}>
                                                    Billing Account Selection
                                                </Typography>
                                                {formData.billingCustomerId && (
                                                    <Chip
                                                        label={`Selected: ${(customerOptions || []).find(c => c.id === formData.billingCustomerId)?.name || formData.billingCustomerId}`}
                                                        size="small"
                                                        onDelete={() => {
                                                            setFormData(prev => ({ ...prev, billingCustomerId: "" }));
                                                            setBillingSearchFilters({ name: "", fatherName: "", phone: "", address: "", measurementNo: "" });
                                                            setShowBillingGrid(false);
                                                        }}
                                                        sx={{ bgcolor: '#7c3aed', color: 'white', fontWeight: 600 }}
                                                    />
                                                )}
                                            </Box>

                                            {/* Billing Customer Search Inputs in a single row */}
                                            <Box sx={{ display: 'flex', gap: 2, flexDirection: { xs: 'column', lg: 'row' }, width: '100%', alignItems: 'center' }}>
                                                <Box sx={{ flex: 1.1, minWidth: 0, width: '100%' }}>
                                                    <TextField
                                                        fullWidth
                                                        size="small"
                                                        label="Billing Name *"
                                                        value={billingSearchFilters.name}
                                                        onChange={(e) => handleBillingFilterChange("name", e.target.value)}
                                                        required={!formData.sameBilling}
                                                        sx={FIELD_SX}
                                                    />
                                                </Box>
                                                <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
                                                    <TextField
                                                        fullWidth
                                                        size="small"
                                                        label="Father Name"
                                                        value={billingSearchFilters.fatherName}
                                                        onChange={(e) => handleBillingFilterChange("fatherName", e.target.value)}
                                                        sx={FIELD_SX}
                                                    />
                                                </Box>
                                                <Box sx={{ flex: 1.1, minWidth: 0, width: '100%' }}>
                                                    <TextField
                                                        fullWidth
                                                        size="small"
                                                        label="Phone Number"
                                                        value={billingSearchFilters.phone}
                                                        onChange={(e) => handleBillingFilterChange("phone", e.target.value)}
                                                        sx={FIELD_SX}
                                                    />
                                                </Box>
                                                <Box sx={{ flex: 1.6, minWidth: 0, width: '100%' }}>
                                                    <TextField
                                                        fullWidth
                                                        size="small"
                                                        label="Address"
                                                        value={billingSearchFilters.address}
                                                        onChange={(e) => handleBillingFilterChange("address", e.target.value)}
                                                        sx={FIELD_SX}
                                                    />
                                                </Box>
                                                <Box sx={{ flex: 0.8, minWidth: 0, width: '100%' }}>
                                                    <TextField
                                                        fullWidth
                                                        size="small"
                                                        label="Measurement No"
                                                        value={billingSearchFilters.measurementNo}
                                                        onChange={(e) => handleBillingFilterChange("measurementNo", e.target.value)}
                                                        sx={FIELD_SX}
                                                    />
                                                </Box>
                                            </Box>

                                            {/* Clickable Billing Search Results Grid */}
                                            {showBillingGrid && hasActiveBillingSearch && filteredBillingCustomers.length > 0 && (
                                                <Card variant="outlined" sx={{ mt: 2, border: '1px solid #c7d2fe', borderRadius: 2, overflow: 'hidden', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}>
                                                    <TableContainer sx={{ maxHeight: 250 }}>
                                                        <Table size="small" stickyHeader>
                                                            <TableHead>
                                                                <TableRow>
                                                                    <TableCell sx={{ fontWeight: 700, backgroundColor: '#eef2ff', color: '#374151' }}>Name</TableCell>
                                                                    <TableCell sx={{ fontWeight: 700, backgroundColor: '#eef2ff', color: '#374151' }}>Father Name</TableCell>
                                                                    <TableCell sx={{ fontWeight: 700, backgroundColor: '#eef2ff', color: '#374151' }}>Phone Number</TableCell>
                                                                    <TableCell sx={{ fontWeight: 700, backgroundColor: '#eef2ff', color: '#374151' }}>Address</TableCell>
                                                                    <TableCell sx={{ fontWeight: 700, backgroundColor: '#eef2ff', color: '#374151' }}>Measurement No</TableCell>
                                                                </TableRow>
                                                            </TableHead>
                                                            <TableBody>
                                                                {filteredBillingCustomers.map((cust) => (
                                                                    <TableRow 
                                                                        key={cust.id} 
                                                                        hover 
                                                                        onClick={() => {
                                                                            setFormData(prev => ({ ...prev, billingCustomerId: cust.id }));
                                                                            setBillingSearchFilters({
                                                                                name: cust.name || "",
                                                                                fatherName: cust.fatherName || "",
                                                                                phone: cust.phone || "",
                                                                                address: cust.address || "",
                                                                                measurementNo: cust.measurementNo || ""
                                                                            });
                                                                            setShowBillingGrid(false);
                                                                        }}
                                                                        sx={{ 
                                                                            cursor: 'pointer',
                                                                            '&:hover': {
                                                                                backgroundColor: '#e0e7ff !important'
                                                                            }
                                                                        }}
                                                                    >
                                                                        <TableCell sx={{ fontWeight: 600, color: '#1f2937' }}>{cust.name}</TableCell>
                                                                        <TableCell color="text.secondary">{cust.fatherName || "—"}</TableCell>
                                                                        <TableCell color="text.secondary">{cust.phone || "—"}</TableCell>
                                                                        <TableCell color="text.secondary">{cust.address || "—"}</TableCell>
                                                                        <TableCell sx={{ color: '#4338ca', fontWeight: 700 }}>M# {cust.measurementNo || "—"}</TableCell>
                                                                    </TableRow>
                                                                ))}
                                                            </TableBody>
                                                        </Table>
                                                    </TableContainer>
                                                </Card>
                                            )}
                                        </Box>
                                    </Grid>
                                )}
                            </Grid>
                        </Box>
                    </Card>

                    {/* ── Items Table ── */}
                    <Box sx={{ mb: 2 }}>
                        <Box sx={{ mb: 1, display: 'flex', alignItems: 'center', gap: 1.5, borderLeft: '4px solid #8b5cf6', pl: 1.5 }}>
                            <Typography variant="subtitle2" fontWeight={700} color="#1f2937">Book Suit</Typography>
                        </Box>
                        <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                            <Table size="small">
                                <TableHead>
                                    <TableRow sx={{ bgcolor: '#f3f4f6' }}>
                                        <TableCell sx={{ fontWeight: 700, color: '#374151', width: 40 }}>#</TableCell>
                                        <TableCell sx={{ fontWeight: 700, color: '#374151' }}>Stitching Options</TableCell>
                                        <TableCell sx={{ fontWeight: 700, color: '#374151', width: 110 }}>Total (Rs.)</TableCell>
                                        <TableCell sx={{ width: 40 }} />
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {cartItems.map((item, index) => (
                                        <React.Fragment key={index}>
                                            <TableRow sx={{ '&:hover': { bgcolor: '#f9fafb' }, transition: 'background-color 0.15s', '& td, & th': { borderBottom: item.bookingType === 'STITCHING' && !item.isCollapsed ? 'none' : undefined } }}>
                                                <TableCell sx={{ color: '#6b7280', fontWeight: 600, verticalAlign: 'top', pt: 1.5 }}>{index + 1}</TableCell>
                                                <TableCell sx={{ verticalAlign: 'top', pt: 1 }}>
                                                    {stitchingOptions.length === 0 ? (
                                                        <Typography variant="caption" color="text.disabled">
                                                            No stitching options defined. Add them in Stitching Option Pricing.
                                                        </Typography>
                                                    ) : (
                                                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                                                            {stitchingOptions.map(opt => {
                                                                const checked = (item.selectedOptionIds || []).includes(opt.id);
                                                                return (
                                                                    <FormControlLabel
                                                                        key={opt.id}
                                                                        control={
                                                                            <Checkbox
                                                                                size="small"
                                                                                checked={checked}
                                                                                onChange={() => handleToggleStitchingOption(index, opt.id)}
                                                                                sx={{ color: '#8b5cf6', '&.Mui-checked': { color: '#7c3aed' }, p: 0.5 }}
                                                                            />
                                                                        }
                                                                        label={
                                                                            <Typography variant="caption" sx={{ fontWeight: checked ? 700 : 400, color: checked ? '#7c3aed' : '#374151' }}>
                                                                                {opt.name} <span style={{ color: '#059669', fontWeight: 600 }}>Rs.{formatMoney(parseFloat(opt.price))}</span>
                                                                            </Typography>
                                                                        }
                                                                        sx={{ m: 0, border: '1px solid', borderColor: checked ? '#c4b5fd' : '#e5e7eb', borderRadius: 1.5, px: 1, py: 0.3, bgcolor: checked ? '#f5f3ff' : 'white' }}
                                                                    />
                                                                );
                                                            })}
                                                        </Box>
                                                    )}
                                                                                  {/* Stitching Type Selector */}
                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mt: 1.5, mb: 1 }}>
                                                        <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600 }}>Stitching Type:</Typography>
                                                        <RadioGroup
                                                            row
                                                            value={item.stitchingType || "SUIT"}
                                                            onChange={(e) => handleStitchingTypeChange(index, e.target.value)}
                                                        >
                                                            <FormControlLabel 
                                                                value="SUIT" 
                                                                control={<Radio size="small" sx={{ color: '#8b5cf6', '&.Mui-checked': { color: '#7c3aed' }, p: 0.5 }} />} 
                                                                label={<Typography variant="caption" sx={{ fontWeight: (item.stitchingType || "SUIT") === "SUIT" ? 700 : 400 }}>Suit (شلوار قمیض)</Typography>} 
                                                                sx={{ m: 0, mr: 2 }} 
                                                            />
                                                            <FormControlLabel 
                                                                value="WAISTCOAT" 
                                                                control={<Radio size="small" sx={{ color: '#8b5cf6', '&.Mui-checked': { color: '#7c3aed' }, p: 0.5 }} />} 
                                                                label={<Typography variant="caption" sx={{ fontWeight: item.stitchingType === "WAISTCOAT" ? 700 : 400 }}>Waistcoat (واسکٹ)</Typography>} 
                                                                sx={{ m: 0 }} 
                                                            />
                                                        </RadioGroup>
                                                    </Box>

                                                    {/* Quantity & per-unit price */}
                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1 }}>
                                                        <Typography variant="caption" color="text.secondary">Qty:</Typography>
                                                        <TextField
                                                            size="small"
                                                            type="number"
                                                            value={item.quantity || 1}
                                                            onChange={(e) => handleQuantityChange(index, e.target.value)}
                                                            inputProps={{ min: 0.01, step: "any", style: { textAlign: 'center', padding: '4px 8px', width: 50 } }}
                                                            sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, bgcolor: 'white', fontSize: '0.85rem' } }}
                                                        />
                                                        {(item.quantity || 1) > 1 && (
                                                            <Typography variant="caption" color="text.secondary">
                                                                Rs.{formatMoney((calculateUnitPrice(item)))} × {item.quantity} =&nbsp;
                                                                <strong style={{ color: '#059669' }}>Rs.{formatMoney((item.totalPrice || 0))}</strong>
                                                            </Typography>
                                                        )}
                                                    </Box>
                                                    {/* Item Status */}
                                                    <Box sx={{ mt: 1 }}>
                                                        <TextField
                                                            select
                                                            size="small"
                                                            label="Suit Status"
                                                            value={item.itemStatus || "PENDING"}
                                                            onChange={(e) => {
                                                                const val = e.target.value;
                                                                if (val === "RETURNED") {
                                                                    const confirmed = window.confirm("Are you sure you want to change this suit status to Returned?");
                                                                    if (!confirmed) return;
                                                                }
                                                                const ni = [...cartItems];
                                                                ni[index].itemStatus = val;
                                                                setCartItems(ni);
                                                            }}
                                                            sx={{ width: 150, '& .MuiOutlinedInput-root': { borderRadius: 1.5, bgcolor: 'white', fontSize: '0.8rem' } }}
                                                        >
                                                            {[
                                                                { value: "PENDING", label: "Pending", color: "#f59e0b" },
                                                                { value: "READY", label: "Ready", color: "#10b981" },
                                                                { value: "COMPLETED", label: "Completed", color: "#059669" },
                                                                { value: "DELIVERED", label: "Delivered", color: "#059669", disabled: true },
                                                                { value: "RETURNED", label: "Returned", color: "#ef4444" },
                                                            ].map(s => (
                                                                <MenuItem key={s.value} value={s.value} disabled={Boolean(s.disabled)}>
                                                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                                                                        <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: s.color, flexShrink: 0 }} />
                                                                        <span>{s.label}</span>
                                                                    </Box>
                                                                </MenuItem>
                                                            ))}
                                                        </TextField>
                                                    </Box>
                                                </TableCell>
                                                <TableCell sx={{ verticalAlign: 'top', pt: 1.5 }}>
                                                    <Typography variant="body1" sx={{ fontWeight: 800, color: '#059669' }}>
                                                        Rs.&nbsp;{formatMoney((parseFloat(item.totalPrice) || 0))}
                                                    </Typography>
                                                </TableCell>
                                                <TableCell sx={{ verticalAlign: 'top', pt: 1.5 }}>
                                                    <Tooltip title={editingBookingId ? "Cannot remove suit in edit mode" : "Remove item"}>
                                                        <span>
                                                            <IconButton size="small" color="error" onClick={() => handleRemoveRow(index)} disabled={cartItems.length === 1 || Boolean(editingBookingId)}>
                                                                <Trash2 size={15} />
                                                            </IconButton>
                                                        </span>
                                                    </Tooltip>
                                                </TableCell>
                                            </TableRow>
                                        </React.Fragment>
                                    ))}
                                </TableBody>
                            </Table>
                        </TableContainer>
                        {!editingBookingId && (
                            <Button startIcon={<Plus size={15} />} onClick={handleAddRow} size="small"
                                sx={{ mt: 1, textTransform: 'none', color: '#8b5cf6', fontWeight: 600 }}>
                                Add New Item
                            </Button>
                        )}
                    </Box>

                    {/* ── Products / Accessories ── */}
                    <Box sx={{ mb: 2 }}>
                        <Box sx={{ mb: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderLeft: '4px solid #f59e0b', pl: 1.5 }}>
                            <Typography variant="subtitle2" fontWeight={700} color="#1f2937">Products / Accessories</Typography>
                            {!editingBookingId && (
                                <Button startIcon={<Plus size={15} />} onClick={handleAddProductItem} size="small"
                                    sx={{ textTransform: 'none', color: '#f59e0b', fontWeight: 600 }}>
                                    Add Product
                                </Button>
                            )}
                        </Box>

                        {editingBookingId ? (
                            <Alert severity="info" sx={{ mb: 1.5, borderRadius: 2, fontSize: '0.82rem', py: 0.5 }}>
                                🔒 <strong>Products are locked:</strong> Products cannot be added, modified, or removed during booking edit. Only stitching options can be adjusted.
                            </Alert>
                        ) : (
                            /* Barcode scanner / product name filter */
                            <Box sx={{ display: 'flex', flexWrap:'wrap', alignItems: 'center', gap: 1.5, mb: 1.5 }}>
                                <Autocomplete
                                    freeSolo
                                    size="small"
                                    options={products || []}
                                    getOptionLabel={(o) => typeof o === 'string' ? o : `${o.name}${o.sku ? ` [${o.sku}]` : ''}`}
                                    getOptionDisabled={(o) => remainingProductStock(o) < 1}
                                    filterOptions={(options, { inputValue }) => {
                                        const q = (inputValue || '').toLowerCase().trim();
                                        if (!q) return [];
                                        return options.filter(p =>
                                            (p.name || '').toLowerCase().includes(q) ||
                                            (p.sku || '').toLowerCase().includes(q) ||
                                            (p.barcode || '').toLowerCase().includes(q)
                                        ).slice(0, 10);
                                    }}
                                    inputValue={scanCode}
                                    onInputChange={(_, val, reason) => { if (reason !== 'reset') setScanCode(val); }}
                                    onChange={(_, value) => {
                                        if (!value) return;
                                        if (typeof value === 'object') {
                                            addProductToItems(value);
                                            setScanCode('');
                                            setTimeout(() => scanRef.current?.focus(), 50);
                                        } else {
                                            handleBookingScan(value);
                                        }
                                    }}
                                    renderOption={(props, option) => {
                                        const { key, ...rest } = props;
                                        return (
                                            <li key={key} {...rest}>
                                                <Box>
                                                    <Typography variant="body2" fontWeight={600}>{option.name}</Typography>
                                                    {option.sku && <Typography variant="caption" color="text.secondary">SKU: {option.sku}</Typography>}
                                                    <Typography variant="caption" display="block"
                                                        color={remainingProductStock(option) > 0 ? "success.main" : "error.main"}>
                                                        {remainingProductStock(option) > 0
                                                            ? `Available: ${remainingProductStock(option)}`
                                                            : "Out of stock"}
                                                    </Typography>
                                                </Box>
                                            </li>
                                        );
                                    }}
                                    renderInput={(params) => (
                                        <TextField
                                            {...params}
                                            inputRef={scanRef}
                                            size="small"
                                            placeholder="Scan barcode or type product name..."
                                            autoComplete="off"
                                            InputProps={{
                                                ...params.InputProps,
                                                startAdornment: (
                                                    <InputAdornment position="start">
                                                        <ScanLine size={16} color="#f59e0b" />
                                                    </InputAdornment>
                                                ),
                                            }}
                                            sx={{
                                                '& .MuiOutlinedInput-root': {
                                                    borderRadius: 2,
                                                    bgcolor: 'white',
                                                    '& fieldset': { borderColor: '#f59e0b', borderWidth: 1.5 },
                                                    '&:hover fieldset': { borderColor: '#d97706' },
                                                    '&.Mui-focused fieldset': { borderColor: '#d97706', borderWidth: 2 },
                                                },
                                            }}
                                        />
                                    )}
                                    sx={{ width: {xs:"100%", sm:340} }}
                                />
                                <ProductCamera products={products || []} stock={remainingProductStock} action="Add 1" disabled={loading}
                                    onPick={product=>{setScanCode("");addProductToItems(product)}} />
                                {scanStatus && (
                                    <Alert severity={scanStatus.type} sx={{ py: 0, px: 1.5, borderRadius: 2, fontSize: '0.8rem' }} variant="filled">
                                        {scanStatus.msg}
                                    </Alert>
                                )}
                            </Box>
                        )}

                        {editingBookingId && productItems.length === 0 && (
                            <Typography variant="caption" color="text.secondary" sx={{ fontStyle: 'italic', display: 'block', mb: 1 }}>
                                No products attached to this booking.
                            </Typography>
                        )}

                        {productItems.length > 0 && (
                            <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                                <Table size="small">
                                    <TableHead>
                                        <TableRow sx={{ bgcolor: '#fef3c7' }}>
                                            <TableCell sx={{ fontWeight: 700, color: '#374151', width: 40 }}>#</TableCell>
                                            <TableCell sx={{ fontWeight: 700, color: '#374151' }}>Product</TableCell>
                                            <TableCell sx={{ fontWeight: 700, color: '#374151', width: 80, textAlign: 'center' }}>Qty</TableCell>
                                            <TableCell sx={{ fontWeight: 700, color: '#374151', width: 110 }}>Unit Price</TableCell>
                                            <TableCell sx={{ fontWeight: 700, color: '#374151', width: 110 }}>Total</TableCell>
                                            <TableCell sx={{ width: 40 }} />
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {productItems.map((item, index) => {
                                            const matchedProduct = (products || []).find(p => p.id === item.productId);
                                            const prodName = matchedProduct?.name || item.productName || item.product?.name || `Product #${item.productId}`;
                                            const prodSku = matchedProduct?.sku || item.sku || item.product?.sku || '';

                                            return (
                                                <TableRow key={item.id} sx={{ '&:hover': { bgcolor: '#fffbeb' } }}>
                                                    <TableCell sx={{ color: '#6b7280', fontWeight: 600 }}>{index + 1}</TableCell>
                                                    <TableCell>
                                                        {editingBookingId ? (
                                                            <Box>
                                                                <Typography variant="body2" fontWeight={700} color="#1f2937">
                                                                    {prodName}
                                                                </Typography>
                                                                {prodSku && (
                                                                    <Typography variant="caption" sx={{ color: '#6b7280', bgcolor: '#f3f4f6', px: 0.8, py: 0.2, borderRadius: 1 }}>
                                                                        SKU: {prodSku}
                                                                    </Typography>
                                                                )}
                                                            </Box>
                                                        ) : (
                                                            <Autocomplete
                                                                options={products || []}
                                                                getOptionLabel={(o) => `${o.name}${o.sku ? ` (${o.sku})` : ''} — Available: ${remainingProductStock(o, index)}`}
                                                                getOptionDisabled={(o) => remainingProductStock(o, index) < (Number(item.quantity) || 1)}
                                                                value={matchedProduct || null}
                                                                onChange={(_, nv) => handleProductSelect(index, nv)}
                                                                size="small"
                                                                renderInput={(params) => (
                                                                    <TextField {...params} size="small" placeholder="Select product"
                                                                        sx={{ minWidth: 200, '& .MuiOutlinedInput-root': { borderRadius: 1.5, bgcolor: 'white' } }} />
                                                                )}
                                                            />
                                                        )}
                                                    </TableCell>
                                                    <TableCell sx={{ textAlign: 'center' }}>
                                                        {editingBookingId ? (
                                                            <Typography variant="body2" fontWeight={700}>
                                                                {item.quantity}
                                                            </Typography>
                                                        ) : (
                                                            <TextField type="number" size="small" value={item.quantity}
                                                                onChange={(e) => handleProductItemChange(index, 'quantity', e.target.value)}
                                                                inputProps={{ min: 0.01, step: 0.01, max: matchedProduct ? remainingProductStock(matchedProduct, index) : undefined, style: { textAlign: 'center', padding: '4px 8px', width: 50 } }}
                                                                sx={{ '& .MuiOutlinedInput-root': { borderRadius: 1.5, bgcolor: 'white' } }} />
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
                                                        <Typography variant="body1" fontSize={16} fontWeight={600} color="#374151">
                                                            Rs.&nbsp;{formatMoney(parseFloat(item.unitPrice || 0))}
                                                        </Typography>
                                                    </TableCell>
                                                    <TableCell>
                                                        <Typography variant="body1" fontSize={16} fontWeight={800} color="#f59e0b">
                                                            Rs.{formatMoney(parseFloat(item.totalPrice || 0))}
                                                        </Typography>
                                                    </TableCell>
                                                    <TableCell>
                                                        {!editingBookingId && (
                                                            <IconButton size="small" color="error" onClick={() => handleRemoveProductItem(index)}>
                                                                <Trash2 size={15} />
                                                            </IconButton>
                                                        )}
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </TableContainer>
                        )}
                    </Box>

                    {/* ── Staff Assignment (multi-select) ── */}
                    <Card variant="outlined" sx={{ mb: 2, borderRadius: 2, border: '1px solid #e5e7eb' }}>
                        <Box sx={{ px: 2.5, pt: 2, pb: 0.5, display: 'flex', alignItems: 'center', gap: 1.5, borderLeft: '4px solid #f59e0b' }}>
                            <Typography variant="subtitle2" fontWeight={700} color="#1f2937">Staff Assignment</Typography>
                            <Typography variant="caption" color="text.secondary">(select one or more)</Typography>
                        </Box>
                        <Box sx={{ p: 2 }}>
                            <Grid container spacing={2}>
                                <Grid size={{ xs: 12, sm: 6 }}>
                                    <Autocomplete
                                        multiple
                                        options={tailors || []}
                                        getOptionLabel={(option) => option.name || ""}
                                        value={(tailors || []).filter(t => (formData.tailorIds || []).includes(t.id))}
                                        onChange={(event, newValue) => { setFormData({ ...formData, tailorIds: newValue.map(v => v.id) }); }}
                                        renderTags={(value, getTagProps) =>
                                            value.map((option, index) => {
                                                const { key, ...tagProps } = getTagProps({ index });
                                                return <Chip key={key} label={option.name} size="small" {...tagProps} sx={{ bgcolor: '#f5f3ff', color: '#7c3aed' }} />;
                                            })
                                        }
                                        renderInput={(params) => (
                                            <TextField {...params} label="Tailor(s)" size="small" fullWidth sx={FIELD_SX}
                                                helperText={`${(formData.tailorIds || []).length} selected`} />
                                        )}
                                    />
                                </Grid>
                                <Grid size={{ xs: 12, sm: 6 }}>
                                    <Autocomplete
                                        multiple
                                        options={cutters || []}
                                        getOptionLabel={(option) => option.name || ""}
                                        value={(cutters || []).filter(c => (formData.cutterIds || []).includes(c.id))}
                                        onChange={(event, newValue) => { setFormData({ ...formData, cutterIds: newValue.map(v => v.id) }); }}
                                        renderTags={(value, getTagProps) =>
                                            value.map((option, index) => {
                                                const { key, ...tagProps } = getTagProps({ index });
                                                return <Chip key={key} label={option.name} size="small" {...tagProps} sx={{ bgcolor: '#fef3c7', color: '#92400e' }} />;
                                            })
                                        }
                                        renderInput={(params) => (
                                            <TextField {...params} label="Cutter(s)" size="small" fullWidth sx={FIELD_SX}
                                                helperText={`${(formData.cutterIds || []).length} selected`} />
                                        )}
                                    />
                                </Grid>
                            </Grid>
                        </Box>
                    </Card>

                    {/* ── Notes + Totals ── */}
                    <Grid container spacing={2}>
                        <Grid size={{ xs: 12, md: 6 }}>
                            <TextField fullWidth size="small" label="Remarks / Notes" name="notes"
                                multiline rows={4} value={formData.notes}
                                onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                                sx={FIELD_SX} />
                        </Grid>
                        <Grid size={{ xs: 12, md: 6 }}>
                            <Card variant="outlined" sx={{ p: 2, bgcolor: '#f0fdf4', borderRadius: 2 }}>
                                {/* Subtotal row */}
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                                    <Typography variant="body2" fontWeight={600} color="text.secondary">Subtotal</Typography>
                                    <Typography variant="body2" fontWeight={700} color="text.secondary">Rs.&nbsp;{totalSubtotal.toFixed(0)}</Typography>
                                </Box>
                                {/* Total row */}
                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2, pb: 1.5, borderBottom: '1px solid #d1fae5' }}>
                                    <Typography variant="body2" fontWeight={600} color="text.secondary">Total Amount</Typography>
                                    <Typography variant="h6" fontWeight={800} color="#059669">Rs.&nbsp;{totalAmount.toFixed(0)}</Typography>
                                </Box>
                                <Grid container spacing={2}>
                                    <Grid size={{ xs: 4 }}>
                                        <TextField fullWidth size="small" label="Bill Discount"
                                            value={originalBill ? appliedDiscount : formData.discount}
                                            disabled={Boolean(originalBill)}
                                            onChange={(e) => { if (!wholeMode || wholeInput(e.target.value)) setFormData({ ...formData, discount: e.target.value }); }}
                                            InputProps={{ startAdornment: <InputAdornment position="start">Rs.</InputAdornment> }}
                                            helperText={discountTargetLabel ? `${discountTargetLabel}${hasStitchingInCart && hasProductsInCart ? ` (Max Rs. ${eligibleDiscountSubtotal.toFixed(0)})` : ''}` : undefined}
                                            FormHelperTextProps={{ sx: { fontSize: '0.68rem', fontWeight: 600, color: hasStitchingInCart && hasProductsInCart ? '#d97706' : 'text.secondary' } }}
                                            sx={FIELD_SX} />
                                    </Grid>
                                    <Grid size={{ xs: 4 }}>
                                        <TextField fullWidth size="small" label="Advance Amount"
                                            value={formData.advanceAmount}
                                            onChange={(e) => { if (!wholeMode || wholeInput(e.target.value)) setFormData({ ...formData, advanceAmount: e.target.value }); }}
                                            disabled={!!editingBookingId && !isAdmin}
                                            helperText={!editingBookingId ? (confirmImmediately ? "Collected now" : "Agreed advance (cashier confirms)") : undefined}
                                            FormHelperTextProps={{ sx: { fontSize: '0.68rem', fontWeight: 600, color: confirmImmediately ? '#059669' : '#b45309' } }}
                                            InputProps={{ startAdornment: <InputAdornment position="start">Rs.</InputAdornment> }}
                                            sx={FIELD_SX} />
                                    </Grid>
                                    <Grid size={{ xs: 4 }}>
                                        <TextField fullWidth size="small" label="Remaining Amount" value={balanceAmount.toFixed(0)} disabled
                                            InputProps={{ startAdornment: <InputAdornment position="start">Rs.</InputAdornment> }}
                                            sx={{ '& .MuiOutlinedInput-root': { bgcolor: balanceAmount > 0 ? '#fee2e2' : '#f0fdf4', borderRadius: 2, '& .MuiInputBase-input': { fontWeight: 800, color: balanceAmount > 0 ? '#b91c1c' : '#059669', textAlign: 'center' } } }} />
                                    </Grid>
                                </Grid>
                            </Card>
                        </Grid>
                    </Grid>
                </Box>
            </DialogContent>
        </Dialog>
    );
    // --- end formDialog ---

    // ── Cashier Confirmation Dialog (Step 2) ─────────────────────────
    const confirmDialog = confirmBooking && (() => {
        const totalBill = parseFloat(confirmBooking.totalAmount || 0);
        const agreedAdvance = parseFloat(confirmBooking.advanceAmount || 0);
        const inputAdvance = parseFloat(confirmAdvanceAmount) || 0;
        const projectedRemaining = Math.max(0, totalBill - inputAdvance);
        const willClear = projectedRemaining <= 0;

        const effectiveCustomer = confirmBooking.billingCustomer || confirmBooking.customer;
        const customerName = effectiveCustomer?.name || "Customer";
        const customerPhone = effectiveCustomer?.phone || "";
        const customerMNo = effectiveCustomer?.measurementNo || effectiveCustomer?.code || "";

        return (
            <Dialog
                open={Boolean(confirmBooking)}
                onClose={() => !confirming && setConfirmBooking(null)}
                maxWidth="md"
                fullWidth
                PaperProps={{
                    sx: {
                        borderRadius: 3,
                        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
                        overflow: 'hidden'
                    }
                }}
            >
                {/* Header */}
                <DialogTitle sx={{
                    background: 'linear-gradient(135deg, #059669 0%, #0d9488 100%)',
                    color: 'white',
                    p: 2.5,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between'
                }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                        <Box sx={{ p: 1, bgcolor: 'rgba(255,255,255,0.2)', borderRadius: 2, display: 'flex' }}>
                            <CheckCircle2 size={24} color="white" />
                        </Box>
                        <Box>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                                <Typography variant="h6" fontWeight={800} color="white" sx={{ letterSpacing: 0.5 }}>
                                    Step 2: Cashier Confirmation & Finance
                                </Typography>
                                <Chip
                                    label="Cashier Counter"
                                    size="small"
                                    sx={{ bgcolor: 'rgba(255,255,255,0.25)', color: 'white', fontWeight: 800, fontSize: '0.68rem', height: 20 }}
                                />
                            </Box>
                            <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.9)' }}>
                                Booking #{confirmBooking.bookingNumber} • Confirm order and record advance collection in ledger
                            </Typography>
                        </Box>
                    </Box>
                    <IconButton size="small" onClick={() => !confirming && setConfirmBooking(null)} sx={{ color: 'white', '&:hover': { bgcolor: 'rgba(255,255,255,0.15)' } }}>
                        <XIcon size={20} />
                    </IconButton>
                </DialogTitle>

                <DialogContent sx={{ p: 3 }}>
                    {confirmError && (
                        <Alert severity="error" sx={{ mb: 2.5, borderRadius: 2 }} onClose={() => setConfirmError("")}>
                            {confirmError}
                        </Alert>
                    )}

                    {/* Customer & Booking Details Card */}
                    <Card variant="outlined" sx={{ p: 2, mb: 2.5, borderRadius: 2.5, bgcolor: '#f8fafc', borderColor: '#e2e8f0' }}>
                        <Grid container spacing={2} alignItems="center">
                            <Grid size={{ xs: 12, sm: 6 }}>
                                <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                    Customer & Account
                                </Typography>
                                <Typography variant="subtitle1" fontWeight={800} color="#1e293b">
                                    {customerName}
                                </Typography>
                                <Box sx={{ display: 'flex', gap: 1.5, mt: 0.5, flexWrap: 'wrap' }}>
                                    {customerPhone && (
                                        <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                            📞 {customerPhone}
                                        </Typography>
                                    )}
                                    {customerMNo && (
                                        <Typography variant="caption" sx={{ bgcolor: '#e0e7ff', color: '#4338ca', px: 1, py: 0.2, borderRadius: 1, fontWeight: 700 }}>
                                            M# {customerMNo}
                                        </Typography>
                                    )}
                                    {confirmBooking.branch?.name && (
                                        <Typography variant="caption" sx={{ bgcolor: '#ecfdf5', color: '#065f46', px: 1, py: 0.2, borderRadius: 1, fontWeight: 700 }}>
                                            🏪 {confirmBooking.branch.name}
                                        </Typography>
                                    )}
                                </Box>
                            </Grid>
                            <Grid size={{ xs: 12, sm: 6 }}>
                                <Box sx={{ display: 'flex', justifyContent: { xs: 'flex-start', sm: 'flex-end' }, gap: 3 }}>
                                    <Box sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={600}>Total Order Bill</Typography>
                                        <Typography variant="h5" fontWeight={800} color="#059669">
                                            Rs. {formatMoney(totalBill)}
                                        </Typography>
                                    </Box>
                                    <Box sx={{ textAlign: { xs: 'left', sm: 'right' } }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={600}>Agreed Advance</Typography>
                                        <Typography variant="h6" fontWeight={700} color="#b45309">
                                            Rs. {formatMoney(agreedAdvance)}
                                        </Typography>
                                    </Box>
                                </Box>
                            </Grid>
                        </Grid>
                    </Card>

                    {/* Step 2 Inputs: Advance Amount & Payment Method */}
                    <Grid container spacing={2.5}>
                        <Grid size={{ xs: 12, md: 6 }}>
                            <Card variant="outlined" sx={{ p: 2, borderRadius: 2.5, borderColor: '#cbd5e1', height: '100%' }}>
                                <Typography variant="subtitle2" fontWeight={800} color="#1e293b" sx={{ mb: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                                    <DollarSign size={18} color="#059669" />
                                    Advance Amount Collected
                                </Typography>

                                <TextField
                                    fullWidth
                                    size="small"
                                    label="Advance Received"
                                    value={confirmAdvanceAmount}
                                    onChange={(e) => { if (!wholeBooking(confirmBooking?.id) || wholeInput(e.target.value)) setConfirmAdvanceAmount(e.target.value); }}
                                    placeholder="0"
                                    type="number"
                                    InputProps={{
                                        startAdornment: <InputAdornment position="start"><Typography fontWeight={700} color="text.secondary">Rs.</Typography></InputAdornment>
                                    }}
                                    sx={{
                                        mb: 1.5,
                                        '& .MuiOutlinedInput-root': {
                                            borderRadius: 2,
                                            fontWeight: 800,
                                            fontSize: '1.1rem'
                                        }
                                    }}
                                />

                                {/* Quick Fill Buttons */}
                                <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 2 }}>
                                    {agreedAdvance > 0 && agreedAdvance !== totalBill && (
                                        <Button
                                            size="small"
                                            variant="outlined"
                                            onClick={() => setConfirmAdvanceAmount(agreedAdvance.toString())}
                                            sx={{ fontSize: '0.72rem', textTransform: 'none', borderRadius: 1.5, borderColor: '#f59e0b', color: '#b45309', py: 0.2 }}
                                        >
                                            Agreed: Rs. {formatMoney(agreedAdvance)}
                                        </Button>
                                    )}
                                    <Button
                                        size="small"
                                        variant="outlined"
                                        onClick={() => setConfirmAdvanceAmount(totalBill.toString())}
                                        sx={{ fontSize: '0.72rem', textTransform: 'none', borderRadius: 1.5, borderColor: '#059669', color: '#059669', py: 0.2 }}
                                    >
                                        Full: Rs. {formatMoney(totalBill)}
                                    </Button>
                                    <Button
                                        size="small"
                                        variant="outlined"
                                        onClick={() => setConfirmAdvanceAmount("0")}
                                        sx={{ fontSize: '0.72rem', textTransform: 'none', borderRadius: 1.5, borderColor: '#94a3b8', color: '#64748b', py: 0.2 }}
                                    >
                                        Zero (On Account)
                                    </Button>
                                </Box>

                                {/* Payment Mode */}
                                {inputAdvance > 0 && (
                                    <Box sx={{ mt: 1, pt: 1.5, borderTop: '1px dashed #e2e8f0' }}>
                                        <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                                            Payment Method
                                        </Typography>
                                        <RadioGroup
                                            row
                                            value={confirmPaymentMethod}
                                            onChange={(e) => setConfirmPaymentMethod(e.target.value)}
                                        >
                                            <FormControlLabel value="CASH" control={<Radio size="small" color="success" />} label={<Typography variant="body2" fontWeight={600}>Cash</Typography>} />
                                            <FormControlLabel value="BANK" control={<Radio size="small" color="success" />} label={<Typography variant="body2" fontWeight={600}>Bank Transfer</Typography>} />
                                            <FormControlLabel value="BOTH" control={<Radio size="small" color="success" />} label={<Typography variant="body2" fontWeight={600}>Both (Split)</Typography>} />
                                        </RadioGroup>

                                        {(confirmPaymentMethod === "BANK" || confirmPaymentMethod === "BOTH") && (
                                            <FormControl fullWidth size="small" sx={{ mt: 1.5 }}>
                                                <InputLabel id="confirm-bank-label">Select Bank Account</InputLabel>
                                                <Select
                                                    labelId="confirm-bank-label"
                                                    label="Select Bank Account"
                                                    value={confirmBankId}
                                                    onChange={(e) => setConfirmBankId(e.target.value)}
                                                    sx={{ borderRadius: 2 }}
                                                >
                                                    {(banks || []).map((b) => (
                                                        <MenuItem key={b.id} value={String(b.id)}>
                                                            {b.name} ({b.accountNumber || "Bank"})
                                                        </MenuItem>
                                                    ))}
                                                </Select>
                                            </FormControl>
                                        )}

                                        {confirmPaymentMethod === "BOTH" && (
                                            <Grid container spacing={1.5} sx={{ mt: 1 }}>
                                                <Grid size={{ xs: 6 }}>
                                                    <TextField
                                                        fullWidth
                                                        size="small"
                                                        label="Cash Part"
                                                        value={confirmCashAmount}
                                                        onChange={(e) => setConfirmCashAmount(e.target.value)}
                                                        InputProps={{ startAdornment: <InputAdornment position="start">Rs.</InputAdornment> }}
                                                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                                                    />
                                                </Grid>
                                                <Grid size={{ xs: 6 }}>
                                                    <TextField
                                                        fullWidth
                                                        size="small"
                                                        label="Bank Part"
                                                        value={confirmBankAmount}
                                                        onChange={(e) => setConfirmBankAmount(e.target.value)}
                                                        InputProps={{ startAdornment: <InputAdornment position="start">Rs.</InputAdornment> }}
                                                        sx={{ '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                                                    />
                                                </Grid>
                                            </Grid>
                                        )}
                                    </Box>
                                )}

                                <TextField
                                    fullWidth
                                    size="small"
                                    label="Cashier Remarks / Receipt Note"
                                    value={confirmNotes}
                                    onChange={(e) => setConfirmNotes(e.target.value)}
                                    placeholder="e.g. Received at counter 1"
                                    sx={{ mt: 2, '& .MuiOutlinedInput-root': { borderRadius: 2 } }}
                                />
                            </Card>
                        </Grid>

                        {/* Balance & Double Entry Summary Card */}
                        <Grid size={{ xs: 12, md: 6 }}>
                            <Card variant="outlined" sx={{ p: 2, borderRadius: 2.5, bgcolor: '#f0fdf4', borderColor: '#bbf7d0', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                                <Box>
                                    <Typography variant="subtitle2" fontWeight={800} color="#166534" sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                                        <Wallet size={18} color="#166534" />
                                        Finance & Ledger Preview
                                    </Typography>

                                    <Box sx={{ bgcolor: 'white', p: 2, borderRadius: 2, border: '1px solid #dcfce7', mb: 2 }}>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                            <Typography variant="body2" color="text.secondary">Total Order Bill:</Typography>
                                            <Typography variant="body1" fontSize={16} fontWeight={700}>Rs. {formatMoney(totalBill)}</Typography>
                                        </Box>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                            <Typography variant="body2" color="#059669" fontWeight={600}>Advance Received:</Typography>
                                            <Typography variant="body1" fontSize={16} fontWeight={800} color="#059669">
                                                Rs. {formatMoney(inputAdvance)}
                                            </Typography>
                                        </Box>
                                        <Divider sx={{ my: 1 }} />
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <Typography variant="subtitle2" fontWeight={700} color={projectedRemaining > 0 ? '#b91c1c' : '#15803d'}>
                                                Remaining Balance Due:
                                            </Typography>
                                            <Typography variant="h6" fontWeight={800} color={projectedRemaining > 0 ? '#b91c1c' : '#15803d'}>
                                                Rs. {formatMoney(projectedRemaining)}
                                            </Typography>
                                        </Box>
                                        <Box sx={{ mt: 1, display: 'flex', justifyContent: 'flex-end' }}>
                                            <Chip
                                                label={willClear ? "Bill Fully Cleared" : (inputAdvance > 0 ? "Partially Pending" : "Pending Full Bill")}
                                                size="small"
                                                sx={{
                                                    bgcolor: willClear ? '#d1fae5' : (inputAdvance > 0 ? '#fee2e2' : '#fef3c7'),
                                                    color: willClear ? '#065f46' : (inputAdvance > 0 ? '#991b1b' : '#92400e'),
                                                    fontWeight: 800,
                                                    fontSize: '0.68rem',
                                                    height: 20
                                                }}
                                            />
                                        </Box>
                                    </Box>

                                    <Box sx={{ px: 1 }}>
                                        <Typography variant="caption" fontWeight={700} color="#15803d" sx={{ display: 'block', mb: 0.5 }}>
                                            Automated Double-Entry Accounting:
                                        </Typography>
                                        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', lineHeight: 1.5 }}>
                                            • <strong>DEBIT Rs. {formatMoney(totalBill)}</strong> to customer ledger (order created).<br />
                                            {inputAdvance > 0 ? (
                                                <>
                                                    • <strong>CREDIT Rs. {formatMoney(inputAdvance)}</strong> to customer ledger (payment received).<br />
                                                    • <strong>DEBIT Rs. {formatMoney(inputAdvance)}</strong> to {confirmPaymentMethod === 'BANK' ? 'Bank Account' : (confirmPaymentMethod === 'BOTH' ? 'Cash & Bank Accounts' : 'Cash Account')}.
                                                </>
                                            ) : (
                                                <>• No advance payment credited (0 received). Full bill remains as customer debit.</>
                                            )}
                                        </Typography>
                                    </Box>
                                </Box>

                                <Box sx={{ mt: 2, pt: 1.5, borderTop: '1px solid #bbf7d0' }}>
                                    <Typography variant="caption" color="text.secondary">
                                        Once confirmed, this booking becomes active and will be officially booked for tailoring & cutting.
                                    </Typography>
                                </Box>
                            </Card>
                        </Grid>
                    </Grid>
                </DialogContent>

                <DialogActions sx={{ p: 2.5, bgcolor: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between' }}>
                    <Button
                        variant="outlined"
                        onClick={() => !confirming && setConfirmBooking(null)}
                        disabled={confirming}
                        sx={{ borderRadius: 2, textTransform: 'none', color: '#64748b', borderColor: '#cbd5e1' }}
                    >
                        Cancel
                    </Button>
                    <Button
                            color="error"
                            variant="outlined"
                            disabled={confirming}
                            onClick={handleDenyBooking}
                        >
                            Deny Booking
                        </Button>
                        <Button
                        variant="contained"
                        onClick={handleConfirmSubmit}
                        disabled={confirming}
                        startIcon={confirming ? <CircularProgress size={16} color="inherit" /> : <CheckCircle2 size={18} />}
                        sx={{
                            borderRadius: 2,
                            textTransform: 'none',
                            px: 3,
                            fontWeight: 800,
                            bgcolor: '#059669',
                            boxShadow: '0 4px 14px rgba(5,150,105,0.35)',
                            '&:hover': { bgcolor: '#047857' }
                        }}
                    >
                        {confirming ? "Confirming..." : (
                            inputAdvance > 0
                                ? `Confirm & Receive Rs. ${formatMoney(inputAdvance)}`
                                : "Confirm Booking Without Advance"
                        )}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    })();

    const paymentDialog = payBooking && (() => {
        const payAmount = parseFloat(payReceived) || 0;
        const discountAmount = parseFloat(payDiscount) || 0;

        // Selected bookings list
        const selectedBookingsList = payCustomerOpenBookings.length > 0
            ? payCustomerOpenBookings.filter(b => selectedBookingIds.includes(b.id))
            : [payBooking];

        // Active primary booking
        const totalBill = parseFloat(payBooking.totalAmount || 0);
        const advanceAmt = parseFloat(payBooking.advanceAmount || 0);
        const currentRemaining = parseFloat(payBooking.remainingAmount || 0);
        const alreadyPaid = advanceAmt;

        // Combined totals for all selected bookings
        const totalSelectedBill = selectedBookingsList.reduce((sum, b) => sum + parseFloat(b.totalAmount || 0), 0);
        const totalSelectedAdvance = selectedBookingsList.reduce((sum, b) => sum + parseFloat(b.advanceAmount || 0), 0);
        const totalSelectedDue = selectedBookingsList.reduce((sum, b) => sum + parseFloat(b.remainingAmount || 0), 0);

        // Dynamic allocation map for all selected bookings
        let tempRemD = discountAmount;
        let tempRemP = payAmount;
        const dynamicAllocMap = {};
        selectedBookingsList.forEach((b, idx) => {
            const bRem = parseFloat(b.remainingAmount || 0);
            const d = Math.min(bRem, tempRemD);
            tempRemD -= d;
            const remAfterD = Math.max(0, bRem - d);
            const isLast = (idx === selectedBookingsList.length - 1);
            const p = isLast ? tempRemP : Math.min(remAfterD, tempRemP);
            tempRemP -= p;
            const newRem = Math.max(0, remAfterD - p);
            dynamicAllocMap[b.id] = {
                pay: p,
                disc: d,
                newRemaining: newRem,
                willClear: newRem <= 0
            };
        });

        // Combined remaining after payment & discount
        const totalSelectedRemainingAfter = Math.max(0, totalSelectedDue - payAmount - discountAmount);
        const newBookingRemaining = dynamicAllocMap[payBooking.id]
            ? dynamicAllocMap[payBooking.id].newRemaining
            : Math.max(0, currentRemaining - payAmount - discountAmount);

        // Customer Balance (from billing customer or main customer)
        const custObj = payBooking.billingCustomer || payBooking.customer || {};
        const custCurrentLedgerBal = payCustomerBalance !== null ? payCustomerBalance : parseFloat(custObj.balance || 0);
        const custTotalDueBefore = custCurrentLedgerBal;
        const custRemainingBalanceAfter = custTotalDueBefore - payAmount - discountAmount;

        // Currently selected tab for suit delivery
        const currentItemBooking = selectedBookingsList.find(b => b.id === activeItemBookingId) || selectedBookingsList[0] || payBooking;

        return (
            <Dialog 
                open={payDialogOpen} 
                onClose={() => !paying && !transferring && setPayDialogOpen(false)}
                maxWidth="md"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}
            >
                <DialogTitle sx={{
                    fontWeight: 700,
                    pt: 2.5,
                    pb: 2,
                    px: 3,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    background: payDialogTab === 0 
                        ? 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)' 
                        : 'linear-gradient(135deg, #312e81 0%, #1e1b4b 100%)',
                    color: 'white',
                    transition: 'background 0.3s'
                }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                        <Box sx={{ p: 1, bgcolor: 'rgba(255,255,255,0.1)', borderRadius: 2, display: 'flex' }}>
                            {payDialogTab === 0 ? (
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /></svg>
                            ) : (
                                <ArrowRightLeft size={20} color="white" />
                            )}
                        </Box>
                        <Box>
                            <Typography variant="h6" fontWeight={800} sx={{ color: 'white', lineHeight: 1.2 }}>
                                {payDialogTab === 0 ? "Receive Bill Payment" : "Transfer Booking Balance"}
                            </Typography>
                            <Typography variant="caption" sx={{ color: '#c7d2fe' }}>
                                {payDialogTab === 0 ? (
                                    selectedBookingsList.length > 1 
                                        ? `Paying ${selectedBookingsList.length} Selected Bookings (${selectedBookingsList.map(b => '#' + (b.bookingNumber || b.id)).join(', ')})`
                                        : `Booking #${payBooking.bookingNumber || payBooking.id}`
                                ) : (
                                    `Transfer remaining balance of Booking #${payBooking.bookingNumber || payBooking.id} to another customer account`
                                )}
                            </Typography>
                        </Box>
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Chip 
                            icon={<Store size={14} color="white" />}
                            label={payBooking.branch?.name || (branches.find(b => b.id === payBooking.branchId)?.name) || (branches[0]?.name) || 'Main Branch - Dinga'}
                            size="small" 
                            sx={{ 
                                fontWeight: 700, 
                                bgcolor: 'rgba(255,255,255,0.2)', 
                                color: 'white',
                                fontSize: '0.72rem' 
                            }} 
                        />
                        <Chip 
                            label={payBooking.status || "PENDING"} 
                            size="small" 
                            sx={{ 
                                fontWeight: 700, 
                                bgcolor: 'rgba(255,255,255,0.15)', 
                                color: 'white',
                                fontSize: '0.72rem' 
                            }} 
                        />
                    </Box>
                </DialogTitle>

                <DialogContent sx={{ p: 3, pt: '20px !important' }}>
                    {error && (
                        <Alert severity="error" onClose={() => setError("")} sx={{ mb: 2, borderRadius: 2 }}>
                            {error}
                        </Alert>
                    )}

                    {/* Primary Mode Tabs: Receive Payment vs Transfer Balance */}
                    <Paper elevation={0} sx={{ border: '1.5px solid #cbd5e1', borderRadius: 2.5, mb: 2.5, overflow: 'hidden' }}>
                        <Tabs
                            value={payDialogTab}
                            onChange={(e, val) => {
                                setPayDialogTab(val);
                                if (val === 1) {
                                    // When switching to Transfer tab, default deliver now to 0 for all items
                                    const zeroMap = {};
                                    (payCustomerOpenBookings || []).forEach(b => {
                                        (b.items || []).forEach(item => {
                                            zeroMap[item.id] = 0;
                                        });
                                    });
                                    if (payBooking) {
                                        (payBooking.items || []).forEach(item => {
                                            zeroMap[item.id] = 0;
                                        });
                                    }
                                    setPayDeliverQuantities(zeroMap);
                                }
                            }}
                            variant="fullWidth"
                            sx={{
                                minHeight: 46,
                                bgcolor: '#f1f5f9',
                                '& .MuiTab-root': {
                                    fontWeight: 800,
                                    fontSize: '0.88rem',
                                    textTransform: 'none',
                                    minHeight: 46,
                                    py: 1.2,
                                    transition: 'all 0.2s',
                                    '&.Mui-selected': {
                                        color: payDialogTab === 0 ? '#15803d' : '#4338ca',
                                        bgcolor: 'white'
                                    }
                                },
                                '& .MuiTabs-indicator': {
                                    height: 3,
                                    bgcolor: payDialogTab === 0 ? '#16a34a' : '#6366f1'
                                }
                            }}
                        >
                            <Tab
                                icon={<CreditCard size={18} />}
                                iconPosition="start"
                                label="💵 Receive Payment (Cash / Bank)"
                            />
                            <Tab
                                icon={<ArrowRightLeft size={18} />}
                                iconPosition="start"
                                label="🔁 Transfer to Other Account"
                            />
                        </Tabs>
                    </Paper>

                    {/* Customer & Booking Dates Section */}
                    <Box sx={{ bgcolor: '#f8fafc', p: 2, borderRadius: 2.5, border: '1px solid #e2e8f0', mb: 2 }}>
                        <Grid container spacing={2}>
                            <Grid size={{ xs: 12, sm: 6 }}>
                                <Typography variant="caption" color="text.secondary" fontWeight={600} display="block">
                                    CUSTOMER DETAILS
                                </Typography>
                                <Typography variant="subtitle2" fontWeight={800} color="#0f172a">
                                    {custObj.name || "N/A"}
                                </Typography>
                                {custObj.phone && (
                                    <Typography variant="caption" color="text.secondary" display="block">
                                        Phone: {custObj.phone}
                                    </Typography>
                                )}
                                {custObj.address && (
                                    <Typography variant="caption" color="text.secondary" display="block">
                                        Addr: {custObj.address}
                                    </Typography>
                                )}
                            </Grid>
                            <Grid size={{ xs: 12, sm: 6 }}>
                                <Typography variant="caption" color="text.secondary" fontWeight={600} display="block">
                                    ORDER DATES & BRANCH
                                </Typography>
                                <Typography variant="body2" fontWeight={700} color="#15803d" sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
                                    <Store size={14} />
                                    {payBooking.branch?.name || (branches.find(b => b.id === payBooking.branchId)?.name) || (branches[0]?.name) || "Main Branch - Dinga"}
                                </Typography>
                                <Typography variant="caption" color="text.secondary" display="block">
                                    Type: {payBooking.bookingType || "STITCHING"}
                                </Typography>
                                <Typography variant="caption" color="text.secondary" display="block">
                                    Booking Date: {payBooking.bookingDate ? new Date(payBooking.bookingDate).toLocaleDateString('en-GB') : "N/A"}
                                </Typography>
                                <Typography variant="caption" color="text.secondary" display="block">
                                    Delivery Date: {payBooking.deliveryDate ? new Date(payBooking.deliveryDate).toLocaleDateString('en-GB') : "N/A"}
                                </Typography>
                            </Grid>
                        </Grid>
                    </Box>

                    {/* TAB 0: RECEIVE BILL PAYMENT */}
                    {payDialogTab === 0 ? (
                        <>
                            {/* Prominent Overall Balance & Selected Bookings Due Banner */}
                            <Box sx={{
                                bgcolor: '#f0fdf4',
                                border: '1.5px solid #86efac',
                                borderRadius: 2.5,
                                p: 2,
                                mb: 2.5,
                                boxShadow: '0 2px 6px rgba(16, 185, 129, 0.08)'
                            }}>
                                <Grid container spacing={2} alignItems="center">
                                    <Grid size={{ xs: 12, sm: 6 }}>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                                            <Typography variant="caption" sx={{ fontWeight: 800, color: '#166534', letterSpacing: 0.5, textTransform: 'uppercase' }}>
                                                💳 Overall Customer Balance
                                            </Typography>
                                            <Chip
                                                size="small"
                                                label={custTotalDueBefore > 0 ? "Pending Due" : custTotalDueBefore < 0 ? "Advance Credit" : "Nil / Cleared"}
                                                sx={{
                                                    height: 20,
                                                    fontSize: '0.65rem',
                                                    fontWeight: 800,
                                                    bgcolor: custTotalDueBefore > 0 ? '#fee2e2' : '#dcfce7',
                                                    color: custTotalDueBefore > 0 ? '#b91c1c' : '#15803d',
                                                }}
                                            />
                                        </Box>
                                        <Typography variant="h5" sx={{ fontWeight: 900, color: custTotalDueBefore > 0 ? '#dc2626' : '#16a34a', lineHeight: 1.2 }}>
                                            {loadingPayCustomer ? <CircularProgress size={20} /> : `Rs. ${formatMoney(custTotalDueBefore)}`}
                                        </Typography>
                                        <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 0.5 }}>
                                            Total account ledger balance across all bookings & orders
                                        </Typography>
                                    </Grid>
                                    <Grid size={{ xs: 12, sm: 6 }} sx={{ borderLeft: { xs: 'none', sm: '1px dashed #bbf7d0' }, pl: { xs: 0, sm: 2 } }}>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                                            <Typography variant="caption" sx={{ fontWeight: 800, color: '#1e3a8a', letterSpacing: 0.5, textTransform: 'uppercase' }}>
                                                📋 {selectedBookingsList.length > 1 ? `Total Selected (${selectedBookingsList.length}) Due` : "This Booking Remaining"}
                                            </Typography>
                                            <Chip
                                                size="small"
                                                label={selectedBookingsList.length > 1 ? `${selectedBookingsList.length} Bookings Selected` : (currentRemaining > 0 ? "Booking Due" : "Cleared")}
                                                sx={{
                                                    height: 20,
                                                    fontSize: '0.65rem',
                                                    fontWeight: 800,
                                                    bgcolor: (selectedBookingsList.length > 1 ? totalSelectedDue : currentRemaining) > 0 ? '#fef3c7' : '#dcfce7',
                                                    color: (selectedBookingsList.length > 1 ? totalSelectedDue : currentRemaining) > 0 ? '#92400e' : '#15803d',
                                                }}
                                            />
                                        </Box>
                                        <Typography variant="h5" sx={{ fontWeight: 900, color: (selectedBookingsList.length > 1 ? totalSelectedDue : currentRemaining) > 0 ? '#b45309' : '#16a34a', lineHeight: 1.2 }}>
                                            Rs. {formatMoney((selectedBookingsList.length > 1 ? totalSelectedDue : currentRemaining))}
                                        </Typography>
                                        <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 0.5 }}>
                                            {selectedBookingsList.length > 1 
                                                ? `Combined remaining balance for ${selectedBookingsList.length} selected bookings`
                                                : `Balance remaining specifically for Booking #${payBooking.bookingNumber || payBooking.id}`}
                                        </Typography>
                                    </Grid>
                                </Grid>
                            </Box>

                            {/* All Open / Unpaid Bookings for this Customer with Multi-Select Checkboxes */}
                            <Box sx={{
                                bgcolor: '#f8fafc',
                                border: '1.5px solid #cbd5e1',
                                borderRadius: 2.5,
                                p: 2,
                                mb: 2.5
                            }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                                        <Box sx={{ p: 0.6, bgcolor: '#e0e7ff', borderRadius: 1.5, display: 'flex', color: '#4338ca' }}>
                                            <ReceiptText size={16} />
                                        </Box>
                                        <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#1e293b' }}>
                                            Customer&apos;s Open Unpaid Bookings
                                        </Typography>
                                        <Chip
                                            size="small"
                                            label={loadingOpenBookings ? "Loading..." : `${payCustomerOpenBookings.length} Unpaid`}
                                            sx={{
                                                height: 20,
                                                fontSize: '0.68rem',
                                                fontWeight: 800,
                                                bgcolor: payCustomerOpenBookings.length > 0 ? '#fee2e2' : '#dcfce7',
                                                color: payCustomerOpenBookings.length > 0 ? '#b91c1c' : '#15803d'
                                            }}
                                        />
                                        {payCustomerOpenBookings.length > 1 && (
                                            <Chip
                                                size="small"
                                                label={`${selectedBookingIds.length} Selected`}
                                                sx={{
                                                    height: 20,
                                                    fontSize: '0.68rem',
                                                    fontWeight: 800,
                                                    bgcolor: '#dbeafe',
                                                    color: '#1d4ed8'
                                                }}
                                            />
                                        )}
                                    </Box>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                                        {payCustomerOpenBookings.length > 0 && (
                                            <Typography variant="caption" sx={{ fontWeight: 800, color: '#b45309' }}>
                                                Total Selected Due: Rs. {formatMoney(totalSelectedDue)} (All Unpaid: Rs. {formatMoney(payCustomerOpenBookings.reduce((sum, b) => sum + (parseFloat(b.remainingAmount || 0)), 0))})
                                            </Typography>
                                        )}
                                        {payCustomerOpenBookings.length > 1 && (
                                            <Button
                                                size="small"
                                                variant={selectedBookingIds.length === payCustomerOpenBookings.length ? "outlined" : "contained"}
                                                color="primary"
                                                onClick={handleToggleSelectAllBookings}
                                                sx={{ textTransform: 'none', py: 0.2, px: 1.2, fontSize: '0.72rem', fontWeight: 800, borderRadius: 1.5 }}
                                            >
                                                {selectedBookingIds.length === payCustomerOpenBookings.length ? "Deselect Others" : "Select All Bookings"}
                                            </Button>
                                        )}
                                    </Box>
                                </Box>

                                {loadingOpenBookings ? (
                                    <Box sx={{ py: 2, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 1 }}>
                                        <CircularProgress size={18} />
                                        <Typography variant="caption" color="text.secondary">Loading open unpaid bookings...</Typography>
                                    </Box>
                                ) : payCustomerOpenBookings.length === 0 ? (
                                    <Typography variant="body2" color="text.secondary" sx={{ py: 0.5, fontStyle: 'italic', fontSize: '0.8rem' }}>
                                        No other open unpaid bookings found for this customer.
                                    </Typography>
                                ) : (
                                    <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, maxHeight: 250, bgcolor: 'white' }}>
                                        <Table size="small" stickyHeader>
                                            <TableHead>
                                                <TableRow sx={{ '& th': { bgcolor: '#f1f5f9', fontWeight: 700, fontSize: '0.72rem', color: '#475569' } }}>
                                                    <TableCell padding="checkbox" sx={{ bgcolor: '#f1f5f9', pl: 1 }}>
                                                        <Checkbox
                                                            size="small"
                                                            indeterminate={selectedBookingIds.length > 0 && selectedBookingIds.length < payCustomerOpenBookings.length}
                                                            checked={payCustomerOpenBookings.length > 0 && selectedBookingIds.length === payCustomerOpenBookings.length}
                                                            onChange={handleToggleSelectAllBookings}
                                                            sx={{ p: 0.5 }}
                                                        />
                                                    </TableCell>
                                                    <TableCell>Booking #</TableCell>
                                                    <TableCell>Booking Date</TableCell>
                                                    <TableCell>Delivery Date</TableCell>
                                                    <TableCell align="right">Total Bill</TableCell>
                                                    <TableCell align="right">Advance Paid</TableCell>
                                                    <TableCell align="right">Remaining Due</TableCell>
                                                    <TableCell align="center">Paying Now (Allocated)</TableCell>
                                                    <TableCell align="center">Action</TableCell>
                                                </TableRow>
                                            </TableHead>
                                            <TableBody>
                                                {payCustomerOpenBookings.map((b) => {
                                                    const isSelected = selectedBookingIds.includes(b.id);
                                                    const isPrimary = b.id === payBooking.id;
                                                    const remDue = parseFloat(b.remainingAmount || 0);
                                                    const totAmt = parseFloat(b.totalAmount || 0);
                                                    const advAmt = parseFloat(b.advanceAmount || 0);
                                                    const alloc = dynamicAllocMap[b.id];

                                                    return (
                                                        <TableRow 
                                                            key={b.id}
                                                            hover
                                                            onClick={() => handleToggleBookingSelect(b.id)}
                                                            sx={{ 
                                                                cursor: 'pointer',
                                                                bgcolor: isSelected ? (isPrimary ? '#eff6ff !important' : '#f8fafc !important') : 'inherit',
                                                                '&:hover': { bgcolor: isSelected ? '#dbeafe !important' : '#f1f5f9' },
                                                                transition: 'background-color 0.15s'
                                                            }}
                                                        >
                                                            <TableCell padding="checkbox" sx={{ pl: 1 }} onClick={(e) => e.stopPropagation()}>
                                                                <Checkbox
                                                                    size="small"
                                                                    checked={isSelected}
                                                                    onChange={() => handleToggleBookingSelect(b.id)}
                                                                    sx={{ p: 0.5 }}
                                                                />
                                                            </TableCell>
                                                            <TableCell sx={{ fontSize: '0.8rem', py: 0.8 }}>
                                                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
                                                                    <Typography variant="body2" sx={{ fontWeight: 800, color: isSelected ? '#1d4ed8' : '#0f172a', fontSize: '0.8rem' }}>
                                                                        #{b.bookingNumber || b.id}
                                                                    </Typography>
                                                                    {isPrimary && (
                                                                        <Chip 
                                                                            label="Primary" 
                                                                            size="small" 
                                                                            sx={{ height: 16, fontSize: '0.6rem', fontWeight: 800, bgcolor: '#dbeafe', color: '#1e40af' }} 
                                                                        />
                                                                    )}
                                                                    {b.bookingType && (
                                                                        <Chip 
                                                                            label={b.bookingType} 
                                                                            size="small" 
                                                                            sx={{ height: 16, fontSize: '0.6rem', fontWeight: 700, bgcolor: '#f1f5f9' }} 
                                                                        />
                                                                    )}
                                                                </Box>
                                                            </TableCell>
                                                            <TableCell sx={{ fontSize: '0.75rem', py: 0.8, color: '#64748b' }}>
                                                                {b.bookingDate ? new Date(b.bookingDate).toLocaleDateString('en-GB') : "—"}
                                                            </TableCell>
                                                            <TableCell sx={{ fontSize: '0.75rem', py: 0.8, color: '#64748b' }}>
                                                                {b.deliveryDate ? new Date(b.deliveryDate).toLocaleDateString('en-GB') : "—"}
                                                            </TableCell>
                                                            <TableCell align="right" sx={{ fontSize: '0.8rem', py: 0.8, fontWeight: 600 }}>
                                                                Rs. {formatMoney(totAmt)}
                                                            </TableCell>
                                                            <TableCell align="right" sx={{ fontSize: '0.8rem', py: 0.8, color: '#15803d', fontWeight: 600 }}>
                                                                Rs. {formatMoney(advAmt)}
                                                            </TableCell>
                                                            <TableCell align="right" sx={{ fontSize: '0.82rem', py: 0.8, fontWeight: 900, color: remDue > 0 ? '#b91c1c' : '#15803d' }}>
                                                                Rs. {formatMoney(remDue)}
                                                            </TableCell>
                                                            <TableCell align="center" sx={{ py: 0.6 }} onClick={(e) => e.stopPropagation()}>
                                                                {isSelected && alloc ? (
                                                                    alloc.willClear ? (
                                                                        <Chip 
                                                                            size="small"
                                                                            label={`✓ Rs. ${formatMoney(alloc.pay)} (Clears Bill)`}
                                                                            sx={{ 
                                                                                height: 22, 
                                                                                fontSize: '0.68rem', 
                                                                                fontWeight: 800, 
                                                                                bgcolor: '#dcfce7', 
                                                                                color: '#15803d',
                                                                                border: '1px solid #86efac'
                                                                            }} 
                                                                        />
                                                                    ) : alloc.pay > 0 ? (
                                                                        <Chip 
                                                                            size="small"
                                                                            label={`Rs. ${formatMoney(alloc.pay)} (Rem: Rs. ${formatMoney(alloc.newRemaining)})`}
                                                                            sx={{ 
                                                                                height: 22, 
                                                                                fontSize: '0.68rem', 
                                                                                fontWeight: 800, 
                                                                                bgcolor: '#fef3c7', 
                                                                                color: '#92400e',
                                                                                border: '1px solid #fde68a'
                                                                            }} 
                                                                        />
                                                                    ) : (
                                                                        <Chip 
                                                                            size="small"
                                                                            label="Rs. 0 (Not paid)"
                                                                            sx={{ height: 22, fontSize: '0.68rem', fontWeight: 600, bgcolor: '#f1f5f9', color: '#64748b' }} 
                                                                        />
                                                                    )
                                                                ) : (
                                                                    <Typography variant="caption" sx={{ color: '#94a3b8', fontStyle: 'italic', fontSize: '0.72rem' }}>
                                                                        Excluded
                                                                    </Typography>
                                                                )}
                                                            </TableCell>
                                                            <TableCell align="center" sx={{ py: 0.6 }} onClick={(e) => e.stopPropagation()}>
                                                                {isSelected ? (
                                                                    <Button
                                                                        size="small"
                                                                        variant="outlined"
                                                                        color="secondary"
                                                                        onClick={() => handleSelectOnlyBooking(b)}
                                                                        sx={{
                                                                            borderRadius: 1.5,
                                                                            textTransform: 'none',
                                                                            py: 0.2,
                                                                            px: 1,
                                                                            fontSize: '0.68rem',
                                                                            fontWeight: 700
                                                                        }}
                                                                    >
                                                                        Only This
                                                                    </Button>
                                                                ) : (
                                                                    <Button
                                                                        size="small"
                                                                        variant="contained"
                                                                        onClick={() => handleToggleBookingSelect(b.id)}
                                                                        sx={{
                                                                            borderRadius: 1.5,
                                                                            textTransform: 'none',
                                                                            py: 0.2,
                                                                            px: 1,
                                                                            fontSize: '0.68rem',
                                                                            fontWeight: 800,
                                                                            bgcolor: '#2563eb',
                                                                            '&:hover': { bgcolor: '#1d4ed8' }
                                                                        }}
                                                                    >
                                                                        + Include
                                                                    </Button>
                                                                )}
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                })}
                                            </TableBody>
                                        </Table>
                                    </TableContainer>
                                )}
                            </Box>

                            {/* Booking Tabs for Item Delivery (if multiple bookings selected) */}
                            {selectedBookingsList.length > 1 && (
                                <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 2, bgcolor: '#f1f5f9', p: 0.5, borderRadius: 2 }}>
                                    <Tabs
                                        value={currentItemBooking.id}
                                        onChange={(e, val) => setActiveItemBookingId(val)}
                                        variant="scrollable"
                                        scrollButtons="auto"
                                        sx={{ minHeight: 36, '& .MuiTab-root': { minHeight: 36, py: 0.5, fontWeight: 700, fontSize: '0.78rem' } }}
                                    >
                                        {selectedBookingsList.map(b => (
                                            <Tab
                                                key={b.id}
                                                value={b.id}
                                                label={`Booking #${b.bookingNumber || b.id} (${(b.items || []).length} items)`}
                                            />
                                        ))}
                                    </Tabs>
                                </Box>
                            )}

                            {/* Suit Quantity Tracking & Delivery Section for currentItemBooking */}
                            {(() => {
                                const stitchingItems = (currentItemBooking.items || []).filter(i => !i.productId);
                                if (stitchingItems.length === 0) return null;

                                const totalSuitQty = stitchingItems.reduce((sum, i) => sum + activeSuitQuantity(i), 0);
                                const alreadyDeliveredQty = stitchingItems
                                    .filter(i => i.itemStatus === "DELIVERED")
                                    .reduce((sum, i) => sum + activeSuitQuantity(i), 0);

                                const deliverNowTotal = stitchingItems.reduce((sum, i) => {
                                    if (i.itemStatus === "DELIVERED") return sum;
                                    const inputVal = payDeliverQuantities[i.id];
                                    const val = inputVal !== undefined ? parseFloat(inputVal) || 0 : activeSuitQuantity(i);
                                    return sum + Math.min(val, activeSuitQuantity(i));
                                }, 0);

                                const totalDeliveredLive = alreadyDeliveredQty;
                                const remainingSuitQty = Math.max(0, totalSuitQty - alreadyDeliveredQty);
                                const isBookingClosed = totalSuitQty > 0 && remainingSuitQty === 0;

                                return (
                                    <Box sx={{ bgcolor: isBookingClosed ? '#f0fdf4' : '#f8fafc', p: 2, borderRadius: 2.5, border: '1px solid', borderColor: isBookingClosed ? '#bbf7d0' : '#e2e8f0', mb: 2.5 }}>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.2 }}>
                                            <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                                SUIT QUANTITY TRACKING — BOOKING #{currentItemBooking.bookingNumber || currentItemBooking.id}
                                            </Typography>
                                            {isBookingClosed ? (
                                                <Chip label="BOOKING CLOSED" size="small" sx={{ fontWeight: 800, bgcolor: '#16a34a', color: 'white', fontSize: '0.72rem' }} />
                                            ) : (
                                                <Chip label={`${remainingSuitQty} Suit${remainingSuitQty !== 1 ? 's' : ''} Pending`} size="small" sx={{ fontWeight: 700, bgcolor: '#fef3c7', color: '#92400e', fontSize: '0.72rem' }} />
                                            )}
                                        </Box>
                                        <Grid container spacing={1.5}>
                                            <Grid size={{ xs: 4 }}>
                                                <Card variant="outlined" sx={{ p: 1, textAlign: 'center', bgcolor: 'white', borderRadius: 2 }}>
                                                    <Typography variant="caption" color="text.secondary" fontWeight={600} display="block" fontSize="0.65rem">TOTAL SUITS</Typography>
                                                    <Typography variant="body2" fontWeight={800} color="#1e293b">{totalSuitQty}</Typography>
                                                </Card>
                                            </Grid>
                                            <Grid size={{ xs: 4 }}>
                                                <Card variant="outlined" sx={{ p: 1, textAlign: 'center', bgcolor: 'white', borderRadius: 2, borderColor: '#bbf7d0' }}>
                                                    <Typography variant="caption" color="success.main" fontWeight={600} display="block" fontSize="0.65rem">DELIVERED QTY</Typography>
                                                    <Typography variant="body2" fontWeight={800} color="#15803d">{totalDeliveredLive}</Typography>
                                                </Card>
                                            </Grid>
                                            <Grid size={{ xs: 4 }}>
                                                <Card variant="outlined" sx={{ p: 1, textAlign: 'center', bgcolor: 'white', borderRadius: 2, borderColor: remainingSuitQty > 0 ? '#fde68a' : '#bbf7d0' }}>
                                                    <Typography variant="caption" color={remainingSuitQty > 0 ? "warning.dark" : "success.main"} fontWeight={600} display="block" fontSize="0.65rem">REMAINING QTY</Typography>
                                                    <Typography variant="body2" fontWeight={800} color={remainingSuitQty > 0 ? "#b45309" : "#15803d"}>{remainingSuitQty}</Typography>
                                                </Card>
                                            </Grid>
                                        </Grid>
                                    </Box>
                                );
                            })()}

                            {/* Items Summary Table for currentItemBooking */}
                            {(currentItemBooking.items || []).length > 0 && (
                                <Box sx={{ mb: 2.5 }}>
                                    <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ mb: 1, display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                        Booking Items ({currentItemBooking.items.length}) for #{currentItemBooking.bookingNumber || currentItemBooking.id} — <span style={{ color: '#3b82f6', textTransform: 'none' }}>Set Delivered Qty below</span>
                                    </Typography>
                                    <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, maxHeight: 180 }}>
                                        <Table size="small" stickyHeader>
                                            <TableHead>
                                                <TableRow sx={{ '& th': { bgcolor: '#f1f5f9', fontWeight: 700, fontSize: '0.75rem' } }}>
                                                    <TableCell>Item Description</TableCell>
                                                    <TableCell align="center">Total Qty</TableCell>
                                                    <TableCell align="center" sx={{ color: '#059669' }}>Deliver Now</TableCell>
                                                    <TableCell align="center" sx={{ color: '#b45309' }}>Rem. Qty</TableCell>
                                                    <TableCell align="right">Unit Price</TableCell>
                                                    <TableCell align="right">Total</TableCell>
                                                </TableRow>
                                            </TableHead>
                                            <TableBody>
                                                {currentItemBooking.items.map((item, idx) => {
                                                    const itemName = item.productId 
                                                        ? (item.product?.name || "Product Item")
                                                        : `${item.stitchingType || "Suit"} Stitching`;
                                                    const itemQty = activeSuitQuantity(item);
                                                    const returnedQty = Number(item.returnedQuantity || 0);
                                                    const fullyReturned = returnedQty > 0 && itemQty === 0;
                                                    const isDelivered = item.itemStatus === "DELIVERED";
                                                    // In Payment tab, Deliver Now defaults to item quantity for undelivered items
                                                    const deliverNowVal = isDelivered ? 0 : (payDeliverQuantities[item.id] !== undefined ? payDeliverQuantities[item.id] : itemQty);
                                                    const remainingVal = Math.max(0, itemQty - (isDelivered ? itemQty : (parseFloat(deliverNowVal) || 0)));

                                                    return (
                                                        <TableRow key={item.id || idx}>
                                                            <TableCell sx={{ fontSize: '0.8rem', py: 0.8 }}>
                                                                {itemName}
                                                                {returnedQty > 0 && (
                                                                    <Chip
                                                                        label={`${item.productId ? "RETURNED" : "CANCELLED"}: ${returnedQty}`}
                                                                        size="small"
                                                                        sx={{
                                                                            ml: 1,
                                                                            bgcolor: "#fee2e2",
                                                                            color: "#b91c1c",
                                                                            fontWeight: 700
                                                                        }}
                                                                    />
                                                                )}
                                                                {isDelivered && !fullyReturned && <Chip label="DELIVERED" size="small" sx={{ ml: 1, height: 16, fontSize: '0.6rem', bgcolor: '#dcfce7', color: '#15803d', fontWeight: 700 }} />}
                                                            </TableCell>
                                                            <TableCell align="center" sx={{ fontSize: '0.8rem', py: 0.8, fontWeight: 700 }}>{itemQty}</TableCell>
                                                            <TableCell align="center" sx={{ py: 0.5 }}>
                                                                {(isDelivered || fullyReturned) ? (
                                                                    <Typography variant="body2" color="text.secondary" fontWeight={700}>0</Typography>
                                                                ) : (
                                                                    <TextField
                                                                        type="number"
                                                                        size="small"
                                                                        value={deliverNowVal}
                                                                        onChange={(e) => {
                                                                            const v = Math.min(itemQty, Math.max(0, parseFloat(e.target.value) || 0));
                                                                            setPayDeliverQuantities(prev => ({ ...prev, [item.id]: v }));
                                                                        }}
                                                                        inputProps={{ min: 0, max: itemQty, style: { textAlign: 'center', padding: '2px 4px', fontSize: '0.8rem', fontWeight: 700 } }}
                                                                        sx={{ width: 65 }}
                                                                    />
                                                                )}
                                                            </TableCell>
                                                            <TableCell align="center" sx={{ fontSize: '0.8rem', py: 0.8, fontWeight: 700, color: remainingVal > 0 ? '#b45309' : '#15803d' }}>
                                                                {remainingVal}
                                                            </TableCell>
                                                            <TableCell align="right" sx={{ fontSize: '0.8rem', py: 0.8 }}>Rs. {formatMoney(parseFloat(item.unitPrice || 0))}</TableCell>
                                                            <TableCell align="right" sx={{
                                                                fontSize: '0.8rem',
                                                                py: 0.8,
                                                                fontWeight: 700,
                                                                color: fullyReturned ? "error.main" : "inherit",
                                                                textDecoration: fullyReturned ? "line-through" : "none"
                                                            }}>
                                                                Rs. {formatMoney(parseFloat(item.totalPrice || 0))}
                                                                {returnedQty > 0 && !fullyReturned && (
                                                                    <Typography fontSize={11} color="text.secondary">
                                                                        Original value
                                                                    </Typography>
                                                                )}
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                })}
                                            </TableBody>
                                        </Table>
                                    </TableContainer>
                                </Box>
                            )}

                            {/* Quick Payment Fill Buttons */}
                            <Box sx={{ display: 'flex', gap: 1, mb: 2, flexWrap: 'wrap', alignItems: 'center' }}>
                                <Typography variant="caption" sx={{ fontWeight: 800, color: 'text.secondary', mr: 0.5, letterSpacing: 0.5 }}>
                                    QUICK FILL:
                                </Typography>
                                {totalSelectedDue > 0 && (
                                    <Button
                                        size="small"
                                        variant="contained"
                                        color="primary"
                                        onClick={() => setPayReceived(totalSelectedDue.toString())}
                                        startIcon={<CreditCard size={14} />}
                                        sx={{ borderRadius: 2, textTransform: 'none', fontSize: '0.78rem', fontWeight: 800, py: 0.5, px: 2, bgcolor: '#2563eb', '&:hover': { bgcolor: '#1d4ed8' } }}
                                    >
                                        Pay All Selected ({selectedBookingsList.length}) (Rs. {formatMoney(totalSelectedDue)})
                                    </Button>
                                )}
                                {custTotalDueBefore > 0 && custTotalDueBefore !== totalSelectedDue && (
                                    <Button
                                        size="small"
                                        variant="contained"
                                        color="success"
                                        onClick={() => setPayReceived(custTotalDueBefore.toString())}
                                        startIcon={<CreditCard size={14} />}
                                        sx={{ borderRadius: 2, textTransform: 'none', fontSize: '0.78rem', fontWeight: 800, py: 0.5, px: 2, bgcolor: '#059669', '&:hover': { bgcolor: '#047857' } }}
                                    >
                                        Pay Full Customer Balance (Rs. {formatMoney(custTotalDueBefore)})
                                    </Button>
                                )}
                                {selectedBookingsList.length > 1 && (
                                    <Button
                                        size="small"
                                        variant="outlined"
                                        color="inherit"
                                        onClick={() => setPayReceived(currentRemaining.toString())}
                                        sx={{ borderRadius: 2, textTransform: 'none', fontSize: '0.78rem', fontWeight: 700, py: 0.5, px: 2 }}
                                    >
                                        Pay Primary Booking Due (Rs. {formatMoney(currentRemaining)})
                                    </Button>
                                )}
                            </Box>

                            {/* Amount Entry & Additional Discount Inputs */}
                            <Grid container spacing={2} sx={{ mb: 2.5 }}>
                                <Grid size={{ xs: 12, sm: 6 }}>
                                    <TextField
                                        fullWidth
                                        label={`Payment Amount Received (Selected Due: Rs. ${formatMoney(totalSelectedDue)})`}
                                        type="number"
                                        size="small"
                                        value={payReceived}
                                        onChange={(e) => { if (!wholeBooking(payBooking?.id) || wholeInput(e.target.value)) setPayReceived(e.target.value); }}
                                        helperText={`Selected ${selectedBookingsList.length} booking(s) due: Rs. ${formatMoney(totalSelectedDue)} | Customer full balance: Rs. ${formatMoney(custTotalDueBefore)}`}
                                        InputProps={{
                                            startAdornment: <InputAdornment position="start"><Typography fontWeight={700} color="primary">Rs.</Typography></InputAdornment>
                                        }}
                                        sx={{
                                            '& .MuiOutlinedInput-root': {
                                                borderRadius: 2.5,
                                                fontWeight: 800,
                                                fontSize: '1.05rem',
                                                bgcolor: 'white',
                                                '& fieldset': { borderColor: '#3b82f6', borderWidth: 2 }
                                            }
                                        }}
                                    />
                                </Grid>
                                <Grid size={{ xs: 12, sm: 6 }}>
                                    <TextField
                                        fullWidth
                                        label="Additional Discount"
                                        type="number"
                                        size="small"
                                        value={payDiscount}
                                        onChange={(e) => { if (!wholeBooking(payBooking?.id) || wholeInput(e.target.value)) setPayDiscount(e.target.value); }}
                                        InputProps={{
                                            startAdornment: <InputAdornment position="start"><Typography fontWeight={700} color="secondary">Rs.</Typography></InputAdornment>
                                        }}
                                        sx={{
                                            '& .MuiOutlinedInput-root': {
                                                borderRadius: 2.5,
                                                fontWeight: 800,
                                                fontSize: '1.05rem',
                                                bgcolor: 'white',
                                                '& fieldset': { borderColor: '#ec4899', borderWidth: 2 }
                                            }
                                        }}
                                    />
                                </Grid>
                            </Grid>

                            {/* Payment Account / Method Selection */}
                            {banks && banks.length > 0 && (
                                <Grid container spacing={2} sx={{ mb: 2.5 }}>
                                    <Grid size={{ xs: 12, sm: payPaymentMethod === 'BANK' ? 6 : 12 }}>
                                        <TextField
                                            select
                                            fullWidth
                                            size="small"
                                            label="Payment Receiving Account"
                                            value={payPaymentMethod}
                                            onChange={(e) => setPayPaymentMethod(e.target.value)}
                                            sx={{
                                                '& .MuiOutlinedInput-root': {
                                                    borderRadius: 2,
                                                    fontWeight: 700,
                                                    bgcolor: 'white'
                                                }
                                            }}
                                        >
                                            <MenuItem value="CASH">💵 Cash Account (Drawer)</MenuItem>
                                            <MenuItem value="BANK">🏦 Bank Account</MenuItem>
                                        </TextField>
                                    </Grid>
                                    {payPaymentMethod === 'BANK' && (
                                        <Grid size={{ xs: 12, sm: 6 }}>
                                            <TextField
                                                select
                                                fullWidth
                                                size="small"
                                                label="Select Bank"
                                                value={payBankId}
                                                onChange={(e) => setPayBankId(e.target.value)}
                                                sx={{
                                                    '& .MuiOutlinedInput-root': {
                                                        borderRadius: 2,
                                                        fontWeight: 700,
                                                        bgcolor: 'white'
                                                    }
                                                }}
                                            >
                                                {banks.map((b) => (
                                                    <MenuItem key={b.id} value={String(b.id)}>
                                                        {b.name} {b.accountNumber ? `(${b.accountNumber})` : ''}
                                                    </MenuItem>
                                                ))}
                                            </TextField>
                                        </Grid>
                                    )}
                                </Grid>
                            )}

                            {/* Booking Financial Breakdown Cards */}
                            <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ mb: 1, display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                Selected Bookings Financial Breakdown ({selectedBookingsList.length} Selected)
                            </Typography>
                            <Grid container spacing={1} sx={{ mb: 2 }}>
                                <Grid size={{ xs: 6, sm: 2 }}>
                                    <Card variant="outlined" sx={{ p: 1.25, textAlign: 'center', bgcolor: '#f8fafc', borderRadius: 2 }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={600} display="block" fontSize="0.65rem">TOTAL BILL</Typography>
                                        <Typography variant="body2" fontWeight={800} color="#0f172a" fontSize="0.82rem">
                                            Rs. {formatMoney(totalSelectedBill)}
                                        </Typography>
                                    </Card>
                                </Grid>
                                <Grid size={{ xs: 6, sm: 2 }}>
                                    <Card variant="outlined" sx={{ p: 1.25, textAlign: 'center', bgcolor: '#f0fdf4', borderRadius: 2, borderColor: '#bbf7d0' }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={600} display="block" fontSize="0.65rem">ALREADY PAID</Typography>
                                        <Typography variant="body2" fontWeight={800} color="#15803d" fontSize="0.82rem">
                                            Rs. {formatMoney(totalSelectedAdvance)}
                                        </Typography>
                                    </Card>
                                </Grid>
                                <Grid size={{ xs: 6, sm: 2 }}>
                                    <Card variant="outlined" sx={{ p: 1.25, textAlign: 'center', bgcolor: '#fdf2f8', borderRadius: 2, borderColor: '#fbcfe8' }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={600} display="block" fontSize="0.65rem">ADD. DISCOUNT</Typography>
                                        <Typography variant="body2" fontWeight={800} color="#be185d" fontSize="0.82rem">
                                            Rs. {formatMoney(discountAmount)}
                                        </Typography>
                                    </Card>
                                </Grid>
                                <Grid size={{ xs: 6, sm: 2 }}>
                                    <Card variant="outlined" sx={{ p: 1.25, textAlign: 'center', bgcolor: '#eff6ff', borderRadius: 2, borderColor: '#bfdbfe' }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={600} display="block" fontSize="0.65rem">NOW PAYING</Typography>
                                        <Typography variant="body2" fontWeight={800} color="#1d4ed8" fontSize="0.82rem">
                                            Rs. {formatMoney(payAmount)}
                                        </Typography>
                                    </Card>
                                </Grid>
                                <Grid size={{ xs: 6, sm: 2 }}>
                                    <Card variant="outlined" sx={{ p: 1.25, textAlign: 'center', bgcolor: totalSelectedRemainingAfter > 0 ? '#fef2f2' : '#f0fdf4', borderRadius: 2, borderColor: totalSelectedRemainingAfter > 0 ? '#fecaca' : '#bbf7d0' }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={600} display="block" fontSize="0.65rem">SELECTED REM.</Typography>
                                        <Typography variant="body1" fontSize={16} fontWeight={800} color={totalSelectedRemainingAfter > 0 ? '#b91c1c' : '#15803d'} >
                                            Rs. {formatMoney(totalSelectedRemainingAfter)}
                                        </Typography>
                                    </Card>
                                </Grid>
                                <Grid size={{ xs: 12, sm: 2 }}>
                                    <Card variant="outlined" sx={{ p: 1.25, textAlign: 'center', bgcolor: custRemainingBalanceAfter > 0 ? '#fff7ed' : '#f0fdf4', borderRadius: 2, borderColor: custRemainingBalanceAfter > 0 ? '#fed7aa' : '#bbf7d0' }}>
                                        <Typography variant="caption" color="text.secondary" fontWeight={600} display="block" fontSize="0.65rem">OVERALL BALANCE</Typography>
                                        <Typography variant="body1" fontSize={16} fontWeight={800} color={custRemainingBalanceAfter > 0 ? '#c2410c' : '#15803d'} >
                                            Rs. {formatMoney(custRemainingBalanceAfter)}
                                        </Typography>
                                    </Card>
                                </Grid>
                            </Grid>

                            {/* Customer Account Balance Box */}
                            <Box sx={{ bgcolor: '#f0f9ff', p: 2, borderRadius: 2.5, border: '1px solid #bae6fd' }}>
                                <Grid container spacing={2} alignItems="center">
                                    <Grid size={{ xs: 12, sm: 4 }}>
                                        <Typography variant="caption" color="#0369a1" fontWeight={700} display="block" fontSize="0.7rem">
                                            OVERALL CUSTOMER BALANCE (BEFORE)
                                        </Typography>
                                        <Typography variant="subtitle1" fontSize={18} fontWeight={800} color="#0c4a6e">
                                            {loadingPayCustomer ? <CircularProgress size={16} sx={{ color: '#0369a1' }} /> : `Rs. ${formatMoney(custTotalDueBefore)}`}
                                        </Typography>
                                    </Grid>
                                    <Grid size={{ xs: 12, sm: 4 }}>
                                        <Typography variant="caption" color="#64748b" fontWeight={700} display="block" fontSize="0.7rem">
                                            SELECTED BOOKINGS REMAINING
                                        </Typography>
                                        <Typography variant="subtitle1" fontSize={18} fontWeight={800} color={totalSelectedRemainingAfter > 0 ? '#b91c1c' : '#047857'}>
                                            Rs. {formatMoney(totalSelectedRemainingAfter)}
                                        </Typography>
                                    </Grid>
                                    <Grid size={{ xs: 12, sm: 4 }}>
                                        <Typography variant="caption" color="#0369a1" fontWeight={700} display="block" fontSize="0.7rem">
                                            OVERALL CUSTOMER BALANCE (AFTER)
                                        </Typography>
                                        <Typography variant="subtitle1" fontSize={18} fontWeight={800} color={custRemainingBalanceAfter > 0 ? '#b91c1c' : '#047857'}>
                                            Rs. {formatMoney(custRemainingBalanceAfter)}
                                        </Typography>
                                    </Grid>
                                </Grid>
                            </Box>
                        </>
                    ) : (
                        /* TAB 1: TRANSFER TO OTHER ACCOUNT */
                        <>
                            {/* Prominent Transfer Overview Banner */}
                            <Box sx={{
                                bgcolor: '#eef2ff',
                                border: '1.5px solid #a5b4fc',
                                borderRadius: 2.5,
                                p: 2,
                                mb: 2.5,
                                boxShadow: '0 2px 6px rgba(99, 102, 241, 0.08)'
                            }}>
                                <Grid container spacing={2} alignItems="center">
                                    <Grid size={{ xs: 12, sm: 6 }}>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                                            <Typography variant="caption" sx={{ fontWeight: 800, color: '#3730a3', letterSpacing: 0.5, textTransform: 'uppercase' }}>
                                                👤 Source Account ({custObj.name || "Customer"})
                                            </Typography>
                                            <Chip
                                                size="small"
                                                label="Debt to Clear"
                                                sx={{
                                                    height: 20,
                                                    fontSize: '0.65rem',
                                                    fontWeight: 800,
                                                    bgcolor: '#dcfce7',
                                                    color: '#15803d',
                                                }}
                                            />
                                        </Box>
                                        <Typography variant="h5" sx={{ fontWeight: 900, color: '#1e1b4b', lineHeight: 1.2 }}>
                                            Rs. {formatMoney(custTotalDueBefore)}
                                        </Typography>
                                        <Typography variant="caption" sx={{ color: '#4338ca', display: 'block', mt: 0.5 }}>
                                            Current ledger debt balance of {custObj.name || "Customer"}
                                        </Typography>
                                    </Grid>
                                    <Grid size={{ xs: 12, sm: 6 }} sx={{ borderLeft: { xs: 'none', sm: '1px dashed #c7d2fe' }, pl: { xs: 0, sm: 2 } }}>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                                            <Typography variant="caption" sx={{ fontWeight: 800, color: '#4338ca', letterSpacing: 0.5, textTransform: 'uppercase' }}>
                                                📋 Booking Remaining Due to Transfer
                                            </Typography>
                                            <Chip
                                                size="small"
                                                label="Transfer Amount"
                                                sx={{
                                                    height: 20,
                                                    fontSize: '0.65rem',
                                                    fontWeight: 800,
                                                    bgcolor: '#ede9fe',
                                                    color: '#6d28d9',
                                                }}
                                            />
                                        </Box>
                                        <Typography variant="h5" sx={{ fontWeight: 900, color: '#4338ca', lineHeight: 1.2 }}>
                                            Rs. {formatMoney(totalSelectedDue)}
                                        </Typography>
                                        <Typography variant="caption" sx={{ color: '#64748b', display: 'block', mt: 0.5 }}>
                                            Balance of Booking #{payBooking.bookingNumber || payBooking.id}
                                        </Typography>
                                    </Grid>
                                </Grid>
                            </Box>

                            {/* Destination Target Account Selection */}
                            <Box sx={{
                                bgcolor: '#ffffff',
                                border: '1.5px solid #818cf8',
                                borderRadius: 2.5,
                                p: 2,
                                mb: 2.5
                            }}>
                                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5, flexWrap: 'wrap', gap: 1 }}>
                                    <Typography variant="caption" sx={{ fontWeight: 800, color: '#312e81', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                        Select Target Customer / Account to Transfer Balance To *
                                    </Typography>
                                    {transferTargetCustomer && (
                                        <Chip
                                            label={`Selected: ${transferTargetCustomer.name}${transferTargetCustomer.phone ? ` (${transferTargetCustomer.phone})` : ''}${transferTargetCustomer.measurementNo ? ` [M# ${transferTargetCustomer.measurementNo}]` : ''}`}
                                            size="small"
                                            onDelete={() => {
                                                setTransferTargetCustomer(null);
                                                setTransferSearchFilters({ name: "", fatherName: "", phone: "", address: "", measurementNo: "" });
                                                setShowTransferGrid(false);
                                            }}
                                            sx={{ bgcolor: '#4f46e5', color: 'white', fontWeight: 700 }}
                                        />
                                    )}
                                </Box>

                                {/* Target Customer Search Inputs in a single row */}
                                <Box sx={{ display: 'flex', gap: 1.5, flexDirection: { xs: 'column', lg: 'row' }, width: '100%', alignItems: 'center' }}>
                                    <Box sx={{ flex: 1.1, minWidth: 0, width: '100%' }}>
                                        <TextField
                                            fullWidth
                                            size="small"
                                            label="Name *"
                                            value={transferSearchFilters.name}
                                            onChange={(e) => handleTransferFilterChange("name", e.target.value)}
                                            sx={{
                                                '& .MuiOutlinedInput-root': {
                                                    borderRadius: 2,
                                                    bgcolor: 'white',
                                                    '& fieldset': { borderColor: '#c7d2fe' },
                                                    '&:hover fieldset': { borderColor: '#6366f1' },
                                                    '&.Mui-focused fieldset': { borderColor: '#4f46e5', borderWidth: 2 }
                                                }
                                            }}
                                        />
                                    </Box>
                                    <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
                                        <TextField
                                            fullWidth
                                            size="small"
                                            label="Father Name"
                                            value={transferSearchFilters.fatherName}
                                            onChange={(e) => handleTransferFilterChange("fatherName", e.target.value)}
                                            sx={{
                                                '& .MuiOutlinedInput-root': {
                                                    borderRadius: 2,
                                                    bgcolor: 'white',
                                                    '& fieldset': { borderColor: '#c7d2fe' },
                                                    '&:hover fieldset': { borderColor: '#6366f1' },
                                                    '&.Mui-focused fieldset': { borderColor: '#4f46e5', borderWidth: 2 }
                                                }
                                            }}
                                        />
                                    </Box>
                                    <Box sx={{ flex: 1.1, minWidth: 0, width: '100%' }}>
                                        <TextField
                                            fullWidth
                                            size="small"
                                            label="Phone Number"
                                            value={transferSearchFilters.phone}
                                            onChange={(e) => handleTransferFilterChange("phone", e.target.value)}
                                            sx={{
                                                '& .MuiOutlinedInput-root': {
                                                    borderRadius: 2,
                                                    bgcolor: 'white',
                                                    '& fieldset': { borderColor: '#c7d2fe' },
                                                    '&:hover fieldset': { borderColor: '#6366f1' },
                                                    '&.Mui-focused fieldset': { borderColor: '#4f46e5', borderWidth: 2 }
                                                }
                                            }}
                                        />
                                    </Box>
                                    <Box sx={{ flex: 1.6, minWidth: 0, width: '100%' }}>
                                        <TextField
                                            fullWidth
                                            size="small"
                                            label="Address"
                                            value={transferSearchFilters.address}
                                            onChange={(e) => handleTransferFilterChange("address", e.target.value)}
                                            sx={{
                                                '& .MuiOutlinedInput-root': {
                                                    borderRadius: 2,
                                                    bgcolor: 'white',
                                                    '& fieldset': { borderColor: '#c7d2fe' },
                                                    '&:hover fieldset': { borderColor: '#6366f1' },
                                                    '&.Mui-focused fieldset': { borderColor: '#4f46e5', borderWidth: 2 }
                                                }
                                            }}
                                        />
                                    </Box>
                                    <Box sx={{ flex: 0.8, minWidth: 0, width: '100%' }}>
                                        <TextField
                                            fullWidth
                                            size="small"
                                            label="Measurement No"
                                            value={transferSearchFilters.measurementNo}
                                            onChange={(e) => handleTransferFilterChange("measurementNo", e.target.value)}
                                            sx={{
                                                '& .MuiOutlinedInput-root': {
                                                    borderRadius: 2,
                                                    bgcolor: 'white',
                                                    '& fieldset': { borderColor: '#c7d2fe' },
                                                    '&:hover fieldset': { borderColor: '#6366f1' },
                                                    '&.Mui-focused fieldset': { borderColor: '#4f46e5', borderWidth: 2 }
                                                }
                                            }}
                                        />
                                    </Box>
                                </Box>

                                {/* Clickable Target Customer Search Results Grid */}
                                {showTransferGrid && hasActiveTransferSearch && filteredTransferCustomers.length > 0 && (
                                    <Card variant="outlined" sx={{ mt: 1.5, border: '1px solid #c7d2fe', borderRadius: 2, overflow: 'hidden', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}>
                                        <TableContainer sx={{ maxHeight: 220 }}>
                                            <Table size="small" stickyHeader>
                                                <TableHead>
                                                    <TableRow>
                                                        <TableCell sx={{ fontWeight: 700, backgroundColor: '#eef2ff', color: '#374151' }}>Name</TableCell>
                                                        <TableCell sx={{ fontWeight: 700, backgroundColor: '#eef2ff', color: '#374151' }}>Father Name</TableCell>
                                                        <TableCell sx={{ fontWeight: 700, backgroundColor: '#eef2ff', color: '#374151' }}>Phone Number</TableCell>
                                                        <TableCell sx={{ fontWeight: 700, backgroundColor: '#eef2ff', color: '#374151' }}>Address</TableCell>
                                                        <TableCell sx={{ fontWeight: 700, backgroundColor: '#eef2ff', color: '#374151' }}>Measurement No</TableCell>
                                                        <TableCell sx={{ fontWeight: 700, backgroundColor: '#eef2ff', color: '#374151', textAlign: 'right' }}>Current Balance</TableCell>
                                                    </TableRow>
                                                </TableHead>
                                                <TableBody>
                                                    {filteredTransferCustomers.map((cust) => {
                                                        const optBal = parseFloat(cust.balance || 0);
                                                        return (
                                                            <TableRow 
                                                                key={cust.id} 
                                                                hover 
                                                                onClick={() => handleSelectTransferTarget(cust)}
                                                                sx={{ 
                                                                    cursor: 'pointer',
                                                                    '&:hover': {
                                                                        backgroundColor: '#e0e7ff !important'
                                                                    }
                                                                }}
                                                            >
                                                                <TableCell sx={{ fontWeight: 700, color: '#1e1b4b' }}>{cust.name}</TableCell>
                                                                <TableCell color="text.secondary">{cust.fatherName || "—"}</TableCell>
                                                                <TableCell color="text.secondary">{cust.phone || "—"}</TableCell>
                                                                <TableCell color="text.secondary">{cust.address || "—"}</TableCell>
                                                                <TableCell sx={{ color: '#4338ca', fontWeight: 700 }}>{cust.measurementNo ? `M# ${cust.measurementNo}` : "—"}</TableCell>
                                                                <TableCell sx={{ textAlign: 'right', fontWeight: 800, color: optBal > 0 ? '#b91c1c' : '#15803d' }}>
                                                                    Rs. {formatMoney(optBal)}
                                                                </TableCell>
                                                            </TableRow>
                                                        );
                                                    })}
                                                </TableBody>
                                            </Table>
                                        </TableContainer>
                                    </Card>
                                )}

                                {showTransferGrid && hasActiveTransferSearch && filteredTransferCustomers.length === 0 && (
                                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1, fontStyle: 'italic' }}>
                                        No accounts found matching search filters.
                                    </Typography>
                                )}

                                {transferTargetCustomer && (
                                    <Card variant="outlined" sx={{ mt: 1.5, p: 1.5, bgcolor: '#f5f3ff', borderRadius: 2, borderColor: '#c4b5fd' }}>
                                        <Grid container spacing={1.5} alignItems="center">
                                            <Grid size={{ xs: 12, sm: 6 }}>
                                                <Typography variant="caption" color="#4c1d95" fontWeight={700} display="block">TARGET CUSTOMER DETAILS</Typography>
                                                <Typography variant="subtitle2" fontWeight={800} color="#1e1b4b">
                                                    {transferTargetCustomer.name}
                                                </Typography>
                                                <Typography variant="caption" color="text.secondary">
                                                    {transferTargetCustomer.phone || "No phone"} {transferTargetCustomer.measurementNo ? `| M# ${transferTargetCustomer.measurementNo}` : ""}
                                                </Typography>
                                            </Grid>
                                            <Grid size={{ xs: 6, sm: 3 }}>
                                                <Typography variant="caption" color="text.secondary" fontWeight={600} display="block">CURRENT BALANCE</Typography>
                                                <Typography variant="body1" fontSize={16} fontWeight={800} color={parseFloat(transferTargetCustomer.balance || 0) > 0 ? '#b91c1c' : '#15803d'}>
                                                    Rs. {formatMoney(parseFloat(transferTargetCustomer.balance || 0))}
                                                </Typography>
                                            </Grid>
                                            <Grid size={{ xs: 6, sm: 3 }}>
                                                <Typography variant="caption" color="#6d28d9" fontWeight={700} display="block">NEW BALANCE (AFTER)</Typography>
                                                <Typography variant="body1" fontSize={16} fontWeight={900} color="#6d28d9">
                                                    Rs. {formatMoney((parseFloat(transferTargetCustomer.balance || 0) + (parseFloat(transferAmount) || 0)))}
                                                </Typography>
                                            </Grid>
                                        </Grid>
                                    </Card>
                                )}
                            </Box>

                            {/* Transfer Amount & Remarks Section */}
                            <Box sx={{ bgcolor: '#f8fafc', p: 2, borderRadius: 2.5, border: '1.5px solid #cbd5e1', mb: 2.5 }}>
                                <Box sx={{ display: 'flex', gap: 1, mb: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
                                    <Typography variant="caption" sx={{ fontWeight: 800, color: 'text.secondary', mr: 0.5, letterSpacing: 0.5 }}>
                                        QUICK FILL:
                                    </Typography>
                                    <Button
                                        size="small"
                                        variant="contained"
                                        onClick={() => setTransferAmount(String(totalSelectedDue))}
                                        startIcon={<ArrowRightLeft size={14} />}
                                        sx={{ borderRadius: 2, textTransform: 'none', fontSize: '0.78rem', fontWeight: 800, py: 0.5, px: 2, bgcolor: '#6366f1', '&:hover': { bgcolor: '#4f46e5' } }}
                                    >
                                        Transfer Full Remaining Due (Rs. {formatMoney(totalSelectedDue)})
                                    </Button>
                                </Box>

                                <Grid container spacing={2}>
                                    <Grid size={{ xs: 12, sm: 6 }}>
                                        <TextField
                                            fullWidth
                                            label={`Transfer Amount (Remaining Due: Rs. ${formatMoney(totalSelectedDue)})`}
                                            type="number"
                                            size="small"
                                            value={transferAmount}
                                            onChange={(e) => setTransferAmount(e.target.value)}
                                            InputProps={{
                                                startAdornment: <InputAdornment position="start"><Typography fontWeight={800} color="#4338ca">Rs.</Typography></InputAdornment>
                                            }}
                                            sx={{
                                                '& .MuiOutlinedInput-root': {
                                                    borderRadius: 2,
                                                    fontWeight: 800,
                                                    fontSize: '1.05rem',
                                                    bgcolor: 'white',
                                                    '& fieldset': { borderColor: '#6366f1', borderWidth: 2 }
                                                }
                                            }}
                                        />
                                    </Grid>
                                    <Grid size={{ xs: 12, sm: 6 }}>
                                        <TextField
                                            fullWidth
                                            label="Transfer Remarks / Note (Optional)"
                                            size="small"
                                            value={transferNote}
                                            onChange={(e) => setTransferNote(e.target.value)}
                                            placeholder="e.g. Authorized transfer, brother account, etc."
                                            sx={{
                                                '& .MuiOutlinedInput-root': {
                                                    borderRadius: 2,
                                                    fontWeight: 600,
                                                    bgcolor: 'white'
                                                }
                                            }}
                                        />
                                    </Grid>
                                </Grid>
                            </Box>

                            {/* Automatic Double Entry Ledger Posting Preview */}
                            <Box sx={{
                                bgcolor: '#faf5ff',
                                border: '1.5px solid #d8b4fe',
                                borderRadius: 2.5,
                                p: 2,
                                mb: 2.5
                            }}>
                                <Typography variant="caption" sx={{ fontWeight: 800, color: '#6b21a8', textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', mb: 1.5 }}>
                                    ⚖️ Automatic Double-Entry Ledger Posting Preview
                                </Typography>
                                <Grid container spacing={2}>
                                    <Grid size={{ xs: 12, sm: 6 }}>
                                        <Card variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: 'white', borderColor: '#86efac' }}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                                                <Typography variant="caption" color="text.secondary" fontWeight={700}>1. SOURCE ACCOUNT</Typography>
                                                <Chip label="CREDIT" size="small" sx={{ height: 18, fontSize: '0.65rem', fontWeight: 900, bgcolor: '#dcfce7', color: '#15803d' }} />
                                            </Box>
                                            <Typography variant="subtitle2" fontWeight={800} color="#0f172a">{custObj.name || "Customer"}</Typography>
                                            <Typography variant="h6" fontWeight={900} color="#15803d" sx={{ my: 0.5 }}>
                                                - Rs. {formatMoney((parseFloat(transferAmount) || 0))}
                                            </Typography>
                                            <Typography variant="caption" color="text.secondary" display="block">
                                                Balance will decrease from Rs. {formatMoney(custTotalDueBefore)} ➔ Rs. {formatMoney(Math.max(0, custTotalDueBefore - (parseFloat(transferAmount) || 0)))}
                                            </Typography>
                                        </Card>
                                    </Grid>
                                    <Grid size={{ xs: 12, sm: 6 }}>
                                        <Card variant="outlined" sx={{ p: 1.5, borderRadius: 2, bgcolor: 'white', borderColor: '#fca5a5' }}>
                                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                                                <Typography variant="caption" color="text.secondary" fontWeight={700}>2. TARGET ACCOUNT</Typography>
                                                <Chip label="DEBIT" size="small" sx={{ height: 18, fontSize: '0.65rem', fontWeight: 900, bgcolor: '#fee2e2', color: '#b91c1c' }} />
                                            </Box>
                                            <Typography variant="subtitle2" fontWeight={800} color="#0f172a">
                                                {transferTargetCustomer ? transferTargetCustomer.name : "(Select target account above)"}
                                            </Typography>
                                            <Typography variant="h6" fontWeight={900} color="#b91c1c" sx={{ my: 0.5 }}>
                                                + Rs. {formatMoney((parseFloat(transferAmount) || 0))}
                                            </Typography>
                                            <Typography variant="caption" color="text.secondary" display="block">
                                                Balance will increase from Rs. {transferTargetCustomer ? formatMoney(parseFloat(transferTargetCustomer.balance || 0)) : '0'} ➔ Rs. {transferTargetCustomer ? formatMoney((parseFloat(transferTargetCustomer.balance || 0) + (parseFloat(transferAmount) || 0))) : formatMoney((parseFloat(transferAmount) || 0))}
                                            </Typography>
                                        </Card>
                                    </Grid>
                                </Grid>
                            </Box>

                            {/* Suit Delivery Section in Transfer Tab (Deliver Suits while transferring) */}
                            {(() => {
                                const stitchingItems = (currentItemBooking.items || []).filter(i => !i.productId);
                                if (stitchingItems.length === 0) return null;

                                const totalSuitQty = stitchingItems.reduce((sum, i) => sum + activeSuitQuantity(i), 0);
                                const alreadyDeliveredQty = stitchingItems
                                    .filter(i => i.itemStatus === "DELIVERED")
                                    .reduce((sum, i) => sum + activeSuitQuantity(i), 0);

                                const deliverNowTotal = stitchingItems.reduce((sum, i) => {
                                    if (i.itemStatus === "DELIVERED") return sum;
                                    const inputVal = payDeliverQuantities[i.id];
                                    const val = inputVal !== undefined ? parseFloat(inputVal) || 0 : 0;
                                    return sum + Math.min(val, activeSuitQuantity(i));
                                }, 0);

                                const totalDeliveredLive = alreadyDeliveredQty;
                                const remainingSuitQty = Math.max(0, totalSuitQty - alreadyDeliveredQty);
                                const isBookingClosed = totalSuitQty > 0 && remainingSuitQty === 0;

                                return (
                                    <Box sx={{ bgcolor: isBookingClosed ? '#f0fdf4' : '#f8fafc', p: 2, borderRadius: 2.5, border: '1px solid', borderColor: isBookingClosed ? '#bbf7d0' : '#e2e8f0', mb: 2.5 }}>
                                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.2 }}>
                                            <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                                SUIT QUANTITY TRACKING — BOOKING #{currentItemBooking.bookingNumber || currentItemBooking.id}
                                            </Typography>
                                            {isBookingClosed ? (
                                                <Chip label="BOOKING CLOSED" size="small" sx={{ fontWeight: 800, bgcolor: '#16a34a', color: 'white', fontSize: '0.72rem' }} />
                                            ) : (
                                                <Chip label={`${remainingSuitQty} Suit${remainingSuitQty !== 1 ? 's' : ''} Pending`} size="small" sx={{ fontWeight: 700, bgcolor: '#fef3c7', color: '#92400e', fontSize: '0.72rem' }} />
                                            )}
                                        </Box>
                                        <Grid container spacing={1.5}>
                                            <Grid size={{ xs: 4 }}>
                                                <Card variant="outlined" sx={{ p: 1, textAlign: 'center', bgcolor: 'white', borderRadius: 2 }}>
                                                    <Typography variant="caption" color="text.secondary" fontWeight={600} display="block" fontSize="0.65rem">TOTAL SUITS</Typography>
                                                    <Typography variant="body2" fontWeight={800} color="#1e293b">{totalSuitQty}</Typography>
                                                </Card>
                                            </Grid>
                                            <Grid size={{ xs: 4 }}>
                                                <Card variant="outlined" sx={{ p: 1, textAlign: 'center', bgcolor: 'white', borderRadius: 2, borderColor: '#bbf7d0' }}>
                                                    <Typography variant="caption" color="success.main" fontWeight={600} display="block" fontSize="0.65rem">DELIVERED QTY</Typography>
                                                    <Typography variant="body2" fontWeight={800} color="#15803d">{totalDeliveredLive}</Typography>
                                                </Card>
                                            </Grid>
                                            <Grid size={{ xs: 4 }}>
                                                <Card variant="outlined" sx={{ p: 1, textAlign: 'center', bgcolor: 'white', borderRadius: 2, borderColor: remainingSuitQty > 0 ? '#fde68a' : '#bbf7d0' }}>
                                                    <Typography variant="caption" color={remainingSuitQty > 0 ? "warning.dark" : "success.main"} fontWeight={600} display="block" fontSize="0.65rem">REMAINING QTY</Typography>
                                                    <Typography variant="body2" fontWeight={800} color={remainingSuitQty > 0 ? "#b45309" : "#15803d"}>{remainingSuitQty}</Typography>
                                                </Card>
                                            </Grid>
                                        </Grid>
                                    </Box>
                                );
                            })()}

                            {/* Booking Items Delivery List for Transfer */}
                            {(currentItemBooking.items || []).length > 0 && (
                                <Box sx={{ mb: 2.5 }}>
                                    <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ mb: 1, display: 'block', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                        Booking Items ({currentItemBooking.items.length}) — <span style={{ color: '#6366f1', textTransform: 'none' }}>Deliver suits with this transfer (optional)</span>
                                    </Typography>
                                    <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, maxHeight: 180 }}>
                                        <Table size="small" stickyHeader>
                                            <TableHead>
                                                <TableRow sx={{ '& th': { bgcolor: '#f1f5f9', fontWeight: 700, fontSize: '0.75rem' } }}>
                                                    <TableCell>Item Description</TableCell>
                                                    <TableCell align="center">Total Qty</TableCell>
                                                    <TableCell align="center" sx={{ color: '#059669' }}>Deliver Now</TableCell>
                                                    <TableCell align="center" sx={{ color: '#b45309' }}>Rem. Qty</TableCell>
                                                    <TableCell align="right">Unit Price</TableCell>
                                                    <TableCell align="right">Total</TableCell>
                                                </TableRow>
                                            </TableHead>
                                            <TableBody>
                                                {currentItemBooking.items.map((item, idx) => {
                                                    const itemName = item.productId 
                                                        ? (item.product?.name || "Product Item")
                                                        : `${item.stitchingType || "Suit"} Stitching`;
                                                    const itemQty = activeSuitQuantity(item);
                                                    const returnedQty = Number(item.returnedQuantity || 0);
                                                    const fullyReturned = returnedQty > 0 && itemQty === 0;
                                                    const isDelivered = item.itemStatus === "DELIVERED";
                                                    // In Transfer tab, Deliver Now defaults to 0 as we are only transferring the balance
                                                    const deliverNowVal = isDelivered ? 0 : (payDeliverQuantities[item.id] !== undefined ? payDeliverQuantities[item.id] : 0);
                                                    const remainingVal = Math.max(0, itemQty - (isDelivered ? itemQty : (parseFloat(deliverNowVal) || 0)));

                                                    return (
                                                        <TableRow key={item.id || idx}>
                                                            <TableCell sx={{ fontSize: '0.8rem', py: 0.8 }}>
                                                                {itemName}
                                                                {returnedQty > 0 && (
                                                                    <Chip
                                                                        label={`${item.productId ? "RETURNED" : "CANCELLED"}: ${returnedQty}`}
                                                                        size="small"
                                                                        sx={{
                                                                            ml: 1,
                                                                            bgcolor: "#fee2e2",
                                                                            color: "#b91c1c",
                                                                            fontWeight: 700
                                                                        }}
                                                                    />
                                                                )}
                                                                {isDelivered && !fullyReturned && <Chip label="DELIVERED" size="small" sx={{ ml: 1, height: 16, fontSize: '0.6rem', bgcolor: '#dcfce7', color: '#15803d', fontWeight: 700 }} />}
                                                            </TableCell>
                                                            <TableCell align="center" sx={{ fontSize: '0.8rem', py: 0.8, fontWeight: 700 }}>{itemQty}</TableCell>
                                                            <TableCell align="center" sx={{ py: 0.5 }}>
                                                                {(isDelivered || fullyReturned) ? (
                                                                    <Typography variant="body2" color="text.secondary" fontWeight={700}>0</Typography>
                                                                ) : (
                                                                    <TextField
                                                                        type="number"
                                                                        size="small"
                                                                        value={deliverNowVal}
                                                                        onChange={(e) => {
                                                                            const v = Math.min(itemQty, Math.max(0, parseFloat(e.target.value) || 0));
                                                                            setPayDeliverQuantities(prev => ({ ...prev, [item.id]: v }));
                                                                        }}
                                                                        inputProps={{ min: 0, max: itemQty, style: { textAlign: 'center', padding: '2px 4px', fontSize: '0.8rem', fontWeight: 700 } }}
                                                                        sx={{ width: 65 }}
                                                                    />
                                                                )}
                                                            </TableCell>
                                                            <TableCell align="center" sx={{ fontSize: '0.8rem', py: 0.8, fontWeight: 700, color: remainingVal > 0 ? '#b45309' : '#15803d' }}>
                                                                {remainingVal}
                                                            </TableCell>
                                                            <TableCell align="right" sx={{ fontSize: '0.8rem', py: 0.8 }}>Rs. {formatMoney(parseFloat(item.unitPrice || 0))}</TableCell>
                                                            <TableCell align="right" sx={{
                                                                fontSize: '0.8rem',
                                                                py: 0.8,
                                                                fontWeight: 700,
                                                                color: fullyReturned ? "error.main" : "inherit",
                                                                textDecoration: fullyReturned ? "line-through" : "none"
                                                            }}>
                                                                Rs. {formatMoney(parseFloat(item.totalPrice || 0))}
                                                                {returnedQty > 0 && !fullyReturned && (
                                                                    <Typography fontSize={11} color="text.secondary">
                                                                        Original value
                                                                    </Typography>
                                                                )}
                                                            </TableCell>
                                                        </TableRow>
                                                    );
                                                })}
                                            </TableBody>
                                        </Table>
                                    </TableContainer>
                                </Box>
                            )}
                        </>
                    )}
                </DialogContent>

                <DialogActions sx={{ px: 3, pb: 3, pt: 1.5, borderTop: '1px solid', borderColor: 'divider', justifyContent: 'space-between' }}>
                    <Button 
                        variant="outlined" 
                        color="inherit" 
                        disabled={paying || transferring}
                        onClick={() => setPayDialogOpen(false)}
                        sx={{ borderRadius: 2, textTransform: 'none', px: 3, fontWeight: 600 }}
                    >
                        Cancel
                    </Button>
                    {payDialogTab === 0 ? (
                        <Button 
                            variant="contained" 
                            disabled={paying}
                            onClick={handlePaySubmit}
                            sx={{ 
                                textTransform: 'none', 
                                borderRadius: 2, 
                                fontWeight: 700, 
                                px: 4, 
                                py: 1,
                                bgcolor: '#10b981', 
                                '&:hover': { bgcolor: '#059669' } 
                            }}
                        >
                            {paying ? (
                                <CircularProgress size={22} color="inherit" />
                            ) : (
                                selectedBookingsList.length > 1
                                    ? `Pay & Update ${selectedBookingsList.length} Bookings`
                                    : (parseFloat(payBooking.remainingAmount || 0) <= 0 ? "Deliver Suits" : "Pay & Deliver")
                            )}
                        </Button>
                    ) : (
                        <Button 
                            variant="contained" 
                            disabled={transferring || !transferTargetCustomer || !transferAmount || parseFloat(transferAmount) <= 0}
                            onClick={handleTransferSubmit}
                            startIcon={transferring ? null : <ArrowRightLeft size={16} />}
                            sx={{ 
                                textTransform: 'none', 
                                borderRadius: 2, 
                                fontWeight: 700, 
                                px: 4, 
                                py: 1,
                                bgcolor: '#6366f1', 
                                '&:hover': { bgcolor: '#4f46e5' } 
                            }}
                        >
                            {transferring ? (
                                <CircularProgress size={22} color="inherit" />
                            ) : (
                                `Transfer Rs. ${formatMoney((parseFloat(transferAmount) || 0))} to ${transferTargetCustomer ? transferTargetCustomer.name : 'Account'}`
                            )}
                        </Button>
                    )}
                </DialogActions>
            </Dialog>
        );
    })();

    const checkoutDialog = checkoutBooking && (() => {
        const allItems = checkoutBooking.items || [];
        const totalSuitsInBooking = allItems.reduce((sum, item) => sum + activeSuitQuantity(item), 0);
        const alreadyDeliveredBeforeThis = allItems
            .filter(item => item.itemStatus === "DELIVERED")
            .reduce((sum, item) => sum + activeSuitQuantity(item), 0);

        const undeliveredItems = allItems.filter(item =>
            item.itemStatus !== "DELIVERED" &&
            activeSuitQuantity(item) > 0
        );

        let deliveredNow = 0;
        undeliveredItems.forEach(item => {
            const maxQty = activeSuitQuantity(item);
            const q = checkoutQuantities[item.id] !== undefined ? checkoutQuantities[item.id] : maxQty;
            deliveredNow += parseFloat(q) || 0;
        });

        const totalDeliveredAfterThis = alreadyDeliveredBeforeThis + deliveredNow;
        const allDelivered = totalDeliveredAfterThis === totalSuitsInBooking;

        const totalAmount = parseFloat(checkoutBooking.totalAmount || 0);
        const alreadyPaid = parseFloat(checkoutBooking.advanceAmount || 0);
        const currentRemaining = parseFloat(checkoutBooking.remainingAmount || 0);

        const cashReceived = parseFloat(checkoutCashReceived) || 0;
        const discount = parseFloat(checkoutDiscount) || 0;
        const paymentPlusDiscount = cashReceived + discount;

        const remainingBalanceAfterPayment = Math.max(0, currentRemaining - paymentPlusDiscount);
        const totalPaidBeforeAndThis = alreadyPaid + cashReceived + discount;

        const isExceeding = paymentPlusDiscount > currentRemaining;

        const isAllSelected = undeliveredItems.length > 0 && undeliveredItems.every(item => {
            const maxQty = activeSuitQuantity(item);
            const q = checkoutQuantities[item.id] !== undefined ? checkoutQuantities[item.id] : maxQty;
            return q === maxQty && q > 0;
        });

        const handleToggleSelectAll = (checked) => {
            const newQuants = {};
            undeliveredItems.forEach(item => {
                const maxQty = activeSuitQuantity(item);
                newQuants[item.id] = checked ? maxQty : 0;
            });
            setCheckoutQuantities(newQuants);
        };

        return (
            <Dialog 
                open={checkoutOpen} 
                onClose={() => !paying && setCheckoutOpen(false)}
                maxWidth="md"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3, p: 1 } }}
            >
                <DialogTitle sx={{ fontWeight: 800, borderBottom: '1px solid', borderColor: 'divider', pb: 2 }}>
                    {/* Header Wizard Steps Nav */}
                    <Grid container spacing={1.5} sx={{ alignItems: 'center' }}>
                        {[
                            { step: 1, title: "1. SELECT SUITS TO DELIVER", subtitle: "Step 1 of 3" },
                            { step: 2, title: "2. PAYMENT & DISCOUNT", subtitle: "Step 2 of 3" },
                            { step: 3, title: "3. REVIEW & FINALIZE", subtitle: "Step 3 of 3" },
                        ].map((s) => {
                            const isActive = checkoutStep === s.step;
                            const isCompleted = checkoutStep > s.step;
                            return (
                                <Grid key={s.step} size={{ xs: 4 }}>
                                    <Box
                                        onClick={() => {
                                            if (isCompleted) setCheckoutStep(s.step);
                                        }}
                                        sx={{
                                            p: 1.5,
                                            borderRadius: 2,
                                            bgcolor: isActive ? '#3b82f6' : isCompleted ? '#dbeafe' : '#f8fafc',
                                            color: isActive ? '#ffffff' : isCompleted ? '#1e40af' : '#64748b',
                                            cursor: isCompleted ? 'pointer' : 'default',
                                            transition: 'all 0.2s',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            gap: 0.3,
                                            border: isActive ? '2px solid #2563eb' : '1px solid #cbd5e1'
                                        }}
                                    >
                                        <Typography variant="caption" sx={{ fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.5, opacity: isActive ? 0.9 : 0.8 }}>
                                            {s.subtitle}
                                        </Typography>
                                        <Typography variant="subtitle2" sx={{ fontWeight: 700, fontSize: '0.85rem' }}>
                                            {s.title}
                                        </Typography>
                                    </Box>
                                </Grid>
                            );
                        })}
                    </Grid>
                </DialogTitle>
                <DialogContent sx={{ pt: 3 }}>
                    {error && (
                        <Alert severity="error" onClose={() => setError("")} sx={{ mb: 2, borderRadius: 2 }}>
                            {error}
                        </Alert>
                    )}

                    {/* STEP 1: SELECT SUITS TO DELIVER */}
                    {checkoutStep === 1 && (
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
                            <Box>
                                <Typography variant="h6" fontWeight={800} color="text.primary">
                                    Order Check Out Wizard — Step 1 of 3
                                </Typography>
                                <Typography variant="body2" color="text.secondary">
                                    All pending suits are selected by default. You can change quantities if needed.
                                </Typography>
                            </Box>

                            <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                                <Table size="small">
                                    <TableHead sx={{ bgcolor: '#f8fafc' }}>
                                        <TableRow>
                                            <TableCell padding="checkbox">
                                                <Checkbox
                                                    size="small"
                                                    checked={isAllSelected}
                                                    onChange={(e) => handleToggleSelectAll(e.target.checked)}
                                                />
                                            </TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>#</TableCell>
                                            <TableCell sx={{ fontWeight: 700 }}>Suit (Item)</TableCell>
                                            <TableCell align="center" sx={{ fontWeight: 700 }}>Total Qty</TableCell>
                                            <TableCell align="center" sx={{ fontWeight: 700 }}>Already Delivered</TableCell>
                                            <TableCell align="center" sx={{ fontWeight: 700, width: 140 }}>Deliver Now (Qty)</TableCell>
                                            <TableCell align="center" sx={{ fontWeight: 700 }}>Pending After</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {allItems.map((item, idx) => {
                                            const totalQty = activeSuitQuantity(item);
                                            const isDelivered = item.itemStatus === "DELIVERED";
                                            const alreadyDeliv = isDelivered ? totalQty : 0;
                                            const maxDeliverNow = totalQty - alreadyDeliv;
                                            const currentDeliverVal = isDelivered 
                                                ? 0 
                                                : (checkoutQuantities[item.id] !== undefined ? checkoutQuantities[item.id] : maxDeliverNow);
                                            const pendingAfter = Math.max(0, totalQty - alreadyDeliv - currentDeliverVal);

                                            const isWskot = item.stitchingType === "WAISTCOAT" || (!item.qameez_lambai && item.wskot_lambai);
                                            const itemType = item.productId ? "Product" : (isWskot ? "Waistcoat" : "SUIT");
                                            const optionsStr = (item.selectedOptions || []).map(o => o.stitchingOption?.name).filter(Boolean).join(', ');
                                            
                                            const itemTitle = item.productId 
                                                ? `${item.productName || item.product?.name || "Cloth/Product"}`
                                                : `Stitching: ${itemType} ${optionsStr ? `(${optionsStr})` : ''}`;

                                            return (
                                                <TableRow key={item.id} sx={{ bgcolor: currentDeliverVal > 0 ? '#f5f3ff' : 'inherit' }}>
                                                    <TableCell padding="checkbox">
                                                        <Checkbox
                                                            size="small"
                                                            disabled={isDelivered}
                                                            checked={currentDeliverVal > 0}
                                                            onChange={(e) => {
                                                                setCheckoutQuantities({
                                                                    ...checkoutQuantities,
                                                                    [item.id]: e.target.checked ? maxDeliverNow : 0
                                                                });
                                                            }}
                                                        />
                                                    </TableCell>
                                                    <TableCell sx={{ fontWeight: 600 }}>{idx + 1}</TableCell>
                                                    <TableCell>
                                                        <Typography variant="body2" fontWeight={700}>{itemTitle}</Typography>
                                                        {item.itemNote && (
                                                            <Typography variant="caption" color="text.secondary">Note: {item.itemNote}</Typography>
                                                        )}
                                                    </TableCell>
                                                    <TableCell align="center" sx={{ fontWeight: 600 }}>{totalQty}</TableCell>
                                                    <TableCell align="center" sx={{ color: 'text.secondary' }}>{alreadyDeliv}</TableCell>
                                                    <TableCell align="center">
                                                        {isDelivered ? (
                                                            <Chip label="Delivered" size="small" color="success" variant="outlined" />
                                                        ) : (
                                                            <TextField
                                                                type="number"
                                                                size="small"
                                                                inputProps={{ min: 0, max: maxDeliverNow, step: "any", style: { textAlign: 'center' } }}
                                                                value={currentDeliverVal}
                                                                onChange={(e) => {
                                                                    const val = Math.max(0, Math.min(maxDeliverNow, parseFloat(e.target.value) || 0));
                                                                    setCheckoutQuantities({
                                                                        ...checkoutQuantities,
                                                                        [item.id]: val
                                                                    });
                                                                }}
                                                                sx={{ width: 90, '& .MuiOutlinedInput-root': { borderRadius: 1.5 } }}
                                                            />
                                                        )}
                                                    </TableCell>
                                                    <TableCell align="center">
                                                        <Chip
                                                            label={pendingAfter}
                                                            size="small"
                                                            sx={{
                                                                fontWeight: 800,
                                                                bgcolor: pendingAfter === 0 ? '#dcfce7' : '#fee2e2',
                                                                color: pendingAfter === 0 ? '#166534' : '#991b1b'
                                                            }}
                                                        />
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                                <Box sx={{ p: 1.5, bg: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #e2e8f0' }}>
                                    <FormControlLabel
                                        control={
                                            <Checkbox
                                                size="small"
                                                checked={isAllSelected}
                                                onChange={(e) => handleToggleSelectAll(e.target.checked)}
                                            />
                                        }
                                        label={<Typography variant="body2" fontWeight={700}>Select All</Typography>}
                                    />
                                    <Box sx={{ display: 'flex', gap: 3 }}>
                                        <Typography variant="body2" color="text.secondary">
                                            Total Suits in Booking: <strong>{totalSuitsInBooking}</strong>
                                        </Typography>
                                        <Typography variant="body2" color="primary.main" fontWeight={700}>
                                            Total Deliver Now: <strong>{deliveredNow}</strong>
                                        </Typography>
                                    </Box>
                                </Box>
                            </TableContainer>

                            {/* Validation Check Step 1 */}
                            <Card variant="outlined" sx={{ p: 2, borderRadius: 2, bgcolor: '#fafafa' }}>
                                <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ display: 'block', mb: 1, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                    Validation Check — Is Quantity Selected &gt; 0?
                                </Typography>
                                <Grid container spacing={2}>
                                    <Grid size={{ xs: 6 }}>
                                        <Box sx={{
                                            p: 2, borderRadius: 2, border: '2px solid',
                                            borderColor: deliveredNow === 0 ? '#f87171' : '#e2e8f0',
                                            bgcolor: deliveredNow === 0 ? '#fef2f2' : '#ffffff',
                                            textAlign: 'center'
                                        }}>
                                            <Typography variant="subtitle2" fontWeight={800} color={deliveredNow === 0 ? '#dc2626' : 'text.secondary'}>
                                                No (0 Selected)
                                            </Typography>
                                            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                                                Exit Wizard / Return to Booking Dashboard<br />(No state change)
                                            </Typography>
                                        </Box>
                                    </Grid>
                                    <Grid size={{ xs: 6 }}>
                                        <Box sx={{
                                            p: 2, borderRadius: 2, border: '2px solid',
                                            borderColor: deliveredNow > 0 ? '#22c55e' : '#e2e8f0',
                                            bgcolor: deliveredNow > 0 ? '#f0fdf4' : '#ffffff',
                                            textAlign: 'center'
                                        }}>
                                            <Typography variant="subtitle2" fontWeight={800} color={deliveredNow > 0 ? '#16a34a' : 'text.secondary'}>
                                                Yes (1 or more selected)
                                            </Typography>
                                            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                                                Proceed to Step 2
                                            </Typography>
                                        </Box>
                                    </Grid>
                                </Grid>
                            </Card>
                        </Box>
                    )}

                    {/* STEP 2: PAYMENT & DISCOUNT */}
                    {checkoutStep === 2 && (
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
                            <Box>
                                <Typography variant="h6" fontWeight={800} color="text.primary">
                                    Order Check Out Wizard — Step 2 of 3
                                </Typography>
                                <Typography variant="body2" color="text.secondary">
                                    Enter payment details for this delivery.
                                </Typography>
                            </Box>

                            <Grid container spacing={2.5}>
                                {/* Booking Summary Card */}
                                <Grid size={{ xs: 6 }}>
                                    <Card variant="outlined" sx={{ p: 2.5, borderRadius: 2, height: '100%' }}>
                                        <Typography variant="subtitle2" fontWeight={800} color="primary.main" sx={{ mb: 2, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                            Booking Summary
                                        </Typography>
                                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                                            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                                <Typography variant="body2" color="text.secondary">Booking No.</Typography>
                                                <Typography variant="body2" fontWeight={800} color="#6d28d9">#{checkoutBooking.bookingNumber || checkoutBooking.id}</Typography>
                                            </Box>
                                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                <Typography variant="body2" color="text.secondary">Branch</Typography>
                                                <Typography variant="body2" fontWeight={700} color="#15803d">
                                                    {checkoutBooking.branch?.name || (branches.find(b => b.id === checkoutBooking.branchId)?.name) || (branches[0]?.name) || "Main Branch - Dinga"}
                                                </Typography>
                                            </Box>
                                            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                                <Typography variant="body2" color="text.secondary">Customer</Typography>
                                                <Box sx={{ textAlign: 'right' }}>
                                                    <Typography variant="body2" fontWeight={700}>{checkoutBooking.customer?.name}</Typography>
                                                    <Typography variant="caption" color="text.secondary">{checkoutBooking.customer?.phone}</Typography>
                                                </Box>
                                            </Box>
                                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                <Typography variant="body2" color="text.secondary">Overall Balance</Typography>
                                                <Typography variant="body1" fontSize={16} fontWeight={800} color={parseFloat(checkoutBooking.customer?.balance || 0) > 0 ? '#b91c1c' : '#15803d'}>
                                                    Rs. {formatMoney(parseFloat(checkoutBooking.customer?.balance || 0))}
                                                </Typography>
                                            </Box>
                                            <Divider />
                                            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                                <Typography variant="body2" color="text.secondary">Total Amount</Typography>
                                                <Typography variant="body1" fontSize={16} fontWeight={700}>Rs. {formatMoney(totalAmount)}</Typography>
                                            </Box>
                                            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                                <Typography variant="body2" color="text.secondary">Already Paid</Typography>
                                                <Typography variant="body1" fontSize={16} fontWeight={700} color="success.main">Rs. {formatMoney(alreadyPaid)}</Typography>
                                            </Box>
                                            <Divider />
                                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                <Typography variant="body2" fontWeight={700}>Remaining Balance</Typography>
                                                <Typography variant="subtitle1" fontSize={18} fontWeight={800} color="success.main">
                                                    Rs. {formatMoney(currentRemaining)}
                                                </Typography>
                                            </Box>
                                        </Box>
                                    </Card>
                                </Grid>

                                {/* Payment Details Card */}
                                <Grid size={{ xs: 6 }}>
                                    <Card variant="outlined" sx={{ p: 2.5, borderRadius: 2, height: '100%' }}>
                                        <Typography variant="subtitle2" fontWeight={800} color="primary.main" sx={{ mb: 2, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                            Payment Details
                                        </Typography>
                                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                                            <TextField
                                                fullWidth
                                                label="Cash Received"
                                                type="number"
                                                size="small"
                                                value={checkoutCashReceived}
                                                onChange={(e) => { if (!wholeBooking(checkoutBooking?.id) || wholeInput(e.target.value)) setCheckoutCashReceived(e.target.value); }}
                                                InputProps={{
                                                    startAdornment: <InputAdornment position="start">Rs.</InputAdornment>
                                                }}
                                            />
                                            <TextField
                                                fullWidth
                                                label="Discount"
                                                type="number"
                                                size="small"
                                                value={checkoutDiscount}
                                                onChange={(e) => { if (!wholeBooking(checkoutBooking?.id) || wholeInput(e.target.value)) setCheckoutDiscount(e.target.value); }}
                                                InputProps={{
                                                    startAdornment: <InputAdornment position="start">Rs.</InputAdornment>
                                                }}
                                            />
                                            <Box sx={{ display: 'flex', justifyContent: 'space-between', pt: 0.5 }}>
                                                <Typography variant="body2" color="text.secondary">Payment + Discount</Typography>
                                                <Typography variant="body1" fontSize={16} fontWeight={700}>Rs. {formatMoney(paymentPlusDiscount)}</Typography>
                                            </Box>
                                            <Divider />
                                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                <Typography variant="body2" fontWeight={700}>Remaining Balance After Payment</Typography>
                                                <Typography variant="subtitle1" fontSize={18} fontWeight={800} color={remainingBalanceAfterPayment > 0 ? "error.main" : "success.main"}>
                                                    Rs. {formatMoney(remainingBalanceAfterPayment)}
                                                </Typography>
                                            </Box>
                                        </Box>
                                    </Card>
                                </Grid>
                            </Grid>

                            {/* Validation Check Step 2 */}
                            <Card variant="outlined" sx={{ p: 2, borderRadius: 2, bgcolor: '#fafafa' }}>
                                <Typography variant="caption" fontWeight={800} color="text.secondary" sx={{ display: 'block', mb: 1, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                    Validation Check — Is Cash Received + Discount &gt; Remaining Balance?
                                </Typography>
                                <Grid container spacing={2}>
                                    <Grid size={{ xs: 6 }}>
                                        <Box sx={{
                                            p: 2, borderRadius: 2, border: '2px solid',
                                            borderColor: isExceeding ? '#f87171' : '#e2e8f0',
                                            bgcolor: isExceeding ? '#fef2f2' : '#ffffff',
                                            textAlign: 'center'
                                        }}>
                                            <Typography variant="subtitle2" fontWeight={800} color={isExceeding ? '#dc2626' : 'text.secondary'}>
                                                Yes (Exceeds)
                                            </Typography>
                                            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                                                Checkout not allowed.<br />Amount cannot exceed remaining balance.
                                            </Typography>
                                        </Box>
                                    </Grid>
                                    <Grid size={{ xs: 6 }}>
                                        <Box sx={{
                                            p: 2, borderRadius: 2, border: '2px solid',
                                            borderColor: !isExceeding ? '#22c55e' : '#e2e8f0',
                                            bgcolor: !isExceeding ? '#f0fdf4' : '#ffffff',
                                            textAlign: 'center'
                                        }}>
                                            <Typography variant="subtitle2" fontWeight={800} color={!isExceeding ? '#16a34a' : 'text.secondary'}>
                                                No (Valid)
                                            </Typography>
                                            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 0.5 }}>
                                                Proceed to Step 3
                                            </Typography>
                                        </Box>
                                    </Grid>
                                </Grid>
                            </Card>
                        </Box>
                    )}

                    {/* STEP 3: REVIEW & FINALIZE */}
                    {checkoutStep === 3 && (() => {
                        let finalStatusTitle = "";
                        let finalStatusColor = "";
                        let finalStatusBg = "";
                        let finalStatusDesc = "";
                        let ledgerActionDesc = "";

                        if (allDelivered) {
                            if (remainingBalanceAfterPayment === 0) {
                                finalStatusTitle = "Completed — Fully Paid (Booking Closed)";
                                finalStatusColor = "#15803d";
                                finalStatusBg = "#dcfce7";
                                finalStatusDesc = "All suits delivered and remaining balance is Rs. 0. Order is complete.";
                                ledgerActionDesc = "No ledger entry created.";
                            } else {
                                finalStatusTitle = "Closed — Pending Ledger Settlement (Transferred To Ledger)";
                                finalStatusColor = "#b91c1c";
                                finalStatusBg = "#fef2f2";
                                finalStatusDesc = "All suits delivered, but an outstanding balance remains. Order will be closed.";
                                ledgerActionDesc = `Debit Customer Ledger Account with exact remaining balance: Rs. ${remainingBalanceAfterPayment.toLocaleString()}`;
                            }
                        } else {
                            if (remainingBalanceAfterPayment === 0) {
                                finalStatusTitle = "Partially Delivered — Fully Paid (Booking Open)";
                                finalStatusColor = "#0369a1";
                                finalStatusBg = "#e0f2fe";
                                finalStatusDesc = "Some suits delivered & balance cleared. Booking remains open for pending items.";
                                ledgerActionDesc = "No ledger entry created (Booking remains open).";
                            } else {
                                finalStatusTitle = "Partially Delivered — Partial Payment (Booking Open)";
                                finalStatusColor = "#c2410c";
                                finalStatusBg = "#fff7ed";
                                finalStatusDesc = "Some suits delivered & partial payment received. Booking remains open.";
                                ledgerActionDesc = "No ledger entry created (Booking remains open).";
                            }
                        }

                        return (
                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
                                <Box>
                                    <Typography variant="h6" fontWeight={800} color="text.primary">
                                        Order Check Out Wizard — Step 3 of 3
                                    </Typography>
                                    <Typography variant="body2" color="text.secondary">
                                        Review and confirm. System will decide the final status automatically.
                                    </Typography>
                                </Box>

                                <Grid container spacing={2.5}>
                                    {/* Delivery Summary */}
                                    <Grid size={{ xs: 6 }}>
                                        <Card variant="outlined" sx={{ p: 2.5, borderRadius: 2, height: '100%' }}>
                                            <Typography variant="subtitle2" fontWeight={800} color="primary.main" sx={{ mb: 2, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                                Delivery Summary
                                            </Typography>
                                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                                                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                                    <Typography variant="body2" color="text.secondary">Total Suits in Booking</Typography>
                                                    <Typography variant="body2" fontWeight={700}>{totalSuitsInBooking}</Typography>
                                                </Box>
                                                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                                    <Typography variant="body2" color="text.secondary">Already Delivered (Before This)</Typography>
                                                    <Typography variant="body2" fontWeight={700}>{alreadyDeliveredBeforeThis}</Typography>
                                                </Box>
                                                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                                    <Typography variant="body2" color="text.secondary">Delivered Now</Typography>
                                                    <Typography variant="body2" fontWeight={700} color="primary.main">{deliveredNow}</Typography>
                                                </Box>
                                                <Divider />
                                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                    <Typography variant="body2" fontWeight={700}>Total Delivered (After This)</Typography>
                                                    <Typography variant="subtitle1" fontWeight={800} color="primary.dark">{totalDeliveredAfterThis}</Typography>
                                                </Box>
                                            </Box>
                                        </Card>
                                    </Grid>

                                    {/* Payment Summary */}
                                    <Grid size={{ xs: 6 }}>
                                        <Card variant="outlined" sx={{ p: 2.5, borderRadius: 2, height: '100%' }}>
                                            <Typography variant="subtitle2" fontWeight={800} color="primary.main" sx={{ mb: 2, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                                Payment Summary
                                            </Typography>
                                            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.2 }}>
                                                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                                    <Typography variant="body2" color="text.secondary">Total Amount</Typography>
                                                    <Typography variant="body1" fontSize={16} fontWeight={700}>Rs. {formatMoney(totalAmount)}</Typography>
                                                </Box>
                                                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                                    <Typography variant="body2" color="text.secondary">Already Paid</Typography>
                                                    <Typography variant="body1" fontSize={16} fontWeight={700}>Rs. {formatMoney(alreadyPaid)}</Typography>
                                                </Box>
                                                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                                    <Typography variant="body2" color="text.secondary">Cash Received</Typography>
                                                    <Typography variant="body1" fontSize={16} fontWeight={700} color="success.main">Rs. {formatMoney(cashReceived)}</Typography>
                                                </Box>
                                                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                                    <Typography variant="body2" color="text.secondary">Discount</Typography>
                                                    <Typography variant="body1" fontSize={16} fontWeight={700} color="warning.dark">Rs. {formatMoney(discount)}</Typography>
                                                </Box>
                                                <Divider />
                                                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                                                    <Typography variant="body2" fontWeight={700}>Total Paid (Before + This)</Typography>
                                                    <Typography variant="body1" fontSize={16} fontWeight={800} color="success.main">Rs. {formatMoney(totalPaidBeforeAndThis)}</Typography>
                                                </Box>
                                                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                    <Typography variant="body2" fontWeight={700}>Remaining Balance</Typography>
                                                    <Typography variant="subtitle1" fontSize={18} fontWeight={800} color={remainingBalanceAfterPayment > 0 ? "error.main" : "success.main"}>
                                                        Rs. {formatMoney(remainingBalanceAfterPayment)}
                                                    </Typography>
                                                </Box>
                                            </Box>
                                        </Card>
                                    </Grid>
                                </Grid>

                                {/* Automatic Status Decision Card */}
                                <Card variant="outlined" sx={{ p: 2.5, borderRadius: 2, bgcolor: finalStatusBg, borderColor: finalStatusColor + '80' }}>
                                    <Typography variant="caption" fontWeight={800} sx={{ color: finalStatusColor, textTransform: 'uppercase', letterSpacing: 0.5, display: 'block', mb: 0.5 }}>
                                        AUTOMATIC FINAL STATUS DECISION
                                    </Typography>
                                    <Typography variant="h6" fontWeight={800} sx={{ color: finalStatusColor, mb: 1 }}>
                                        {finalStatusTitle}
                                    </Typography>
                                    <Typography variant="body2" sx={{ color: finalStatusColor, opacity: 0.9 }}>
                                        {finalStatusDesc}
                                    </Typography>
                                    <Typography variant="caption" sx={{ color: finalStatusColor, fontWeight: 700, display: 'block', mt: 1 }}>
                                        💡 Ledger Action: {ledgerActionDesc}
                                    </Typography>
                                </Card>
                            </Box>
                        );
                    })()}
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 3, pt: 1, display: 'flex', justifyContent: 'space-between', gap: 2 }}>
                    <Button
                        variant="outlined"
                        color="inherit"
                        disabled={paying}
                        onClick={() => {
                            if (checkoutStep === 1) {
                                setCheckoutOpen(false);
                            } else {
                                setCheckoutStep(checkoutStep - 1);
                            }
                        }}
                        sx={{ textTransform: 'none', borderRadius: 2, px: 3, fontWeight: 700 }}
                    >
                        {checkoutStep === 1 ? "Cancel" : "Back"}
                    </Button>

                    <Button
                        variant="contained"
                        color={checkoutStep === 3 ? "success" : "primary"}
                        disabled={paying || (checkoutStep === 1 && deliveredNow === 0) || (checkoutStep === 2 && isExceeding)}
                        onClick={() => {
                            if (checkoutStep < 3) {
                                setCheckoutStep(checkoutStep + 1);
                            } else {
                                handleCheckoutSubmit();
                            }
                        }}
                        startIcon={checkoutStep === 3 ? <ScanLine size={18} /> : null}
                        sx={{
                            textTransform: 'none',
                            borderRadius: 2,
                            px: 4,
                            py: 1.2,
                            fontWeight: 800,
                            bgcolor: checkoutStep === 3 ? "#16a34a" : "#3b82f6",
                            '&:hover': {
                                bgcolor: checkoutStep === 3 ? "#15803d" : "#2563eb",
                            }
                        }}
                    >
                        {paying ? <CircularProgress size={22} color="inherit" /> : checkoutStep === 3 ? "Confirm & Complete Checkout" : "Next"}
                    </Button>
                </DialogActions>
            </Dialog>
        );
    })();

    if (!canView && !isAdmin && session) {
        return (
            <Box sx={{ p: 4, display: "flex", justifyContent: "center" }}>
                <Alert severity="error" variant="filled" sx={{ borderRadius: 2, maxWidth: 600 }}>
                    Access Denied: You do not have permission to view Bookings.
                </Alert>
            </Box>
        );
    }

    return (
        <Box sx={{ width: '100%', p: 3 }}>
            {formDialog}
            {confirmDialog}
            {paymentDialog}
            {checkoutDialog}

            {/* ── Page Header ── */}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Box sx={{
                        p: 1.5, borderRadius: 2,
                        background: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        boxShadow: '0 4px 14px rgba(139,92,246,0.35)'
                    }}>
                        <ShoppingCart size={22} color="white" />
                    </Box>
                    <Box>
                        <Typography variant="h5" fontWeight={700} sx={{ color: '#1e293b', lineHeight: 1.2 }}>Bookings</Typography>
                        <Typography variant="body2" color="text.secondary">Manage all sales orders and bookings</Typography>
                    </Box>
                </Box>
                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                    {canViewCashierQueues && unconfirmedBookingsCount > 0 && (
                        <Chip
                            icon={<Clock size={14} color="#b45309" />}
                            label={`${unconfirmedBookingsCount} awaiting cashier`}
                            onClick={() => setFilterConfirmationTab(filterConfirmationTab === "UNCONFIRMED" ? "ALL" : "UNCONFIRMED")}
                            sx={{
                                bgcolor: '#fef3c7',
                                color: '#b45309',
                                fontWeight: 800,
                                borderRadius: 2,
                                border: '1.5px solid #f59e0b',
                                cursor: 'pointer',
                                boxShadow: '0 2px 8px rgba(245,158,11,0.25)',
                                '&:hover': { bgcolor: '#fde68a' }
                            }}
                        />
                    )}
                    <Chip
                        label={`${filteredBookings.length} booking${filteredBookings.length !== 1 ? 's' : ''}`}
                        sx={{ bgcolor: '#f5f3ff', color: '#7c3aed', fontWeight: 600, borderRadius: 2 }}
                    />
                    <Chip
                        label={`${filteredSuitCount} total suit${filteredSuitCount !== 1 ? 's' : ''}`}
                        sx={{ bgcolor: '#cffafe', color: '#0e7490', fontWeight: 600, borderRadius: 2 }}
                    />
                    <Chip
                        label={`${pendingSuitCount} pending suit${pendingSuitCount !== 1 ? 's' : ''}`}
                        sx={{
                            bgcolor: pendingSuitCount > 0 ? '#fef3c7' : '#dcfce7',
                            color: pendingSuitCount > 0 ? '#b45309' : '#15803d',
                            fontWeight: 700,
                            borderRadius: 2,
                            border: '1px solid',
                            borderColor: pendingSuitCount > 0 ? '#fde68a' : '#bbf7d0',
                            boxShadow: pendingSuitCount > 0 ? '0 1px 3px rgba(245,158,11,0.2)' : 'none'
                        }}
                    />
                </Box>
            </Box>

            {/* ── Action Bar ── */}
            <Box sx={{ mb: 3, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                {isAdmin ? (
                    <TextField
                        select
                        label="Branch"
                        size="small"
                        value={selectedBranchId}
                        onChange={(e) => {
                            const val = e.target.value;
                            setSelectedBranchId(val);
                            loadBookingsData(filterDateFrom, filterDateTo, searchQuery, filterDeliveryFrom, filterDeliveryTo, filterCustomerId, val);
                        }}
                        sx={{ width: 170, '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                    >
                        <MenuItem value="ALL">All Branches</MenuItem>
                        {branches.map(b => (
                            <MenuItem key={b.id} value={String(b.id)}>{b.name}</MenuItem>
                        ))}
                    </TextField>
                ) : (
                    userBranchId && (
                        <Chip
                            icon={<Store size={14} />}
                            label={branches.find(b => String(b.id) === String(userBranchId))?.name || "My Branch"}
                            sx={{ bgcolor: '#e0e7ff', color: '#3730a3', fontWeight: 700, borderRadius: 2, height: 40 }}
                        />
                    )
                )}
                <TextField
                    placeholder="Name, phone, city, M#…"
                    variant="outlined"
                    size="small"
                    sx={{ width: 240, '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    InputProps={{ startAdornment: (<InputAdornment position="start"><Search size={16} /></InputAdornment>) }}
                />
                <TextField
                    label="Booking From"
                    type="date"
                    size="small"
                    value={filterDateFrom}
                    onChange={(e) => setFilterDateFrom(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    sx={{ width: 155, '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                />
                <TextField
                    label="Booking To"
                    type="date"
                    size="small"
                    value={filterDateTo}
                    onChange={(e) => setFilterDateTo(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    sx={{ width: 155, '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                />
                <TextField
                    label="Delivery From"
                    type="date"
                    size="small"
                    value={filterDeliveryFrom}
                    onChange={(e) => setFilterDeliveryFrom(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    sx={{ width: 155, '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                />
                <TextField
                    label="Delivery To"
                    type="date"
                    size="small"
                    value={filterDeliveryTo}
                    onChange={(e) => setFilterDeliveryTo(e.target.value)}
                    InputLabelProps={{ shrink: true }}
                    sx={{ width: 155, '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                />
                <TextField
                    select
                    label="Suit Status"
                    size="small"
                    value={filterItemStatus}
                    onChange={(e) => setFilterItemStatus(e.target.value)}
                    sx={{ width: 150, '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                >
                    <MenuItem value="">All</MenuItem>
                    <MenuItem value="PENDING">Pending</MenuItem>
                    <MenuItem value="READY">Ready</MenuItem>
                    <MenuItem value="COMPLETED">Completed</MenuItem>
                    <MenuItem value="RETURNED">Returned</MenuItem>
                </TextField>
                <TextField
                    label="Measurement No"
                    size="small"
                    value={filterMeasurementNo}
                    onChange={(e) => setFilterMeasurementNo(e.target.value)}
                    placeholder="e.g. M-001"
                    sx={{ width: 155, '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                />
                <TextField
                    select
                    label="Sort By"
                    size="small"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    sx={{ width: 190, '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                >
                    <MenuItem value="bookingDate_desc">Recent Booking Date</MenuItem>
                    <MenuItem value="deliveryDate_desc">Recent Delivery Date</MenuItem>
                    <MenuItem value="deliveryDate_asc">Earliest Delivery Date</MenuItem>
                    <MenuItem value="bookingNo_desc">Booking No (High → Low)</MenuItem>
                    <MenuItem value="bookingNo_asc">Booking No (Low → High)</MenuItem>
                </TextField>
                <Autocomplete
                    options={customerOptions}
                    getOptionLabel={(option) => option.name || ""}
                    filterOptions={(options, { inputValue }) => {
                        const q = (inputValue || "").toLowerCase().trim();
                        if (!q) return options;
                        return options.filter(c =>
                            (c.name || "").toLowerCase().includes(q) ||
                            (c.measurementNo || "").toLowerCase().includes(q) ||
                            matchesCustomerPhone(c.phone, q) ||
                            (c.address || "").toLowerCase().includes(q)
                        );
                    }}
                    value={(customerOptions || []).find(c => c.id === filterCustomerId) || null}
                    onChange={(_, newValue) => setFilterCustomerId(newValue ? newValue.id : null)}
                    onInputChange={(event, newInputValue, reason) => {
                        if (reason === "input") {
                            setCustomerSearchInput(newInputValue);
                        }
                    }}
                    loading={searchingCustomers}
                    size="small"
                    sx={{ width: 260, '& .MuiOutlinedInput-root': { borderRadius: 2, bgcolor: 'white' } }}
                    renderOption={(props, option) => {
                        const { key, ...rest } = props;
                        return (
                            <li key={key} {...rest}>
                                <Box sx={{ py: 0.3 }}>
                                    <Typography variant="body2" fontWeight={600}>{option.name}</Typography>
                                    <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', mt: 0.2 }}>
                                        {option.phone && <Typography variant="caption" color="text.secondary">{option.phone}</Typography>}
                                        {option.measurementNo && <Typography variant="caption" sx={{ color: '#7c3aed', fontWeight: 600 }}>M# {option.measurementNo}</Typography>}
                                        {option.address && <Typography variant="caption" color="text.secondary" noWrap sx={{ maxWidth: 200 }}>{option.address}</Typography>}
                                    </Box>
                                </Box>
                            </li>
                        );
                    }}
                    renderInput={(params) => (
                        <TextField
                            {...params}
                            label="Customer"
                            InputProps={{
                                ...params.InputProps,
                                endAdornment: (
                                    <>
                                        {searchingCustomers ? <CircularProgress color="inherit" size={20} /> : null}
                                        {params.InputProps.endAdornment}
                                    </>
                                )
                            }}
                        />
                    )}
                />
                <Button
                    size="small"
                    variant="outlined"
                    onClick={() => {
                        const today = getTodayStr();
                        setFilterDateFrom(today);
                        setFilterDateTo(today);
                    }}
                    sx={{ borderRadius: 2, textTransform: 'none', borderColor: '#8b5cf6', color: '#7c3aed', whiteSpace: 'nowrap', fontWeight: 600 }}
                >
                    Today
                </Button>
                {(filterDateFrom || filterDateTo || filterDeliveryFrom || filterDeliveryTo || filterCustomerId || filterItemStatus || filterMeasurementNo) && (
                    <Button
                        size="small"
                        variant="outlined"
                        onClick={() => { setFilterDateFrom(""); setFilterDateTo(""); setFilterDeliveryFrom(""); setFilterDeliveryTo(""); setFilterCustomerId(null); setFilterItemStatus(""); setFilterMeasurementNo(""); }}
                        sx={{ borderRadius: 2, textTransform: 'none', borderColor: '#d1d5db', color: '#6b7280', whiteSpace: 'nowrap' }}
                    >
                        Clear
                    </Button>
                )}
                <Box sx={{ ml: 'auto', display: 'flex', gap: 1 }}>
                    <Button
                        variant="outlined"
                        startIcon={<Printer size={18} />}
                        onClick={handlePrintList}
                        sx={{ borderRadius: 2, textTransform: 'none', whiteSpace: 'nowrap', borderColor: '#0ea5e9', color: '#0ea5e9' }}
                    >
                        Print List ({filteredBookings.length})
                    </Button>
                    {selectedIds.size > 0 && (
                        <Button
                            variant="outlined"
                            startIcon={<Printer size={18} />}
                            onClick={handleBulkPrintClick}
                            sx={{ borderRadius: 2, textTransform: 'none', whiteSpace: 'nowrap', borderColor: '#8b5cf6', color: '#8b5cf6' }}
                        >
                            Print Selected ({selectedIds.size})
                        </Button>
                    )}
                    {true && (
                        <Button
                            variant="contained"
                            startIcon={<Plus size={18} />}
                            onClick={() => openNewBooking()}
                            sx={{
                                borderRadius: 2, textTransform: 'none', px: 3, whiteSpace: 'nowrap',
                                background: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)',
                                boxShadow: '0 4px 14px rgba(139,92,246,0.35)',
                                '&:hover': { background: 'linear-gradient(135deg, #7c3aed 0%, #4f46e5 100%)' }
                            }}
                        >
                            New Booking
                        </Button>
                    )}
                </Box>
            </Box>

            <Dialog
                open={showNewBookingBranchDialog}
                onClose={() => {
                    pendingNewBookingCustomer.current = null;
                    setShowNewBookingBranchDialog(false);
                }}
                fullWidth
                maxWidth="xs"
            >
                <DialogTitle>Select Booking Branch</DialogTitle>
                <DialogContent>
                    <Typography sx={{ mb: 2, textAlign: "right" }} dir="rtl">
                        براہ کرم منتخب کریں کہ نئی بکنگ کس برانچ میں بنانی ہے۔
                    </Typography>
                    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        {allBranches.map(branch => (
                            <Button
                                key={branch.id}
                                variant="outlined"
                                startIcon={<Store size={18} />}
                                onClick={() => {
                                    const customerId = pendingNewBookingCustomer.current;
                                    pendingNewBookingCustomer.current = null;
                                    startNewBooking(branch.id, customerId);
                                }}
                                sx={{ py: 1.5, textTransform: "none" }}
                            >
                                {branch.code} — {branch.name}
                            </Button>
                        ))}
                    </Box>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => {
                        pendingNewBookingCustomer.current = null;
                        setShowNewBookingBranchDialog(false);
                    }}>Cancel</Button>
                </DialogActions>
            </Dialog>

            {/* ── Confirmation Status Filter Tabs (Only Cashier & Admin) ── */}
            {canViewCashierQueues && (
                <Box sx={{ mb: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                    <Tabs
                        value={filterConfirmationTab}
                        onChange={(e, val) => setFilterConfirmationTab(val)}
                        sx={{
                            minHeight: 38,
                            '& .MuiTab-root': {
                                minHeight: 38,
                                py: 0.5,
                                px: 2,
                                textTransform: 'none',
                                fontWeight: 700,
                                fontSize: '0.82rem',
                                borderRadius: 2
                            },
                            '& .MuiTabs-indicator': {
                                borderRadius: 3,
                                height: 3,
                                bgcolor: filterConfirmationTab === 'UNCONFIRMED' ? '#f59e0b' : '#8b5cf6'
                            }
                        }}
                    >
                        <Tab label={`All Bookings (${bookings?.length || 0})`} value="ALL" />
                        <Tab
                            label={
                                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8 }}>
                                    <span>⏳ Awaiting Cashier</span>
                                    {unconfirmedBookingsCount > 0 && (
                                        <Chip
                                            size="small"
                                            label={unconfirmedBookingsCount}
                                            sx={{
                                                height: 19,
                                                fontSize: '0.7rem',
                                                fontWeight: 800,
                                                bgcolor: '#f59e0b',
                                                color: 'white'
                                            }}
                                        />
                                    )}
                                </Box>
                            }
                            value="UNCONFIRMED"
                            sx={{
                                color: unconfirmedBookingsCount > 0 ? '#b45309 !important' : 'inherit',
                                bgcolor: filterConfirmationTab === 'UNCONFIRMED' ? '#fef3c7' : 'transparent'
                            }}
                        />
                        <Tab label="✅ Confirmed Bookings" value="CONFIRMED" />
                    </Tabs>
                </Box>
            )}

            <TableContainer component={Card} elevation={0} sx={{ 
                borderRadius: 3, 
                border: '1px solid', 
                borderColor: 'divider', 
                overflowX: 'auto',
                '&::-webkit-scrollbar': { height: 8 },
                '&::-webkit-scrollbar-track': { bgcolor: '#f1f5f9' },
                '&::-webkit-scrollbar-thumb': { bgcolor: '#cbd5e1', borderRadius: 4, '&:hover': { bgcolor: '#94a3b8' } }
            }}>
                {loadingBookings && <LinearProgress sx={{ height: 3, bgcolor: '#e0e7ff', '& .MuiLinearProgress-bar': { bgcolor: '#7c3aed' } }} />}
                <Table sx={{ minWidth: 1250 }}>
                    <TableHead>
                        <TableRow sx={{ bgcolor: '#f8fafc' }}>
                            <TableCell padding="checkbox">
                                <Checkbox
                                    size="small"
                                    checked={filteredBookings.length > 0 && filteredBookings.every(b => selectedIds.has(b.id))}
                                    indeterminate={selectedIds.size > 0 && !filteredBookings.every(b => selectedIds.has(b.id))}
                                    onChange={(e) => handleSelectAll(e.target.checked)}
                                />
                            </TableCell>
                            <TableCell sx={{ fontWeight: 700, color: '#374151' }}>#</TableCell>
                            <TableCell sx={{ fontWeight: 700, color: '#374151' }}>Book Date</TableCell>
                            <TableCell sx={{ fontWeight: 700, color: '#374151', minWidth: 280 }}>Customer</TableCell>
                            <TableCell sx={{ fontWeight: 700, color: '#374151' }}>Address</TableCell>
                            <TableCell sx={{ fontWeight: 700, color: '#374151' }}>Tailor</TableCell>
                            <TableCell sx={{ fontWeight: 700, color: '#374151' }}>Cutter</TableCell>
                            <TableCell sx={{ fontWeight: 700, color: '#374151' }}>Items</TableCell>
                            <TableCell sx={{ fontWeight: 700, color: '#374151' }}>Delivery</TableCell>
                            <TableCell sx={{ fontWeight: 700, color: '#374151' }}>Status</TableCell>
                            <TableCell sx={{ fontWeight: 700, color: '#374151' }} align="right">Amount</TableCell>
                            <TableCell sx={{ fontWeight: 700, color: '#374151' }} align="right">Actions</TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {filteredBookings.length > 0 ? (
                            paginatedBookings.map((booking) => (
                                <TableRow key={booking.id} sx={{ '&:hover': { bgcolor: '#f9fafb' }, transition: 'background-color 0.15s', bgcolor: selectedIds.has(booking.id) ? '#f5f3ff' : 'inherit' }}>
                                    {/* Checkbox */}
                                    <TableCell padding="checkbox">
                                        <Checkbox size="small" checked={selectedIds.has(booking.id)} onChange={() => handleToggleSelect(booking.id)} />
                                    </TableCell>
                                    {/* # Booking No */}
                                    <TableCell>
                                        <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 700, color: '#7c3aed' }}>
                                            #{booking.bookingNumber || booking.id}
                                            {hasOutdatedMeasurements(booking) && (
                                                <Box sx={{ mt: 0.5 }}>
                                                    <Chip
                                                        size="small"
                                                        color="error"
                                                        label="Measurements Outdated"
                                                        sx={{
                                                            fontWeight: 700,
                                                            fontSize: "0.72rem",
                                                            bgcolor: "#fee2e2",
                                                            color: "#b91c1c",
                                                            border: "1px solid #fca5a5"
                                                        }}
                                                    />
                                                    {canRefreshMeasurements && (<Button
                                                        size="small"
                                                        color="primary"
                                                        onClick={e => {
                                                            e.stopPropagation();
                                                            setMeasurementRefreshBooking(booking);
                                                        }}
                                                        sx={{
                                                            display: "block",
                                                            textTransform: "none",
                                                            fontWeight: 700,
                                                            px: 0,
                                                            mt: 0.5
                                                        }}
                                                    >
                                                        Refresh Measurements
                                                    </Button>)}
                                                </Box>
                                            )}
                                        </Typography>
                                        <Chip
                                            label={booking.bookingType === 'SUIT' ? 'Readymade' : 'Stitching'}
                                            size="small"
                                            sx={{
                                                mt: 0.5, height: 18, fontSize: '0.65rem', borderRadius: 1,
                                                bgcolor: booking.bookingType === 'SUIT' ? '#dbeafe' : '#fef3c7',
                                                color: booking.bookingType === 'SUIT' ? '#1e40af' : '#92400e'
                                            }}
                                        />
                                    </TableCell>
                                    {/* Book Date */}
                                    <TableCell>
                                        <Typography variant="body2">{new Date(booking.bookingDate).toLocaleDateString('en-GB')}</Typography>
                                        {booking.returnDate && (
                                            <Typography variant="caption" color="primary" sx={{ display: 'block' }}>Return: {new Date(booking.returnDate).toLocaleDateString('en-GB')}</Typography>
                                        )}
                                    </TableCell>
                                    {/* Customer */}
                                    <TableCell>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                                            <Avatar variant="rounded" sx={{
                                                width: 34, height: 34, fontSize: '0.85rem', fontWeight: 700,
                                                background: 'linear-gradient(135deg, #8b5cf6 0%, #6366f1 100%)',
                                                color: 'white', borderRadius: 1.5,
                                            }}>
                                                {(booking.customer?.name || '?')[0].toUpperCase()}
                                            </Avatar>
                                            <Box>
                                                <Typography variant="subtitle2" sx={{ fontWeight: 600, lineHeight: 1.2 }}>{booking.customer?.name}</Typography>
                                                {booking.customer?.fatherName && (
                                                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                                                        S/O {booking.customer.fatherName}
                                                    </Typography>
                                                )}
                                                <Typography variant="caption" color="text.secondary">{booking.customer?.phone}</Typography>
                                                {booking.customer?.address && (
                                                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={booking.customer.address}>
                                                        📍 {booking.customer.address}
                                                    </Typography>
                                                )}
                                                {booking.customer?.measurementNo ? (
                                                    <Typography variant="caption" sx={{ display: 'block', color: '#059669', fontWeight: 600 }}>
                                                        M# {booking.customer.measurementNo}
                                                    </Typography>
                                                ) : (
                                                    <Typography variant="caption" sx={{ display: 'block', color: '#9ca3af', fontStyle: 'italic' }}>
                                                        No Meas.
                                                    </Typography>
                                                )}
                                                {booking.billingCustomer && booking.billingCustomer.id !== booking.customerId && (
                                                    <Box sx={{ mt: 0.75, pt: 0.75, borderTop: '1px dashed #cbd5e1' }}>
                                                        <Typography variant="caption" sx={{ display: 'block', color: '#7c3aed', fontWeight: 700 }}>
                                                            Billing Account
                                                        </Typography>
                                                        <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.3 }}>
                                                            {booking.billingCustomer.name}
                                                            {booking.billingCustomer.measurementNo && (
                                                                <Box component="span" sx={{ ml: 0.75, color: '#2563eb', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                                                    M# {booking.billingCustomer.measurementNo}
                                                                </Box>
                                                            )}
                                                        </Typography>
                                                        {booking.billingCustomer.fatherName && (
                                                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                                                                S/O {booking.billingCustomer.fatherName}
                                                            </Typography>
                                                        )}
                                                        {booking.billingCustomer.address && (
                                                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
                                                                {booking.billingCustomer.address}
                                                            </Typography>
                                                        )}
                                                    </Box>
                                                )}
                                            </Box>
                                        </Box>
                                    </TableCell>
                                    {/* Address */}
                                    <TableCell>
                                        <Typography variant="body2" sx={{ maxWidth: 220, fontSize: '0.8rem', color: '#374151', whiteSpace: 'normal', wordBreak: 'break-word', lineHeight: 1.3 }}>
                                            {booking.customer?.address || '—'}
                                        </Typography>
                                    </TableCell>
                                    {/* Tailor */}
                                    <TableCell>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                            <Box sx={{ flex: 1 }}>
                                                {(booking.staff || []).filter(s => s.role === "TAILOR").length > 0 ? (
                                                    (booking.staff || []).filter(s => s.role === "TAILOR").map(s => (
                                                        <Chip key={s.id} label={s.customer?.name} size="small" sx={{ mb: 0.3, mr: 0.3, bgcolor: '#f5f3ff', color: '#7c3aed', height: 20, fontSize: '0.7rem' }} />
                                                    ))
                                                ) : (
                                                    <Chip 
                                                        label="+ Tailor" 
                                                        size="small" 
                                                        onClick={() => handleOpenStaffEdit(booking)} disabled={["CANCELLED", "RETURNED"].includes(booking.status)}
                                                        clickable 
                                                        sx={{ height: 20, fontSize: '0.68rem', bgcolor: '#f3f4f6', color: '#6b7280', '&:hover': { bgcolor: '#ede9fe', color: '#7c3aed' } }} 
                                                    />
                                                )}
                                            </Box>
                                            <Tooltip title="Assign / Edit Tailor & Cutter">
                                                <IconButton size="small" sx={{ color: '#9ca3af', p: 0.25, '&:hover': { color: '#7c3aed' } }} onClick={() => handleOpenStaffEdit(booking)} disabled={["CANCELLED", "RETURNED"].includes(booking.status)}>
                                                    <Pencil size={13} />
                                                </IconButton>
                                            </Tooltip>
                                        </Box>
                                    </TableCell>
                                    {/* Cutter */}
                                    <TableCell>
                                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                            <Box sx={{ flex: 1 }}>
                                                {(booking.staff || []).filter(s => s.role === "CUTTER").length > 0 ? (
                                                    (booking.staff || []).filter(s => s.role === "CUTTER").map(s => (
                                                        <Chip key={s.id} label={s.customer?.name} size="small" sx={{ mb: 0.3, mr: 0.3, bgcolor: '#fef3c7', color: '#92400e', height: 20, fontSize: '0.7rem' }} />
                                                    ))
                                                ) : (
                                                    <Chip 
                                                        label="+ Cutter" 
                                                        size="small" 
                                                        onClick={() => handleOpenStaffEdit(booking)} disabled={["CANCELLED", "RETURNED"].includes(booking.status)}
                                                        clickable 
                                                        sx={{ height: 20, fontSize: '0.68rem', bgcolor: '#f3f4f6', color: '#6b7280', '&:hover': { bgcolor: '#fef3c7', color: '#92400e' } }} 
                                                    />
                                                )}
                                            </Box>
                                            <Tooltip title="Assign / Edit Tailor & Cutter">
                                                <IconButton size="small" sx={{ color: '#9ca3af', p: 0.25, '&:hover': { color: '#d97706' } }} onClick={() => handleOpenStaffEdit(booking)} disabled={["CANCELLED", "RETURNED"].includes(booking.status)}>
                                                    <Pencil size={13} />
                                                </IconButton>
                                            </Tooltip>
                                        </Box>
                                    </TableCell>
                                    {/* Items */}
                                    <TableCell>
                                        {(() => {
                                            const stitchItems = (booking.items || []).filter(i => !i.productId);
                                            const prodItems = (booking.items || []).filter(i => !!i.productId);
                                            const totalSuitQty = stitchItems.reduce((s, i) => s + activeSuitQuantity(i), 0);
                                            const deliveredQty = stitchItems.filter(i => i.itemStatus === "DELIVERED").reduce((s, i) => s + activeSuitQuantity(i), 0);
                                            const remainingQty = Math.max(0, totalSuitQty - deliveredQty);
                                            const isClosed = totalSuitQty > 0 && remainingQty === 0;

                                            const prodQty = prodItems.reduce((s, i) => s + activeSuitQuantity(i), 0);

                                            return (
                                                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.4 }}>
                                                    {totalSuitQty > 0 && (
                                                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.2 }}>
                                                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexWrap: 'wrap' }}>
                                                                <Chip size="small"
                                                                    label={`Total: ${totalSuitQty}`}
                                                                    sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: '#ede9fe', color: '#6d28d9', borderRadius: 1 }} />
                                                                {isClosed ? (
                                                                    <Chip size="small"
                                                                        label="CLOSED"
                                                                        sx={{ height: 20, fontSize: '0.68rem', fontWeight: 800, bgcolor: '#16a34a', color: 'white', borderRadius: 1 }} />
                                                                ) : (
                                                                    <Chip size="small"
                                                                        label={`Rem: ${remainingQty}`}
                                                                        sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: '#fef3c7', color: '#92400e', borderRadius: 1 }} />
                                                                )}
                                                            </Box>
                                                            <Typography variant="caption" sx={{ fontSize: '0.65rem', color: 'text.secondary', display: 'block' }}>
                                                                Delivered: <strong style={{ color: '#15803d' }}>{deliveredQty}</strong> | Rem: <strong style={{ color: remainingQty > 0 ? '#b45309' : '#15803d' }}>{remainingQty}</strong>
                                                            </Typography>
                                                        </Box>
                                                    )}
                                                    {prodQty > 0 && (
                                                        <Chip size="small"
                                                            label={`${prodQty} Product${prodQty > 1 ? 's' : ''}`}
                                                            sx={{ height: 20, fontSize: '0.68rem', fontWeight: 700, bgcolor: '#dbeafe', color: '#1d4ed8', borderRadius: 1 }} />
                                                    )}
                                                    {totalSuitQty === 0 && prodQty === 0 && (
                                                        <Typography variant="caption" color="text.disabled">—</Typography>
                                                    )}
                                                </Box>
                                            );
                                        })()}
                                    </TableCell>
                                    {/* Delivery */}
                                    <TableCell>
                                        <Typography variant="body2">
                                            {booking.deliveryDate ? new Date(booking.deliveryDate).toLocaleDateString('en-GB') : '—'}
                                        </Typography>
                                    </TableCell>
                                    {/* Status */}
                                    <TableCell>
                                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                                            {booking.isConfirmed === false ? (
                                                <Chip
                                                    icon={<Clock size={12} color="#b45309" />}
                                                    label="Awaiting Cashier"
                                                    size="small"
                                                    sx={{
                                                        height: 24,
                                                        fontSize: '0.73rem',
                                                        fontWeight: 800,
                                                        bgcolor: '#fef3c7',
                                                        color: '#b45309',
                                                        border: '1.5px solid #fde68a',
                                                        alignSelf: 'flex-start'
                                                    }}
                                                />
                                            ) : (() => {
                                                if (["CANCELLED", "RETURNED"].includes(booking.status)) {
                                                    return (
                                                        <Chip
                                                            label={booking.status}
                                                            size="small"
                                                            sx={{
                                                                bgcolor: "#fee2e2",
                                                                color: "#b91c1c",
                                                                border: "1px solid #fca5a5",
                                                                fontWeight: 800,
                                                                alignSelf: "flex-start"
                                                            }}
                                                        />
                                                    );
                                                }

                                                const isLocked = isBookingClosedAndPaid(booking);
                                                const stitchItems = (booking.items || []).filter(i => !i.productId);
                                                const totalSuitQty = stitchItems.reduce((s, i) => s + activeSuitQuantity(i), 0);
                                                const deliveredQty = stitchItems.filter(i => i.itemStatus === "DELIVERED").reduce((s, i) => s + activeSuitQuantity(i), 0);
                                                const remainingSuitQty = Math.max(0, totalSuitQty - deliveredQty);
                                                const hasPendingSuits = stitchItems.length > 0 && remainingSuitQty > 0;

                                                return (
                                                    <TextField
                                                        select size="small" value={booking.status}
                                                        disabled={isLocked}
                                                        onChange={(e) => handleStatusUpdate(booking.id, e.target.value)}
                                                        sx={{
                                                            minWidth: 155,
                                                            '& .MuiOutlinedInput-root': {
                                                                bgcolor: getStatusColor(booking.status) + '18',
                                                                borderRadius: 2, fontWeight: 600, fontSize: '0.78rem',
                                                                color: getStatusColor(booking.status),
                                                                '& fieldset': { borderColor: getStatusColor(booking.status) + '60' },
                                                            }
                                                        }}
                                                    >
                                                        {BOOKING_STATUSES.map((s) => {
                                                            const isClosing = s.value === "COMPLETED" || s.value === "PAID" || s.value === "TRANSFERRED_TO_LEDGER";
                                                            const isDisabled = isClosing && hasPendingSuits;
                                                            return (
                                                                <MenuItem key={s.value} value={s.value} disabled={isDisabled || s.value === "CANCELLED"} sx={{ fontSize: '0.82rem' }}>
                                                                    {s.label}{isDisabled ? " (Suits Pending)" : ""}
                                                                </MenuItem>
                                                            );
                                                        })}
                                                    </TextField>
                                                );
                                            })()}
                                            {(() => {
                                                const stitchItems = (booking.items || []).filter(i => !i.productId);
                                                const totalSuitQty = stitchItems.reduce((s, i) => s + activeSuitQuantity(i), 0);
                                                const deliveredQty = stitchItems.filter(i => i.itemStatus === "DELIVERED").reduce((s, i) => s + activeSuitQuantity(i), 0);
                                                const remainingQty = Math.max(0, totalSuitQty - deliveredQty);
                                                if (totalSuitQty > 0 && remainingQty === 0) {
                                                    return (
                                                        <Chip
                                                            label="BOOKING CLOSED"
                                                            size="small"
                                                            sx={{
                                                                height: 18,
                                                                fontSize: '0.62rem',
                                                                fontWeight: 800,
                                                                bgcolor: '#16a34a',
                                                                color: 'white',
                                                                alignSelf: 'flex-start'
                                                            }}
                                                        />
                                                    );
                                                }
                                                return null;
                                            })()}
                                        </Box>
                                    </TableCell>
                                    {/* Amount */}
                                    <TableCell align="right">
                                        {(() => {
                                            const discountAmt = (booking.items || []).reduce((s, i) => s + parseFloat(i.discount || 0), 0);
                                            const adv = parseFloat(booking.advanceAmount || 0);
                                            const rem = parseFloat(booking.remainingAmount || 0);
                                            const total = parseFloat(booking.totalAmount || 0);

                                            let label = "Pending";
                                            let bg = "#fef3c7";
                                            let color = "#92400e";

                                            if (booking.isConfirmed === false) {
                                                label = "Awaiting Cashier";
                                                bg = "#fef3c7";
                                                color = "#b45309";
                                            } else if (rem <= 0 || (adv >= total && total > 0) || booking.billStatus === "Clear" || booking.billStatus === "Clear Bill") {
                                                label = "Clear";
                                                bg = "#d1fae5";
                                                color = "#065f46";
                                            } else if (adv > 0) {
                                                label = "Partially Pending";
                                                bg = "#fee2e2";
                                                color = "#991b1b";
                                            }

                                            return (
                                                <>
                                                    <Typography variant="body2" sx={{ fontWeight: 700 }}>Rs.&nbsp;{total.toFixed(0)}</Typography>
                                                    {discountAmt > 0 && (
                                                        <Typography variant="caption" color="error.main" sx={{ display: 'block', fontWeight: 600 }}>
                                                            Disc: Rs.&nbsp;{discountAmt.toFixed(0)}
                                                        </Typography>
                                                    )}
                                                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>Adv: Rs.&nbsp;{adv.toFixed(0)}</Typography>
                                                    <Typography variant="caption" sx={{ display: 'block', color: rem <= 0 ? '#16a34a' : '#dc2626', fontWeight: 600 }}>Rem: Rs.&nbsp;{rem.toFixed(0)}</Typography>
                                                    <Chip 
                                                        label={label} 
                                                        size="small" 
                                                        sx={{ 
                                                            mt: 0.5, 
                                                            height: 18, 
                                                            fontSize: '0.62rem', 
                                                            fontWeight: 700, 
                                                            bgcolor: bg, 
                                                            color: color 
                                                        }} 
                                                    />
                                                </>
                                            );
                                        })()}
                                    </TableCell>
                                    {/* Actions */}
                                    <TableCell align="right">
                                        <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 0.5, alignItems: 'center' }}>
                                            {booking.isConfirmed === false && canViewCashierQueues && (
                                                <Button
                                                    variant="contained"
                                                    size="small"
                                                    onClick={() => handleOpenConfirmDialog(booking)}
                                                    startIcon={<CheckCircle2 size={14} />}
                                                    sx={{
                                                        bgcolor: '#059669',
                                                        color: 'white',
                                                        fontWeight: 700,
                                                        fontSize: '0.73rem',
                                                        textTransform: 'none',
                                                        borderRadius: 2,
                                                        px: 1.2,
                                                        py: 0.4,
                                                        whiteSpace: 'nowrap',
                                                        boxShadow: '0 2px 6px rgba(5,150,105,0.3)',
                                                        '&:hover': { bgcolor: '#047857' }
                                                    }}
                                                >
                                                    Confirm & Cashier
                                                </Button>
                                            )}
                                            <Tooltip title="View Details">
                                                <IconButton size="small" sx={{ color: '#3b82f6' }} onClick={() => handleViewBooking(booking)}><Eye size={17} /></IconButton>
                                            </Tooltip>
                                            {canView && booking.isConfirmed && booking.historyCount > 0 && (

    <Button
        size="small"
        title={`View history (${booking.historyCount})`}
        aria-label={`View history (${booking.historyCount})`}
        onClick={() => handleBookingHistory(booking)}
        sx={{
            minWidth: 32,
            width: 32,
            height: 32,
            p: 0.5,
            borderRadius: "50%",
            color: booking.historyHasWarning
                ? "error.main"
                : "#2563eb"
        }}
    >
        <BookingHistoryIcon size={20} strokeWidth={2} />
    </Button>

                                            )}
                                            {canEdit &&
                                                !["CANCELLED", "RETURNED"].includes(booking.status) &&
                                                !isBookingClosedAndPaid(booking) && (
                                                <Tooltip title="Edit Booking">
                                                    <IconButton size="small" sx={{ color: '#f59e0b' }} onClick={() => handleEdit(booking)}><Pencil size={17} /></IconButton>
                                                </Tooltip>
                                            )}
                                            {booking.isConfirmed !== false && (() => {
                                                const rem = parseFloat(booking.remainingAmount || 0);
                                                const adv = parseFloat(booking.advanceAmount || 0);
                                                const total = parseFloat(booking.totalAmount || 0);
                                                const isPaymentClear = rem <= 0 || (adv >= total && total > 0) || booking.billStatus === "Clear" || booking.billStatus === "Clear Bill" || booking.status === "PAID";

                                                const stitchingItems = (booking.items || []).filter(i => !i.productId);
                                                const totalSuits = stitchingItems.reduce((sum, i) => sum + activeSuitQuantity(i), 0);
                                                const deliveredSuits = stitchingItems.filter(i => i.itemStatus === "DELIVERED").reduce((sum, i) => sum + activeSuitQuantity(i), 0);
                                                const hasPendingSuits = totalSuits > deliveredSuits;

                                                if (isPaymentClear && hasPendingSuits) {
                                                    return (
                                                        <Tooltip title="Deliver Completed Suits (Full Payment Cleared)">
                                                            <IconButton 
                                                                size="small" 
                                                                sx={{ 
                                                                    color: '#059669',
                                                                    bgcolor: '#ecfdf5',
                                                                    border: '1px solid #a7f3d0',
                                                                    '&:hover': { bgcolor: '#d1fae5' }
                                                                }} 
                                                                onClick={() => handleOpenPayDialog(booking)}
                                                                disabled={["CANCELLED", "RETURNED"].includes(booking.status)}
                                                            >
                                                                <PackageCheck size={17} />
                                                            </IconButton>
                                                        </Tooltip>
                                                    );
                                                }

                                                if (!canReceivePayment) {
                                                    return null;
                                                }

                                                return (
                                                    <Tooltip title={isPaymentClear ? "Payment & Delivery Complete" : "Pay / Clear Bill"}>
                                                        <span>
                                                            <IconButton 
                                                                size="small" 
                                                                disabled={(isPaymentClear && !hasPendingSuits) || ["CANCELLED", "RETURNED"].includes(booking.status)}
                                                                sx={{ 
                                                                    color: (isPaymentClear && !hasPendingSuits) ? '#cbd5e1' : '#10b981',
                                                                    '&.Mui-disabled': {
                                                                        color: '#cbd5e1'
                                                                    }
                                                                }} 
                                                                onClick={() => handleOpenPayDialog(booking)}
                                                            >
                                                                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /></svg>
                                                            </IconButton>
                                                        </span>
                                                    </Tooltip>
                                                );
                                            })()}
                                            <Tooltip title="Print">
                                                <IconButton size="small" color="primary" onClick={() => handlePrintClick(booking)}><Printer size={17} /></IconButton>
                                            </Tooltip>
                                            {isAdmin && booking.isConfirmed === false &&
                                                !["CANCELLED", "RETURNED"].includes(booking.status) && (
                                                <Tooltip title="Delete Booking">
                                                    <IconButton size="small" color="error" onClick={() => handleDelete(booking.id)}><Trash2 size={17} /></IconButton>
                                                </Tooltip>
                                            )}
                                        </Box>
                                    </TableCell>
                                </TableRow>
                            ))
                        ) : (
                            <TableRow>
                                <TableCell colSpan={12} align="center" sx={{ py: 8 }}>
                                    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5 }}>
                                        <ShoppingCart size={40} style={{ opacity: 0.25 }} />
                                        <Typography color="text.secondary" fontWeight={500}>No bookings found.</Typography>
                                        <Typography variant="caption" color="text.disabled">Try adjusting your search or create a new booking.</Typography>
                                    </Box>
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
                <TablePagination
                    rowsPerPageOptions={[10, 25, 50, 100]}
                    component="div"
                    count={filteredBookings.length}
                    rowsPerPage={rowsPerPage}
                    page={page}
                    onPageChange={(_, newPage) => setPage(newPage)}
                    onRowsPerPageChange={(e) => {
                        setRowsPerPage(parseInt(e.target.value, 10));
                        setPage(0);
                    }}
                    sx={{ borderTop: '1px solid', borderColor: 'divider' }}
                />
            </TableContainer>

            {measurementRefreshBooking && (
                <MeasurementSyncDialog
                    customerId={measurementRefreshBooking.customerId}
                    branchId={
                        measurementRefreshBooking.branchId ??
                        (selectedBranchId !== "ALL"
                            ? Number(selectedBranchId)
                            : null)
                    }
                    bookingId={measurementRefreshBooking.id}
                    onClose={() => setMeasurementRefreshBooking(null)}
                    onUpdated={async result => {
                        setShowForm(false);
                        resetForm();
                        setSuccessMessage(
                            `${result.updatedSuits} suits updated successfully.`
                        );
                        await loadBookingsData(
                            filterDateFrom,
                            filterDateTo,
                            searchQuery,
                            filterDeliveryFrom,
                            filterDeliveryTo,
                            filterCustomerId,
                            selectedBranchId
                        );
                    }}
                />
            )}

            {/* ── Inline Staff Edit Dialog ── */}
            <Dialog open={historyOpen} onClose={() => setHistoryOpen(false)} maxWidth="md" fullWidth>
                <DialogTitle>Booking History — {historyTitle}</DialogTitle>
                <DialogContent dividers>
                    <p>{historyMessage}</p>
                    {historyRows.map(row => row.eventType === "MEASUREMENT_UPDATE" ? (
                        <Box key={row.id} sx={{
                            p: 2, mb: 2,
                            border: "1px solid #f59e0b",
                            borderRadius: 2
                        }}>
                            <Typography fontWeight={800} color="warning.main">
                                Measurements Updated
                            </Typography>
                            <Typography dir="rtl">
                                گاہک کے نئے ناپ باقی سوٹوں پر لاگو کیے گئے۔
                            </Typography>
                            <Typography fontSize={14}>
                                Updated by: {row.editorName}
                            </Typography>
                            <Typography fontSize={13}>
                                {new Date(row.createdAt).toLocaleString(
                                    "en-PK", { timeZone: "Asia/Karachi" }
                                )}
                            </Typography>
                            <Typography fontWeight={600}>
                                Suits updated: {row.updatedSuits}
                            </Typography>

                            {(row.beforeData || []).map(before => {
                                const after = (row.afterData || []).find(
                                    item => item.itemId === before.itemId
                                );

                                if (!after) return null;

                                const fields = Object.keys(
                                    before.measurements || {}
                                ).filter(key =>
                                    before.measurements[key] !==
                                    after.measurements?.[key]
                                );

                                return (
                                    <Box key={before.itemId} sx={{ mt: 2 }}>
                                        <Typography fontWeight={600}>
                                            Quantity: {before.quantity}
                                        </Typography>
                                        {fields.map(key => (
                                            <Typography key={key} fontSize={14}>
                                                {key.replaceAll("_", " ")}:
                                                {" "}
                                                {before.measurements[key] ?? "—"}
                                                {" → "}
                                                {after.measurements?.[key] ?? "—"}
                                            </Typography>
                                        ))}
                                    </Box>
                                );
                            })}
                        </Box>
                    ) : row.eventType === "PAYMENT_VOID" ? (
                        <Box key={row.id} sx={{
                            p: 2,
                            mb: 2,
                            border: "1px solid #fecaca",
                            borderRadius: 2,
                            bgcolor: "#fffafa"
                        }}>
                            <Typography fontWeight={800}
                                fontSize={16} color="error.main">
                                Payment Voided
                            </Typography>

                            <Typography fontWeight={600}>
                                Receipt: {row.receiptNo}
                            </Typography>

                            <Typography fontSize={13} color="text.secondary">
                                {new Date(row.createdAt).toLocaleString(
                                    "en-PK", {timeZone: "Asia/Karachi"}
                                )}
                            </Typography>

                            <Typography fontSize={14}>
                                Voided by: {row.editorName}
                            </Typography>

                            <Divider sx={{ my: 1.5 }} />

                            <Typography fontWeight={700} color="error.main">
                                Original Receipt: Rs. {Number(row.originalAmount).toLocaleString("en-PK")}
                            </Typography>

                            {row.bookingAmount != null && (
                                <Typography fontWeight={600}>
                                    Booking Payment: Rs. {Number(row.bookingAmount).toLocaleString("en-PK")}
                                </Typography>
                            )}

                            <Typography fontWeight={700}>
                                {row.voidType === "RESTORE_BALANCE"
                                    ? "Void & Restore Customer Balance"
                                    : "Void & Keep Customer Balance"}
                            </Typography>

                            <Typography fontSize={14} sx={{ mt: 1 }}>
                                Customer Balance: Rs. {Number(row.customerBalanceBefore).toLocaleString("en-PK")}
                                {" → Rs. "}
                                {Number(row.customerBalanceAfter).toLocaleString("en-PK")}
                            </Typography>

                            <Typography fontSize={14} sx={{ mt: 1 }}>
                                Reason: {row.reason}
                            </Typography>
                        </Box>
                    ) : row.eventType === "SALE_RETURN" ? (
                        <Box key={row.id} sx={{
                            p: 2,
                            mb: 2,
                            border: "1px solid #fecaca",
                            borderRadius: 2,
                            bgcolor: "#fffafa"
                        }}>
                            <Typography fontWeight={800}
                                fontSize={16} color="error.main">
                                Sale Return / Cancellation
                            </Typography>

                            <Typography fontWeight={600}>
                                {row.returnNumber}
                            </Typography>

                            <Typography fontSize={13} color="text.secondary">
                                {new Date(row.createdAt).toLocaleString(
                                    "en-PK", {timeZone: "Asia/Karachi"}
                                )}
                            </Typography>

                            <Typography fontSize={14}>
                                Processed by: {row.editorName}
                            </Typography>

                            <Divider sx={{ my: 1.5 }} />

                            {(row.items || []).map(item => (
                                <Box key={item.id} sx={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    gap: 2,
                                    py: 0.75
                                }}>
                                    <Box>
                                        <Typography fontWeight={600}>
                                            {item.name}
                                        </Typography>
                                        <Typography fontSize={13}
                                            color="error.main">
                                            {item.productId
                                                ? "Returned"
                                                : "Cancelled"} Qty: {Number(item.quantity)}
                                        </Typography>
                                    </Box>

                                    <Typography fontWeight={700}>
                                        Rs. {Number(item.totalPrice).toLocaleString("en-PK")}
                                    </Typography>
                                </Box>
                            ))}

                            <Divider sx={{ my: 1.5 }} />

                            <Typography fontWeight={700}>
                                Return Value: Rs. {Number(row.returnAmount).toLocaleString("en-PK")}
                            </Typography>

                            <Typography fontWeight={700}
                                color="error.main">
                                Cash Refunded: {row.cashRefundAmount == null
                                    ? "Not recorded"
                                    : `Rs. ${Number(row.cashRefundAmount).toLocaleString("en-PK")}`}
                            </Typography>

                            {row.notes && (
                                <Typography sx={{ mt: 1 }} fontSize={14}>
                                    Reason / Notes: {row.notes}
                                </Typography>
                            )}
                        </Box>
                    ) : (
                        <div key={row.id} style={{borderBottom: "1px solid #ddd", padding: 12}}>
                            <Typography fontWeight={800} fontSize={16}
                                color="primary.main">
                                Booking Edited
                            </Typography>
                            <strong>{row.editorName}</strong>
                            <p>{new Date(row.createdAt).toLocaleString("en-PK", {timeZone: "Asia/Karachi"})}</p>
                            <p>Bill: Rs. {row.previousTotal} → {row.revisedTotal}</p>
                            <p>Discount: Rs. {row.previousDiscount} → {row.revisedDiscount}</p>
                            <p>Adjustment: Rs. {row.adjustment}</p>
                            <p>Billing Account: {row.billingCustomerId}</p>
                            {(() => {
                                const changes = getBookingHistoryChanges(
                                    row.beforeData, row.afterData
                                );

                                const renderChanges = (entries) => (
                                    <Box sx={{ overflowX: "auto", mb: 2 }}>
                                        <Box component="table" sx={{
                                            width: "100%",
                                            borderCollapse: "collapse",
                                            fontSize: 13,
                                            "& th, & td": {
                                                p: 1,
                                                borderBottom: "1px solid",
                                                borderColor: "divider",
                                                textAlign: "left",
                                                overflowWrap: "anywhere"
                                            }
                                        }}>
                                            <thead>
                                                <tr>
                                                    <th>Changed Field</th>
                                                    <th>Previous</th>
                                                    <th>Revised</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {entries.map((entry, index) => (
                                                    <tr key={index}>
                                                        <td>{entry.field}</td>
                                                        <td style={{color: "#b91c1c"}}>
                                                            {entry.before}
                                                        </td>
                                                        <td style={{color: "#15803d", fontWeight: 600}}>
                                                            {entry.after}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </Box>
                                    </Box>
                                );

                                return (
                                    <Box sx={{ mt: 2 }}>
                                        {changes.incomplete && (
                                            <Typography color="warning.main" fontSize={13}>
                                                Complete historical details are unavailable.
                                            </Typography>
                                        )}

                                        {changes.bookingChanges.length > 0 && (
                                            <>
                                                <Typography fontWeight={700} sx={{ mb: 1 }}>
                                                    Booking Changes
                                                </Typography>
                                                {renderChanges(changes.bookingChanges)}
                                            </>
                                        )}

                                        {changes.modified.map((item, index) => (
                                            <Box key={index} sx={{ mb: 2 }}>
                                                <Typography fontWeight={700} color="primary.main">
                                                    Modified: {item.name}
                                                </Typography>
                                                {renderChanges(item.changes)}
                                            </Box>
                                        ))}

                                        {changes.removed.map((item, index) => (
                                            <Box key={`removed-${index}`} sx={{
                                                bgcolor: "#fef2f2",
                                                border: "1px solid #fecaca",
                                                borderRadius: 1,
                                                p: 1.5,
                                                mb: 1
                                            }}>
                                                <Typography fontWeight={700} color="error.main">
                                                    Removed: {item.name}
                                                </Typography>
                                                <Typography fontSize={13} color="#991b1b">
                                                    Quantity: {item.quantity}
                                                    {" | Amount: Rs. "}
                                                    {Number(item.totalPrice).toLocaleString("en-PK")}
                                                </Typography>
                                            </Box>
                                        ))}

                                        {changes.added.map((item, index) => (
                                            <Box key={`added-${index}`} sx={{
                                                bgcolor: "#f0fdf4",
                                                border: "1px solid #bbf7d0",
                                                borderRadius: 1,
                                                p: 1.5,
                                                mb: 1
                                            }}>
                                                <Typography fontWeight={700} color="#15803d">
                                                    Added: {item.name}
                                                </Typography>
                                                <Typography fontSize={13} color="#166534">
                                                    Quantity: {item.quantity}
                                                    {" | Amount: Rs. "}
                                                    {Number(item.totalPrice).toLocaleString("en-PK")}
                                                </Typography>
                                            </Box>
                                        ))}

                                        {!changes.incomplete &&
                                            !changes.bookingChanges.length &&
                                            !changes.modified.length &&
                                            !changes.added.length &&
                                            !changes.removed.length && (
                                                <Typography color="text.secondary" fontSize={13}>
                                                    No changes in the displayed booking fields.
                                                </Typography>
                                            )}
                                    </Box>
                                );
                            })()}
                        </div>
                    ))}
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setHistoryOpen(false)}>Close</Button>
                </DialogActions>
            </Dialog>

            <Dialog open={staffEditOpen} onClose={() => setStaffEditOpen(false)} maxWidth="sm" fullWidth PaperProps={{ sx: { borderRadius: 3 } }}>
                <DialogTitle sx={{ fontWeight: 700, borderBottom: '1px solid', borderColor: 'divider', pb: 2 }}>
                    <Box>
                        <Typography variant="h6" fontWeight={700}>Edit Staff — Booking #{staffEditBooking?.id}</Typography>
                        <Typography variant="caption" color="text.secondary">You can assign multiple tailors and multiple cutters</Typography>
                    </Box>
                </DialogTitle>
                <DialogContent sx={{ pt: '20px !important' }}>
                    <Grid container spacing={2}>
                        <Grid size={{ xs: 12 }}>
                            <Autocomplete
                                multiple
                                options={tailors || []}
                                getOptionLabel={(option) => option.name || ""}
                                isOptionEqualToValue={(option, value) => option.id === value.id}
                                value={staffEditTailorIds}
                                onChange={(_, newValue) => setStaffEditTailorIds(newValue)}
                                renderTags={(value, getTagProps) =>
                                    value.map((option, index) => {
                                        const { key, ...tagProps } = getTagProps({ index });
                                        return <Chip key={key} label={option.name} size="small" {...tagProps} sx={{ bgcolor: '#f5f3ff', color: '#7c3aed' }} />;
                                    })
                                }
                                renderInput={(params) => <TextField {...params} label="Tailor(s)" size="small" fullWidth
                                    helperText={`${staffEditTailorIds.length} tailor(s) assigned`} />}
                            />
                        </Grid>
                        <Grid size={{ xs: 12 }}>
                            <Autocomplete
                                multiple
                                options={cutters || []}
                                getOptionLabel={(option) => option.name || ""}
                                isOptionEqualToValue={(option, value) => option.id === value.id}
                                value={staffEditCutterIds}
                                onChange={(_, newValue) => setStaffEditCutterIds(newValue)}
                                renderTags={(value, getTagProps) =>
                                    value.map((option, index) => {
                                        const { key, ...tagProps } = getTagProps({ index });
                                        return <Chip key={key} label={option.name} size="small" {...tagProps} sx={{ bgcolor: '#fef3c7', color: '#92400e' }} />;
                                    })
                                }
                                renderInput={(params) => <TextField {...params} label="Cutter(s)" size="small" fullWidth
                                    helperText={`${staffEditCutterIds.length} cutter(s) assigned`} />}
                            />
                        </Grid>
                    </Grid>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2.5 }}>
                    <Button onClick={() => setStaffEditOpen(false)} sx={{ textTransform: 'none' }}>Cancel</Button>
                    <Button variant="contained" onClick={handleStaffEditSave}
                        sx={{ textTransform: 'none', bgcolor: '#8b5cf6', '&:hover': { bgcolor: '#7c3aed' } }}>
                        Save Staff
                    </Button>
                </DialogActions>
            </Dialog>

            {/* Print type picker dialog */}
            <Dialog open={printDialogOpen} onClose={() => setPrintDialogOpen(false)} maxWidth="xs" fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}>
                <DialogTitle sx={{ fontWeight: 700, borderBottom: '1px solid', borderColor: 'divider', pb: 2 }}>Select Print Option</DialogTitle>
                <DialogContent sx={{ pt: '20px !important' }}>
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        {isBulkPrint ? (
                            <>
                                <Button variant="outlined" size="large" startIcon={<BookText />}
                                    onClick={() => handlePrintConfirm('MERGED_BILL')}
                                    sx={{ justifyContent: 'flex-start', py: 1.5, borderRadius: 2, textTransform: 'none' }}>
                                    Print Merged Bill / Invoice
                                </Button>
                                <Button variant="outlined" size="large" startIcon={<BookText />}
                                    onClick={() => handlePrintConfirm('BILL')}
                                    sx={{ justifyContent: 'flex-start', py: 1.5, borderRadius: 2, textTransform: 'none' }}>
                                    Print Separate Bills / Invoices
                                </Button>
                            </>
                        ) : (
                            <Button variant="outlined" size="large" startIcon={<BookText />}
                                onClick={() => handlePrintConfirm('BILL')}
                                sx={{ justifyContent: 'flex-start', py: 1.5, borderRadius: 2, textTransform: 'none' }}>
                                Print Bill / Invoice
                            </Button>
                        )}
                        <Button variant="outlined" size="large" startIcon={<Ruler />}
                            onClick={() => handlePrintConfirm('STITCHING')}
                            sx={{ justifyContent: 'flex-start', py: 1.5, borderRadius: 2, textTransform: 'none' }}>
                            {isBulkPrint ? "Print Stitching Details (Separate)" : "Print Stitching Details"}
                        </Button>
                    </Box>
                </DialogContent>
            </Dialog>

            <Dialog open={viewOpen} onClose={() => setViewOpen(false)} maxWidth="md" fullWidth dir="rtl">
                <DialogTitle sx={{ bgcolor: '#8b5cf6', color: 'white', py: 2 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Typography variant="h6" fontWeight="bold" className="font-urdu">بکنگ کی تفصیلات</Typography>
                        <IconButton onClick={() => setViewOpen(false)} sx={{ color: 'white' }}>
                            <XIcon size={20} />
                        </IconButton>
                    </Box>
                </DialogTitle>
                <DialogContent sx={{ p: 3 }}>
                    {selectedBooking && (
                        <Box sx={{ mt: 2 }}>
                            <Grid container spacing={3}>
                                <Grid size={{ xs: 12, md: 6 }}>
                                    <Card variant="outlined" sx={{ p: 2 }}>
                                        <Typography variant="subtitle1" fontWeight="bold" sx={{ mb: 1 }} className="font-urdu">گاہک کی معلومات</Typography>
                                        <Typography variant="body2" sx={{ mb: 0.5 }}><strong>نام:</strong> {selectedBooking.customer?.name}</Typography>
                                        <Typography variant="body2" sx={{ mb: 0.5 }}><strong>فون:</strong> {selectedBooking.customer?.phone}</Typography>
                                        <Typography variant="body2" sx={{ mb: 0.5 }}><strong>پتہ:</strong> {selectedBooking.customer?.address}</Typography>
                                        {selectedBooking.billingCustomer && selectedBooking.billingCustomer.id !== selectedBooking.customerId && (
                                            <Box sx={{ mt: 1, pt: 1, borderTop: '1px dashed #e5e7eb' }}>
                                                <Typography variant="caption" color="#8b5cf6" fontWeight={700}>Billing Account</Typography>
                                                <Typography variant="body2"><strong>Name:</strong> {selectedBooking.billingCustomer.name}</Typography>
                                                {selectedBooking.billingCustomer.fatherName && (
                                                    <Typography variant="body2"><strong>Father Name:</strong> {selectedBooking.billingCustomer.fatherName}</Typography>
                                                )}
                                                {selectedBooking.billingCustomer.measurementNo && (
                                                    <Typography variant="body2" sx={{ color: '#2563eb', fontWeight: 600 }}>
                                                        M# {selectedBooking.billingCustomer.measurementNo}
                                                    </Typography>
                                                )}
                                                {selectedBooking.billingCustomer.address && (
                                                    <Typography variant="body2"><strong>Address:</strong> {selectedBooking.billingCustomer.address}</Typography>
                                                )}
                                            </Box>
                                        )}
                                    </Card>
                                </Grid>
                                <Grid size={{ xs: 12, md: 6 }}>
                                    <Card variant="outlined" sx={{ p: 2 }}>
                                        <Typography variant="subtitle1" fontWeight="bold" sx={{ mb: 1 }} className="font-urdu">آرڈر کی معلومات</Typography>
                                        <Typography variant="body2" sx={{ mb: 0.5 }}>
                                            <strong>بکنگ نمبر:</strong> {selectedBooking.id}
                                        </Typography>
                                        <Typography variant="body2" sx={{ mb: 0.5 }}>
                                            <strong>برانچ / Branch:</strong> {selectedBooking.branch?.name || (branches.find(b => b.id === selectedBooking.branchId)?.name) || (branches[0]?.name) || 'Main Branch - Dinga'}
                                        </Typography>
                                        <Typography variant="body2" sx={{ mb: 0.5 }}><strong>تاریخ بکنگ:</strong> {new Date(selectedBooking.bookingDate).toLocaleDateString('en-GB')}</Typography>
                                        <Typography variant="body2" sx={{ mb: 0.5 }}><strong>ڈیلیوری کی تاریخ:</strong> {selectedBooking.deliveryDate ? new Date(selectedBooking.deliveryDate).toLocaleDateString('en-GB') : '-'}</Typography>
                                        <Typography variant="body2"><strong>ٹرائل کی تاریخ:</strong> {selectedBooking.trialDate ? new Date(selectedBooking.trialDate).toLocaleDateString('en-GB') : '-'}</Typography>
                                    </Card>
                                </Grid>
                            </Grid>

                            <Grid container spacing={3} sx={{ mt: 1 }}>
                                <Grid size={{ xs: 12, md: 6 }}>
                                    <Card variant="outlined" sx={{ p: 2 }}>
                                        <Typography variant="subtitle1" fontWeight="bold" sx={{ mb: 1 }} className="font-urdu">درزی کی تفصیلات</Typography>
                                        {selectedBooking.tailor ? (
                                            <Box>
                                                <Typography variant="body2"><strong>نام:</strong> {selectedBooking.tailor.name}</Typography>
                                                <Typography variant="body2" color="textSecondary"><strong>عہدہ:</strong> {selectedBooking.tailor.role}</Typography>
                                            </Box>
                                        ) : (
                                            <Typography variant="body2" color="textSecondary">درزی منتخب نہیں ہے</Typography>
                                        )}
                                    </Card>
                                </Grid>
                                <Grid size={{ xs: 12, md: 6 }}>
                                    <Card variant="outlined" sx={{ p: 2 }}>
                                        <Typography variant="subtitle1" fontWeight="bold" sx={{ mb: 1 }}>Cutter Details</Typography>
                                        {selectedBooking.cutter ? (
                                            <Box>
                                                <Typography variant="body2"><strong>Name:</strong> {selectedBooking.cutter.name}</Typography>
                                                <Typography variant="body2" color="textSecondary"><strong>Role:</strong> {selectedBooking.cutter.role}</Typography>
                                            </Box>
                                        ) : (
                                            <Typography variant="body2" color="textSecondary">No Cutter Selected</Typography>
                                        )}
                                    </Card>
                                </Grid>
                            </Grid>

                            <Divider sx={{ my: 3 }}><Typography>Products / Items</Typography></Divider>
                            <TableContainer component={Paper} variant="outlined">
                                <Table size="small">
                                    <TableHead sx={{ bgcolor: '#f9fafb' }}>
                                        <TableRow>
                                            <TableCell sx={{ fontWeight: 600 }}>Product</TableCell>
                                            <TableCell sx={{ fontWeight: 600 }}>Stitching Options</TableCell>
                                            <TableCell align="right" sx={{ fontWeight: 600 }}>Total</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {selectedBooking.items?.map((item, idx) => {
                                            const statusColors = { PENDING: "#f59e0b", READY: "#10b981", COMPLETED: "#059669", RETURNED: "#ef4444", DELIVERED: "#059669", CANCELLED: "#ef4444" };
                                            const sc = statusColors[item.itemStatus || "PENDING"] || "#6b7280";
                                            const isWskot = item.stitchingType === "WAISTCOAT" || (!item.qameez_lambai && item.wskot_lambai);
                                            const isStitch = (item.selectedOptions || []).length > 0 || !item.productId;
                                            const itemType = isStitch ? (isWskot ? "Waistcoat" : "Suit") : "";
                                            return (
                                                <TableRow key={idx}>
                                                    <TableCell sx={{ fontWeight: 600, verticalAlign: 'top' }}>
                                                        {itemType ? `${itemType} ` : ""}{item.product?.name || (isStitch ? "Custom Stitching" : "Product")}
                                                    </TableCell>
                                                    <TableCell>
                                                        {(item.selectedOptions || []).length > 0 ? (
                                                            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                                                                {item.selectedOptions.map(so => (
                                                                    <Chip key={so.id} size="small"
                                                                        label={`${so.stitchingOption?.name} – Rs.${formatMoney(parseFloat(so.price))}`}
                                                                        sx={{ bgcolor: '#f5f3ff', color: '#7c3aed', fontSize: '0.7rem', height: 20 }} />
                                                                ))}
                                                            </Box>
                                                        ) : (
                                                            <Typography variant="caption" color="text.disabled">No options</Typography>
                                                        )}
                                                        {item.itemNote && (
                                                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, fontStyle: 'italic' }}>
                                                                Note: {item.itemNote}
                                                            </Typography>
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
                                                        <Chip size="small" label={item.itemStatus || "PENDING"}
                                                            sx={{ bgcolor: sc + '22', color: sc, fontWeight: 700, fontSize: '0.7rem', height: 20 }} />
                                                    </TableCell>
                                                    <TableCell align="right">Rs. {parseFloat(item.totalPrice).toFixed(0)}</TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </TableContainer>

                            <Box sx={{ display: 'flex', justifyContent: 'flex-start', mt: 2 }}>
                                <Box sx={{ width: 250 }}>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                        <Typography variant="body2">Total Amount:</Typography>
                                        <Typography variant="body1" fontSize={16} fontWeight="bold">Rs. {formatMoney(selectedBooking.totalAmount)}</Typography>
                                    </Box>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                                        <Typography variant="body2">Advance:</Typography>
                                        <Typography variant="body1" fontSize={16} fontWeight="bold">Rs. {formatMoney(selectedBooking.advanceAmount)}</Typography>
                                    </Box>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid #ddd', pt: 1 }}>
                                        <Typography variant="body2">Remaining:</Typography>
                                        <Typography variant="body1" fontSize={16} fontWeight="bold" color={parseFloat(selectedBooking.remainingAmount || 0) <= 0 ? "success.main" : "error"}>Rs. {formatMoney(selectedBooking.remainingAmount)}</Typography>
                                    </Box>
                                </Box>
                            </Box>

                            {/* Transactions & Receiving History */}
                            {selectedBooking.ledgerEntries && selectedBooking.ledgerEntries.length > 0 && (
                                <Box sx={{ mt: 3 }}>
                                    <Divider sx={{ mb: 2 }}><Typography fontWeight={700} color="text.secondary">Transactions & Receiving History</Typography></Divider>
                                    <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                                        <Table size="small">
                                            <TableHead sx={{ bgcolor: '#f8fafc' }}>
                                                <TableRow>
                                                    <TableCell sx={{ fontWeight: 700 }}>Date</TableCell>
                                                    <TableCell sx={{ fontWeight: 700 }}>Type</TableCell>
                                                    <TableCell sx={{ fontWeight: 700 }}>Description</TableCell>
                                                    <TableCell align="right" sx={{ fontWeight: 700 }}>Amount</TableCell>
                                                </TableRow>
                                            </TableHead>
                                            <TableBody>
                                                {selectedBooking.ledgerEntries.map((entry) => (
                                                    <TableRow key={entry.id}>
                                                        <TableCell sx={{ fontSize: '0.8rem' }}>
                                                            {entry.entryDate ? new Date(entry.entryDate).toLocaleDateString('en-GB') : '—'}
                                                        </TableCell>
                                                        <TableCell>
                                                            <Chip
                                                                size="small"
                                                                label={entry.type === 'CREDIT' ? 'RECEIVING' : 'DEBIT'}
                                                                sx={{
                                                                    height: 20,
                                                                    fontSize: '0.68rem',
                                                                    fontWeight: 700,
                                                                    bgcolor: entry.type === 'CREDIT' ? '#dcfce7' : '#fee2e2',
                                                                    color: entry.type === 'CREDIT' ? '#15803d' : '#b91c1c'
                                                                }}
                                                            />
                                                        </TableCell>
                                                        <TableCell sx={{ fontSize: '0.82rem' }}>{entry.description}</TableCell>
                                                        <TableCell align="right" sx={{ fontWeight: 700, fontSize: '0.85rem', color: entry.type === 'CREDIT' ? '#15803d' : '#0f172a' }}>
                                                            Rs. {formatMoney(parseFloat(entry.amount || 0))}
                                                        </TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    </TableContainer>
                                </Box>
                            )}
                        </Box>
                    )}
                </DialogContent>
                <DialogActions sx={{ p: 2 }}>
                    <Button onClick={() => setViewOpen(false)} variant="outlined" sx={{ color: '#8b5cf6', borderColor: '#8b5cf6' }}>Close</Button>
                </DialogActions>
            </Dialog>

            <Snackbar
                open={!!error || !!successMessage}
                autoHideDuration={6000}
                onClose={() => { setError(''); setSuccessMessage(''); }}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
            >
                <Alert severity={error ? 'error' : 'success'} variant="filled" sx={{ borderRadius: 2 }}
                    onClose={() => { setError(''); setSuccessMessage(''); }}>
                    {error || successMessage}
                </Alert>
            </Snackbar>

            {/* ═══════════════════════════════════════════════
                PRINT LAYOUTS — hidden on screen, shown on print
            ═══════════════════════════════════════════════ */}
            {(printBooking || bulkPrintBookings.length > 0) && (
                <div id="printable-section" style={{ display: 'none' }}>
                    {/* Single booking print */}
                    {printBooking && (
                        <div className="print-page">
                            {printType === 'BILL'
                                ? <CustomerBill booking={printBooking} branch={(allBranches || []).find(b => String(b.id) === String(printBooking.branchId || printBooking.branch?.id)) || printBooking.branch || allBranches[0]} />
                                : <TailorTicket 
                                    booking={printBooking} 
                                    branch={(allBranches || []).find(b => String(b.id) === String(printBooking.branchId || printBooking.branch?.id)) || printBooking.branch || allBranches[0]}
                                    measurements={
                                        (customerMeasurements && customerMeasurements.customerId === printBooking.customerId)
                                            ? customerMeasurements
                                            : (printBooking.customer?.measurements?.[0] || null)
                                    } 
                                  />
                            }
                        </div>
                    )}
                    {/* Bulk print */}
                    {bulkPrintBookings.length > 0 && (
                        printType === 'MERGED_BILL' ? (
                            <div className="print-page">
                                <MergedCustomerBill 
                                    bookings={bulkPrintBookings} 
                                    branch={(allBranches || []).find(b => String(b.id) === String(bulkPrintBookings[0]?.branchId || bulkPrintBookings[0]?.branch?.id)) || bulkPrintBookings[0]?.branch || allBranches[0]}
                                />
                            </div>
                        ) : (
                            bulkPrintBookings.map((bk) => (
                                <div key={bk.id} className="print-page">
                                    {printType === 'BILL'
                                        ? <CustomerBill booking={bk} branch={(allBranches || []).find(b => String(b.id) === String(bk.branchId || bk.branch?.id)) || bk.branch || allBranches[0]} />
                                        : <TailorTicket 
                                            booking={bk} 
                                            branch={(allBranches || []).find(b => String(b.id) === String(bk.branchId || bk.branch?.id)) || bk.branch || allBranches[0]}
                                            measurements={bk.customer?.measurements?.[0] || null} 
                                          />
                                    }
                                </div>
                            ))
                        )
                    )}
                </div>
            )}

            <GlobalStyles styles={{
                '@page': {
                    size: (printType === 'BILL' || printType === 'MERGED_BILL') ? '80mm auto' : 'A4 portrait',
                    margin: (printType === 'BILL' || printType === 'MERGED_BILL') ? '0mm' : '10mm',
                },
                '@media print': {
                    'html, body': {
                        width: (printType === 'BILL' || printType === 'MERGED_BILL') ? '80mm !important' : 'auto !important',
                        margin: '0 !important',
                        padding: '0 !important',
                        height: 'auto !important',
                        overflow: 'visible !important',
                        backgroundColor: 'white !important',
                    },
                    'body *': { visibility: 'hidden' },
                    '#printable-section': {
                        display: 'block !important',
                        visibility: 'visible',
                        position: 'absolute',
                        left: 0,
                        top: 0,
                        width: (printType === 'BILL' || printType === 'MERGED_BILL') ? '80mm !important' : '100%',
                        margin: (printType === 'BILL' || printType === 'MERGED_BILL') ? '0 auto !important' : '0',
                        padding: (printType === 'BILL' || printType === 'MERGED_BILL') ? '2mm 3mm !important' : '0',
                        boxSizing: 'border-box !important',
                        backgroundColor: 'white',
                    },
                    '#printable-section *': {
                        visibility: 'visible',
                        color: (printType === 'BILL' || printType === 'MERGED_BILL') ? '#000000 !important' : 'inherit',
                        fontWeight: (printType === 'BILL' || printType === 'MERGED_BILL') ? 'bold !important' : 'inherit',
                        borderColor: (printType === 'BILL' || printType === 'MERGED_BILL') ? '#000000 !important' : 'inherit',
                        fontFamily: (printType === 'BILL' || printType === 'MERGED_BILL') ? 'Arial, Helvetica, sans-serif !important' : 'inherit',
                    },
                    '#printable-section .print-page': {
                        width: '100% !important',
                        pageBreakAfter: 'always',
                        breakAfter: 'page',
                        pageBreakInside: 'avoid',
                        marginBottom: (printType === 'BILL' || printType === 'MERGED_BILL') ? '0 !important' : 'auto',
                    },
                    '#printable-section .print-page:last-child': {
                        pageBreakAfter: 'auto',
                        breakAfter: 'auto',
                    },
                    '#printable-section table': {
                        tableLayout: (printType === 'BILL' || printType === 'MERGED_BILL') ? 'auto !important' : 'fixed',
                        width: '100% !important',
                        wordBreak: 'break-word',
                    },
                    '#printable-section td, #printable-section th': {
                        overflow: 'hidden',
                        wordBreak: 'break-word',
                    },
                },
            }} />

        </Box >
    );
}
