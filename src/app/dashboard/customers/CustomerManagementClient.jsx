"use client";

import MeasurementSyncDialog from "@/components/measurements/MeasurementSyncDialog";
import {
    PHONE_COUNTRIES,
    splitCustomerPhone,
    formatCustomerPhone,
    getWhatsAppPhone
} from "@/lib/customerPhone.mjs";

import { submitWithDrWarning } from "@/lib/submitWithDrWarning";

import { ledgerAccountingDay, compareLedgerEntries } from "@/lib/ledgerChronology";

import { useState, useRef, useEffect } from "react";
import { useSession } from "next-auth/react";
import { formatMoney } from "@/lib/formatMoney.mjs";
import { checkPermission } from "@/lib/permissions";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
    InputAdornment,
    Tooltip,
    Card,
    CardContent,
    Grid,
    CircularProgress,
    Alert,
    Snackbar,
    Chip,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions,
    Autocomplete,
    Divider,
    Stack,
    FormControl,
    InputLabel,
    Select,
    MenuItem,
    TablePagination,
    LinearProgress,
    TableSortLabel,
    Tabs,
    Tab,
    ToggleButton,
    ToggleButtonGroup,
    useTheme,
} from "@mui/material";
import {
    Edit,
    Trash2,
    Search,
    Phone,
    MapPin,
    Ruler,
    Plus,
    User,
    Users,
    BookText,
    MessageCircle,
    Tag,
    Camera,
    X,
    Shirt,
    Square,
    Calendar,
    CalendarPlus,
    RotateCw,
    CheckCircle2,
    AlertTriangle,
    Shuffle,
    KeyRound,
} from "lucide-react";

// ── Urdu labels for all measurement fields ──────────────────────────────────
const SQ_RIGHT_FIELDS = [
    { name: "qameez_lambai", label: "قمیض" },
    { name: "teera", label: "تیرہ" },
    { name: "bazoo", label: "بازو" },
    { name: "galaa", label: "گلا" },
    { name: "chaati_around", label: "چھاتی گرد" },
    { name: "gehra_gird", label: "گھیرا گرد" },
    { name: "shalwar_lambai", label: "شلوار لمبائی" },
    { name: "puhncha", label: "پہنچہ" },
];

const SQ_LEFT_FIELDS = [
    { name: "kandha", label: "کندھا" },
    { name: "chaati", label: "چھاتی" },
    { name: "kamar_around", label: "کمر" },
    { name: "gheera", label: "گھیرا" },
    { name: "kaf", label: "کف" },
];

const SQ_ADDITIONAL_FIELDS = [
    { name: "hip_around", label: "ہپ گرد" },
    { name: "shalwar_gheera", label: "شلوار گھیرا" },
];

const WAISTCOAT_FIELDS = [
    { name: "wskot_lambai", label: "واسکٹ لمبائی" },
    { name: "wskot_teera", label: "تیرہ" },
    { name: "wskot_gala", label: "گلا" },
    { name: "wskot_chaati", label: "چھاتی" },
    { name: "wskot_kamar", label: "کمر" },
    { name: "wskot_hip", label: "ہپ" },
];

const EMPTY_MEASUREMENT_FORM = {
    customerId: "",
    unit: "in",
    notes: "",
    qameez_lambai: "", bazoo: "", teera: "", galaa: "", chaati: "", gheera: "",
    kaf: "", gehra_gird: "", shalwar_lambai: "", puhncha: "", shalwar_gheera: "", chaati_around: "",
    kamar_around: "", hip_around: "", kandha: "",
    wskot_lambai: "", wskot_teera: "", wskot_gala: "", wskot_chaati: "",
    wskot_kamar: "", wskot_hip: "",
    front_pocket: "", side_pocket: "", shalwar_pocket: "",
};

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const formatMeasurementDate = (dateInput) => {
    if (!dateInput) return "—";
    try {
        const d = new Date(dateInput);
        if (isNaN(d.getTime())) return "—";
        const day = String(d.getDate()).padStart(2, "0");
        const month = MONTH_NAMES[d.getMonth()];
        const year = d.getFullYear();
        return `${day}-${month}-${year}`;
    } catch {
        return "—";
    }
};

export default function CustomerManagementClient({ initialCustomers, initialTotalCount, initialMaxMeasurementNo = 0, accountCategories }) {
    const router = useRouter();
    const theme = useTheme();
    const isDark = theme.palette.mode === "dark";
    const { data: session } = useSession();
    const [ageFilter, setAgeFilter] = useState("ALL");
    const [ageBranch, setAgeBranch] = useState("ALL");
    const [listError, setListError] = useState("");
    const isAdmin = String(session?.user?.role || "").trim().toUpperCase() === "ADMIN" || Boolean(session?.user?.isAdmin);
    const canView = isAdmin || checkPermission(session, "customers", "view");
    const canCreate = isAdmin || checkPermission(session, "customers", "create");
    const canEdit = isAdmin || checkPermission(session, "customers", "edit");
    const canDelete = isAdmin || checkPermission(session, "customers", "delete");

    const [customers, setCustomers] = useState(initialCustomers);
    const [categories, setCategories] = useState(accountCategories);
    const [totalCount, setTotalCount] = useState(initialTotalCount || 0);
    const [maxMeasurementNo, setMaxMeasurementNo] = useState(initialMaxMeasurementNo || 0);
    const [page, setPage] = useState(0);
    const [rowsPerPage, setRowsPerPage] = useState(50);
    const [listLoading, setListLoading] = useState(false);
    const [refreshTrigger, setRefreshTrigger] = useState(0);
    const [printingBalances, setPrintingBalances] = useState(false);

    const [searchQuery, setSearchQuery] = useState("");
    const [debouncedSearch, setDebouncedSearch] = useState("");
    const [filterCategory, setFilterCategory] = useState(null);
    const [filterMeasurementNo, setFilterMeasurementNo] = useState("");
    const [debouncedMeasurementNo, setDebouncedMeasurementNo] = useState("");

    // Customer Information Search Panel State
    const [customerSearchFilters, setCustomerSearchFilters] = useState({
        name: "",
        fatherName: "",
        phone: "",
        address: "",
        measurementNo: "",
    });
    const [debouncedFilters, setDebouncedFilters] = useState(customerSearchFilters);
    const [showCustomerGrid, setShowCustomerGrid] = useState(false);

    const FIELD_SX = {
        '& .MuiOutlinedInput-root': {
            bgcolor: isDark ? "rgba(255, 255, 255, 0.05)" : "background.paper",
            color: "text.primary",
            borderRadius: 2,
            '& fieldset': { borderColor: isDark ? "rgba(255, 255, 255, 0.15)" : "#e5e7eb" },
            '&:hover fieldset': { borderColor: '#7c3aed' },
            '&.Mui-focused fieldset': { borderColor: '#7c3aed', borderWidth: 2 },
        },
        '& .MuiInputLabel-root': {
            color: "text.secondary",
            '&.Mui-focused': { color: '#7c3aed' }
        }
    };

    const handleFilterChange = (field, value) => {
        setCustomerSearchFilters(prev => ({ ...prev, [field]: value }));
        setShowCustomerGrid(true);
    };

    // Sorting State
    const [sortBy, setSortBy] = useState("createdAt");
    const [sortOrder, setSortOrder] = useState("desc");

    const handleRequestSort = (property) => {
        const isAsc = sortBy === property && sortOrder === "asc";
        setSortOrder(isAsc ? "desc" : "asc");
        setSortBy(property);
        setPage(0); // Reset page to first page when sort changes
    };

    // Debounce multi-field search filters
    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedFilters(previous =>
                Object.keys(customerSearchFilters).every(key => previous[key] === customerSearchFilters[key])
                    ? previous : customerSearchFilters
            );
            setPage(0);
        }, 400);
        return () => clearTimeout(handler);
    }, [customerSearchFilters]);

    // Debounce search query
    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedSearch(searchQuery);
            setPage(0); // Reset to first page on search change
        }, 400);
        return () => clearTimeout(handler);
    }, [searchQuery]);

    // Debounce measurement filter
    useEffect(() => {
        const handler = setTimeout(() => {
            setDebouncedMeasurementNo(filterMeasurementNo);
            setPage(0); // Reset to first page on measurement filter change
        }, 400);
        return () => clearTimeout(handler);
    }, [filterMeasurementNo]);

    // Reset page on category filter change
    useEffect(() => {
        setPage(0);
    }, [filterCategory]);

    // Paginated fetching effect
    useEffect(() => {
        let active = true;
        const load = async () => {
            setListLoading(true);
            setListError("");
            try {
                const queryParams = new URLSearchParams({
                    page: (page + 1).toString(),
                    limit: rowsPerPage.toString(),
                    search: debouncedSearch,
                    name: debouncedFilters.name,
                    fatherName: debouncedFilters.fatherName,
                    phone: debouncedFilters.phone,
                    address: debouncedFilters.address,
                    categoryId: filterCategory ? filterCategory.id.toString() : "",
                    measurementNo: debouncedFilters.measurementNo || debouncedMeasurementNo,
                    sortBy,
                    sortOrder,
                    ...(isAdmin ? {
                        includeAge: "1",
                        ageFilter,
                        ageBranch
                    } : {})
                });
                const res = await fetch(`/api/customers?${queryParams.toString()}`);
                if (!res.ok) {
                    throw new Error("Unable to load customer list");
                }

                if (active) {
                    const data = await res.json();
                    setCustomers(data.customers || []);
                    setTotalCount(data.totalCount || 0);
                    if (data.maxMeasurementNo !== undefined) {
                        setMaxMeasurementNo(data.maxMeasurementNo);
                    }
                }
            } catch (err) {
                console.error("Error fetching customers:", err);
                if (active) {
                    setListError(err.message);
                    setCustomers([]);
                    setTotalCount(0);
                }
            } finally {
                if (active) setListLoading(false);
            }
        };

        // Skip fetch on initial mount if page=0 and no filters, as initialCustomers is already populated.
        const hasFilters = debouncedSearch || filterCategory || debouncedMeasurementNo ||
            debouncedFilters.name || debouncedFilters.fatherName || debouncedFilters.phone || debouncedFilters.address || debouncedFilters.measurementNo;
        const isInitial = page === 0 && rowsPerPage === 50 && !hasFilters && sortBy === "createdAt" && sortOrder === "desc";
        if (!isInitial || refreshTrigger > 0 || isAdmin) {
            load();
        }

        return () => {
            active = false;
        };
    }, [page, rowsPerPage, debouncedSearch, filterCategory, debouncedMeasurementNo, debouncedFilters, sortBy, sortOrder, refreshTrigger,
        isAdmin, ageFilter, ageBranch]);

    const handlePageChange = (event, newPage) => {
        setPage(newPage);
    };

    const handleRowsPerPageChange = (event) => {
        setRowsPerPage(parseInt(event.target.value, 10));
        setPage(0);
    };

    // Ledger dialog state
    const [ledgerOpen, setLedgerOpen] = useState(false);
    const [ledgerAging, setLedgerAging] = useState(null);
    const [ledgerAgingLoading, setLedgerAgingLoading] = useState(false);
    const [ledgerAgingError, setLedgerAgingError] = useState("");
    const [ledgerCustomer, setLedgerCustomer] = useState(null);

    useEffect(() => {
        setLedgerAging(null);
        setLedgerAgingError("");
        setLedgerAgingLoading(false);

        if (
            !isAdmin ||
            !ledgerOpen ||
            !ledgerCustomer?.id ||
            Number(ledgerCustomer.accountCategoryId) !== 364
        ) return;

        const controller = new AbortController();

        setLedgerAgingLoading(true);

        const params = new URLSearchParams({
            customerId: String(ledgerCustomer.id),
            branchId: "ALL"
        });

        fetch(`/api/customers/aging?${params}`, {
            cache: "no-store",
            signal: controller.signal
        })
            .then(async response => {
                const result = await response.json();

                if (!response.ok) {
                    throw new Error(
                        result.error || "Unable to calculate age"
                    );
                }

                if (!controller.signal.aborted) {
                    setLedgerAging(
                        result.customers?.[0] || null
                    );
                }
            })
            .catch(error => {
                if (!controller.signal.aborted) {
                    setLedgerAgingError(error.message);
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLedgerAgingLoading(false);
                }
            });

        return () => controller.abort();
    }, [isAdmin, ledgerOpen, ledgerCustomer]);
    const [ledgerEntries, setLedgerEntries] = useState([]);
    const [ledgerLoading, setLedgerLoading] = useState(false);
    const [ledgerDateFrom, setLedgerDateFrom] = useState("");
    const [ledgerDateTo, setLedgerDateTo] = useState("");

    // New Ledger Entry Modal State
    const [entryBranch, setEntryBranch] = useState("");
    const [addLedgerOpen, setAddLedgerOpen] = useState(false);
    const [addLedgerCustomer, setAddLedgerCustomer] = useState(null);
    const [addLedgerType, setAddLedgerType] = useState("CREDIT");
    const [addLedgerAmount, setAddLedgerAmount] = useState("");
    const [addLedgerDescription, setAddLedgerDescription] = useState("");
    const [addLedgerLoading, setAddLedgerLoading] = useState(false);
    const [addLedgerError, setAddLedgerError] = useState("");

    const handleOpenAddLedger = (customer) => {
        const targetCustomer = customer?.id
            ? (customers.find((c) => String(c.id) === String(customer.id)) || customer)
            : ((customers && customers.length > 0) ? customers[0] : null);
        setEntryBranch("");
        setAddLedgerCustomer(targetCustomer);
        setAddLedgerType("CREDIT");
        setAddLedgerAmount("");
        setAddLedgerDescription("");
        setAddLedgerError("");
        setAddLedgerOpen(true);
    };

    const handleCloseAddLedger = () => {
        setAddLedgerOpen(false);
        setAddLedgerCustomer(null);
        setAddLedgerAmount("");
        setAddLedgerDescription("");
        setAddLedgerError("");
    };

    const handleSaveLedgerEntry = async (e) => {
        e.preventDefault();
        if (!addLedgerCustomer?.id) {
            setAddLedgerError("Please select a customer.");
            return;
        }
        if (!addLedgerAmount || parseFloat(addLedgerAmount) <= 0) {
            setAddLedgerError("Please enter a valid amount.");
            return;
        }
        if (!addLedgerDescription.trim()) {
            setAddLedgerError("Please enter a description.");
            return;
        }

        if (isAdmin && ![1, 2].includes(Number(entryBranch))) {
            setAddLedgerError("Select Dinga (GR) or Kharian (GC).");
            return;
        }
        setAddLedgerLoading(true);
        setAddLedgerError("");

        try {
            const res = await submitWithDrWarning("/api/ledger", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    customerId: addLedgerCustomer.id,
                    ...(isAdmin ? { branchId: Number(entryBranch) } : {}),
                    type: addLedgerType,
                    paymentMethod: "CASH",
                    amount: parseFloat(addLedgerAmount),
                    description: addLedgerDescription.trim(),
                }),
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || "Failed to create ledger entry.");
            }

            setSuccessMessage(res.status === 202
                ? "Payment submitted for cashier approval."
                : "Ledger entry created successfully!");
            handleCloseAddLedger();
            setRefreshTrigger((prev) => prev + 1);

            // HTTP 202 means staff payment is pending approval.
            // Do not present it as a posted ledger transaction.
            if (res.status !== 202 && ledgerCustomer?.id) {
                try {
                    await refreshCustomerLedger(ledgerCustomer);
                } catch (refreshError) {
                    setSuccessMessage(
                        "Entry saved, but ledger refresh failed. Please reopen the ledger."
                    );
                }
            }
        } catch (err) {
            setAddLedgerError(err.message || "Failed to save ledger entry.");
        } finally {
            setAddLedgerLoading(false);
        }
    };

    // ── Measurement Modal State & Handlers ─────────────────────────────────────
    const [measurementModalOpen, setMeasurementModalOpen] = useState(false);
    const [measurementCustomer, setMeasurementCustomer] = useState(null);
    const [measurementFormData, setMeasurementFormData] = useState(EMPTY_MEASUREMENT_FORM);
    const [measurementModalTab, setMeasurementModalTab] = useState(0);
    const [measurementShowAdditional, setMeasurementShowAdditional] = useState(false);
    const [measurementHistory, setMeasurementHistory] = useState([]);
    const [measurementLoadingHistory, setMeasurementLoadingHistory] = useState(false);
    const [measurementSubmitting, setMeasurementSubmitting] = useState(false);
    const [measurementError, setMeasurementError] = useState("");
    const [measurementEditMode, setMeasurementEditMode] = useState(false);
    const [measurementSelectedId, setMeasurementSelectedId] = useState(null);

    const handleOpenMeasurementModal = async (customer) => {
        setMeasurementCustomer(customer);
        setMeasurementModalTab(0);
        setMeasurementShowAdditional(false);
        setMeasurementError("");
        setMeasurementEditMode(false);
        setMeasurementSelectedId(null);
        setMeasurementFormData({
            ...EMPTY_MEASUREMENT_FORM,
            customerId: customer.id,
        });
        setMeasurementHistory([]);
        setMeasurementModalOpen(true);

        setMeasurementLoadingHistory(true);
        try {
            const res = await fetch(`/api/measurements?customerId=${customer.id}`);
            if (res.ok) {
                const data = await res.json();
                const historyList = Array.isArray(data) ? data : [];
                setMeasurementHistory(historyList);

                if (historyList.length > 0) {
                    const latest = historyList[0];
                    setMeasurementEditMode(true);
                    setMeasurementSelectedId(latest.id);
                    setMeasurementFormData({
                        customerId: customer.id,
                        unit: latest.unit || "in",
                        notes: latest.notes || "",
                        qameez_lambai: latest.qameez_lambai || "",
                        bazoo: latest.bazoo || "",
                        teera: latest.teera || "",
                        galaa: latest.galaa || "",
                        chaati: latest.chaati || "",
                        gheera: latest.gheera || "",
                        kaf: latest.kaf || "",
                        gehra_gird: latest.gehra_gird || "",
                        shalwar_lambai: latest.shalwar_lambai || "",
                        puhncha: latest.puhncha || "",
                        shalwar_gheera: latest.shalwar_gheera || "",
                        chaati_around: latest.chaati_around || "",
                        kamar_around: latest.kamar_around || "",
                        hip_around: latest.hip_around || "",
                        kandha: latest.kandha || "",
                        wskot_lambai: latest.wskot_lambai || "",
                        wskot_teera: latest.wskot_teera || "",
                        wskot_gala: latest.wskot_gala || "",
                        wskot_chaati: latest.wskot_chaati || "",
                        wskot_kamar: latest.wskot_kamar || "",
                        wskot_hip: latest.wskot_hip || "",
                        front_pocket: latest.front_pocket || "",
                        side_pocket: latest.side_pocket || "",
                        shalwar_pocket: latest.shalwar_pocket || "",
                    });
                } else {
                    // No existing measurement records -> ensure form is completely empty
                    setMeasurementEditMode(false);
                    setMeasurementSelectedId(null);
                    setMeasurementFormData({
                        ...EMPTY_MEASUREMENT_FORM,
                        customerId: customer.id,
                    });
                }
            } else {
                setMeasurementEditMode(false);
                setMeasurementSelectedId(null);
                setMeasurementFormData({
                    ...EMPTY_MEASUREMENT_FORM,
                    customerId: customer.id,
                });
            }
        } catch (err) {
            console.error("Error fetching measurement history:", err);
            setMeasurementEditMode(false);
            setMeasurementSelectedId(null);
            setMeasurementFormData({
                ...EMPTY_MEASUREMENT_FORM,
                customerId: customer.id,
            });
        } finally {
            setMeasurementLoadingHistory(false);
        }
    };

    const handleCloseMeasurementModal = () => {
        if (!measurementSubmitting) {
            setMeasurementModalOpen(false);
            setMeasurementCustomer(null);
            setMeasurementFormData(EMPTY_MEASUREMENT_FORM);
            setMeasurementHistory([]);
            setMeasurementEditMode(false);
            setMeasurementSelectedId(null);
        }
    };

    const handleMeasurementInputChange = (e) => {
        const { name, value } = e.target;
        setMeasurementFormData((prev) => ({ ...prev, [name]: value }));
    };

    const handleCopyMeasurementHistory = (historyItem) => {
        setMeasurementEditMode(true);
        setMeasurementSelectedId(historyItem.id);
        setMeasurementFormData({
            customerId: historyItem.customerId || measurementCustomer?.id || "",
            unit: historyItem.unit || "in",
            notes: historyItem.notes || "",
            qameez_lambai: historyItem.qameez_lambai || "",
            bazoo: historyItem.bazoo || "",
            teera: historyItem.teera || "",
            galaa: historyItem.galaa || "",
            chaati: historyItem.chaati || "",
            gheera: historyItem.gheera || "",
            kaf: historyItem.kaf || "",
            gehra_gird: historyItem.gehra_gird || "",
            shalwar_lambai: historyItem.shalwar_lambai || "",
            puhncha: historyItem.puhncha || "",
            shalwar_gheera: historyItem.shalwar_gheera || "",
            chaati_around: historyItem.chaati_around || "",
            kamar_around: historyItem.kamar_around || "",
            hip_around: historyItem.hip_around || "",
            kandha: historyItem.kandha || "",
            wskot_lambai: historyItem.wskot_lambai || "",
            wskot_teera: historyItem.wskot_teera || "",
            wskot_gala: historyItem.wskot_gala || "",
            wskot_chaati: historyItem.wskot_chaati || "",
            wskot_kamar: historyItem.wskot_kamar || "",
            wskot_hip: historyItem.wskot_hip || "",
            front_pocket: historyItem.front_pocket || "",
            side_pocket: historyItem.side_pocket || "",
            shalwar_pocket: historyItem.shalwar_pocket || "",
        });
        setSuccessMessage("Previous measurements loaded into the form!");
    };

    const handleSaveMeasurement = async () => {
        if (!measurementCustomer) return;
        setMeasurementSubmitting(true);
        setMeasurementError("");
        try {
            const method = measurementEditMode ? "PUT" : "POST";
            const payload = measurementEditMode
                ? { ...measurementFormData, id: measurementSelectedId }
                : measurementFormData;

            const res = await fetch("/api/measurements", {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });

            if (!res.ok) {
                const d = await res.json();
                throw new Error(d.error || `Failed to ${measurementEditMode ? "update" : "save"} measurement`);
            }

            const savedMeasurement = await res.json();
            setMeasurementSyncCustomerId(savedMeasurement.customerId);
            setSuccessMessage(`Measurement ${measurementEditMode ? "updated" : "saved"} successfully!`);
            setMeasurementModalOpen(false);
            setRefreshTrigger((prev) => prev + 1);
        } catch (err) {
            setMeasurementError(err.message);
        } finally {
            setMeasurementSubmitting(false);
        }
    };

    // Quick Add Category State
    const [quickAddCatOpen, setQuickAddCatOpen] = useState(false);
    const [newCatName, setNewCatName] = useState("");
    const [newCatLoading, setNewCatLoading] = useState(false);

    // Form Dialog State
    const [showForm, setShowForm] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [measurementSyncCustomerId, setMeasurementSyncCustomerId] = useState(null);
    const [successMessage, setSuccessMessage] = useState("");

    // Image upload state
    const [imageFile, setImageFile] = useState(null);
    const [imagePreview, setImagePreview] = useState(null);
    const fileInputRef = useRef(null);

    // Measurement No auto / custom state
    const [measurementMode, setMeasurementMode] = useState("auto"); // "auto" | "custom"
    const [autoNumberLoading, setAutoNumberLoading] = useState(false);
    const [checkingDuplicate, setCheckingDuplicate] = useState(false);
    const [duplicateMeasurementError, setDuplicateMeasurementError] = useState("");
    const checkTimerRef = useRef(null);

    const fetchNextMeasurementNo = async (random = false) => {
        setAutoNumberLoading(true);
        try {
            const res = await fetch(`/api/customers/next-measurement-no${random ? "?random=true" : ""}`);
            if (res.ok) {
                const data = await res.json();
                if (data.nextMeasurementNo) {
                    setFormData((prev) => ({ ...prev, measurementNo: data.nextMeasurementNo }));
                    setDuplicateMeasurementError("");
                }
                if (data.highestNo != null) {
                    setMaxMeasurementNo(data.highestNo);
                }
            }
        } catch (err) {
            console.error("Failed to fetch next measurement number:", err);
        } finally {
            setAutoNumberLoading(false);
        }
    };

    const handleMeasurementModeChange = (e, newMode) => {
        if (!newMode) return;
        setMeasurementMode(newMode);
        setDuplicateMeasurementError("");
        if (newMode === "auto") {
            fetchNextMeasurementNo(false);
        }
    };

    const checkMeasurementNoAvailability = async (measNo, currentCustomerId) => {
        const trimmed = measNo ? measNo.toString().trim() : "";
        if (!trimmed) {
            setDuplicateMeasurementError("");
            return;
        }
        setCheckingDuplicate(true);
        try {
            const url = `/api/customers/check-measurement-no?no=${encodeURIComponent(trimmed)}${currentCustomerId ? `&excludeId=${currentCustomerId}` : ""}`;
            const res = await fetch(url);
            if (res.ok) {
                const data = await res.json();
                if (data.exists) {
                    setDuplicateMeasurementError(data.message || `M# ${trimmed} is already assigned, use another`);
                } else {
                    setDuplicateMeasurementError("");
                }
            }
        } catch (err) {
            console.error("Duplicate check failed:", err);
        } finally {
            setCheckingDuplicate(false);
        }
    };

    const handleCustomMeasurementNoChange = (e) => {
        const val = e.target.value.replace(/[^0-9]/g, "");
        setFormData((prev) => ({ ...prev, measurementNo: val }));
        if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
        checkTimerRef.current = setTimeout(() => {
            checkMeasurementNoAvailability(val, formData.id);
        }, 300);
    };

    // First category in the list as default
    const getDefaultCategoryId = (cats) => {
        return (cats || []).length > 0 ? cats[0].id : null;
    };

    const [phoneCountry, setPhoneCountry] = useState("PK");
    const [phoneChanged, setPhoneChanged] = useState(false);
    const originalPhoneRef = useRef("");

    const [formData, setFormData] = useState({
        name: "",
        fatherName: "",
        measurementNo: "",
        phone: "",
        address: "",
        accountCategoryId: getDefaultCategoryId(accountCategories),
        notes: "",
        balance: 0,
    });

    const resetForm = () => {
        setPhoneCountry("PK");
        setPhoneChanged(false);
        originalPhoneRef.current = "";
        setFormData({
            name: "",
            fatherName: "",
            measurementNo: "",
            phone: "",
            address: "",
            code: "",
            accountCategoryId: getDefaultCategoryId(categories),
            notes: "",
            balance: 0,
        });
        setMeasurementMode("auto");
        setDuplicateMeasurementError("");
        setCheckingDuplicate(false);
        if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
        setImageFile(null);
        setImagePreview(null);
        setError("");
        setLoading(false);
    };

    const handleOpen = () => {
        resetForm();
        setShowForm(true);
        fetchNextMeasurementNo(false);
    };

    const handleClose = () => {
        if (!loading) {
            setShowForm(false);
            resetForm();
        }
    };

    const handleInputChange = (e) => {
        const { name, value } = e.target;
        if (name === "phone") {
            if (/^[+\d\s().-]*$/.test(value)) {
                setPhoneChanged(true);
                setFormData((prev) => ({ ...prev, phone: value }));
            }
        } else {
            setFormData((prev) => ({ ...prev, [name]: value }));
        }
    };

    const handleImageChange = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        setImageFile(file);
        setImagePreview(URL.createObjectURL(file));
    };

    const handleRemoveImage = () => {
        setImageFile(null);
        setImagePreview(null);
        setFormData((prev) => ({ ...prev, image: null }));
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError("");

        if (measurementMode === "custom") {
            if (duplicateMeasurementError) {
                setError(duplicateMeasurementError);
                setLoading(false);
                return;
            }
            if (formData.measurementNo?.trim()) {
                try {
                    const checkUrl = `/api/customers/check-measurement-no?no=${encodeURIComponent(formData.measurementNo.trim())}${formData.id ? `&excludeId=${formData.id}` : ""}`;
                    const checkRes = await fetch(checkUrl);
                    if (checkRes.ok) {
                        const checkData = await checkRes.json();
                        if (checkData.exists) {
                            setDuplicateMeasurementError(checkData.message || "The number already exists, use another");
                            setError(checkData.message || "The number already exists, use another");
                            setLoading(false);
                            return;
                        }
                    }
                } catch (e) {
                    console.error("Check failed:", e);
                }
            }
        }

        try {
            const savedPhone = formData.id && !phoneChanged
                ? originalPhoneRef.current
                : formatCustomerPhone(formData.phone, phoneCountry);

            let imageUrl = formData.image || null;

            // Upload new image if selected
            if (imageFile) {
                const uploadData = new FormData();
                uploadData.append("file", imageFile);
                const uploadRes = await fetch("/api/upload", { method: "POST", body: uploadData });
                if (!uploadRes.ok) {
                    const d = await uploadRes.json();
                    throw new Error(d.error || "Image upload failed");
                }
                const uploadJson = await uploadRes.json();
                imageUrl = uploadJson.url;
            } else if (imagePreview === null) {
                imageUrl = null; // explicitly removed
            }

            const isEditing = formData.id;
            const url = isEditing ? `/api/customers/${formData.id}` : "/api/customers";
            const method = isEditing ? "PUT" : "POST";

            const response = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    ...formData,
                    phone: savedPhone,
                    ...(Number(formData.accountCategoryId) === 364 ? {
                        balance: undefined,
                        openingBalances: isAdmin
                            ? (formData.openingBalances || {})
                            : undefined,
                        openingBalanceReason: isAdmin
                            ? formData.openingBalanceReason
                            : undefined,
                        currentBalances: isAdmin && isEditing
                            ? (formData.currentBalances || {})
                            : undefined,
                        unidentifiedAdjustment: isAdmin && isEditing
                            ? formData.unidentifiedAdjustment
                            : undefined,
                        unidentifiedReason: isAdmin && isEditing
                            ? formData.unidentifiedReason
                            : undefined,
                        currentBalanceReason: isAdmin && isEditing
                            ? formData.currentBalanceReason
                            : undefined
                    } : {}),
                    measurementMode,
                    image: imageUrl
                }),
            });

            if (!response.ok) {
                const data = await response.json();
                throw new Error(data.error || `Failed to ${isEditing ? "update" : "create"} customer`);
            }

            const savedCustomer = await response.json();

            if (isEditing && (
                Object.keys(formData.openingBalances || {}).length ||
                Object.keys(formData.currentBalances || {}).length ||
                formData.unidentifiedAdjustment !== undefined
            )) {
                window.location.reload();
                return;
            }
            const updatedCategory = categories.find((c) => c.id === savedCustomer.accountCategoryId);
            const customerWithRelations = {
                ...savedCustomer,
                accountCategory: updatedCategory || savedCustomer.accountCategory,
            };

            if (isEditing) {
                const oldCustomer = customers.find((c) => c.id === savedCustomer.id);
                if (oldCustomer && oldCustomer.accountCategoryId !== savedCustomer.accountCategoryId) {
                    setCategories((prev) => prev.map((cat) => {
                        if (cat.id === oldCustomer.accountCategoryId) {
                            return { ...cat, _count: { ...cat._count, customers: Math.max(0, (cat._count?.customers || 0) - 1) } };
                        }
                        if (cat.id === savedCustomer.accountCategoryId) {
                            return { ...cat, _count: { ...cat._count, customers: (cat._count?.customers || 0) + 1 } };
                        }
                        return cat;
                    }));
                }
                setCustomers((prev) => prev.map((c) => (c.id === savedCustomer.id ? customerWithRelations : c)));
                setSuccessMessage("Customer updated successfully!");
            } else {
                setTotalCount((prev) => prev + 1);
                if (savedCustomer.accountCategoryId) {
                    setCategories((prev) => prev.map((cat) => {
                        if (cat.id === savedCustomer.accountCategoryId) {
                            return { ...cat, _count: { ...cat._count, customers: (cat._count?.customers || 0) + 1 } };
                        }
                        return cat;
                    }));
                }
                setCustomers((prev) => {
                    const list = [customerWithRelations, ...prev];
                    if (list.length > rowsPerPage) {
                        list.pop();
                    }
                    return list;
                });
                setSuccessMessage("Customer added successfully!");
            }

            setRefreshTrigger(prev => prev + 1);
            setShowForm(false);
            resetForm();
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleQuickAddCategory = async () => {
        if (!newCatName.trim()) return;
        setNewCatLoading(true);
        try {
            const response = await fetch("/api/account-categories", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: newCatName }),
            });

            if (!response.ok) {
                const data = await response.json();
                throw new Error(data.error || "Failed to add category");
            }

            const savedCat = await response.json();
            setCategories((prev) => [...prev, savedCat].sort((a, b) => a.name.localeCompare(b.name)));
            setFormData((prev) => ({ ...prev, accountCategoryId: savedCat.id }));
            setSuccessMessage("Category added successfully!");
            setQuickAddCatOpen(false);
            setNewCatName("");
        } catch (err) {
            setError(err.message);
        } finally {
            setNewCatLoading(false);
        }
    };

    const handleEdit = (customer) => {
        const phoneDetails = splitCustomerPhone(customer.phone);
        originalPhoneRef.current = customer.phone ?? null;
        setPhoneCountry(phoneDetails.country);
        setPhoneChanged(false);
        const hasMeasNo = Boolean(customer.measurementNo && customer.measurementNo.trim());
        setFormData({
            id: customer.id,
            name: customer.name,
            fatherName: customer.fatherName || "",
            measurementNo: customer.measurementNo || "",
            phone: phoneDetails.phone,
            address: customer.address || "",
            code: customer.code || "",
            accountCategoryId: customer.accountCategoryId || (categories.length > 0 ? categories[0].id : null),
            notes: customer.notes || "",
            balance: customer.balance || 0,
            branchBalances: customer.branchBalances || {},
            openingBalances: {},
            openingBalanceReason: "",
            currentBalances: {},
            currentBalanceReason: "",
            originalUnidentifiedBalance: customer.unidentifiedBalance || "0",
            unidentifiedAdjustment: undefined,
            unidentifiedReason: "",
            image: customer.image || null,
        });
        setMeasurementMode(hasMeasNo ? "custom" : "auto");
        setDuplicateMeasurementError("");
        setCheckingDuplicate(false);
        if (checkTimerRef.current) clearTimeout(checkTimerRef.current);
        setImageFile(null);
        setImagePreview(customer.image || null);
        setShowForm(true);
        if (!hasMeasNo) {
            fetchNextMeasurementNo(false);
        }
    };

    // Secure delete dialog state
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [customerToDelete, setCustomerToDelete] = useState(null);
    const [confirmName, setConfirmName] = useState("");
    const [deleteLoading, setDeleteLoading] = useState(false);

    const handleOpenDeleteDialog = (customer) => {
        setCustomerToDelete(customer);
        setConfirmName("");
        setDeleteDialogOpen(true);
    };

    const handlePermanentDelete = async () => {
        if (!customerToDelete || confirmName.trim() !== customerToDelete.name.trim()) return;
        setDeleteLoading(true);
        setError("");

        try {
            const response = await fetch(`/api/customers/${customerToDelete.id}?cascade=true`, {
                method: "DELETE",
            });

            if (!response.ok) {
                const data = await response.json();
                throw new Error(data.error || "Failed to delete customer");
            }

            setTotalCount((prev) => Math.max(0, prev - 1));
            if (customerToDelete.accountCategoryId) {
                setCategories((prev) => prev.map((cat) => {
                    if (cat.id === customerToDelete.accountCategoryId) {
                        return { ...cat, _count: { ...cat._count, customers: Math.max(0, (cat._count?.customers || 0) - 1) } };
                    }
                    return cat;
                }));
            }

            setCustomers((prev) => prev.filter((c) => c.id !== customerToDelete.id));
            setSuccessMessage("Customer deleted successfully!");
            setDeleteDialogOpen(false);
            setCustomerToDelete(null);
            setConfirmName("");
            setRefreshTrigger((prev) => prev + 1);
        } catch (err) {
            setError(err.message);
        } finally {
            setDeleteLoading(false);
        }
    };

    const handlePrintLedger = () => {
        if (!ledgerCustomer) return;

        // Calculate opening balance
        let openingBalance = 0;
        const sortedAllEntries = ledgerEntries.slice().sort((a, b) => compareLedgerEntries(a, b));

        if (ledgerDateFrom) {
            sortedAllEntries.forEach(entry => {
                const entryDay = ledgerAccountingDay(entry.entryDate);
                if (entryDay < ledgerDateFrom) {
                    const amt = parseFloat(entry.amount || 0);
                    if (entry.type === "DEBIT") openingBalance += amt;
                    else openingBalance -= amt;
                }
            });
        }

        // Filter and sort for the active period
        const filtered = ledgerEntries.filter(entry => {
            const entryDay = ledgerAccountingDay(entry.entryDate);
            const matchesFrom = !ledgerDateFrom || entryDay >= ledgerDateFrom;
            const matchesTo = !ledgerDateTo || entryDay <= ledgerDateTo;
            return matchesFrom && matchesTo;
        });
        const sortedFiltered = filtered.slice().sort((a, b) => compareLedgerEntries(a, b));

        let running = openingBalance;
        const fmt = (n) => "Rs. " + formatMoney(Math.abs(n)) + (n > 0 ? " Cr" : n < 0 ? " Dr" : "");
        const fmtAmt = (n) => "Rs. " + formatMoney(n);
        const dateLabel = (d) => ledgerAccountingDay(d);
        const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, c => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[c]);

        let rowsHtml = "";

        // If there's an opening balance date, add the Brought Forward row
        if (ledgerDateFrom) {
            rowsHtml += `
                <tr class="opening-row" style="background-color: #f1f5f9; font-style: italic; font-weight: bold;">
                    <td>—</td>
                    <td>${dateLabel(ledgerDateFrom)}</td>
                    <td>—</td><td>Opening Balance (Brought Forward)</td>
                    <td class="amount">—</td>
                    <td class="amount">—</td>
                    <td class="amount ${openingBalance >= 0 ? "cr" : "dr"}">${fmt(openingBalance)}</td>
                </tr>`;
        }

        rowsHtml += sortedFiltered.map((entry, idx) => {
            const amt = parseFloat(entry.amount || 0);
            if (entry.type === "DEBIT") running += amt;
            else running -= amt;
            const runLabel = fmt(running);
            const date = dateLabel(entry.entryDate);
            const time = new Date(entry.createdAt).toLocaleString("en-PK", {
                timeZone: "Asia/Karachi",
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
                hour12: true
            });
            const branch = Number(entry.branchId) === 1
                ? "Dinga"
                : Number(entry.branchId) === 2
                    ? "Kharian"
                    : entry.branch?.name || "Unidentified";
            return `
                <tr>
                    <td>${idx + 1}</td>
                    <td>${date}<br/><small>Entered: ${time}</small></td>
                    <td>${escapeHtml(branch)}</td>
                    <td>${escapeHtml(entry.description || "—")}</td>
                    <td class="amount">${entry.type === "DEBIT" ? fmtAmt(amt) : "—"}</td>
                    <td class="amount">${entry.type === "CREDIT" ? fmtAmt(amt) : "—"}</td>
                    <td class="amount ${running >= 0 ? "cr" : "dr"}">${runLabel}</td>
                </tr>`;
        }).join("");

        const printDate = new Date().toLocaleDateString("en-PK", { timeZone: "Asia/Karachi", day: "2-digit", month: "long", year: "numeric" });
        const totalDebit = sortedFiltered.reduce((s, e) => e.type === "DEBIT" ? s + parseFloat(e.amount || 0) : s, 0);
        const totalCredit = sortedFiltered.reduce((s, e) => e.type === "CREDIT" ? s + parseFloat(e.amount || 0) : s, 0);
        const finalBalance = running;
        const balanceLabel = fmt(finalBalance);

        // Period string
        const periodStr = [
            ledgerDateFrom ? `From: ${dateLabel(ledgerDateFrom)}` : null,
            ledgerDateTo ? `To: ${dateLabel(ledgerDateTo)}` : null,
        ].filter(Boolean).join("  –  ") || "All Time";

        const activeBranch = ledgerCustomer.branch || session?.user?.branch;
        const branchName = activeBranch?.name || "Grace Tailors";
        const branchTagline = activeBranch?.slogan || "Premium Stitching & Tailoring Services";
        const branchPhone = activeBranch?.phone || "";
        const branchAddress = activeBranch?.address || "";
        const branchLogo = activeBranch?.logo || "";

        const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>Account Ledger — ${escapeHtml(ledgerCustomer.name)}</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Arial', sans-serif; font-size: 12px; color: #1a1a1a; background: #fff; padding: 30px 36px; }

  /* ── TOP HEADER ── */
  .page-header { display: flex; align-items: center; justify-content: space-between; padding-bottom: 14px; border-bottom: 3px solid #1e293b; margin-bottom: 20px; }
  .brand { display: flex; flex-direction: column; }
  .shop-name { font-size: 28px; font-weight: 900; letter-spacing: 2px; text-transform: uppercase; color: #1e293b; line-height: 1; }
  .shop-tagline { font-size: 11px; color: #64748b; letter-spacing: 1px; text-transform: uppercase; margin-top: 3px; }
  .shop-contact { text-align: right; font-size: 11px; color: #475569; line-height: 1.8; }
  .doc-title { text-align: center; flex: 1; }
  .doc-title-text { font-size: 15px; font-weight: 800; text-transform: uppercase; letter-spacing: 2px; color: #1e293b; border: 2px solid #1e293b; display: inline-block; padding: 4px 18px; border-radius: 3px; }

  /* ── CUSTOMER INFO BOX ── */
  .info-section { display: flex; justify-content: space-between; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px 16px; margin-bottom: 18px; gap: 20px; }
  .info-block { display: flex; flex-direction: column; gap: 3px; }
  .info-block .row { display: flex; gap: 6px; align-items: baseline; }
  .info-label { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #94a3b8; letter-spacing: 0.5px; min-width: 72px; }
  .info-value { font-size: 12px; font-weight: 600; color: #1e293b; }
  .balance-box { align-self: center; text-align: right; padding: 10px 16px; border-radius: 6px; border: 2px solid; }
  .balance-box.cr { border-color: #15803d; background: #f0fdf4; }
  .balance-box.dr { border-color: #b91c1c; background: #fef2f2; }
  .balance-box .bal-label { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
  .balance-box .bal-amount { font-size: 18px; font-weight: 900; margin-top: 2px; }
  .balance-box.cr .bal-label, .balance-box.cr .bal-amount { color: #15803d; }
  .balance-box.dr .bal-label, .balance-box.dr .bal-amount { color: #b91c1c; }

  /* ── TABLE ── */
  table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
  thead tr { background: #1e293b; }
  thead th { color: #fff; font-weight: 700; padding: 8px 10px; text-align: left; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.5px; border: 1px solid #1e293b; }
  thead th.amount { text-align: right; }
  tbody td { padding: 6px 10px; border: 1px solid #e2e8f0; vertical-align: middle; color: #374151; }
  tbody tr:nth-child(even) td { background: #f8fafc; }
  tbody tr:hover td { background: #eff6ff; }
  td.amount { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  td.mono { font-family: monospace; color: #64748b; font-size: 11px; }
  .cr { color: #15803d; font-weight: 700; }
  .dr { color: #b91c1c; font-weight: 700; }

  /* ── TOTALS ROW ── */
  .totals-row td { background: #f1f5f9 !important; font-weight: 700; border-top: 2px solid #1e293b; font-size: 11.5px; }

  /* ── FOOTER ── */
  .page-footer { margin-top: 28px; display: flex; justify-content: space-between; align-items: flex-end; }
  .sig-block { text-align: center; }
  .sig-line { width: 160px; border-top: 1.5px solid #475569; margin: 0 auto 4px; }
  .sig-label { font-size: 10px; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; }
  .print-note { font-size: 9.5px; color: #94a3b8; text-align: right; }

  @media print {
    body { padding: 18px 24px; }
    @page { size: A4 landscape; margin: 12mm; }
    tbody tr:hover td { background: inherit; }
  }
</style>
</head>
<body>

  <!-- PAGE HEADER -->
  <div class="page-header">
    <div class="brand" style="display: flex; align-items: center; gap: 12px;">
      ${branchLogo ? `<img src="${escapeHtml(branchLogo)}" alt="Logo" style="height: 48px; max-width: 80px; object-fit: contain;" />` : ""}
      <div>
        <div class="shop-name">${escapeHtml(branchName)}</div>
        <div class="shop-tagline">${escapeHtml(branchTagline)}</div>
      </div>
    </div>
    <div class="doc-title">
      <div class="doc-title-text">Account Ledger</div>
    </div>
    <div class="shop-contact">
      <strong>${escapeHtml(branchName)}</strong><br/>
      ${branchPhone ? `<span>📞 ${escapeHtml(branchPhone)}</span><br/>` : ""}
      ${branchAddress ? `<span>📍 ${escapeHtml(branchAddress)}</span><br/>` : ""}
      Print Date: ${printDate}
    </div>
  </div>

  <!-- CUSTOMER INFO -->
  <div class="info-section">
    <div style="display:flex; gap:40px; flex:1;">
      <div class="info-block">
        <div class="row"><span class="info-label">Customer</span><span class="info-value">${escapeHtml(ledgerCustomer.name)}</span></div>
        ${ledgerCustomer.phone ? `<div class="row"><span class="info-label">Phone</span><span class="info-value">${escapeHtml(ledgerCustomer.phone)}</span></div>` : ""}
        ${ledgerCustomer.address ? `<div class="row"><span class="info-label">Address</span><span class="info-value">${escapeHtml(ledgerCustomer.address)}</span></div>` : ""}
      </div>
      <div class="info-block">
        ${ledgerCustomer.measurementNo ? `<div class="row"><span class="info-label">M. No</span><span class="info-value">${escapeHtml(ledgerCustomer.measurementNo)}</span></div>` : ""}
        <div class="row"><span class="info-label">Entries</span><span class="info-value">${sortedFiltered.length}</span></div>
        <div class="row"><span class="info-label">Period</span><span class="info-value">${periodStr}</span></div>
      </div>
    </div>
    <div class="balance-box ${finalBalance >= 0 ? "cr" : "dr"}">
      <div class="bal-label">Closing Balance</div>
      <div class="bal-amount">${balanceLabel}</div>
    </div>
  </div>

  <!-- LEDGER TABLE -->
  <table>
    <thead>
      <tr>
        <th style="width:34px">#</th>
        <th style="width:120px">Date / Time (PKT)</th>
        <th style="width:80px">Branch</th>
        <th>Description</th>
        <th class="amount" style="width:110px">Debit (Dr)</th>
        <th class="amount" style="width:110px">Credit (Cr)</th>
        <th class="amount" style="width:120px">Balance</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
      <tr class="totals-row">
        <td colspan="4" style="text-align:right; text-transform:uppercase; letter-spacing:0.5px; font-size:10.5px;">Total</td>
        <td class="amount dr">Rs. ${formatMoney(totalDebit)}</td>
        <td class="amount cr">Rs. ${formatMoney(totalCredit)}</td>
        <td class="amount ${finalBalance >= 0 ? "cr" : "dr"}">${balanceLabel}</td>
      </tr>
    </tbody>
  </table>

  <!-- PAGE FOOTER -->
  <div class="page-footer">
    <div class="sig-block">
      <div class="sig-line"></div>
      <div class="sig-label">Prepared By</div>
    </div>
    <div class="sig-block">
      <div class="sig-line"></div>
      <div class="sig-label">Authorized By</div>
    </div>
    <div class="print-note">
      This is a computer-generated ledger.<br/>
      Printed on ${printDate} &nbsp;|&nbsp; ${escapeHtml(branchName)}
    </div>
  </div>

</body>
</html>`;

        const win = window.open("", "_blank", "width=900,height=700");
        win.document.write(html);
        win.document.close();
        win.focus();
        setTimeout(() => { win.print(); }, 400);
    };

    const [whatsAppCustomer, setWhatsAppCustomer] = useState(null);
    const [whatsAppPeriod, setWhatsAppPeriod] = useState("all");
    const [whatsAppFrom, setWhatsAppFrom] = useState("");
    const [whatsAppTo, setWhatsAppTo] = useState("");

    const handleOpenWhatsAppDialog = (customer) => {
        setWhatsAppCustomer(customer);
        setWhatsAppPeriod("all");
        setWhatsAppFrom("");
        setWhatsAppTo("");
    };

    const handleWhatsAppLedgerStatement = async (
        customer = ledgerCustomer,
        from = ledgerDateFrom,
        to = ledgerDateTo
    ) => {
        if (!customer?.id) return;

        if (from && to && from > to) {
            alert("Please select a valid date range.");
            return;
        }

        const win = window.open("about:blank", "_blank");

        if (!win) {
            alert("Please allow popups for WhatsApp sharing.");
            return;
        }

        win.opener = null;
        win.document.body.textContent = "Preparing account statement...";

        try {
            const res = await fetch(
                `/api/ledger?customerId=${customer.id}&limit=1000`,
                { cache: "no-store" }
            );

            if (!res.ok) throw new Error("Unable to load ledger.");

            const data = await res.json();

            if (!Array.isArray(data.entries)) {
                throw new Error("Invalid ledger response.");
            }

            if (Number(data.totalCount) > data.entries.length ||
                data.entries.length >= 1000) {
                throw new Error("Ledger is too long. Please verify the complete history before sharing.");
            }

            const entries = data.entries.slice().sort(compareLedgerEntries);

            const money = n => formatMoney(Math.abs(n));

            const balanceText = n =>
                `Rs. ${money(n)}${n > 0 ? " Cr" : n < 0 ? " Dr" : ""}`;

            let opening = 0;
            let debit = 0;
            let credit = 0;

            for (const entry of entries) {
                if (from && ledgerAccountingDay(entry.entryDate) < from) {
                    const amount = Number(entry.amount || 0);
                    opening += entry.type === "DEBIT" ? amount : -amount;
                }
            }

            let running = opening;

            const period = from || to
                ? `${from || "Beginning"} to ${to || "Latest"}`
                : "All History";

            const lines = [
                "*GRACE TAILORS & CLOTH HOUSE*",
                "*GC CLOTH HOUSE & TAILORS*",
                "",
                "*CUSTOMER ACCOUNT STATEMENT*",
                "",
                `Customer: ${customer.name}`,
                `M. No: ${customer.measurementNo || "—"}`,
                `Period: ${period}`,
                "",
                `*Opening Balance: ${balanceText(opening)}*`,
                "━━━━━━━━━━━━━━"
            ];

            for (const entry of entries) {
                const day = ledgerAccountingDay(entry.entryDate);

                if (from && day < from) continue;
                if (to && day > to) continue;

                const amount = Number(entry.amount || 0);
                const isDebit = entry.type === "DEBIT";

                const branch = Number(entry.branchId) === 1
                    ? "Dinga"
                    : Number(entry.branchId) === 2
                        ? "Kharian"
                        : entry.branch?.name || "Unidentified";

                if (isDebit) {
                    debit += amount;
                    running += amount;
                } else {
                    credit += amount;
                    running -= amount;
                }

                lines.push(
                    "",
                    `*${day} | ${branch}*`,
                    entry.description || "Ledger Entry",
                    `${isDebit ? "بنام (Debit)" : "جمع (Credit)"}: Rs. ${money(amount)}`,
                    `Balance: ${balanceText(running)}`,
                    "━━━━━━━━━━━━━━"
                );
            }

            lines.push(
                "",
                `*Total Debit (بنام): Rs. ${money(debit)}*`,
                `*Total Credit (جمع): Rs. ${money(credit)}*`,
                `*Closing Balance: ${balanceText(running)}*`,
                "",
                running > 0.005
                    ? `واجب الادا رقم: ${money(running)} روپے`
                    : running < -0.005
                        ? `گاہک کی اضافی جمع رقم: ${money(running)} روپے`
                        : "حساب برابر ہے۔",
                "",
                "Thank you for your business."
            );

            if (!from && !to &&
                Math.abs(running - Number(customer.balance || 0)) > 0.01) {
                throw new Error("Account balance differs from ledger history. Please verify before sharing.");
            }

            const phone = getWhatsAppPhone(customer.phone);

            const encoded = encodeURIComponent(lines.join("\n"));

            const url = phone
                ? `https://wa.me/${phone}?text=${encoded}`
                : `https://wa.me/?text=${encoded}`;

            if (url.length > 8000) {
                throw new Error("Statement is too long for WhatsApp. Please select a shorter date range or use Print Ledger.");
            }

            win.location.replace(url);

        } catch (err) {
            win.close();
            alert(err.message || "Unable to prepare WhatsApp statement.");
        }
    };

    const handlePrintActiveBalances = async () => {
        const win = window.open("", "_blank", "width=950,height=700");

        if (!win) {
            alert("Please allow popups to print the customer balance report.");
            return;
        }

        win.document.write(
            "<html><body style='font-family:Arial;padding:30px'>" +
            "<h2>Preparing customer balance report...</h2>" +
            "<p>Please wait.</p></body></html>"
        );
        win.document.close();

        setPrintingBalances(true);
        try {
            const queryParams = new URLSearchParams({
                page: "1",
                limit: "5000",
                printMode: "1",
                search: debouncedSearch,
                name: debouncedFilters.name,
                fatherName: debouncedFilters.fatherName,
                phone: debouncedFilters.phone,
                address: debouncedFilters.address,
                categoryId: filterCategory ? filterCategory.id.toString() : "",
                measurementNo: debouncedFilters.measurementNo || debouncedMeasurementNo,
                sortBy,
                sortOrder,
                ...(isAdmin ? {
                    includeAge: "1",
                    ageFilter,
                    ageBranch
                } : {})
            });
            const res = await fetch(`/api/customers?${queryParams.toString()}`);
            if (!res.ok) {
                const errorData = await res.json().catch(() => ({}));
                throw new Error(
                    errorData.error || `Customer report request failed (${res.status})`
                );
            }

            const data = await res.json();
            if (data.totalCount > (data.customers || []).length) {
                throw new Error(
                    "Too many matching customers. Narrow the filters before printing."
                );
            }

            const customersToPrint = (data.customers || []).map(c => {
                const aging = ageBranch === "ALL"
                    ? c.balanceAging
                    : c.balanceAging?.branchAging?.[ageBranch];

                return {
                    ...c,
                    balance: isAdmin && ageBranch !== "ALL"
                        ? aging?.balance ?? "0"
                        : c.balance,
                    printAgeLabel: isAdmin ? aging?.ageLabel : null
                };
            });
            const activeCustomers = customersToPrint.filter(c => parseFloat(c.balance || 0) !== 0);

            const printDate = new Date().toLocaleDateString("en-PK", { day: "2-digit", month: "long", year: "numeric" });
            const totalBalance = activeCustomers.reduce((sum, c) => sum + parseFloat(c.balance || 0), 0);
            const activeBranch = session?.user?.branch;
            const branchName = activeBranch?.name || "Grace Tailors";
            const branchTagline = activeBranch?.slogan || "Premium Stitching & Tailoring Services";
            const branchPhone = activeBranch?.phone || "";
            const branchLogo = activeBranch?.logo || "";

            // Build applied filters string
            const appliedFilters = [];
            if (debouncedSearch) {
                appliedFilters.push(`<strong>Search:</strong> "${debouncedSearch}"`);
            }
            if (filterCategory) {
                appliedFilters.push(`<strong>Category:</strong> ${filterCategory.name}`);
            }
            if (debouncedMeasurementNo) {
                appliedFilters.push(`<strong>Map No:</strong> "${debouncedMeasurementNo}"`);
            }
            if (isAdmin && ageFilter !== "ALL") {
                const label = ageFilter === "OUTSTANDING"
                    ? "All Outstanding"
                    : ageFilter === "REVIEW"
                        ? "Requires Verification"
                        : `Older than ${Number(ageFilter)} days`;

                appliedFilters.push(`<strong>Balance Age:</strong> ${label}`);
            }

            if (isAdmin && ageBranch !== "ALL") {
                appliedFilters.push(
                    `<strong>Balance Branch:</strong> ${
                        ageBranch === "1" ? "GR - Dinga" : "GC - Kharian"
                    }`
                );
            }

            const filtersStr = appliedFilters.length > 0 ? appliedFilters.join(" &nbsp;|&nbsp; ") : "All Customers";

            const fmt = (n) => "Rs. " + formatMoney(Math.abs(n)) + (n > 0 ? " Cr" : n < 0 ? " Dr" : "");

            let rowsHtml = activeCustomers.map((c, idx) => {
                const bal = parseFloat(c.balance || 0);
                return `
                    <tr>
                        <td style="text-align: center;">${idx + 1}</td>
                        <td><strong>${c.name}</strong>${c.fatherName ? ` <span style="color:#555;font-size:10px;">s/o ${c.fatherName}</span>` : ""}</td>
                        <td>${c.address || "—"}</td>
                        <td>${c.phone || "—"}</td>
                        <td class="amount ${bal > 0 ? 'cr' : 'dr'}">
                            ${fmt(bal)}
                            ${c.printAgeLabel
                                ? `<div style="font-size:10px;color:#64748b;margin-top:3px;">${c.printAgeLabel}</div>`
                                : ""}
                        </td>
                    </tr>`;
            }).join("");

            if (activeCustomers.length === 0) {
                rowsHtml = `<tr><td colspan="5" style="text-align: center; padding: 20px; color: #666;">No customers with active balances found.</td></tr>`;
            }

            const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<title>Customer Balances Report</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Arial', sans-serif; font-size: 12px; color: #1a1a1a; background: #fff; padding: 30px 36px; }

  /* ── HEADER ── */
  .page-header { display: flex; align-items: center; justify-content: space-between; padding-bottom: 14px; border-bottom: 3px solid #1e293b; margin-bottom: 20px; }
  .brand { display: flex; flex-direction: column; }
  .shop-name { font-size: 28px; font-weight: 900; letter-spacing: 2px; text-transform: uppercase; color: #1e293b; line-height: 1; }
  .shop-tagline { font-size: 11px; color: #64748b; letter-spacing: 1px; text-transform: uppercase; margin-top: 3px; }
  .shop-contact { text-align: right; font-size: 11px; color: #475569; line-height: 1.8; }
  .doc-title { text-align: center; flex: 1; }
  .doc-title-text { font-size: 14px; font-weight: 800; text-transform: uppercase; letter-spacing: 1.5px; color: #1e293b; border: 2px solid #1e293b; display: inline-block; padding: 4px 18px; border-radius: 3px; }

  /* ── TABLE ── */
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 15px; }
  thead tr { background: #1e293b; }
  thead th { color: #fff; font-weight: 700; padding: 10px 12px; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; border: 1px solid #1e293b; }
  thead th.amount { text-align: right; }
  tbody td { padding: 8px 12px; border: 1px solid #e2e8f0; vertical-align: middle; color: #374151; }
  tbody tr:nth-child(even) td { background: #f8fafc; }
  td.amount { text-align: right; white-space: nowrap; font-weight: bold; }
  .cr { color: #15803d; }
  .dr { color: #b91c1c; }

  /* ── TOTALS ROW ── */
  .totals-row td { background: #f1f5f9 !important; font-weight: 700; border-top: 2px solid #1e293b; font-size: 12px; padding: 10px 12px; }

  /* ── FOOTER ── */
  .page-footer { margin-top: 35px; display: flex; justify-content: space-between; align-items: flex-end; }
  .sig-block { text-align: center; }
  .sig-line { width: 160px; border-top: 1.5px solid #475569; margin: 0 auto 4px; }
  .sig-label { font-size: 10px; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; }
  .print-note { font-size: 9.5px; color: #94a3b8; text-align: right; }

  @media print {
    body { padding: 18px 24px; }
    @page { size: A4; margin: 12mm; }
  }
</style>
</head>
<body>

  <!-- PAGE HEADER -->
  <div class="page-header">
    <div class="brand" style="display: flex; align-items: center; gap: 12px;">
      ${branchLogo ? `<img src="${branchLogo}" alt="Logo" style="height: 48px; max-width: 80px; object-fit: contain;" />` : ""}
      <div>
        <div class="shop-name">${branchName}</div>
        <div class="shop-tagline">${branchTagline}</div>
      </div>
    </div>
    <div class="shop-contact">
      <strong>${branchName}</strong><br/>
      ${branchPhone ? `<span>📞 ${branchPhone}</span><br/>` : ""}
      Print Date: ${printDate}
    </div>
  </div>

  <!-- SUMMARY BOX -->
  <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px; flex-wrap: wrap; gap: 10px;">
    <div>
        <span style="font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase;">Filters Applied:</span>
        <span style="font-size: 12px; font-weight: 600; color: #1e293b; margin-left: 5px;">${filtersStr}</span>
    </div>
    <div style="display: flex; gap: 20px;">
        <div>
            <span style="font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase;">Total Customers:</span>
            <span style="font-size: 14px; font-weight: 800; color: #1e293b; margin-left: 5px;">${activeCustomers.length}</span>
        </div>
        <div>
            <span style="font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase;">Net Balance:</span>
            <span style="font-size: 16px; font-weight: 900; margin-left: 5px; color: ${totalBalance >= 0 ? '#15803d' : '#b91c1c'}">${fmt(totalBalance)}</span>
        </div>
    </div>
  </div>

  <!-- BALANCES TABLE -->
  <table>
    <thead>
      <tr>
        <th style="width: 50px; text-align: center;">Sr #</th>
        <th>Customer Name</th>
        <th>Address</th>
        <th>Phone No</th>
        <th class="amount" style="width: 150px;">Current Balance</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
      ${activeCustomers.length > 0 ? `
      <tr class="totals-row">
        <td colspan="4" style="text-align: right; text-transform: uppercase; letter-spacing: 0.5px;">Net Total Balance</td>
        <td class="amount ${totalBalance >= 0 ? 'cr' : 'dr'}">${fmt(totalBalance)}</td>
      </tr>
      ` : ''}
    </tbody>
  </table>

  <!-- PAGE FOOTER -->
  <div class="page-footer">
    <div class="sig-block">
      <div class="sig-line"></div>
      <div class="sig-label">Prepared By</div>
    </div>
    <div class="sig-block">
      <div class="sig-line"></div>
      <div class="sig-label">Authorized By</div>
    </div>
    <div class="print-note">
      Printed on ${printDate} &nbsp;|&nbsp; ${branchName}
    </div>
  </div>

</body>
</html>`;

            if (win.closed) {
                throw new Error("The print window was closed.");
            }

            win.document.open();
            win.document.write(html);
            win.document.close();
            win.focus();
            setTimeout(() => { win.print(); }, 400);
        } catch (err) {
            console.error("Print active balances error:", err);
            if (!win.closed) win.close();
            alert(err.message || "Failed to load customer list for printing.");
        } finally {
            setPrintingBalances(false);
        }
    };

    const refreshCustomerLedger = async (customer) => {
        if (!customer?.id) return;

        const res = await fetch(
            `/api/ledger?customerId=${customer.id}&limit=1000`,
            { cache: "no-store" }
        );

        const data = await res.json();

        if (!res.ok) {
            throw new Error(data.error || "Failed to refresh customer ledger.");
        }

        setLedgerEntries(
            Array.isArray(data.entries) ? data.entries : []
        );
    };

    const handleOpenLedger = async (customer) => {
        setLedgerCustomer(customer);
        setLedgerEntries([]);
        setLedgerOpen(true);
        setLedgerLoading(true);
        setLedgerDateFrom("");
        setLedgerDateTo("");
        try {
            await refreshCustomerLedger(customer);
        } catch {
            setLedgerEntries([]);
        } finally {
            setLedgerLoading(false);
        }
    };

    const hasActiveSearch = Boolean(
        customerSearchFilters.name ||
        customerSearchFilters.fatherName ||
        customerSearchFilters.phone ||
        customerSearchFilters.address ||
        customerSearchFilters.measurementNo
    );

    const hasActiveFilters = searchQuery || filterCategory || filterMeasurementNo || hasActiveSearch;

    const clearFilters = () => {
        setSearchQuery("");
        setDebouncedSearch("");
        setFilterMeasurementNo("");
        setDebouncedMeasurementNo("");
        setFilterCategory(null);
        setCustomerSearchFilters({
            name: "",
            fatherName: "",
            phone: "",
            address: "",
            measurementNo: "",
        });
        setShowCustomerGrid(false);
        setPage(0);
    };

    const filteredCustomers = customers || [];

    const customerCategories = (categories || []).filter(
        (cat) =>
            !(cat.name || "").toLowerCase().includes("cutter") &&
            !(cat.name || "").toLowerCase().includes("tailor")
    );

    const categoryStats = customerCategories.map((cat) => ({
        ...cat,
        count: cat._count?.customers || 0,
    }));

    const statColors = [
        { bg: "primary.light", color: "primary.main" },
        { bg: "success.light", color: "success.main" },
        { bg: "info.light", color: "info.main" },
        { bg: "warning.light", color: "warning.main" },
        { bg: "secondary.light", color: "secondary.main" },
    ];

    // Calculate ledger filters and opening balance
    const sortedAllLedgerEntries = ledgerEntries.slice().sort((a, b) => compareLedgerEntries(a, b));
    let openingBalance = 0;
    if (ledgerDateFrom) {
        sortedAllLedgerEntries.forEach(entry => {
            const entryDay = ledgerAccountingDay(entry.entryDate);
            if (entryDay < ledgerDateFrom) {
                const amt = parseFloat(entry.amount || 0);
                if (entry.type === "DEBIT") openingBalance += amt;
                else openingBalance -= amt;
            }
        });
    }

    const sortedFilteredEntries = ledgerEntries.filter(entry => {
        const entryDay = ledgerAccountingDay(entry.entryDate);
        const matchesFrom = !ledgerDateFrom || entryDay >= ledgerDateFrom;
        const matchesTo = !ledgerDateTo || entryDay <= ledgerDateTo;
        return matchesFrom && matchesTo;
    }).sort((a, b) => compareLedgerEntries(a, b));

    if (!canView && !isAdmin && session) {
        return (
            <Box sx={{ p: 4, display: "flex", justifyContent: "center" }}>
                <Alert severity="error" variant="filled" sx={{ borderRadius: 2, maxWidth: 600 }}>
                    Access Denied: You do not have permission to view Account Management.
                </Alert>
            </Box>
        );
    }

    return (
        <>
        <Box sx={{ width: "100%", p: 3 }}>

            {/* ── Summary Cards ─────────────────────────────── */}
            <Box sx={{ display: "flex", gap: 2, mb: 3, flexWrap: { xs: "wrap", md: "nowrap" } }}>
                {/* Total Customers */}
                <Box sx={{ flex: "1 1 0%", minWidth: 0 }}>
                    <Card
                        elevation={0}
                        sx={{
                            borderRadius: 3,
                            background: "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
                            color: "white",
                            boxShadow: "0 4px 20px rgba(37,99,235,0.25)",
                            height: "100%",
                        }}
                    >
                        <CardContent sx={{ p: 2.5, "&:last-child": { pb: 2.5 } }}>
                            <Typography variant="caption" sx={{ fontWeight: 600, opacity: 0.85, textTransform: "uppercase", letterSpacing: 0.5 }}>
                                Total Customers
                            </Typography>
                            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 1 }}>
                                <Typography variant="h4" sx={{ fontWeight: 800 }}>
                                    {totalCount}
                                </Typography>
                                <Box sx={{ bgcolor: "rgba(255,255,255,0.2)", p: 1, borderRadius: 2 }}>
                                    <Users size={22} color="white" />
                                </Box>
                            </Box>
                        </CardContent>
                    </Card>
                </Box>

                {/* Maximum Measurement No */}
                <Box sx={{ flex: "1 1 0%", minWidth: 0 }}>
                    <Card
                        elevation={0}
                        sx={{
                            borderRadius: 3,
                            border: "1px solid",
                            borderColor: isDark ? "rgba(124, 58, 237, 0.3)" : "rgba(124, 58, 237, 0.2)",
                            background: isDark
                                ? "linear-gradient(135deg, rgba(124, 58, 237, 0.15) 0%, rgba(79, 70, 229, 0.1) 100%)"
                                : "linear-gradient(135deg, #f5f3ff 0%, #ede9fe 100%)",
                            height: "100%",
                            boxShadow: isDark ? "0 4px 20px rgba(0,0,0,0.3)" : "0 4px 20px rgba(124,58,237,0.12)",
                            transition: "transform 0.2s, box-shadow 0.2s",
                            "&:hover": { transform: "translateY(-2px)", boxShadow: "0 6px 20px rgba(124,58,237,0.2)" },
                        }}
                    >
                        <CardContent sx={{ p: 2.5, "&:last-child": { pb: 2.5 } }}>
                            <Typography variant="caption" sx={{ fontWeight: 700, color: isDark ? "#c4b5fd" : "#6d28d9", textTransform: "uppercase", letterSpacing: 0.5 }}>
                                Max Measurement No
                            </Typography>
                            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 1 }}>
                                <Typography variant="h4" sx={{ fontWeight: 800, color: isDark ? "#ede9fe" : "#5b21b6" }}>
                                    {maxMeasurementNo ? `M# ${maxMeasurementNo}` : "—"}
                                </Typography>
                                <Box sx={{ bgcolor: isDark ? "rgba(124, 58, 237, 0.3)" : "#ddd6fe", color: isDark ? "#e0e7ff" : "#6d28d9", p: 1, borderRadius: 2 }}>
                                    <Ruler size={22} />
                                </Box>
                            </Box>
                        </CardContent>
                    </Card>
                </Box>

                {/* Category Stats */}
                {categoryStats.map((stat, idx) => {
                    const c = statColors[idx % statColors.length];
                    return (
                        <Box key={stat.id} sx={{ flex: "1 1 0%", minWidth: 0 }}>
                            <Card
                                elevation={0}
                                sx={{
                                    borderRadius: 3,
                                    border: "1px solid",
                                    borderColor: "divider",
                                    height: "100%",
                                    transition: "transform 0.2s, box-shadow 0.2s",
                                    "&:hover": { transform: "translateY(-2px)", boxShadow: "0 6px 20px rgba(0,0,0,0.08)" },
                                }}
                            >
                                <CardContent sx={{ p: 2.5, "&:last-child": { pb: 2.5 } }}>
                                    <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5 }}>
                                        {stat.name}
                                    </Typography>
                                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: 1 }}>
                                        <Typography variant="h4" sx={{ fontWeight: 800, color: "text.primary" }}>
                                            {stat.count}
                                        </Typography>
                                        <Box sx={{ bgcolor: c.bg, color: c.color, p: 1, borderRadius: 2 }}>
                                            <User size={20} />
                                        </Box>
                                    </Box>
                                </CardContent>
                            </Card>
                        </Box>
                    );
                })}
            </Box>

            {/* ── Customer Information Search Panel ── */}
            <Card variant="outlined" sx={{ mb: 3, borderRadius: 3, border: '1px solid', borderColor: isDark ? "rgba(255, 255, 255, 0.12)" : "#e5e7eb", overflow: 'visible', bgcolor: 'background.paper', boxShadow: isDark ? 'none' : '0 2px 10px rgba(0,0,0,0.03)' }}>
                <Box sx={{ px: 2.5, pt: 2, pb: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderLeft: '4px solid #7c3aed', bgcolor: isDark ? "rgba(124, 58, 237, 0.04)" : "transparent" }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                        <User size={18} color="#7c3aed" />
                        <Typography variant="subtitle1" fontWeight={700} color="text.primary">Customer Information Search</Typography>
                    </Box>
                    {hasActiveSearch && (
                        <Button
                            size="small"
                            variant="text"
                            color="secondary"
                            startIcon={<X size={14} />}
                            onClick={() => {
                                setCustomerSearchFilters({ name: "", fatherName: "", phone: "", address: "", measurementNo: "" });
                                setShowCustomerGrid(false);
                            }}
                            sx={{ textTransform: "none" }}
                        >
                            Clear Search
                        </Button>
                    )}
                </Box>
                <Box sx={{ p: 2.5, pt: 1.5 }}>
                    <Grid container spacing={2}>
                        <Grid size={{ xs: 12 }}>
                            <Box sx={{ display: 'flex', gap: 2, flexDirection: { xs: 'column', lg: 'row' }, width: '100%', alignItems: 'center' }}>
                                {/* Name input */}
                                <Box sx={{ flex: 1.1, minWidth: 0, width: '100%' }}>
                                    <TextField
                                        fullWidth
                                        size="small"
                                        label="Name"
                                        placeholder="Search name…"
                                        value={customerSearchFilters.name}
                                        onChange={(e) => handleFilterChange("name", e.target.value)}
                                        sx={FIELD_SX}
                                    />
                                </Box>

                                {/* Father Name input */}
                                <Box sx={{ flex: 1, minWidth: 0, width: '100%' }}>
                                    <TextField
                                        fullWidth
                                        size="small"
                                        label="Father Name"
                                        placeholder="Father name…"
                                        value={customerSearchFilters.fatherName}
                                        onChange={(e) => handleFilterChange("fatherName", e.target.value)}
                                        sx={FIELD_SX}
                                    />
                                </Box>

                                {/* Phone Number input */}
                                <Box sx={{ flex: 1.1, minWidth: 0, width: '100%' }}>
                                    <TextField
                                        fullWidth
                                        size="small"
                                        label="Phone Number"
                                        placeholder="Phone number…"
                                        value={customerSearchFilters.phone}
                                        onChange={(e) => handleFilterChange("phone", e.target.value)}
                                        sx={FIELD_SX}
                                    />
                                </Box>

                                {/* Address input */}
                                <Box sx={{ flex: 1.6, minWidth: 0, width: '100%' }}>
                                    <TextField
                                        fullWidth
                                        size="small"
                                        label="Address"
                                        placeholder="Address…"
                                        value={customerSearchFilters.address}
                                        onChange={(e) => handleFilterChange("address", e.target.value)}
                                        sx={FIELD_SX}
                                    />
                                </Box>

                                {/* Measurement No input */}
                                <Box sx={{ flex: 0.8, minWidth: 0, width: '100%' }}>
                                    <TextField
                                        fullWidth
                                        size="small"
                                        label="Measurement No"
                                        placeholder="M#…"
                                        value={customerSearchFilters.measurementNo}
                                        onChange={(e) => handleFilterChange("measurementNo", e.target.value)}
                                        sx={FIELD_SX}
                                    />
                                </Box>
                            </Box>

                            {/* Clickable Customer Search Results Grid */}
                            {showCustomerGrid && hasActiveSearch && customers.length > 0 && (
                                <Card variant="outlined" sx={{ mt: 2, border: '1px solid', borderColor: isDark ? "rgba(255, 255, 255, 0.12)" : "#d1d5db", borderRadius: 2, overflow: 'hidden', bgcolor: 'background.paper', boxShadow: isDark ? '0 4px 12px rgba(0,0,0,0.4)' : '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}>
                                    <TableContainer sx={{ maxHeight: 250 }}>
                                        <Table size="small" stickyHeader>
                                            <TableHead>
                                                <TableRow>
                                                    <TableCell sx={{ fontWeight: 700, backgroundColor: isDark ? "#1e293b" : "#f3f4f6", color: 'text.primary', borderColor: "divider" }}>Name</TableCell>
                                                    <TableCell sx={{ fontWeight: 700, backgroundColor: isDark ? "#1e293b" : "#f3f4f6", color: 'text.primary', borderColor: "divider" }}>Father Name</TableCell>
                                                    <TableCell sx={{ fontWeight: 700, backgroundColor: isDark ? "#1e293b" : "#f3f4f6", color: 'text.primary', borderColor: "divider" }}>Phone Number</TableCell>
                                                    <TableCell sx={{ fontWeight: 700, backgroundColor: isDark ? "#1e293b" : "#f3f4f6", color: 'text.primary', borderColor: "divider" }}>Address</TableCell>
                                                    <TableCell sx={{ fontWeight: 700, backgroundColor: isDark ? "#1e293b" : "#f3f4f6", color: 'text.primary', borderColor: "divider" }}>Measurement No</TableCell>
                                                </TableRow>
                                            </TableHead>
                                            <TableBody>
                                                {customers.map((cust) => (
                                                    <TableRow
                                                        key={cust.id}
                                                        hover
                                                        onClick={() => {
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
                                                                backgroundColor: isDark ? "rgba(124, 58, 237, 0.15) !important" : "#f3e8ff !important"
                                                            }
                                                        }}
                                                    >
                                                        <TableCell sx={{ fontWeight: 600, color: 'text.primary', borderColor: "divider" }}>{cust.name}</TableCell>
                                                        <TableCell sx={{ color: 'text.secondary', borderColor: "divider" }}>{cust.fatherName || "—"}</TableCell>
                                                        <TableCell sx={{ color: 'text.secondary', borderColor: "divider" }}>{cust.phone || "—"}</TableCell>
                                                        <TableCell sx={{ color: 'text.secondary', borderColor: "divider" }}>{cust.address || "—"}</TableCell>
                                                        <TableCell sx={{ color: isDark ? "#c4b5fd" : '#7c3aed', fontWeight: 700, borderColor: "divider" }}>M# {cust.measurementNo || "—"}</TableCell>
                                                    </TableRow>
                                                ))}
                                            </TableBody>
                                        </Table>
                                    </TableContainer>
                                </Card>
                            )}
                        </Grid>
                    </Grid>
                </Box>
            </Card>

            {/* ── Action Bar ────────────────────────────────── */}
            <Stack
                direction={{ xs: "column", sm: "row" }}
                spacing={2}
                alignItems={{ xs: "stretch", sm: "center" }}
                justifyContent="space-between"
                sx={{ mb: 3 }}
            >
                <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ flex: 1, flexWrap: "wrap" }}>
                    <TextField
                        placeholder="Name, phone, address, M#…"
                        variant="outlined"
                        size="small"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        InputProps={{
                            startAdornment: (
                                <InputAdornment position="start" sx={{ color: "text.secondary", mr: 1 }}>
                                    <Search size={18} />
                                </InputAdornment>
                            ),
                        }}
                        sx={{ minWidth: 260, bgcolor: "background.paper", "& .MuiOutlinedInput-root": { borderRadius: 2 } }}
                    />
                    <TextField
                        placeholder="Filter by M#…"
                        variant="outlined"
                        size="small"
                        value={filterMeasurementNo}
                        onChange={(e) => setFilterMeasurementNo(e.target.value)}
                        InputProps={{
                            startAdornment: (
                                <InputAdornment position="start" sx={{ color: "text.secondary", mr: 1 }}>
                                    <Ruler size={16} />
                                </InputAdornment>
                            ),
                        }}
                        sx={{ width: 180, bgcolor: "background.paper", "& .MuiOutlinedInput-root": { borderRadius: 2 } }}
                    />
                    <Autocomplete
                        options={customerCategories}
                        getOptionLabel={(option) => option.name || ""}
                        value={filterCategory}
                        onChange={(e, newValue) => setFilterCategory(newValue)}
                        sx={{ minWidth: 220 }}
                        ListboxProps={{ style: { minWidth: 220 } }}
                        renderInput={(params) => (
                            <TextField
                                {...params}
                                placeholder="Filter by Category"
                                size="small"
                                sx={{ bgcolor: "background.paper", "& .MuiOutlinedInput-root": { borderRadius: 2 } }}
                            />
                        )}
                    />
                    {isAdmin && (
                        <>
                            <TextField
                                select
                                size="small"
                                label="Balance Age"
                                value={ageFilter}
                                onChange={e => {
                                    setAgeFilter(e.target.value);
                                    setPage(0);
                                }}
                                sx={{
                                    minWidth: 185,
                                    bgcolor: "background.paper"
                                }}
                            >
                                <MenuItem value="ALL">
                                    All Customers
                                </MenuItem>
                                <MenuItem value="OUTSTANDING">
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
                                label="Balance Branch"
                                value={ageBranch}
                                onChange={e => {
                                    setAgeBranch(e.target.value);
                                    setPage(0);
                                }}
                                sx={{
                                    minWidth: 155,
                                    bgcolor: "background.paper"
                                }}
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
                        </>
                    )}

                    <FormControl size="small" sx={{ minWidth: 160 }}>
                        <InputLabel id="sort-by-label">Sort By</InputLabel>
                        <Select
                            labelId="sort-by-label"
                            label="Sort By"
                            value={sortBy}
                            onChange={(e) => {
                                setSortBy(e.target.value);
                                setPage(0);
                            }}
                            sx={{ borderRadius: 2, bgcolor: "background.paper" }}
                        >
                            <MenuItem value="createdAt">Date Created</MenuItem>
                            <MenuItem value="name">Name</MenuItem>
                            <MenuItem value="fatherName">Father&apos;s Name</MenuItem>
                            <MenuItem value="measurementNo">Measurement No</MenuItem>
                            <MenuItem value="balance">Balance</MenuItem>
                            {isAdmin && (
                                <MenuItem value="balanceAge">
                                    Balance Age
                                </MenuItem>
                            )}
                            <MenuItem value="phone">Phone</MenuItem>
                            <MenuItem value="address">Address</MenuItem>
                        </Select>
                    </FormControl>
                    <FormControl size="small" sx={{ minWidth: 150 }}>
                        <InputLabel id="sort-order-label">Sort Order</InputLabel>
                        <Select
                            labelId="sort-order-label"
                            label="Sort Order"
                            value={sortOrder}
                            onChange={(e) => {
                                setSortOrder(e.target.value);
                                setPage(0);
                            }}
                            sx={{ borderRadius: 2, bgcolor: "background.paper" }}
                        >
                            <MenuItem value="asc">
                                {sortBy === "balanceAge"
                                    ? "Newest Balance First"
                                    : sortBy === "balance"
                                        ? "Lowest Balance First"
                                        : "A to Z (Ascending)"}
                            </MenuItem>
                            <MenuItem value="desc">
                                {sortBy === "balanceAge"
                                    ? "Oldest Balance First"
                                    : sortBy === "balance"
                                        ? "Highest Balance First"
                                        : "Z to A (Descending)"}
                            </MenuItem>
                        </Select>
                    </FormControl>
                    {(hasActiveFilters ||
                        ageFilter !== "ALL" ||
                        ageBranch !== "ALL" ||
                        sortBy === "balanceAge") && (
                        <Button
                            size="small"
                            variant="outlined"
                            color="inherit"
                            startIcon={<X size={15} />}
                            onClick={() => {
                                clearFilters();
                                setAgeFilter("ALL");
                                setAgeBranch("ALL");
                                setSortBy("createdAt");
                                setSortOrder("desc");
                                setPage(0);
                                setRefreshTrigger(v => v + 1);
                            }}
                            sx={{ borderRadius: 2, textTransform: "none", height: 40 }}
                        >
                            Clear
                        </Button>
                    )}
                </Stack>
                <Stack direction="row" spacing={1.5} sx={{ flexShrink: 0 }}>

                    <Button
                        variant="outlined"
                        color="primary"
                        disabled={printingBalances}
                        startIcon={printingBalances ? <CircularProgress size={16} /> : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" /></svg>}
                        onClick={handlePrintActiveBalances}
                        sx={{ borderRadius: 2, textTransform: "none", px: 2.5, py: 1, whiteSpace: "nowrap" }}
                    >
                        Print List
                    </Button>
                    <Button
                        variant="contained"
                        startIcon={<Plus size={18} />}
                        onClick={handleOpen}
                        sx={{ borderRadius: 2, textTransform: "none", px: 3, py: 1, whiteSpace: "nowrap" }}
                    >
                        Add New Customer
                    </Button>
                </Stack>
            </Stack>

            {listError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                    {listError}
                </Alert>
            )}

            {/* ── Customers Table ───────────────────────────── */}
            <TableContainer
                component={Paper}
                elevation={0}
                sx={{ border: "1px solid", borderColor: "divider", borderRadius: 3, overflow: "hidden", position: "relative" }}
            >
                {listLoading && (
                    <Box sx={{ position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 }}>
                        <LinearProgress sx={{ height: 3 }} />
                    </Box>
                )}
                <Table>
                    <TableHead sx={{ bgcolor: isDark ? "rgba(255, 255, 255, 0.04)" : "#f8fafc" }}>
                        <TableRow>
                            <TableCell sx={{ fontWeight: 700, py: 1.5, color: "text.primary" }}>
                                <TableSortLabel
                                    active={sortBy === "name"}
                                    direction={sortBy === "name" ? sortOrder : "asc"}
                                    onClick={() => handleRequestSort("name")}
                                >
                                    Customer
                                </TableSortLabel>
                            </TableCell>
                            <TableCell sx={{ fontWeight: 700, py: 1.5, color: "text.primary" }}>
                                <TableSortLabel
                                    active={sortBy === "fatherName"}
                                    direction={sortBy === "fatherName" ? sortOrder : "asc"}
                                    onClick={() => handleRequestSort("fatherName")}
                                >
                                    Father&apos;s Name
                                </TableSortLabel>
                            </TableCell>
                            <TableCell sx={{ fontWeight: 700, py: 1.5, color: "text.primary" }}>
                                <TableSortLabel
                                    active={sortBy === "measurementNo"}
                                    direction={sortBy === "measurementNo" ? sortOrder : "asc"}
                                    onClick={() => handleRequestSort("measurementNo")}
                                >
                                    M#
                                </TableSortLabel>
                            </TableCell>
                            <TableCell sx={{ fontWeight: 700, py: 1.5, color: "text.primary" }}>
                                <TableSortLabel
                                    active={sortBy === "balance"}
                                    direction={sortBy === "balance" ? sortOrder : "asc"}
                                    onClick={() => handleRequestSort("balance")}
                                >
                                    Balance
                                </TableSortLabel>
                            </TableCell>
                            <TableCell sx={{ fontWeight: 700, py: 1.5, color: "text.primary" }}>
                                <TableSortLabel
                                    active={sortBy === "phone"}
                                    direction={sortBy === "phone" ? sortOrder : "asc"}
                                    onClick={() => handleRequestSort("phone")}
                                >
                                    Phone
                                </TableSortLabel>
                            </TableCell>
                            <TableCell sx={{ fontWeight: 700, py: 1.5, color: "text.primary" }}>
                                <TableSortLabel
                                    active={sortBy === "address"}
                                    direction={sortBy === "address" ? sortOrder : "asc"}
                                    onClick={() => handleRequestSort("address")}
                                >
                                    Address
                                </TableSortLabel>
                            </TableCell>
                            <TableCell sx={{ fontWeight: 700, py: 1.5, color: "text.primary" }} align="center">Actions</TableCell>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {filteredCustomers.length > 0 ? (
                            filteredCustomers.map((customer) => (
                                <TableRow
                                    key={customer.id}
                                    hover
                                    sx={{ transition: "background-color 0.15s" }}
                                >
                                    {/* Customer Name */}
                                    <TableCell>
                                        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                                            <Avatar
                                                src={customer.image || undefined}
                                                sx={{
                                                    bgcolor: "primary.main",
                                                    width: 38,
                                                    height: 38,
                                                    fontSize: "0.9rem",
                                                    fontWeight: 700,
                                                }}
                                            >
                                                {!customer.image && customer.name.charAt(0).toUpperCase()}
                                            </Avatar>
                                            <Box>
                                                <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                                                    <Typography variant="subtitle2" fontWeight={600} color="text.primary">
                                                        {customer.name}
                                                    </Typography>
                                                    <Chip
                                                        label={`#${customer.id}`}
                                                        size="small"
                                                        sx={{
                                                            height: 18,
                                                            fontSize: "0.68rem",
                                                            fontWeight: 700,
                                                            borderRadius: 1,
                                                            bgcolor: isDark ? "rgba(37, 99, 235, 0.15)" : "#eff6ff",
                                                            color: isDark ? "#93c5fd" : "#2563eb",
                                                            border: "1px solid",
                                                            borderColor: isDark ? "rgba(37, 99, 235, 0.35)" : "#bfdbfe"
                                                        }}
                                                    />
                                                </Box>
                                                <Chip
                                                    label={customer.accountCategory?.name || "N/A"}
                                                    size="small"
                                                    sx={{
                                                        height: 18,
                                                        fontSize: "0.65rem",
                                                        mt: 0.3,
                                                        bgcolor: isDark ? "rgba(255, 255, 255, 0.06)" : "#f1f5f9",
                                                        color: "text.secondary"
                                                    }}
                                                />
                                            </Box>
                                        </Box>
                                    </TableCell>

                                    {/* Father's Name */}
                                    <TableCell>
                                        <Typography variant="body2" color="text.secondary">{customer.fatherName || "—"}</Typography>
                                    </TableCell>

                                    {/* Measurement No */}
                                    <TableCell>
                                        {customer.measurementNo ? (
                                            <Chip
                                                label={customer.measurementNo}
                                                size="small"
                                                icon={<Ruler size={12} />}
                                                sx={{
                                                    bgcolor: isDark ? "rgba(124, 58, 237, 0.16)" : "#f5f3ff",
                                                    color: isDark ? "#c4b5fd" : "#7c3aed",
                                                    fontWeight: 700,
                                                    fontSize: '0.75rem',
                                                    border: "1px solid",
                                                    borderColor: isDark ? "rgba(124, 58, 237, 0.3)" : "#ddd6fe",
                                                    "& .MuiChip-icon": {
                                                        color: isDark ? "#c4b5fd" : "#7c3aed"
                                                    }
                                                }}
                                            />
                                        ) : (
                                            <Typography variant="body2" color="text.disabled">—</Typography>
                                        )}
                                    </TableCell>

                                    {/* Balance */}
                                    <TableCell>
                                        <Tooltip title="View Ledger">
                                            <Box
                                                onClick={() => handleOpenLedger(customer)}
                                                sx={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 0.5, width: "fit-content" }}
                                            >
                                                <Typography
                                                    variant="body1" fontSize={18}
                                                    fontWeight={700}
                                                    sx={{
                                                        color:
                                                            parseFloat(customer.balance || 0) > 0
                                                                ? (isDark ? "#4ade80" : "#16a34a")
                                                                : parseFloat(customer.balance || 0) < 0
                                                                    ? (isDark ? "#f87171" : "#dc2626")
                                                                    : "text.secondary",
                                                    }}
                                                >
                                                    Rs. {formatMoney(Math.abs(parseFloat(customer.balance || 0)))}
                                                    {parseFloat(customer.balance || 0) > 0
                                                        ? " (Cr)"
                                                        : parseFloat(customer.balance || 0) < 0
                                                            ? " (Dr)"
                                                            : ""}
                                                </Typography>
                                                <BookText size={14} color="#9ca3af" />
                                            </Box>
                                        </Tooltip>

                                        {isAdmin && customer.balanceAging && (() => {
                                            const aging = ageBranch === "ALL"
                                                ? customer.balanceAging
                                                : customer.balanceAging.branchAging?.[ageBranch];

                                            if (!aging || aging.balance <= 0) {
                                                return null;
                                            }

                                            return (
                                                <Tooltip title={
                                                    aging.oldestDebtDate
                                                        ? `Outstanding since: ${aging.oldestDebtDate}`
                                                        : "Historical balance age requires verification"
                                                }>
                                                    <Typography
                                                        variant="caption"
                                                        fontWeight={600}
                                                        sx={{
                                                            display: "block",
                                                            mt: 0.4,
                                                            fontSize: 13,
                                                            color:
                                                                aging.status === "REVIEW"
                                                                    ? "warning.main"
                                                                    : aging.ageDays > 90
                                                                        ? "error.main"
                                                                        : aging.ageDays > 30
                                                                            ? "warning.main"
                                                                            : "text.secondary"
                                                        }}
                                                    >
                                                        {ageBranch === "1"
                                                            ? "GR Age: "
                                                            : ageBranch === "2"
                                                                ? "GC Age: "
                                                                : "Age: "}
                                                        {aging.ageLabel}
                                                    </Typography>
                                                </Tooltip>
                                            );
                                        })()}

                                        {Number(customer.accountCategoryId) === 364 && (
                                            <Box sx={{ mt: 0.3 }}>
                                                {[{ id: 1, name: "Dinga" },
                                                  { id: 2, name: "Kharian" }].map(branch => {
                                                    const value = customer.branchBalances?.[branch.id]?.balance;

                                                    return (
                                                        <Typography
                                                            key={branch.id}
                                                            variant="caption"
                                                            color="text.secondary"
                                                            sx={{ display: "block", fontSize: 14, lineHeight: 1.5, whiteSpace: "nowrap" }}
                                                        >
                                                            {branch.name}: {value == null
                                                                ? "Unavailable"
                                                                : `Rs. ${formatMoney(Math.abs(Number(value)))}${Number(value) > 0 ? " (Cr)" : Number(value) < 0 ? " (Dr)" : ""}`}
                                                        </Typography>
                                                    );
                                                })}

                                                {Number(customer.unidentifiedBalance || 0) !== 0 && (
                                                    <Box sx={{ mt: 0.4 }}>
                                                        <Typography
                                                            variant="caption"
                                                            color="warning.main"
                                                            sx={{ display: "block" }}
                                                        >
                                                            Unidentified: Rs. {formatMoney(Math.abs(Number(customer.unidentifiedBalance)))} {Number(customer.unidentifiedBalance) > 0 ? "(Cr)" : "(Dr)"}
                                                        </Typography>
                                                        <Tooltip title="یہ سابقہ بقایا ہے جس کا تعلق ابھی کسی مخصوص برانچ سے تصدیق شدہ نہیں ہے۔">
                                                            <Typography
                                                                variant="caption"
                                                                color="text.secondary"
                                                                dir="rtl"
                                                                sx={{ display: "block", maxWidth: 220 }}
                                                            >
                                                                یہ سابقہ بقایا ہے جس کا تعلق ابھی کسی مخصوص برانچ سے تصدیق شدہ نہیں ہے۔
                                                            </Typography>
                                                        </Tooltip>
                                                    </Box>
                                                )}
                                            </Box>
                                        )}
                                    </TableCell>

                                    {/* Phone */}
                                    <TableCell>
                                        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                                            <Phone size={14} color="#9ca3af" />
                                            <Typography variant="body2">{customer.phone || "—"}</Typography>
                                        </Box>
                                    </TableCell>

                                    {/* Address */}
                                    <TableCell>
                                        <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                                            <MapPin size={14} color="#9ca3af" />
                                            <Typography
                                                variant="body2"
                                                sx={{
                                                    overflow: "hidden",
                                                    textOverflow: "ellipsis",
                                                    display: "-webkit-box",
                                                    WebkitLineClamp: 1,
                                                    WebkitBoxOrient: "vertical",
                                                    maxWidth: 220,
                                                }}
                                            >
                                                {customer.address || "—"}
                                            </Typography>
                                        </Box>
                                    </TableCell>

                                    {/* Actions */}
                                    <TableCell align="center">
                                        <Stack direction="row" spacing={0.5} justifyContent="center">
                                            <Tooltip title="New Ledger Entry">
                                                <IconButton
                                                    size="small"
                                                    sx={{ color: "#059669", "&:hover": { bgcolor: "#ecfdf5" } }}
                                                    onClick={() => handleOpenAddLedger(customer)}
                                                >
                                                    <BookText size={17} />
                                                </IconButton>
                                            </Tooltip>
                                            <Tooltip title="Measurements">
                                                <IconButton
                                                    size="small"
                                                    sx={{ color: "#8b5cf6", "&:hover": { bgcolor: "#f5f3ff" } }}
                                                    onClick={() => handleOpenMeasurementModal(customer)}
                                                >
                                                    <Ruler size={17} />
                                                </IconButton>
                                            </Tooltip>
                                            <Tooltip title="WhatsApp Customer Ledger Statement">
                                                <IconButton
                                                    size="small"

                                                    sx={{ color: "#16a34a", "&:hover": { bgcolor: "#dcfce7" } }}
                                                    onClick={() => handleOpenWhatsAppDialog(customer)}
                                                >
                                                    <MessageCircle size={17} />
                                                </IconButton>
                                            </Tooltip>
                                            <Tooltip title="Edit">
                                                <IconButton size="small" color="primary" onClick={() => handleEdit(customer)}>
                                                    <Edit size={17} />
                                                </IconButton>
                                            </Tooltip>
                                            <Tooltip title="Delete">
                                                <IconButton size="small" color="error" onClick={() => handleOpenDeleteDialog(customer)}>
                                                    <Trash2 size={17} />
                                                </IconButton>
                                            </Tooltip>
                                            <Tooltip title="New Booking">
                                                <IconButton
                                                    size="small"
                                                    sx={{ color: "#6366f1", "&:hover": { bgcolor: "#eef2ff" } }}
                                                    onClick={() => router.push(`/dashboard/bookings?customerId=${customer.id}&new=true`)}
                                                >
                                                    <CalendarPlus size={17} />
                                                </IconButton>
                                            </Tooltip>
                                        </Stack>
                                    </TableCell>
                                </TableRow>
                            ))
                        ) : (
                            <TableRow>
                                <TableCell colSpan={7} align="center" sx={{ py: 8 }}>
                                    <Users size={40} color="#d1d5db" />
                                    <Typography color="text.secondary" sx={{ mt: 1 }}>
                                        No customers found.
                                    </Typography>
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </TableContainer>

            <TablePagination
                component="div"
                count={totalCount}
                page={page}
                onPageChange={handlePageChange}
                rowsPerPage={rowsPerPage}
                onRowsPerPageChange={handleRowsPerPageChange}
                rowsPerPageOptions={[25, 50, 100]}
                sx={{
                    borderBottom: 1,
                    borderColor: "divider",
                    bgcolor: "background.paper",
                }}
            />

            <Dialog
                open={Boolean(whatsAppCustomer)}
                onClose={() => setWhatsAppCustomer(null)}
                maxWidth="xs"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 1 }}>
                    <MessageCircle size={23} color="#16a34a" />
                    Share Account Statement
                </DialogTitle>

                <DialogContent>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        Customer: {whatsAppCustomer?.name}
                    </Typography>

                    <Stack spacing={1.5}>
                        <Button
                            variant={whatsAppPeriod === "all" ? "contained" : "outlined"}
                            onClick={() => setWhatsAppPeriod("all")}
                            fullWidth
                            sx={{ textTransform: "none" }}
                        >
                            All History (Default)
                        </Button>

                        <Button
                            variant={whatsAppPeriod === "custom" ? "contained" : "outlined"}
                            onClick={() => setWhatsAppPeriod("custom")}
                            fullWidth
                            sx={{ textTransform: "none" }}
                        >
                            Custom Date Range
                        </Button>

                        {whatsAppPeriod === "custom" && (
                            <Stack direction="row" spacing={1.5} sx={{ pt: 1 }}>
                                <TextField
                                    label="From Date"
                                    type="date"
                                    size="small"
                                    fullWidth
                                    value={whatsAppFrom}
                                    onChange={e => setWhatsAppFrom(e.target.value)}
                                    InputLabelProps={{ shrink: true }}
                                />
                                <TextField
                                    label="To Date"
                                    type="date"
                                    size="small"
                                    fullWidth
                                    value={whatsAppTo}
                                    onChange={e => setWhatsAppTo(e.target.value)}
                                    InputLabelProps={{ shrink: true }}
                                />
                            </Stack>
                        )}

                        <Typography variant="caption" color="text.secondary">
                            {whatsAppCustomer?.phone
                                ? `WhatsApp: ${whatsAppCustomer.phone}`
                                : "No phone number — choose a recipient in WhatsApp."}
                        </Typography>
                    </Stack>
                </DialogContent>

                <DialogActions sx={{ px: 3, pb: 3 }}>
                    <Button onClick={() => setWhatsAppCustomer(null)}>
                        Cancel
                    </Button>

                    <Button
                        variant="contained"
                        disabled={
                            whatsAppPeriod === "custom" &&
                            ((!whatsAppFrom && !whatsAppTo) ||
                            Boolean(whatsAppFrom && whatsAppTo && whatsAppFrom > whatsAppTo))
                        }
                        onClick={() => {
                            const customer = whatsAppCustomer;
                            const from = whatsAppPeriod === "custom" ? whatsAppFrom : "";
                            const to = whatsAppPeriod === "custom" ? whatsAppTo : "";
                            setWhatsAppCustomer(null);
                            handleWhatsAppLedgerStatement(customer, from, to);
                        }}
                        sx={{
                            textTransform: "none",
                            backgroundColor: "#16a34a !important",
                            color: "#fff",
                            "&:hover": {
                                backgroundColor: "#15803d !important"
                            }
                        }}
                    >
                        <MessageCircle size={17} style={{ marginRight: 7 }} />
                        Open WhatsApp
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ── Add / Edit Customer Dialog ────────────────── */}
            <Dialog
                open={showForm}
                onClose={handleClose}
                maxWidth="md"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 700, borderBottom: "1px solid", borderColor: "divider", pb: 2, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                        <Typography variant="h6" fontWeight={700} color="text.primary">
                            {formData.id ? "Edit Customer" : "Add New Customer"}
                        </Typography>
                        {formData.id && (
                            <Chip
                                label={`Customer ID: #${formData.id}`}
                                size="small"
                                sx={{
                                    fontWeight: 700,
                                    bgcolor: isDark ? "rgba(37, 99, 235, 0.15)" : "#eff6ff",
                                    color: isDark ? "#93c5fd" : "#2563eb",
                                    border: "1px solid",
                                    borderColor: isDark ? "rgba(37, 99, 235, 0.35)" : "#bfdbfe"
                                }}
                            />
                        )}
                    </Box>
                    <IconButton onClick={handleClose} size="small" sx={{ color: "text.secondary" }}>
                        <X size={18} />
                    </IconButton>
                </DialogTitle>

                <DialogContent sx={{ pt: 2.5 }}>
                    {error && (
                        <Alert severity="error" onClose={() => setError("")} sx={{ mb: 2, borderRadius: 2 }}>
                            {error}
                        </Alert>
                    )}

                    {/* Top action row — Add Category button sits here, top-right */}
                    <Box sx={{ display: "flex", justifyContent: "flex-end", mb: 2 }}>
                        <Button
                            size="small"
                            variant="outlined"
                            startIcon={<Plus size={15} />}
                            onClick={() => setQuickAddCatOpen(true)}
                            sx={{ borderRadius: 2, textTransform: "none", fontSize: "0.8rem" }}
                        >
                            Add Category
                        </Button>
                    </Box>

                    {/* Image Upload */}
                    <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 2 }}>
                        <Box sx={{ position: "relative" }}>
                            <Avatar
                                src={imagePreview || undefined}
                                sx={{ width: 72, height: 72, fontSize: "1.6rem", fontWeight: 700, bgcolor: "primary.main", cursor: "pointer", border: "2px dashed", borderColor: imagePreview ? "transparent" : "primary.main" }}
                                onClick={() => fileInputRef.current?.click()}
                            >
                                {!imagePreview && <Camera size={28} />}
                            </Avatar>
                            {imagePreview && (
                                <IconButton
                                    size="small"
                                    onClick={handleRemoveImage}
                                    sx={{ position: "absolute", top: -6, right: -6, bgcolor: "error.main", color: "white", width: 20, height: 20, "&:hover": { bgcolor: "error.dark" } }}
                                >
                                    <X size={12} />
                                </IconButton>
                            )}
                        </Box>
                        <Box>
                            <Typography variant="body2" fontWeight={600}>Customer Photo</Typography>
                            <Typography variant="caption" color="text.secondary">JPEG, PNG, WebP up to 5MB</Typography>
                            <Box sx={{ mt: 0.5 }}>
                                <Button size="small" variant="outlined" onClick={() => fileInputRef.current?.click()} sx={{ borderRadius: 2, textTransform: "none", fontSize: "0.75rem" }}>
                                    {imagePreview ? "Change Photo" : "Upload Photo"}
                                </Button>
                            </Box>
                        </Box>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            style={{ display: "none" }}
                            onChange={handleImageChange}
                        />
                    </Box>

                    <Grid container spacing={2}>
                        {/* Full Name */}
                        <Grid size={{ xs: 12, md: 6 }}>
                            <TextField
                                fullWidth
                                size="small"
                                label="Full Name"
                                name="name"
                                required
                                placeholder="Enter full name"
                                value={formData.name}
                                onChange={handleInputChange}
                                variant="outlined"
                            />
                        </Grid>

                        {/* Father Name */}
                        <Grid size={{ xs: 12, md: 6 }}>
                            <TextField
                                fullWidth
                                size="small"
                                label="Father Name"
                                name="fatherName"
                                placeholder="Enter father's name"
                                value={formData.fatherName || ""}
                                onChange={handleInputChange}
                                variant="outlined"
                            />
                        </Grid>

                        {/* Measurement No (Auto / Custom / Random) */}
                        <Grid size={{ xs: 12, md: 4 }}>
                            <Box sx={{ display: "flex", flexDirection: "column", gap: 0.75 }}>
                                <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                                        <Ruler size={14} color="#7c3aed" />
                                        <Typography variant="caption" sx={{ fontWeight: 700, color: "text.secondary", textTransform: "uppercase", letterSpacing: 0.5 }}>
                                            Measurement No (M#)
                                        </Typography>
                                        {maxMeasurementNo > 0 && (
                                            <Chip
                                                size="small"
                                                label={`Max: ${maxMeasurementNo}`}
                                                sx={{
                                                    height: 18,
                                                    fontSize: "0.68rem",
                                                    fontWeight: 700,
                                                    bgcolor: isDark ? "rgba(124, 58, 237, 0.2)" : "#f3e8ff",
                                                    color: isDark ? "#c4b5fd" : "#7c3aed",
                                                    borderRadius: 1,
                                                }}
                                            />
                                        )}
                                    </Box>
                                    <ToggleButtonGroup
                                        size="small"
                                        value={measurementMode}
                                        exclusive
                                        onChange={handleMeasurementModeChange}
                                        sx={{
                                            height: 26,
                                            "& .MuiToggleButton-root": {
                                                px: 1.25,
                                                py: 0,
                                                fontSize: "0.72rem",
                                                fontWeight: 700,
                                                textTransform: "none",
                                                borderRadius: 1,
                                            }
                                        }}
                                    >
                                        <ToggleButton value="auto" color="primary">
                                            Auto
                                        </ToggleButton>
                                        <ToggleButton value="custom" color="secondary">
                                            Custom
                                        </ToggleButton>
                                    </ToggleButtonGroup>
                                </Box>

                                <TextField
                                    fullWidth
                                    size="small"
                                    label={measurementMode === "auto" ? "Measurement No (Auto)" : "Measurement No (Custom)"}
                                    name="measurementNo"
                                    placeholder={measurementMode === "auto" ? "Calculating M#..." : `Enter M# (e.g. ${maxMeasurementNo ? Number(maxMeasurementNo) + 1 : "151228"})`}
                                    value={formData.measurementNo || ""}
                                    onChange={handleCustomMeasurementNoChange}
                                    disabled={measurementMode === "auto"}
                                    error={measurementMode === "custom" && Boolean(duplicateMeasurementError)}
                                    helperText={
                                        measurementMode === "auto"
                                            ? (autoNumberLoading
                                                ? "Calculating highest measurement number..."
                                                : `Auto-assigned (Max M#: ${maxMeasurementNo || "—"} → Next: ${formData.measurementNo || "—"})`)
                                            : (duplicateMeasurementError || (checkingDuplicate ? "Checking availability..." : "Type custom M# or click random"))
                                    }
                                    FormHelperTextProps={{
                                        sx: {
                                            color: duplicateMeasurementError ? "error.main" : undefined,
                                            fontWeight: duplicateMeasurementError ? 700 : undefined
                                        }
                                    }}
                                    InputProps={{
                                        endAdornment: (
                                            <InputAdornment position="end">
                                                {measurementMode === "auto" ? (
                                                    autoNumberLoading ? (
                                                        <CircularProgress size={16} />
                                                    ) : (
                                                        <Tooltip title="Recalculate highest measurement number">
                                                            <IconButton size="small" onClick={() => fetchNextMeasurementNo(false)} edge="end">
                                                                <RotateCw size={14} />
                                                            </IconButton>
                                                        </Tooltip>
                                                    )
                                                ) : (
                                                    <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                                                        <Tooltip title="Pick a Random Available Measurement No">
                                                            <IconButton size="small" onClick={() => fetchNextMeasurementNo(true)} edge="end">
                                                                <Shuffle size={14} color="#7c3aed" />
                                                            </IconButton>
                                                        </Tooltip>
                                                        {checkingDuplicate ? (
                                                            <CircularProgress size={14} />
                                                        ) : duplicateMeasurementError ? (
                                                            <Tooltip title={duplicateMeasurementError}>
                                                                <AlertTriangle size={15} color="#ef4444" />
                                                            </Tooltip>
                                                        ) : formData.measurementNo?.trim() ? (
                                                            <Tooltip title="Measurement number is available">
                                                                <CheckCircle2 size={15} color="#10b981" />
                                                            </Tooltip>
                                                        ) : null}
                                                    </Box>
                                                )}
                                            </InputAdornment>
                                        ),
                                    }}
                                    variant="outlined"
                                />

                                {measurementMode === "custom" && duplicateMeasurementError && (
                                    <Alert severity="error" sx={{ py: 0.25, px: 1, fontSize: "0.75rem", borderRadius: 1.5 }}>
                                        {duplicateMeasurementError}
                                    </Alert>
                                )}
                            </Box>
                        </Grid>

                        {/* International Phone */}
                        <Grid size={{ xs: 12, md: 4 }}>
                            <Box sx={{ display: "flex", gap: 1 }}>
                                <Autocomplete
                                    size="small"
                                    disableClearable
                                    autoHighlight
                                    options={PHONE_COUNTRIES}
                                    value={PHONE_COUNTRIES.find(
                                        c => c.country === phoneCountry
                                    ) || PHONE_COUNTRIES[0]}
                                    isOptionEqualToValue={(a, b) =>
                                        a.country === b.country
                                    }
                                    getOptionKey={option => option.country}
                                    getOptionLabel={option => `${option.country} ${option.code}`}
                                    filterOptions={(options, state) => {
                                        const q = state.inputValue.toLowerCase().trim();
                                        return options.filter(option =>
                                            `${option.name} ${option.code} ${option.country}`
                                                .toLowerCase().includes(q)
                                        );
                                    }}
                                    onChange={(_, option) => {
                                        if (option) {
                                            setPhoneCountry(option.country);
                                            setPhoneChanged(true);
                                        }
                                    }}
                                    renderOption={(props, option) => {
                                        const { key, ...rest } = props;
                                        return (
                                            <li key={key} {...rest}>
                                                {option.name} ({option.code})
                                            </li>
                                        );
                                    }}
                                    renderInput={params => (
                                        <TextField
                                            {...params}
                                            label="Code"
                                        />
                                    )}
                                    sx={{ width: 140, flexShrink: 0 }}
                                    slotProps={{
                                        paper: { sx: { minWidth: 260 } }
                                    }}
                                />
                                <TextField
                                    fullWidth
                                    size="small"
                                    label="Phone Number"
                                    name="phone"
                                    type="tel"
                                    placeholder={phoneCountry === "PK"
                                        ? "03001234567"
                                        : "Phone number"}
                                    value={formData.phone}
                                    onChange={handleInputChange}
                                    variant="outlined"
                                />
                            </Box>
                        </Grid>

                        {Number(formData.accountCategoryId) === 364 ? (
                            <>
                                {formData.id && (
                                    <Grid size={{ xs: 12, md: 4 }}>
                                        <TextField
                                            fullWidth
                                            size="small"
                                            label="Total Balance"
                                            value={formData.balance}
                                            InputProps={{ readOnly: true }}
                                        />
                                    </Grid>
                                )}

                                {!formData.id && [{ id: 1, name: "Dinga (GR)" },
                                  { id: 2, name: "Kharian (GC)" }].map(branch => {
                                    const existing = formData.branchBalances?.[branch.id];
                                    const known = !formData.id || existing?.openingBalanceKnown === true;

                                    return (
                                        <Grid key={branch.id} size={{ xs: 12, md: 4 }}>
                                            <TextField
                                                fullWidth
                                                size="small"
                                                label={`${branch.name} Balance`}
                                                type="number"
                                                value={formData.openingBalances?.[branch.id]
                                                    ?? (known ? existing?.openingBalance ?? "0" : "")}
                                                disabled={!isAdmin || (formData.id && !existing)}
                                                placeholder={known ? "0.00" : "Unknown"}
                                                helperText={!known
                                                    ? "First entry establishes historical opening balance without changing current debt"
                                                    : "Positive: outstanding | Negative: advance"}
                                                inputProps={{ step: "0.01" }}
                                                onChange={e => {
                                                    const value = e.target.value;
                                                    setFormData(prev => ({
                                                        ...prev,
                                                        openingBalances: {
                                                            ...prev.openingBalances,
                                                            [branch.id]: value
                                                        }
                                                    }));
                                                }}
                                            />
                                        </Grid>
                                    );
                                })}

                                {formData.id && [1, 2].map(branchId => (
                                    <Grid key={`current-${branchId}`} size={{ xs: 12, md: 4 }}>
                                        <TextField
                                            fullWidth
                                            size="small"
                                            type="number"
                                            label={`${branchId === 1 ? "Dinga (GR)" : "Kharian (GC)"} Balance`}
                                            disabled={!isAdmin || !formData.branchBalances?.[branchId]}
                                            value={formData.currentBalances?.[branchId]?.value
                                                ?? formData.branchBalances?.[branchId]?.balance ?? ""}
                                            inputProps={{ step: "0.01" }}
                                            onChange={e => setFormData(prev => ({
                                                ...prev,
                                                currentBalances: {
                                                    ...prev.currentBalances,
                                                    [branchId]: {
                                                        value: e.target.value,
                                                        expectedBalance: prev.branchBalances[branchId].balance
                                                    }
                                                }
                                            }))}
                                        />
                                    </Grid>
                                ))}

                                {formData.id && Number(formData.originalUnidentifiedBalance || 0) !== 0 && (
                                    <Grid size={{ xs: 12, md: 4 }}>
                                        <TextField
                                            fullWidth
                                            size="small"
                                            type="number"
                                            label="Unidentified Balance"
                                            disabled={!isAdmin ||
                                                Number(formData.originalUnidentifiedBalance || 0) === 0}
                                            value={formData.unidentifiedAdjustment?.value
                                                ?? formData.originalUnidentifiedBalance ?? "0"}
                                            inputProps={{ step: "0.01" }}
                                            helperText="Positive: outstanding | Negative: advance"
                                            onChange={e => setFormData(prev => ({
                                                ...prev,
                                                unidentifiedAdjustment: {
                                                    value: e.target.value,
                                                    expectedBalance: prev.originalUnidentifiedBalance
                                                }
                                            }))}
                                        />
                                    </Grid>
                                )}

                                {formData.id && isAdmin &&
                                 formData.unidentifiedAdjustment !== undefined && (
                                    <Grid size={{ xs: 12 }}>
                                        <TextField
                                            fullWidth
                                            required
                                            size="small"
                                            label="Reason for Unidentified Balance Adjustment"
                                            inputProps={{ maxLength: 150 }}
                                            value={formData.unidentifiedReason || ""}
                                            onChange={e => setFormData(prev => ({
                                                ...prev,
                                                unidentifiedReason: e.target.value
                                            }))}
                                        />
                                    </Grid>
                                )}

                                {formData.id && isAdmin &&
                                 Object.keys(formData.currentBalances || {}).length > 0 && (
                                    <Grid size={{ xs: 12 }}>
                                        <TextField
                                            fullWidth
                                            required
                                            size="small"
                                            label="Reason for Balance Adjustment"
                                            inputProps={{ maxLength: 150 }}
                                            value={formData.currentBalanceReason || ""}
                                            onChange={e => setFormData(prev => ({
                                                ...prev,
                                                currentBalanceReason: e.target.value
                                            }))}
                                        />
                                    </Grid>
                                )}

                                {formData.id && isAdmin &&
                                 Object.keys(formData.openingBalances || {}).length > 0 && (
                                    <Grid size={{ xs: 12 }}>
                                        <TextField
                                            fullWidth
                                            size="small"
                                            required
                                            label="Reason for Opening Balance Adjustment"
                                            inputProps={{ maxLength: 150 }}
                                            value={formData.openingBalanceReason || ""}
                                            onChange={e => setFormData(prev => ({
                                                ...prev,
                                                openingBalanceReason: e.target.value
                                            }))}
                                        />
                                    </Grid>
                                )}
                            </>
                        ) : (
                            <>
                        {/* Opening Balance */}
                        <Grid size={{ xs: 12, md: 4 }}>
                            <TextField
                                fullWidth
                                size="small"
                                label={formData.id ? "Balance" : "Opening Balance"}
                                name="balance"
                                type="number"
                                required={isAdmin}
                                placeholder="0.00"
                                value={formData.balance}
                                onChange={handleInputChange}
                                variant="outlined"
                                disabled={!isAdmin}
                                helperText={!isAdmin ? "Only admin account can edit balance" : undefined}
                                InputProps={{
                                    startAdornment: (
                                        <InputAdornment position="start">
                                            <Typography variant="body2" fontWeight={600} color={!isAdmin ? "text.disabled" : "inherit"}>Rs.</Typography>
                                        </InputAdornment>
                                    ),
                                    readOnly: !isAdmin,
                                }}
                            />
                        </Grid>

                            </>
                        )}

                        {/* Account Category */}
                        <Grid size={{ xs: 12, md: 4 }}>
                            <Autocomplete
                                fullWidth
                                size="small"
                                options={categories}
                                getOptionLabel={(option) => option.name || ""}
                                value={categories.find((c) => c.id === formData.accountCategoryId) || null}
                                onChange={(event, newValue) => {
                                    setFormData((prev) => ({
                                        ...prev,
                                        accountCategoryId: newValue ? newValue.id : null,
                                    }));
                                }}
                                renderInput={(params) => (
                                    <TextField
                                        {...params}
                                        label="Account Category"
                                        variant="outlined"
                                        placeholder="Select category"
                                    />
                                )}
                            />
                        </Grid>

                        {/* Address */}
                        <Grid size={{ xs: 12, md: 4 }}>
                            <TextField
                                fullWidth
                                size="small"
                                label="Address"
                                name="address"
                                placeholder="Enter full address"
                                multiline
                                rows={3}
                                value={formData.address}
                                onChange={handleInputChange}
                                variant="outlined"
                            />
                        </Grid>

                        {/* Notes — full width on last row */}
                        <Grid size={{ xs: 12 }}>
                            <TextField
                                fullWidth
                                size="small"
                                label="Notes"
                                name="notes"
                                placeholder="Additional information..."
                                multiline
                                rows={2}
                                value={formData.notes}
                                onChange={handleInputChange}
                                variant="outlined"
                            />
                        </Grid>
                    </Grid>
                </DialogContent>

                <DialogActions sx={{ px: 3, py: 2, borderTop: "1px solid", borderColor: "divider", gap: 1 }}>
                    <Button onClick={handleClose} variant="outlined" color="inherit" disabled={loading} sx={{ borderRadius: 2, textTransform: "none" }}>
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={handleSubmit}
                        disabled={loading || !formData.name?.trim()}
                        sx={{ borderRadius: 2, textTransform: "none", px: 3 }}
                    >
                        {loading ? <CircularProgress size={20} color="inherit" /> : formData.id ? "Update Customer" : "Save Customer"}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ── Quick Add Category Dialog ─────────────────── */}
            <Dialog
                open={quickAddCatOpen}
                onClose={() => setQuickAddCatOpen(false)}
                maxWidth="xs"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 700, borderBottom: "1px solid", borderColor: "divider" }}>
                    New Account Category
                </DialogTitle>
                <DialogContent sx={{ pt: 3 }}>
                    <TextField
                        fullWidth
                        label="Category Name"
                        placeholder="e.g. Wholesaler, VIP"
                        value={newCatName}
                        onChange={(e) => setNewCatName(e.target.value)}
                        autoFocus
                        variant="outlined"
                        onKeyDown={(e) => { if (e.key === "Enter") handleQuickAddCategory(); }}
                    />
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2, borderTop: "1px solid", borderColor: "divider", gap: 1 }}>
                    <Button
                        onClick={() => setQuickAddCatOpen(false)}
                        variant="outlined"
                        color="inherit"
                        sx={{ borderRadius: 2, textTransform: "none" }}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={handleQuickAddCategory}
                        disabled={!newCatName.trim() || newCatLoading}
                        sx={{ borderRadius: 2, textTransform: "none" }}
                    >
                        {newCatLoading ? <CircularProgress size={20} color="inherit" /> : "Create Category"}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ── Secure Delete Customer Dialog ─────────────────── */}
            <Dialog
                open={deleteDialogOpen}
                onClose={() => !deleteLoading && setDeleteDialogOpen(false)}
                maxWidth="xs"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ fontWeight: 700, borderBottom: "1px solid", borderColor: "divider", color: "error.main" }}>
                    Permanently Delete Profile
                </DialogTitle>
                <DialogContent sx={{ pt: 3 }}>
                    <Alert severity="warning" sx={{ mb: 2, borderRadius: 2 }}>
                        This action is permanent and cannot be undone. All related measurements, bookings, bills, orders, and ledger records will be deleted.
                    </Alert>
                    <Typography variant="body2" sx={{ mb: 2 }}>
                        Please type the customer&apos;s name <strong>{customerToDelete?.name}</strong> to confirm.
                    </Typography>
                    <TextField
                        fullWidth
                        size="small"
                        placeholder="Type customer name to confirm"
                        value={confirmName}
                        onChange={(e) => setConfirmName(e.target.value)}
                        disabled={deleteLoading}
                        variant="outlined"
                        onKeyDown={(e) => {
                            if (e.key === "Enter" && confirmName.trim() === customerToDelete?.name?.trim() && !deleteLoading) {
                                handlePermanentDelete();
                            }
                        }}
                    />
                </DialogContent>
                <DialogActions sx={{ px: 3, py: 2, borderTop: "1px solid", borderColor: "divider", gap: 1 }}>
                    <Button
                        onClick={() => setDeleteDialogOpen(false)}
                        variant="outlined"
                        color="inherit"
                        disabled={deleteLoading}
                        sx={{ borderRadius: 2, textTransform: "none" }}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        color="error"
                        onClick={handlePermanentDelete}
                        disabled={confirmName.trim() !== customerToDelete?.name?.trim() || deleteLoading}
                        sx={{ borderRadius: 2, textTransform: "none" }}
                    >
                        {deleteLoading ? <CircularProgress size={20} color="inherit" /> : "Permanently Delete"}
                    </Button>
                </DialogActions>
            </Dialog>



            {/* ── Ledger Dialog ─────────────────────────────── */}
            <Dialog
                open={ledgerOpen}
                onClose={() => setLedgerOpen(false)}
                maxWidth="lg"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3 } }}
            >
                <DialogTitle sx={{ borderBottom: "1px solid", borderColor: "divider", pb: 2 }}>
                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <Box>
                            <Typography variant="h6" fontWeight={700}>{ledgerCustomer?.name} — Ledger</Typography>
                            <Box sx={{ display: "flex", gap: 2, mt: 0.5 }}>
                                {ledgerCustomer?.phone && (
                                    <Typography variant="caption" color="text.secondary">{ledgerCustomer.phone}</Typography>
                                )}
                                <Typography variant="caption" fontWeight={700}
                                    sx={{ color: parseFloat(ledgerCustomer?.balance || 0) >= 0 ? "success.main" : "error.main" }}>
                                    Balance: Rs. {formatMoney(Math.abs(parseFloat(ledgerCustomer?.balance || 0)))}
                                    {parseFloat(ledgerCustomer?.balance || 0) > 0 ? " (Cr)" : parseFloat(ledgerCustomer?.balance || 0) < 0 ? " (Dr)" : ""}
                                </Typography>
                            </Box>
                        </Box>
                        <IconButton size="small" onClick={() => setLedgerOpen(false)}><X size={18} /></IconButton>
                    </Box>
                </DialogTitle>

                <DialogContent sx={{ p: 0 }}>
                    {isAdmin &&
                        Number(ledgerCustomer?.accountCategoryId) === 364 && (
                        <Box sx={{
                            px: 2,
                            py: 1.5,
                            borderBottom: "1px solid",
                            borderColor: "divider",
                            bgcolor: "action.hover"
                        }}>
                            {ledgerAgingLoading ? (
                                <Typography variant="body2">
                                    Calculating balance age...
                                </Typography>
                            ) : ledgerAgingError ? (
                                <Alert severity="warning">
                                    {ledgerAgingError}
                                </Alert>
                            ) : ledgerAging ? (
                                <Stack spacing={1}>
                                    <Stack
                                        direction="row"
                                        spacing={2}
                                        alignItems="center"
                                        flexWrap="wrap"
                                        useFlexGap
                                    >
                                        <Typography fontWeight={700}>
                                            Balance Age:
                                        </Typography>

                                        <Chip
                                            size="small"
                                            label={ledgerAging.ageLabel}
                                            color={
                                                ledgerAging.status === "REVIEW"
                                                    ? "warning"
                                                    : ledgerAging.ageDays > 90
                                                        ? "error"
                                                        : "primary"
                                            }
                                        />

                                        {ledgerAging.oldestDebtDate && (
                                            <Typography variant="body2">
                                                Outstanding since: {
                                                    ledgerAging.oldestDebtDate
                                                }
                                            </Typography>
                                        )}
                                    </Stack>

                                    <Stack
                                        direction="row"
                                        spacing={2}
                                        flexWrap="wrap"
                                        useFlexGap
                                    >
                                        {[1, 2].map(id => {
                                            const branch =
                                                ledgerAging.branchAging?.[id];

                                            return branch ? (
                                                <Typography
                                                    key={id}
                                                    variant="body2"
                                                >
                                                    {id === 1 ? "GR" : "GC"}:
                                                    {" "}
                                                    {branch.ageLabel}
                                                </Typography>
                                            ) : null;
                                        })}
                                    </Stack>

                                    <Typography
                                        variant="caption"
                                        color="text.secondary"
                                    >
                                        {ledgerAging.lastReceiptDate
                                            ? `Last recorded receipt: ${
                                                ledgerAccountingDay(
                                                    ledgerAging.lastReceiptDate
                                                )
                                            } — Rs. ${
                                                formatMoney(ledgerAging.lastReceiptAmount)
                                            }`
                                            : "No recorded cash or bank receipt"}
                                    </Typography>

                                    <Typography
                                        variant="caption"
                                        color="text.secondary"
                                    >
                                        Current balance age, independent of
                                        ledger date filters. Unallocated
                                        payments use FIFO.
                                    </Typography>
                                </Stack>
                            ) : (
                                <Typography variant="body2">
                                    No positive combined balance to age.
                                </Typography>
                            )}
                        </Box>
                    )}

                    {/* Date Filters Bar */}
                    <Box sx={{ display: "flex", gap: 2, p: 2, borderBottom: "1px solid", borderColor: "divider", flexWrap: "wrap", alignItems: "center" }}>
                        <TextField
                            size="small"
                            type="date"
                            label="From Date"
                            value={ledgerDateFrom}
                            onChange={(e) => setLedgerDateFrom(e.target.value)}
                            InputLabelProps={{ shrink: true }}
                            sx={{ minWidth: 150 }}
                        />
                        <TextField
                            size="small"
                            type="date"
                            label="To Date"
                            value={ledgerDateTo}
                            onChange={(e) => setLedgerDateTo(e.target.value)}
                            InputLabelProps={{ shrink: true }}
                            sx={{ minWidth: 150 }}
                            inputProps={{ min: ledgerDateFrom || undefined }}
                        />
                        {(ledgerDateFrom || ledgerDateTo) && (
                            <Button
                                size="small"
                                variant="outlined"
                                color="inherit"
                                onClick={() => {
                                    setLedgerDateFrom("");
                                    setLedgerDateTo("");
                                }}
                                sx={{ borderRadius: 2, textTransform: "none" }}
                            >
                                Clear Dates
                            </Button>
                        )}
                        {!ledgerLoading && (
                            <Typography variant="body2" color="text.secondary" sx={{ ml: "auto" }}>
                                Showing {sortedFilteredEntries.length} of {ledgerEntries.length} entries
                            </Typography>
                        )}
                    </Box>

                    {ledgerLoading ? (
                        <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
                            <CircularProgress />
                        </Box>
                    ) : sortedFilteredEntries.length === 0 ? (
                        <Box sx={{ textAlign: "center", py: 6 }}>
                            <BookText size={36} color="#d1d5db" />
                            <Typography color="text.secondary" sx={{ mt: 1 }}>No ledger entries found in this period.</Typography>
                        </Box>
                    ) : (
                        <TableContainer>
                            <Table size="small">
                                <TableHead sx={{ bgcolor: "action.hover" }}>
                                    <TableRow>
                                        <TableCell sx={{ fontWeight: 700, py: 1.5 }}>#</TableCell>
                                        <TableCell sx={{ fontWeight: 700 }}>Date / Time (PKT)</TableCell>
                                        <TableCell sx={{ fontWeight: 700 }}>Branch</TableCell>
                                        <TableCell sx={{ fontWeight: 700 }}>Description</TableCell>
                                        <TableCell sx={{ fontWeight: 700, textAlign: "right" }}>Debit</TableCell>
                                        <TableCell sx={{ fontWeight: 700, textAlign: "right" }}>Credit</TableCell>
                                        <TableCell sx={{ fontWeight: 700, textAlign: "right" }}>Balance</TableCell>
                                    </TableRow>
                                </TableHead>
                                <TableBody>
                                    {/* Optional Opening Balance Row */}
                                    {ledgerDateFrom && (
                                        <TableRow sx={{ bgcolor: "action.selected", fontStyle: "italic" }}>
                                            <TableCell sx={{ color: "#6b7280" }}></TableCell>
                                            <TableCell sx={{ whiteSpace: "nowrap" }}>
                                                {ledgerDateFrom}
                                            </TableCell>
                                            <TableCell>—</TableCell>
                                            <TableCell sx={{ fontWeight: 600 }}>Opening Balance (Brought Forward)</TableCell>
                                            <TableCell sx={{ textAlign: "right" }}></TableCell>
                                            <TableCell sx={{ textAlign: "right" }}></TableCell>
                                            <TableCell sx={{ textAlign: "right" }}>
                                                <Typography variant="body2" fontWeight={700}
                                                    sx={{ color: openingBalance >= 0 ? "success.main" : "error.main" }}>
                                                    Rs. {formatMoney(Math.abs(openingBalance))}
                                                    {openingBalance > 0 ? " Cr" : openingBalance < 0 ? " Dr" : ""}
                                                </Typography>
                                            </TableCell>
                                        </TableRow>
                                    )}
                                    {(() => {
                                        let running = openingBalance;
                                        return sortedFilteredEntries.map((entry, idx) => {
                                            const amt = parseFloat(entry.amount || 0);
                                            if (entry.type === "DEBIT") running += amt;
                                            else running -= amt;
                                            return (

                                                <TableRow key={entry.id} hover>
                                                    <TableCell sx={{ color: "#6b7280" }}>{idx + 1}</TableCell>
                                                    <TableCell sx={{ whiteSpace: "nowrap" }}>
                                                        {ledgerAccountingDay(entry.entryDate)}
                                                        <Typography variant="caption" display="block" color="text.secondary">
                                                            {new Date(entry.createdAt).toLocaleTimeString("en-PK", {
                                                                timeZone: "Asia/Karachi",
                                                                hour: "2-digit",
                                                                minute: "2-digit",
                                                                hour12: true
                                                            })}
                                                        </Typography>
                                                    </TableCell>
                                                    <TableCell sx={{ whiteSpace: "nowrap" }}>
                                                        {entry.branchId === 1 ? "Dinga" : entry.branchId === 2 ? "Kharian" : entry.branch?.name || "Unidentified"}
                                                    </TableCell>
                                                    <TableCell>
                                                        <Typography variant="body2">{entry.description || "—"}</Typography>
                                                    </TableCell>
                                                    <TableCell sx={{ textAlign: "right" }}>
                                                        {entry.type === "DEBIT" ? (
                                                            <Typography variant="body2" fontWeight={600} color="error.main">
                                                                Rs. {formatMoney(amt)}
                                                            </Typography>
                                                        ) : "—"}
                                                    </TableCell>
                                                    <TableCell sx={{ textAlign: "right" }}>
                                                        {entry.type === "CREDIT" ? (
                                                            <Typography variant="body2" fontWeight={600} color="success.main">
                                                                Rs. {formatMoney(amt)}
                                                            </Typography>
                                                        ) : "—"}
                                                    </TableCell>
                                                    <TableCell sx={{ textAlign: "right" }}>
                                                        <Typography variant="body2" fontWeight={700}
                                                            sx={{ color: running >= 0 ? "success.main" : "error.main" }}>
                                                            Rs. {formatMoney(Math.abs(running))}
                                                            {running > 0 ? " Cr" : running < 0 ? " Dr" : ""}
                                                        </Typography>
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        });
                                    })()}
                                </TableBody>
                            </Table>
                        </TableContainer>
                    )}
                </DialogContent>

                <DialogActions sx={{ px: 3, py: 2, borderTop: "1px solid", borderColor: "divider", gap: 1 }}>
                    <Button onClick={() => setLedgerOpen(false)} variant="outlined" color="inherit" sx={{ borderRadius: 2, textTransform: "none" }}>
                        Close
                    </Button>
                    <Button
                        onClick={() => handleOpenAddLedger(ledgerCustomer)}
                        disabled={ledgerLoading || !ledgerCustomer}
                        variant="contained"
                        color="success"
                        sx={{ borderRadius: 2, textTransform: "none" }}
                    >
                        + New Entry
                    </Button>
                    <Button
                        onClick={() => handleWhatsAppLedgerStatement()}
                        disabled={ledgerLoading || !ledgerCustomer}
                        variant="contained"
                        sx={{
                            borderRadius: 2,
                            textTransform: "none",
                            bgcolor: "#16a34a",
                            "&:hover": { bgcolor: "#15803d" }
                        }}
                    >
                        <MessageCircle size={16} style={{ marginRight: 7 }} />
                        Send WhatsApp Text
                    </Button>
                    <Button
                        onClick={handlePrintLedger}
                        variant="contained"
                        disabled={ledgerLoading || sortedFilteredEntries.length === 0}
                        sx={{ borderRadius: 2, textTransform: "none", bgcolor: "#1e293b", "&:hover": { bgcolor: "#0f172a" } }}
                    >
                        Print Ledger
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ── New Ledger Entry Dialog ──────────────────────── */}
            <Dialog
                open={addLedgerOpen}
                onClose={handleCloseAddLedger}
                maxWidth="md"
                fullWidth
                PaperProps={{
                    sx: {
                        borderRadius: 3,
                        p: 0.5,
                        bgcolor: "background.paper",
                    }
                }}
            >
                <DialogTitle sx={{ fontWeight: 700, fontSize: "1.25rem", color: "text.primary", pt: 2.5, pb: 2, px: 3, borderBottom: "1px solid", borderColor: "divider" }}>
                    New Ledger Entry
                </DialogTitle>

                <form onSubmit={handleSaveLedgerEntry}>
                    <DialogContent sx={{ p: 3, pt: 3 }}>
                        {addLedgerError && (
                            <Alert severity="error" sx={{ mb: 2.5, borderRadius: 2 }}>
                                {addLedgerError}
                            </Alert>
                        )}

                        <Box sx={{ display: "flex", flexDirection: "column", gap: 3 }}>
                            {isAdmin && (
                                <TextField select required fullWidth size="small"
                                    label={addLedgerType === "CREDIT" ? "Receiving Branch" : "Debit Branch"}
                                    value={entryBranch}
                                    onChange={(e) => { setEntryBranch(e.target.value); setAddLedgerError(""); }}>
                                    <MenuItem value="1">Dinga (GR)</MenuItem>
                                    <MenuItem value="2">Kharian (GC)</MenuItem>
                                </TextField>
                            )}
                            {/* Row 1: Account, Entry Type, Amount */}
                            <Box sx={{ display: "flex", gap: 2, flexDirection: { xs: "column", md: "row" }, alignItems: "center" }}>
                                {/* Fixed Customer */}
                                <Box sx={{ flex: 2, width: "100%", p: 1.5, border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
                                    <Typography variant="caption" color="text.secondary">
                                        Customer
                                    </Typography>
                                    <Typography fontWeight={700}>
                                        {addLedgerCustomer?.name || "—"}
                                    </Typography>
                                    <Typography variant="body2" color="text.secondary">
                                        M. No: {addLedgerCustomer?.measurementNo || "—"}
                                    </Typography>
                                    <Typography variant="body2" color="text.secondary">
                                        {addLedgerCustomer?.phone || ""}
                                    </Typography>
                                </Box>

                                {/* Entry Type */}
                                <Box sx={{ flex: 1.2, width: "100%" }}>
                                    <FormControl fullWidth required>
                                        <InputLabel id="entry-type-select-label">Entry Type</InputLabel>
                                        <Select
                                            labelId="entry-type-select-label"
                                            label="Entry Type"
                                            value={addLedgerType}
                                            onChange={(e) => setAddLedgerType(e.target.value)}
                                        >
                                            <MenuItem value="CREDIT">Credit — جمع (Jama)</MenuItem>
                                            <MenuItem value="DEBIT">Debit — بنام (Banam)</MenuItem>
                                        </Select>
                                    </FormControl>
                                </Box>

                                {/* Amount (Rs.) */}
                                <Box sx={{ flex: 1.2, width: "100%" }}>
                                    <TextField
                                        label="Amount (Rs.)"
                                        type="number"
                                        required
                                        fullWidth
                                        value={addLedgerAmount}
                                        onChange={(e) => setAddLedgerAmount(e.target.value)}
                                        InputProps={{
                                            startAdornment: <InputAdornment position="start">Rs.</InputAdornment>,
                                        }}
                                    />
                                </Box>
                            </Box>

                            <Alert
                                severity={addLedgerType === "CREDIT" ? "success" : "warning"}
                                sx={{ borderRadius: 2 }}
                            >
                                <Typography lang="ur" dir="rtl" sx={{ fontSize: 17, lineHeight: 2 }}>
                                    {addLedgerType === "CREDIT"
                                        ? "جمع: گاہک سے رقم وصول کرنا۔ اس اندراج سے گاہک کا بقایا کم ہوگا۔"
                                        : "بنام: گاہک کے کھاتے میں رقم ڈالنا۔ اس اندراج سے گاہک کا بقایا بڑھ جائے گا۔"}
                                </Typography>
                            </Alert>

                            {/* Row 2: Description */}
                            <Box sx={{ width: "100%" }}>
                                <TextField
                                    label="Description"
                                    required
                                    fullWidth
                                    multiline
                                    rows={3}
                                    value={addLedgerDescription}
                                    onChange={(e) => setAddLedgerDescription(e.target.value)}
                                />
                            </Box>
                        </Box>
                    </DialogContent>

                    <DialogActions sx={{ px: 3, pb: 2.5, pt: 1.5, borderTop: "1px solid", borderColor: "divider", gap: 1.5 }}>
                        <Button
                            variant="outlined"
                            onClick={handleCloseAddLedger}
                            startIcon={<X size={16} />}
                            disabled={addLedgerLoading}
                            sx={{
                                borderRadius: 2,
                                textTransform: "none",
                                px: 2.5,
                                py: 0.8,
                                color: "text.secondary",
                                borderColor: isDark ? "rgba(255,255,255,0.15)" : "#d1d5db",
                                "&:hover": { borderColor: "#9ca3af", bgcolor: "#f9fafb" }
                            }}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            variant="contained"
                            disabled={addLedgerLoading || !addLedgerAmount || !addLedgerDescription}
                            sx={{
                                borderRadius: 2,
                                textTransform: "none",
                                px: 3.5,
                                py: 0.8,
                                fontWeight: 600,
                                boxShadow: "none"
                            }}
                        >
                            {addLedgerLoading ? <CircularProgress size={20} color="inherit" /> : "Save Entry"}
                        </Button>
                    </DialogActions>
                </form>
            </Dialog>

            {/* ── Measurement Dialog ───────────────────────────── */}
            <Dialog
                open={measurementModalOpen}
                onClose={handleCloseMeasurementModal}
                maxWidth="lg"
                fullWidth
                PaperProps={{ sx: { borderRadius: 3, overflow: "hidden" } }}
            >
                <DialogTitle sx={{ fontWeight: 700, borderBottom: "1px solid", borderColor: "divider", pb: 2, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <Typography variant="h6" fontWeight={700}>
                        {measurementEditMode ? "Edit Measurement" : "Record New Measurement"}
                    </Typography>
                    <IconButton size="small" onClick={handleCloseMeasurementModal}>
                        <X size={18} />
                    </IconButton>
                </DialogTitle>

                {measurementLoadingHistory && <LinearProgress />}

                <DialogContent sx={{ pt: 2.5, pb: 2 }}>
                    {measurementError && (
                        <Alert severity="error" onClose={() => setMeasurementError("")} sx={{ mb: 2, borderRadius: 2 }}>
                            {measurementError}
                        </Alert>
                    )}

                    {/* Customer Selection Row */}
                    <Box sx={{ mb: 3 }}>
                        <TextField
                            fullWidth
                            size="small"
                            label="Select Customer"
                            variant="outlined"
                            disabled
                            value={measurementCustomer ? `${measurementCustomer.name}${measurementCustomer.fatherName ? ` (${measurementCustomer.fatherName})` : ""}${measurementCustomer.phone ? ` - ${measurementCustomer.phone}` : ""}` : ""}
                        />
                    </Box>

                    {!measurementCustomer ? (
                        <Box sx={{ py: 8, textAlign: "center", bgcolor: "action.hover", borderRadius: 3, border: "2px dashed", borderColor: "divider" }}>
                            <User size={44} color="#d1d5db" />
                            <Typography color="text.secondary" variant="h6" sx={{ mt: 1 }}>Select a customer to continue</Typography>
                        </Box>
                    ) : (
                        <Grid container spacing={3}>
                            {/* Left Side: Measurement Form */}
                            <Grid size={{ xs: 12, md: 8 }}>
                                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2 }}>
                                    <Typography variant="h6" fontWeight={700}>Measurement Values</Typography>
                                    <TextField
                                        select
                                        size="small"
                                        label="Unit"
                                        name="unit"
                                        value={measurementFormData.unit || "in"}
                                        onChange={handleMeasurementInputChange}
                                        variant="outlined"
                                        sx={{ minWidth: 150 }}
                                    >
                                        <MenuItem value="in">Inches (in)</MenuItem>
                                        <MenuItem value="cm">Centimeters (cm)</MenuItem>
                                    </TextField>
                                </Box>

                                <Box sx={{ borderBottom: 1, borderColor: "divider", mb: 2 }}>
                                    <Tabs value={measurementModalTab} onChange={(_, v) => setMeasurementModalTab(v)}>
                                        <Tab icon={<Shirt size={17} />} iconPosition="start" label="شلوار قمیض" sx={{ fontWeight: 700 }} />
                                        <Tab icon={<Square size={17} />} iconPosition="start" label="واسکٹ" sx={{ fontWeight: 700 }} />
                                    </Tabs>
                                </Box>

                                {/* Shalwar Qameez Tab */}
                                {measurementModalTab === 0 && (
                                    <Box>
                                        <Grid container spacing={3}>
                                            {/* Right Column */}
                                            <Grid size={{ xs: 12, sm: 6 }}>
                                                <Typography variant="subtitle2" fontWeight={700} color="primary.main" sx={{ mb: 1.5, borderBottom: "1px solid", borderColor: "divider", pb: 0.5 }}>
                                                    قمیض (دائیں طرف)
                                                </Typography>
                                                <Grid container spacing={2}>
                                                    {SQ_RIGHT_FIELDS.map((f) => (
                                                        <Grid key={f.name} size={{ xs: 12 }}>
                                                            <TextField
                                                                fullWidth
                                                                size="small"
                                                                label={
                                                                    <span style={{ fontFamily: "'Noto Nastaliq Urdu', serif", fontSize: "0.85rem" }}>
                                                                        {f.label}
                                                                    </span>
                                                                }
                                                                name={f.name}
                                                                value={measurementFormData[f.name] || ""}
                                                                onChange={handleMeasurementInputChange}
                                                                InputProps={{
                                                                    endAdornment: (
                                                                        <InputAdornment position="end">
                                                                            <Typography variant="caption" sx={{ color: "text.disabled", fontWeight: 600 }}>
                                                                                {measurementFormData.unit || "in"}
                                                                            </Typography>
                                                                        </InputAdornment>
                                                                    ),
                                                                }}
                                                            />
                                                        </Grid>
                                                    ))}
                                                </Grid>
                                            </Grid>

                                            {/* Left Column */}
                                            <Grid size={{ xs: 12, sm: 6 }}>
                                                <Typography variant="subtitle2" fontWeight={700} color="primary.main" sx={{ mb: 1.5, borderBottom: "1px solid", borderColor: "divider", pb: 0.5 }}>
                                                    کندھا، چھاتی، کمر، گھیرا، کف (بائیں طرف)
                                                </Typography>
                                                <Grid container spacing={2}>
                                                    {SQ_LEFT_FIELDS.map((f) => (
                                                        <Grid key={f.name} size={{ xs: 12 }}>
                                                            <TextField
                                                                fullWidth
                                                                size="small"
                                                                label={
                                                                    <span style={{ fontFamily: "'Noto Nastaliq Urdu', serif", fontSize: "0.85rem" }}>
                                                                        {f.label}
                                                                    </span>
                                                                }
                                                                name={f.name}
                                                                value={measurementFormData[f.name] || ""}
                                                                onChange={handleMeasurementInputChange}
                                                                InputProps={{
                                                                    endAdornment: (
                                                                        <InputAdornment position="end">
                                                                            <Typography variant="caption" sx={{ color: "text.disabled", fontWeight: 600 }}>
                                                                                {measurementFormData.unit || "in"}
                                                                            </Typography>
                                                                        </InputAdornment>
                                                                    ),
                                                                }}
                                                            />
                                                        </Grid>
                                                    ))}
                                                </Grid>

                                                {/* جیب (Pockets) */}
                                                <Box sx={{ mt: 3, p: 2, border: "1px solid", borderColor: "divider", borderRadius: 2, bgcolor: "rgba(139, 92, 246, 0.01)" }}>
                                                    <Typography variant="caption" fontWeight={700} color="text.secondary" sx={{ display: "block", mb: 1.5, textTransform: "uppercase", letterSpacing: "0.05em" }}>
                                                        جیب (Pockets)
                                                    </Typography>
                                                    <Grid container spacing={1.5}>
                                                        <Grid size={{ xs: 4 }}>
                                                            <TextField
                                                                fullWidth
                                                                size="small"
                                                                label="F"
                                                                name="front_pocket"
                                                                value={measurementFormData.front_pocket || ""}
                                                                onChange={handleMeasurementInputChange}
                                                            />
                                                        </Grid>
                                                        <Grid size={{ xs: 4 }}>
                                                            <TextField
                                                                fullWidth
                                                                size="small"
                                                                label="Side"
                                                                name="side_pocket"
                                                                value={measurementFormData.side_pocket || ""}
                                                                onChange={handleMeasurementInputChange}
                                                            />
                                                        </Grid>
                                                        <Grid size={{ xs: 4 }}>
                                                            <TextField
                                                                fullWidth
                                                                size="small"
                                                                label="Shalwar"
                                                                name="shalwar_pocket"
                                                                value={measurementFormData.shalwar_pocket || ""}
                                                                onChange={handleMeasurementInputChange}
                                                            />
                                                        </Grid>
                                                    </Grid>
                                                </Box>
                                            </Grid>
                                        </Grid>

                                        {/* Collapsible Section for the remaining 2 fields */}
                                        <Box sx={{ mt: 2.5 }}>
                                            <Button
                                                size="small"
                                                variant="text"
                                                onClick={() => setMeasurementShowAdditional(!measurementShowAdditional)}
                                                sx={{ textTransform: "none", fontWeight: 600 }}
                                            >
                                                {measurementShowAdditional ? "Hide Additional Fields" : "Show Additional Fields (ہپ گرد، شلوار گھیرا)"}
                                            </Button>
                                            {measurementShowAdditional && (
                                                <Paper variant="outlined" sx={{ p: 2, mt: 1, bgcolor: "action.hover", borderRadius: 2 }}>
                                                    <Grid container spacing={2}>
                                                        {SQ_ADDITIONAL_FIELDS.map((f) => (
                                                            <Grid key={f.name} size={{ xs: 12, sm: 4 }}>
                                                                <TextField
                                                                    fullWidth
                                                                    size="small"
                                                                    label={
                                                                        <span style={{ fontFamily: "'Noto Nastaliq Urdu', serif", fontSize: "0.85rem" }}>
                                                                            {f.label}
                                                                        </span>
                                                                    }
                                                                    name={f.name}
                                                                    value={measurementFormData[f.name] || ""}
                                                                    onChange={handleMeasurementInputChange}
                                                                    InputProps={{
                                                                        endAdornment: (
                                                                            <InputAdornment position="end">
                                                                                <Typography variant="caption" sx={{ color: "text.disabled", fontWeight: 600 }}>
                                                                                    {measurementFormData.unit || "in"}
                                                                                </Typography>
                                                                            </InputAdornment>
                                                                        ),
                                                                    }}
                                                                />
                                                            </Grid>
                                                        ))}
                                                    </Grid>
                                                </Paper>
                                            )}
                                        </Box>
                                    </Box>
                                )}

                                {/* Waistcoat Tab */}
                                {measurementModalTab === 1 && (
                                    <Box>
                                        <Typography variant="subtitle2" fontWeight={700} color="primary.main" sx={{ mb: 1.5, borderBottom: "1px solid", borderColor: "divider", pb: 1 }}>
                                            واسکٹ (Waistcoat)
                                        </Typography>
                                        <Grid container spacing={2}>
                                            {WAISTCOAT_FIELDS.map((f) => (
                                                <Grid key={f.name} size={{ xs: 6, sm: 4 }}>
                                                    <TextField
                                                        fullWidth
                                                        size="small"
                                                        label={
                                                            <span style={{ fontFamily: "'Noto Nastaliq Urdu', serif", fontSize: "0.85rem" }}>
                                                                {f.label}
                                                            </span>
                                                        }
                                                        name={f.name}
                                                        value={measurementFormData[f.name] || ""}
                                                        onChange={handleMeasurementInputChange}
                                                        InputProps={{
                                                            endAdornment: (
                                                                <InputAdornment position="end">
                                                                    <Typography variant="caption" sx={{ color: "text.disabled", fontWeight: 600 }}>
                                                                        {measurementFormData.unit || "in"}
                                                                    </Typography>
                                                                </InputAdornment>
                                                            ),
                                                        }}
                                                    />
                                                </Grid>
                                            ))}
                                        </Grid>
                                    </Box>
                                )}

                                <Box sx={{ mt: 3 }}>
                                    <TextField
                                        fullWidth
                                        size="small"
                                        label="Additional Notes"
                                        name="notes"
                                        placeholder="Enter any additional instructions..."
                                        multiline
                                        rows={2}
                                        value={measurementFormData.notes || ""}
                                        onChange={handleMeasurementInputChange}
                                        variant="outlined"
                                    />
                                </Box>
                            </Grid>

                            {/* Right Side: Profile & History */}
                            <Grid size={{ xs: 12, md: 4 }}>
                                <Paper variant="outlined" sx={{ p: 2, bgcolor: "action.hover", borderRadius: 2, border: "1px solid", borderColor: "divider", height: "100%", display: "flex", flexDirection: "column" }}>
                                    {/* Profile */}
                                    <Typography variant="subtitle1" fontWeight={700} gutterBottom sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                        <User size={18} />
                                        Customer Profile
                                    </Typography>
                                    <Divider sx={{ my: 1 }} />

                                    <Box sx={{ display: "flex", flexDirection: "column", gap: 1, mb: 3 }}>
                                        <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                                            <Typography variant="caption" color="text.secondary" fontWeight={600}>NAME</Typography>
                                            <Typography variant="body2" fontWeight={700}>{measurementCustomer.name}</Typography>
                                        </Box>
                                        <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                                            <Typography variant="caption" color="text.secondary" fontWeight={600}>FATHER&apos;S NAME</Typography>
                                            <Typography variant="body2" fontWeight={600}>{measurementCustomer.fatherName || "—"}</Typography>
                                        </Box>
                                        <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                                            <Typography variant="caption" color="text.secondary" fontWeight={600}>MEASUREMENT NO (M#)</Typography>
                                            <Typography variant="body2" fontWeight={700} color="primary.main">{measurementCustomer.measurementNo || "—"}</Typography>
                                        </Box>
                                        <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                                            <Typography variant="caption" color="text.secondary" fontWeight={600}>CODE</Typography>
                                            <Typography variant="body2" sx={{ fontFamily: "monospace" }}>{measurementCustomer.code || "—"}</Typography>
                                        </Box>
                                        <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                                            <Typography variant="caption" color="text.secondary" fontWeight={600}>PHONE</Typography>
                                            <Typography variant="body2">{measurementCustomer.phone || "—"}</Typography>
                                        </Box>
                                        <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                                            <Typography variant="caption" color="text.secondary" fontWeight={600}>CATEGORY</Typography>
                                            <Chip label={measurementCustomer.accountCategory?.name || "Customer"} size="small" sx={{ height: 18, fontSize: "0.65rem" }} />
                                        </Box>
                                        <Box sx={{ display: "flex", justifyContent: "space-between" }}>
                                            <Typography variant="caption" color="text.secondary" fontWeight={600}>BALANCE</Typography>
                                            <Typography variant="body2" fontWeight={700} color={parseFloat(measurementCustomer.balance || 0) >= 0 ? "success.main" : "error.main"}>
                                                Rs. {formatMoney(Math.abs(parseFloat(measurementCustomer.balance || 0)))}
                                                {parseFloat(measurementCustomer.balance || 0) > 0 ? " (Cr)" : parseFloat(measurementCustomer.balance || 0) < 0 ? " (Dr)" : ""}
                                            </Typography>
                                        </Box>
                                        <Box sx={{ display: "flex", flexDirection: "column" }}>
                                            <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ mb: 0.5 }}>ADDRESS</Typography>
                                            <Typography variant="body2" color="text.primary" sx={{ bgcolor: "background.paper", p: 1, borderRadius: 1, border: "1px solid", borderColor: "divider" }}>
                                                {measurementCustomer.address || "—"}
                                            </Typography>
                                        </Box>
                                    </Box>

                                    {/* History */}
                                    <Typography variant="subtitle1" fontWeight={700} gutterBottom sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                        <Calendar size={18} />
                                        Past Measurements
                                    </Typography>
                                    <Divider sx={{ my: 1 }} />

                                    <Box sx={{ flexGrow: 1, overflowY: "auto", maxHeight: 300 }}>
                                        {measurementLoadingHistory ? (
                                            <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
                                                <CircularProgress size={24} />
                                            </Box>
                                        ) : measurementHistory.length === 0 ? (
                                            <Typography variant="body2" color="text.secondary" align="center" sx={{ py: 4 }}>
                                                No previous measurement records found.
                                            </Typography>
                                        ) : (
                                            <Stack spacing={1.5} sx={{ py: 1 }}>
                                                {measurementHistory.map((item) => (
                                                    <Paper key={item.id} variant="outlined" sx={{ p: 1.5, bgcolor: "background.paper", display: "flex", flexDirection: "column", gap: 1 }}>
                                                        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                                            <Typography variant="body2" fontWeight={700}>
                                                                {formatMeasurementDate(item.takenAt)}
                                                            </Typography>
                                                            <Typography variant="caption" color="primary.main" fontWeight={600} sx={{ textTransform: "uppercase" }}>
                                                                Unit: {item.unit}
                                                            </Typography>
                                                        </Box>

                                                        <Typography variant="caption" color="text.secondary" sx={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", lineHeight: 1.3 }}>
                                                            {[
                                                                item.qameez_lambai && `Length: ${item.qameez_lambai}`,
                                                                item.bazoo && `Bazoo: ${item.bazoo}`,
                                                                item.teera && `Teera: ${item.teera}`,
                                                                item.chaati && `Chest: ${item.chaati}`,
                                                                item.wskot_lambai && `W-Length: ${item.wskot_lambai}`,
                                                            ].filter(Boolean).join(", ")}
                                                        </Typography>

                                                        <Button
                                                            size="small"
                                                            variant="contained"
                                                            color="secondary"
                                                            startIcon={<Ruler size={13} />}
                                                            onClick={() => handleCopyMeasurementHistory(item)}
                                                            sx={{ borderRadius: 1.5, textTransform: "none", fontSize: "0.75rem", py: 0.5, mt: 0.5 }}
                                                        >
                                                            Use These Values
                                                        </Button>
                                                    </Paper>
                                                ))}
                                            </Stack>
                                        )}
                                    </Box>
                                </Paper>
                            </Grid>
                        </Grid>
                    )}
                </DialogContent>

                <DialogActions sx={{ px: 3, py: 2, borderTop: "1px solid", borderColor: "divider", gap: 1 }}>
                    <Button
                        onClick={handleCloseMeasurementModal}
                        variant="outlined"
                        color="inherit"
                        disabled={measurementSubmitting}
                        sx={{ borderRadius: 2, textTransform: "none" }}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="contained"
                        onClick={handleSaveMeasurement}
                        disabled={measurementSubmitting || !measurementCustomer?.id}
                        sx={{ borderRadius: 2, textTransform: "none", px: 3 }}
                    >
                        {measurementSubmitting
                            ? <CircularProgress size={20} color="inherit" />
                            : measurementEditMode ? "Update Measurement" : "Save Measurement"}
                    </Button>
                </DialogActions>
            </Dialog>

            {/* ── Success Snackbar ──────────────────────────── */}
            <Snackbar
                open={!!successMessage}
                autoHideDuration={4000}
                onClose={() => setSuccessMessage("")}
                anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
            >
                <Alert onClose={() => setSuccessMessage("")} severity="success" sx={{ width: "100%", borderRadius: 2 }}>
                    {successMessage}
                </Alert>
            </Snackbar>
        </Box>

            {measurementSyncCustomerId && (
                <MeasurementSyncDialog
                    customerId={measurementSyncCustomerId}
                    branchId={session?.user?.branchId ?? null}
                    onClose={() => setMeasurementSyncCustomerId(null)}
                    onUpdated={(result) => {
                        setSuccessMessage(
                            `${result.updatedSuits} suits updated successfully.`
                        );
                        setRefreshTrigger(prev => prev + 1);
                    }}
                />
            )}
        </>
    );
}
