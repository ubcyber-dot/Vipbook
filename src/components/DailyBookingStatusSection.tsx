import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  XCircle,
  Ticket,
  UserCheck,
  TrendingUp,
  ArrowUpDown,
  Clock,
  AlertCircle,
  BarChart3,
  Eye,
  Plus,
  Search,
  X,
  Coins,
  Banknote,
  Landmark,
} from 'lucide-react';
import { CategoryConfig, SeatRecord, WalkInSaleRecord } from '../types/booking';
import { buildUpdatedSeatRecord, parsePaymentMethod } from '../utils/excelTemplate';
import { formatBaht } from './BookingCard';
import {
  ParsedBookingDay,
  classifyBookingStatus,
  getTodayLocalIsoDateKey,
  getTodayThaiDateString,
  isActiveBookedSeat,
  isoDateToThaiInputString,
  matchesSeatSearchQuery,
  parseBookingDay,
  parseIsoDateToDay,
} from '../utils/dateAndTable';

export { parseBookingDay };

interface DailyBookingStatusSectionProps {
  records: SeatRecord[];
  categories: CategoryConfig[];
  walkInSales?: WalkInSaleRecord[];
  onSelectSeat?: (seat: SeatRecord) => void;
  onUpdateRecord?: (updated: SeatRecord) => void;
  onRequestAddTable?: (prefillThaiDate?: string) => void;
}

type PaymentStatusFilter = 'all' | 'paid' | 'deposit' | 'booked';
type PaymentMethodFilter = 'all' | 'transfer' | 'cash';

interface DailySummaryBucket {
  day: ParsedBookingDay;
  seats: SeatRecord[];
  walkIns: WalkInSaleRecord[];
  totalBooked: number;
  paidCount: number;
  depositCount: number;
  unpaidBookedCount: number;
  unpaidCount: number; // depositCount + unpaidBookedCount
  ticketCollectedCount: number;
  checkedInCount: number;
  totalAmount: number;
  paidAmount: number;
  unpaidAmount: number;
  cashAmount: number;
  transferMethodAmount: number;
  paidCashAmount: number;
  paidTransferAmount: number;
  cashCount: number;
  transferCount: number;
  walkInTicketCount: number;
  walkInTotalAmount: number;
  walkInCashAmount: number;
  walkInTransferAmount: number;
  combinedTotalAmount: number;
  combinedPaidAmount: number;
  combinedCashAmount: number;
  combinedTransferAmount: number;
  byCategory: Record<string, number>;
}

function safeMoney(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function formatPct(part: number, total: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return '0%';
  const raw = (part / total) * 100;
  const rounded = Math.round(raw * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

export const DailyBookingStatusSection: React.FC<DailyBookingStatusSectionProps> = ({
  records,
  categories,
  walkInSales = [],
  onSelectSeat,
  onUpdateRecord,
  onRequestAddTable,
}) => {
  const [zoneFilter, setZoneFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<PaymentStatusFilter>('all');
  const [paymentMethodFilter, setPaymentMethodFilter] = useState<PaymentMethodFilter>('all');
  const [selectedIsoDate, setSelectedIsoDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortDirection, setSortDirection] = useState<'desc' | 'asc'>('desc');
  const [chartMode, setChartMode] = useState<'zone' | 'payment'>('zone');
  const [showAllChartDays, setShowAllChartDays] = useState<boolean>(false);
  const [expandedDayKeys, setExpandedDayKeys] = useState<Record<string, boolean>>({});

  // Auto-reset zone filter if categories change (e.g. after Google Drive restore or Settings deletion)
  useEffect(() => {
    if (zoneFilter !== 'all' && !categories.some((c) => c.id === zoneFilter)) {
      setZoneFilter('all');
    }
  }, [categories, zoneFilter]);

  const categoryColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of categories) {
      map[c.id] = c.colorHex;
    }
    return map;
  }, [categories]);

  // All active non-cancelled bookings across the entire system (filtered by zone/status/search, before single-day filter)
  const allActiveBookings = useMemo(() => {
    return records.filter((r) => isActiveBookedSeat(r));
  }, [records]);

  const filteredActiveBookings = useMemo(() => {
    return allActiveBookings.filter((r) => {
      if (zoneFilter !== 'all' && r.categoryId !== zoneFilter) return false;

      if (statusFilter !== 'all') {
        const kind = classifyBookingStatus(r);
        if (kind !== statusFilter) return false;
      }

      if (paymentMethodFilter !== 'all') {
        const method = parsePaymentMethod(r.paymentMethod);
        if (method !== paymentMethodFilter) return false;
      }

      if (searchQuery.trim() && !matchesSeatSearchQuery(r, searchQuery)) {
        return false;
      }

      return true;
    });
  }, [allActiveBookings, zoneFilter, statusFilter, paymentMethodFilter, searchQuery]);

  const filteredWalkInSales = useMemo(() => {
    // Walk-in sales are standalone tickets (not tied to a table zone) and are settled immediately
    if (zoneFilter !== 'all') return [];
    if (statusFilter === 'deposit' || statusFilter === 'booked') return [];

    const q = searchQuery.trim().toLowerCase();
    return walkInSales.filter((sale) => {
      if (paymentMethodFilter !== 'all') {
        if (parsePaymentMethod(sale.paymentMethod) !== paymentMethodFilter) return false;
      }
      if (q) {
        const hay = `${sale.customerNote || ''} ${sale.saleDate || ''} ${sale.saleTime || ''} walk-in walkin บัตร ${sale.totalAmount}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [walkInSales, zoneFilter, statusFilter, paymentMethodFilter, searchQuery]);

  // Group all filtered active bookings and walk-in sales into canonical local YYYY-MM-DD daily buckets
  const allDailyBuckets: DailySummaryBucket[] = useMemo(() => {
    const map = new Map<string, DailySummaryBucket>();

    const getOrCreateBucket = (parsedDay: ParsedBookingDay): DailySummaryBucket => {
      let bucket = map.get(parsedDay.key);
      if (!bucket) {
        bucket = {
          day: parsedDay,
          seats: [],
          walkIns: [],
          totalBooked: 0,
          paidCount: 0,
          depositCount: 0,
          unpaidBookedCount: 0,
          unpaidCount: 0,
          ticketCollectedCount: 0,
          checkedInCount: 0,
          totalAmount: 0,
          paidAmount: 0,
          unpaidAmount: 0,
          cashAmount: 0,
          transferMethodAmount: 0,
          paidCashAmount: 0,
          paidTransferAmount: 0,
          cashCount: 0,
          transferCount: 0,
          walkInTicketCount: 0,
          walkInTotalAmount: 0,
          walkInCashAmount: 0,
          walkInTransferAmount: 0,
          combinedTotalAmount: 0,
          combinedPaidAmount: 0,
          combinedCashAmount: 0,
          combinedTransferAmount: 0,
          byCategory: {},
        };
        map.set(parsedDay.key, bucket);
      }
      return bucket;
    };

    for (const seat of filteredActiveBookings) {
      const parsedDay = parseBookingDay(seat.transferDate);
      const bucket = getOrCreateBucket(parsedDay);

      bucket.seats.push(seat);
      bucket.totalBooked += 1;

      const amt = safeMoney(seat.transferAmount);
      const method = parsePaymentMethod(seat.paymentMethod);
      const statusKind = classifyBookingStatus(seat);

      if (method === 'cash') {
        bucket.cashCount += 1;
        bucket.cashAmount += amt;
        if (statusKind === 'paid') {
          bucket.paidCashAmount += amt;
        }
      } else {
        bucket.transferCount += 1;
        bucket.transferMethodAmount += amt;
        if (statusKind === 'paid') {
          bucket.paidTransferAmount += amt;
        }
      }

      if (statusKind === 'paid') {
        bucket.paidCount += 1;
        bucket.paidAmount += amt;
      } else if (statusKind === 'deposit') {
        bucket.depositCount += 1;
        bucket.unpaidCount += 1;
        bucket.unpaidAmount += amt;
      } else {
        bucket.unpaidBookedCount += 1;
        bucket.unpaidCount += 1;
        bucket.unpaidAmount += amt;
      }

      if (seat.isTicketCollected) bucket.ticketCollectedCount += 1;
      if (seat.isCheckedIn) bucket.checkedInCount += 1;
      bucket.totalAmount += amt;
      bucket.byCategory[seat.categoryId] = (bucket.byCategory[seat.categoryId] || 0) + 1;
    }

    for (const sale of filteredWalkInSales) {
      const parsedDay = parseBookingDay(sale.saleDate || sale.createdAt);
      const bucket = getOrCreateBucket(parsedDay);
      const rawQty = Number(sale.quantity);
      const qty = Number.isFinite(rawQty) && rawQty > 0 ? Math.floor(rawQty) : 1;
      const amt = safeMoney(sale.totalAmount);
      const method = parsePaymentMethod(sale.paymentMethod);

      bucket.walkIns.push(sale);
      bucket.walkInTicketCount += qty;
      bucket.walkInTotalAmount += amt;
      if (method === 'cash') {
        bucket.walkInCashAmount += amt;
      } else {
        bucket.walkInTransferAmount += amt;
      }
    }

    // Finalize combined totals and sort seats cleanly
    const catOrder = new Map(categories.map((c, idx) => [c.id, idx]));
    for (const bucket of map.values()) {
      bucket.combinedTotalAmount = bucket.totalAmount + bucket.walkInTotalAmount;
      bucket.combinedPaidAmount = bucket.paidAmount + bucket.walkInTotalAmount;
      bucket.combinedCashAmount = bucket.cashAmount + bucket.walkInCashAmount;
      bucket.combinedTransferAmount = bucket.transferMethodAmount + bucket.walkInTransferAmount;

      bucket.seats.sort((a, b) => {
        const orderA = catOrder.get(a.categoryId) ?? 999;
        const orderB = catOrder.get(b.categoryId) ?? 999;
        if (orderA !== orderB) return orderA - orderB;
        return a.tableNumber.localeCompare(b.tableNumber, 'th', {
          numeric: true,
          sensitivity: 'base',
        });
      });
    }

    const list = Array.from(map.values());
    list.sort((a, b) => {
      // Keep undated bucket always at the bottom for clean chronology
      if (a.day.isUndated && !b.day.isUndated) return 1;
      if (!a.day.isUndated && b.day.isUndated) return -1;
      if (a.day.sortTimestamp === -1 && b.day.sortTimestamp >= 0) return 1;
      if (b.day.sortTimestamp === -1 && a.day.sortTimestamp >= 0) return -1;
      if (a.day.sortTimestamp !== b.day.sortTimestamp) {
        return sortDirection === 'desc'
          ? b.day.sortTimestamp - a.day.sortTimestamp
          : a.day.sortTimestamp - b.day.sortTimestamp;
      }
      return a.day.displayLabel.localeCompare(b.day.displayLabel, 'th');
    });

    return list;
  }, [filteredActiveBookings, filteredWalkInSales, sortDirection, categories]);

  // Apply specific calendar date filter (strict local YYYY-MM-DD comparison) if chosen
  const visibleDailyBuckets: DailySummaryBucket[] = useMemo(() => {
    if (!selectedIsoDate) return allDailyBuckets;
    return allDailyBuckets.filter((b) => b.day.isoDate === selectedIsoDate);
  }, [allDailyBuckets, selectedIsoDate]);

  // Selected day metadata for the focused single-day banner
  const selectedDayInfo = useMemo(
    () => (selectedIsoDate ? parseIsoDateToDay(selectedIsoDate) : null),
    [selectedIsoDate]
  );

  // Chronological (oldest -> newest) dated buckets for the bar chart
  const { chartBuckets, totalDatedDaysCount } = useMemo(() => {
    const dated = allDailyBuckets.filter((b) => !b.day.isUndated);
    const ordered = [...dated].sort((a, b) => {
      if (a.day.sortTimestamp !== b.day.sortTimestamp) {
        return a.day.sortTimestamp - b.day.sortTimestamp;
      }
      return a.day.displayLabel.localeCompare(b.day.displayLabel, 'th');
    });
    return {
      chartBuckets: showAllChartDays ? ordered : ordered.slice(-18),
      totalDatedDaysCount: ordered.length,
    };
  }, [allDailyBuckets, showAllChartDays]);

  const maxDailyCount = useMemo(
    () => Math.max(1, ...allDailyBuckets.map((b) => b.totalBooked)),
    [allDailyBuckets]
  );

  // Trend KPIs
  const dailyInsights = useMemo(() => {
    const datedBuckets = visibleDailyBuckets.filter((b) => !b.day.isUndated);
    const undatedBucket = visibleDailyBuckets.find((b) => b.day.isUndated) || null;
    const activeDaysCount = datedBuckets.length;

    let peakBucket: DailySummaryBucket | null = null;
    for (const b of datedBuckets) {
      if (!peakBucket || b.totalBooked > peakBucket.totalBooked) {
        peakBucket = b;
      }
    }

    const datedSeatsTotal = datedBuckets.reduce((sum, b) => sum + b.totalBooked, 0);
    const datedAmountTotal = datedBuckets.reduce((sum, b) => sum + b.totalAmount, 0);
    const avgSeatsPerDay =
      activeDaysCount > 0 ? Math.round((datedSeatsTotal / activeDaysCount) * 10) / 10 : 0;
    const avgAmountPerDay =
      activeDaysCount > 0 ? Math.round(datedAmountTotal / activeDaysCount) : 0;

    const sortedChrono = [...datedBuckets]
      .filter((b) => b.day.sortTimestamp >= 0)
      .sort((a, b) => a.day.sortTimestamp - b.day.sortTimestamp);
    const firstDateLabel = sortedChrono[0]?.day.displayLabel || null;
    const latestDateLabel = sortedChrono[sortedChrono.length - 1]?.day.displayLabel || null;

    return {
      activeDaysCount,
      peakBucket,
      undatedCount: undatedBucket?.totalBooked || 0,
      avgSeatsPerDay,
      avgAmountPerDay,
      firstDateLabel,
      latestDateLabel,
    };
  }, [visibleDailyBuckets]);

  const grandTotals = useMemo(() => {
    const byCategory: Record<string, number> = {};
    let totalBooked = 0;
    let paidCount = 0;
    let depositCount = 0;
    let unpaidBookedCount = 0;
    let unpaidCount = 0;
    let ticketCollectedCount = 0;
    let checkedInCount = 0;
    let totalAmount = 0;
    let paidAmount = 0;
    let cashAmount = 0;
    let transferMethodAmount = 0;
    let paidCashAmount = 0;
    let paidTransferAmount = 0;
    let cashCount = 0;
    let transferCount = 0;
    let walkInTicketCount = 0;
    let walkInTotalAmount = 0;
    let walkInCashAmount = 0;
    let walkInTransferAmount = 0;

    for (const b of visibleDailyBuckets) {
      totalBooked += b.totalBooked;
      paidCount += b.paidCount;
      depositCount += b.depositCount;
      unpaidBookedCount += b.unpaidBookedCount;
      unpaidCount += b.unpaidCount;
      ticketCollectedCount += b.ticketCollectedCount;
      checkedInCount += b.checkedInCount;
      totalAmount += b.totalAmount;
      paidAmount += b.paidAmount;
      cashAmount += b.cashAmount;
      transferMethodAmount += b.transferMethodAmount;
      paidCashAmount += b.paidCashAmount;
      paidTransferAmount += b.paidTransferAmount;
      cashCount += b.cashCount;
      transferCount += b.transferCount;
      walkInTicketCount += b.walkInTicketCount;
      walkInTotalAmount += b.walkInTotalAmount;
      walkInCashAmount += b.walkInCashAmount;
      walkInTransferAmount += b.walkInTransferAmount;
      for (const [catId, cnt] of Object.entries(b.byCategory)) {
        byCategory[catId] = (byCategory[catId] || 0) + cnt;
      }
    }

    const combinedTotalAmount = totalAmount + walkInTotalAmount;
    const combinedPaidAmount = paidAmount + walkInTotalAmount;
    const combinedCashAmount = cashAmount + walkInCashAmount;
    const combinedTransferAmount = transferMethodAmount + walkInTransferAmount;
    const combinedPaidCashAmount = paidCashAmount + walkInCashAmount;
    const combinedPaidTransferAmount = paidTransferAmount + walkInTransferAmount;

    return {
      totalBooked,
      paidCount,
      depositCount,
      unpaidBookedCount,
      unpaidCount,
      ticketCollectedCount,
      checkedInCount,
      totalAmount,
      paidAmount,
      cashAmount,
      transferMethodAmount,
      paidCashAmount,
      paidTransferAmount,
      cashCount,
      transferCount,
      walkInTicketCount,
      walkInTotalAmount,
      walkInCashAmount,
      walkInTransferAmount,
      combinedTotalAmount,
      combinedPaidAmount,
      combinedCashAmount,
      combinedTransferAmount,
      combinedPaidCashAmount,
      combinedPaidTransferAmount,
      byCategory,
    };
  }, [visibleDailyBuckets]);

  // Status & payment method counts for filter pill badges (across current zone & search scope)
  const statusCounts = useMemo(() => {
    let paid = 0;
    let deposit = 0;
    let booked = 0;
    let transfer = 0;
    let cash = 0;
    for (const r of allActiveBookings) {
      if (zoneFilter !== 'all' && r.categoryId !== zoneFilter) continue;
      if (searchQuery.trim() && !matchesSeatSearchQuery(r, searchQuery)) continue;
      const kind = classifyBookingStatus(r);
      if (kind === 'paid') paid += 1;
      else if (kind === 'deposit') deposit += 1;
      else if (kind === 'booked') booked += 1;

      if (parsePaymentMethod(r.paymentMethod) === 'cash') cash += 1;
      else transfer += 1;
    }
    return {
      all: paid + deposit + booked,
      paid,
      deposit,
      booked,
      transfer,
      cash,
    };
  }, [allActiveBookings, zoneFilter, searchQuery]);

  const toggleExpandDay = (key: string) => {
    setExpandedDayKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleBarClick = (bucket: DailySummaryBucket) => {
    if (bucket.day.isoDate && selectedIsoDate === bucket.day.isoDate) {
      setSelectedIsoDate('');
      return;
    }
    setExpandedDayKeys((prev) => ({ ...prev, [bucket.day.key]: true }));
    if (selectedIsoDate && bucket.day.isoDate) {
      setSelectedIsoDate(bucket.day.isoDate);
    }
    const el = document.getElementById(`daily-booking-row-${encodeURIComponent(bucket.day.key)}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const hasActiveFilters =
    zoneFilter !== 'all' ||
    statusFilter !== 'all' ||
    paymentMethodFilter !== 'all' ||
    Boolean(selectedIsoDate) ||
    Boolean(searchQuery.trim());

  const resetAllFilters = () => {
    setZoneFilter('all');
    setStatusFilter('all');
    setPaymentMethodFilter('all');
    setSelectedIsoDate('');
    setSearchQuery('');
  };

  const todayIso = getTodayLocalIsoDateKey();
  const todayThaiDate = getTodayThaiDateString();

  const handleAssignDateToSeats = (targetSeats: SeatRecord[], thaiDate: string) => {
    if (!onUpdateRecord || !thaiDate.trim() || targetSeats.length === 0) return;
    for (const seat of targetSeats) {
      onUpdateRecord(
        buildUpdatedSeatRecord(seat, {
          transferDate: thaiDate.trim(),
        })
      );
    }
  };

  const prefillDateForAdd = selectedIsoDate
    ? isoDateToThaiInputString(selectedIsoDate) || todayThaiDate
    : todayThaiDate;

  return (
    <section className="bg-white border-[3px] border-indigo-400 rounded-2xl overflow-hidden shadow-xs">
      {/* Header Bar */}
      <div className="px-5 sm:px-6 py-4 bg-indigo-50/80 border-b-2 border-indigo-200 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
              <CalendarDays className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900">
                  สถานะการจองบัตรของแต่ละวัน (Daily Booking Status)
                </h2>
                <span className="px-2.5 py-0.5 rounded-md text-xs font-extrabold bg-indigo-600 text-white font-mono tabular-nums">
                  {dailyInsights.activeDaysCount} วัน · {grandTotals.totalBooked} โต๊ะ
                  {grandTotals.walkInTicketCount > 0
                    ? ` · Walk-in ${grandTotals.walkInTicketCount} ใบ`
                    : ''}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                แสดงโต๊ะที่มีการจองทั้งหมด (ชำระแล้ว มัดจำ และจอง/รอชำระ) แยกตามวันที่ท้องถิ่น YYYY-MM-DD อัปเดตเรียลไทม์
              </p>
            </div>
          </div>

          {/* Zone Filter + Sort Toggle */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-white border-2 border-indigo-200 rounded-xl">
              <button
                type="button"
                onClick={() => setZoneFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  zoneFilter === 'all'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ทุกโซน
              </button>
              {categories.map((cat) => {
                const active = zoneFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setZoneFilter(cat.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer"
                    style={{
                      backgroundColor: active ? cat.colorHex : 'transparent',
                      color: active ? '#FFFFFF' : '#475569',
                    }}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: active ? '#FFFFFF' : cat.colorHex }}
                    />
                    {cat.name}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() =>
                setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'))
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-800 bg-white hover:bg-slate-50 border-2 border-slate-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-indigo-600" />
              {sortDirection === 'desc' ? 'ล่าสุดก่อน (ใหม่ → เก่า)' : 'วันแรกก่อน (เก่า → ใหม่)'}
            </button>
          </div>
        </div>

        {/* Interactive Filter Row: Calendar Date Picker + Search + Active Status Filter */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-indigo-200/70">
          <div className="flex flex-wrap items-center gap-2">
            {/* Local Calendar Date Picker */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-white border-2 border-indigo-200 rounded-xl">
              <Calendar className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span className="text-[11px] font-bold text-slate-600 whitespace-nowrap">
                เลือกวัน:
              </span>
              <input
                type="date"
                value={selectedIsoDate}
                onChange={(e) => setSelectedIsoDate(e.target.value)}
                aria-label="เลือกวันที่เพื่อกรองสถานะการจองรายวัน"
                className="text-xs font-mono font-bold text-slate-900 bg-transparent focus:outline-none cursor-pointer"
              />
              {selectedIsoDate && (
                <button
                  type="button"
                  onClick={() => setSelectedIsoDate('')}
                  title="ล้างวันที่ที่เลือก (แสดงทุกวัน)"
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
              className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border-2 transition-colors cursor-pointer whitespace-nowrap ${
                selectedIsoDate === todayIso
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white text-indigo-700 border-indigo-200 hover:bg-indigo-50'
              }`}
            >
              วันนี้
            </button>

            {/* Normalized Table / Customer / Phone Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาเลขโต๊ะ (A1, โต๊ะ A01), ชื่อ, เบอร์..."
                className="pl-8 pr-7 py-1.5 text-xs font-medium bg-white border-2 border-indigo-200 rounded-xl focus:border-indigo-500 focus:outline-none w-60 sm:w-64"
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
          </div>

          {/* Active Booking Status + Payment Method Filter Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-white border-2 border-indigo-200 rounded-xl">
              {(
                [
                  { id: 'all', label: `ทุกช่องทาง`, activeClass: 'bg-slate-900 text-white' },
                  { id: 'transfer', label: `เงินโอน (${statusCounts.transfer})`, activeClass: 'bg-blue-600 text-white' },
                  { id: 'cash', label: `เงินสด (${statusCounts.cash})`, activeClass: 'bg-emerald-600 text-white' },
                ] as Array<{ id: PaymentMethodFilter; label: string; activeClass: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPaymentMethodFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    paymentMethodFilter === opt.id
                      ? opt.activeClass
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-white border-2 border-indigo-200 rounded-xl">
              {(
                [
                  { id: 'all', label: `ทุกสถานะ (${statusCounts.all})`, activeClass: 'bg-slate-900 text-white' },
                  { id: 'paid', label: `ชำระแล้ว (${statusCounts.paid})`, activeClass: 'bg-emerald-600 text-white' },
                  { id: 'deposit', label: `มัดจำ (${statusCounts.deposit})`, activeClass: 'bg-amber-500 text-white' },
                  { id: 'booked', label: `จอง/รอชำระ (${statusCounts.booked})`, activeClass: 'bg-rose-600 text-white' },
                ] as Array<{ id: PaymentStatusFilter; label: string; activeClass: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === opt.id
                      ? opt.activeClass
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="p-5 sm:p-6 space-y-6">
        {/* Focused Single-Date Banner when a calendar date is picked */}
        {selectedIsoDate && (
          <div className="p-4 rounded-2xl bg-indigo-50 border-2 border-indigo-300 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CalendarDays className="w-5 h-5 text-indigo-600 shrink-0" />
              <div>
                <p className="text-sm font-extrabold text-indigo-950">
                  กำลังแสดงข้อมูลเฉพาะวันที่{' '}
                  {selectedDayInfo
                    ? `${selectedDayInfo.weekdayShort} ${selectedDayInfo.displayLabel}`
                    : selectedIsoDate}{' '}
                  <span className="font-mono text-xs text-indigo-700">({selectedIsoDate})</span>
                </p>
                <p className="text-xs text-indigo-700">
                  พบ {grandTotals.totalBooked} โต๊ะที่จองในวันนี้ (จากทั้งหมด {allActiveBookings.length} โต๊ะที่จองในระบบ)
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onRequestAddTable && (
                <button
                  type="button"
                  onClick={() => onRequestAddTable(prefillDateForAdd)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 cursor-pointer shadow-2xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  เพิ่มจองวันที่นี้ ({prefillDateForAdd})
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedIsoDate('')}
                className="px-3 py-1.5 rounded-xl text-xs font-bold text-indigo-800 bg-white hover:bg-indigo-100 border-2 border-indigo-300 cursor-pointer"
              >
                แสดงทุกวันทั้งหมด
              </button>
            </div>
          </div>
        )}

        {grandTotals.totalBooked === 0 && grandTotals.walkInTicketCount === 0 ? (
          <div className="py-12 px-4 text-center bg-slate-50 border-2 border-dashed border-slate-300 rounded-2xl space-y-3">
            <Calendar className="w-10 h-10 text-slate-400 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-800">
                {selectedIsoDate
                  ? `ไม่พบโต๊ะที่จองหรือบัตร Walk-in ในวันที่ ${selectedDayInfo?.displayLabel || selectedIsoDate}`
                  : hasActiveFilters
                    ? 'ไม่พบรายการจองโต๊ะที่ตรงกับตัวกรองที่เลือก'
                    : 'ยังไม่มีข้อมูลการจองโต๊ะในระบบ'}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {hasActiveFilters
                  ? 'ลองล้างตัวกรองวันที่ โซน สถานะ หรือคำค้นหา เพื่อดูโต๊ะที่จองทั้งหมดในระบบ'
                  : 'เมื่อเพิ่มข้อมูลการจองหรือขายบัตร Walk-in ระบบจะลงวันที่ของวันนั้นให้อัตโนมัติ พร้อมสรุปสถานะรายวันทันที'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-800 bg-white hover:bg-slate-100 border-2 border-slate-300 rounded-xl cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  ล้างตัวกรองทั้งหมด
                </button>
              )}
              {onRequestAddTable && (
                <button
                  type="button"
                  onClick={() => onRequestAddTable(prefillDateForAdd)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-2xs cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  {selectedIsoDate
                    ? `เพิ่มการจองวันที่ ${prefillDateForAdd}`
                    : 'เพิ่มการจองโต๊ะใหม่ (ลงวันที่วันนี้ให้อัตโนมัติ)'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* 3-Card Payment Method Subtotal Strip (Bank Transfer / Cash / Grand Total — Tables + Walk-in) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div className="p-4 rounded-xl bg-blue-50/80 border-2 border-blue-300 flex items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    ยอดเงินโอน (Bank Transfer)
                  </p>
                  <p className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-blue-800">
                    {formatBaht(grandTotals.combinedTransferAmount)}
                  </p>
                  <p className="text-[11px] font-mono text-blue-700 tabular-nums">
                    ค่าโต๊ะ {formatBaht(grandTotals.transferMethodAmount)}
                    {grandTotals.walkInTransferAmount > 0
                      ? ` + Walk-in ${formatBaht(grandTotals.walkInTransferAmount)}`
                      : ''}
                    {' · '}({formatPct(grandTotals.combinedTransferAmount, grandTotals.combinedTotalAmount)})
                  </p>
                </div>
                <span className="p-2.5 rounded-xl bg-blue-100 text-blue-700 border border-blue-200 shrink-0">
                  <Landmark className="w-5 h-5" />
                </span>
              </div>

              <div className="p-4 rounded-xl bg-emerald-50/80 border-2 border-emerald-300 flex items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                    <Banknote className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ยอดเงินสด (Cash)
                  </p>
                  <p className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-emerald-800">
                    {formatBaht(grandTotals.combinedCashAmount)}
                  </p>
                  <p className="text-[11px] font-mono text-emerald-700 tabular-nums">
                    ค่าโต๊ะ {formatBaht(grandTotals.cashAmount)}
                    {grandTotals.walkInCashAmount > 0
                      ? ` + Walk-in ${formatBaht(grandTotals.walkInCashAmount)}`
                      : ''}
                    {' · '}({formatPct(grandTotals.combinedCashAmount, grandTotals.combinedTotalAmount)})
                  </p>
                </div>
                <span className="p-2.5 rounded-xl bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
                  <Banknote className="w-5 h-5" />
                </span>
              </div>

              <div className="p-4 rounded-xl bg-slate-900 text-white border-2 border-slate-800 flex items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <Coins className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    ยอดรวมทั้งหมด ({selectedIsoDate ? 'เฉพาะวันที่เลือก' : 'ทุกวัน'})
                  </p>
                  <p className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-white">
                    {formatBaht(grandTotals.combinedTotalAmount)}
                  </p>
                  <p className="text-[11px] font-mono text-emerald-300 tabular-nums">
                    ค่าโต๊ะ {formatBaht(grandTotals.totalAmount)} ({grandTotals.totalBooked} โต๊ะ)
                    {grandTotals.walkInTicketCount > 0
                      ? ` + Walk-in ${formatBaht(grandTotals.walkInTotalAmount)} (${grandTotals.walkInTicketCount} ใบ)`
                      : ''}
                  </p>
                </div>
                <span className="p-2.5 rounded-xl bg-white/10 text-amber-300 border border-white/15 shrink-0">
                  <Coins className="w-5 h-5" />
                </span>
              </div>
            </div>

            {/* 4 Quick Daily Trend KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="p-4 rounded-xl bg-slate-50 border-2 border-slate-200 space-y-1">
                <p className="text-xs font-bold text-slate-500 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                  จำนวนวันที่มีการจอง
                </p>
                <p className="text-2xl font-extrabold font-mono tabular-nums text-slate-900">
                  {dailyInsights.activeDaysCount.toLocaleString('th-TH')} วัน
                </p>
                <p className="text-[11px] text-slate-500 truncate">
                  {dailyInsights.firstDateLabel && dailyInsights.latestDateLabel
                    ? dailyInsights.firstDateLabel === dailyInsights.latestDateLabel
                      ? `วันที่ ${dailyInsights.firstDateLabel}`
                      : `${dailyInsights.firstDateLabel} – ${dailyInsights.latestDateLabel}`
                    : 'ยังไม่มีรายการที่ระบุวันที่'}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-emerald-50/70 border-2 border-emerald-200 space-y-1">
                <p className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
                  วันที่จองบัตรสูงสุด (Peak Day)
                </p>
                {dailyInsights.peakBucket ? (
                  <>
                    <p className="text-xl font-extrabold text-emerald-900 truncate">
                      {dailyInsights.peakBucket.day.displayLabel}
                    </p>
                    <p className="text-xs font-mono font-bold text-emerald-700 tabular-nums">
                      {dailyInsights.peakBucket.totalBooked} โต๊ะ ·{' '}
                      {formatBaht(dailyInsights.peakBucket.totalAmount)}
                    </p>
                  </>
                ) : (
                  <p className="text-xs text-slate-500 pt-1">ยังไม่พบวันที่ระบุไว้</p>
                )}
              </div>

              <div className="p-4 rounded-xl bg-indigo-50/70 border-2 border-indigo-200 space-y-1">
                <p className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
                  <BarChart3 className="w-3.5 h-3.5 text-indigo-600" />
                  เฉลี่ยการจองต่อวัน
                </p>
                <p className="text-2xl font-extrabold font-mono tabular-nums text-indigo-800">
                  {dailyInsights.avgSeatsPerDay.toLocaleString('th-TH')} โต๊ะ/วัน
                </p>
                <p className="text-xs font-mono font-semibold text-indigo-700 tabular-nums">
                  ยอดเฉลี่ย {formatBaht(dailyInsights.avgAmountPerDay)} / วัน
                </p>
              </div>

              <div
                className={`p-4 rounded-xl border-2 space-y-1 ${
                  dailyInsights.undatedCount > 0
                    ? 'bg-amber-50/80 border-amber-300'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <p
                  className={`text-xs font-bold flex items-center gap-1.5 ${
                    dailyInsights.undatedCount > 0 ? 'text-amber-900' : 'text-slate-500'
                  }`}
                >
                  <Clock
                    className={`w-3.5 h-3.5 ${
                      dailyInsights.undatedCount > 0 ? 'text-amber-600' : 'text-slate-400'
                    }`}
                  />
                  ยังไม่ระบุวันที่โอน/จอง
                </p>
                <p
                  className={`text-2xl font-extrabold font-mono tabular-nums ${
                    dailyInsights.undatedCount > 0 ? 'text-amber-800' : 'text-slate-700'
                  }`}
                >
                  {dailyInsights.undatedCount.toLocaleString('th-TH')} โต๊ะ
                </p>
                <p className="text-[11px] text-slate-600">
                  {dailyInsights.undatedCount > 0
                    ? 'คลิกแถว "ไม่ระบุวันที่" ด้านล่างเพื่อกรอกวันที่เพิ่ม'
                    : 'ระบุวันที่ครบทุกโต๊ะที่จองแล้ว'}
                </p>
              </div>
            </div>

            {/* Interactive Stacked Daily Bar Chart */}
            {chartBuckets.length > 0 && (
              <div className="bg-slate-50 border-2 border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-indigo-600" />
                      กราฟยอดการจองบัตรรายวัน (แสดง {chartBuckets.length} จาก {totalDatedDaysCount} วัน)
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      คลิกที่แท่งกราฟเพื่อเปิดดูรายชื่อโต๊ะที่จองในวันนั้นทันที
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {totalDatedDaysCount > 18 && (
                      <button
                        type="button"
                        onClick={() => setShowAllChartDays((prev) => !prev)}
                        className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 cursor-pointer"
                      >
                        {showAllChartDays ? 'แสดง 18 วันล่าสุด' : `แสดงครบทุก ${totalDatedDaysCount} วัน`}
                      </button>
                    )}

                    <div className="flex items-center gap-1 p-1 bg-white border border-slate-300 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setChartMode('zone')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          chartMode === 'zone'
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        แยกสีตามโซน
                      </button>
                      <button
                        type="button"
                        onClick={() => setChartMode('payment')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          chartMode === 'payment'
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        แยกตามสถานะชำระเงิน
                      </button>
                    </div>
                  </div>
                </div>

                {/* Chart Bars */}
                <div className="overflow-x-auto pb-1">
                  <div className="min-w-[460px] flex items-end gap-2 sm:gap-3 h-44 pt-6 px-2 border-b-2 border-slate-300">
                    {chartBuckets.map((bucket) => {
                      const isWalkInOnly =
                        bucket.totalBooked === 0 && bucket.walkInTicketCount > 0;
                      const heightRatio =
                        bucket.totalBooked > 0
                          ? bucket.totalBooked / maxDailyCount
                          : isWalkInOnly
                            ? Math.min(1, 0.25)
                            : 0;
                      const totalHeightPct = Math.max(
                        10,
                        Math.round(heightRatio * 100)
                      );
                      const isExpanded =
                        Boolean(expandedDayKeys[bucket.day.key]) ||
                        (Boolean(selectedIsoDate) && bucket.day.isoDate === selectedIsoDate);

                      return (
                        <button
                          key={bucket.day.key}
                          type="button"
                          onClick={() => handleBarClick(bucket)}
                          title={
                            isWalkInOnly
                              ? `${bucket.day.displayLabel}: บัตร Walk-in ${bucket.walkInTicketCount} ใบ · ${formatBaht(bucket.walkInTotalAmount)}`
                              : `${bucket.day.displayLabel}: ${bucket.totalBooked} โต๊ะ (ชำระแล้ว ${bucket.paidCount}, มัดจำ ${bucket.depositCount}, จอง/รอชำระ ${bucket.unpaidBookedCount})${bucket.walkInTicketCount > 0 ? ` + Walk-in ${bucket.walkInTicketCount} ใบ` : ''} · ${formatBaht(bucket.combinedTotalAmount)}`
                          }
                          className="flex-1 min-w-[44px] h-full flex flex-col items-center justify-end gap-1.5 group cursor-pointer focus:outline-none"
                        >
                          <span className="text-[11px] font-mono font-extrabold text-slate-700 group-hover:text-indigo-700 tabular-nums">
                            {isWalkInOnly ? `W${bucket.walkInTicketCount}` : bucket.totalBooked}
                          </span>
                          <div
                            className={`w-full max-w-[44px] rounded-t-lg overflow-hidden flex flex-col-reverse border-2 transition-all ${
                              isExpanded
                                ? 'border-slate-900 ring-2 ring-indigo-300 scale-[1.03]'
                                : 'border-white/60 group-hover:border-slate-800'
                            }`}
                            style={{ height: `${totalHeightPct}%` }}
                          >
                            {bucket.totalBooked <= 0 ? (
                              <div
                                style={{ height: '100%' }}
                                className="w-full bg-teal-500"
                              />
                            ) : chartMode === 'zone' ? (
                              categories.map((cat) => {
                                const count = bucket.byCategory[cat.id] || 0;
                                if (count <= 0) return null;
                                const segPct = (count / bucket.totalBooked) * 100;
                                return (
                                  <div
                                    key={cat.id}
                                    style={{
                                      height: `${segPct}%`,
                                      backgroundColor: cat.colorHex,
                                    }}
                                    className="w-full"
                                  />
                                );
                              })
                            ) : (
                              <>
                                {bucket.paidCount > 0 && (
                                  <div
                                    style={{
                                      height: `${(bucket.paidCount / bucket.totalBooked) * 100}%`,
                                    }}
                                    className="w-full bg-emerald-500"
                                  />
                                )}
                                {bucket.depositCount > 0 && (
                                  <div
                                    style={{
                                      height: `${(bucket.depositCount / bucket.totalBooked) * 100}%`,
                                    }}
                                    className="w-full bg-amber-400"
                                  />
                                )}
                                {bucket.unpaidBookedCount > 0 && (
                                  <div
                                    style={{
                                      height: `${(bucket.unpaidBookedCount / bucket.totalBooked) * 100}%`,
                                    }}
                                    className="w-full bg-rose-500"
                                  />
                                )}
                              </>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* X-Axis Labels */}
                  <div className="min-w-[460px] flex items-start gap-2 sm:gap-3 pt-2 px-2">
                    {chartBuckets.map((bucket) => (
                      <div
                        key={bucket.day.key}
                        className="flex-1 min-w-[44px] text-center"
                      >
                        <p className="text-[10px] font-bold text-slate-700 truncate">
                          {bucket.day.shortAxisLabel}
                        </p>
                        {bucket.day.weekdayShort && (
                          <p className="text-[10px] text-slate-400">
                            {bucket.day.weekdayShort}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-4 text-[11px] font-bold text-slate-600">
                  {chartMode === 'zone' ? (
                    categories.map((cat) => (
                      <span key={cat.id} className="inline-flex items-center gap-1.5">
                        <span
                          className="w-3 h-3 rounded-xs shrink-0"
                          style={{ backgroundColor: cat.colorHex }}
                        />
                        โซน {cat.name}
                      </span>
                    ))
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5 text-emerald-700">
                        <span className="w-3 h-3 rounded-xs bg-emerald-500 shrink-0" />
                        ชำระแล้ว
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-amber-700">
                        <span className="w-3 h-3 rounded-xs bg-amber-400 shrink-0" />
                        มัดจำ / โอนบางส่วน
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-rose-700">
                        <span className="w-3 h-3 rounded-xs bg-rose-500 shrink-0" />
                        จองแล้ว / รอชำระ
                      </span>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* Detailed Daily Breakdown Table */}
            <div className="overflow-x-auto border-2 border-slate-200 rounded-2xl">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b-2 border-slate-200 text-xs font-extrabold text-slate-700">
                    <th className="py-3 px-4 whitespace-nowrap">วันที่จอง / โอน</th>
                    <th className="py-3 px-3 whitespace-nowrap">ยอดจอง (โต๊ะ)</th>
                    <th className="py-3 px-3 whitespace-nowrap">แยกตามโซน</th>
                    <th className="py-3 px-3 whitespace-nowrap">สถานะชำระเงิน</th>
                    <th className="py-3 px-3 whitespace-nowrap">รับบัตรแล้ว</th>
                    <th className="py-3 px-3 whitespace-nowrap">เช็คอินแล้ว</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">ยอดรวมประจำวัน (โอน / สด)</th>
                    <th className="py-3 px-3 text-right whitespace-nowrap">รายละเอียด</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs sm:text-sm">
                  {visibleDailyBuckets.map((bucket) => {
                    // Auto-expand when user explicitly selected a specific date or searched for a table
                    const isExpanded =
                      Boolean(selectedIsoDate) ||
                      Boolean(searchQuery.trim()) ||
                      Boolean(expandedDayKeys[bucket.day.key]);
                    const sharePct = formatPct(bucket.totalBooked, grandTotals.totalBooked);
                    const barWidthPct = Math.round((bucket.totalBooked / maxDailyCount) * 100);

                    return (
                      <React.Fragment key={bucket.day.key}>
                        <tr
                          id={`daily-booking-row-${encodeURIComponent(bucket.day.key)}`}
                          onClick={() => toggleExpandDay(bucket.day.key)}
                          className={`cursor-pointer transition-colors ${
                            bucket.day.isUndated
                              ? 'bg-amber-50/50 hover:bg-amber-50'
                              : isExpanded
                                ? 'bg-indigo-50/70'
                                : 'bg-white hover:bg-slate-50'
                          }`}
                        >
                          {/* Date Column */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              {bucket.day.isUndated ? (
                                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                              ) : (
                                <Calendar className="w-4 h-4 text-indigo-600 shrink-0" />
                              )}
                              <div>
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`font-extrabold ${
                                      bucket.day.isUndated
                                        ? 'text-amber-900'
                                        : 'text-slate-900'
                                    }`}
                                  >
                                    {bucket.day.weekdayShort ? `${bucket.day.weekdayShort} ` : ''}
                                    {bucket.day.displayLabel}
                                  </span>
                                  {bucket.day.isToday && (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-indigo-600 text-white">
                                      วันนี้
                                    </span>
                                  )}
                                </div>
                                {bucket.day.isoDate && (
                                  <p className="text-[10px] font-mono text-slate-400">
                                    {bucket.day.isoDate}
                                  </p>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Booked Count + Mini Progress */}
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <div className="space-y-1 min-w-[100px]">
                              <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                                <span className="text-base font-extrabold text-slate-900">
                                  {bucket.totalBooked}
                                </span>
                                <span className="text-[11px] font-semibold text-slate-500">
                                  โต๊ะ ({sharePct})
                                </span>
                              </div>
                              <div className="w-24 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-indigo-600 rounded-full"
                                  style={{ width: `${barWidthPct}%` }}
                                />
                              </div>
                            </div>
                          </td>

                          {/* Zone Breakdown Badges + Walk-in Ticket Badge */}
                          <td className="py-3.5 px-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {categories.map((cat) => {
                                const cnt = bucket.byCategory[cat.id] || 0;
                                if (cnt === 0) return null;
                                return (
                                  <span
                                    key={cat.id}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold text-white font-mono tabular-nums"
                                    style={{ backgroundColor: cat.colorHex }}
                                  >
                                    {cat.name}: {cnt}
                                  </span>
                                );
                              })}
                              {bucket.walkInTicketCount > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-teal-600 text-white font-mono tabular-nums">
                                  <Ticket className="w-3 h-3" />
                                  Walk-in: {bucket.walkInTicketCount} ใบ
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Payment Status */}
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {bucket.paidCount > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 font-mono tabular-nums">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                  ชำระแล้ว {bucket.paidCount}
                                </span>
                              )}
                              {bucket.depositCount > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200 font-mono tabular-nums">
                                  <Coins className="w-3 h-3 text-amber-600" />
                                  มัดจำ {bucket.depositCount}
                                </span>
                              )}
                              {bucket.unpaidBookedCount > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-100 text-rose-700 border border-rose-200 font-mono tabular-nums">
                                  <XCircle className="w-3 h-3 text-rose-600" />
                                  จอง/รอชำระ {bucket.unpaidBookedCount}
                                </span>
                              )}
                              {bucket.totalBooked === 0 && bucket.walkInTicketCount > 0 && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-teal-100 text-teal-800 border border-teal-200 font-mono tabular-nums">
                                  <CheckCircle2 className="w-3 h-3 text-teal-600" />
                                  Walk-in ชำระแล้ว
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Ticket Collected */}
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-violet-100 text-violet-800 border border-violet-200 font-mono tabular-nums">
                              <Ticket className="w-3 h-3 text-violet-600" />
                              {bucket.ticketCollectedCount} / {bucket.totalBooked}
                            </span>
                          </td>

                          {/* Checked In */}
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-sky-100 text-sky-800 border border-sky-200 font-mono tabular-nums">
                              <UserCheck className="w-3 h-3 text-sky-600" />
                              {bucket.checkedInCount} / {bucket.totalBooked}
                            </span>
                          </td>

                          {/* Daily Revenue with Cash vs Bank Transfer Subtotals (Tables + Walk-in) */}
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <p className="text-sm font-extrabold font-mono tabular-nums text-slate-900">
                              {formatBaht(bucket.combinedTotalAmount)}
                            </p>
                            <div className="flex items-center justify-end gap-1.5 mt-0.5 text-[10px] font-mono font-bold tabular-nums">
                              {bucket.combinedTransferAmount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                  โอน {formatBaht(bucket.combinedTransferAmount)}
                                </span>
                              )}
                              {bucket.combinedCashAmount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                  สด {formatBaht(bucket.combinedCashAmount)}
                                </span>
                              )}
                            </div>
                            {bucket.walkInTotalAmount > 0 && (
                              <p className="text-[10px] font-mono tabular-nums text-teal-700 font-bold mt-0.5">
                                โต๊ะ {formatBaht(bucket.totalAmount)} · Walk-in {formatBaht(bucket.walkInTotalAmount)}
                              </p>
                            )}
                            {bucket.unpaidAmount > 0 ? (
                              <p className="text-[11px] font-mono tabular-nums text-emerald-700 font-semibold mt-0.5">
                                ชำระแล้ว {formatBaht(bucket.combinedPaidAmount)}
                              </p>
                            ) : (
                              bucket.combinedTotalAmount > 0 && (
                                <p className="text-[11px] font-semibold text-emerald-600 mt-0.5">
                                  ชำระครบ 100%
                                </p>
                              )
                            )}
                          </td>

                          {/* Expand Toggle */}
                          <td className="py-3.5 px-3 text-right whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200">
                              {isExpanded ? (
                                <>
                                  ซ่อน
                                  <ChevronUp className="w-3.5 h-3.5" />
                                </>
                              ) : (
                                <>
                                  ดูรายการ ({bucket.totalBooked + bucket.walkIns.length})
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </>
                              )}
                            </span>
                          </td>
                        </tr>

                        {/* Expanded Detail Panel: List all tables booked on this day */}
                        {isExpanded && (
                          <tr className="bg-slate-50/90">
                            <td colSpan={8} className="p-4 border-t border-indigo-100">
                              <div className="space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-xs font-extrabold text-slate-700">
                                    รายชื่อโต๊ะที่จองในวันที่ {bucket.day.displayLabel} (
                                    {bucket.seats.length} โต๊ะ — คลิกที่การ์ดเพื่อดูรายละเอียด / แก้ไข / ย้ายโต๊ะ)
                                  </p>

                                  {bucket.day.isUndated && onUpdateRecord && (
                                    <div
                                      className="flex flex-wrap items-center gap-2"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleAssignDateToSeats(bucket.seats, todayThaiDate)
                                        }
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 shadow-2xs cursor-pointer"
                                      >
                                        <Calendar className="w-3.5 h-3.5" />
                                        ลงวันที่วันนี้ ({todayThaiDate}) ให้ทั้งหมด {bucket.seats.length} โต๊ะ
                                      </button>
                                      <label className="relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-amber-900 bg-white hover:bg-amber-50 border-2 border-amber-300 cursor-pointer">
                                        <CalendarDays className="w-3.5 h-3.5 text-amber-600" />
                                        เลือกวันลงให้ทั้งหมด
                                        <input
                                          type="date"
                                          value=""
                                          onChange={(e) => {
                                            const formatted = isoDateToThaiInputString(
                                              e.target.value
                                            );
                                            if (formatted) {
                                              handleAssignDateToSeats(bucket.seats, formatted);
                                            }
                                          }}
                                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                                        />
                                      </label>
                                    </div>
                                  )}
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                  {bucket.seats.map((seat) => {
                                    const zoneColor =
                                      categoryColorMap[seat.categoryId] || '#2563EB';
                                    const statusKind = classifyBookingStatus(seat);
                                    return (
                                      <div
                                        key={seat.id}
                                        role="button"
                                        tabIndex={0}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onSelectSeat?.(seat);
                                        }}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter' || e.key === ' ') {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            onSelectSeat?.(seat);
                                          }
                                        }}
                                        className="text-left p-3 rounded-xl bg-white border-2 border-slate-200 hover:border-indigo-500 transition-all shadow-2xs flex flex-col justify-between gap-2 cursor-pointer"
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="flex items-center gap-2 min-w-0">
                                            <span
                                              className="px-2 py-0.5 rounded-md text-xs font-mono font-extrabold text-white shrink-0"
                                              style={{ backgroundColor: zoneColor }}
                                            >
                                              {seat.tableNumber}
                                            </span>
                                            <div className="min-w-0">
                                              <p className="text-xs font-bold text-slate-900 truncate">
                                                {seat.fullName || 'จองแล้ว (ไม่ระบุชื่อ)'}
                                              </p>
                                              <p className="text-[11px] font-mono text-slate-500 truncate">
                                                {seat.phone || 'ไม่ระบุเบอร์'} ·{' '}
                                                {seat.transferDate || 'ไม่ระบุวันที่'}
                                              </p>
                                            </div>
                                          </div>

                                          <span className="text-xs font-mono font-extrabold text-slate-800 shrink-0 tabular-nums">
                                            {formatBaht(
                                              seat.transferAmount,
                                              seat.rawTransferAmount
                                            )}
                                          </span>
                                        </div>

                                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100">
                                          <div className="flex flex-wrap items-center gap-1">
                                            {parsePaymentMethod(seat.paymentMethod) === 'cash' ? (
                                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white">
                                                <Banknote className="w-2.5 h-2.5" />
                                                เงินสด
                                              </span>
                                            ) : (
                                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-600 text-white">
                                                <Landmark className="w-2.5 h-2.5" />
                                                เงินโอน
                                              </span>
                                            )}
                                            {statusKind === 'paid' ? (
                                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                                ชำระแล้ว
                                              </span>
                                            ) : statusKind === 'deposit' ? (
                                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
                                                มัดจำ / โอนบางส่วน
                                              </span>
                                            ) : (
                                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700">
                                                จองแล้ว / รอชำระ
                                              </span>
                                            )}
                                            {seat.isTicketCollected && (
                                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-violet-100 text-violet-800">
                                                รับบัตรแล้ว
                                              </span>
                                            )}
                                            {seat.isCheckedIn && (
                                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-100 text-sky-800">
                                                เช็คอินแล้ว
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            {bucket.day.isUndated && onUpdateRecord && (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  handleAssignDateToSeats([seat], todayThaiDate);
                                                }}
                                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 cursor-pointer"
                                              >
                                                <Calendar className="w-3 h-3" />
                                                ลงวันที่วันนี้
                                              </button>
                                            )}
                                            {onSelectSeat && (
                                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-600">
                                                <Eye className="w-3 h-3" />
                                                จัดการโต๊ะ
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>

                                {bucket.walkIns.length > 0 && (
                                  <div className="pt-3 mt-3 border-t border-teal-200 space-y-2">
                                    <p className="text-xs font-extrabold text-teal-900 flex items-center gap-1.5">
                                      <Ticket className="w-3.5 h-3.5 text-teal-600" />
                                      รายการขายบัตร Walk-in วันที่ {bucket.day.displayLabel} ({bucket.walkInTicketCount} ใบ · รวม {formatBaht(bucket.walkInTotalAmount)} — สด {formatBaht(bucket.walkInCashAmount)} / โอน {formatBaht(bucket.walkInTransferAmount)})
                                    </p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                      {bucket.walkIns.map((sale) => {
                                        const isCash = parsePaymentMethod(sale.paymentMethod) === 'cash';
                                        return (
                                          <div
                                            key={sale.id}
                                            className="p-2.5 rounded-xl bg-teal-50/60 border border-teal-200 flex items-center justify-between gap-2 text-xs"
                                          >
                                            <div className="min-w-0 space-y-0.5">
                                              <div className="flex items-center gap-1.5">
                                                <span className="px-1.5 py-0.5 rounded bg-teal-600 text-white font-mono font-bold text-[10px]">
                                                  {sale.quantity} ใบ
                                                </span>
                                                <span
                                                  className={`px-1.5 py-0.5 rounded text-white font-bold text-[10px] ${
                                                    isCash ? 'bg-emerald-600' : 'bg-blue-600'
                                                  }`}
                                                >
                                                  {isCash ? 'เงินสด' : 'เงินโอน'}
                                                </span>
                                                {sale.saleTime && (
                                                  <span className="text-[10px] font-mono text-slate-500">
                                                    {sale.saleTime} น.
                                                  </span>
                                                )}
                                              </div>
                                              <p className="text-[11px] text-slate-700 truncate">
                                                {sale.customerNote || 'ลูกค้า Walk-in หน้างาน'}
                                              </p>
                                            </div>
                                            <span className="font-mono font-extrabold text-teal-800 shrink-0 tabular-nums">
                                              {formatBaht(sale.totalAmount)}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>

                {/* Grand Total Footer Row */}
                <tfoot>
                  <tr className="bg-slate-900 text-white text-xs sm:text-sm font-extrabold">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      รวมทั้งหมด ({visibleDailyBuckets.length} กลุ่มวัน)
                    </td>
                    <td className="py-3.5 px-3 font-mono tabular-nums whitespace-nowrap">
                      {grandTotals.totalBooked.toLocaleString('th-TH')} โต๊ะ
                      {grandTotals.walkInTicketCount > 0 && (
                        <span className="block text-[11px] text-teal-300">
                          + Walk-in {grandTotals.walkInTicketCount.toLocaleString('th-TH')} ใบ
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {categories.map((cat) => {
                          const cnt = grandTotals.byCategory[cat.id] || 0;
                          if (cnt === 0) return null;
                          return (
                            <span
                              key={cat.id}
                              className="px-2 py-0.5 rounded text-[11px] font-mono tabular-nums text-white"
                              style={{ backgroundColor: cat.colorHex }}
                            >
                              {cat.name}: {cnt}
                            </span>
                          );
                        })}
                        {grandTotals.walkInTicketCount > 0 && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-mono tabular-nums bg-teal-600 text-white">
                            Walk-in: {grandTotals.walkInTicketCount} ใบ
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 font-mono tabular-nums whitespace-nowrap">
                      <span className="text-emerald-300">ชำระแล้ว {grandTotals.paidCount}</span>
                      {grandTotals.depositCount > 0 && (
                        <>
                          {' · '}
                          <span className="text-amber-300">มัดจำ {grandTotals.depositCount}</span>
                        </>
                      )}
                      {' · '}
                      <span className="text-rose-300">รอชำระ {grandTotals.unpaidBookedCount}</span>
                    </td>
                    <td className="py-3.5 px-3 font-mono tabular-nums text-violet-200 whitespace-nowrap">
                      {grandTotals.ticketCollectedCount} / {grandTotals.totalBooked}
                    </td>
                    <td className="py-3.5 px-3 font-mono tabular-nums text-sky-200 whitespace-nowrap">
                      {grandTotals.checkedInCount} / {grandTotals.totalBooked}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                      <div>{formatBaht(grandTotals.combinedTotalAmount)}</div>
                      <div className="text-[11px] text-blue-300 font-semibold">
                        โอน {formatBaht(grandTotals.combinedTransferAmount)} ·{' '}
                        <span className="text-emerald-300">สด {formatBaht(grandTotals.combinedCashAmount)}</span>
                      </div>
                      <div className="text-[10px] text-slate-300 font-medium">
                        ชำระแล้ว {formatBaht(grandTotals.combinedPaidAmount)}
                      </div>
                    </td>
                    <td className="py-3.5 px-3" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
};
