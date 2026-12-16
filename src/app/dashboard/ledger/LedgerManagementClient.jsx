"use client";
import { wholeInput } from "@/lib/wholeRupees.mjs";

import { formatMoney } from "@/lib/formatMoney.mjs";

import { matchesCustomerPhone } from "@/lib/customerPhoneSearch.mjs";


import { submitWithDrWarning } from "@/lib/submitWithDrWarning";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { checkPermission } from "@/lib/permissions";
import {
    Box,
    Button,
    IconButton,
    Typography,
    TextField,
    InputAdornment,
    Card,
    Grid,
    CircularProgress,
    Alert,
    Snackbar,
    Avatar,
    Chip,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Autocomplete,
    Tooltip,
    Divider,
    Table,
    TableBody,
    TableCell,
    TableContainer,
    TableHead,
    TableRow,
    Paper,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
} from "@mui/material";
import {
    Trash2,
    Search,
    Plus,
    Save,
    X,
    TrendingUp,
    TrendingDown,
    BookText,
    User,
    Wallet,
    ArrowDownLeft,
    ArrowUpRight,
} from "lucide-react";

const ENTRY_TYPES = [
    { label: "Payment Received / Credit (Jama)", value: "CREDIT" },
    { label: "Charge / Debit (Banam)", value: "DEBIT" },
];

const getBriefDescription = (desc) => {
    if (!desc) return "—";

    // Preserve balance adjustment descriptions and reasons.
    if (/^(Opening Balance Adjustment|Current Balance Adjustment|Balance Adjustment)/i.test(desc.trim())) {
        return desc;
    }
    const bookingMatch = desc.match(/Booking\s+#?([a-zA-Z0-9-]+)/i);
    const bookingRef = bookingMatch ? ` #${bookingMatch[1]}` : "";
    const returnMatch = desc.match(/Return\s+#?([a-zA-Z0-9-]+)/i);
    const returnRef = returnMatch ? ` #${returnMatch[1]}` : "";
    
    if (desc.toLowerCase().includes("payment") || desc.toLowerCase().includes("pay")) {
        return `Payment Received${bookingRef}`;
    }
    if (desc.toLowerCase().includes("booking") || desc.toLowerCase().includes("stitching")) {
        return `Suit Purchase${bookingRef}`;
    }
    if (desc.toLowerCase().includes("return")) {
        return `Product Return${returnRef}`;
    }
    return desc;
};

export default function LedgerManagementClient({ 
    initialEntries, 
    initialCustomers, 
    initialTotalCount, 
    initialTotals,
    branches = []
}) {
    const { data: session } = useSession();
    const isAdmin = String(session?.user?.role || "").trim().toUpperCase() === "ADMIN" || Boolean(session?.user?.isAdmin);
    const canView = isAdmin || checkPermission(session, "ledger", "view");
    const canCreate = isAdmin || checkPermission(session, "ledger", "create");
    const canEdit = isAdmin || checkPermission(session, "ledger", "edit");
    const canDelete = isAdmin || checkPermission(session, "ledger", "delete");
    const searchParams = useSearchParams();
    const customerIdParam = searchParams.get("customerId");

    const [entries, setEntries] = useState(initialEntries);
    const [totalCount, setTotalCount] = useState(initialTotalCount || 0);
    const [totals, setTotals] = useState(initialTotals || { debit: 0, credit: 0 });
    const [entryBranch, setEntryBranch] = useState("");
    const [selectedBranchId, setSelectedBranchId] = useState("ALL");
    const [initialBalance, setInitialBalance] = useState(0);

    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(50);

    const [searchQuery, setSearchQuery] = useState("");
    const [searchName, setSearchName] = useState("");
    const [searchFatherName, setSearchFatherName] = useState("");
    const [searchPhone, setSearchPhone] = useState("");

    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [debouncedName, setDebouncedName] = useState("");
    const [debouncedFatherName, setDebouncedFatherName] = useState("");
    const [debouncedPhone, setDebouncedPhone] = useState("");

    const [filterCustomer, setFilterCustomer] = useState(null);
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");

    const [customerOptions, setCustomerOptions] = useState(initialCustomers);
    const [customerSearchInput, setCustomerSearchInput] = useState("");
    const [modalCustomerSearchInput, setModalCustomerSearchInput] = useState("");
    const [searchingCustomers, setSearchingCustomers] = useState(false);
    const [debouncedCustomerSearch, setDebouncedCustomerSearch] = useState("");
    const [debouncedModalCustomerSearch, setDebouncedModalCustomerSearch] = useState("");

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [successMessage, setSuccessMessage] = useState("");
    const [showForm, setShowForm] = useState(false);
    const [refetchTrigger, setRefetchTrigger] = useState(0);

    // View Modal State (For Bookings Details click)
    const [viewOpen, setViewOpen] = useState(false);
    const [selectedBooking, setSelectedBooking] = useState(null);

    // View Modal State (For Sale Returns Details click)
    const [returnViewOpen, setReturnViewOpen] = useState(false);
    const [selectedSaleReturn, setSelectedSaleReturn] = useState(null);

    // Payment Modal State (For pay action button)
    const [payDialogOpen, setPayDialogOpen] = useState(false);
    const [payBooking, setPayBooking] = useState(null);
    const [payReceived, setPayReceived] = useState("");
    const [payPaymentMethod, setPayPaymentMethod] = useState("CASH");
    const [payBankId, setPayBankId] = useState("");
    const [paying, setPaying] = useState(false);
    const [banks, setBanks] = useState([]);

    useEffect(() => {
        fetch("/api/banks")
            .then(res => res.json())
            .then(data => setBanks(data.banks || data || []))
            .catch(err => console.error("Failed to fetch banks:", err));
    }, []);

    const handleOpenPayDialog = (booking) => {
        setPayBooking(booking);
        setPayReceived(parseFloat(booking.remainingAmount || 0).toString());
        setPayPaymentMethod("CASH");
        setPayBankId("");
        setPayDialogOpen(true);
    };

    const handlePaySubmit = async (workflow) => {
        if (!payBooking) return;
        setPaying(true);
        setError("");
        try {
            const amount = parseFloat(payReceived) || 0;
            if (amount < 0) {
                throw new Error("Payment amount cannot be negative");
            }
            if (workflow === "FULL_PAY" && amount < parseFloat(payBooking.remainingAmount)) {
                throw new Error("Full pay requires paying the entire remaining amount");
            }

            const res = await submitWithDrWarning("/api/bookings/pay", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    bookingId: payBooking.id,
                    paymentAmount: amount,
                    workflow,
                    paymentMethod: payPaymentMethod,
                    bankId: payPaymentMethod === 'BANK' && payBankId ? parseInt(payBankId) : undefined
                })
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || "Failed to process payment");
            }

            setSuccessMessage("Payment processed successfully!");
            setPayDialogOpen(false);
            setRefetchTrigger(prev => prev + 1); // Refresh ledger
        } catch (err) {
            setError(err.message);
        } finally {
            setPaying(false);
        }
    };

    const [formData, setFormData] = useState({
        customerId: "",
        type: "CREDIT",
        amount: "",
        description: "",
        paymentMethod: "CASH",
        bankId: "",
        entryDate: new Date().toISOString().split("T")[0],
    });

    // Derived: selected customer object for the form
    const selectedFormCustomer = customerOptions.find(c => c.id === formData.customerId) || null;

    // Handle debouncing for search inputs
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchQuery);
            setDebouncedName(searchName);
            setDebouncedFatherName(searchFatherName);
            setDebouncedPhone(searchPhone);
            setPage(1);
        }, 400);
        return () => clearTimeout(timer);
    }, [searchQuery, searchName, searchFatherName, searchPhone]);

    // Handle debouncing for customer search input (filter bar)
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedCustomerSearch(customerSearchInput);
        }, 300);
        return () => clearTimeout(timer);
    }, [customerSearchInput]);

    // Handle debouncing for customer search input (modal)
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedModalCustomerSearch(modalCustomerSearchInput);
        }, 300);
        return () => clearTimeout(timer);
    }, [modalCustomerSearchInput]);

    // Fetch matching customers for dropdown options
    const searchCustomers = async (searchTerm) => {
        if (!searchTerm || !searchTerm.trim()) return;
        setSearchingCustomers(true);
        try {
            const res = await fetch(`/api/customers?search=${encodeURIComponent(searchTerm.trim())}&limit=50`);
            if (res.ok) {
                const data = await res.json();
                const fetched = data.customers || [];
                setCustomerOptions(prev => {
                    const map = new Map();
                    // Place newly fetched matching results first so they appear at the top
                    fetched.forEach(c => {
                        if (c && c.id) {
                            map.set(c.id, {
                                ...c,
                                balance: c.balance ? parseFloat(c.balance.toString()) : 0
                            });
                        }
                    });
                    // Retain any existing options not returned in fetched
                    prev.forEach(c => {
                        if (c && c.id && !map.has(c.id)) {
                            map.set(c.id, c);
                        }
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

    useEffect(() => {
        if (debouncedCustomerSearch) {
            searchCustomers(debouncedCustomerSearch);
        }
    }, [debouncedCustomerSearch]);

    useEffect(() => {
        if (debouncedModalCustomerSearch) {
            searchCustomers(debouncedModalCustomerSearch);
        }
    }, [debouncedModalCustomerSearch]);

    // Filter customer options locally based on name, father name, phone, code, measurementNo, address
    const filterCustomerOptions = (options, { inputValue }) => {
        const q = (inputValue || "").toLowerCase().trim();
        if (!q) return options;
        return options.filter(c => {
            if (!c) return false;
            const name = (c.name || "").toLowerCase();
            const fatherName = (c.fatherName || "").toLowerCase();
            const phone = (c.phone || "").toLowerCase();
            const code = (c.code || "").toLowerCase();
            const address = (c.address || "").toLowerCase();
            const measurementNo = (c.measurementNo || "").toLowerCase();
            return name.includes(q) ||
                   fatherName.includes(q) ||
                   matchesCustomerPhone(phone, q) ||
                   code.includes(q) ||
                   address.includes(q) ||
                   measurementNo.includes(q);
        });
    };

    // Auto-filter if customerId passed via URL
    useEffect(() => {
        if (customerIdParam) {
            const existing = customerOptions.find(c => c.id === parseInt(customerIdParam));
            if (existing) {
                setFilterCustomer(existing);
            } else {
                const fetchCustomer = async () => {
                    try {
                        const res = await fetch(`/api/customers/${customerIdParam}`);
                        if (res.ok) {
                            const c = await res.json();
                            if (c) {
                                const formatted = {
                                    ...c,
                                    balance: c.balance ? parseFloat(c.balance.toString()) : 0
                                };
                                setCustomerOptions(prev => [...prev, formatted]);
                                setFilterCustomer(formatted);
                            }
                        }
                    } catch (err) {
                        console.error("Failed to fetch customer for URL param:", err);
                    }
                };
                fetchCustomer();
            }
        }
    }, [customerIdParam]);

    // Fetch ledger entries based on current filters, page, and limit
    useEffect(() => {
        const controller = new AbortController();
        const fetchEntries = async () => {
            setLoading(true);
            try {
                const params = new URLSearchParams();
                params.append("page", page.toString());
                params.append("limit", limit.toString());
                if (debouncedSearch) params.append("search", debouncedSearch);
                if (debouncedName) params.append("searchName", debouncedName);
                if (debouncedFatherName) params.append("searchFatherName", debouncedFatherName);
                if (debouncedPhone) params.append("searchPhone", debouncedPhone);
                if (filterCustomer) params.append("customerId", filterCustomer.id.toString());
                if (dateFrom) params.append("dateFrom", dateFrom);
                if (dateTo) params.append("dateTo", dateTo);
                if (selectedBranchId && selectedBranchId !== "ALL") params.append("branchId", selectedBranchId);

                const res = await fetch(`/api/ledger?${params.toString()}`, {
                    signal:controller.signal, cache:"no-store",
                    headers:{"X-Grace-Compact":"1"}
                });
                if (!res.ok) throw new Error("Failed to fetch ledger entries");
                
                const data = await res.json();
                if (controller.signal.aborted) return;
                setEntries(data.entries);
                setTotalCount(data.totalCount);
                setTotals(data.totals);
                setInitialBalance(data.initialBalance);
            } catch (err) {
                if (controller.signal.aborted) return;
                console.error(err);
                setError("Failed to load ledger data");
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        };

        fetchEntries();
        return () => controller.abort();
    }, [page, limit, debouncedSearch, debouncedName, debouncedFatherName, debouncedPhone, filterCustomer?.id, dateFrom, dateTo, selectedBranchId, refetchTrigger]);

    // Reset page to 1 on filter changes
    useEffect(() => {
        setPage(1);
    }, [filterCustomer, dateFrom, dateTo, selectedBranchId]);

    /* ── helpers ──────────────────────────────────────── */

    const handleOpen = () => {
        setFormData({
            customerId: filterCustomer?.id || "",
            type: "CREDIT",
            amount: "",
            description: "",
            paymentMethod: "CASH",
            bankId: "",
            entryDate: new Date().toISOString().split("T")[0],
        });
        setModalCustomerSearchInput("");
        setDebouncedModalCustomerSearch("");
        setError("");
        setEntryBranch(["1", "2"].includes(String(selectedBranchId)) ? String(selectedBranchId) : "");
        setShowForm(true);
    };

    const handleClose = () => { if (!loading) setShowForm(false); };

    const handleSubmit = async () => {
        if (isAdmin && ![1, 2].includes(Number(entryBranch))) {
            setError("Select GR or GC before creating a transaction.");
            return;
        }

        setLoading(true);
        setError("");
        try {
            const res = await submitWithDrWarning("/api/ledger", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...formData,
                    branchId: isAdmin
                        ? Number(entryBranch)
                        : Number(session?.user?.branchId)
                }),
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "Failed to create ledger entry");
            }

            if (data.pending) {
                setSuccessMessage(data.message || "Payment submitted for cashier approval.");
            } else {
                setRefetchTrigger(prev => prev + 1);
                setSuccessMessage("Entry saved successfully!");
            }
            setShowForm(false);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };



    const hasActiveFilters = searchQuery || searchName || searchFatherName || searchPhone || filterCustomer || dateFrom || dateTo || (selectedBranchId && selectedBranchId !== "ALL");

    const clearFilters = () => {
        setSearchQuery("");
        setSearchName("");
        setSearchFatherName("");
        setSearchPhone("");
        setDebouncedSearch("");
        setDebouncedName("");
        setDebouncedFatherName("");
        setDebouncedPhone("");
        setFilterCustomer(null);
        setDateFrom("");
        setDateTo("");
        setSelectedBranchId("ALL");
        setPage(1);
    };

    const balance = totals.debit - totals.credit;



    if (!canView && !isAdmin && session) {
        return (
            <Box sx={{ p: 4, display: "flex", justifyContent: "center" }}>
                <Alert severity="error" variant="filled" sx={{ borderRadius: 2, maxWidth: 600 }}>
                    Access Denied: You do not have permission to view Ledger.
                </Alert>
            </Box>
        );
    }

    return (
        <Box sx={{ width: "100%", p: 3 }}>

            {/* ── Summary Cards (Admin Only) ──────────────────────────── */}
            {isAdmin && (
                <Grid container spacing={2} sx={{ mb: 3 }}>
                    {[
                        {
                            label: "Total Debit",
                            value: totals.debit,
                            gradient: "linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)",
                            shadow: "rgba(59,130,246,0.35)",
                            icon: <TrendingUp size={30} />,
                        },
                        {
                            label: "Total Credit",
                            value: totals.credit,
                            gradient: "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)",
                            shadow: "rgba(239,68,68,0.35)",
                            icon: <TrendingDown size={30} />,
                        },
                        {
                            label: "Today Received",
                            value: totals.todayReceived || 0,
                            gradient: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
                            shadow: "rgba(16,185,129,0.35)",
                            icon: <ArrowDownLeft size={30} />,
                        },
                        {
                            label: "Today Payments",
                            value: totals.todayPayments || 0,
                            gradient: "linear-gradient(135deg, #f97316 0%, #ea580c 100%)",
                            shadow: "rgba(234,88,12,0.35)",
                            icon: <ArrowUpRight size={30} />,
                        },
                        {
                            label: filterCustomer ? `${filterCustomer.name} — Balance` : "Current Balance",
                            value: balance,
                            gradient: "linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)",
                            shadow: "rgba(124,58,237,0.35)",
                            icon: <BookText size={30} />,
                        },
                    ].map(({ label, value, gradient, shadow, icon }) => (
                        <Grid key={label} size={{ xs: 12, sm: 6, md: 2.4 }}>
                            <Card sx={{
                                p: 2.5,
                                background: gradient,
                                color: "#ffffff",
                                borderRadius: 3,
                                boxShadow: `0 8px 24px ${shadow}`,
                                position: "relative",
                                overflow: "hidden",
                                transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                                "&:hover": {
                                    transform: "translateY(-2px)",
                                    boxShadow: `0 12px 28px ${shadow}`,
                                }
                            }}>
                                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <Box>
                                        <Typography
                                            variant="body2"
                                            sx={{
                                                color: "rgba(255, 255, 255, 0.92)",
                                                fontWeight: 600,
                                                fontSize: "0.82rem",
                                                letterSpacing: "0.02em",
                                                textTransform: "capitalize",
                                            }}
                                        >
                                            {label}
                                        </Typography>
                                        <Typography
                                            variant="h5"
                                            sx={{
                                                color: "#ffffff",
                                                fontWeight: 800,
                                                mt: 0.5,
                                                letterSpacing: "-0.01em",
                                                lineHeight: 1.2,
                                            }}
                                        >
                                            Rs. {formatMoney((value || 0))}
                                        </Typography>
                                    </Box>
                                    <Box
                                        sx={{
                                            color: "#ffffff",
                                            opacity: 0.9,
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                        }}
                                    >
                                        {icon}
                                    </Box>
                                </Box>
                            </Card>
                        </Grid>
                    ))}
                </Grid>
            )}

            {/* ── Action Bar ─────────────────────────────── */}
            <Box sx={{ mb: 3 }}>
                {/* Single row: From Date | To Date | Search | Account Filter | Balance chip | Clear | New Entry */}
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 2, flexWrap: "wrap" }}>
                    <Box sx={{ display: "flex", gap: 2, flex: 1, flexWrap: "wrap", alignItems: "center" }}>
                        {branches && branches.length > 0 && (
                            <TextField
                                select
                                size="small"
                                label="Branch"
                                value={selectedBranchId}
                                onChange={(e) => setSelectedBranchId(e.target.value)}
                                sx={{ minWidth: 160 }}
                            >
                                <MenuItem value="ALL">All Branches</MenuItem>
                                {branches.map((b) => (
                                    <MenuItem key={b.id} value={b.id.toString()}>
                                        {b.name}
                                    </MenuItem>
                                ))}
                            </TextField>
                        )}
                        {/* ── Date range first ── */}
                        <TextField
                            size="small"
                            type="date"
                            label="From Date"
                            value={dateFrom}
                            onChange={(e) => setDateFrom(e.target.value)}
                            InputLabelProps={{ shrink: true }}
                            sx={{ minWidth: 175 }}
                        />
                        <TextField
                            size="small"
                            type="date"
                            label="To Date"
                            value={dateTo}
                            onChange={(e) => setDateTo(e.target.value)}
                            InputLabelProps={{ shrink: true }}
                            sx={{ minWidth: 175 }}
                            inputProps={{ min: dateFrom || undefined }}
                        />
                        {/* ── Separate Search Fields ── */}
                        <TextField
                            label="Customer Name"
                            placeholder="Search Name…"
                            variant="outlined"
                            size="small"
                            value={searchName}
                            onChange={(e) => setSearchName(e.target.value)}
                            sx={{ minWidth: 165 }}
                            InputProps={{
                                startAdornment: (
                                    <InputAdornment position="start"><User size={16} /></InputAdornment>
                                ),
                            }}
                        />
                        <TextField
                            label="Father Name"
                            placeholder="Search Father Name…"
                            variant="outlined"
                            size="small"
                            value={searchFatherName}
                            onChange={(e) => setSearchFatherName(e.target.value)}
                            sx={{ minWidth: 165 }}
                            InputProps={{
                                startAdornment: (
                                    <InputAdornment position="start"><User size={16} /></InputAdornment>
                                ),
                            }}
                        />
                        <TextField
                            label="Phone Number"
                            placeholder="Search Phone…"
                            variant="outlined"
                            size="small"
                            value={searchPhone}
                            onChange={(e) => setSearchPhone(e.target.value)}
                            sx={{ minWidth: 165 }}
                            InputProps={{
                                startAdornment: (
                                    <InputAdornment position="start"><span style={{ fontSize: 13 }}>📞</span></InputAdornment>
                                ),
                            }}
                        />
                        <TextField
                            label="Ref # / Desc"
                            placeholder="Ref # or desc…"
                            variant="outlined"
                            size="small"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            sx={{ minWidth: 150 }}
                            InputProps={{
                                startAdornment: (
                                    <InputAdornment position="start"><Search size={16} /></InputAdornment>
                                ),
                            }}
                        />
                        <Autocomplete
                            size="small"
                            options={customerOptions}
                            isOptionEqualToValue={(option, val) => !val || option?.id === val?.id}
                            getOptionLabel={(o) => o ? `${o.name || ""}${o.fatherName ? ` s/o ${o.fatherName}` : ""}${o.phone ? ` (${o.phone})` : ""}` : ""}
                            value={filterCustomer}
                            onChange={(_, v) => setFilterCustomer(v)}
                            onInputChange={(event, newInputValue, reason) => {
                                if (reason === "input") {
                                    setCustomerSearchInput(newInputValue);
                                }
                            }}
                            loading={searchingCustomers}
                            filterOptions={filterCustomerOptions}
                            componentsProps={{ paper: { sx: { minWidth: 320 } } }}
                            sx={{ minWidth: 240 }}
                            renderOption={(props, option) => {
                                const { key, ...optionProps } = props;
                                return (
                                    <li key={key || option.id} {...optionProps}>
                                        <Box sx={{ py: 0.5, width: '100%' }}>
                                            <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                                                {option.name} {option.fatherName ? `s/o ${option.fatherName}` : ""}
                                            </Typography>
                                            <Box sx={{ display: 'flex', gap: 1.5, mt: 0.25, flexWrap: 'wrap' }}>
                                                {option.phone && (
                                                    <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                        📞 {option.phone}
                                                    </Typography>
                                                )}
                                                {option.code && (
                                                    <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                        🆔 {option.code}
                                                    </Typography>
                                                )}
                                                {option.measurementNo && (
                                                    <Typography variant="caption" color="primary.main" sx={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                        🗺️ Map: {option.measurementNo}
                                                    </Typography>
                                                )}
                                                {option.address && (
                                                    <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                        📍 {option.address}
                                                    </Typography>
                                                )}
                                            </Box>
                                        </Box>
                                    </li>
                                );
                            }}
                            renderInput={(params) => (
                                <TextField 
                                    {...params} 
                                    label="Filter by Account" 
                                    variant="outlined" 
                                    placeholder="Search account..."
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
                        {filterCustomer && (
                            <Chip
                                icon={<Wallet size={15} />}
                                label={`Balance: Rs. ${formatMoney((filterCustomer.balance || 0))}`}
                                color={filterCustomer.balance >= 0 ? "success" : "error"}
                                variant="filled"
                                sx={{ alignSelf: "center", fontWeight: 600, borderRadius: 2 }}
                            />
                        )}
                        {hasActiveFilters && (
                            <Button
                                size="small"
                                variant="outlined"
                                color="inherit"
                                startIcon={<X size={15} />}
                                onClick={clearFilters}
                                sx={{ borderRadius: 2, textTransform: "none" }}
                            >
                                Clear
                            </Button>
                        )}
                    </Box>

                    <Button
                        variant="contained"
                        startIcon={<Plus size={18} />}
                        onClick={handleOpen}
                        sx={{ borderRadius: 2, textTransform: "none", fontWeight: 600, px: 3, flexShrink: 0 }}
                    >
                        New Entry
                    </Button>
                </Box>
                {(dateFrom || dateTo || searchQuery || searchName || searchFatherName || searchPhone || filterCustomer) && (
                    <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: "block" }}>
                        Found {totalCount} matching ledger entr{totalCount === 1 ? "y" : "ies"}
                        {dateFrom && ` from ${new Date(dateFrom).toLocaleDateString()}`}
                        {dateTo && ` to ${new Date(dateTo).toLocaleDateString()}`}
                    </Typography>
                )}
            </Box>

            {/* ── Ledger Table ──────────────────────────── */}
            <Card elevation={0} sx={{ border: "1px solid", borderColor: "divider", borderRadius: 3, overflow: "auto" }}>
                <TableContainer>
                    <Table sx={{ minWidth: 1000 }}>
                        <TableHead>
                            <TableRow sx={{ bgcolor: "action.hover" }}>
                                <TableCell sx={{ fontWeight: 700 }}>Ref #</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Account</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Branch</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Date</TableCell>
                                <TableCell sx={{ fontWeight: 700 }}>Description</TableCell>
                                <TableCell sx={{ fontWeight: 700 }} align="right">Prev Balance</TableCell>
                                <TableCell sx={{ fontWeight: 700 }} align="right">Debit</TableCell>
                                <TableCell sx={{ fontWeight: 700 }} align="right">Credit</TableCell>
                                <TableCell sx={{ fontWeight: 700 }} align="right">Balance</TableCell>
                                <TableCell sx={{ fontWeight: 700 }} align="right">Actions</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody sx={{ opacity: loading ? 0.6 : 1, transition: "opacity 0.2s" }}>
                            {entries.length > 0 ? (
                                (() => {
                                    let running = initialBalance;
                                    return entries
                                        .slice()
                                        .sort((a, b) => new Date(a.entryDate) - new Date(b.entryDate) ||
                new Date(a.createdAt) - new Date(b.createdAt) ||
                a.id - b.id)
                                        .map((entry) => {
                                            const preBalance = running;
                                            const debitAmt = entry.type === "DEBIT" ? parseFloat(entry.amount) : 0;
                                            const creditAmt = entry.type === "CREDIT" ? parseFloat(entry.amount) : 0;
                                            running += (debitAmt - creditAmt);
                                            const currentBal = running;

                                            return (
                                                <TableRow
                                                    key={entry.id}
                                                    sx={{ "&:hover": { bgcolor: "action.hover" }, transition: "background-color 0.2s" }}
                                                >
                                                    <TableCell>
                                                        <Typography variant="body2" sx={{ fontFamily: "monospace", fontWeight: 600 }}>
                                                            #{entry.id}
                                                        </Typography>
                                                    </TableCell>
                                                    <TableCell>
                                                        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                                                            <Avatar
                                                                variant="rounded"
                                                                sx={(t) => ({
                                                                    width: 32, height: 32, fontSize: "0.8rem", fontWeight: 700,
                                                                    bgcolor: t.palette.primary.light, color: t.palette.primary.main, borderRadius: 1,
                                                                })}
                                                            >
                                                                {(entry.customer?.name || "?")[0].toUpperCase()}
                                                            </Avatar>
                                                            <Box>
                                                                <Typography variant="subtitle2" fontWeight={600}>
                                                                    {entry.customer?.name}
                                                                    {entry.customer?.fatherName && (
                                                                        <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 0.5, fontWeight: 400 }}>
                                                                            s/o {entry.customer.fatherName}
                                                                        </Typography>
                                                                    )}
                                                                </Typography>
                                                                <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                                                                    {entry.customer?.phone && (
                                                                        <Typography variant="caption" color="text.secondary">
                                                                            📞 {entry.customer.phone}
                                                                        </Typography>
                                                                    )}
                                                                    {entry.customer?.code && (
                                                                        <Typography variant="caption" color="text.secondary">
                                                                            {entry.customer?.phone ? '• ' : ''}{entry.customer.code}
                                                                        </Typography>
                                                                    )}
                                                                </Box>
                                                            </Box>
                                                        </Box>
                                                    </TableCell>
                                                    <TableCell>
                                                        {entry.branch?.name ? (
                                                            <Chip 
                                                                label={entry.branch.name} 
                                                                size="small" 
                                                                variant="outlined" 
                                                                sx={{ fontWeight: 600, fontSize: "0.72rem" }} 
                                                            />
                                                        ) : entry.booking?.branch?.name ? (
                                                            <Chip 
                                                                label={entry.booking.branch.name} 
                                                                size="small" 
                                                                variant="outlined" 
                                                                sx={{ fontWeight: 600, fontSize: "0.72rem" }} 
                                                            />
                                                        ) : (
                                                            <Typography variant="caption" color="text.secondary">—</Typography>
                                                        )}
                                                    </TableCell>
                                                    <TableCell>
                                                        <Typography variant="body2">
                                                            {new Date(entry.entryDate).toLocaleDateString('en-GB')}
                                                        </Typography>
                                                    </TableCell>
                                                    <TableCell>
                                                        {entry.booking ? (
                                                            <Typography 
                                                                variant="body2" 
                                                                onClick={() => {
                                                                    setSelectedBooking(entry.booking);
                                                                    setViewOpen(true);
                                                                }}
                                                                sx={{ 
                                                                    cursor: 'pointer', 
                                                                    color: 'primary.main', 
                                                                    fontWeight: 600,
                                                                    textDecoration: 'underline',
                                                                    '&:hover': {
                                                                        color: 'primary.dark'
                                                                    }
                                                                }}
                                                            >
                                                                {getBriefDescription(entry.description)}
                                                            </Typography>
                                                        ) : entry.saleReturn ? (
                                                            <Typography 
                                                                variant="body2" 
                                                                onClick={() => {
                                                                    setSelectedSaleReturn(entry.saleReturn);
                                                                    setReturnViewOpen(true);
                                                                }}
                                                                sx={{ 
                                                                    cursor: 'pointer', 
                                                                    color: 'warning.main', 
                                                                    fontWeight: 600,
                                                                    textDecoration: 'underline',
                                                                    '&:hover': {
                                                                        color: 'warning.dark'
                                                                    }
                                                                }}
                                                            >
                                                                {getBriefDescription(entry.description)}
                                                            </Typography>
                                                        ) : (
                                                            <Typography variant="body2" color="text.secondary">
                                                                {entry.description || "—"}
                                                            </Typography>
                                                        )}
                                                    </TableCell>
                                                    <TableCell align="right">
                                                        <Typography variant="body1" fontSize={16} sx={{ fontWeight: 500 }}>
                                                            Rs. {formatMoney(preBalance)}
                                                        </Typography>
                                                    </TableCell>
                                                    <TableCell align="right">
                                                        <Typography
                                                            variant="body1" fontSize={16}
                                                            sx={{ fontWeight: 600, color: debitAmt > 0 ? "primary.main" : "text.disabled" }}
                                                        >
                                                            {debitAmt > 0 ? `Rs. ${formatMoney(debitAmt)}` : "—"}
                                                        </Typography>
                                                    </TableCell>
                                                    <TableCell align="right">
                                                        <Typography
                                                            variant="body1" fontSize={16}
                                                            sx={{ fontWeight: 600, color: creditAmt > 0 ? "error.dark" : "text.disabled" }}
                                                        >
                                                            {creditAmt > 0 ? `Rs. ${formatMoney(creditAmt)}` : "—"}
                                                        </Typography>
                                                    </TableCell>
                                                    <TableCell align="right">
                                                        <Chip
                                                            label={`Rs. ${formatMoney(currentBal)}`}
                                                            size="small"
                                                            color={currentBal >= 0 ? "success" : "error"}
                                                            variant={currentBal >= 0 ? "outlined" : "filled"}
                                                            sx={{ borderRadius: 1, fontWeight: 700, fontSize: "0.8rem" }}
                                                        />
                                                    </TableCell>
                                                    <TableCell align="right">
                                                        <Box sx={{ display: "flex", justifyContent: "flex-end", gap: 0.5 }}>
                                                            {entry.booking && parseFloat(entry.booking.remainingAmount) > 0 && (
                                                                <Tooltip title="Pay / Clear Bill">
                                                                    <IconButton 
                                                                        size="small" 
                                                                        sx={{ color: '#10b981' }} 
                                                                        onClick={() => handleOpenPayDialog(entry.booking)}
                                                                    >
                                                                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /></svg>
                                                                    </IconButton>
                                                                </Tooltip>
                                                            )}
                                                        </Box>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        });
                                })()
                            ) : (
                                <TableRow>
                                    <TableCell colSpan={10} align="center" sx={{ py: 8 }}>
                                        {loading ? (
                                            <CircularProgress size={30} />
                                        ) : (
                                            <>
                                                <BookText size={40} color="#d1d5db" />
                                                <Typography color="text.secondary" sx={{ mt: 1.5 }}>
                                                    No ledger entries found.
                                                </Typography>
                                            </>
                                        )}
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </TableContainer>

                {/* Pagination Controls */}
                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", p: 2, borderTop: "1px solid", borderColor: "divider", flexWrap: "wrap", gap: 2 }}>
                    <Typography variant="body2" color="text.secondary">
                        Showing {entries.length > 0 ? (page - 1) * limit + 1 : 0} to{" "}
                        {Math.min(page * limit, totalCount)} of {totalCount} entries
                    </Typography>
                    <Box sx={{ display: "flex", gap: 1, alignItems: "center" }}>
                        <Button
                            size="small"
                            variant="outlined"
                            disabled={page === 1 || loading}
                            onClick={() => setPage(prev => Math.max(prev - 1, 1))}
                            sx={{ borderRadius: 1.5, textTransform: "none" }}
                        >
                            Previous
                        </Button>
                        <Typography variant="body2" sx={{ mx: 1, fontWeight: 600 }}>
                            Page {page} of {Math.ceil(totalCount / limit) || 1}
                        </Typography>
                        <Button
                            size="small"
                            variant="outlined"
                            disabled={page >= Math.ceil(totalCount / limit) || loading}
                            onClick={() => setPage(prev => prev + 1)}
                            sx={{ borderRadius: 1.5, textTransform: "none" }}
                        >
                            Next
                        </Button>
                        <TextField
                            select
                            size="small"
                            value={limit}
                            onChange={(e) => {
                                setLimit(parseInt(e.target.value));
                                setPage(1);
                            }}
                            sx={{ ml: 2, width: 80, '& .MuiOutlinedInput-root': { borderRadius: 1.5 } }}
                            SelectProps={{ native: true }}
                        >
                            <option value={25}>25</option>
                            <option value={50}>50</option>
                            <option value={100}>100</option>
                            <option value={200}>200</option>
                        </TextField>
                    </Box>
                </Box>
            </Card>

            {/* ── New Entry Dialog ───────────────────────── */}
            <Dialog
                open={showForm}
                onClose={handleClose}
                maxWidth="md"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 700, borderBottom: "1px solid", borderColor: "divider", pb: 2 }}>
                    New Ledger Entry
                </DialogTitle>

                <DialogContent sx={{ pt: "24px !important", pb: 3 }}>
                    {error && (
                        <Alert severity="error" variant="filled" onClose={() => setError("")} sx={{ mb: 2.5, borderRadius: 2 }}>
                            {error}
                        </Alert>
                    )}

                    <Grid container spacing={2}>
                        <Grid size={{ xs: 12 }} hidden={!isAdmin}>
                            {isAdmin && (
                                <TextField select required fullWidth size="small"
                                    label={formData.type === "CREDIT" ? "Receiving Branch" : "Debit Branch"}
                                    value={entryBranch}
                                    onChange={(e) => { setEntryBranch(e.target.value); setError(""); }}>
                                    <MenuItem value="1">Dinga (GR)</MenuItem>
                                    <MenuItem value="2">Kharian (GC)</MenuItem>
                                </TextField>
                            )}
                        </Grid>
                            {/* Row 1: Account & Entry Date */}
                        <Grid size={{ xs: 12, sm: 8 }}>
                            <Autocomplete
                                size="small"
                                options={customerOptions}
                                isOptionEqualToValue={(option, val) => !val || option?.id === val?.id}
                                getOptionLabel={(o) => o ? `${o.name || ""}${o.fatherName ? ` s/o ${o.fatherName}` : ""}${o.phone ? ` (${o.phone})` : ""}` : ""}
                                value={selectedFormCustomer}
                                onChange={(_, v) => setFormData(p => ({ ...p, customerId: v?.id || "" }))}
                                onInputChange={(event, newInputValue, reason) => {
                                    if (reason === "input") {
                                        setModalCustomerSearchInput(newInputValue);
                                    }
                                }}
                                loading={searchingCustomers}
                                filterOptions={filterCustomerOptions}
                                componentsProps={{ paper: { sx: { minWidth: 320 } } }}
                                renderOption={(props, option) => {
                                    const { key, ...optionProps } = props;
                                    return (
                                        <li key={key || option.id} {...optionProps}>
                                            <Box sx={{ py: 0.5, width: '100%' }}>
                                                <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                                                    {option.name} {option.fatherName ? `s/o ${option.fatherName}` : ""}
                                                </Typography>
                                                <Box sx={{ display: 'flex', gap: 1.5, mt: 0.25, flexWrap: 'wrap' }}>
                                                    {option.phone && (
                                                        <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                            📞 {option.phone}
                                                        </Typography>
                                                    )}
                                                    {option.code && (
                                                        <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                            🆔 {option.code}
                                                        </Typography>
                                                    )}
                                                    {option.measurementNo && (
                                                        <Typography variant="caption" color="primary.main" sx={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                            🗺️ Map: {option.measurementNo}
                                                        </Typography>
                                                    )}
                                                    {option.address && (
                                                        <Typography variant="caption" color="text.secondary" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                                            📍 {option.address}
                                                        </Typography>
                                                    )}
                                                </Box>
                                            </Box>
                                        </li>
                                    );
                                }}
                                renderInput={(params) => (
                                    <TextField 
                                        {...params} 
                                        label="Account" 
                                        required 
                                        variant="outlined" 
                                        placeholder="Search by name, phone, code..."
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
                        </Grid>

                        <Grid size={{ xs: 12, sm: 4 }}>
                            <TextField
                                fullWidth
                                size="small"
                                type="date"
                                label="Entry Date"
                                value={formData.entryDate || ""}
                                onChange={(e) => setFormData(p => ({ ...p, entryDate: e.target.value }))}
                                InputLabelProps={{ shrink: true }}
                            />
                        </Grid>

                        {/* Row 2: Entry Type & Amount */}
                        <Grid size={{ xs: 12, sm: 6 }}>
                            <Autocomplete
                                size="small"
                                options={ENTRY_TYPES}
                                getOptionLabel={(o) => o.label}
                                value={ENTRY_TYPES.find(o => o.value === formData.type) || null}
                                onChange={(_, v) => setFormData(p => ({ ...p, type: v?.value || "CREDIT" }))}
                                componentsProps={{ paper: { sx: { minWidth: 260 } } }}
                                renderInput={(params) => (
                                    <TextField {...params} label="Entry Type" required variant="outlined" />
                                )}
                            />
                        </Grid>

                        <Grid size={{ xs: 12, sm: 6 }}>
                            <TextField
                                fullWidth
                                size="small"
                                label="Amount (Rs.)"
                                name="amount"
                                type="number"
                                required
                                value={formData.amount}
                                onChange={(e) => { if (wholeInput(e.target.value)) setFormData(p => ({ ...p, amount: e.target.value })); }}
                                variant="outlined"
                                InputProps={{
                                    startAdornment: <InputAdornment position="start">Rs.</InputAdornment>,
                                }}
                            />
                        </Grid>

                        {/* Payment Receiving Method if CREDIT */}
                        {formData.type === "CREDIT" && (
                            <>
                                <Grid size={{ xs: 12, sm: formData.paymentMethod === "BANK" ? 6 : 12 }}>
                                    <FormControl fullWidth size="small">
                                        <InputLabel id="ledger-paymethod-label">Payment Receiving Account</InputLabel>
                                        <Select
                                            labelId="ledger-paymethod-label"
                                            label="Payment Receiving Account"
                                            value={formData.paymentMethod || "CASH"}
                                            onChange={(e) => setFormData(p => ({ ...p, paymentMethod: e.target.value, bankId: e.target.value === 'BANK' ? p.bankId : "" }))}
                                        >
                                            <MenuItem value="CASH">Cash Account</MenuItem>
                                            <MenuItem value="BANK">Bank Account</MenuItem>
                                        </Select>
                                    </FormControl>
                                </Grid>
                                {formData.paymentMethod === "BANK" && (
                                    <Grid size={{ xs: 12, sm: 6 }}>
                                        <FormControl fullWidth size="small">
                                            <InputLabel id="ledger-bank-label">Select Bank</InputLabel>
                                            <Select
                                                labelId="ledger-bank-label"
                                                label="Select Bank"
                                                value={formData.bankId || ""}
                                                onChange={(e) => setFormData(p => ({ ...p, bankId: e.target.value }))}
                                            >
                                                {banks.map(b => (
                                                    <MenuItem key={b.id} value={b.id}>
                                                        {b.name} ({b.accountNumber || b.branch || 'Bank'})
                                                    </MenuItem>
                                                ))}
                                            </Select>
                                        </FormControl>
                                    </Grid>
                                )}
                                <Grid size={{ xs: 12 }}>
                                    <Alert severity="success" variant="outlined" sx={{ py: 0.5, borderRadius: 2 }}>
                                        ✓ <b>Payment Received:</b> This will reduce customer balance and record a <b>Receiving Transaction</b> in the Transaction Roster.
                                    </Alert>
                                </Grid>
                            </>
                        )}

                        {formData.type === "DEBIT" && (
                            <Grid size={{ xs: 12 }}>
                                <Alert severity="info" variant="outlined" sx={{ py: 0.5, borderRadius: 2 }}>
                                    ℹ <b>Charge / Debit:</b> This will increase the customer&apos;s balance/debt.
                                </Alert>
                            </Grid>
                        )}

                        {/* Balance info banner — shown when an account is selected */}
                        {selectedFormCustomer && (
                            <Grid size={{ xs: 12 }}>
                                <Box sx={(t) => ({
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 2,
                                    px: 2,
                                    py: 1.5,
                                    borderRadius: 2,
                                    bgcolor: selectedFormCustomer.balance >= 0 ? "success.light" : "error.light",
                                    border: "1px solid",
                                    borderColor: selectedFormCustomer.balance >= 0 ? "success.main" : "error.main",
                                })}>
                                    <Wallet size={18} />
                                    <Box>
                                        <Typography variant="caption" fontWeight={600} color="text.secondary">
                                            Current Account Balance
                                        </Typography>
                                        <Typography variant="body1" fontWeight={700}>
                                            {selectedFormCustomer.name} — Rs.{" "}
                                            {formatMoney((selectedFormCustomer.balance || 0))}
                                        </Typography>
                                    </Box>
                                    <Chip
                                        label={selectedFormCustomer.balance >= 0 ? "Credit" : "Debit"}
                                        size="small"
                                        color={selectedFormCustomer.balance >= 0 ? "success" : "error"}
                                        variant="filled"
                                        sx={{ ml: "auto", borderRadius: 1, fontWeight: 700 }}
                                    />
                                </Box>
                            </Grid>
                        )}

                        {/* Description — full width */}
                        <Grid size={{ xs: 12 }}>
                            <TextField
                                fullWidth
                                size="small"
                                label="Description / Remarks"
                                name="description"
                                multiline
                                rows={2}
                                value={formData.description}
                                onChange={(e) => setFormData(p => ({ ...p, description: e.target.value }))}
                                placeholder="Enter description or remarks (e.g. Payment received for bill, cash payment)..."
                                variant="outlined"
                            />
                        </Grid>
                    </Grid>
                </DialogContent>

                <DialogActions sx={{ px: 3, py: 2, borderTop: "1px solid", borderColor: "divider", gap: 1 }}>
                    <Button
                        onClick={handleClose}
                        variant="outlined"
                        color="inherit"
                        disabled={loading}
                        startIcon={<X size={17} />}
                        sx={{ borderRadius: 2, textTransform: "none" }}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={handleSubmit}
                        disabled={loading || !formData.customerId || !formData.amount}
                        startIcon={loading ? null : <Save size={17} />}
                        sx={{ borderRadius: 2, textTransform: "none", fontWeight: 600, px: 3 }}
                    >
                        {loading ? <CircularProgress size={20} color="inherit" /> : "Save Entry"}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ── Payment and View Booking Dialogs ── */}
            {payBooking && (
                <Dialog 
                    open={payDialogOpen} 
                    onClose={() => !paying && setPayDialogOpen(false)}
                    maxWidth="xs"
                    fullWidth
                    PaperProps={{ sx: { borderRadius: 3 } }}
                >
                    <DialogTitle sx={{ fontWeight: 700, borderBottom: '1px solid', borderColor: 'divider', pb: 1.5 }}>
                        Receive Bill Payment
                    </DialogTitle>
                    <DialogContent sx={{ pt: 2.5 }}>
                        {error && (
                            <Alert severity="error" onClose={() => setError("")} sx={{ mb: 2, borderRadius: 2 }}>
                                {error}
                            </Alert>
                        )}
                        
                        <Box sx={{ bgcolor: 'action.hover', p: 2, borderRadius: 2, mb: 2.5 }}>
                            <Grid container spacing={1.5}>
                                <Grid size={{ xs: 6 }}>
                                    <Typography variant="caption" color="text.secondary" display="block">BOOKING NO</Typography>
                                    <Typography variant="body2" fontWeight={700}>#{payBooking.bookingNumber || payBooking.id}</Typography>
                                </Grid>
                                <Grid size={{ xs: 6 }}>
                                    <Typography variant="caption" color="text.secondary" display="block">CUSTOMER</Typography>
                                    <Typography variant="body2" fontWeight={700}>{payBooking.customer?.name}</Typography>
                                </Grid>
                                
                                <Grid size={{ xs: 4 }}>
                                    <Typography variant="caption" color="text.secondary" display="block">TOTAL AMOUNT</Typography>
                                    <Typography variant="body1" fontSize={16} fontWeight={600}>Rs. {formatMoney(parseFloat(payBooking.totalAmount || 0))}</Typography>
                                </Grid>
                                <Grid size={{ xs: 4 }}>
                                    <Typography variant="caption" color="text.secondary" display="block">DISCOUNT</Typography>
                                    <Typography variant="body1" fontSize={16} fontWeight={600} color="error.main">
                                        Rs. {formatMoney((payBooking.items || []).reduce((s, i) => s + parseFloat(i.discount || 0), 0))}
                                    </Typography>
                                </Grid>
                                <Grid size={{ xs: 4 }}>
                                    <Typography variant="caption" color="text.secondary" display="block">ADVANCE PAID</Typography>
                                    <Typography variant="body1" fontSize={16} fontWeight={600} color="success.main">Rs. {formatMoney(parseFloat(payBooking.advanceAmount || 0))}</Typography>
                                </Grid>
                                
                                <Grid size={{ xs: 12 }}>
                                    <Divider sx={{ my: 0.5 }} />
                                </Grid>
                                
                                <Grid size={{ xs: 12 }} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <Typography variant="subtitle2" fontWeight={700} color="text.primary">Current Balance Due:</Typography>
                                    <Typography variant="subtitle1" fontSize={18} fontWeight={800} color="#b91c1c">
                                        Rs. {formatMoney(parseFloat(payBooking.remainingAmount || 0))}
                                    </Typography>
                                </Grid>
                            </Grid>
                        </Box>

                        <TextField
                            fullWidth
                            label="Payment Amount Received"
                            type="number"
                            size="small"
                            value={payReceived}
                            onChange={(e) => setPayReceived(e.target.value)}
                            InputProps={{
                                startAdornment: <InputAdornment position="start">Rs.</InputAdornment>
                            }}
                            sx={{ mb: 2 }}
                        />

                        <Grid container spacing={1.5} sx={{ mb: 1 }}>
                            <Grid size={{ xs: payPaymentMethod === "BANK" ? 6 : 12 }}>
                                <FormControl fullWidth size="small">
                                    <InputLabel id="pay-method-label">Receiving Account</InputLabel>
                                    <Select
                                        labelId="pay-method-label"
                                        label="Receiving Account"
                                        value={payPaymentMethod}
                                        onChange={(e) => {
                                            setPayPaymentMethod(e.target.value);
                                            if (e.target.value !== 'BANK') setPayBankId("");
                                        }}
                                    >
                                        <MenuItem value="CASH">Cash Account</MenuItem>
                                        <MenuItem value="BANK">Bank Account</MenuItem>
                                    </Select>
                                </FormControl>
                            </Grid>
                            {payPaymentMethod === "BANK" && (
                                <Grid size={{ xs: 6 }}>
                                    <FormControl fullWidth size="small">
                                        <InputLabel id="pay-bank-label">Select Bank</InputLabel>
                                        <Select
                                            labelId="pay-bank-label"
                                            label="Select Bank"
                                            value={payBankId}
                                            onChange={(e) => setPayBankId(e.target.value)}
                                        >
                                            {banks.map(b => (
                                                <MenuItem key={b.id} value={b.id}>
                                                    {b.name} ({b.accountNumber || b.branch || 'Bank'})
                                                </MenuItem>
                                            ))}
                                        </Select>
                                    </FormControl>
                                </Grid>
                            )}
                        </Grid>
                    </DialogContent>
                    <DialogActions sx={{ px: 3, pb: 3, flexDirection: 'column', gap: 1 }}>
                        <Box sx={{ display: 'flex', gap: 1, width: '100%' }}>
                            <Button 
                                fullWidth 
                                variant="contained" 
                                color="success" 
                                disabled={paying}
                                onClick={() => handlePaySubmit("FULL_PAY")}
                                sx={{ textTransform: 'none', borderRadius: 2 }}
                            >
                                Full Pay
                            </Button>
                            <Button 
                                fullWidth 
                                variant="outlined" 
                                color="success" 
                                disabled={paying}
                                onClick={() => handlePaySubmit("LESS_PAY")}
                                sx={{ textTransform: 'none', borderRadius: 2 }}
                            >
                                Less Pay & Clear
                            </Button>
                        </Box>
                        <Button 
                            fullWidth 
                            variant="contained" 
                            color="primary" 
                            disabled={paying}
                            onClick={() => handlePaySubmit("PARTIAL_PAY")}
                            sx={{ textTransform: 'none', borderRadius: 2 }}
                        >
                            Partial Pay
                        </Button>
                        <Button 
                            fullWidth 
                            variant="text" 
                            disabled={paying}
                            onClick={() => setPayDialogOpen(false)}
                            sx={{ textTransform: 'none', borderRadius: 2, color: 'text.secondary' }}
                        >
                            Cancel
                        </Button>
                    </DialogActions>
                </Dialog>
            )}

            {selectedBooking && (
                <Dialog open={viewOpen} onClose={() => setViewOpen(false)} maxWidth="md" fullWidth dir="rtl">
                    <DialogTitle sx={{ bgcolor: '#8b5cf6', color: 'white', py: 2 }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Typography variant="h6" fontWeight="bold" className="font-urdu">بکنگ کی تفصیلات</Typography>
                            <IconButton onClick={() => setViewOpen(false)} sx={{ color: 'white' }}>
                                <X size={20} />
                            </IconButton>
                        </Box>
                    </DialogTitle>
                    <DialogContent sx={{ p: 3 }}>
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
                                                <Typography variant="body2"><strong>Phone:</strong> {selectedBooking.billingCustomer.phone}</Typography>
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
                                        <Typography variant="body2" sx={{ mb: 0.5 }}><strong>تاریخ بکنگ:</strong> {new Date(selectedBooking.bookingDate).toLocaleDateString('en-GB')}</Typography>
                                        <Typography variant="body2" sx={{ mb: 0.5 }}><strong>ڈیلیوری کی تاریخ:</strong> {selectedBooking.deliveryDate ? new Date(selectedBooking.deliveryDate).toLocaleDateString('en-GB') : '-'}</Typography>
                                        <Typography variant="body2"><strong>ٹرائل کی تاریخ:</strong> {selectedBooking.trialDate ? new Date(selectedBooking.trialDate).toLocaleDateString('en-GB') : '-'}</Typography>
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
                                        <Typography variant="body1" fontSize={16} fontWeight="bold" color="error">Rs. {formatMoney(selectedBooking.remainingAmount)}</Typography>
                                    </Box>
                                </Box>
                            </Box>
                        </Box>
                    </DialogContent>
                    <DialogActions sx={{ p: 2 }}>
                        <Button onClick={() => setViewOpen(false)} variant="outlined" sx={{ color: '#8b5cf6', borderColor: '#8b5cf6', textTransform: 'none' }}>Close</Button>
                    </DialogActions>
                </Dialog>
            )}

            {selectedSaleReturn && (
                <Dialog open={returnViewOpen} onClose={() => setReturnViewOpen(false)} maxWidth="sm" fullWidth>
                    <DialogTitle sx={{ bgcolor: 'warning.main', color: 'white', py: 2 }}>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <Typography variant="h6" fontWeight="bold">Sale Return Details</Typography>
                            <IconButton onClick={() => setReturnViewOpen(false)} sx={{ color: 'white' }}>
                                <X size={20} />
                            </IconButton>
                        </Box>
                    </DialogTitle>
                    <DialogContent sx={{ p: 3, pt: 2 }}>
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
                            <Box>
                                <Typography variant="caption" color="text.secondary" display="block">RETURN NUMBER</Typography>
                                <Typography variant="body1" fontWeight="bold">#{selectedSaleReturn.returnNumber}</Typography>
                            </Box>
                            <Box>
                                <Typography variant="caption" color="text.secondary" display="block">CUSTOMER</Typography>
                                <Typography variant="body1" fontWeight="bold">{selectedSaleReturn.customer?.name}</Typography>
                            </Box>
                            <Box sx={{ display: 'flex', gap: 2 }}>
                                <Box sx={{ flex: 1 }}>
                                    <Typography variant="caption" color="text.secondary" display="block">DATE</Typography>
                                    <Typography variant="body2">{new Date(selectedSaleReturn.returnDate).toLocaleDateString('en-GB')}</Typography>
                                </Box>
                                <Box sx={{ flex: 1 }}>
                                    <Typography variant="caption" color="text.secondary" display="block">PAYMENT MODE</Typography>
                                    <Typography variant="body2">{selectedSaleReturn.paymentMode}</Typography>
                                </Box>
                            </Box>

                            <Typography variant="subtitle2" fontWeight="bold" sx={{ mt: 1 }}>Returned Products</Typography>
                            <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
                                <Table size="small">
                                    <TableHead sx={{ bgcolor: 'action.hover' }}>
                                        <TableRow>
                                            <TableCell>Product</TableCell>
                                            <TableCell align="center">Qty</TableCell>
                                            <TableCell align="right">Price</TableCell>
                                            <TableCell align="right">Total</TableCell>
                                        </TableRow>
                                    </TableHead>
                                    <TableBody>
                                        {(selectedSaleReturn.items || []).map((item) => (
                                            <TableRow key={item.id}>
                                                <TableCell>{item.product?.name || "—"}</TableCell>
                                                <TableCell align="center">{item.quantity}</TableCell>
                                                <TableCell align="right">Rs. {formatMoney(parseFloat(item.unitPrice || 0))}</TableCell>
                                                <TableCell align="right" style={{ fontWeight: 700 }}>Rs. {formatMoney(parseFloat(item.totalPrice || 0))}</TableCell>
                                            </TableRow>
                                        ))}
                                    </TableBody>
                                </Table>
                            </TableContainer>

                            <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
                                <Box sx={{ textAlign: 'right' }}>
                                    <Typography variant="caption" color="text.secondary" display="block">Refund Total</Typography>
                                    <Typography variant="h6" fontWeight="bold" color="error.main">Rs. {formatMoney(parseFloat(selectedSaleReturn.totalAmount))}</Typography>
                                </Box>
                            </Box>

                            {selectedSaleReturn.notes && (
                                <Box sx={{ p: 1.5, border: '1px dotted #ccc', borderRadius: 2, bgcolor: 'action.hover' }}>
                                    <Typography variant="caption" color="text.secondary" display="block">Notes</Typography>
                                    <Typography variant="body2">{selectedSaleReturn.notes}</Typography>
                                </Box>
                            )}
                        </Box>
                    </DialogContent>
                    <DialogActions sx={{ p: 2 }}>
                        <Button onClick={() => setReturnViewOpen(false)} variant="outlined" color="warning" sx={{ textTransform: 'none' }}>Close</Button>
                    </DialogActions>
                </Dialog>
            )}

            {/* ── Success Snackbar ────────────────────────── */}
            <Snackbar
                open={!!successMessage}
                autoHideDuration={4000}
                onClose={() => setSuccessMessage("")}
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            >
                <Alert
                    onClose={() => setSuccessMessage("")}
                    severity="success"
                    variant="filled"
                    sx={{ width: "100%", borderRadius: 2 }}
                >
                    {successMessage}
                </Alert>
            </Snackbar>
        </Box>
    );
}
