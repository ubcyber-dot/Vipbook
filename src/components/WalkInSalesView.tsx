import React, { useEffect, useMemo, useState } from 'react';
import {
  Ticket,
  Banknote,
  Landmark,
  Coins,
  Plus,
  Minus,
  Upload,
  Eye,
  Pencil,
  Trash2,
  Save,
  Search,
  Calendar,
  CalendarDays,
  X,
  RefreshCw,
  Cloud,
  AlertCircle,
  CheckCircle2,
  Clock,
  QrCode,
  UserCheck,
} from 'lucide-react';
import { PaymentMethod, WalkInSaleRecord } from '../types/booking';
import { parsePaymentMethod } from '../utils/excelTemplate';
import { sanitizeSafeUrl, uploadImageWithDriveFallback } from '../utils/media';
import {
  getTodayLocalIsoDateKey,
  getTodayThaiDateString,
  isoDateToThaiInputString,
  parseBookingDay,
  toArabicDigits,
} from '../utils/dateAndTable';
import {
  generate16DigitTicketCode,
  getNextWalkInSequenceNumber,
  getWalkInBarcodeCode,
} from '../utils/ticketCode';
import {
  DEFAULT_DRIVE_IMAGES_FOLDER_NAME,
  DriveConnectionState,
  getDriveConnectionState,
  subscribeDriveConnection,
} from '../services/googleDriveGis';
import { formatBaht, formatNowCheckInTimestamp } from './BookingCard';
import { CustomAmountInput } from './CustomAmountInput';
import { SlipPreviewModal, SlipPreviewData } from './SlipPreviewModal';
import { TicketBarcodeQrCard } from './TicketBarcodeQrCard';

interface WalkInSalesViewProps {
  walkInSales: WalkInSaleRecord[];
  concertName?: string;
  concertEventDate?: string;
  concertDefaultPrice?: number;
  driveConnection?: DriveConnectionState;
  onAddWalkInSale: (sale: Omit<WalkInSaleRecord, 'id' | 'createdAt'>) => void;
  onUpdateWalkInSale: (sale: WalkInSaleRecord) => void;
  onDeleteWalkInSale: (saleId: string) => void;
  onOpenDriveModal?: () => void;
}

const QUICK_QTY_CHIPS = [1, 2, 3, 4, 5, 10];
const WALKIN_PRICE_CHIPS = [10, 20, 50, 100, 200, 500, 1000];

function getNowTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function parseNonNegativeNumber(raw: string): number {
  const cleaned = toArabicDigits(String(raw || ''))
    .replace(/[,฿\s]|บาท/gi, '')
    .trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) / 100 : 0;
}

export const WalkInSalesView: React.FC<WalkInSalesViewProps> = ({
  walkInSales,
  concertName,
  concertEventDate,
  concertDefaultPrice,
  driveConnection,
  onAddWalkInSale,
  onUpdateWalkInSale,
  onDeleteWalkInSale,
  onOpenDriveModal,
}) => {
  const [internalDriveState, setInternalDriveState] = useState<DriveConnectionState>(() =>
    getDriveConnectionState()
  );

  useEffect(() => {
    if (driveConnection) return;
    setInternalDriveState(getDriveConnectionState());
    return subscribeDriveConnection((next) => setInternalDriveState(next));
  }, [driveConnection]);
  // Fast POS Form State
  const [editingSaleId, setEditingSaleId] = useState<string | null>(null);
  const [quantityStr, setQuantityStr] = useState<string>('1');
  const [pricingMode, setPricingMode] = useState<'unit' | 'total'>('unit');
  const [amountInputStr, setAmountInputStr] = useState<string>(() =>
    concertDefaultPrice && concertDefaultPrice > 0 ? String(concertDefaultPrice) : ''
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [saleDate, setSaleDate] = useState<string>(() => getTodayThaiDateString());
  const [saleTime, setSaleTime] = useState<string>(() => getNowTimeHHMM());
  const [customerNote, setCustomerNote] = useState<string>('');
  const [slipUrl, setSlipUrl] = useState<string>('');
  const [slipFileId, setSlipFileId] = useState<string | undefined>(undefined);
  const [isUploadingSlip, setIsUploadingSlip] = useState<boolean>(false);
  const [slipUploadNotice, setSlipUploadNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successFlash, setSuccessFlash] = useState<string | null>(null);

  // Live Log Filters
  const [selectedIsoDate, setSelectedIsoDate] = useState<string>('');
  const [filterMethod, setFilterMethod] = useState<'all' | 'transfer' | 'cash'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Slip Preview State
  const [activeSlipTarget, setActiveSlipTarget] = useState<
    { type: 'draft' } | { type: 'record'; saleId: string } | null
  >(null);

  // Barcode / QR Pass Modal State for Walk-in log items
  const [activePassSaleId, setActivePassSaleId] = useState<string | null>(null);

  useEffect(() => {
    if (!activePassSaleId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActivePassSaleId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePassSaleId]);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const t = window.setTimeout(() => setConfirmDeleteId(null), 4000);
    return () => window.clearTimeout(t);
  }, [confirmDeleteId]);

  useEffect(() => {
    if (!successFlash) return;
    const t = window.setTimeout(() => setSuccessFlash(null), 3200);
    return () => window.clearTimeout(t);
  }, [successFlash]);

  const parsedQty = useMemo(() => {
    const cleaned = toArabicDigits(quantityStr).replace(/\D+/g, '');
    const n = parseInt(cleaned, 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [quantityStr]);

  const parsedAmountInput = useMemo(
    () => parseNonNegativeNumber(amountInputStr),
    [amountInputStr]
  );

  const computedUnitPrice = useMemo(() => {
    if (pricingMode === 'unit') return parsedAmountInput;
    return parsedQty > 0 ? Math.round((parsedAmountInput / parsedQty) * 100) / 100 : 0;
  }, [pricingMode, parsedAmountInput, parsedQty]);

  const computedTotalAmount = useMemo(() => {
    if (pricingMode === 'total') return parsedAmountInput;
    return Math.round(parsedAmountInput * parsedQty * 100) / 100;
  }, [pricingMode, parsedAmountInput, parsedQty]);

  const todayIso = getTodayLocalIsoDateKey();
  const driveState = driveConnection ?? internalDriveState;

  // Filtered sales for the live log
  const filteredSales = useMemo(() => {
    const q = toArabicDigits(searchQuery.trim()).toLowerCase();
    return walkInSales.filter((sale) => {
      if (selectedIsoDate) {
        const parsedDay = parseBookingDay(sale.saleDate || sale.createdAt);
        if (parsedDay.isoDate !== selectedIsoDate) return false;
      }
      if (filterMethod !== 'all' && parsePaymentMethod(sale.paymentMethod) !== filterMethod) {
        return false;
      }
      if (q) {
        const hay = [
          sale.customerNote || '',
          sale.saleDate || '',
          sale.saleTime || '',
          sale.barcodeCode || '',
          String(sale.totalAmount || 0),
          String(sale.quantity || 0),
          parsePaymentMethod(sale.paymentMethod) === 'cash' ? 'เงินสด cash' : 'เงินโอน transfer',
        ]
          .join(' ')
          .toLowerCase();
        if (!toArabicDigits(hay).includes(q)) return false;
      }
      return true;
    });
  }, [walkInSales, selectedIsoDate, filterMethod, searchQuery]);

  const draftBarcodeCode = useMemo(() => {
    if (editingSaleId) {
      const existing = walkInSales.find((s) => s.id === editingSaleId);
      if (existing) return getWalkInBarcodeCode(existing, 1);
    }
    const nextSeq = getNextWalkInSequenceNumber(walkInSales, saleDate);
    return generate16DigitTicketCode({
      dateStr: saleDate,
      isWalkIn: true,
      sequenceNumber: nextSeq,
    });
  }, [editingSaleId, walkInSales, saleDate]);

  const activePassSale = useMemo(
    () => walkInSales.find((s) => s.id === activePassSaleId) || null,
    [walkInSales, activePassSaleId]
  );

  // Overall Walk-in Summary for Active Concert
  const overallSummary = useMemo(() => {
    let totalTickets = 0;
    let totalRevenue = 0;
    let cashTotal = 0;
    let cashTickets = 0;
    let cashOrders = 0;
    let transferTotal = 0;
    let transferTickets = 0;
    let transferOrders = 0;

    for (const s of walkInSales) {
      const rawQty = Number(s.quantity);
      const rawAmt = Number(s.totalAmount);
      const qty = Number.isFinite(rawQty) && rawQty > 0 ? Math.floor(rawQty) : 0;
      const amt = Number.isFinite(rawAmt) && rawAmt >= 0 ? rawAmt : 0;
      totalTickets += qty;
      totalRevenue += amt;
      if (parsePaymentMethod(s.paymentMethod) === 'cash') {
        cashTotal += amt;
        cashTickets += qty;
        cashOrders += 1;
      } else {
        transferTotal += amt;
        transferTickets += qty;
        transferOrders += 1;
      }
    }

    return {
      totalOrders: walkInSales.length,
      totalTickets,
      totalRevenue,
      cashTotal,
      cashTickets,
      cashOrders,
      transferTotal,
      transferTickets,
      transferOrders,
    };
  }, [walkInSales]);

  // Filtered log subtotal (helpful when filtering by a specific calendar date)
  const filteredSummary = useMemo(() => {
    let tickets = 0;
    let total = 0;
    let cash = 0;
    let transfer = 0;
    for (const s of filteredSales) {
      const rawQty = Number(s.quantity);
      const rawAmt = Number(s.totalAmount);
      const qty = Number.isFinite(rawQty) && rawQty > 0 ? Math.floor(rawQty) : 0;
      const amt = Number.isFinite(rawAmt) && rawAmt >= 0 ? rawAmt : 0;
      tickets += qty;
      total += amt;
      if (parsePaymentMethod(s.paymentMethod) === 'cash') {
        cash += amt;
      } else {
        transfer += amt;
      }
    }
    return { tickets, total, cash, transfer };
  }, [filteredSales]);

  const activeSlipPreview: SlipPreviewData | null = useMemo(() => {
    if (!activeSlipTarget) return null;
    if (activeSlipTarget.type === 'draft') {
      if (!slipUrl) return null;
      return {
        slipUrl,
        title: `สลิปขายบัตร Walk-in (${parsedQty || 1} ใบ)`,
        subtitle: customerNote || undefined,
        badgeText: `Walk-in · ${paymentMethod === 'cash' ? 'เงินสด' : 'เงินโอน'}`,
        accentColor: '#0D9488',
        amountText: computedTotalAmount > 0 ? formatBaht(computedTotalAmount) : undefined,
        dateText: `${saleDate}${saleTime ? ` ${saleTime}` : ''}`,
        concertName,
        onReplaceSlipUrl: (newUrl, newFileId) => {
          setSlipUrl(newUrl);
          setSlipFileId(newFileId);
        },
      };
    }

    const sale = walkInSales.find((s) => s.id === activeSlipTarget.saleId);
    if (!sale || !sale.slipUrl) return null;
    return {
      slipUrl: sale.slipUrl,
      title: `สลิปขายบัตร Walk-in — ${sale.quantity} ใบ`,
      subtitle: sale.customerNote || undefined,
      badgeText: `Walk-in · ${parsePaymentMethod(sale.paymentMethod) === 'cash' ? 'เงินสด' : 'เงินโอน'}`,
      accentColor: '#0D9488',
      amountText: formatBaht(sale.totalAmount),
      dateText: `${sale.saleDate || '-'}${sale.saleTime ? ` ${sale.saleTime}` : ''}`,
      concertName,
      onReplaceSlipUrl: (newUrl, newFileId) =>
        onUpdateWalkInSale({
          ...sale,
          slipUrl: newUrl,
          slipFileId: newFileId,
        }),
    };
  }, [
    activeSlipTarget,
    slipUrl,
    parsedQty,
    customerNote,
    paymentMethod,
    computedTotalAmount,
    saleDate,
    saleTime,
    concertName,
    walkInSales,
    onUpdateWalkInSale,
  ]);

  const resetForm = (preserveUnitPrice = true) => {
    setEditingSaleId(null);
    setQuantityStr('1');
    if (!preserveUnitPrice) {
      setAmountInputStr(
        concertDefaultPrice && concertDefaultPrice > 0 ? String(concertDefaultPrice) : ''
      );
      setPricingMode('unit');
    } else if (pricingMode === 'total') {
      setAmountInputStr('');
    }
    setSaleDate(getTodayThaiDateString());
    setSaleTime(getNowTimeHHMM());
    setCustomerNote('');
    setSlipUrl('');
    setSlipFileId(undefined);
    setSlipUploadNotice(null);
    setFormError(null);
  };

  const handleAdjustQty = (delta: number) => {
    const next = Math.max(1, (parsedQty || 1) + delta);
    setQuantityStr(String(next));
  };

  const handlePricingModeSwitch = (nextMode: 'unit' | 'total') => {
    if (nextMode === pricingMode) return;
    if (nextMode === 'total' && computedTotalAmount > 0) {
      setAmountInputStr(String(computedTotalAmount));
    } else if (nextMode === 'unit' && computedUnitPrice > 0) {
      setAmountInputStr(String(computedUnitPrice));
    }
    setPricingMode(nextMode);
  };

  const handleSlipFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setSlipUploadNotice(null);
    setIsUploadingSlip(true);
    try {
      const uploaded = await uploadImageWithDriveFallback(file, {
        concertName,
        labelPrefix: 'WalkIn_Slip',
      });
      setSlipUrl(uploaded.url);
      setSlipFileId(uploaded.fileId);
      setSlipUploadNotice(
        uploaded.uploadedToDrive
          ? `อัปโหลดสลิปเข้าโฟลเดอร์ "${DEFAULT_DRIVE_IMAGES_FOLDER_NAME}" บน Google Drive แล้ว`
          : 'แนบรูปสลิปในเครื่องแล้ว (เชื่อมต่อ Google Drive เพื่อเก็บแยกโฟลเดอร์อัตโนมัติ)'
      );
    } catch (err: any) {
      setFormError(err?.message || 'ไม่สามารถอ่านหรืออัปโหลดรูปสลิปได้');
    } finally {
      setIsUploadingSlip(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (parsedQty <= 0) {
      setFormError('กรุณาระบุจำนวนบัตรอย่างน้อย 1 ใบ');
      return;
    }

    const cleanedAmountRaw = toArabicDigits(String(amountInputStr || ''))
      .replace(/[,฿\s]|บาท/gi, '')
      .trim();
    const strictParsedAmount = cleanedAmountRaw === '' ? NaN : Number(cleanedAmountRaw);
    if (
      cleanedAmountRaw === '' ||
      !Number.isFinite(strictParsedAmount) ||
      strictParsedAmount < 0 ||
      !Number.isFinite(computedTotalAmount) ||
      computedTotalAmount < 0
    ) {
      setFormError('กรุณาระบุราคาต่อใบหรือยอดเงินรวมที่ถูกต้อง (เช่น 10, 20, 50, 100)');
      return;
    }

    const trimmedSlip = slipUrl.trim();
    const safeSlip = sanitizeSafeUrl(trimmedSlip);
    if (trimmedSlip && !safeSlip) {
      setFormError('ลิงก์สลิปไม่ถูกต้อง (ต้องขึ้นต้นด้วย https://, http:// หรืออัปโหลดรูปภาพ)');
      return;
    }

    const cleanDate = saleDate.trim() || getTodayThaiDateString();
    const cleanTime = saleTime.trim() || getNowTimeHHMM();

    if (editingSaleId) {
      const existing = walkInSales.find((s) => s.id === editingSaleId);
      if (existing) {
        onUpdateWalkInSale({
          ...existing,
          quantity: parsedQty,
          unitPrice: computedUnitPrice,
          totalAmount: computedTotalAmount,
          pricingMode,
          paymentMethod,
          saleDate: cleanDate,
          saleTime: cleanTime,
          slipUrl: safeSlip,
          slipFileId: safeSlip ? slipFileId : undefined,
          customerNote: customerNote.trim(),
          barcodeCode: existing.barcodeCode || draftBarcodeCode,
        });
        setSuccessFlash(
          `แก้ไขรายการขายบัตร Walk-in (${parsedQty} ใบ · ${formatBaht(computedTotalAmount)}) เรียบร้อยแล้ว`
        );
      }
      resetForm(false);
    } else {
      onAddWalkInSale({
        quantity: parsedQty,
        unitPrice: computedUnitPrice,
        totalAmount: computedTotalAmount,
        pricingMode,
        paymentMethod,
        saleDate: cleanDate,
        saleTime: cleanTime,
        slipUrl: safeSlip,
        slipFileId: safeSlip ? slipFileId : undefined,
        customerNote: customerNote.trim(),
        barcodeCode: draftBarcodeCode,
        isCheckedIn: false,
        checkedInAt: '',
      });
      setSuccessFlash(
        `บันทึกขายบัตร Walk-in ${parsedQty} ใบ (${paymentMethod === 'cash' ? 'เงินสด' : 'เงินโอน'} · ${formatBaht(computedTotalAmount)}) · รหัส ${draftBarcodeCode} แล้ว!`
      );
      resetForm(true);
    }
  };

  const handleStartEdit = (sale: WalkInSaleRecord) => {
    setEditingSaleId(sale.id);
    setQuantityStr(String(sale.quantity || 1));
    setPricingMode(sale.pricingMode === 'total' ? 'total' : 'unit');
    setAmountInputStr(
      String(sale.pricingMode === 'total' ? sale.totalAmount : sale.unitPrice)
    );
    setPaymentMethod(parsePaymentMethod(sale.paymentMethod));
    setSaleDate(sale.saleDate || getTodayThaiDateString());
    setSaleTime(sale.saleTime || '');
    setCustomerNote(sale.customerNote || '');
    setSlipUrl(sale.slipUrl || '');
    setSlipFileId(sale.slipFileId);
    setSlipUploadNotice(null);
    setFormError(null);
  };

  const handleDeleteClick = (saleId: string) => {
    if (confirmDeleteId !== saleId) {
      setConfirmDeleteId(saleId);
      return;
    }
    setConfirmDeleteId(null);
    if (editingSaleId === saleId) {
      resetForm(false);
    }
    onDeleteWalkInSale(saleId);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-teal-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Ticket className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
              จำหน่ายบัตร Walk-in{concertName ? ` — ${concertName}` : ''}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              {concertEventDate ? `วันจัดงาน: ${concertEventDate} · ` : ''}
              บันทึกการขายบัตรหน้างานแบบรวดเร็ว แยกยอดเงินสด / เงินโอน และรวมเข้าสรุปรายวันและ Dashboard อัตโนมัติ
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {driveState.connected && !driveState.needsReauth ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-300">
              <Cloud className="w-3.5 h-3.5 text-emerald-600" />
              สลิปอัปโหลดเข้าโฟลเดอร์ Drive ({DEFAULT_DRIVE_IMAGES_FOLDER_NAME}) อัตโนมัติ
            </span>
          ) : (
            onOpenDriveModal && (
              <button
                type="button"
                onClick={onOpenDriveModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 cursor-pointer transition-colors"
              >
                <Cloud className="w-3.5 h-3.5" />
                เชื่อมต่อ Drive เพื่อเก็บรูปสลิปแยกโฟลเดอร์
              </button>
            )
          )}
        </div>
      </div>

      {/* Top 4 KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border-[2.5px] border-teal-400 rounded-2xl p-5 flex items-center justify-between gap-3 shadow-xs">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-bold text-teal-900">จำนวนบัตร Walk-in ที่ขายได้</p>
            <p className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-teal-700">
              {overallSummary.totalTickets.toLocaleString('th-TH')} ใบ
            </p>
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {overallSummary.totalOrders.toLocaleString('th-TH')} รายการขาย
            </p>
          </div>
          <span className="p-3 rounded-xl bg-teal-50 text-teal-600 border-2 border-teal-200 shrink-0">
            <Ticket className="w-6 h-6" />
          </span>
        </div>

        <div className="bg-emerald-50/75 border-[2.5px] border-emerald-400 rounded-2xl p-5 flex items-center justify-between gap-3 shadow-xs">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-extrabold text-emerald-950">ยอดเงินสด Walk-in (Cash)</p>
            <p className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-emerald-800">
              {formatBaht(overallSummary.cashTotal)}
            </p>
            <p className="text-xs text-emerald-800/80 font-mono tabular-nums">
              {overallSummary.cashTickets.toLocaleString('th-TH')} ใบ ({overallSummary.cashOrders} รายการ)
            </p>
          </div>
          <span className="p-3 rounded-xl bg-white text-emerald-600 border-2 border-emerald-200 shrink-0">
            <Banknote className="w-6 h-6" />
          </span>
        </div>

        <div className="bg-blue-50/75 border-[2.5px] border-blue-400 rounded-2xl p-5 flex items-center justify-between gap-3 shadow-xs">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-extrabold text-blue-950">ยอดเงินโอน Walk-in (Transfer)</p>
            <p className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-blue-800">
              {formatBaht(overallSummary.transferTotal)}
            </p>
            <p className="text-xs text-blue-800/80 font-mono tabular-nums">
              {overallSummary.transferTickets.toLocaleString('th-TH')} ใบ ({overallSummary.transferOrders} รายการ)
            </p>
          </div>
          <span className="p-3 rounded-xl bg-white text-blue-600 border-2 border-blue-200 shrink-0">
            <Landmark className="w-6 h-6" />
          </span>
        </div>

        <div className="bg-slate-900 text-white border-[2.5px] border-slate-700 rounded-2xl p-5 flex items-center justify-between gap-3 shadow-xs">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-extrabold text-slate-300">ยอดขายบัตร Walk-in รวม</p>
            <p className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-white">
              {formatBaht(overallSummary.totalRevenue)}
            </p>
            <p className="text-xs text-teal-300 font-mono tabular-nums">
              รวมเข้า Dashboard &amp; รายวันแล้ว
            </p>
          </div>
          <span className="p-3 rounded-xl bg-white/10 text-teal-300 border border-white/20 shrink-0">
            <Coins className="w-6 h-6" />
          </span>
        </div>
      </section>

      {/* Main 2-Column Workspace: Fast POS Entry (Left) + Live Sales Log (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Fast Walk-in Entry / Edit Form */}
        <div className="lg:col-span-5 bg-white border-[2.5px] border-teal-400 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Ticket className="w-4 h-4 text-teal-600" />
                {editingSaleId ? 'แก้ไขรายการขายบัตร Walk-in' : 'บันทึกขายบัตร Walk-in ด่วน'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                พิมพ์จำนวนเงินเองได้อย่างอิสระ (เช่น 10, 20, 50, 100) หรือกดปุ่มลัด
              </p>
            </div>
            {editingSaleId && (
              <button
                type="button"
                onClick={() => resetForm(false)}
                className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
              >
                ยกเลิกแก้ไข
              </button>
            )}
          </div>

          {successFlash && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 flex items-center gap-2 text-xs font-bold text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successFlash}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* 1. Quantity Stepper + Quick Chips */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                จำนวนบัตร (ใบ) *
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAdjustQty(-1)}
                  className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 flex items-center justify-center text-slate-800 cursor-pointer shrink-0"
                  aria-label="ลดจำนวนบัตร"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  value={quantityStr}
                  onChange={(e) => {
                    const digits = toArabicDigits(e.target.value).replace(/\D+/g, '');
                    setQuantityStr(digits);
                  }}
                  placeholder="1"
                  className="flex-1 text-center py-2 text-lg font-extrabold font-mono tabular-nums bg-white border-2 border-slate-300 rounded-xl focus:border-teal-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleAdjustQty(1)}
                  className="w-10 h-10 rounded-xl bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center cursor-pointer shrink-0"
                  aria-label="เพิ่มจำนวนบัตร"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_QTY_CHIPS.map((qty) => (
                  <button
                    key={qty}
                    type="button"
                    onClick={() => setQuantityStr(String(qty))}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer tabular-nums ${
                      parsedQty === qty
                        ? 'bg-teal-600 text-white border-teal-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-teal-50 hover:border-teal-300'
                    }`}
                  >
                    {qty} ใบ
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Pricing Mode Toggle + Free-form Custom Amount Input */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700">
                  {pricingMode === 'unit' ? 'ราคาต่อใบ (บาท) *' : 'ยอดเงินรวมทั้งหมด (บาท) *'}
                </label>
                <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => handlePricingModeSwitch('unit')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      pricingMode === 'unit'
                        ? 'bg-teal-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    ราคาต่อใบ × จำนวน
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePricingModeSwitch('total')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      pricingMode === 'total'
                        ? 'bg-teal-600 text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    ใส่ยอดรวมเองโดยตรง
                  </button>
                </div>
              </div>

              <CustomAmountInput
                value={amountInputStr}
                onChange={setAmountInputStr}
                placeholder={
                  pricingMode === 'unit'
                    ? 'พิมพ์ราคาต่อใบ เช่น 10, 20, 50, 100, 300...'
                    : 'พิมพ์ยอดรวมทั้งหมด เช่น 10, 20, 50, 100, 500...'
                }
                defaultPrice={concertDefaultPrice}
                quickChips={WALKIN_PRICE_CHIPS}
              />

              {/* Live Calculated Total Preview Box */}
              <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-between gap-2">
                <div className="text-xs text-teal-900">
                  <span className="font-bold">สรุปยอดสุทธิรายการนี้</span>
                  <p className="text-[11px] font-mono text-teal-700 mt-0.5">
                    {parsedQty} ใบ × {formatBaht(computedUnitPrice)} / ใบ
                  </p>
                </div>
                <span className="text-xl font-extrabold font-mono tabular-nums text-teal-800">
                  {formatBaht(computedTotalAmount)}
                </span>
              </div>
            </div>

            {/* 3. Payment Method Selector (Cash vs Bank Transfer) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                ช่องทางชำระเงิน *
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('cash')}
                  className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-extrabold border-2 transition-all cursor-pointer ${
                    paymentMethod === 'cash'
                      ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-emerald-50'
                  }`}
                >
                  <Banknote className="w-4 h-4" />
                  เงินสด (Cash)
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod('transfer')}
                  className={`inline-flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-extrabold border-2 transition-all cursor-pointer ${
                    paymentMethod === 'transfer'
                      ? 'bg-blue-600 text-white border-blue-700 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50'
                  }`}
                >
                  <Landmark className="w-4 h-4" />
                  เงินโอน (Transfer)
                </button>
              </div>
            </div>

            {/* 4. Sale Date & Time */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  วันที่ขาย (ลงวันนี้อัตโนมัติ)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={saleDate}
                    onChange={(e) => setSaleDate(e.target.value)}
                    placeholder="เช่น 29/11/2569"
                    className="flex-1 min-w-0 px-3 py-2 text-xs font-mono font-bold bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-teal-600 focus:outline-none"
                  />
                  <label
                    title="เลือกจากปฏิทิน"
                    className="relative p-2 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl cursor-pointer shrink-0"
                  >
                    <CalendarDays className="w-4 h-4 text-teal-700" />
                    <input
                      type="date"
                      value={parseBookingDay(saleDate).isoDate || ''}
                      onChange={(e) => {
                        const formatted = isoDateToThaiInputString(e.target.value);
                        if (formatted) setSaleDate(formatted);
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  เวลาขาย
                </label>
                <div className="relative">
                  <Clock className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={saleTime}
                    onChange={(e) => setSaleTime(e.target.value)}
                    placeholder="เช่น 19:30"
                    className="w-full pl-8 pr-3 py-2 text-xs font-mono font-bold bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-teal-600 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* 5. Customer Note */}
            <div className="space-y-1">
              <label className="block text-xs font-bold text-slate-700">
                หมายเหตุ / ชื่อลูกค้า (ไม่บังคับ)
              </label>
              <input
                type="text"
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder="เช่น ลูกค้าหน้าประตู, คุณสมชาย, โปรโมชั่นหน้างาน..."
                className="w-full px-3.5 py-2 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-teal-600 focus:outline-none"
              />
            </div>

            {/* 6. Optional Slip Image Upload (auto-uploads to Drive Image Folder) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">
                แนบรูปสลิป / หลักฐาน (ไม่บังคับ — เก็บแยกโฟลเดอร์บน Drive)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={slipUrl}
                  onChange={(e) => {
                    setSlipUrl(e.target.value);
                    setSlipFileId(undefined);
                  }}
                  placeholder="วางลิงก์สลิป หรือกดแนบรูป..."
                  className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-teal-600 focus:outline-none"
                />
                <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl cursor-pointer shrink-0">
                  {isUploadingSlip ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-teal-600" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  {isUploadingSlip ? 'อัปโหลด...' : 'แนบรูป'}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isUploadingSlip}
                    onChange={handleSlipFileUpload}
                    className="hidden"
                  />
                </label>
                {slipUrl && (
                  <button
                    type="button"
                    onClick={() => setActiveSlipTarget({ type: 'draft' })}
                    className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl cursor-pointer shrink-0"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    ดูรูป
                  </button>
                )}
              </div>
              {slipUploadNotice && (
                <p className="text-[11px] font-semibold text-emerald-700 flex items-center gap-1">
                  <Cloud className="w-3 h-3 shrink-0" />
                  {slipUploadNotice}
                </p>
              )}
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-center gap-2 text-xs font-semibold text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Live Walk-in Barcode & QR Code Preview (Zone 03) */}
            <TicketBarcodeQrCard
              code={draftBarcodeCode}
              title={`บัตร Walk-in (${parsedQty || 1} ใบ)`}
              subtitle={customerNote.trim() || 'ลูกค้าหน้างาน'}
              badgeText={`Walk-in (03) · ${paymentMethod === 'cash' ? 'เงินสด' : 'เงินโอน'}`}
              accentColor="#0D9488"
              concertName={concertName}
              compact
            />

            <button
              type="submit"
              disabled={isUploadingSlip}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-extrabold text-white bg-teal-600 hover:bg-teal-700 disabled:opacity-50 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              {editingSaleId ? (
                <>
                  <Save className="w-4 h-4" />
                  บันทึกการแก้ไขรายการขายบัตร
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  บันทึกขายบัตร Walk-in ({parsedQty} ใบ · {formatBaht(computedTotalAmount)})
                </>
              )}
            </button>
          </form>
        </div>

        {/* Right Column: Live Walk-in Sales Log */}
        <div className="lg:col-span-7 bg-white border-[2.5px] border-slate-300 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900">
                รายการขายบัตร Walk-in ล่าสุด ({filteredSales.length} รายการ)
              </h2>
              <p className="text-xs text-slate-500">
                {selectedIsoDate || filterMethod !== 'all' || searchQuery.trim()
                  ? `ยอดตามตัวกรอง: ${filteredSummary.tickets} ใบ · รวม ${formatBaht(filteredSummary.total)} (สด ${formatBaht(filteredSummary.cash)} / โอน ${formatBaht(filteredSummary.transfer)})`
                  : 'คลิกป้ายเงินสด/เงินโอนเพื่อสลับช่องทางชำระ หรือคลิกดูรูปสลิปได้ทันที'}
              </p>
            </div>

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-xl">
                <Calendar className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                <input
                  type="date"
                  value={selectedIsoDate}
                  onChange={(e) => setSelectedIsoDate(e.target.value)}
                  aria-label="กรองตามวันที่ขาย Walk-in"
                  className="text-xs font-mono font-bold text-slate-800 bg-transparent focus:outline-none cursor-pointer"
                />
                {selectedIsoDate && (
                  <button
                    type="button"
                    onClick={() => setSelectedIsoDate('')}
                    className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  setSelectedIsoDate((prev) => (prev === todayIso ? '' : todayIso))
                }
                className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  selectedIsoDate === todayIso
                    ? 'bg-teal-600 text-white border-teal-700'
                    : 'bg-white text-teal-700 border-teal-200 hover:bg-teal-50'
                }`}
              >
                วันนี้
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาหมายเหตุ, วันที่, ยอดเงิน..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:border-teal-600 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl border border-slate-200">
              {(
                [
                  { id: 'all', label: 'ทั้งหมด', activeClass: 'bg-slate-900 text-white' },
                  { id: 'cash', label: 'เงินสด', activeClass: 'bg-emerald-600 text-white' },
                  { id: 'transfer', label: 'เงินโอน', activeClass: 'bg-blue-600 text-white' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFilterMethod(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    filterMethod === opt.id
                      ? opt.activeClass
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {filteredSales.length === 0 ? (
            <div className="py-14 px-4 text-center bg-slate-50 border-2 border-dashed border-slate-200 rounded-2xl space-y-2">
              <Ticket className="w-9 h-9 text-slate-400 mx-auto" />
              <p className="text-sm font-bold text-slate-700">
                {walkInSales.length === 0
                  ? 'ยังไม่มีรายการขายบัตร Walk-in สำหรับงานนี้'
                  : 'ไม่พบรายการขายบัตรที่ตรงกับตัวกรอง'}
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {walkInSales.length === 0
                  ? 'กรอกจำนวนบัตร ราคา และเลือกช่องทางชำระเงินทางด้านซ้าย เพื่อบันทึกการขายหน้างานทันที'
                  : 'ลองล้างตัวกรองวันที่หรือคำค้นหาเพื่อดูรายการทั้งหมด'}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
              {filteredSales.map((sale, idx) => {
                const isCash = parsePaymentMethod(sale.paymentMethod) === 'cash';
                const saleCode = getWalkInBarcodeCode(sale, idx + 1);
                return (
                  <div
                    key={sale.id}
                    className={`p-4 rounded-xl border-2 transition-colors flex flex-wrap items-center justify-between gap-3 ${
                      editingSaleId === sale.id
                        ? 'border-teal-500 bg-teal-50/40'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-extrabold bg-teal-600 text-white font-mono tabular-nums">
                          <Ticket className="w-3 h-3" />
                          {sale.quantity} ใบ
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateWalkInSale({
                              ...sale,
                              paymentMethod: isCash ? 'transfer' : 'cash',
                            })
                          }
                          title="คลิกเพื่อสลับระหว่าง เงินสด / เงินโอน"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold text-white cursor-pointer transition-opacity hover:opacity-90 ${
                            isCash ? 'bg-emerald-600' : 'bg-blue-600'
                          }`}
                        >
                          {isCash ? (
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
                        <span className="text-xs font-mono text-slate-500">
                          {sale.saleDate || '-'}
                          {sale.saleTime ? ` · ${sale.saleTime} น.` : ''}
                        </span>
                      </div>

                      <p className="text-xs text-slate-700 font-medium">
                        {sale.customerNote ? (
                          sale.customerNote
                        ) : (
                          <span className="text-slate-400 italic">ลูกค้า Walk-in หน้างาน</span>
                        )}
                      </p>

                      <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {sale.pricingMode === 'total'
                          ? `ระบุยอดรวมตรง · เฉลี่ย ${formatBaht(sale.unitPrice)} / ใบ`
                          : `ราคาต่อใบ ${formatBaht(sale.unitPrice)} × ${sale.quantity} ใบ`}
                      </p>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-slate-100 text-slate-800 border border-slate-200 tabular-nums">
                          <QrCode className="w-3 h-3 text-teal-600" />
                          {saleCode}
                        </span>
                        <button
                          type="button"
                          onClick={() => setActivePassSaleId(sale.id)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 cursor-pointer"
                        >
                          <QrCode className="w-3 h-3" />
                          ดู Barcode/QR
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateWalkInSale({
                              ...sale,
                              barcodeCode: saleCode,
                              isCheckedIn: !sale.isCheckedIn,
                              checkedInAt: !sale.isCheckedIn ? formatNowCheckInTimestamp() : '',
                            })
                          }
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold border cursor-pointer transition-colors ${
                            sale.isCheckedIn
                              ? 'bg-sky-600 text-white border-sky-700'
                              : 'bg-slate-50 hover:bg-sky-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          <UserCheck className="w-3 h-3" />
                          {sale.isCheckedIn
                            ? `เช็คอินแล้ว${sale.checkedInAt ? ` (${sale.checkedInAt})` : ''}`
                            : 'เช็คอินบัตร'}
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-teal-800">
                          +{formatBaht(sale.totalAmount)}
                        </p>
                        {sale.slipUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setActiveSlipTarget({ type: 'record', saleId: sale.id })
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2 py-0.5 rounded-md mt-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            ดูรูปสลิป
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(sale)}
                          title="แก้ไขรายการนี้"
                          className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteClick(sale.id)}
                          title={
                            confirmDeleteId === sale.id
                              ? 'คลิกอีกครั้งเพื่อยืนยันการลบ'
                              : 'ลบรายการนี้'
                          }
                          className={`rounded-lg cursor-pointer transition-colors ${
                            confirmDeleteId === sale.id
                              ? 'px-2.5 py-1.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700'
                              : 'p-2 text-slate-400 hover:text-red-600 hover:bg-red-50'
                          }`}
                        >
                          {confirmDeleteId === sale.id ? 'ยืนยันลบ?' : <Trash2 className="w-4 h-4" />}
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

      {/* In-App Slip Image Preview Modal */}
      <SlipPreviewModal
        preview={activeSlipPreview}
        onClose={() => setActiveSlipTarget(null)}
      />

      {/* Walk-in Barcode & QR Pass Modal */}
      {activePassSale && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
          onClick={() => setActivePassSaleId(null)}
        >
          <div
            className="w-full max-w-2xl bg-white rounded-2xl border-2 border-teal-500 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-teal-600 text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold">
                  บัตร Walk-in QR Code &amp; Barcode ({activePassSale.quantity} ใบ)
                </h3>
                <p className="text-xs text-teal-50">
                  {activePassSale.customerNote || 'ลูกค้าหน้างาน'} ·{' '}
                  {formatBaht(activePassSale.totalAmount)} (
                  {parsePaymentMethod(activePassSale.paymentMethod) === 'cash'
                    ? 'เงินสด'
                    : 'เงินโอน'}
                  )
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivePassSaleId(null)}
                aria-label="ปิดหน้าต่าง"
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <TicketBarcodeQrCard
                code={getWalkInBarcodeCode(activePassSale, 1)}
                title={`บัตร Walk-in (${activePassSale.quantity} ใบ)`}
                subtitle={activePassSale.customerNote || 'ลูกค้าหน้างาน'}
                badgeText={`Walk-in (03) · ${
                  parsePaymentMethod(activePassSale.paymentMethod) === 'cash'
                    ? 'เงินสด'
                    : 'เงินโอน'
                }`}
                accentColor="#0D9488"
                concertName={concertName}
              />
              <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateWalkInSale({
                      ...activePassSale,
                      barcodeCode: getWalkInBarcodeCode(activePassSale, 1),
                      isCheckedIn: !activePassSale.isCheckedIn,
                      checkedInAt: !activePassSale.isCheckedIn
                        ? formatNowCheckInTimestamp()
                        : '',
                    })
                  }
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                    activePassSale.isCheckedIn
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-900 hover:bg-slate-800 text-white'
                  }`}
                >
                  <UserCheck className="w-4 h-4" />
                  {activePassSale.isCheckedIn
                    ? `เช็คอินแล้ว (${activePassSale.checkedInAt || ''})`
                    : 'ยืนยันเช็คอินบัตร Walk-in นี้'}
                </button>
                <button
                  type="button"
                  onClick={() => setActivePassSaleId(null)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 cursor-pointer"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
