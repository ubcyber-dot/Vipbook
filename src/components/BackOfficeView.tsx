import React, { useState, useMemo, useEffect } from 'react';
import {
  Plus,
  Trash2,
  Pencil,
  Download,
  Receipt,
  TrendingUp,
  TrendingDown,
  Wallet,
  CheckCircle2,
  XCircle,
  Search,
  ExternalLink,
  Upload,
  RotateCcw,
  Armchair,
  Save,
  Cloud,
  CloudUpload,
  CloudDownload,
  LogOut,
  RefreshCw,
  Settings,
  Eye,
  UserCheck,
  Ticket,
  AlertCircle,
  ArrowRightLeft,
  CalendarDays,
  Banknote,
  Landmark,
  CheckSquare,
  Check,
  Minus,
} from 'lucide-react';
import {
  CategoryConfig,
  ExpenseCategoryId,
  ExpenseRecord,
  IncomeCategoryId,
  IncomeRecord,
  PaymentMethod,
  SeatRecord,
  WalkInSaleRecord,
} from '../types/booking';
import {
  EXPENSE_CATEGORY_OPTIONS,
  getExpenseCategoryLabel,
  INCOME_CATEGORY_OPTIONS,
  getIncomeCategoryLabel,
  buildUpdatedSeatRecord,
  parsePaymentMethod,
} from '../utils/excelTemplate';
import { sanitizeSafeUrl, uploadImageWithDriveFallback } from '../utils/media';
import { DriveConnectionState, DriveUploadedFile } from '../services/googleDriveGis';
import { formatBaht, formatNowCheckInTimestamp } from './BookingCard';
import { formatPercent } from './DashboardView';
import { SeatDetailModal } from './SeatDetailModal';
import { SlipPreviewModal, SlipPreviewData } from './SlipPreviewModal';
import { AddTableModal } from './AddTableModal';
import { ConfirmDeleteTablesModal } from './ConfirmDeleteTablesModal';
import { DailyBookingStatusSection } from './DailyBookingStatusSection';
import { CustomAmountInput } from './CustomAmountInput';
import {
  ensureTodayBookingDate,
  getTodayThaiDateString,
  hasValidTransferDate,
  isActiveBookedSeat,
  isCancelledStatusText,
  matchesSeatSearchQuery,
  toArabicDigits,
} from '../utils/dateAndTable';

function safeMoney(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function safeQty(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
}

interface BackOfficeViewProps {
  records: SeatRecord[];
  categories: CategoryConfig[];
  expenses: ExpenseRecord[];
  incomes: IncomeRecord[];
  walkInSales?: WalkInSaleRecord[];
  concertName?: string;
  onAddExpense: (expense: Omit<ExpenseRecord, 'id' | 'createdAt'>) => void;
  onUpdateExpense: (expense: ExpenseRecord) => void;
  onDeleteExpense: (expenseId: string) => void;
  onAddIncome: (income: Omit<IncomeRecord, 'id' | 'createdAt'>) => void;
  onUpdateIncome: (income: IncomeRecord) => void;
  onDeleteIncome: (incomeId: string) => void;
  onUpdateRecord: (updated: SeatRecord) => void;
  onAddRecord: (categoryId: string, record: SeatRecord) => void;
  onAddMultipleRecords?: (categoryId: string, records: SeatRecord[]) => void;
  onDeleteRecord: (recordId: string) => void;
  onDeleteMultipleRecords?: (recordIds: string[]) => void;
  onRequestMoveTable?: (record?: SeatRecord) => void;
  onExportExcel: () => void;
  driveConnection: DriveConnectionState;
  isDriveConnecting: boolean;
  isDriveUploading: boolean;
  isDriveLoadingBackup?: boolean;
  driveError: string | null;
  lastDriveFile: DriveUploadedFile | null;
  onOpenDriveModal: () => void;
  onConnectGoogleDrive: () => void;
  onDisconnectGoogleDrive: () => void;
  onQuickSaveToDrive: (format: 'xlsx' | 'json') => void;
  onLoadFromDrive: () => void;
  concertDefaultPrice?: number;
}

type ActiveSlipTarget =
  | { type: 'seat'; seatId: string; slot: 1 | 2 }
  | { type: 'expense'; expenseId: string }
  | { type: 'draft-expense' }
  | { type: 'income'; incomeId: string }
  | { type: 'draft-income' }
  | null;

export const BackOfficeView: React.FC<BackOfficeViewProps> = ({
  records,
  categories,
  expenses,
  incomes,
  walkInSales = [],
  concertName,
  onAddExpense,
  onUpdateExpense,
  onDeleteExpense,
  onAddIncome,
  onUpdateIncome,
  onDeleteIncome,
  onUpdateRecord,
  onAddRecord,
  onAddMultipleRecords,
  onDeleteRecord,
  onDeleteMultipleRecords,
  onRequestMoveTable,
  onExportExcel,
  driveConnection,
  isDriveConnecting,
  isDriveUploading,
  isDriveLoadingBackup = false,
  driveError,
  lastDriveFile,
  onOpenDriveModal,
  onConnectGoogleDrive,
  onDisconnectGoogleDrive,
  onQuickSaveToDrive,
  onLoadFromDrive,
  concertDefaultPrice,
}) => {
  const [subTab, setSubTab] = useState<'incomes' | 'expenses' | 'bookings' | 'daily'>('incomes');

  // Income Form State
  const [editingIncomeId, setEditingIncomeId] = useState<string | null>(null);
  const [incTitle, setIncTitle] = useState('');
  const [incCategory, setIncCategory] = useState<IncomeCategoryId>('sponsor');
  const [incPaymentMethod, setIncPaymentMethod] = useState<PaymentMethod>('transfer');
  const [incAmountStr, setIncAmountStr] = useState('');
  const [incDate, setIncDate] = useState(() => getTodayThaiDateString());
  const [incPayer, setIncPayer] = useState('');
  const [incReceiptUrl, setIncReceiptUrl] = useState('');
  const [incReceiptFileId, setIncReceiptFileId] = useState<string | undefined>(undefined);
  const [isUploadingIncReceipt, setIsUploadingIncReceipt] = useState(false);
  const [incFormError, setIncFormError] = useState<string | null>(null);
  const [incomeFilterCat, setIncomeFilterCat] = useState<string>('all');
  const [incomeFilterMethod, setIncomeFilterMethod] = useState<'all' | 'transfer' | 'cash'>('all');
  const [incomeSearch, setIncomeSearch] = useState('');

  // Expense Form State
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategoryId>('food');
  const [expAmountStr, setExpAmountStr] = useState('');
  const [expDate, setExpDate] = useState(() => getTodayThaiDateString());
  const [expPayee, setExpPayee] = useState('');
  const [expReceiptUrl, setExpReceiptUrl] = useState('');
  const [expReceiptFileId, setExpReceiptFileId] = useState<string | undefined>(undefined);
  const [isUploadingExpReceipt, setIsUploadingExpReceipt] = useState(false);
  const [expFormError, setExpFormError] = useState<string | null>(null);
  const [expenseFilterCat, setExpenseFilterCat] = useState<string>('all');
  const [expenseSearch, setExpenseSearch] = useState('');

  // Inline 2-click Delete Confirmation States (prevents accidental single-click data loss)
  const [confirmDeleteIncomeId, setConfirmDeleteIncomeId] = useState<string | null>(null);
  const [confirmDeleteExpenseId, setConfirmDeleteExpenseId] = useState<string | null>(null);

  // Multi-select & Confirm Delete Tables Modal State
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  const [pendingDeleteSeatIds, setPendingDeleteSeatIds] = useState<string[] | null>(null);

  // Table Manager State
  const [tableFilterCat, setTableFilterCat] = useState<string>('all');
  const [tableCheckInFilter, setTableCheckInFilter] = useState<
    | 'all'
    | 'booked'
    | 'unbooked'
    | 'paid'
    | 'unpaid'
    | 'ticketcollected'
    | 'unticketed'
    | 'checkedin'
    | 'uncheckedin'
  >('all');
  const [tablePaymentFilter, setTablePaymentFilter] = useState<'all' | 'transfer' | 'cash'>('all');
  const [tableSearch, setTableSearch] = useState('');
  const [isAddingTable, setIsAddingTable] = useState(false);
  const [addTablePrefillDate, setAddTablePrefillDate] = useState<string | undefined>(undefined);

  // Popup Edit & Live Slip Preview State
  const [activeEditSeatId, setActiveEditSeatId] = useState<string | null>(null);
  const [activeSlipTarget, setActiveSlipTarget] = useState<ActiveSlipTarget>(null);

  // Reset tableFilterCat cleanly if a custom category is deleted in Settings
  useEffect(() => {
    if (
      tableFilterCat !== 'all' &&
      !categories.some((c) => c.id === tableFilterCat)
    ) {
      setTableFilterCat('all');
    }
  }, [categories, tableFilterCat]);

  // Auto-clear delete confirmations after 4 seconds
  useEffect(() => {
    if (!confirmDeleteIncomeId) return;
    const t = window.setTimeout(() => setConfirmDeleteIncomeId(null), 4000);
    return () => window.clearTimeout(t);
  }, [confirmDeleteIncomeId]);

  useEffect(() => {
    if (!confirmDeleteExpenseId) return;
    const t = window.setTimeout(() => setConfirmDeleteExpenseId(null), 4000);
    return () => window.clearTimeout(t);
  }, [confirmDeleteExpenseId]);

  const categoryColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of categories) {
      map[c.id] = c.colorHex;
    }
    return map;
  }, [categories]);

  const activeEditSeat = useMemo(
    () => records.find((r) => r.id === activeEditSeatId) || null,
    [records, activeEditSeatId]
  );

  const validRecordIdSet = useMemo(() => new Set(records.map((r) => r.id)), [records]);

  const effectiveSelectedSeatIds = useMemo(
    () => selectedSeatIds.filter((id) => validRecordIdSet.has(id)),
    [selectedSeatIds, validRecordIdSet]
  );

  const selectedSeatIdSet = useMemo(
    () => new Set(effectiveSelectedSeatIds),
    [effectiveSelectedSeatIds]
  );

  const pendingDeleteTables = useMemo(() => {
    if (!pendingDeleteSeatIds || pendingDeleteSeatIds.length === 0) return [];
    const targetSet = new Set(pendingDeleteSeatIds);
    return records.filter((r) => targetSet.has(r.id));
  }, [pendingDeleteSeatIds, records]);

  // Derive activeSlipPreview dynamically from live records/incomes/expenses so toggling Paid or replacing slip never uses stale closures!
  const activeSlipPreview: SlipPreviewData | null = useMemo(() => {
    if (!activeSlipTarget) return null;

    if (activeSlipTarget.type === 'draft-income') {
      if (!incReceiptUrl) return null;
      return {
        slipUrl: incReceiptUrl,
        title: incTitle || 'ตัวอย่างหลักฐาน / สลิปรายรับ',
        badgeText: `${getIncomeCategoryLabel(incCategory)} · ${incPaymentMethod === 'cash' ? 'เงินสด' : 'เงินโอน'}`,
        accentColor: '#059669',
        amountText: incAmountStr ? `${incAmountStr} บาท` : undefined,
        dateText: incDate,
        concertName,
        onReplaceSlipUrl: (newUrl, newFileId) => {
          setIncReceiptUrl(newUrl);
          setIncReceiptFileId(newFileId);
        },
      };
    }

    if (activeSlipTarget.type === 'income') {
      const inc = incomes.find((item) => item.id === activeSlipTarget.incomeId);
      if (!inc || !inc.receiptUrl) return null;
      const catOpt = INCOME_CATEGORY_OPTIONS.find((c) => c.id === inc.category);
      return {
        slipUrl: inc.receiptUrl,
        title: `หลักฐาน/สลิปรายรับ — ${inc.title}`,
        subtitle: inc.payerOrNote ? `ผู้จ่าย/แหล่งที่มา: ${inc.payerOrNote}` : undefined,
        badgeText: `${inc.categoryLabel} · ${parsePaymentMethod(inc.paymentMethod) === 'cash' ? 'เงินสด' : 'เงินโอน'}`,
        accentColor: catOpt?.colorHex || '#059669',
        amountText: formatBaht(inc.amount),
        dateText: inc.incomeDate || '-',
        concertName,
        onReplaceSlipUrl: (newUrl, newFileId) =>
          onUpdateIncome({
            ...inc,
            receiptUrl: newUrl,
            receiptFileId: newFileId,
          }),
      };
    }

    if (activeSlipTarget.type === 'draft-expense') {
      if (!expReceiptUrl) return null;
      return {
        slipUrl: expReceiptUrl,
        title: expTitle || 'ตัวอย่างใบเสร็จ / สลิปรายจ่าย',
        badgeText: getExpenseCategoryLabel(expCategory),
        accentColor: '#0F172A',
        amountText: expAmountStr ? `${expAmountStr} บาท` : undefined,
        dateText: expDate,
        concertName,
        onReplaceSlipUrl: (newUrl, newFileId) => {
          setExpReceiptUrl(newUrl);
          setExpReceiptFileId(newFileId);
        },
      };
    }

    if (activeSlipTarget.type === 'expense') {
      const exp = expenses.find((item) => item.id === activeSlipTarget.expenseId);
      if (!exp || !exp.receiptUrl) return null;
      const catOpt = EXPENSE_CATEGORY_OPTIONS.find((c) => c.id === exp.category);
      return {
        slipUrl: exp.receiptUrl,
        title: `ใบเสร็จ/สลิปรายจ่าย — ${exp.title}`,
        subtitle: exp.payeeOrNote ? `ผู้เบิก/ร้านค้า: ${exp.payeeOrNote}` : undefined,
        badgeText: exp.categoryLabel,
        accentColor: catOpt?.colorHex || '#0F172A',
        amountText: formatBaht(exp.amount),
        dateText: exp.expenseDate || '-',
        concertName,
        onReplaceSlipUrl: (newUrl, newFileId) =>
          onUpdateExpense({
            ...exp,
            receiptUrl: newUrl,
            receiptFileId: newFileId,
          }),
      };
    }

    const seat = records.find((r) => r.id === activeSlipTarget.seatId);
    if (!seat) return null;
    const slotUrl = activeSlipTarget.slot === 1 ? seat.slipUrl : seat.slipUrl2 || '';
    if (!slotUrl) return null;
    const zoneColor = categoryColorMap[seat.categoryId] || '#2563EB';
    return {
      slipUrl: slotUrl,
      title: `สลิปที่ ${activeSlipTarget.slot} — โต๊ะ ${seat.tableNumber}`,
      subtitle: seat.fullName
        ? `ผู้จอง: ${seat.fullName}${seat.phone ? ` (${seat.phone})` : ''}`
        : `แผ่นงาน ${seat.sheetName} · แถวที่ ${seat.rowNumber}`,
      badgeText: `โซน ${seat.categoryName} · ${parsePaymentMethod(seat.paymentMethod) === 'cash' ? 'เงินสด' : 'เงินโอน'} · สลิป ${activeSlipTarget.slot}`,
      accentColor: zoneColor,
      amountText: formatBaht(seat.transferAmount, seat.rawTransferAmount),
      dateText: seat.transferDate || '-',
      isPaid: seat.isPaid,
      concertName,
      onTogglePaid: () => {
        const nextPaid = !seat.isPaid;
        onUpdateRecord(
          buildUpdatedSeatRecord(seat, {
            isPaid: nextPaid,
            ...(nextPaid && !hasValidTransferDate(seat.transferDate)
              ? { transferDate: getTodayThaiDateString() }
              : {}),
          })
        );
      },
      onReplaceSlipUrl: (newUrl, newFileId) => {
        onUpdateRecord(
          buildUpdatedSeatRecord(seat, {
            ...(activeSlipTarget.slot === 1
              ? { slipUrl: newUrl, slipFileId: newFileId }
              : { slipUrl2: newUrl, slipFileId2: newFileId }),
            ...(newUrl ? { transferDate: ensureTodayBookingDate(seat.transferDate) } : {}),
          })
        );
      },
    };
  }, [
    activeSlipTarget,
    records,
    incomes,
    expenses,
    categoryColorMap,
    concertName,
    incReceiptUrl,
    incTitle,
    incCategory,
    incPaymentMethod,
    incAmountStr,
    incDate,
    expReceiptUrl,
    expTitle,
    expCategory,
    expAmountStr,
    expDate,
    onUpdateRecord,
    onUpdateIncome,
    onUpdateExpense,
  ]);

  // Financial Calculations (Seat Bookings + Walk-in Ticket Sales + Additional Back-Office Incomes)
  const financialStats = useMemo(() => {
    const activeCatIdSet = new Set(categories.map((c) => c.id));
    const validRecords = records.filter(
      (r) =>
        (activeCatIdSet.size === 0 || activeCatIdSet.has(r.categoryId)) &&
        !isCancelledStatusText(r.rawPaidStatus)
    );

    const seatPaidIncome = validRecords
      .filter((r) => r.isPaid)
      .reduce((sum, r) => sum + safeMoney(r.transferAmount), 0);
    const unpaidIncome = validRecords
      .filter((r) => !r.isPaid)
      .reduce((sum, r) => sum + safeMoney(r.transferAmount), 0);
    const seatTotalIncome = seatPaidIncome + unpaidIncome;

    const walkInCash = walkInSales
      .filter((w) => parsePaymentMethod(w.paymentMethod) === 'cash')
      .reduce((sum, w) => sum + safeMoney(w.totalAmount), 0);
    const walkInTransfer = walkInSales
      .filter((w) => parsePaymentMethod(w.paymentMethod) === 'transfer')
      .reduce((sum, w) => sum + safeMoney(w.totalAmount), 0);
    const walkInTotal = walkInCash + walkInTransfer;
    const walkInTicketCount = walkInSales.reduce((sum, w) => sum + safeQty(w.quantity), 0);
    const walkInCashTickets = walkInSales
      .filter((w) => parsePaymentMethod(w.paymentMethod) === 'cash')
      .reduce((sum, w) => sum + safeQty(w.quantity), 0);
    const walkInTransferTickets = walkInSales
      .filter((w) => parsePaymentMethod(w.paymentMethod) === 'transfer')
      .reduce((sum, w) => sum + safeQty(w.quantity), 0);

    const otherIncomeCash = incomes
      .filter((i) => parsePaymentMethod(i.paymentMethod) === 'cash')
      .reduce((sum, i) => sum + safeMoney(i.amount), 0);
    const otherIncomeTransfer = incomes
      .filter((i) => parsePaymentMethod(i.paymentMethod) === 'transfer')
      .reduce((sum, i) => sum + safeMoney(i.amount), 0);
    const otherIncomeTotal = otherIncomeCash + otherIncomeTransfer;
    const otherIncomeCashCount = incomes.filter(
      (i) => parsePaymentMethod(i.paymentMethod) === 'cash'
    ).length;
    const otherIncomeTransferCount = incomes.filter(
      (i) => parsePaymentMethod(i.paymentMethod) === 'transfer'
    ).length;

    const paidIncome = seatPaidIncome + walkInTotal + otherIncomeTotal;
    const totalIncome = seatTotalIncome + walkInTotal + otherIncomeTotal;

    const seatCashTotal = validRecords
      .filter((r) => parsePaymentMethod(r.paymentMethod) === 'cash')
      .reduce((sum, r) => sum + safeMoney(r.transferAmount), 0);
    const seatCashPaid = validRecords
      .filter((r) => r.isPaid && parsePaymentMethod(r.paymentMethod) === 'cash')
      .reduce((sum, r) => sum + safeMoney(r.transferAmount), 0);
    const seatTransferTotal = validRecords
      .filter((r) => parsePaymentMethod(r.paymentMethod) === 'transfer')
      .reduce((sum, r) => sum + safeMoney(r.transferAmount), 0);
    const seatTransferPaid = validRecords
      .filter((r) => r.isPaid && parsePaymentMethod(r.paymentMethod) === 'transfer')
      .reduce((sum, r) => sum + safeMoney(r.transferAmount), 0);

    const cashTotalIncome = seatCashTotal + walkInCash + otherIncomeCash;
    const cashPaidIncome = seatCashPaid + walkInCash + otherIncomeCash;
    const transferTotalIncome = seatTransferTotal + walkInTransfer + otherIncomeTransfer;
    const transferPaidIncome = seatTransferPaid + walkInTransfer + otherIncomeTransfer;

    const cashCount = validRecords.filter(
      (r) => isActiveBookedSeat(r) && parsePaymentMethod(r.paymentMethod) === 'cash'
    ).length;
    const transferCount = validRecords.filter(
      (r) => isActiveBookedSeat(r) && parsePaymentMethod(r.paymentMethod) === 'transfer'
    ).length;

    const totalExpense = expenses.reduce((sum, e) => sum + safeMoney(e.amount), 0);
    const netProfit = paidIncome - totalExpense;

    const byIncomeCategory = INCOME_CATEGORY_OPTIONS.map((opt) => {
      const items = incomes.filter((i) => i.category === opt.id);
      const sum = items.reduce((acc, i) => acc + safeMoney(i.amount), 0);
      return {
        ...opt,
        count: items.length,
        amount: sum,
      };
    });

    const byExpenseCategory = EXPENSE_CATEGORY_OPTIONS.map((opt) => {
      const items = expenses.filter((e) => e.category === opt.id);
      const sum = items.reduce((acc, e) => acc + safeMoney(e.amount), 0);
      return {
        ...opt,
        count: items.length,
        amount: sum,
      };
    });

    return {
      seatPaidIncome,
      seatTotalIncome,
      walkInTotal,
      walkInCash,
      walkInTransfer,
      walkInTicketCount,
      walkInCashTickets,
      walkInTransferTickets,
      otherIncomeTotal,
      otherIncomeCash,
      otherIncomeTransfer,
      otherIncomeCashCount,
      otherIncomeTransferCount,
      paidIncome,
      unpaidIncome,
      totalIncome,
      cashTotalIncome,
      cashPaidIncome,
      transferTotalIncome,
      transferPaidIncome,
      cashCount,
      transferCount,
      totalExpense,
      netProfit,
      byIncomeCategory,
      byExpenseCategory,
    };
  }, [records, categories, walkInSales, incomes, expenses]);

  // Filtered Additional Incomes
  const filteredIncomes = useMemo(() => {
    const q = incomeSearch.trim().toLowerCase();
    return incomes.filter((inc) => {
      if (incomeFilterCat !== 'all' && inc.category !== incomeFilterCat) return false;
      if (
        incomeFilterMethod !== 'all' &&
        parsePaymentMethod(inc.paymentMethod) !== incomeFilterMethod
      ) {
        return false;
      }
      if (q) {
        const matchTitle = String(inc.title || '').toLowerCase().includes(q);
        const matchPayer = String(inc.payerOrNote || '').toLowerCase().includes(q);
        const matchCat = String(inc.categoryLabel || '').toLowerCase().includes(q);
        if (!matchTitle && !matchPayer && !matchCat) return false;
      }
      return true;
    });
  }, [incomes, incomeFilterCat, incomeFilterMethod, incomeSearch]);

  // Filtered Expenses
  const filteredExpenses = useMemo(() => {
    const q = expenseSearch.trim().toLowerCase();
    return expenses.filter((e) => {
      if (expenseFilterCat !== 'all' && e.category !== expenseFilterCat) return false;
      if (q) {
        const matchTitle = String(e.title || '').toLowerCase().includes(q);
        const matchPayee = String(e.payeeOrNote || '').toLowerCase().includes(q);
        const matchCat = String(e.categoryLabel || '').toLowerCase().includes(q);
        if (!matchTitle && !matchPayee && !matchCat) return false;
      }
      return true;
    });
  }, [expenses, expenseFilterCat, expenseSearch]);

  // Filtered Tables
  const filteredTables = useMemo(() => {
    const hasSearch = Boolean(tableSearch.trim());
    return records.filter((r) => {
      if (tableFilterCat !== 'all' && r.categoryId !== tableFilterCat) return false;
      const activeBooked = isActiveBookedSeat(r);
      if (tableCheckInFilter === 'booked' && !activeBooked) return false;
      if (tableCheckInFilter === 'unbooked' && activeBooked) return false;
      if (tableCheckInFilter === 'paid' && !r.isPaid) return false;
      if (tableCheckInFilter === 'unpaid' && r.isPaid) return false;
      if (tableCheckInFilter === 'ticketcollected' && !r.isTicketCollected)
        return false;
      if (tableCheckInFilter === 'unticketed' && r.isTicketCollected) return false;
      if (tableCheckInFilter === 'checkedin' && !r.isCheckedIn) return false;
      if (tableCheckInFilter === 'uncheckedin' && r.isCheckedIn) return false;
      if (tablePaymentFilter !== 'all') {
        if (!activeBooked) return false;
        if (parsePaymentMethod(r.paymentMethod) !== tablePaymentFilter) return false;
      }
      if (hasSearch && !matchesSeatSearchQuery(r, tableSearch)) {
        return false;
      }
      return true;
    });
  }, [records, tableFilterCat, tableCheckInFilter, tablePaymentFilter, tableSearch]);

  const resetIncomeForm = () => {
    setEditingIncomeId(null);
    setIncTitle('');
    setIncCategory('sponsor');
    setIncPaymentMethod('transfer');
    setIncAmountStr('');
    setIncDate(getTodayThaiDateString());
    setIncPayer('');
    setIncReceiptUrl('');
    setIncReceiptFileId(undefined);
    setIncFormError(null);
  };

  const handleIncomeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIncFormError(null);

    const trimmedTitle = incTitle.trim();
    if (!trimmedTitle) {
      setIncFormError('กรุณาระบุชื่อรายการรายรับ');
      return;
    }

    const cleanedAmountStr = toArabicDigits(String(incAmountStr))
      .replace(/[,฿\s]|บาท/gi, '')
      .trim();
    const numericAmount = cleanedAmountStr === '' ? NaN : Number(cleanedAmountStr);
    if (!Number.isFinite(numericAmount) || numericAmount < 0) {
      setIncFormError('กรุณาระบุจำนวนเงินที่ถูกต้อง (ตัวเลขตั้งแต่ 0 ขึ้นไป)');
      return;
    }

    const trimmedReceipt = incReceiptUrl.trim();
    const sanitizedReceipt = sanitizeSafeUrl(trimmedReceipt);
    if (trimmedReceipt && !sanitizedReceipt) {
      setIncFormError('ลิงก์หลักฐานไม่ถูกต้อง (ต้องขึ้นต้นด้วย https://, http:// หรือแนบรูปภาพ)');
      return;
    }

    const categoryLabel = getIncomeCategoryLabel(incCategory);

    if (editingIncomeId) {
      const existing = incomes.find((item) => item.id === editingIncomeId);
      if (existing) {
        onUpdateIncome({
          ...existing,
          title: trimmedTitle,
          category: incCategory,
          categoryLabel,
          paymentMethod: incPaymentMethod,
          amount: numericAmount,
          incomeDate: incDate.trim() || getTodayThaiDateString(),
          payerOrNote: incPayer.trim(),
          receiptUrl: sanitizedReceipt,
          receiptFileId: sanitizedReceipt ? incReceiptFileId : undefined,
        });
      }
    } else {
      onAddIncome({
        title: trimmedTitle,
        category: incCategory,
        categoryLabel,
        paymentMethod: incPaymentMethod,
        amount: numericAmount,
        incomeDate: incDate.trim() || getTodayThaiDateString(),
        payerOrNote: incPayer.trim(),
        receiptUrl: sanitizedReceipt,
        receiptFileId: sanitizedReceipt ? incReceiptFileId : undefined,
      });
    }

    resetIncomeForm();
  };

  const handleStartEditIncome = (inc: IncomeRecord) => {
    setEditingIncomeId(inc.id);
    setIncTitle(inc.title);
    setIncCategory(inc.category);
    setIncPaymentMethod(parsePaymentMethod(inc.paymentMethod));
    setIncAmountStr(String(inc.amount));
    setIncDate(inc.incomeDate);
    setIncPayer(inc.payerOrNote);
    setIncReceiptUrl(inc.receiptUrl);
    setIncReceiptFileId(inc.receiptFileId);
    setIncFormError(null);
  };

  const handleDeleteIncomeClick = (incomeId: string) => {
    if (confirmDeleteIncomeId !== incomeId) {
      setConfirmDeleteIncomeId(incomeId);
      return;
    }
    setConfirmDeleteIncomeId(null);
    if (editingIncomeId === incomeId) {
      resetIncomeForm();
    }
    onDeleteIncome(incomeId);
  };

  const handleIncomeReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIncFormError(null);
    setIsUploadingIncReceipt(true);
    try {
      const uploaded = await uploadImageWithDriveFallback(file, {
        concertName,
        labelPrefix: `Income_${incTitle.trim().slice(0, 20) || 'Receipt'}`,
      });
      setIncReceiptUrl(uploaded.url);
      setIncReceiptFileId(uploaded.fileId);
    } catch (err: any) {
      setIncFormError(err?.message || 'ไม่สามารถอ่านหรืออัปโหลดไฟล์รูปหลักฐานได้');
    } finally {
      setIsUploadingIncReceipt(false);
      e.target.value = '';
    }
  };

  const resetExpenseForm = () => {
    setEditingExpenseId(null);
    setExpTitle('');
    setExpCategory('food');
    setExpAmountStr('');
    setExpDate(getTodayThaiDateString());
    setExpPayee('');
    setExpReceiptUrl('');
    setExpReceiptFileId(undefined);
    setExpFormError(null);
  };

  const handleExpenseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setExpFormError(null);

    const trimmedTitle = expTitle.trim();
    if (!trimmedTitle) {
      setExpFormError('กรุณาระบุชื่อรายการค่าใช้จ่าย');
      return;
    }

    const cleanedAmountStr = toArabicDigits(String(expAmountStr))
      .replace(/[,฿\s]|บาท/gi, '')
      .trim();
    const numericAmount = cleanedAmountStr === '' ? NaN : Number(cleanedAmountStr);
    if (!Number.isFinite(numericAmount) || numericAmount < 0) {
      setExpFormError('กรุณาระบุจำนวนเงินที่ถูกต้อง (ตัวเลขตั้งแต่ 0 ขึ้นไป)');
      return;
    }

    const trimmedReceipt = expReceiptUrl.trim();
    const sanitizedReceipt = sanitizeSafeUrl(trimmedReceipt);
    if (trimmedReceipt && !sanitizedReceipt) {
      setExpFormError('ลิงก์ใบเสร็จไม่ถูกต้อง (ต้องขึ้นต้นด้วย https://, http:// หรือแนบรูปภาพ)');
      return;
    }

    const categoryLabel = getExpenseCategoryLabel(expCategory);

    if (editingExpenseId) {
      const existing = expenses.find((item) => item.id === editingExpenseId);
      if (existing) {
        onUpdateExpense({
          ...existing,
          title: trimmedTitle,
          category: expCategory,
          categoryLabel,
          amount: numericAmount,
          expenseDate: expDate.trim() || getTodayThaiDateString(),
          payeeOrNote: expPayee.trim(),
          receiptUrl: sanitizedReceipt,
          receiptFileId: sanitizedReceipt ? expReceiptFileId : undefined,
        });
      }
    } else {
      onAddExpense({
        title: trimmedTitle,
        category: expCategory,
        categoryLabel,
        amount: numericAmount,
        expenseDate: expDate.trim() || getTodayThaiDateString(),
        payeeOrNote: expPayee.trim(),
        receiptUrl: sanitizedReceipt,
        receiptFileId: sanitizedReceipt ? expReceiptFileId : undefined,
      });
    }

    resetExpenseForm();
  };

  const handleStartEditExpense = (exp: ExpenseRecord) => {
    setEditingExpenseId(exp.id);
    setExpTitle(exp.title);
    setExpCategory(exp.category);
    setExpAmountStr(String(exp.amount));
    setExpDate(exp.expenseDate);
    setExpPayee(exp.payeeOrNote);
    setExpReceiptUrl(exp.receiptUrl);
    setExpReceiptFileId(exp.receiptFileId);
    setExpFormError(null);
  };

  const handleDeleteExpenseClick = (expenseId: string) => {
    if (confirmDeleteExpenseId !== expenseId) {
      setConfirmDeleteExpenseId(expenseId);
      return;
    }
    setConfirmDeleteExpenseId(null);
    if (editingExpenseId === expenseId) {
      resetExpenseForm();
    }
    onDeleteExpense(expenseId);
  };

  const handleDeleteSeatClick = (seatId: string) => {
    setPendingDeleteSeatIds([seatId]);
  };

  const handleToggleSeatSelection = (seatId: string) => {
    setSelectedSeatIds((prev) =>
      prev.includes(seatId) ? prev.filter((id) => id !== seatId) : [...prev, seatId]
    );
  };

  const filteredSeatIds = useMemo(() => filteredTables.map((s) => s.id), [filteredTables]);

  const areAllFilteredSelected =
    filteredTables.length > 0 &&
    filteredTables.every((s) => selectedSeatIdSet.has(s.id));

  const areSomeFilteredSelected =
    !areAllFilteredSelected &&
    filteredTables.some((s) => selectedSeatIdSet.has(s.id));

  const handleToggleSelectAllFiltered = () => {
    if (areAllFilteredSelected) {
      const filteredSet = new Set(filteredSeatIds);
      setSelectedSeatIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedSeatIds((prev) => Array.from(new Set([...prev, ...filteredSeatIds])));
    }
  };

  const unbookedFilteredIds = useMemo(
    () => filteredTables.filter((s) => !isActiveBookedSeat(s)).map((s) => s.id),
    [filteredTables]
  );

  const handleSelectUnbookedFiltered = () => {
    if (unbookedFilteredIds.length === 0) return;
    setSelectedSeatIds((prev) => Array.from(new Set([...prev, ...unbookedFilteredIds])));
  };

  const handleClearSeatSelection = () => {
    setSelectedSeatIds([]);
  };

  const handleConfirmDeleteTables = () => {
    if (!pendingDeleteSeatIds || pendingDeleteSeatIds.length === 0) return;
    const deleteIds = pendingDeleteTables.map((t) => t.id);
    if (deleteIds.length === 0) {
      setPendingDeleteSeatIds(null);
      return;
    }
    const deleteSet = new Set(deleteIds);
    if (activeEditSeatId && deleteSet.has(activeEditSeatId)) {
      setActiveEditSeatId(null);
    }
    if (onDeleteMultipleRecords) {
      onDeleteMultipleRecords(deleteIds);
    } else {
      for (const id of deleteIds) {
        onDeleteRecord(id);
      }
    }
    setSelectedSeatIds((prev) => prev.filter((id) => !deleteSet.has(id)));
    setPendingDeleteSeatIds(null);
  };

  const handleExpenseReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setExpFormError(null);
    setIsUploadingExpReceipt(true);
    try {
      const uploaded = await uploadImageWithDriveFallback(file, {
        concertName,
        labelPrefix: `Expense_${expTitle.trim().slice(0, 20) || 'Receipt'}`,
      });
      setExpReceiptUrl(uploaded.url);
      setExpReceiptFileId(uploaded.fileId);
    } catch (err: any) {
      setExpFormError(err?.message || 'ไม่สามารถอ่านหรืออัปโหลดไฟล์รูปใบเสร็จได้');
    } finally {
      setIsUploadingExpReceipt(false);
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-8">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            ระบบจัดการหลังบ้าน &amp; บัญชีรายรับ-รายจ่าย (Back-Office)
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            บันทึกรายรับเพิ่มเติม บันทึกค่าใช้จ่ายในการจัดงาน แก้ไขข้อมูลการจองโต๊ะรายโซน คำนวณกำไรสุทธิ และซิงก์ข้อมูลลง Google Drive อัตโนมัติ
          </p>
        </div>

        <button
          type="button"
          onClick={onExportExcel}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          ส่งออกข้อมูลทั้งหมดเป็น Excel (.xlsx)
        </button>
      </div>

      {/* Real Google Drive API v3 & GIS Integration Panel */}
      <section className="bg-white border-[2.5px] border-slate-300 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div
            className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
              driveConnection.connected
                ? 'bg-emerald-600 text-white'
                : 'bg-blue-600 text-white'
            }`}
          >
            <Cloud className="w-5 h-5" />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Google Drive Integration (Real Google Drive API v3)
              </h2>
              {driveConnection.connected ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Connected
                  {driveConnection.user?.emailAddress
                    ? `: ${driveConnection.user.emailAddress}`
                    : ''}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  Not Connected
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              {driveConnection.connected
                ? 'เชื่อมต่อ Google Identity Services (scope: drive.file) เรียบร้อยแล้ว สามารถอัปโหลดไฟล์ Excel (.xlsx) หรือ JSON Backup ตรงไปยัง Google Drive root folder ของคุณได้ทันที'
                : 'ตั้งค่า Google Cloud OAuth Client ID และกด Connect Google Drive เพื่ออัปโหลดไฟล์ Excel (.xlsx) หรือ JSON Backup ไปยัง Google Drive จริงของคุณ'}
            </p>
            {driveError && (
              <p className="text-xs font-semibold text-red-600 flex items-center gap-1.5 pt-0.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span className="break-words">{driveError}</span>
              </p>
            )}
            {lastDriveFile && (
              <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-emerald-700">
                  บันทึกล่าสุด: {lastDriveFile.name}
                </span>
                <a
                  href={lastDriveFile.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-blue-600 hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in Google Drive
                </a>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenDriveModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl transition-colors cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Drive Settings &amp; Backups
          </button>

          {driveConnection.connected ? (
            <>
              <button
                type="button"
                onClick={onLoadFromDrive}
                disabled={isDriveLoadingBackup || isDriveUploading || isDriveConnecting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-300 rounded-xl transition-colors cursor-pointer disabled:opacity-60"
              >
                {isDriveLoadingBackup ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudDownload className="w-3.5 h-3.5" />
                )}
                {isDriveLoadingBackup ? 'Loading...' : 'Load from Drive'}
              </button>
              <button
                type="button"
                onClick={() => onQuickSaveToDrive('json')}
                disabled={isDriveUploading || isDriveLoadingBackup || isDriveConnecting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors cursor-pointer disabled:opacity-60"
              >
                {isDriveUploading ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5" />
                )}
                {isDriveUploading ? 'Saving...' : 'Save JSON Backup'}
              </button>
              <button
                type="button"
                onClick={() => onQuickSaveToDrive('xlsx')}
                disabled={isDriveUploading || isDriveLoadingBackup || isDriveConnecting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-900 bg-white hover:bg-slate-100 border-2 border-slate-300 rounded-xl transition-colors cursor-pointer disabled:opacity-60"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                Save Excel
              </button>
              <button
                type="button"
                onClick={onDisconnectGoogleDrive}
                disabled={isDriveUploading || isDriveLoadingBackup}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl transition-colors cursor-pointer disabled:opacity-60"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onConnectGoogleDrive}
              disabled={isDriveConnecting}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors cursor-pointer disabled:opacity-60"
            >
              {isDriveConnecting ? (
                <RefreshCw className="w-4 h-4 animate-spin" />
              ) : (
                <Cloud className="w-4 h-4" />
              )}
              {isDriveConnecting ? 'Connecting...' : 'Connect Google Drive'}
            </button>
          )}
        </div>
      </section>

      {/* Financial Balance KPI Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* 1. รายรับรวมที่ยืนยันชำระแล้ว (ค่าโต๊ะ + รายรับเพิ่มเติมหลังบ้าน) */}
        <div className="bg-white border-[2.5px] border-emerald-400 rounded-2xl p-5 flex items-start justify-between gap-4 shadow-xs">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-600">
                รายรับรวม (ยืนยันชำระแล้ว)
              </span>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border-2 border-emerald-200 font-mono tabular-nums">
                {formatPercent(financialStats.paidIncome, financialStats.totalIncome)} ของยอดรวมทั้งหมด
              </span>
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-700">
              {formatBaht(financialStats.paidIncome)}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              ค่าโต๊ะ {formatBaht(financialStats.seatPaidIncome)}
              {financialStats.walkInTotal > 0
                ? ` + Walk-in ${formatBaht(financialStats.walkInTotal)} (${financialStats.walkInTicketCount} ใบ)`
                : ''}
              {' + '}รายรับอื่น {formatBaht(financialStats.otherIncomeTotal)} ({incomes.length})
              {financialStats.unpaidIncome > 0
                ? ` · รอชำระ ${formatBaht(financialStats.unpaidIncome)}`
                : ''}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50 text-emerald-600 border-2 border-emerald-200 shrink-0">
            <TrendingUp className="w-6 h-6" />
          </div>
        </div>

        {/* 2. รายจ่ายรวมหลังบ้าน */}
        <div className="bg-white border-[2.5px] border-rose-400 rounded-2xl p-5 flex items-start justify-between gap-4 shadow-xs">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-600">
                รายจ่ายรวมทั้งหมด ({expenses.length} รายการ)
              </span>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700 border-2 border-rose-200 font-mono tabular-nums">
                {formatPercent(financialStats.totalExpense, financialStats.totalIncome)} ของยอดรวมทั้งหมด
              </span>
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-rose-600">
              {formatBaht(financialStats.totalExpense)}
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              คิดเป็น {formatPercent(financialStats.totalExpense, financialStats.paidIncome)} ของรายรับที่ชำระแล้ว
            </p>
          </div>
          <div className="p-3 rounded-xl bg-rose-50 text-rose-600 border-2 border-rose-200 shrink-0">
            <TrendingDown className="w-6 h-6" />
          </div>
        </div>

        {/* 3. กำไรสุทธิ / คงเหลือสุทธิ */}
        <div
          className={`border-[3px] rounded-2xl p-5 flex items-start justify-between gap-4 shadow-xs ${
            financialStats.netProfit >= 0
              ? 'bg-emerald-950 text-white border-emerald-700'
              : 'bg-rose-950 text-white border-rose-700'
          }`}
        >
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-white/80">
                คงเหลือสุทธิ / กำไรสุทธิ
              </span>
              <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-white/15 text-white border-2 border-white/25 font-mono tabular-nums">
                {formatPercent(Math.abs(financialStats.netProfit), financialStats.totalIncome)} ของยอดรวมทั้งหมด
              </span>
            </div>
            <p className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-white">
              {financialStats.netProfit < 0 ? '-' : ''}
              {formatBaht(Math.abs(financialStats.netProfit))}
            </p>
            <p className="text-xs text-white/75 font-mono tabular-nums">
              คิดเป็น {formatPercent(Math.abs(financialStats.netProfit), financialStats.paidIncome)} ของรายรับชำระแล้ว
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white/15 text-white border-2 border-white/25 shrink-0">
            <Wallet className="w-6 h-6" />
          </div>
        </div>
      </section>

      {/* Cash vs Bank Transfer Breakdown Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-blue-50/75 border-2 border-blue-300 rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-extrabold text-blue-950 flex items-center gap-1.5">
              <Landmark className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              ยอดเงินโอนรวม (Bank Transfer)
            </p>
            <p className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-blue-800">
              {formatBaht(financialStats.transferTotalIncome)}
            </p>
            <p className="text-xs text-blue-800/80 font-mono tabular-nums">
              {financialStats.transferCount} โต๊ะ
              {financialStats.walkInTransferTickets > 0
                ? ` + Walk-in ${financialStats.walkInTransferTickets} ใบ`
                : ''}
              {financialStats.otherIncomeTransferCount > 0
                ? ` + ${financialStats.otherIncomeTransferCount} รายรับอื่น`
                : ''}
              {' · '}ชำระแล้ว {formatBaht(financialStats.transferPaidIncome)} ({formatPercent(financialStats.transferTotalIncome, financialStats.totalIncome)})
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-white text-blue-600 border border-blue-200 shrink-0">
            <Landmark className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-emerald-50/75 border-2 border-emerald-300 rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-extrabold text-emerald-950 flex items-center gap-1.5">
              <Banknote className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              ยอดเงินสดรวม (Cash)
            </p>
            <p className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-emerald-800">
              {formatBaht(financialStats.cashTotalIncome)}
            </p>
            <p className="text-xs text-emerald-800/80 font-mono tabular-nums">
              {financialStats.cashCount} โต๊ะ
              {financialStats.walkInCashTickets > 0
                ? ` + Walk-in ${financialStats.walkInCashTickets} ใบ`
                : ''}
              {financialStats.otherIncomeCashCount > 0
                ? ` + ${financialStats.otherIncomeCashCount} รายรับอื่น`
                : ''}
              {' · '}ชำระแล้ว {formatBaht(financialStats.cashPaidIncome)} ({formatPercent(financialStats.cashTotalIncome, financialStats.totalIncome)})
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-white text-emerald-600 border border-emerald-200 shrink-0">
            <Banknote className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-slate-900 text-white border-2 border-slate-700 rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <p className="text-xs font-extrabold text-slate-200">
              ยอดรายรับรวมทั้งหมด (โอน + สด)
            </p>
            <p className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-white">
              {formatBaht(financialStats.totalIncome)}
            </p>
            <p className="text-xs text-slate-300 font-mono tabular-nums">
              ค่าโต๊ะ {formatBaht(financialStats.seatTotalIncome)}
              {financialStats.walkInTotal > 0
                ? ` + Walk-in ${formatBaht(financialStats.walkInTotal)}`
                : ''}
              {' + '}รายรับอื่น {formatBaht(financialStats.otherIncomeTotal)}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-white/10 text-amber-300 border border-white/20 shrink-0">
            <Banknote className="w-5 h-5" />
          </div>
        </div>
      </section>

      {/* Sub-Navigation Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setSubTab('incomes')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
            subTab === 'incomes'
              ? 'bg-emerald-700 text-white shadow-xs'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-emerald-50 hover:text-emerald-800'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          ระบบบันทึกรายรับ ({incomes.length} รายการ)
        </button>
        <button
          type="button"
          onClick={() => setSubTab('expenses')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
            subTab === 'expenses'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
          }`}
        >
          <Receipt className="w-4 h-4" />
          ระบบบันทึกรายจ่าย ({expenses.length} รายการ)
        </button>
        <button
          type="button"
          onClick={() => setSubTab('bookings')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
            subTab === 'bookings'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
          }`}
        >
          <Armchair className="w-4 h-4" />
          จัดการและแก้ไขข้อมูลโต๊ะ ({records.length} โต๊ะ)
        </button>
        <button
          type="button"
          onClick={() => setSubTab('daily')}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
            subTab === 'daily'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
          }`}
        >
          <CalendarDays className="w-4 h-4" />
          สถานะการจองบัตรรายวัน ({records.filter((r) => isActiveBookedSeat(r)).length} โต๊ะ)
        </button>
      </div>

      {/* SUB-TAB 0: ADDITIONAL INCOME TRACKER */}
      {subTab === 'incomes' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Add / Edit Income Form */}
          <div className="lg:col-span-5 bg-white border-[2.5px] border-emerald-300 rounded-2xl p-6 space-y-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {editingIncomeId ? 'แก้ไขรายการรายรับ' : 'เพิ่มรายการรายรับใหม่'}
                </h2>
                <p className="text-xs text-slate-500">
                  บันทึกรายรับเพิ่มเติม (เช่น สปอนเซอร์, ขายบัตรหน้างาน, อาหาร/เครื่องดื่ม) เพื่อคำนวณยอดคงเหลือสุทธิอัตโนมัติ
                </p>
              </div>
              {editingIncomeId && (
                <button
                  type="button"
                  onClick={resetIncomeForm}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer shrink-0"
                >
                  ยกเลิกการแก้ไข
                </button>
              )}
            </div>

            <form onSubmit={handleIncomeSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  ชื่อรายการรายรับ *
                </label>
                <input
                  type="text"
                  required
                  value={incTitle}
                  onChange={(e) => setIncTitle(e.target.value)}
                  placeholder="เช่น ค่าสปอนเซอร์หลัก, ขายบัตรหน้างาน Walk-in, ยอดขายเครื่องดื่ม..."
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    หมวดหมู่รายรับ *
                  </label>
                  <select
                    value={incCategory}
                    onChange={(e) => setIncCategory(e.target.value as IncomeCategoryId)}
                    className="w-full px-3 py-2.5 text-xs sm:text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-700 focus:outline-none"
                  >
                    {INCOME_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    ช่องทางรับเงิน *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setIncPaymentMethod('transfer')}
                      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold border-2 transition-all cursor-pointer ${
                        incPaymentMethod === 'transfer'
                          ? 'bg-blue-600 text-white border-blue-700 shadow-2xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50'
                      }`}
                    >
                      <Landmark className="w-3.5 h-3.5" />
                      เงินโอน
                    </button>
                    <button
                      type="button"
                      onClick={() => setIncPaymentMethod('cash')}
                      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold border-2 transition-all cursor-pointer ${
                        incPaymentMethod === 'cash'
                          ? 'bg-emerald-600 text-white border-emerald-700 shadow-2xs'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50'
                      }`}
                    >
                      <Banknote className="w-3.5 h-3.5" />
                      เงินสด
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  จำนวนเงิน (บาท) * — พิมพ์ยอดเองได้เลย
                </label>
                <CustomAmountInput
                  value={incAmountStr}
                  onChange={setIncAmountStr}
                  placeholder="เช่น 10, 20, 50, 100, 5000"
                  compact
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    วันที่รับเงิน
                  </label>
                  <input
                    type="text"
                    value={incDate}
                    onChange={(e) => setIncDate(e.target.value)}
                    placeholder="เช่น 31/10/2569"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    ผู้จ่าย / แหล่งที่มา / หมายเหตุ
                  </label>
                  <input
                    type="text"
                    value={incPayer}
                    onChange={(e) => setIncPayer(e.target.value)}
                    placeholder="เช่น บริษัท ABC, จุดขายบัตรหน้างาน"
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-700 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  ลิงก์หลักฐาน / แนบรูปสลิปการรับเงิน
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={incReceiptUrl}
                    onChange={(e) => {
                      setIncReceiptUrl(e.target.value);
                      setIncReceiptFileId(undefined);
                    }}
                    placeholder="วาง URL สลิป หรือกดปุ่มแนบรูป..."
                    className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-emerald-700 focus:outline-none"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl cursor-pointer shrink-0">
                    {isUploadingIncReceipt ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    {isUploadingIncReceipt ? 'อัปโหลด...' : 'แนบรูป'}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isUploadingIncReceipt}
                      onChange={handleIncomeReceiptUpload}
                      className="hidden"
                    />
                  </label>
                  {incReceiptUrl && (
                    <button
                      type="button"
                      onClick={() => setActiveSlipTarget({ type: 'draft-income' })}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl cursor-pointer shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      ดูรูป
                    </button>
                  )}
                </div>
              </div>

              {incFormError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2 text-xs font-semibold text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{incFormError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isUploadingIncReceipt}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
              >
                {editingIncomeId ? (
                  <>
                    <Save className="w-4 h-4" />
                    บันทึกการแก้ไขรายรับ
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    บันทึกรายการรายรับ
                  </>
                )}
              </button>
            </form>

            {/* Income Breakdown by Category */}
            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <p className="text-xs font-bold text-slate-500">
                สรุปรายรับเพิ่มเติมแยกตามหมวดหมู่ (% ของรายรับเพิ่มเติมรวม)
              </p>
              <div className="space-y-2">
                {financialStats.byIncomeCategory.map((cat) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between text-xs py-1.5 px-3 rounded-lg bg-slate-50"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.colorHex }}
                      />
                      <span className="font-medium text-slate-700">
                        {cat.label} ({cat.count})
                      </span>
                    </div>
                    <span className="font-mono font-bold text-emerald-700 tabular-nums">
                      {formatBaht(cat.amount)}{' '}
                      <span className="text-slate-500 font-semibold">
                        ({formatPercent(cat.amount, financialStats.otherIncomeTotal)})
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Additional Income List */}
          <div className="lg:col-span-7 bg-white border-[2.5px] border-emerald-300 rounded-2xl p-6 space-y-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  รายการรายรับเพิ่มเติมทั้งหมด ({filteredIncomes.length} รายการ)
                </h2>
                <p className="text-xs text-slate-500">
                  รวมรายรับเพิ่มเติม {formatBaht(financialStats.otherIncomeTotal)} · เงินโอน {formatBaht(financialStats.otherIncomeTransfer)} · เงินสด {formatBaht(financialStats.otherIncomeCash)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={incomeSearch}
                    onChange={(e) => setIncomeSearch(e.target.value)}
                    placeholder="ค้นหารายการรายรับ..."
                    className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none"
                  />
                </div>
                <select
                  value={incomeFilterCat}
                  onChange={(e) => setIncomeFilterCat(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none"
                >
                  <option value="all">ทุกหมวดหมู่</option>
                  {INCOME_CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setIncomeFilterMethod('all')}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                      incomeFilterMethod === 'all'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    ทั้งหมด
                  </button>
                  <button
                    type="button"
                    onClick={() => setIncomeFilterMethod('transfer')}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                      incomeFilterMethod === 'transfer'
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    เงินโอน
                  </button>
                  <button
                    type="button"
                    onClick={() => setIncomeFilterMethod('cash')}
                    className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                      incomeFilterMethod === 'cash'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    เงินสด
                  </button>
                </div>
              </div>
            </div>

            {filteredIncomes.length === 0 ? (
              <div className="py-14 text-center space-y-2 bg-emerald-50/40 rounded-xl border border-emerald-200/70">
                <TrendingUp className="w-8 h-8 text-emerald-500 mx-auto" />
                <p className="text-sm font-bold text-slate-700">
                  ยังไม่มีรายการรายรับเพิ่มเติมในระบบ
                </p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  กรอกฟอร์มทางด้านซ้ายเพื่อเพิ่มรายรับจากสปอนเซอร์ บัตรหน้างาน อาหาร/เครื่องดื่ม หรือรายรับอื่นๆ ของงาน
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
                {filteredIncomes.map((inc) => {
                  const catOpt = INCOME_CATEGORY_OPTIONS.find((c) => c.id === inc.category);
                  const method = parsePaymentMethod(inc.paymentMethod);
                  return (
                    <div
                      key={inc.id}
                      className="p-4 rounded-xl border border-slate-200 hover:border-emerald-300 bg-white flex flex-wrap items-center justify-between gap-4 transition-colors"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="px-2.5 py-0.5 rounded-md text-[11px] font-bold text-white shrink-0"
                            style={{ backgroundColor: catOpt?.colorHex || '#059669' }}
                          >
                            {inc.categoryLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateIncome({
                                ...inc,
                                paymentMethod: method === 'cash' ? 'transfer' : 'cash',
                              })
                            }
                            title="คลิกเพื่อสลับช่องทางรับเงิน (เงินโอน / เงินสด)"
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold text-white cursor-pointer transition-opacity hover:opacity-90 ${
                              method === 'cash' ? 'bg-emerald-600' : 'bg-blue-600'
                            }`}
                          >
                            {method === 'cash' ? (
                              <>
                                <Banknote className="w-3 h-3" />
                                เงินสด
                              </>
                            ) : (
                              <>
                                <Landmark className="w-3 h-3" />
                                เงินโอน
                              </>
                            )}
                          </button>
                          <span className="text-xs font-mono text-slate-400">
                            วันที่: {inc.incomeDate || '-'}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-slate-900">{inc.title}</p>
                        {inc.payerOrNote && (
                          <p className="text-xs text-slate-500">
                            ผู้จ่าย/หมายเหตุ: {inc.payerOrNote}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <p className="text-base font-extrabold font-mono tabular-nums text-emerald-700">
                            +{formatBaht(inc.amount)}
                          </p>
                          {inc.receiptUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setActiveSlipTarget({ type: 'income', incomeId: inc.id })
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-2 py-0.5 rounded-md mt-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              ดูรูปหลักฐาน
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleStartEditIncome(inc)}
                            title="แก้ไขรายการนี้"
                            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteIncomeClick(inc.id)}
                            title={
                              confirmDeleteIncomeId === inc.id
                                ? 'คลิกอีกครั้งเพื่อยืนยันการลบ'
                                : 'ลบรายการนี้'
                            }
                            className={`rounded-lg cursor-pointer transition-colors ${
                              confirmDeleteIncomeId === inc.id
                                ? 'px-2.5 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700'
                                : 'p-2 text-slate-400 hover:text-red-600 hover:bg-red-50'
                            }`}
                          >
                            {confirmDeleteIncomeId === inc.id ? (
                              'ยืนยันลบ?'
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 1: EXPENSE TRACKER */}
      {subTab === 'expenses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Add / Edit Expense Form */}
          <div className="lg:col-span-5 bg-white border-[2.5px] border-slate-300 rounded-2xl p-6 space-y-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {editingExpenseId ? 'แก้ไขรายการค่าใช้จ่าย' : 'เพิ่มรายการรายจ่ายใหม่'}
                </h2>
                <p className="text-xs text-slate-500">
                  บันทึกรายจ่ายเพื่อนำไปคำนวณงบคงเหลือสุทธิอัตโนมัติ
                </p>
              </div>
              {editingExpenseId && (
                <button
                  type="button"
                  onClick={resetExpenseForm}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  ยกเลิกการแก้ไข
                </button>
              )}
            </div>

            <form onSubmit={handleExpenseSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  ชื่อรายการค่าใช้จ่าย *
                </label>
                <input
                  type="text"
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="เช่น ค่าอาหารโต๊ะจีนมัดจำงวดแรก, ค่าเช่าเครื่องเสียง..."
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-slate-900 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    หมวดหมู่รายจ่าย *
                  </label>
                  <select
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as ExpenseCategoryId)}
                    className="w-full px-3 py-2.5 text-xs sm:text-sm font-medium bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-slate-900 focus:outline-none"
                  >
                    {EXPENSE_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    จำนวนเงิน (บาท) * — พิมพ์ยอดเองได้เลย
                  </label>
                  <CustomAmountInput
                    value={expAmountStr}
                    onChange={setExpAmountStr}
                    placeholder="เช่น 10, 20, 50, 100, 15000"
                    compact
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    วันที่จ่าย
                  </label>
                  <input
                    type="text"
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    placeholder="เช่น 31/10/2569"
                    className="w-full px-3.5 py-2 text-sm font-mono bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-slate-900 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-slate-700">
                    ผู้เบิก / ร้านค้า / หมายเหตุ
                  </label>
                  <input
                    type="text"
                    value={expPayee}
                    onChange={(e) => setExpPayee(e.target.value)}
                    placeholder="เช่น ร้านสมบูรณ์โภชนา"
                    className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-slate-900 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  ลิงก์ใบเสร็จ / แนบรูปสลิปการจ่ายเงิน
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={expReceiptUrl}
                    onChange={(e) => {
                      setExpReceiptUrl(e.target.value);
                      setExpReceiptFileId(undefined);
                    }}
                    placeholder="วาง URL ใบเสร็จ หรือกดปุ่มแนบรูป..."
                    className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-slate-900 focus:outline-none"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl cursor-pointer shrink-0">
                    {isUploadingExpReceipt ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-rose-600" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    {isUploadingExpReceipt ? 'อัปโหลด...' : 'แนบรูป'}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isUploadingExpReceipt}
                      onChange={handleExpenseReceiptUpload}
                      className="hidden"
                    />
                  </label>
                  {expReceiptUrl && (
                    <button
                      type="button"
                      onClick={() => setActiveSlipTarget({ type: 'draft-expense' })}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl cursor-pointer shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      ดูรูป
                    </button>
                  )}
                </div>
              </div>

              {expFormError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2 text-xs font-semibold text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{expFormError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isUploadingExpReceipt}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-xl transition-colors cursor-pointer"
              >
                {editingExpenseId ? (
                  <>
                    <Save className="w-4 h-4" />
                    บันทึกการแก้ไขรายจ่าย
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    บันทึกรายการรายจ่าย
                  </>
                )}
              </button>
            </form>

            {/* Expense Breakdown by Category */}
            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <p className="text-xs font-bold text-slate-500">
                สรุปรายจ่ายแยกตามหมวดหมู่ (% ของรายจ่ายรวมทั้งหมด)
              </p>
              <div className="space-y-2">
                {financialStats.byExpenseCategory.map((cat) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between text-xs py-1.5 px-3 rounded-lg bg-slate-50"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: cat.colorHex }}
                      />
                      <span className="font-medium text-slate-700">
                        {cat.label} ({cat.count})
                      </span>
                    </div>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {formatBaht(cat.amount)}{' '}
                      <span className="text-slate-500 font-semibold">
                        ({formatPercent(cat.amount, financialStats.totalExpense)})
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Expense List */}
          <div className="lg:col-span-7 bg-white border-[2.5px] border-slate-300 rounded-2xl p-6 space-y-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  รายการรายจ่ายทั้งหมด ({filteredExpenses.length} รายการ)
                </h2>
                <p className="text-xs text-slate-500">
                  คลิกแก้ไขหรือลบรายการค่าใช้จ่ายได้ตลอดเวลา
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={expenseSearch}
                    onChange={(e) => setExpenseSearch(e.target.value)}
                    placeholder="ค้นหารายการรายจ่าย..."
                    className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none"
                  />
                </div>
                <select
                  value={expenseFilterCat}
                  onChange={(e) => setExpenseFilterCat(e.target.value)}
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none"
                >
                  <option value="all">ทุกหมวดหมู่</option>
                  {EXPENSE_CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {filteredExpenses.length === 0 ? (
              <div className="py-14 text-center space-y-2 bg-slate-50 rounded-xl border border-slate-200/80">
                <Receipt className="w-8 h-8 text-slate-400 mx-auto" />
                <p className="text-sm font-bold text-slate-700">
                  ยังไม่มีรายการรายจ่ายในระบบ
                </p>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  กรอกฟอร์มทางด้านซ้ายเพื่อเพิ่มค่าสถานที่ ค่าอาหาร ค่าเครื่องเสียง หรือค่าใช้จ่ายอื่นๆ ของงาน
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-[600px] overflow-y-auto pr-1">
                {filteredExpenses.map((exp) => {
                  const catOpt = EXPENSE_CATEGORY_OPTIONS.find((c) => c.id === exp.category);
                  return (
                    <div
                      key={exp.id}
                      className="p-4 rounded-xl border border-slate-200 hover:border-slate-300 bg-white flex flex-wrap items-center justify-between gap-4 transition-colors"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="px-2.5 py-0.5 rounded-md text-[11px] font-bold text-white shrink-0"
                            style={{ backgroundColor: catOpt?.colorHex || '#475569' }}
                          >
                            {exp.categoryLabel}
                          </span>
                          <span className="text-xs font-mono text-slate-400">
                            วันที่: {exp.expenseDate || '-'}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-slate-900">{exp.title}</p>
                        {exp.payeeOrNote && (
                          <p className="text-xs text-slate-500">
                            ผู้เบิก/หมายเหตุ: {exp.payeeOrNote}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <p className="text-base font-extrabold font-mono tabular-nums text-rose-600">
                            -{formatBaht(exp.amount)}
                          </p>
                          {exp.receiptUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setActiveSlipTarget({ type: 'expense', expenseId: exp.id })
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 px-2 py-0.5 rounded-md mt-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              ดูรูปใบเสร็จ
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleStartEditExpense(exp)}
                            title="แก้ไขรายการนี้"
                            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpenseClick(exp.id)}
                            title={
                              confirmDeleteExpenseId === exp.id
                                ? 'คลิกอีกครั้งเพื่อยืนยันการลบ'
                                : 'ลบรายการนี้'
                            }
                            className={`rounded-lg cursor-pointer transition-colors ${
                              confirmDeleteExpenseId === exp.id
                                ? 'px-2.5 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700'
                                : 'p-2 text-slate-400 hover:text-red-600 hover:bg-red-50'
                            }`}
                          >
                            {confirmDeleteExpenseId === exp.id ? (
                              'ยืนยันลบ?'
                            ) : (
                              <Trash2 className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: TABLE BOOKING MANAGER */}
      {subTab === 'bookings' && (
        <div className="bg-white border-[2.5px] border-slate-300 rounded-2xl p-6 space-y-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTableFilterCat('all')}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  tableFilterCat === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                ทุกโซน ({records.length})
              </button>
              {categories.map((cat) => {
                const count = records.filter((r) => r.categoryId === cat.id).length;
                const active = tableFilterCat === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setTableFilterCat(cat.id)}
                    className="px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer"
                    style={{
                      backgroundColor: active ? cat.colorHex : `${cat.colorHex}18`,
                      color: active ? '#FFFFFF' : cat.colorHex,
                    }}
                  >
                  โซน {cat.name} ({count} · {formatPercent(count, records.length)})
                  </button>
                );
              })}

              {/* Booking, Payment, Ticket & Check-In Filter Switcher */}
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl ml-1">
                <button
                  type="button"
                  onClick={() => setTableCheckInFilter('all')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tableCheckInFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ทั้งหมด (100%)
                </button>
                <button
                  type="button"
                  onClick={() => setTableCheckInFilter('booked')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tableCheckInFilter === 'booked'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  จองแล้ว ({records.filter((r) => isActiveBookedSeat(r)).length})
                </button>
                <button
                  type="button"
                  onClick={() => setTableCheckInFilter('unbooked')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tableCheckInFilter === 'unbooked'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ว่าง ({records.filter((r) => !isActiveBookedSeat(r)).length})
                </button>
                <button
                  type="button"
                  onClick={() => setTableCheckInFilter('paid')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tableCheckInFilter === 'paid'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ชำระแล้ว ({records.filter((r) => r.isPaid).length})
                </button>
                <button
                  type="button"
                  onClick={() => setTableCheckInFilter('unpaid')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tableCheckInFilter === 'unpaid'
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ยังไม่ชำระ ({records.filter((r) => !r.isPaid).length})
                </button>
                <button
                  type="button"
                  onClick={() => setTableCheckInFilter('ticketcollected')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tableCheckInFilter === 'ticketcollected'
                      ? 'bg-violet-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Ticket className="w-3.5 h-3.5" />
                  รับบัตรแล้ว ({records.filter((r) => r.isTicketCollected).length} ·{' '}
                  {formatPercent(
                    records.filter((r) => r.isTicketCollected).length,
                    records.length
                  )}
                  )
                </button>
                <button
                  type="button"
                  onClick={() => setTableCheckInFilter('unticketed')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tableCheckInFilter === 'unticketed'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  รอรับบัตร ({records.filter((r) => !r.isTicketCollected).length} ·{' '}
                  {formatPercent(
                    records.filter((r) => !r.isTicketCollected).length,
                    records.length
                  )}
                  )
                </button>
                <button
                  type="button"
                  onClick={() => setTableCheckInFilter('checkedin')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tableCheckInFilter === 'checkedin'
                      ? 'bg-sky-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  เช็คอินแล้ว ({records.filter((r) => r.isCheckedIn).length} ·{' '}
                  {formatPercent(
                    records.filter((r) => r.isCheckedIn).length,
                    records.length
                  )}
                  )
                </button>
                <button
                  type="button"
                  onClick={() => setTableCheckInFilter('uncheckedin')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tableCheckInFilter === 'uncheckedin'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  รอเช็คอิน ({records.filter((r) => !r.isCheckedIn).length})
                </button>
              </div>

              {/* Payment Method Filter Switcher (Bank Transfer vs Cash) */}
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setTablePaymentFilter('all')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tablePaymentFilter === 'all'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ทุกช่องทาง
                </button>
                <button
                  type="button"
                  onClick={() => setTablePaymentFilter('transfer')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tablePaymentFilter === 'transfer'
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Landmark className="w-3.5 h-3.5" />
                  เงินโอน ({financialStats.transferCount})
                </button>
                <button
                  type="button"
                  onClick={() => setTablePaymentFilter('cash')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    tablePaymentFilter === 'cash'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Banknote className="w-3.5 h-3.5" />
                  เงินสด ({financialStats.cashCount})
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  placeholder="ค้นหาเลขโต๊ะ ชื่อ หรือเบอร์โทร..."
                  className="pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-slate-900 focus:outline-none w-56"
                />
              </div>

              {onRequestMoveTable && (
                <button
                  type="button"
                  onClick={() => onRequestMoveTable()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl cursor-pointer shadow-2xs"
                >
                  <ArrowRightLeft className="w-4 h-4" />
                  ย้าย / สลับโต๊ะ
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setAddTablePrefillDate(undefined);
                  setIsAddingTable(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-xl cursor-pointer shadow-2xs"
              >
                <Plus className="w-4 h-4" />
                เพิ่มโต๊ะใหม่ (รายโต๊ะ / หลายโต๊ะ)
              </button>
            </div>
          </div>

          {/* Multi-Select & Bulk Delete Action Bar */}
          {filteredTables.length > 0 && (
            <div
              className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border-2 transition-colors ${
                effectiveSelectedSeatIds.length > 0
                  ? 'bg-rose-50 border-rose-300'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <CheckSquare
                  className={`w-4 h-4 shrink-0 ${
                    effectiveSelectedSeatIds.length > 0 ? 'text-rose-600' : 'text-slate-500'
                  }`}
                />
                <span className="font-bold text-slate-800">
                  {effectiveSelectedSeatIds.length > 0
                    ? `เลือกโต๊ะไว้แล้ว ${effectiveSelectedSeatIds.length} โต๊ะ`
                    : 'เลือกลบหลายโต๊ะพร้อมกัน:'}
                </span>
                <button
                  type="button"
                  onClick={handleToggleSelectAllFiltered}
                  className="px-2.5 py-1 rounded-lg text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 cursor-pointer transition-colors"
                >
                  {areAllFilteredSelected
                    ? `ยกเลิกเลือกที่แสดง (${filteredTables.length})`
                    : `เลือกทั้งหมดที่แสดง (${filteredTables.length})`}
                </button>
                {unbookedFilteredIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSelectUnbookedFiltered}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 cursor-pointer transition-colors"
                  >
                    เลือกเฉพาะโต๊ะว่าง ({unbookedFilteredIds.length})
                  </button>
                )}
              </div>

              {effectiveSelectedSeatIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClearSeatSelection}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 cursor-pointer transition-colors"
                  >
                    ล้างที่เลือก
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteSeatIds(effectiveSelectedSeatIds)}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-extrabold text-white bg-rose-600 hover:bg-rose-700 shadow-2xs cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    ลบโต๊ะที่เลือก ({effectiveSelectedSeatIds.length} โต๊ะ)
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Table List */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold text-slate-500">
                  <th className="py-3 px-2.5 w-10 text-center">
                    <button
                      type="button"
                      onClick={handleToggleSelectAllFiltered}
                      disabled={filteredTables.length === 0}
                      title={
                        areAllFilteredSelected
                          ? 'ยกเลิกเลือกทั้งหมดที่แสดง'
                          : 'เลือกทั้งหมดที่แสดง'
                      }
                      aria-label="เลือกโต๊ะทั้งหมดที่แสดง"
                      className={`inline-flex items-center justify-center w-5 h-5 rounded border transition-colors cursor-pointer disabled:opacity-40 ${
                        areAllFilteredSelected
                          ? 'bg-rose-600 border-rose-600 text-white'
                          : areSomeFilteredSelected
                            ? 'bg-rose-100 border-rose-500 text-rose-700'
                            : 'bg-white border-slate-300 text-transparent hover:border-slate-500'
                      }`}
                    >
                      {areAllFilteredSelected ? (
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      ) : areSomeFilteredSelected ? (
                        <Minus className="w-3.5 h-3.5 stroke-[3]" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </th>
                  <th className="py-3 px-3">โซน</th>
                  <th className="py-3 px-3">เลขโต๊ะ</th>
                  <th className="py-3 px-3">ชื่อ-นามสกุล ผู้จอง</th>
                  <th className="py-3 px-3">เบอร์โทร</th>
                  <th className="py-3 px-3">ยอดชำระ</th>
                  <th className="py-3 px-3">ช่องทางชำระ (คลิกสลับได้)</th>
                  <th className="py-3 px-3">วันที่โอน/จอง</th>
                  <th className="py-3 px-3">สลิปโอนเงิน</th>
                  <th className="py-3 px-3">สถานะชำระเงิน (คลิกสลับได้)</th>
                  <th className="py-3 px-3">สถานะรับบัตร (คลิกสลับได้)</th>
                  <th className="py-3 px-3">เช็คอินหน้างาน (คลิกสลับได้)</th>
                  <th className="py-3 px-3 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {filteredTables.map((seat) => {
                  const zoneColor = categoryColorMap[seat.categoryId] || '#2563EB';
                  const isSelected = selectedSeatIdSet.has(seat.id);
                  return (
                    <tr
                      key={seat.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isSelected
                          ? 'bg-rose-50/75'
                          : seat.isCheckedIn
                            ? 'bg-sky-50/30'
                            : ''
                      }`}
                    >
                      <td className="py-3 px-2.5 text-center whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleToggleSeatSelection(seat.id)}
                          aria-label={`เลือกโต๊ะ ${seat.tableNumber}`}
                          aria-pressed={isSelected}
                          className={`inline-flex items-center justify-center w-5 h-5 rounded border transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-rose-600 border-rose-600 text-white'
                              : 'bg-white border-slate-300 text-transparent hover:border-rose-400'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </button>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className="px-2.5 py-1 rounded-md text-xs font-bold text-white"
                          style={{ backgroundColor: zoneColor }}
                        >
                          {seat.categoryName}
                        </span>
                      </td>
                      <td
                        className="py-3 px-3 font-mono font-extrabold text-base whitespace-nowrap"
                        style={{ color: zoneColor }}
                      >
                        {seat.tableNumber}
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-900">
                        {seat.fullName || (
                          <span className="text-slate-400 font-normal italic">
                            โต๊ะว่าง
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700">
                        {seat.phone || '-'}
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                        {formatBaht(seat.transferAmount, seat.rawTransferAmount)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {isActiveBookedSeat(seat) || seat.transferAmount > 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              const nextMethod =
                                parsePaymentMethod(seat.paymentMethod) === 'cash'
                                  ? 'transfer'
                                  : 'cash';
                              onUpdateRecord(
                                buildUpdatedSeatRecord(seat, {
                                  paymentMethod: nextMethod,
                                })
                              );
                            }}
                            title="คลิกเพื่อสลับระหว่าง เงินโอน / เงินสด"
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-white cursor-pointer transition-opacity hover:opacity-90 ${
                              parsePaymentMethod(seat.paymentMethod) === 'cash'
                                ? 'bg-emerald-600'
                                : 'bg-blue-600'
                            }`}
                          >
                            {parsePaymentMethod(seat.paymentMethod) === 'cash' ? (
                              <>
                                <Banknote className="w-3.5 h-3.5" />
                                เงินสด
                              </>
                            ) : (
                              <>
                                <Landmark className="w-3.5 h-3.5" />
                                เงินโอน
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-600 whitespace-nowrap">
                        {seat.transferDate || '-'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {seat.slipUrl || seat.slipUrl2 ? (
                          <div className="flex items-center gap-1.5">
                            {seat.slipUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveSlipTarget({
                                    type: 'seat',
                                    seatId: seat.id,
                                    slot: 1,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 cursor-pointer transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                สลิป 1
                              </button>
                            )}
                            {seat.slipUrl2 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveSlipTarget({
                                    type: 'seat',
                                    seatId: seat.id,
                                    slot: 2,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 cursor-pointer transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                สลิป 2
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">ไม่มีสลิป</span>
                        )}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            const nextPaid = !seat.isPaid;
                            onUpdateRecord(
                              buildUpdatedSeatRecord(seat, {
                                isPaid: nextPaid,
                                ...(nextPaid && !hasValidTransferDate(seat.transferDate)
                                  ? { transferDate: getTodayThaiDateString() }
                                  : {}),
                              })
                            );
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold text-white cursor-pointer transition-opacity hover:opacity-90 ${
                            seat.isPaid ? 'bg-emerald-600' : 'bg-red-600'
                          }`}
                        >
                          {seat.isPaid ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              ชำระแล้ว
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3.5 h-3.5" />
                              ยังไม่ชำระ
                            </>
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              const nextCollected = !seat.isTicketCollected;
                              onUpdateRecord(
                                buildUpdatedSeatRecord(seat, {
                                  isTicketCollected: nextCollected,
                                  ticketCollectedAt: nextCollected
                                    ? seat.ticketCollectedAt || formatNowCheckInTimestamp()
                                    : '',
                                  ...(nextCollected && !hasValidTransferDate(seat.transferDate)
                                    ? { transferDate: getTodayThaiDateString() }
                                    : {}),
                                })
                              );
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                              seat.isTicketCollected
                                ? 'bg-violet-600 hover:bg-violet-700 text-white shadow-2xs'
                                : 'bg-slate-100 hover:bg-violet-100 text-slate-700 hover:text-violet-800 border border-slate-200'
                            }`}
                          >
                            <Ticket className="w-3.5 h-3.5" />
                            {seat.isTicketCollected ? 'รับบัตรแล้ว' : 'กดยืนยันรับบัตร'}
                          </button>
                          {seat.isTicketCollected && seat.ticketCollectedAt && (
                            <span className="text-[11px] font-mono text-violet-700 pl-1">
                              {seat.ticketCollectedAt}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              const nextCheckedIn = !seat.isCheckedIn;
                              onUpdateRecord(
                                buildUpdatedSeatRecord(seat, {
                                  isCheckedIn: nextCheckedIn,
                                  checkedInAt: nextCheckedIn
                                    ? seat.checkedInAt || formatNowCheckInTimestamp()
                                    : '',
                                  ...(nextCheckedIn && !hasValidTransferDate(seat.transferDate)
                                    ? { transferDate: getTodayThaiDateString() }
                                    : {}),
                                })
                              );
                            }}
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                              seat.isCheckedIn
                                ? 'bg-sky-600 hover:bg-sky-700 text-white shadow-2xs'
                                : 'bg-slate-100 hover:bg-sky-100 text-slate-700 hover:text-sky-800 border border-slate-200'
                            }`}
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            {seat.isCheckedIn ? 'เช็คอินแล้ว' : 'กดเช็คอินเข้างาน'}
                          </button>
                          {seat.isCheckedIn && seat.checkedInAt && (
                            <span className="text-[11px] font-mono text-sky-700 pl-1">
                              {seat.checkedInAt}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveEditSeatId(seat.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-white rounded-lg cursor-pointer transition-opacity hover:opacity-90"
                            style={{ backgroundColor: zoneColor }}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            แก้ไข
                          </button>
                          {onRequestMoveTable && isActiveBookedSeat(seat) && (
                            <button
                              type="button"
                              onClick={() => onRequestMoveTable(seat)}
                              title="ย้ายหรือสลับโต๊ะนี้"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg cursor-pointer transition-colors"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              ย้ายโต๊ะ
                            </button>
                          )}
                          {isActiveBookedSeat(seat) && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateRecord(
                                  buildUpdatedSeatRecord(seat, {
                                    fullName: '',
                                    phone: '',
                                    transferAmount: 0,
                                    rawTransferAmount: '',
                                    paymentMethod: 'transfer',
                                    transferDate: '',
                                    slipUrl: '',
                                    slipFileId: undefined,
                                    slipUrl2: '',
                                    slipFileId2: undefined,
                                    rawPaidStatus: 'FALSE',
                                    isPaid: false,
                                    isBooked: false,
                                    isCheckedIn: false,
                                    checkedInAt: '',
                                    isTicketCollected: false,
                                    ticketCollectedAt: '',
                                    note: '',
                                  })
                                )
                              }
                              title="ล้างข้อมูลผู้จอง (คืนโต๊ะว่าง)"
                              className="p-1.5 text-amber-700 hover:bg-amber-50 rounded-lg cursor-pointer"
                            >
                              <RotateCcw className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteSeatClick(seat.id)}
                            title="ลบโต๊ะนี้ (มีหน้าต่างยืนยัน)"
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 3: DAILY BOOKING STATUS */}
      {subTab === 'daily' && (
        <DailyBookingStatusSection
          records={records}
          categories={categories}
          walkInSales={walkInSales}
          onSelectSeat={(seat) => setActiveEditSeatId(seat.id)}
          onUpdateRecord={onUpdateRecord}
          onRequestAddTable={(prefillDate) => {
            setAddTablePrefillDate(prefillDate);
            setIsAddingTable(true);
          }}
        />
      )}

      {/* Zone-Colored Popup Modal when editing a seat from the table manager */}
      <SeatDetailModal
        record={activeEditSeat}
        categoryColor={
          activeEditSeat
            ? categoryColorMap[activeEditSeat.categoryId] || '#2563EB'
            : '#2563EB'
        }
        categoryColorMap={categoryColorMap}
        concertName={concertName}
        concertDefaultPrice={concertDefaultPrice}
        onUpdateRecord={onUpdateRecord}
        onDeleteRecord={onDeleteRecord}
        onRequestMoveTable={
          onRequestMoveTable ? (rec) => onRequestMoveTable(rec) : undefined
        }
        defaultEditing={true}
        onClose={() => setActiveEditSeatId(null)}
      />

      {/* Slip / Receipt Image Popup Modal */}
      <SlipPreviewModal
        preview={activeSlipPreview}
        onClose={() => setActiveSlipTarget(null)}
      />

      {/* Zone-Colored Add Table Modal (Single & Batch Range) */}
      <AddTableModal
        isOpen={isAddingTable}
        categories={categories}
        existingRecords={records}
        initialCategoryId={
          tableFilterCat !== 'all' ? tableFilterCat : categories[0]?.id
        }
        initialTransferDate={addTablePrefillDate}
        concertName={concertName}
        concertDefaultPrice={concertDefaultPrice}
        onAddRecord={onAddRecord}
        onAddMultipleRecords={onAddMultipleRecords}
        onClose={() => {
          setIsAddingTable(false);
          setAddTablePrefillDate(undefined);
        }}
      />

      {/* Confirm Delete Selected / Single Tables Modal */}
      <ConfirmDeleteTablesModal
        isOpen={Boolean(pendingDeleteSeatIds && pendingDeleteTables.length > 0)}
        tables={pendingDeleteTables}
        categoryColorMap={categoryColorMap}
        concertName={concertName}
        onConfirm={handleConfirmDeleteTables}
        onCancel={() => setPendingDeleteSeatIds(null)}
      />
    </div>
  );
};
