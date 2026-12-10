'use client';
import { Ticket } from "@/app/mytickets/[id]/page";
import { useRouter, useParams } from "next/navigation";
import { FileSpreadsheet, User, Calendar, Eye, FileText, Loader2, Clock, CheckCircle, XCircle, CircleIcon, ArrowUp, ArrowDown, ArrowUpDown, AlertTriangle, Filter, Search, X, Star, ExternalLink, Computer, Laptop, Copy, ClipboardCheck, Pencil, PanelRight, Maximize2, UserMinus, UserPlus, RefreshCcw, Trophy, Check, Mail, FileDown } from "lucide-react";
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { STATUS_CONFIG } from "./types";
import { Button } from "@/components/ui/button";
import type { formSetup, formSubmitLog } from "@/app/service/[[...slug]]/page";
import { renderFormField, buildSubmitValues, prefillFormValues, formatDatetime } from "@/components/renderForm";
import { SelectStatus } from "@/components/ui/selectstatus"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { UserAvatar as SharedUserAvatar } from "@/components/ui/user-avatar"
import { openTicketReport } from "@/lib/ticketReport";
import { doneLabelFor } from "@/lib/ticketStatus";

const showSwal = (options: any) => import('sweetalert2').then(({ default: Swal }) => Swal.fire(options));
import { useSessionContext } from "@/app/context/SessionContext";

// ===================== CONSTANTS =====================
const ITEMS_PER_PAGE = 10;
const MS_PER_DAY = 1000 * 60 * 60 * 24;

// ===================== SLA / PENDING DURATION =====================
// กติกา SLA: แจ้งปัญหา (มี question_name === 'issue_name') hardware ไม่เกิน 7 วัน, software ไม่เกิน 2 วัน
// ฟอร์มขอใช้บริการ (ไม่มี issue_name) ไม่เกิน 3 วันจาก Approval, ถ้ายังไม่อนุมัติหรือ default ให้นับจากวันที่สร้าง
const getPendingInfo = (item: Ticket) => {
    if (item.status === 'Done' || item.status === 'Rejected' || item.status === 'Backlog' || item.status === 'Coordinate') {
        return { days: 0, slaLimit: 0, isOverdue: false, hidden: true };
    }

    const now = new Date();
    const isIssueForm = item.form_code === 'ISSUE_IT';

    let slaLimit = 3;
    let startDate: Date;

    if (isIssueForm) {
        const issueValue = item.values?.find(v => v.question_name === 'issue_name')?.value_text;
        slaLimit = issueValue === 'Hardware' ? 7 : issueValue === 'Software' ? 2 : 3;
        startDate = new Date(item.created_at);
    } else {
        if (item.status_approve !== 'Approved' || !item.action_at) {
            return { days: 0, slaLimit: 0, isOverdue: false, hidden: true };
        }
        startDate = new Date(item.action_at);
    }

    const toDateOnly = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const days = Math.max(0, Math.round((toDateOnly(now).getTime() - toDateOnly(startDate).getTime()) / MS_PER_DAY));
    const isOverdue = days > slaLimit;

    return { days, slaLimit, isOverdue, hidden: false };
};
const BadgeStatusMap: Record<string, { label: string; className: string }> = {
    'Open': { label: 'Open', className: 'bg-blue-100 text-blue-800 border-blue-200' },
    'In Progress': { label: 'In Progress', className: 'bg-yellow-100 text-yellow-800 border-yellow-200' },
    'Done': { label: 'Done', className: 'bg-green-100 text-green-800 border-green-200' },
    'Rejected': { label: 'Rejected', className: 'bg-red-100 text-red-800 border-red-200' },
    'Backlog': { label: 'Backlog', className: 'bg-purple-100 text-purple-800 border-purple-200' },
    'Coordinate': { label: 'Coordinate', className: 'bg-amber-100 text-amber-800 border-amber-200' },
}

// ===================== SUB COMPONENTS =====================
const StatusBadge = ({ status, formCode }: { status: string; formCode?: string }) => {
    const base = STATUS_CONFIG[status] || BadgeStatusMap[status] || { label: status, className: 'bg-gray-100 text-gray-800 border-gray-200' };
    const doneLabel = status === 'Done' ? doneLabelFor(formCode) : null;
    const config = doneLabel ? { ...base, label: doneLabel } : base;
    return (
        <span className={`inline-block px-1 sm:px-3 py-1 text-xs sm:text-sm font-medium rounded-full border ${config.className}`}>
            {config.label}
        </span>
    );
};

const APPROVAL_STATUS_CONFIG: Record<string, { label: string; className: string }> = {
    'Approved': {
        label: 'อนุมัติแล้ว',
        className: 'text-emerald-600 bg-emerald-50'
    },
    'In Progress': {
        label: 'รออนุมัติ',
        className: 'text-yellow-600 bg-yellow-50'
    },
    'Rejected': {
        label: 'ปฏิเสธ',
        className: 'text-red-600 bg-red-50'
    },
};

const ApprovalBadge = ({ status }: { status: string }) => {
    if (!status) return null;
    const config = APPROVAL_STATUS_CONFIG[status];
    if (!config) return null;
    return (
        <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium rounded-full ml-2 ${config.className}`}>
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            {config.label}
        </span>
    );
};

const PendingDurationBadge = ({ item }: { item: Ticket }) => {
    const { days, slaLimit, isOverdue, hidden } = getPendingInfo(item);
    if (hidden) return null;
    return (
        <>
        <span
            className={`inline-flex items-center gap-1.5  text-xs font-medium whitespace-nowrap ${isOverdue
                ? 'text-red-600'
                : 'text-amber-700'
                }`}
            title={`SLA: ไม่เกิน ${slaLimit} วัน`}
        >
            {isOverdue ? <AlertTriangle size={12} /> : <Clock size={12} />}
          {days} วัน
        </span>
        </>
    );
};

const UserAvatar = ({ email, imageUrl, name }: { email: string; imageUrl?: string; name?: string }) => (
    <SharedUserAvatar
        imageUrl={imageUrl}
        name={name}
        email={email}
        className="w-11 h-11 shadow-md ring-2 ring-white"
        fallbackClassName="bg-linear-to-br from-brand-600 to-brand-800 text-white"
        textClassName="text-base font-semibold"
    />
);

const PaginationControls = ({ currentPage, totalPages, onPageChange, variant = 'light' }: {
    currentPage: number;
    totalPages: number;
    onPageChange: (page: number) => void;
    variant?: 'light' | 'dark';
}) => {
    const isDark = variant === 'dark';
    const btnClass = isDark
        ? "px-3 py-1 border text-white rounded hover:bg-gray-100 hover:text-gray-600 disabled:opacity-40"
        : "px-3 py-1 border rounded hover:bg-gray-100 disabled:opacity-40";
    const textClass = isDark ? "text-gray-200" : "text-gray-600";

    return (
        <div className="flex items-center gap-2 text-sm">
            <button disabled={currentPage === 1} onClick={() => onPageChange(currentPage - 1)} className={btnClass}>
                ก่อนหน้า
            </button>
            <span className={textClass}>หน้า {currentPage} จาก {totalPages || 1}</span>
            <button disabled={currentPage >= totalPages} onClick={() => onPageChange(currentPage + 1)} className={btnClass}>
                ถัดไป
            </button>
        </div>
    );
};

const LoadingRow = () => (
    <tr className="animate-pulse">
        <td className="px-6 py-4">
            <div className="flex items-center gap-4">
                <div className="w-11 h-11 bg-gray-200 rounded-full" />
                <div className="space-y-2">
                    <div className="h-4 bg-gray-200 rounded w-48" />
                    <div className="h-3 bg-gray-200 rounded w-32" />
                </div>
            </div>
        </td>
        <td className="px-4 py-4"><div className="h-6 bg-gray-200 rounded-full w-20" /></td>
        <td className="px-4 py-4"><div className="h-4 bg-gray-200 rounded w-32" /></td>
        <td className="px-4 py-4"><div className="h-8 w-8 bg-gray-200 rounded-lg mx-auto" /></td>
    </tr>
);

const MobileLoadingCard = () => (
    <div className="border-b border-gray-200 p-4 animate-pulse">
        <div className="flex justify-between items-start mb-3">
            <div className="space-y-2">
                <div className="h-5 bg-gray-200 rounded w-40" />
                <div className="h-4 bg-gray-200 rounded w-28" />
            </div>
            <div className="h-6 bg-gray-200 rounded-full w-16" />
        </div>
        <div className="flex gap-2 mt-4">
            <div className="flex-1 h-10 bg-gray-200 rounded-lg" />
        </div>
    </div>
);

const EmptyState = ({ colSpan }: { colSpan?: number }) => (
    colSpan ? (
        <tr>
            <td colSpan={colSpan} className="px-6 py-16 text-center text-gray-500">
                <FileText size={56} className="mx-auto mb-4 text-gray-300" />
                <p className="text-lg">ไม่พบข้อมูลคำร้อง</p>
            </td>
        </tr>
    ) : (
        <div className="p-12 text-center text-gray-500">
            <FileText size={56} className="mx-auto mb-4 text-gray-300" />
            <p className="text-lg">ไม่พบข้อมูลคำร้อง</p>
        </div>
    )
);

// ===================== TAB OPTIONS =====================
const TAB_OPTIONS = [
    { value: 'apv', label: 'งานรออนุมัติ' },
    { value: 'my', label: 'งานของฉัน' },
    { value: 'suv', label: 'แบบประเมิน' },
] as const;

export type TabType = 'my' | 'apv' | 'suv';
export type SortOrder = 'asc' | 'desc';
export type SurveyFilter = 'evaluated' | 'not-evaluated' | 'all';
export type ApvView = 'pending' | 'history';
export type SortField = 'date' | 'pending';

const SORT_MENU_OPTIONS: { field: SortField; order: SortOrder; label: string }[] = [
    { field: 'date', order: 'desc', label: 'เรียงตามวันที่สร้าง (มากไปน้อย)' },
    { field: 'date', order: 'asc', label: 'เรียงตามวันที่สร้าง (น้อยไปมาก)' },
    { field: 'pending', order: 'desc', label: 'เรียงตาม SLA (มากไปน้อย)' },
    { field: 'pending', order: 'asc', label: 'เรียงตาม SLA (น้อยไปมาก)' },
];

// Filter status options
const STATUS_OPTIONS = [
    { value: 'all', label: 'ทั้งหมด' },
    { value: 'Open', label: 'Open' },
    { value: 'In-Progress', label: 'In Progress' },
    { value: 'Coordinate', label: 'Coordinate' },
    { value: 'Done', label: 'Done' },
    { value: 'Rejected', label: 'Rejected' },
    { value: 'Backlog', label: 'Backlog' },
] as const;

// ===================== MAIN COMPONENT =====================
export type ViewMode = 'sheet' | 'dialog';

export const DataTable = ({
    data,
    title,
    loading,
    handleExportExcel,
    isExporting,
    onViewTicket,
    activeTab,
    onTabChange,
    role,
    surveyFilter,
    onSurveyFilterChange,
    apvView,
    onApvViewChange,
    viewMode,
    onViewModeChange
}: {
    data: Ticket[];
    title: string;
    loading: boolean;
    handleExportExcel: () => void;
    isExporting?: boolean;
    onViewTicket: (ticket: Ticket) => void;
    activeTab: TabType;
    onTabChange: (tab: TabType) => void;
    role?: string | null;
    surveyFilter?: SurveyFilter;
    onSurveyFilterChange?: (filter: SurveyFilter) => void;
    apvView?: ApvView;
    onApvViewChange?: (view: ApvView) => void;
    viewMode?: ViewMode;
    onViewModeChange?: (mode: ViewMode) => void;
}) => {
    const [requestedPage, setCurrentPage] = useState(1);
    const [sortField, setSortField] = useState<'date' | 'pending'>('date');
    const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
    const [filterStatus, setFilterStatus] = useState<string>('all');
    const [filterFormCode, setFilterFormCode] = useState<string>('all');
    const [searchText, setSearchText] = useState<string>('');
    const [showFilters, setShowFilters] = useState(false);
    const currentSurveyFilter = surveyFilter ?? 'evaluated';

    // ===== Survey status quick-view dialog =====
    const { user: sessionUserForSurvey } = useSessionContext();
    const [showSurveyDialog, setShowSurveyDialog] = useState(false);
    const [surveyDialogTab, setSurveyDialogTab] = useState<'pending' | 'evaluated'>('pending');
    const [surveyDialogLoading, setSurveyDialogLoading] = useState(false);
    const [surveyDialogEvaluated, setSurveyDialogEvaluated] = useState<Ticket[]>([]);

    const fetchEvaluatedSurveys = useCallback(async () => {
        const empId = sessionUserForSurvey?.employee_id;
        if (!empId) return;
        setSurveyDialogLoading(true);
        try {
            const res = await fetch(`/api/survey-it?employee_id=${empId}&role=${role ?? ''}`, { cache: 'no-store' });
            const evalData = await res.json();
            setSurveyDialogEvaluated(Array.isArray(evalData) ? evalData : []);
        } catch (e) {
            console.error('Error loading survey status:', e);
            setSurveyDialogEvaluated([]);
        } finally {
            setSurveyDialogLoading(false);
        }
    }, [sessionUserForSurvey?.employee_id, role]);

    const openSurveyDialog = useCallback(() => {
        setShowSurveyDialog(true);
        setSurveyDialogTab('pending');
        fetchEvaluatedSurveys();
    }, [fetchEvaluatedSurveys]);

    const handleSurveyDialogTabChange = useCallback((t: 'pending' | 'evaluated') => {
        setSurveyDialogTab(t);
        // Refresh evaluated data on every tab switch so counts/lists stay in sync
        fetchEvaluatedSurveys();
    }, [fetchEvaluatedSurveys]);

    // Use the already-loaded `data` (Done tickets in current tab) and compare
    // against the evaluated list fetched from the survey API.
    const surveyPendingList = useMemo(() => {
        const evaluatedIds = new Set(surveyDialogEvaluated.map(t => t.form_id));
        return data.filter(t => t.status === 'Done' && t.employee_status === 'Active' && !evaluatedIds.has(t.form_id));
    }, [data, surveyDialogEvaluated]);


    const formCodeOptions = useMemo(() => {
        const seen = new Set<string>();
        const options: { value: string; label: string }[] = [{ value: 'all', label: 'ทุกประเภท' }];
        data.forEach(item => {
            if (item.form_code && !seen.has(item.form_code)) {
                seen.add(item.form_code);
                options.push({ value: item.form_code, label: item.form_name || item.form_code });
            }
        });
        return options;
    }, [data]);

    const processedData = useMemo(() => {
        let result = [...data];

        if (filterFormCode !== 'all') {
            result = result.filter(item => item.form_code === filterFormCode);
        }

        if (filterStatus !== 'all') {
            result = result.filter(item => item.status === filterStatus);
        }

        if (activeTab === 'suv' && currentSurveyFilter === 'evaluated') {
            result = result.filter(item => !!item.point);
        }

        if (searchText.trim()) {
            const search = searchText.toLowerCase();
            result = result.filter(item =>
                item.form_name?.toLowerCase().includes(search) ||
                item.form_code?.toLowerCase().includes(search) ||
                item.created_by?.toLowerCase().includes(search) ||
                item.form_id?.toLowerCase().includes(search)
            );
        }

        result.sort((a, b) => {
            if (sortField === 'pending') {
                const pendingA = getPendingInfo(a).days;
                const pendingB = getPendingInfo(b).days;
                return sortOrder === 'desc' ? pendingB - pendingA : pendingA - pendingB;
            }
            const dateA = new Date(a.created_at).getTime();
            const dateB = new Date(b.created_at).getTime();
            return sortOrder === 'desc' ? dateB - dateA : dateA - dateB;
        });

        return result;
    }, [data, sortField, sortOrder, filterFormCode, filterStatus, searchText, activeTab, currentSurveyFilter]);

    const totalPages = Math.ceil(processedData.length / ITEMS_PER_PAGE);
    // Data can shrink under the current page (month range change / background refresh)
    const currentPage = Math.min(requestedPage, Math.max(totalPages, 1));

    const paginatedTickets = useMemo(() => {
        const start = (currentPage - 1) * ITEMS_PER_PAGE;
        return processedData.slice(start, start + ITEMS_PER_PAGE);
    }, [processedData, currentPage]);
    const toggleSort = (field: 'date' | 'pending' = 'date') => {
        if (sortField === field) {
            setSortOrder(prev => prev === 'desc' ? 'asc' : 'desc');
        } else {
            setSortField(field);
            setSortOrder('desc');
        }
    };

    const handleSurveyFilter = (filter: SurveyFilter) => {
        onSurveyFilterChange?.(filter);
        setCurrentPage(1);
    };

    const clearFilters = () => {
        setFilterStatus('all');
        setFilterFormCode('all');
        if (activeTab === 'suv') handleSurveyFilter('evaluated');
        setSearchText('');
        setCurrentPage(1);
    };

    const hasActiveFilters = filterStatus !== 'all' || filterFormCode !== 'all' || searchText.trim() !== '' || (activeTab === 'suv' && currentSurveyFilter !== 'evaluated');

    return (
        <section className="bg-white rounded-2xl shadow-xl border border-white/30 overflow-hidden relative">
            <div className="p-4 lg:p-5 bg-brand-800">
                {/* Top Row - Title and Actions */}
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                    <div className="flex items-center justify-between lg:justify-start gap-4">
                        <div>
                            <h2 className="text-lg lg:text-xl text-white font-semibold">{title}</h2>
                            <p className="text-white/70 text-xs lg:text-sm mt-0.5">
                                {hasActiveFilters
                                    ? `แสดง ${processedData.length} จาก ${data.length} รายการ`
                                    : `${processedData.length} รายการ`
                                }
                            </p>
                        </div>

                        {/* Pending / History toggle - apv tab only */}
                        {activeTab === 'apv' && onApvViewChange && (
                            <div className="flex items-center bg-white/10 rounded-full p-0.5 border border-white/20 shrink-0">
                                <button
                                    onClick={() => { onApvViewChange('pending'); setCurrentPage(1); }}
                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${(apvView ?? 'pending') === 'pending'
                                        ? 'bg-white text-brand-800 shadow-sm'
                                        : 'text-white/70 hover:text-white'
                                        }`}
                                >
                                    <Clock size={13} />
                                    <span>รออนุมัติ</span>
                                </button>
                                <button
                                    onClick={() => { onApvViewChange('history'); setCurrentPage(1); }}
                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer ${apvView === 'history'
                                        ? 'bg-white text-brand-800 shadow-sm'
                                        : 'text-white/70 hover:text-white'
                                        }`}
                                >
                                    <CheckCircle size={13} />
                                    <span>ประวัติอนุมัติ</span>
                                </button>
                            </div>
                        )}

                        {/* Mobile Actions */}
                        <div className="flex lg:hidden items-center gap-2">
                            <button
                                onClick={() => toggleSort('date')}
                                className="flex items-center justify-center w-9 h-9 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-all cursor-pointer"
                                title={sortOrder === 'desc' ? 'เรียงจากใหม่ไปเก่า' : 'เรียงจากเก่าไปใหม่'}
                            >
                                {sortOrder === 'desc' ? <ArrowDown size={16} /> : <ArrowUp size={16} />}
                            </button>

                            {/* View Mode Toggle - Mobile */}
                            {onViewModeChange && (
                                <button
                                    onClick={() => onViewModeChange(viewMode === 'sheet' ? 'dialog' : 'sheet')}
                                    className="flex items-center justify-center w-9 h-9 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-all cursor-pointer"
                                    title={viewMode === 'sheet' ? 'เปลี่ยนเป็น Dialog' : 'เปลี่ยนเป็น Sheet'}
                                >
                                    {viewMode === 'sheet' ? <PanelRight size={16} /> : <Maximize2 size={16} />}
                                </button>
                            )}

                            {/* Filter Toggle - Mobile */}
                            <button
                                onClick={() => setShowFilters(!showFilters)}
                                className={`flex items-center justify-center w-9 h-9 rounded-lg transition-all cursor-pointer relative ${showFilters || hasActiveFilters
                                    ? 'bg-white text-brand-800'
                                    : 'bg-white/10 text-white hover:bg-white/20'
                                    }`}
                            >
                                <Filter size={16} />
                                {hasActiveFilters && (
                                    <span className="absolute -top-1 -right-1 bg-emerald-500 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
                                        {(filterStatus !== 'all' ? 1 : 0) + (filterFormCode !== 'all' ? 1 : 0) + (searchText.trim() ? 1 : 0)}
                                    </span>
                                )}
                            </button>
                        </div>
                    </div>

                    {/* Actions Group - Desktop */}
                    <div className="hidden lg:flex items-center gap-2">
                        <div className="hidden lg:block relative">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/60" />
                            <input
                                type="text"
                                placeholder="ค้นหา..."
                                value={searchText}
                                onChange={(e) => { setSearchText(e.target.value); setCurrentPage(1); }}
                                className="w-48 pl-8 pr-8 py-1.5 text-sm bg-white/10 border border-white/20 rounded-lg text-white placeholder:text-white/50 focus:outline-none focus:bg-white/20 focus:border-white/40 transition-all"
                            />
                            {searchText && (
                                <button
                                    onClick={() => setSearchText('')}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-white/60 hover:text-white cursor-pointer"
                                >
                                    <X size={12} />
                                </button>
                            )}
                        </div>

                        {/* Filter Toggle */}
                        <button
                            onClick={() => setShowFilters(!showFilters)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all cursor-pointer ${showFilters || hasActiveFilters
                                ? 'bg-white text-brand-800'
                                : 'bg-white/10 text-white hover:bg-white/20 border border-white/20'
                                }`}
                            title="ตัวกรอง"
                        >
                            <Filter size={14} />
                            <span>ตัวกรอง</span>
                            {hasActiveFilters && (
                                <span className="bg-blue-400 animate-pulse text-white text-xs w-5 h-5 rounded-full flex items-center justify-center font-bold">
                                </span>
                            )}
                        </button>

                        {/* แบบประเมิน Pending */}
                        <button
                            onClick={openSurveyDialog}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-all cursor-pointer relative
                                 bg-white/10 text-white hover:bg-white/20 border border-white/20
                                `}
                            title="แบบประเมิน"
                        >
                            <Star size={14} />
                            <span>แบบประเมิน</span>
                        </button>

                        {/* View Mode Toggle - Desktop */}
                        {onViewModeChange && (
                            <div className="flex items-center bg-white/10 rounded-lg p-0.5 border border-white/20">
                                <button
                                    onClick={() => onViewModeChange('sheet')}
                                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${viewMode === 'sheet'
                                        ? 'bg-white text-brand-800 shadow-sm'
                                        : 'text-white/70 hover:text-white'
                                        }`}
                                    title="มุมมอง Sheet"
                                >
                                    <PanelRight size={14} />
                                    <span>Sheet</span>
                                </button>
                                <button
                                    onClick={() => onViewModeChange('dialog')}
                                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${viewMode === 'dialog'
                                        ? 'bg-white text-brand-800 shadow-sm'
                                        : 'text-white/70 hover:text-white'
                                        }`}
                                    title="มุมมอง Dialog"
                                >
                                    <Maximize2 size={14} />
                                    <span>Dialog</span>
                                </button>
                            </div>
                        )}

                        {/* Excel Export */}
                        <button
                            onClick={handleExportExcel}
                            disabled={isExporting}
                            className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-500 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                            title="ส่งออก Excel"
                        >
                            {isExporting ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
                            <span>{isExporting ? 'กำลังเตรียมข้อมูล...' : 'Excel'}</span>
                        </button>
                    </div>
                </div>

                {/* Pagination Row */}
                <div className="flex items-center justify-between mt-4 pt-3 border-t border-white/20">
                    {/* Mobile Search */}
                    <div className="lg:hidden relative flex-1 mr-3">
                        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/60" />
                        <input
                            type="text"
                            placeholder="ค้นหาชื่อ, รหัส, ผู้สร้าง..."
                            value={searchText}
                            onChange={(e) => { setSearchText(e.target.value); setCurrentPage(1); }}
                            className="w-full pl-9 pr-9 py-2 text-sm bg-white/10 border border-white/20 rounded-xl text-white placeholder:text-white/50 focus:outline-none focus:bg-white/20 focus:border-white/40 transition-all"
                        />
                        {searchText && (
                            <button
                                onClick={() => setSearchText('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/60 hover:text-white cursor-pointer"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>

                    <div className="hidden lg:block" />

                    {/* Mobile Pagination - Simplified */}
                    <div className="lg:hidden flex items-center gap-1.5">
                        <button
                            disabled={currentPage === 1}
                            onClick={() => setCurrentPage(currentPage - 1)}
                            className="w-8 h-8 flex items-center justify-center rounded-lg bg-white/10 text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                            <ArrowUp size={14} className="-rotate-90" />
                        </button>
                        <span className="text-white/80 text-xs px-2 min-w-12 text-center">{currentPage}/{totalPages || 1}</span>
                        <button
                            disabled={currentPage >= totalPages}
                            onClick={() => setCurrentPage(currentPage + 1)}
                            className="w-8 h-8 flex items-center justify-center rounded-lg bg-white/10 text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                            <ArrowUp size={14} className="rotate-90" />
                        </button>
                    </div>

                    {/* Desktop Pagination */}
                    <div className="hidden lg:block">
                        <PaginationControls
                            currentPage={currentPage}
                            totalPages={totalPages}
                            onPageChange={setCurrentPage}
                            variant="dark"
                        />
                    </div>
                </div>
            </div>

            {/* Filter Panel */}
            {showFilters && (
                <div className="p-3 lg:p-4 bg-linear-to-r from-gray-50 to-gray-100 border-b border-gray-200">
                    <div className="flex flex-col gap-3">

                        {/* Row 1: Form Code Filter */}
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <span className="text-xs font-medium text-gray-500 shrink-0 min-w-24">ประเภทฟอร์ม</span>
                            <select
                                value={filterFormCode}
                                onChange={(e) => { setFilterFormCode(e.target.value); setCurrentPage(1); }}
                                className={`px-3 py-1.5 rounded-lg text-sm border bg-white cursor-pointer focus:outline-none transition-colors ${filterFormCode !== 'all'
                                    ? 'border-brand-600 text-brand-600 font-medium ring-1 ring-brand-600/30'
                                    : 'border-gray-300 text-gray-700 hover:border-gray-400'
                                    }`}
                            >
                                {formCodeOptions.map(({ value, label }) => (
                                    <option key={value} value={value}>{label}</option>
                                ))}
                            </select>
                        </div>

                        <div className="border-t border-gray-200" />

                        {/* Row 2: Status / Survey Filter Pills */}
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <div className="flex items-center justify-between sm:justify-start">
                                <span className="text-xs font-medium text-gray-500 shrink-0 min-w-24">สถานะ</span>
                                {hasActiveFilters && (
                                    <button
                                        onClick={clearFilters}
                                        className="sm:hidden flex items-center gap-1 text-xs text-red-500 hover:text-red-600 cursor-pointer"
                                    >
                                        <X size={12} />
                                        ล้าง
                                    </button>
                                )}
                            </div>

                            <div className="flex overflow-x-auto pb-1 sm:pb-0 -mx-3 px-3 sm:mx-0 sm:px-0 gap-2 scrollbar-hide">
                                {activeTab === 'suv' ? (
                                    [{ value: 'evaluated' as const, label: 'ประเมินแล้ว' }, { value: 'not-evaluated' as const, label: 'ยังไม่ประเมิน' }].map(({ value, label }) => (
                                        <button
                                            key={value}
                                            onClick={() => handleSurveyFilter(value)}
                                            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer border ${currentSurveyFilter === value
                                                ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                                                : 'bg-white text-gray-600 border-gray-300 hover:border-brand-600 hover:text-brand-600'
                                                }`}
                                        >
                                            {label}
                                        </button>
                                    ))
                                ) : (
                                    STATUS_OPTIONS.map(({ value, label }) => (
                                        <button
                                            key={value}
                                            onClick={() => { setFilterStatus(value); setCurrentPage(1); }}
                                            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-all cursor-pointer border ${filterStatus === value
                                                ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                                                : 'bg-white text-gray-600 border-gray-300 hover:border-brand-600 hover:text-brand-600'
                                                }`}
                                        >
                                            {label}
                                        </button>
                                    ))
                                )}
                            </div>

                            <div className="hidden sm:block flex-1" />

                            {hasActiveFilters && (
                                <button
                                    onClick={clearFilters}
                                    className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 text-sm text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer transition-colors"
                                >
                                    <X size={14} />
                                    ล้างทั้งหมด
                                </button>
                            )}
                        </div>

                    </div>
                </div>
            )}

            {/* Loading Overlay */}
            {loading && (
                <div className="absolute inset-0 bg-white/75 backdrop-blur-sm flex items-center justify-center z-10">
                    <div className="flex flex-col items-center gap-4">
                        <div className="w-12 h-12 border-4 border-emerald-200 border-t-emerald-500 rounded-full animate-spin" />
                        <p className="text-gray-700 font-medium">กำลังค้นหาข้อมูล...</p>
                    </div>
                </div>
            )}

            {/* Mobile View */}
            <div className="block lg:hidden">
                {loading ? (
                    <div className="divide-y divide-gray-100">
                        {Array.from({ length: 3 }).map((_, i) => <MobileLoadingCard key={i} />)}
                    </div>
                ) : paginatedTickets.length === 0 ? (
                    <EmptyState />
                ) : (
                    <div className="divide-y divide-gray-100">
                        {paginatedTickets.map((item, index) => (
                            <div
                                key={`${item.submission_id || item.form_id || 'row'}-${index}`}
                                onClick={() => onViewTicket(item)}
                                className="p-4 active:bg-gray-100 transition-colors cursor-pointer"
                            >
                                {/* Card Header */}
                                <div className="flex items-start gap-2">
                                    <UserAvatar email={item.email} imageUrl={item.image_url} name={`${item.firstname ?? ''} ${item.lastname ?? ''}`} />
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-start">
                                            <div className="min-w-0 flex-1">
                                                <h3 className="font-semibold text-gray-800 text-sm truncate">{item.form_name}</h3>
                                                <div className="flex items-center mt-0.5">
                                                    <p className="text-xs text-brand-600 font-medium">{item.form_code}</p>
                                                    <ApprovalBadge status={item.status_approve} />
                                                </div>
                                            </div>
                                            <StatusBadge status={item.status} formCode={item.form_code} />
                                        </div>

                                        {/* Meta Info */}
                                        <div className="flex items-center gap-3 mt-2 text-xs text-gray-500">
                                            <span className="flex items-center gap-1">
                                                <User size={11} />
                                                <span className="truncate max-w-20">{item.firstname} {item.lastname}</span>
                                            </span>
                                            <span className="flex items-center gap-1">
                                                <Calendar size={11} />
                                                {formatDatetime(item.created_at)}
                                            </span>
                                        </div>

                                        {/* Pending duration */}
                                        <div className="mt-2">
                                            <PendingDurationBadge item={item} />
                                        </div>
                                    </div>

                                    {/* Arrow indicator */}
                                    <div className="shrink-0 self-center text-gray-400">
                                        <ArrowUp size={16} className="rotate-90" />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}

                {/* Mobile Bottom Bar - Quick Actions */}
                {!loading && paginatedTickets.length > 0 && (
                    <div className="sticky bottom-0 p-3 bg-white border-t border-gray-200 shadow-lg">
                        <div className="flex items-center justify-between">
                            <span className="text-xs text-gray-500">
                                หน้า {currentPage} จาก {totalPages}
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    disabled={currentPage === 1}
                                    onClick={(e) => { e.stopPropagation(); setCurrentPage(currentPage - 1); }}
                                    className="px-4 py-2 text-sm font-medium rounded-lg bg-gray-100 text-gray-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    ก่อนหน้า
                                </button>
                                <button
                                    disabled={currentPage >= totalPages}
                                    onClick={(e) => { e.stopPropagation(); setCurrentPage(currentPage + 1); }}
                                    className="px-4 py-2 text-sm font-medium rounded-lg bg-brand-600 text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    ถัดไป
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>

            {/* Desktop Table */}
            <div className="hidden lg:block">
                <table className="w-full">
                    <thead className="bg-gray-100">
                        <tr>
                            <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700 w-[45%]">
                                <div className="flex gap-1 bg-gray-200 rounded-lg p-1 w-fit">
                                    <span>หัวข้อคำร้อง</span>
                                </div>
                            </th>
                            {activeTab !== "suv" ? <th className="px-4 py-4 text-left text-sm font-semibold text-gray-700 w-[15%]">สถานะ</th>
                                : <th className="px-4 py-4 text-left text-sm font-semibold text-gray-700 w-[15%]">คะแนน</th>}
                            {activeTab == "suv" && (<th className="px-4 py-4 text-left text-sm font-semibold text-gray-700 w-[15%]">หมายเหตุ</th>
                            )}
                            <th className="px-4 py-4 text-left text-sm font-semibold text-gray-700 w-[20%]">
                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <button
                                            className="flex items-center gap-1 cursor-pointer hover:text-brand-600 transition-colors outline-none"
                                            title="ตัวเลือกการเรียงลำดับ"
                                        >
                                            <span>วันที่สร้าง</span>
                                            {sortField === 'date' ? (
                                                sortOrder === 'desc' ? (
                                                    <ArrowDown size={12} className="text-brand-600" />
                                                ) : (
                                                    <ArrowUp size={12} className="text-brand-600" />
                                                )
                                            ) : sortOrder === 'desc' ? (
                                                <ArrowDown size={12} className="text-brand-600" />
                                            ) : (
                                                <ArrowUp size={12} className="text-brand-600" />
                                            )}
                                        </button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="start" className="w-64">
                                        {SORT_MENU_OPTIONS.map((opt) => {
                                            const isActive = sortField === opt.field && sortOrder === opt.order;
                                            return (
                                                <DropdownMenuItem
                                                    key={opt.label}
                                                    onSelect={() => { setSortField(opt.field); setSortOrder(opt.order); setCurrentPage(1); }}
                                                    className={isActive ? 'text-brand-600 font-medium' : ''}
                                                >
                                                    {opt.order === 'desc' ? <ArrowDown size={14} /> : <ArrowUp size={14} />}
                                                    <span className="flex-1">{opt.label}</span>
                                                    {isActive && <Check size={14} className="text-brand-600" />}
                                                </DropdownMenuItem>
                                            );
                                        })}
                                    </DropdownMenuContent>
                                </DropdownMenu>
                            </th>
                            <th className="px-4 py-4 text-center text-sm font-semibold text-gray-700 w-[15%]">จัดการ</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                        {loading ? (
                            Array.from({ length: 5 }).map((_, i) => <LoadingRow key={i} />)
                        ) : paginatedTickets.length === 0 ? (
                            <EmptyState colSpan={4} />
                        ) : (
                            paginatedTickets.map((item, index) => (
                                <tr key={`${item.submission_id || item.form_id || 'row'}-${index}`} className="hover:bg-gray-50 transition-colors">
                                    <td className="px-6 py-4">
                                        <div className="flex items-center gap-4">
                                            <UserAvatar email={item.email} imageUrl={item.image_url} name={`${item.firstname ?? ''} ${item.lastname ?? ''}`} />
                                            <div className="min-w-0">
                                                <p className="font-semibold text-gray-800 truncate">
                                                    [{item.form_code}] {item.form_name}
                                                    <ApprovalBadge status={item.status_approve} />
                                                </p>
                                                <p className="text-xs text-brand-600 font-medium">{item.form_id}</p>
                                                <div className="text-xs text-gray-500 flex items-center gap-1 mt-0.5">
                                                    <User size={11} /> <span className="font-bold">{item.created_by}</span> {item.firstname} {item.lastname} ฝ่าย: {item.department_name_th}
                                                    {(item.form_code === "FORM-MNT-IT-002_DELETE" || item.form_code === "FORM-MNT-IT-002_ADD") && item.values && (
                                                        <span className="relative group inline-flex items-center ml-2">
                                                            {item.form_code === "FORM-MNT-IT-002_ADD"
                                                                ? <UserPlus size={13} className="text-emerald-700" />
                                                                : <UserMinus size={13} className="text-red-500" />
                                                            }
                                                            <span className={`font-bold ml-1 ${item.form_code === "FORM-MNT-IT-002_ADD" ? "text-emerald-700" : "text-red-500"}`}>
                                                                {item.values.find(v => v.question_label === "ชื่อ - นามสกุล (TH)")?.value_text}
                                                            </span>
                                                            <div className="absolute left-0 bottom-full mb-1 z-9999 hidden group-hover:block bg-gray-800 text-white text-xs rounded-lg shadow-lg p-3 min-w-56 whitespace-nowrap">
                                                                <p className={`font-semibold mb-1.5 flex items-center gap-1 ${item.form_code === "FORM-MNT-IT-002_ADD" ? "text-emerald-300" : "text-red-300"}`}>
                                                                    {item.form_code === "FORM-MNT-IT-002_ADD"
                                                                        ? <><UserPlus size={12} /> รายละเอียดผู้เพิ่ม</>
                                                                        : <><UserMinus size={12} /> รายละเอียดผู้ออก</>
                                                                    }
                                                                </p>
                                                                {item.values?.length > 0 ? item.values.map((v, i) => (
                                                                    <p key={i} className="py-0.5 border-b border-gray-700 last:border-0">
                                                                        <span className="text-gray-400">{v.question_label}:</span>{' '}
                                                                        <span className="text-white font-medium">{v.value_text || v.value_number || v.value_date || (v.value_boolean != null ? (v.value_boolean ? 'Yes' : 'No') : '-')}</span>
                                                                    </p>
                                                                )) : <p className="text-gray-400">ไม่มีข้อมูล</p>}
                                                            </div>
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    {activeTab !== "suv" ? (
                                        <td className="px-4 py-4">
                                            <StatusBadge status={item.status} formCode={item.form_code} />
                                        </td>
                                    ) : (
                                        <td className="px-4 py-4">
                                            <span className="text-sm font-medium text-gray-800">
                                                {item.point ? `${item.point} / 5` : 'ยังไม่ให้คะแนน'}
                                            </span>
                                        </td>
                                    )}
                                    {activeTab === "suv" && (
                                        <td className="px-4 py-4">
                                            <span className="text-sm text-gray-600">
                                                {item.comment || '-'}
                                            </span>
                                        </td>
                                    )}
                                    <td className="px-4 py-4">
                                        <span className="text-sm text-gray-600 flex items-center gap-2">
                                            <Calendar size={14} className="text-gray-400" />
                                            {activeTab == "suv" ? formatDatetime(item.survey_at) : formatDatetime(item.created_at)} <PendingDurationBadge item={item} />
                                        </span>
                                    </td>
                                    <td className="px-4 py-4">
                                        <div className="flex justify-center gap-2">
                                            <button
                                                onClick={() => onViewTicket(item)}
                                                className="cursor-pointer bg-blue-500 hover:bg-blue-600 text-white p-2.5 rounded-lg transition-colors"
                                                title="ดูรายละเอียด"
                                            >
                                                <Eye size={16} />
                                            </button>
                                            {/* {item.status === "Done" && (
                                            <a
                                                href={`https://menait-service.vercel.app/survey-it/${item.form_id}`}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="cursor-pointer p-2.5 rounded-lg bg-yellow-500 text-white hover:bg-yellow-600 shadow-sm hover:shadow-md transition-all duration-200 hover:scale-105 group"
                                                title="ให้คะแนนประเมิน"
                                            >
                                                <Star size={16} className="fill-white text-white group-hover:animate-pulse" />
                                            </a>
                                          )} */}
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Bottom Pagination */}
            <div className="flex justify-end p-4 border-t border-gray-100">
                <PaginationControls
                    currentPage={currentPage}
                    totalPages={totalPages}
                    onPageChange={setCurrentPage}
                />
            </div>

            {/* Survey status quick-view dialog */}
            <SurveyStatusDialog
                open={showSurveyDialog}
                onClose={() => setShowSurveyDialog(false)}
                tab={surveyDialogTab}
                onTabChange={handleSurveyDialogTabChange}
                onRefresh={fetchEvaluatedSurveys}
                role={role}
                loading={surveyDialogLoading}
                pending={surveyPendingList}
                evaluated={surveyDialogEvaluated}
            />
        </section>
    );
}

// ===================== SURVEY STATUS DIALOG =====================
const SurveyStatusDialog = ({
    open,
    onClose,
    tab,
    onTabChange,
    onRefresh,
    loading,
    pending,
    evaluated,
    role
}: {
    open: boolean;
    onClose: () => void;
    tab: 'pending' | 'evaluated';
    onTabChange: (t: 'pending' | 'evaluated') => void;
    onRefresh: () => void;
    loading: boolean;
    pending: Ticket[];
    evaluated: Ticket[];
    role?: string | null | undefined;
}) => {
    const [search, setSearch] = useState('');
    const [showTopUsers, setShowTopUsers] = useState(false);

    // Reset search when switching tabs
    useEffect(() => {
        setSearch('');
    }, [tab]);

    const list = tab === 'pending' ? pending : evaluated;
    // console.log('list : ',list);
    const filteredList = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return list;
        return list.filter(item =>
            item.form_name?.toLowerCase().includes(q) ||
            item.form_code?.toLowerCase().includes(q) ||
            item.form_id?.toLowerCase().includes(q) ||
            item.firstname?.toLowerCase().includes(q) ||
            item.lastname?.toLowerCase().includes(q)
        );
    }, [list, search]);

    // Top 5 users with the most pending (unevaluated) items, plus each of their cases for per-case links
    const topPendingUsers = useMemo(() => {
        const map = new Map<string, { count: number; email: string; items: { form_id: string; form_name: string }[] }>();
        pending.forEach(item => {
            const name = `${item.firstname ?? ''} ${item.lastname ?? ''}`.trim() || (item.email ?? '-');
            const existing = map.get(name);
            map.set(name, {
                count: (existing?.count ?? 0) + 1,
                email: existing?.email || item.email || '',
                items: [...(existing?.items ?? []), { form_id: item.form_id, form_name: item.form_name }],
            });
        });
        return Array.from(map, ([name, v]) => ({ name, count: v.count, email: v.email, items: v.items }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 5);
    }, [pending]);

    // Open Gmail compose (as the logged-in user) with a follow-up template listing each person's cases
    // and a direct evaluation link per case, TO = Top 5 pending users
    const handleSendFollowUpEmail = () => {
        const usersWithEmail = topPendingUsers.filter(u => u.email);
        if (usersWithEmail.length === 0) return;

        const emails = Array.from(new Set(usersWithEmail.map(u => u.email)));
        const subject = 'ติดตามการประเมินความพึงพอใจ - แบบฟอร์ม IT Support';
        const surveyUrl = (formId: string) => `https://menait-service.vercel.app/survey-it/${formId}`;

        const bodyLines = [
            'เรียนผู้ใช้งานทุกท่าน',
            '',
            'ระบบพบว่าท่านมีคำร้องที่ดำเนินการเสร็จสิ้นแล้ว แต่ยังไม่ได้ทำแบบประเมินความพึงพอใจ ดังรายการต่อไปนี้',
            'รบกวนขอความร่วมมือคลิกลิงก์ของแต่ละคำร้องเพื่อเข้าไปทำแบบประเมิน',
            '',
        ];
        usersWithEmail.forEach(u => {
            bodyLines.push(`${u.name}`);
            u.items.forEach(item => {
                bodyLines.push(`  - ${surveyUrl(item.form_id)}`);
            });
            bodyLines.push('');
        });
        bodyLines.push('ขอบคุณสำหรับความร่วมมือค่ะ', 'ทีม IT Support');

        const body = bodyLines.join('\n');
        const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(emails.join(','))}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

        window.open(gmailUrl, '_blank', 'noopener,noreferrer');
    };

    const total = pending.length + evaluated.length;
    const evaluatedPct = total > 0 ? Math.round((evaluated.length / total) * 100) : 0;

    const handleNavigate = (formId: string) => {
        window.open(`/survey-it/${formId}`, '_blank', 'noopener,noreferrer');
    };

    const emptyState = tab === 'pending'
        ? { Icon: CheckCircle, bg: 'bg-emerald-50', color: 'text-emerald-500', title: 'ประเมินครบทุกรายการแล้ว', sub: 'ขอบคุณสำหรับความร่วมมือ' }
        : { Icon: Star, bg: 'bg-gray-100', color: 'text-gray-300', title: 'ยังไม่มีการประเมิน', sub: 'รายการที่ประเมินแล้วจะแสดงที่นี่' };

    return (
        <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
            <DialogContent className="sm:max-w-2xl p-0 flex flex-col max-h-[90vh] gap-0 overflow-hidden">
                {/* Header with gradient */}
                <DialogHeader className="bg-linear-to-r from-brand-600 to-brand-500 p-5 sm:p-6 shrink-0 text-white">
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className="w-11 h-11 rounded-xl bg-white/15 backdrop-blur-sm flex items-center justify-center shrink-0">
                                <ClipboardCheck size={22} className="text-white" />
                            </div>
                            <div>
                                <DialogTitle className="text-white text-lg font-bold">
                                    สถานะแบบประเมิน
                                </DialogTitle>
                                <DialogDescription className="text-white/80 text-xs mt-0.5">
                                    ติดตามและทำแบบประเมินคำร้องที่เสร็จสมบูรณ์
                                </DialogDescription>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            {role == 'a' && (
                                <button
                                    onClick={() => setShowTopUsers(v => !v)}
                                    disabled={pending.length === 0}
                                    className={`relative shrink-0 w-9 h-9 rounded-lg flex items-center justify-center transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${showTopUsers ? 'bg-white text-brand-600' : 'bg-white/15 hover:bg-white/25 text-white'}`}
                                    title="ดู Top 5 ผู้ใช้ที่ยังไม่ประเมินมากที่สุด"
                                    aria-label="Top 5 ผู้ใช้ที่ยังไม่ประเมิน"
                                    aria-pressed={showTopUsers}
                                >
                                    <Trophy size={16} />
                                    {pending.length > 0 && (
                                        <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-amber-400 text-[9px] font-bold text-amber-900 flex items-center justify-center">
                                            5
                                        </span>
                                    )}
                                </button>
                            )}
                            <button
                                onClick={onRefresh}
                                disabled={loading}
                                className="shrink-0 w-9 h-9 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors disabled:opacity-50 cursor-pointer"
                                title="รีเฟรชข้อมูล"
                                aria-label="รีเฟรช"
                            >
                                <Loader2 size={16} className={loading ? 'animate-spin' : 'hidden'} />
                                {!loading && <RefreshCcw size={16} className="rotate-45" />}
                            </button>
                        </div>
                    </div>

                    {/* Progress bar */}
                    {total > 0 && (
                        <div className="mt-4">
                            <div className="flex items-center justify-between text-xs text-white/90 mb-1.5">
                                <span>ความคืบหน้าการประเมิน</span>
                                <span className="font-semibold">{evaluated.length} / {total} ({evaluatedPct}%)</span>
                            </div>
                            <div className="h-1.5 bg-white/20 rounded-full overflow-hidden">
                                <div
                                    className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                                    style={{ width: `${evaluatedPct}%` }}
                                />
                            </div>
                        </div>
                    )}
                </DialogHeader>

                {/* Top 5 pending users panel */}
                {showTopUsers && (
                    <div className="px-4 sm:px-6 pt-4 pb-3 border-b bg-linear-to-b from-amber-50/60 to-white shrink-0">
                        {/* Message-box header */}
                        <div className="flex items-start gap-2.5 p-2.5 mb-3 rounded-lg bg-amber-100/70 border border-amber-200">
                            <Trophy size={16} className="text-amber-600 mt-0.5 shrink-0" />
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-amber-900 leading-tight">
                                    Top 5 ผู้ที่ยังไม่ประเมินมากสุด
                                </p>
                                <p className="text-[11px] text-amber-700/80 mt-0.5">
                                    มีผู้ใช้ {topPendingUsers.length} ราย · รวม {pending.length} รายการคงค้าง
                                </p>
                            </div>
                            <button
                                onClick={handleSendFollowUpEmail}
                                disabled={topPendingUsers.every(u => !u.email)}
                                className="shrink-0 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-amber-600 text-white hover:bg-amber-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                title="ส่งอีเมลติดตามให้ Top 5 ผ่าน Gmail ของคุณ"
                            >
                                <Mail size={14} />
                                <span className="hidden sm:inline">ส่งอีเมลติดตาม</span>
                            </button>
                            <button
                                onClick={() => setShowTopUsers(false)}
                                className="text-amber-700/70 hover:text-amber-900 cursor-pointer shrink-0"
                                aria-label="ปิด"
                            >
                                <X size={14} />
                            </button>
                        </div>
                        {topPendingUsers.length === 0 ? (
                            <div className="text-center py-4 text-xs text-gray-500">
                                ไม่มีรายการที่ยังไม่ประเมิน
                            </div>
                        ) : (
                            <ol className="space-y-1.5">
                                {topPendingUsers.map((u, idx) => {
                                    const rankStyle = idx === 0 ? 'bg-amber-400 text-amber-900'
                                        : idx === 1 ? 'bg-gray-300 text-gray-800'
                                            : idx === 2 ? 'bg-orange-300 text-orange-900'
                                                : 'bg-gray-100 text-gray-600';
                                    const max = topPendingUsers[0].count;
                                    const pct = Math.max(8, Math.round((u.count / max) * 100));
                                    return (
                                        <li key={`${u.name}-${idx}`} className="flex items-center gap-2.5 bg-white border border-gray-200 rounded-lg px-2.5 py-1.5">
                                            <span className={`shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold ${rankStyle}`}>
                                                {idx + 1}
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-sm font-medium text-gray-800 truncate">{u.name}</span>
                                                    <span className="shrink-0 text-[11px] font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full">
                                                        {u.count} รายการ
                                                    </span>
                                                </div>
                                                <div className="mt-1 h-1 bg-gray-100 rounded-full overflow-hidden">
                                                    <div
                                                        className="h-full bg-linear-to-r from-rose-400 to-amber-400 rounded-full transition-all"
                                                        style={{ width: `${pct}%` }}
                                                    />
                                                </div>
                                            </div>
                                        </li>
                                    );
                                })}
                            </ol>
                        )}
                    </div>
                )}

                {/* Segmented tab control */}
                <div className="px-4 sm:px-6 pt-4 pb-3 border-b bg-white shrink-0">
                    <div className="flex gap-1 p-1 bg-gray-100 rounded-xl">
                        <button
                            onClick={() => onTabChange('pending')}
                            className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all cursor-pointer ${tab === 'pending'
                                ? 'bg-white text-brand-600 shadow-sm'
                                : 'text-gray-600 hover:text-gray-800'
                                }`}
                        >
                            <Clock size={14} />
                            ยังไม่ประเมิน
                            <span className={`text-xs font-bold rounded-full px-2 py-0.5 ${tab === 'pending' ? 'bg-rose-100 text-rose-700' : 'bg-gray-200 text-gray-600'
                                }`}>
                                {pending.length}
                            </span>
                        </button>
                        <button
                            onClick={() => onTabChange('evaluated')}
                            className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all cursor-pointer ${tab === 'evaluated'
                                ? 'bg-white text-brand-600 shadow-sm'
                                : 'text-gray-600 hover:text-gray-800'
                                }`}
                        >
                            <CheckCircle size={14} />
                            ประเมินแล้ว
                            <span className={`text-xs font-bold rounded-full px-2 py-0.5 ${tab === 'evaluated' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-200 text-gray-600'
                                }`}>
                                {evaluated.length}
                            </span>
                        </button>
                    </div>

                    {/* Search */}
                    {list.length > 0 && (
                        <div className="relative mt-3">
                            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="ค้นหารหัสคำร้อง, ชื่อแบบฟอร์ม, ผู้สร้าง..."
                                className="w-full pl-9 pr-9 py-2 text-sm bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:bg-white focus:border-brand-600/40 focus:ring-2 focus:ring-brand-600/10 transition-all"
                            />
                            {search && (
                                <button
                                    onClick={() => setSearch('')}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                                    aria-label="ล้างการค้นหา"
                                >
                                    <X size={14} />
                                </button>
                            )}
                        </div>
                    )}
                </div>

                {/* List */}
                <div className="flex-1 overflow-y-auto bg-gray-50/50 p-3 sm:p-4">
                    {loading ? (
                        <div className="space-y-2">
                            {Array.from({ length: 3 }).map((_, i) => (
                                <div key={i} className="bg-white border border-gray-200 rounded-xl p-3 animate-pulse">
                                    <div className="h-4 bg-gray-200 rounded w-2/3 mb-2" />
                                    <div className="h-3 bg-gray-200 rounded w-1/3 mb-3" />
                                    <div className="flex gap-2">
                                        <div className="h-3 bg-gray-200 rounded w-20" />
                                        <div className="h-3 bg-gray-200 rounded w-24" />
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : filteredList.length === 0 ? (
                        <div className="text-center py-14 text-gray-500">
                            <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-3 ${emptyState.bg}`}>
                                <emptyState.Icon size={32} className={emptyState.color} />
                            </div>
                            <p className="text-sm font-medium text-gray-700">
                                {search ? 'ไม่พบรายการที่ค้นหา' : emptyState.title}
                            </p>
                            <p className="text-xs text-gray-400 mt-1">
                                {search ? 'ลองเปลี่ยนคำค้นหา' : emptyState.sub}
                            </p>
                        </div>
                    ) : (
                        <ul className="space-y-2">
                            {filteredList.map((item) => (
                                <li
                                    key={item.form_id}
                                    className={`group bg-white border rounded-xl p-3 transition-all ${tab === 'pending'
                                        ? 'border-gray-200 hover:border-brand-600 hover:shadow-md'
                                        : 'border-gray-200 hover:border-emerald-300'
                                        }`}
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-2 mb-1">
                                                <span className="text-[10px] font-bold uppercase tracking-wider text-brand-600 bg-brand-600/10 px-1.5 py-0.5 rounded">
                                                    {item.form_code}
                                                </span>
                                                {tab === 'evaluated' && item.point != null && (
                                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                                                        <Star size={10} className="fill-amber-400 text-amber-400" />
                                                        {item.point}/5
                                                    </span>
                                                )}
                                            </div>
                                            <p className="font-semibold text-gray-800 text-sm leading-snug line-clamp-2">
                                                {item.form_name}
                                            </p>
                                            <p className="text-[11px] text-gray-400 font-mono mt-1">{item.form_id}</p>
                                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-gray-500">
                                                <span className="flex items-center gap-1">
                                                    <User size={11} />
                                                    {item.firstname} {item.lastname}
                                                </span>
                                                <span className="flex items-center gap-1">
                                                    <Calendar size={11} />
                                                    {formatDatetime(tab === 'evaluated' ? item.survey_at : item.created_at)}
                                                </span>
                                            </div>
                                            {tab === 'evaluated' && item.comment && (
                                                <div className="mt-2 px-2.5 py-1.5 bg-gray-50 border-l-2 border-gray-300 rounded-r text-xs text-gray-600 italic line-clamp-2">
                                                    “{item.comment}”
                                                </div>
                                            )}
                                        </div>
                                        {tab === 'pending' && (
                                            <button
                                                onClick={() => handleNavigate(item.form_id)}
                                                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-linear-to-r from-brand-600 to-brand-500 text-white text-xs font-semibold shadow-sm hover:shadow-md hover:scale-[1.03] transition-all cursor-pointer self-start"
                                                title="เปิดหน้าประเมินในแท็บใหม่"
                                            >
                                                <Star size={12} className="fill-yellow-300 text-yellow-300" />
                                                ประเมิน
                                                <ExternalLink size={11} className="opacity-70" />
                                            </button>
                                        )}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                {/* Footer summary */}
                <div className="px-4 sm:px-6 py-3 border-t bg-white shrink-0 flex items-center justify-between text-xs text-gray-500">
                    <span>
                        แสดง <span className="font-semibold text-gray-700">{filteredList.length}</span>
                        {search && list.length !== filteredList.length && (
                            <> จาก <span className="font-semibold text-gray-700">{list.length}</span></>
                        )} รายการ
                    </span>
                    <button
                        onClick={onClose}
                        className="px-3 py-1.5 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer font-medium"
                    >
                        ปิด
                    </button>
                </div>
            </DialogContent>
        </Dialog>
    );
};

// ===================== VIEWER COMPONENT =====================
export const Viewer = ({
    ticket,
    selectTicketBack,
    isOpen,
    onClose,
    onApprove,
    onReject,
    onStatusChange,
    onFormDataUpdate,
    role,
    mode = 'sheet'
}: {
    ticket: Ticket | null;
    selectTicketBack: any | null;
    isOpen: boolean;
    onClose: () => void;
    onApprove: (ticket: Ticket, remark: string) => void;
    onReject: (ticket: Ticket, remark: string) => void;
    onStatusChange?: (ticket: Ticket, newStatus: string) => void;
    onFormDataUpdate?: (ticket: Ticket) => void;
    role?: string | null;
    mode?: 'sheet' | 'dialog';
}) => {
    const { user: sessionUser } = useSessionContext();
    const [isEditing, setIsEditing] = useState(false);
    const [formStructure, setFormStructure] = useState<formSetup | null>(null);
    const [formlog, setFormLog] = useState<formSubmitLog[]>([]);
    const [formValues, setFormValues] = useState<Record<string, any>>({});
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [isLoadingForm, setIsLoadingForm] = useState(false);
    const [showApproveDialog, setShowApproveDialog] = useState(false);
    const [showRejectDialog, setShowRejectDialog] = useState(false);
    const [showStatusChangeDialog, setShowStatusChangeDialog] = useState(false);
    const [pendingStatusChange, setPendingStatusChange] = useState<string | null>(null);
    const [imageUrls, setImageUrls] = useState<string[]>([]);
    const [remark, setRemark] = useState('');
    const [displayBtnNote, setDisplayBtnNote] = useState(false);
    const [adminComment, setAdminComment] = useState('');
    const [loadBtn, setLoadBtn] = useState(false);
    const [copied, setCopied] = useState(false);
    const selectTicketBackRef = useRef(selectTicketBack);
    const router = useRouter();
    selectTicketBackRef.current = selectTicketBack;

    const handleInputChange = useCallback((name: string, value: any) => {
        setFormValues(prev => ({ ...prev, [name]: value }));
        setErrors(prev => {
            if (!prev[name]) return prev;
            const newErrors = { ...prev };
            delete newErrors[name];
            return newErrors;
        });
    }, []);

    // History only needs form_id — start it as soon as the viewer opens
    useEffect(() => {
        if (!isOpen || !ticket) return;
        setIsLoadingForm(true);
        handleHistory();
    }, [isOpen, ticket?.form_id]);

    // The form structure needs form_version from the detail record. Right after a
    // row click selectTicketBack may still be the previously opened ticket, so wait
    // until it belongs to this one.
    useEffect(() => {
        if (!isOpen || !ticket || formStructure || selectTicketBack?.form_id !== ticket.form_id) return;
        handlePullForm();
    }, [isOpen, ticket?.form_id, selectTicketBack?.form_id, selectTicketBack?.form_version]);

    useEffect(() => {
        // GET IMAGE S3 URL
        if (!isOpen || ticket?.form_code !== "ISSUE_IT" || !ticket?.form_id) return;
        const fetchImageUrls = async () => {
            const res = await fetch(`/api/uploads3?form_id=${ticket?.form_id}`);
            const data = await res.json();
            if (!res.ok) {
                console.error('Error fetching image URLs:', data?.error || 'Unknown error');
                return;
            }
            if (data.files) {
                setImageUrls(data.files.map((file: any) => file.url));
            }
        }
        fetchImageUrls();
    }, [isOpen, ticket?.form_id, ticket?.form_code]);

    // Prefill form values เมื่อ selectTicketBack.values มาถึงหลัง formStructure โหลดเสร็จแล้ว
    useEffect(() => {
        if (!isOpen || !formStructure?.questions || !selectTicketBack?.values) return;
        if (selectTicketBack.form_id !== ticket?.form_id) return; // stale record of the previous ticket
        if (Object.keys(formValues).length > 0) return; // already prefilled
        const initialValues = prefillFormValues(formStructure.questions, selectTicketBack.values);
        setFormValues(initialValues);
    }, [isOpen, selectTicketBack?.values, formStructure]);

    useEffect(() => {
        if (!isOpen) return;
        setAdminComment(selectTicketBack?.admin_comment || '');
        setDisplayBtnNote(false);
    }, [isOpen, selectTicketBack?.admin_comment]);

    useEffect(() => {
        if (!isOpen) {
            setIsEditing(false);
            setFormStructure(null);
            setFormValues({});
            setErrors({});
            setImageUrls([]);
        }
    }, [isOpen]);

    const handleStartEdit = () => {
        setIsEditing(true);
    };

    const handleCancelEdit = () => {
        setIsEditing(false);
        const currentBack = selectTicketBackRef.current;
        if (formStructure?.questions && currentBack?.values) {
            const initialValues = prefillFormValues(formStructure.questions, currentBack.values);
            setFormValues(initialValues);
        }
        setErrors({});
    };

    const handleHistory = async () => {
        if (!ticket) return;
        const response = await fetch(`/api/formsubmit-log?form_id=${ticket.form_id}`, {
            method: "GET",
        });
        const data = await response.json();
        if (response.ok && data) {
            // console.log('Form submit log:', data);
            setFormLog(data as formSubmitLog[]);
        } else {
            console.error('Error fetching form submit log:', data?.error || 'Unknown error');
        }
    }

    const handlePullForm = async () => {
        if (!ticket) return;
        setIsLoadingForm(true);
        try {
            const currentBack = selectTicketBackRef.current;
            const version = currentBack?.form_version;
            const versionQS = version !== undefined && version !== null ? `&version=${encodeURIComponent(String(version))}` : '';
            const response = await fetch(`/api/formsubmit?path=${encodeURIComponent(ticket.form_code)}${versionQS}`, {
                method: "GET",
            });
            const data = await response.json();
            if (response.ok && data) {
                const form = data as formSetup;
                setFormStructure(form);

                const latestBack = selectTicketBackRef.current;
                if (latestBack?.values && form.questions) {
                    const initialValues = prefillFormValues(form.questions, latestBack.values);
                    setFormValues(initialValues);
                }
            } else {
                console.error('Error fetching form structure:', data?.error || 'Unknown error');
            }
        } catch (error) {
            console.error('Error fetching form:', error);
        } finally {
            setIsLoadingForm(false);
        }
    };


    const handleSubmitEdit = async () => {
        try {
            if (!formStructure?.questions || !ticket) return;

            const values = buildSubmitValues(formStructure.questions, formValues);

            const user = sessionUser ?? {};

            const result = {
                updated_by: (user as any).employee_id || (user as any).email || 'unknown',
                values: values
            };
            // console.log('json result to submit:', JSON.stringify(result));
            const res = await fetch(`/api/formsubmit?form_id=${ticket.form_id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(result),
            });
            const data = await res.json();
            if (!res.ok) {
                showSwal({
                    icon: 'error',
                    title: 'เกิดข้อผิดพลาดในการอัปเดตแบบฟอร์ม',
                    text: data?.error || 'Unknown error',
                });
                return;
            }
            handleCancelEdit();
            showSwal({
                icon: 'success',
                title: 'อัปเดตข้อมูลสำเร็จ',
                timer: 1500,
                showConfirmButton: false,
            });

            if (onFormDataUpdate && ticket) {
                onFormDataUpdate(ticket);
            }
        } catch (error) {
            console.error('Error submitting edited form:', error);
            showSwal({
                icon: 'error',
                title: 'เกิดข้อผิดพลาดในการส่งข้อมูลที่แก้ไข',
                text: 'โปรดลองอีกครั้งภายหลัง',
            });
        }
    };

    const handleChangeNote = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        const newValue = e.target.value;
        setAdminComment(newValue);
        setDisplayBtnNote(newValue.trim().length > 0);
    }

    const handleSubmitNote = async () => {
        try {
            setLoadBtn(true);
            if (!ticket) return;
            const res = await fetch(`/api/admincomment`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    form_id: ticket.form_id,
                    admin_comment: adminComment,
                }),
            });
            const data = await res.json();
            if (!res.ok) {
                showSwal({
                    icon: 'error',
                    title: 'เกิดข้อผิดพลาดในการอัปเดตหมายเหตุ',
                    text: data?.error || 'Unknown error',
                });
                setLoadBtn(false);
                return;
            }
            showSwal({
                icon: 'success',
                title: 'อัปเดตสำเร็จ',
                timer: 1500,
                showConfirmButton: false,
            });
            setDisplayBtnNote(false);
            setLoadBtn(false);
        } catch (error) {
            console.error('Error submitting note:', error);
            showSwal({
                icon: 'error',
                title: 'เกิดข้อผิดพลาดในการส่งหมายเหตุ',
                text: 'โปรดลองอีกครั้งภายหลัง',
            });
            setLoadBtn(false);
        }
    };

    const handleConfirmApprove = () => {
        if (!ticket) return;
        onApprove(ticket, remark);
        setShowApproveDialog(false);
        setRemark('');
        onClose();
    };

    const handleConfirmReject = () => {
        if (!ticket) return;
        onReject(ticket, remark);
        setShowRejectDialog(false);
        setRemark('');
        onClose();
    };

    const handleStatusChange = (newStatus: string) => {
        setPendingStatusChange(newStatus);
        setShowStatusChangeDialog(true);
    };

    const handleConfirmStatusChange = async () => {
        if (!ticket || !pendingStatusChange) return;

        try {
            const response = await fetch('/api/status', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    form_id: ticket.form_id,
                    new_status: pendingStatusChange,
                    employee_id: sessionUser?.employee_id ?? 'unknown',
                }),
            });
            if (!response.ok) {
                const errorData = await response.json();
                alert(`Error updating status: ${errorData?.error || 'Unknown error'}`);
            } else {
                onStatusChange?.(ticket, pendingStatusChange);
                onClose();
                showSwal({
                    icon: 'success',
                    title: 'อัปเดตสถานะสำเร็จ',
                    timer: 1500,
                    showConfirmButton: false,
                });
            }
        } catch (error) {
            console.error('Error updating status:', error);
        } finally {
            setShowStatusChangeDialog(false);
            setPendingStatusChange(null);
        }
    };

    const handleCoply = () => {
        //   Clipboard copy form values as tab-separated text for Google Sheets / Excel
        if (!formStructure?.questions || !selectTicketBack?.values) return;
        const lines = formStructure.questions.map(q => {
            const val = formValues[q.name];
            let display = '';
            if (val === null || val === undefined || val === '') {
                display = '-';
            } else if (Array.isArray(val)) {
                display = val.join(', ');
            } else {
                display = String(val);
            }
            return `${q.label}\t${display}`;
        });
        navigator.clipboard.writeText(lines.join('\n'));
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    }


    const isDialog = mode === 'dialog';

    const handleExportPdf = () => {
        if (!ticket) return;
        const opened = openTicketReport({
            ticket,
            detail: selectTicketBack,
            questions: formStructure?.questions ?? [],
            formValues,
            logs: formlog,
            imageUrls,
            adminComment,
            needApproval: formStructure?.need_approval,
        });
        if (!opened) showSwal({ icon: 'warning', title: 'เบราว์เซอร์บล็อกหน้าต่างใหม่', text: 'กรุณาอนุญาต Pop-up สำหรับเว็บไซต์นี้ แล้วลองอีกครั้ง' });
    };

    const headerActions = (
        <div className="flex items-center gap-2 mr-5 shrink-0">
            {/* Button Survey-it */}
            {ticket?.status == "Done" && (
                <a
                    href={`https://menait-service.vercel.app/survey-it/${ticket?.form_id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-2 py-2.5 rounded-xl bg-linear-to-r from-brand-600 to-brand-500 text-white text-sm font-semibold shadow-md hover:shadow-lg hover:from-brand-700 hover:to-brand-600 transition-all duration-300 hover:scale-[1.02] shrink-0 group"
                >
                    <Star size={16} className="fill-yellow-300 text-yellow-300 group-hover:animate-pulse" />
                    <span className="hidden sm:inline">ให้คะแนนประเมิน</span>
                    <ExternalLink size={14} className="opacity-60 group-hover:opacity-100 transition-opacity" />
                </a>
            )}
            {/* Export PDF report */}
            {ticket?.status == "Done" && (
                <button
                    type="button"
                    onClick={handleExportPdf}
                    disabled={!ticket || isLoadingForm || !formStructure}
                    title="ส่งออกรายงานคำร้อง (PDF)"
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-700 text-sm font-semibold hover:bg-gray-50 hover:border-brand-600/50 hover:text-brand-700 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                >
                    {isLoadingForm ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}
                    PDF
                </button>
            )}
        </div>
    );


    const viewerContent = (
        <>
            {/* Content - Scrollable */}
            <div className={`flex-1 overflow-y-auto p-4 sm:p-6 ${isDialog ? 'h-full' : ''}`}>
                {ticket && (
                    <div className="space-y-5">
                        {/* Ticket Info */}
                        <div className="bg-gray-50 rounded-xl p-4 space-y-3">
                            {[
                                { label: 'รหัสแบบฟอร์ม', value: ticket.form_code, color: '#1c6ef2' },
                                { label: 'รหัสคำร้อง', value: ticket.form_id },
                                { label: 'ชื่อแบบฟอร์ม', value: ticket.form_name },
                                ...(selectTicketBack?.form_type !== 'Issue' ? [
                                    { label: 'ผู้อนุมัติ', value: `${ticket.action_by_firstname} ${ticket.action_by_lastname}` || '-' },
                                    { label: 'วันที่อนุมัติ', value: formatDatetime(ticket.action_at) || '-' },
                                    { label: 'สถานะอนุมัติ', value: selectTicketBack?.status_approve === "In Progress" ? "ยังไม่อนุมัติ" : selectTicketBack?.status_approve === "Approved" ? "อนุมัติแล้ว" : "ถูกปฏิเสธ", color: selectTicketBack?.status_approve === "Approved" ? '#16a34a' : selectTicketBack?.status_approve === "Rejected" ? '#dc2626' : '#6b7280' },
                                    { label: 'หมายเหตุการอนุมัติ', value: selectTicketBack?.remark || '-' },
                                ] : []),
                            ].map(({ label, value, color }) => (
                                <div key={label} className="flex items-center justify-between">
                                    <span className="text-sm text-gray-500">{label}</span>
                                    <span className="font-medium" style={{ color: color || '#1f2937' }}>{value}</span>
                                </div>
                            ))}
                            <div className="flex items-center justify-between">
                                <span className="text-sm text-gray-500">สถานะคำร้อง</span>
                                {role === 'a' ? (
                                    <SelectStatus
                                        status={ticket.status}
                                        doneLabel={doneLabelFor(ticket.form_code) ?? undefined}
                                        onChange={handleStatusChange}
                                    />
                                ) : (
                                    <StatusBadge status={ticket.status} formCode={ticket.form_code} />
                                )}
                            </div>
                        </div>

                        {/* Creator Info */}
                        <div className="bg-gray-50 rounded-xl p-4 space-y-3">
                            <h4 className="font-semibold text-gray-800 flex items-center gap-2">
                                <User size={18} /> ข้อมูลผู้สร้าง
                            </h4>
                            {[
                                { label: 'ผู้สร้าง', value: `${ticket.created_by} ${ticket.firstname} ${ticket.lastname}` },
                                { label: 'ฝ่าย', value: ticket.department_name_th },
                                { label: 'อีเมล', value: ticket.email },
                                { label: 'วันที่สร้าง', value: formatDatetime(ticket.created_at) },
                            ].map(({ label, value }) => (
                                <div key={label} className="flex items-center justify-between">
                                    <span className="text-sm text-gray-500">{label}</span>
                                    <span className="font-medium text-gray-800 text-sm">{value}</span>
                                </div>
                            ))}
                        </div>

                        {/* Form Data */}
                        {ticket && selectTicketBack && (
                            <div className="bg-gray-50 rounded-xl p-4 space-y-3">
                                <div className="flex justify-between items-center">
                                    <h4 className="font-semibold text-gray-800 flex items-center gap-2">
                                        <FileText size={18} /> ข้อมูลที่กรอก
                                    </h4>
                                    <div className="flex gap-2">
                                        <button
                                            onClick={handleCoply}
                                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-all duration-300 cursor-pointer ${copied
                                                ? 'bg-emerald-50 text-emerald-600 border-emerald-200'
                                                : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50 hover:border-gray-300'
                                                }`}
                                        >
                                            {copied ? (
                                                <ClipboardCheck size={14} className="text-emerald-500 animate-[scale_.3s_ease-in-out]" />
                                            ) : (
                                                <Copy size={14} />
                                            )}
                                            {copied ? 'คัดลอกแล้ว' : 'คัดลอก'}
                                        </button>

                                        {!isEditing && (ticket.status === 'In Progress' || role == 'a') && (
                                            <button
                                                onClick={handleStartEdit}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:border-gray-300 transition-all duration-200 cursor-pointer"
                                            >
                                                <Pencil size={14} />
                                                แก้ไข
                                            </button>
                                        )}
                                        {isEditing && (
                                            <>
                                                <Button
                                                    variant="secondary"
                                                    className="cursor-pointer"
                                                    onClick={handleCancelEdit}
                                                    size="sm"
                                                >
                                                    ยกเลิก
                                                </Button>
                                                <Button
                                                    variant="default"
                                                    className="cursor-pointer bg-emerald-600 hover:bg-emerald-700"
                                                    onClick={handleSubmitEdit}
                                                    size="sm"
                                                >
                                                    ยืนยัน
                                                </Button>
                                            </>
                                        )}
                                    </div>
                                </div>

                                {/* Show form - readonly by default, editable when isEditing */}
                                {isLoadingForm ? (
                                    <div className="flex items-center justify-center gap-2 text-gray-500">
                                        <Loader2 size={25} className="animate-spin" />
                                    </div>
                                ) : formStructure?.questions ? (
                                    <div className="space-y-4 max-h-96 overflow-y-auto">
                                        {formStructure.questions.map((question, idx) =>
                                            renderFormField({
                                                question,
                                                index: idx,
                                                formValues,
                                                errors,
                                                onInputChange: handleInputChange,
                                                compact: true,
                                                allQuestions: formStructure.questions,
                                                readOnly: !isEditing
                                            })
                                        )}
                                        {imageUrls.length > 0 && (
                                            <>
                                                <div className="flex items-center gap-2 mb-1.5">
                                                    <div className="flex items-center justify-center w-5 h-5 rounded-md bg-brand-600/10 text-brand-600 text-[10px] font-bold shrink-0">
                                                        {formStructure.questions.length + 1}
                                                    </div>
                                                    <label className="text-sm font-medium text-gray-700">แนบรูปภาพ (ถ้ามี)</label>
                                                </div>
                                                <div className="w-full">
                                                    {imageUrls.map((url, idx) => (
                                                        <a
                                                            key={idx}
                                                            href={url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="group relative block rounded-xl overflow-hidden border border-gray-200 hover:border-brand-600/40 transition-all"
                                                        >
                                                            <img
                                                                src={url}
                                                                alt={`แนบรูปภาพ ${idx + 1}`}
                                                                className="w-full h-36 object-cover bg-gray-50"
                                                            />
                                                            <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/30 transition-all duration-200">
                                                                <div className="w-9 h-9 rounded-full bg-white/80 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 shadow-md">
                                                                    <Eye className="w-4 h-4 text-gray-700" />
                                                                </div>
                                                            </div>
                                                        </a>
                                                    ))}
                                                </div>
                                            </>
                                        )}
                                    </div>
                                ) : (
                                    <p className="text-sm text-gray-500">ไม่พบข้อมูลแบบฟอร์ม</p>
                                )}
                            </div>
                        )}

                        {/* Comment Admin */}
                        <div className="bg-gray-50 rounded-xl p-4 space-y-3">
                            <div className="flex justify-between">
                                <h4 className="font-semibold text-gray-800 flex items-center gap-2">
                                    <Laptop size={18} /> หมายเหตุจากฝ่าย IT
                                </h4>
                                {displayBtnNote && (
                                    !loadBtn ? <Button
                                        variant="default"
                                        className="cursor-pointer bg-emerald-600 hover:bg-emerald-700"
                                        onClick={handleSubmitNote as any}
                                        size="sm"
                                    >
                                        บันทึก
                                    </Button>
                                        : <div className="flex items-center gap-2 text-gray-500">
                                            <Loader2 size={20} className="animate-spin" />
                                            กำลังบันทึก...
                                        </div>
                                )}
                            </div>
                            <div className="flex items-center justify-between">
                                <textarea className="text-sm bg-white text-gray-700 border overflow-x-hidden border-gray-300 rounded-md p-3 w-full min-h-20 resize-none focus:ring-2 focus:ring-brand-600/50 focus:outline-none"
                                    value={adminComment}
                                    onChange={(e) => {
                                        handleChangeNote(e);
                                    }}
                                    readOnly={role !== 'a'}
                                />
                            </div>
                        </div>

                        {/* Timeline */}
                        <div className="bg-gray-50 rounded-xl p-4">
                            <h4 className="font-semibold text-gray-800 flex items-center gap-2 mb-4">
                                <Clock size={18} /> ประวัติการดำเนินการ
                            </h4>
                            {formlog.length > 0 ? (
                                <div className="relative ml-1.5">
                                    <div className="absolute left-1.25 top-1 bottom-1 w-px bg-gray-200" />
                                    <div className="space-y-4">
                                        {formlog.map((log, idx) => {
                                            let label = '';
                                            let dotColor = 'bg-gray-400';

                                            if (log.action === 'STATUS_CHANGE') {
                                                switch (log.new_value) {
                                                    case 'Open':
                                                        label = 'สร้างคำร้อง';
                                                        dotColor = 'bg-blue-500';
                                                        break;
                                                    case 'In Progress':
                                                        label = 'กำลังดำเนินการ';
                                                        dotColor = 'bg-yellow-500';
                                                        break;
                                                    case 'Coordinate':
                                                        label = 'ส่งประสานงานแล้ว';
                                                        dotColor = 'bg-amber-500';
                                                        break;
                                                    case 'Done':
                                                        label = doneLabelFor(ticket.form_code) ?? 'ปิดคำร้อง';
                                                        dotColor = 'bg-emerald-500';
                                                        break;
                                                    case 'Backlog':
                                                        label = 'ย้ายไป Backlog';
                                                        dotColor = 'bg-purple-500';
                                                        break;
                                                    case 'Rejected':
                                                        label = 'ปฏิเสธคำร้อง';
                                                        dotColor = 'bg-red-500';
                                                        break;
                                                    default:
                                                        label = `เปลี่ยนสถานะเป็น ${log.new_value}`;
                                                        dotColor = 'bg-gray-500';
                                                }
                                            } else if (log.action === 'UPDATE_VALUE') {
                                                label = 'แก้ไขข้อมูล';
                                                dotColor = 'bg-brand-600';
                                            } else {
                                                label = log.action;
                                                dotColor = 'bg-gray-400';
                                            }

                                            return (
                                                <div key={idx} className="flex items-start gap-3 relative">
                                                    <div className={`w-3 h-3 ${dotColor} rounded-full mt-1 shrink-0 ring-2 ring-gray-50 z-10`} />
                                                    <div className="min-w-0">
                                                        <p className="text-sm font-medium text-gray-800">{label}</p>
                                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5">
                                                            <p className="text-xs text-gray-500">{formatDatetime(log.action_at.endsWith('Z') ? log.action_at : log.action_at + 'Z')}</p>
                                                            <a href={`/u/${log.action_by}`} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-700 cursor-pointer hover:underline">โดย {log.action_by}</a>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : (
                                <div className="flex items-start gap-3">
                                    <div className="w-3 h-3 bg-brand-600 rounded-full mt-1" />
                                    <div>
                                        <p className="text-sm font-medium text-gray-800">สร้างคำร้อง</p>
                                        <p className="text-xs text-gray-500">{formatDatetime(ticket.created_at)}</p>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {selectTicketBack && selectTicketBack.form_type !== 'Issue' && selectTicketBack.status_approve === 'In Progress' && !isEditing && (
                <div className="border-t p-4 sm:p-6 shrink-0 bg-white">
                    <div className="flex gap-3">
                        <button
                            onClick={() => setShowRejectDialog(true)}
                            className="flex-1 cursor-pointer bg-red-500 hover:bg-red-600 disabled:bg-red-300 text-white py-3 rounded-xl flex items-center justify-center gap-2 transition-colors font-medium"
                        >
                            <XCircle size={20} />
                            ปฏิเสธ
                        </button>
                        <button
                            onClick={() => setShowApproveDialog(true)}
                            className="flex-1 cursor-pointer bg-emerald-500 hover:bg-emerald-600 disabled:bg-emerald-300 text-white py-3 rounded-xl flex items-center justify-center gap-2 transition-colors font-medium"
                        >
                            <CheckCircle size={20} />
                            อนุมัติ
                        </button>
                    </div>
                </div>
            )}
        </>
    );

    // Shared Alert Dialogs
    const alertDialogs = (
        <>
            {/* Approve Dialog */}
            <AlertDialog open={showApproveDialog} onOpenChange={setShowApproveDialog}>
                <AlertDialogContent className="swal-on-sheet">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2">
                            <CheckCircle size={24} className="text-emerald-500" />
                            ยืนยันการอนุมัติคำร้อง
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            คุณแน่ใจหรือไม่ว่าต้องการอนุมัติคำร้องนี้?
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="py-4">
                        <label className="text-sm font-medium text-gray-700 mb-2 block">
                            หมายเหตุ (ถ้ามี)
                        </label>
                        <Textarea
                            placeholder="ระบุหมายเหตุเพิ่มเติม..."
                            value={remark}
                            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemark(e.target.value)}
                            className="min-h-25"
                        />
                    </div>
                    <AlertDialogFooter>
                        <AlertDialogCancel onClick={() => setRemark('')}>ยกเลิก</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleConfirmApprove}
                            variant="success"
                            className="bg-emerald-500 hover:bg-emerald-600"
                        >
                            ยืนยันการอนุมัติ
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Reject Dialog */}
            <AlertDialog open={showRejectDialog} onOpenChange={setShowRejectDialog}>
                <AlertDialogContent className="swal-on-sheet">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2">
                            <XCircle size={24} className="text-red-500" />
                            ยืนยันการปฏิเสธคำร้อง
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            คุณแน่ใจหรือไม่ว่าต้องการปฏิเสธคำร้องนี้?
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <div className="py-4">
                        <label className="text-sm font-medium text-gray-700 mb-2 block">
                            หมายเหตุ (จำเป็น)
                        </label>
                        <Textarea
                            placeholder="ระบุเหตุผลการปฏิเสธ..."
                            value={remark}
                            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemark(e.target.value)}
                            className="min-h-25"
                            required
                        />
                    </div>
                    <AlertDialogFooter>
                        <AlertDialogCancel onClick={() => setRemark('')}>ยกเลิก</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleConfirmReject}
                            variant="destructive"
                            disabled={!remark.trim()}
                        >
                            ยืนยันการปฏิเสธ
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Status Change Dialog */}
            <AlertDialog open={showStatusChangeDialog} onOpenChange={setShowStatusChangeDialog}>
                <AlertDialogContent className="swal-on-sheet">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2">
                            <span className="w-3 h-3 rounded-full bg-orange-500 animate-pulse" ></span>
                            ยืนยันการเปลี่ยนสถานะ
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            คุณแน่ใจหรือไม่ว่าต้องการเปลี่ยนสถานะ
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="cursor-pointer" onClick={() => setPendingStatusChange(null)}>ยกเลิก</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={handleConfirmStatusChange}
                            className="bg-blue-500 hover:bg-blue-600 cursor-pointer"
                        >
                            ยืนยัน
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );

    // Render Dialog mode (for opening from URL link)
    if (isDialog) {
        return (
            <>
                <Dialog open={isOpen} onOpenChange={onClose}>
                    <DialogContent className="sm:max-w-2xl p-0 flex flex-col max-h-[90vh]">
                        <DialogHeader className="border-b p-4 sm:p-6 shrink-0">
                            <div className="flex items-center justify-between gap-3">
                                <div>
                                    <SheetTitle className="text-xl font-bold text-gray-800">รายละเอียดคำร้อง</SheetTitle>
                                    <SheetDescription>ข้อมูลคำร้องและสถานะการดำเนินการ</SheetDescription>
                                </div>
                                {headerActions}
                            </div>
                        </DialogHeader>
                        {viewerContent}
                    </DialogContent>
                </Dialog>
                {alertDialogs}
            </>
        );
    }

    // Render Sheet mode (default)
    return (
        <>
            <Sheet open={isOpen} onOpenChange={onClose}>
                <SheetContent side="right" className="w-full p-0 sm:max-w-lg flex flex-col h-full">
                    <SheetHeader className="border-b p-4 sm:p-6 shrink-0">
                        <div className="flex items-center justify-between gap-2">
                            <div>
                                <SheetTitle className="text-xl font-bold text-gray-800">รายละเอียดคำร้อง</SheetTitle>
                                <SheetDescription>ข้อมูลคำร้องและสถานะการดำเนินการ</SheetDescription>
                            </div>
                            {headerActions}
                        </div>
                    </SheetHeader>
                    {viewerContent}
                </SheetContent>
            </Sheet>
            {alertDialogs}
        </>
    );
}