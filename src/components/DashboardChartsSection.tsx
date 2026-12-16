import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  PieChart,
  TrendingUp,
  Layers,
  Receipt,
  ArrowUpRight,
  Calendar,
} from 'lucide-react';
import {
  CategoryConfig,
  ExpenseRecord,
  IncomeRecord,
  OverallDashboardStats,
  SeatRecord,
  WalkInSaleRecord,
} from '../types/booking';
import { isActiveBookedSeat, isCancelledStatusText, parseBookingDay } from '../utils/dateAndTable';
import { formatBaht } from './BookingCard';

export interface DashboardFinancialSummary {
  seatPaidRevenue: number;
  walkInTotal: number;
  walkInCash: number;
  walkInTransfer: number;
  walkInTicketCount: number;
  walkInCashTickets: number;
  walkInTransferTickets: number;
  otherIncomeTotal: number;
  otherIncomeCash: number;
  otherIncomeTransfer: number;
  otherIncomeCashCount: number;
  otherIncomeTransferCount: number;
  paidRevenue: number;
  unpaidRevenue: number;
  grandTotalRevenue: number;
  combinedTransferAmount: number;
  combinedPaidTransferAmount: number;
  combinedCashAmount: number;
  combinedPaidCashAmount: number;
  totalExpenses: number;
  netProfit: number;
}

interface DashboardChartsSectionProps {
  stats: OverallDashboardStats;
  financialSummary: DashboardFinancialSummary;
  records: SeatRecord[];
  categories: CategoryConfig[];
  expenses: ExpenseRecord[];
  incomes: IncomeRecord[];
  walkInSales: WalkInSaleRecord[];
  onInspectCategoryInSeatMap: (categoryId: string) => void;
  onOpenBackOffice: () => void;
}

function safeNum(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function safeNonNeg(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function formatCompactBaht(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}฿${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (abs >= 10_000) {
    return `${sign}฿${(abs / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return `${sign}฿${Math.round(abs).toLocaleString('th-TH')}`;
}

function pctString(part: number, total: number): string {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return '0%';
  const raw = (part / total) * 100;
  const rounded = Math.round(raw * 10) / 10;
  return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
}

interface DonutSegment {
  id: string;
  label: string;
  sublabel?: string;
  value: number;
  color: string;
  unit: 'baht' | 'seat';
}

interface DailyPoint {
  key: string;
  label: string;
  shortLabel: string;
  sortTimestamp: number;
  tableRevenue: number;
  walkInAndOtherRevenue: number;
  totalRevenue: number;
  cumulativeRevenue: number;
  tableCount: number;
  walkInTickets: number;
}

const EXPENSE_PALETTE = [
  '#E11D48',
  '#F59E0B',
  '#8B5CF6',
  '#0EA5E9',
  '#10B981',
  '#64748B',
];

export const DashboardChartsSection: React.FC<DashboardChartsSectionProps> = ({
  stats,
  financialSummary,
  records,
  categories,
  expenses,
  incomes,
  walkInSales,
  onInspectCategoryInSeatMap,
  onOpenBackOffice,
}) => {
  const [financialMode, setFinancialMode] = useState<'overview' | 'expenses'>('overview');
  const [donutMode, setDonutMode] = useState<'payment' | 'source' | 'seats'>('payment');
  const [zoneMode, setZoneMode] = useState<'seats' | 'revenue'>('seats');
  const [trendMode, setTrendMode] = useState<'daily' | 'cumulative'>('daily');

  const [hoveredDonutId, setHoveredDonutId] = useState<string | null>(null);
  const [hoveredFinId, setHoveredFinId] = useState<string | null>(null);
  const [hoveredDayKey, setHoveredDayKey] = useState<string | null>(null);

  // 1. Financial Bar Chart Data
  const financialBars = useMemo(() => {
    const net = safeNum(financialSummary.netProfit);
    return [
      {
        id: 'paid',
        label: 'รายรับเข้าแล้ว',
        shortLabel: 'รายรับแล้ว',
        value: safeNonNeg(financialSummary.paidRevenue),
        displayValue: safeNonNeg(financialSummary.paidRevenue),
        color: '#059669',
        bgSoft: '#ECFDF5',
        detail: `ค่าโต๊ะ ${formatBaht(financialSummary.seatPaidRevenue)} · Walk-in ${formatBaht(financialSummary.walkInTotal)} · อื่นๆ ${formatBaht(financialSummary.otherIncomeTotal)}`,
      },
      {
        id: 'unpaid',
        label: 'โต๊ะรอชำระ',
        shortLabel: 'รอชำระ',
        value: safeNonNeg(financialSummary.unpaidRevenue),
        displayValue: safeNonNeg(financialSummary.unpaidRevenue),
        color: '#D97706',
        bgSoft: '#FFFBEB',
        detail: `ยอดจองค้างชำระจากโซนที่นั่งทั้งหมด`,
      },
      {
        id: 'expense',
        label: 'รายจ่ายทั้งหมด',
        shortLabel: 'รายจ่าย',
        value: safeNonNeg(financialSummary.totalExpenses),
        displayValue: safeNonNeg(financialSummary.totalExpenses),
        color: '#E11D48',
        bgSoft: '#FFF1F2',
        detail: `บันทึกทั้งหมด ${expenses.length.toLocaleString('th-TH')} รายการ`,
      },
      {
        id: 'net',
        label: net >= 0 ? 'คงเหลือสุทธิ' : 'ขาดทุนสุทธิ',
        shortLabel: net >= 0 ? 'คงเหลือสุทธิ' : 'ขาดทุนสุทธิ',
        value: Math.abs(net),
        displayValue: net,
        color: net >= 0 ? '#2563EB' : '#DC2626',
        bgSoft: net >= 0 ? '#EFF6FF' : '#FEF2F2',
        detail: `รายรับเข้าแล้วหักรายจ่ายทั้งหมด`,
      },
    ];
  }, [financialSummary, expenses.length]);

  const maxFinancialValue = useMemo(() => {
    const maxVal = Math.max(...financialBars.map((b) => b.value), 0);
    return maxVal > 0 ? maxVal : 1;
  }, [financialBars]);

  // 1b. Expense Category Breakdown
  const expenseCategories = useMemo(() => {
    const grouped = new Map<string, { label: string; amount: number; count: number }>();
    for (const exp of expenses) {
      const key = (exp.categoryLabel || exp.category || 'อื่นๆ').trim() || 'อื่นๆ';
      const existing = grouped.get(key);
      const amt = safeNonNeg(exp.amount);
      if (existing) {
        existing.amount += amt;
        existing.count += 1;
      } else {
        grouped.set(key, { label: key, amount: amt, count: 1 });
      }
    }
    return Array.from(grouped.values())
      .sort((a, b) => b.amount - a.amount)
      .map((item, idx) => ({
        ...item,
        color: EXPENSE_PALETTE[idx % EXPENSE_PALETTE.length],
      }));
  }, [expenses]);

  // 2. Interactive Donut Segments
  const donutData = useMemo((): {
    segments: DonutSegment[];
    total: number;
    centerTitle: string;
    unit: 'baht' | 'seat';
  } => {
    if (donutMode === 'payment') {
      const transferVal = safeNonNeg(financialSummary.combinedTransferAmount);
      const cashVal = safeNonNeg(financialSummary.combinedCashAmount);
      const total = transferVal + cashVal;
      return {
        segments: [
          {
            id: 'transfer',
            label: 'เงินโอน',
            sublabel: `ชำระแล้ว ${formatBaht(financialSummary.combinedPaidTransferAmount)}`,
            value: transferVal,
            color: '#2563EB',
            unit: 'baht',
          },
          {
            id: 'cash',
            label: 'เงินสด',
            sublabel: `ชำระแล้ว ${formatBaht(financialSummary.combinedPaidCashAmount)}`,
            value: cashVal,
            color: '#059669',
            unit: 'baht',
          },
        ],
        total,
        centerTitle: 'ยอดรวมช่องทาง',
        unit: 'baht',
      };
    }

    if (donutMode === 'source') {
      const seatPaid = safeNonNeg(financialSummary.seatPaidRevenue);
      const walkIn = safeNonNeg(financialSummary.walkInTotal);
      const other = safeNonNeg(financialSummary.otherIncomeTotal);
      const unpaid = safeNonNeg(financialSummary.unpaidRevenue);
      const total = seatPaid + walkIn + other + unpaid;
      return {
        segments: [
          {
            id: 'seat_paid',
            label: 'ค่าโต๊ะ (ชำระแล้ว)',
            sublabel: `${stats.paidSeats.toLocaleString('th-TH')} โต๊ะ`,
            value: seatPaid,
            color: '#059669',
            unit: 'baht',
          },
          {
            id: 'walkin',
            label: 'บัตร Walk-in',
            sublabel: `${financialSummary.walkInTicketCount.toLocaleString('th-TH')} ใบ`,
            value: walkIn,
            color: '#D97706',
            unit: 'baht',
          },
          {
            id: 'other_income',
            label: 'รายรับหลังบ้านอื่น',
            sublabel: `${incomes.length.toLocaleString('th-TH')} รายการ`,
            value: other,
            color: '#4F46E5',
            unit: 'baht',
          },
          {
            id: 'seat_unpaid',
            label: 'ค่าโต๊ะ (รอชำระ)',
            sublabel: `${Math.max(0, stats.bookedSeats - stats.paidSeats).toLocaleString('th-TH')} โต๊ะจอง`,
            value: unpaid,
            color: '#94A3B8',
            unit: 'baht',
          },
        ],
        total,
        centerTitle: 'ยอดรวมทุกแหล่ง',
        unit: 'baht',
      };
    }

    const paidSeats = safeNonNeg(stats.paidSeats);
    const bookedUnpaidSeats = Math.max(0, safeNonNeg(stats.bookedSeats) - paidSeats);
    const emptySeats = safeNonNeg(stats.unbookedSeats);
    const total = paidSeats + bookedUnpaidSeats + emptySeats;
    return {
      segments: [
        {
          id: 'paid_seats',
          label: 'ชำระเงินแล้ว',
          sublabel: `เช็คอินแล้ว ${stats.checkedInSeats.toLocaleString('th-TH')} โต๊ะ`,
          value: paidSeats,
          color: '#059669',
          unit: 'seat',
        },
        {
          id: 'booked_unpaid',
          label: 'จองแล้ว (รอชำระ)',
          sublabel: 'ยังไม่ยืนยันชำระครบ',
          value: bookedUnpaidSeats,
          color: '#F59E0B',
          unit: 'seat',
        },
        {
          id: 'empty_seats',
          label: 'โต๊ะว่าง',
          sublabel: 'พร้อมเปิดรับจอง',
          value: emptySeats,
          color: '#CBD5E1',
          unit: 'seat',
        },
      ],
      total,
      centerTitle: 'โต๊ะทั้งหมด',
      unit: 'seat',
    };
  }, [donutMode, financialSummary, stats, incomes.length]);

  const activeDonutSegment = useMemo(
    () => donutData.segments.find((s) => s.id === hoveredDonutId) || null,
    [donutData.segments, hoveredDonutId]
  );

  // 3. Zone Comparison Max Values
  const maxZoneSeats = useMemo(
    () => Math.max(...stats.byCategory.map((c) => c.totalSeats), 1),
    [stats.byCategory]
  );

  const maxZoneRevenue = useMemo(
    () => Math.max(...stats.byCategory.map((c) => c.totalTransferAmount), 1),
    [stats.byCategory]
  );

  // 4. Daily Revenue Trend (strictly grouped by local YYYY-MM-DD via parseBookingDay)
  const dailySeries = useMemo((): DailyPoint[] => {
    const activeCatIdSet = new Set(categories.map((c) => c.id));
    const bucketMap = new Map<
      string,
      {
        key: string;
        label: string;
        shortLabel: string;
        sortTimestamp: number;
        tableRevenue: number;
        walkInAndOtherRevenue: number;
        tableCount: number;
        walkInTickets: number;
      }
    >();

    const ensureBucket = (rawDate: string | undefined | null) => {
      const parsed = parseBookingDay(rawDate);
      if (parsed.isUndated || parsed.sortTimestamp < 0) return null;
      let existing = bucketMap.get(parsed.key);
      if (!existing) {
        existing = {
          key: parsed.key,
          label: parsed.displayLabel,
          shortLabel: parsed.shortAxisLabel,
          sortTimestamp: parsed.sortTimestamp,
          tableRevenue: 0,
          walkInAndOtherRevenue: 0,
          tableCount: 0,
          walkInTickets: 0,
        };
        bucketMap.set(parsed.key, existing);
      }
      return existing;
    };

    for (const r of records) {
      if (activeCatIdSet.size > 0 && !activeCatIdSet.has(r.categoryId)) continue;
      if (isCancelledStatusText(r.rawPaidStatus)) continue;
      if (!isActiveBookedSeat(r)) continue;
      const bucket = ensureBucket(r.transferDate);
      if (!bucket) continue;
      bucket.tableCount += 1;
      bucket.tableRevenue += safeNonNeg(r.transferAmount);
    }

    for (const w of walkInSales) {
      const bucket = ensureBucket(w.saleDate || w.createdAt);
      if (!bucket) continue;
      bucket.walkInTickets += Math.max(0, Math.floor(safeNonNeg(w.quantity)));
      bucket.walkInAndOtherRevenue += safeNonNeg(w.totalAmount);
    }

    for (const inc of incomes) {
      const bucket = ensureBucket(inc.incomeDate || inc.createdAt);
      if (!bucket) continue;
      bucket.walkInAndOtherRevenue += safeNonNeg(inc.amount);
    }

    const sorted = Array.from(bucketMap.values()).sort(
      (a, b) => a.sortTimestamp - b.sortTimestamp
    );

    let running = 0;
    return sorted.map((item) => {
      const totalRevenue = item.tableRevenue + item.walkInAndOtherRevenue;
      running += totalRevenue;
      return {
        ...item,
        totalRevenue,
        cumulativeRevenue: running,
      };
    });
  }, [records, categories, walkInSales, incomes]);

  const maxDailyValue = useMemo(() => {
    if (dailySeries.length === 0) return 1;
    const rawMax =
      trendMode === 'daily'
        ? Math.max(...dailySeries.map((d) => d.totalRevenue), 0)
        : Math.max(...dailySeries.map((d) => d.cumulativeRevenue), 0);
    return rawMax > 0 ? rawMax : 1;
  }, [dailySeries, trendMode]);

  const activeDayPoint = useMemo(() => {
    if (dailySeries.length === 0) return null;
    if (hoveredDayKey) {
      return dailySeries.find((d) => d.key === hoveredDayKey) || dailySeries[dailySeries.length - 1];
    }
    return dailySeries[dailySeries.length - 1];
  }, [dailySeries, hoveredDayKey]);

  // Donut SVG geometry (radius 64, circumference ~402.12)
  const DONUT_RADIUS = 64;
  const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

  const donutArcs = useMemo(() => {
    const total = donutData.total;
    if (total <= 0) return [];
    let cumulativeFraction = 0;
    return donutData.segments
      .filter((s) => s.value > 0)
      .map((seg) => {
        const fraction = seg.value / total;
        const dashLength = fraction * DONUT_CIRCUMFERENCE;
        const dashOffset = -cumulativeFraction * DONUT_CIRCUMFERENCE;
        cumulativeFraction += fraction;
        return {
          ...seg,
          fraction,
          dashLength,
          dashOffset,
        };
      });
  }, [donutData, DONUT_CIRCUMFERENCE]);

  // Daily trend SVG layout constants
  const TREND_W = 540;
  const TREND_H = 210;
  const TREND_PAD = { top: 18, right: 16, bottom: 34, left: 56 };
  const plotW = TREND_W - TREND_PAD.left - TREND_PAD.right;
  const plotH = TREND_H - TREND_PAD.top - TREND_PAD.bottom;

  const cumulativePathData = useMemo(() => {
    if (dailySeries.length === 0) return { linePath: '', areaPath: '', points: [] as Array<{ x: number; y: number; point: DailyPoint }> };
    const pts = dailySeries.map((point, idx) => {
      const x =
        dailySeries.length === 1
          ? TREND_PAD.left + plotW / 2
          : TREND_PAD.left + (idx / (dailySeries.length - 1)) * plotW;
      const y = TREND_PAD.top + plotH - (point.cumulativeRevenue / maxDailyValue) * plotH;
      return { x, y, point };
    });
    const linePath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const baseY = (TREND_PAD.top + plotH).toFixed(1);
    const areaPath =
      pts.length === 1
        ? `M ${(pts[0].x - 24).toFixed(1)} ${baseY} L ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${(pts[0].x + 24).toFixed(1)} ${baseY} Z`
        : `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${baseY} L ${pts[0].x.toFixed(1)} ${baseY} Z`;
    return { linePath, areaPath, points: pts };
  }, [dailySeries, maxDailyValue, plotW, plotH, TREND_PAD.left, TREND_PAD.top]);

  const activeFinBar = useMemo(
    () => financialBars.find((b) => b.id === hoveredFinId) || null,
    [financialBars, hoveredFinId]
  );

  // Label stride to prevent overlapping X-axis labels on dense date ranges
  const xLabelStride = dailySeries.length <= 7 ? 1 : Math.ceil(dailySeries.length / 7);

  return (
    <section className="space-y-4" aria-label="กราฟวิเคราะห์ข้อมูลคอนเสิร์ต">
      {/* Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-indigo-600" />
            กราฟวิเคราะห์การเงิน โซนที่นั่ง และยอดรายวัน
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            อัปเดตอัตโนมัติตามข้อมูลงานคอนเสิร์ตที่เลือก ชี้เมาส์หรือแตะบนกราฟเพื่อดูรายละเอียดตัวเลข
          </p>
        </div>
      </div>

      {/* 2x2 Charts Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* CHART 1: Financial Overview / Expense Breakdown */}
        <div className="bg-white rounded-2xl border-2 border-slate-200 p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {financialMode === 'overview'
                    ? 'เปรียบเทียบรายรับ รายจ่าย และคงเหลือสุทธิ'
                    : 'สัดส่วนรายจ่ายแยกตามหมวดหมู่'}
                </h3>
                <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {financialMode === 'overview'
                    ? `รายรับรวมทุกแหล่ง ${formatBaht(financialSummary.grandTotalRevenue)}`
                    : `รายจ่ายรวม ${formatBaht(financialSummary.totalExpenses)} (${expenses.length} รายการ)`}
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
              <button
                type="button"
                onClick={() => setFinancialMode('overview')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  financialMode === 'overview'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ภาพรวมงบ
              </button>
              <button
                type="button"
                onClick={() => setFinancialMode('expenses')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  financialMode === 'expenses'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                หมวดรายจ่าย
              </button>
            </div>
          </div>

          {financialMode === 'overview' ? (
            <div className="space-y-3">
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox="0 0 500 220"
                  className="w-full h-56 select-none"
                  role="img"
                  aria-label="กราฟแท่งเปรียบเทียบรายรับ รายจ่าย และคงเหลือสุทธิ"
                >
                  {/* Horizontal Gridlines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = 26 + (1 - ratio) * 150;
                    const tickValue = maxFinancialValue * ratio;
                    return (
                      <g key={ratio}>
                        <line
                          x1={60}
                          y1={y}
                          x2={486}
                          y2={y}
                          stroke={ratio === 0 ? '#CBD5E1' : '#E2E8F0'}
                          strokeWidth={ratio === 0 ? 1.5 : 1}
                          strokeDasharray={ratio === 0 ? undefined : '4 4'}
                        />
                        <text
                          x={52}
                          y={y + 4}
                          textAnchor="end"
                          className="fill-slate-500 text-[10px] font-mono tabular-nums"
                        >
                          {formatCompactBaht(tickValue)}
                        </text>
                      </g>
                    );
                  })}

                  {/* Vertical Bars */}
                  {financialBars.map((bar, idx) => {
                    const slotW = (486 - 68) / financialBars.length;
                    const barW = Math.min(64, slotW * 0.56);
                    const centerX = 68 + slotW * idx + slotW / 2;
                    const barH = Math.max(bar.value > 0 ? 4 : 0, (bar.value / maxFinancialValue) * 150);
                    const barY = 176 - barH;
                    const isHovered = hoveredFinId === bar.id;

                    return (
                      <g
                        key={bar.id}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredFinId(bar.id)}
                        onMouseLeave={() => setHoveredFinId(null)}
                        onClick={() =>
                          setHoveredFinId((prev) => (prev === bar.id ? null : bar.id))
                        }
                      >
                        <rect
                          x={centerX - slotW / 2 + 4}
                          y={20}
                          width={slotW - 8}
                          height={160}
                          rx={8}
                          fill={isHovered ? '#F8FAFC' : 'transparent'}
                        />
                        <rect
                          x={centerX - barW / 2}
                          y={barY}
                          width={barW}
                          height={barH}
                          rx={7}
                          fill={bar.color}
                          opacity={hoveredFinId && !isHovered ? 0.5 : 1}
                          className="transition-all duration-200"
                        />
                        <text
                          x={centerX}
                          y={Math.max(16, barY - 7)}
                          textAnchor="middle"
                          className="text-[11px] font-bold font-mono tabular-nums"
                          fill={bar.color}
                        >
                          {formatCompactBaht(bar.displayValue)}
                        </text>
                        <text
                          x={centerX}
                          y={198}
                          textAnchor="middle"
                          className="fill-slate-700 text-[11px] font-bold"
                        >
                          {bar.shortLabel}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Detail Footer Bar */}
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                {activeFinBar ? (
                  <>
                    <span className="font-bold text-slate-900 flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: activeFinBar.color }}
                      />
                      {activeFinBar.label}:{' '}
                      <span className="font-mono tabular-nums" style={{ color: activeFinBar.color }}>
                        {formatBaht(activeFinBar.displayValue)}
                      </span>
                    </span>
                    <span className="text-slate-600">{activeFinBar.detail}</span>
                  </>
                ) : (
                  <>
                    <span className="font-semibold text-slate-700">
                      อัตรารายจ่ายต่อรายรับที่เข้าแล้ว
                    </span>
                    <span className="font-mono font-bold tabular-nums text-slate-900">
                      {pctString(financialSummary.totalExpenses, financialSummary.paidRevenue)} ·{' '}
                      <span
                        className={
                          financialSummary.netProfit >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }
                      >
                        {financialSummary.netProfit >= 0 ? 'คงเหลือ ' : 'ขาดทุน '}
                        {formatBaht(financialSummary.netProfit)}
                      </span>
                    </span>
                  </>
                )}
              </div>
            </div>
          ) : expenseCategories.length === 0 ? (
            <div className="flex-1 min-h-56 flex flex-col items-center justify-center text-center gap-3 py-6">
              <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-500">
                <Receipt className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-800">ยังไม่มีรายการรายจ่ายในคอนเสิร์ตนี้</p>
                <p className="text-xs text-slate-500">
                  เมื่อบันทึกรายจ่ายในระบบหลังบ้าน กราฟสัดส่วนแต่ละหมวดจะแสดงที่นี่ทันที
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenBackOffice}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer"
              >
                เพิ่มรายจ่ายหลังบ้าน
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div className="space-y-3 py-1">
              {expenseCategories.map((cat) => {
                const shareNum =
                  financialSummary.totalExpenses > 0
                    ? Math.min(100, (cat.amount / financialSummary.totalExpenses) * 100)
                    : 0;
                return (
                  <div key={cat.label} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-800 flex items-center gap-2 truncate">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.label}
                        <span className="text-slate-500 font-normal">({cat.count} รายการ)</span>
                      </span>
                      <span className="font-mono font-bold tabular-nums text-slate-900 shrink-0">
                        {formatBaht(cat.amount)}{' '}
                        <span className="text-slate-500 font-normal">
                          ({pctString(cat.amount, financialSummary.totalExpenses)})
                        </span>
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-slate-100 rounded-md overflow-hidden">
                      <div
                        className="h-full rounded-md transition-all duration-300"
                        style={{ width: `${Math.max(2, shareNum)}%`, backgroundColor: cat.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* CHART 2: Interactive Donut Chart (Payment Method / Revenue Source / Seat Status) */}
        <div className="bg-white rounded-2xl border-2 border-slate-200 p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700">
                <PieChart className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {donutMode === 'payment'
                    ? 'สัดส่วนช่องทางชำระเงิน (เงินโอน vs เงินสด)'
                    : donutMode === 'source'
                      ? 'สัดส่วนแหล่งที่มาของรายรับ'
                      : 'สัดส่วนสถานะโต๊ะทั้งหมด'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  สลับมุมมองเพื่อเทียบช่องทางรับเงิน แหล่งรายรับ หรือสถานะที่นั่ง
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setDonutMode('payment');
                  setHoveredDonutId(null);
                }}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  donutMode === 'payment'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                โอน/สด
              </button>
              <button
                type="button"
                onClick={() => {
                  setDonutMode('source');
                  setHoveredDonutId(null);
                }}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  donutMode === 'source'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                แหล่งรายรับ
              </button>
              <button
                type="button"
                onClick={() => {
                  setDonutMode('seats');
                  setHoveredDonutId(null);
                }}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  donutMode === 'seats'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                สถานะโต๊ะ
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-4 my-auto">
            {/* Donut SVG */}
            <div className="sm:col-span-5 flex items-center justify-center">
              <svg
                viewBox="0 0 180 180"
                className="w-44 h-44 select-none"
                role="img"
                aria-label="กราฟโดนัทแสดงสัดส่วนข้อมูล"
              >
                <circle
                  cx={90}
                  cy={90}
                  r={DONUT_RADIUS}
                  fill="none"
                  stroke="#F1F5F9"
                  strokeWidth={22}
                />
                {donutArcs.map((arc) => {
                  const isHovered = hoveredDonutId === arc.id;
                  return (
                    <circle
                      key={arc.id}
                      cx={90}
                      cy={90}
                      r={DONUT_RADIUS}
                      fill="none"
                      stroke={arc.color}
                      strokeWidth={isHovered ? 26 : 22}
                      strokeDasharray={`${arc.dashLength} ${DONUT_CIRCUMFERENCE}`}
                      strokeDashoffset={arc.dashOffset}
                      transform="rotate(-90 90 90)"
                      opacity={hoveredDonutId && !isHovered ? 0.45 : 1}
                      className="cursor-pointer transition-all duration-200"
                      onMouseEnter={() => setHoveredDonutId(arc.id)}
                      onMouseLeave={() => setHoveredDonutId(null)}
                      onClick={() =>
                        setHoveredDonutId((prev) => (prev === arc.id ? null : arc.id))
                      }
                    />
                  );
                })}

                {/* Center Label */}
                <text
                  x={90}
                  y={80}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-bold"
                >
                  {activeDonutSegment ? activeDonutSegment.label : donutData.centerTitle}
                </text>
                <text
                  x={90}
                  y={100}
                  textAnchor="middle"
                  className="fill-slate-900 text-[15px] font-extrabold font-mono tabular-nums"
                >
                  {activeDonutSegment
                    ? activeDonutSegment.unit === 'baht'
                      ? formatCompactBaht(activeDonutSegment.value)
                      : `${activeDonutSegment.value.toLocaleString('th-TH')} โต๊ะ`
                    : donutData.unit === 'baht'
                      ? formatCompactBaht(donutData.total)
                      : `${donutData.total.toLocaleString('th-TH')} โต๊ะ`}
                </text>
                <text
                  x={90}
                  y={116}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px] font-mono tabular-nums font-bold"
                >
                  {activeDonutSegment
                    ? pctString(activeDonutSegment.value, donutData.total)
                    : donutData.total > 0
                      ? '100%'
                      : 'ไม่มีข้อมูล'}
                </text>
              </svg>
            </div>

            {/* Interactive Legend Rows */}
            <div className="sm:col-span-7 space-y-2">
              {donutData.segments.map((seg) => {
                const isHovered = hoveredDonutId === seg.id;
                const share = pctString(seg.value, donutData.total);
                return (
                  <div
                    key={seg.id}
                    onMouseEnter={() => setHoveredDonutId(seg.id)}
                    onMouseLeave={() => setHoveredDonutId(null)}
                    onClick={() => setHoveredDonutId((prev) => (prev === seg.id ? null : seg.id))}
                    className={`px-3 py-2 rounded-xl border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      isHovered
                        ? 'bg-slate-50 border-slate-300'
                        : 'bg-white border-slate-200/80 hover:border-slate-300'
                    }`}
                  >
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span
                        className="w-3 h-3 rounded-xs shrink-0"
                        style={{ backgroundColor: seg.color }}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{seg.label}</p>
                        {seg.sublabel && (
                          <p className="text-[11px] text-slate-500 font-mono tabular-nums truncate">
                            {seg.sublabel}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-extrabold font-mono tabular-nums text-slate-900">
                        {seg.unit === 'baht'
                          ? formatBaht(seg.value)
                          : `${seg.value.toLocaleString('th-TH')} โต๊ะ`}
                      </p>
                      <p className="text-[11px] font-mono font-bold tabular-nums text-slate-500">
                        {share}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* CHART 3: Zone Comparison Chart (Seats / Revenue per Zone) */}
        <div className="bg-white rounded-2xl border-2 border-slate-200 p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {zoneMode === 'seats'
                    ? 'เปรียบเทียบจำนวนโต๊ะและอัตราการจองรายโซน'
                    : 'เปรียบเทียบยอดเงินรวมรายโซน (โอน vs สด)'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  คลิกชื่อโซนเพื่อเปิดดูผังที่นั่งของโซนนั้นโดยตรง
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
              <button
                type="button"
                onClick={() => setZoneMode('seats')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  zoneMode === 'seats'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                จำนวนโต๊ะ
              </button>
              <button
                type="button"
                onClick={() => setZoneMode('revenue')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  zoneMode === 'revenue'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ยอดเงิน (฿)
              </button>
            </div>
          </div>

          {stats.byCategory.length === 0 ? (
            <div className="min-h-48 flex items-center justify-center text-xs text-slate-500">
              ยังไม่มีโซนที่นั่งในงานคอนเสิร์ตนี้
            </div>
          ) : (
            <div className="space-y-3.5">
              {stats.byCategory.map((cat) => {
                const paidCount = safeNonNeg(cat.paidSeats);
                const bookedUnpaid = Math.max(0, safeNonNeg(cat.bookedSeats) - paidCount);
                const emptyCount = safeNonNeg(cat.unbookedSeats);

                const totalWidthPct =
                  zoneMode === 'seats'
                    ? (cat.totalSeats / maxZoneSeats) * 100
                    : (cat.totalTransferAmount / maxZoneRevenue) * 100;

                const paidInnerPct =
                  cat.totalSeats > 0 ? (paidCount / cat.totalSeats) * 100 : 0;
                const bookedUnpaidInnerPct =
                  cat.totalSeats > 0 ? (bookedUnpaid / cat.totalSeats) * 100 : 0;

                const transferInnerPct =
                  cat.totalTransferAmount > 0
                    ? (cat.transferMethodAmount / cat.totalTransferAmount) * 100
                    : 0;
                const cashInnerPct =
                  cat.totalTransferAmount > 0
                    ? (cat.cashAmount / cat.totalTransferAmount) * 100
                    : 0;

                return (
                  <button
                    key={cat.categoryId}
                    type="button"
                    onClick={() => onInspectCategoryInSeatMap(cat.categoryId)}
                    className="w-full text-left group space-y-1.5 p-2.5 -mx-2.5 rounded-xl hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-xs shrink-0"
                          style={{ backgroundColor: cat.colorHex }}
                        />
                        <span className="group-hover:underline">{cat.categoryName}</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-700" />
                      </span>

                      {zoneMode === 'seats' ? (
                        <span className="font-mono tabular-nums text-slate-700 font-semibold">
                          จอง {cat.bookedSeats}/{cat.totalSeats} โต๊ะ (
                          <span className="font-bold text-slate-900">
                            {pctString(cat.bookedSeats, cat.totalSeats)}
                          </span>
                          )
                        </span>
                      ) : (
                        <span className="font-mono tabular-nums font-bold text-slate-900">
                          {formatBaht(cat.totalTransferAmount)}{' '}
                          <span className="text-slate-500 font-normal">
                            ({pctString(cat.totalTransferAmount, stats.totalTransferAmount)})
                          </span>
                        </span>
                      )}
                    </div>

                    {/* Proportional Stacked Bar */}
                    <div className="w-full h-5 bg-slate-100 rounded-md overflow-hidden p-0.5">
                      <div
                        className="h-full rounded-xs overflow-hidden flex transition-all duration-300"
                        style={{
                          width: `${Math.max(cat.totalSeats > 0 || cat.totalTransferAmount > 0 ? 3 : 0, totalWidthPct)}%`,
                        }}
                      >
                        {zoneMode === 'seats' ? (
                          <>
                            {paidCount > 0 && (
                              <div
                                className="h-full transition-all duration-300"
                                style={{
                                  width: `${paidInnerPct}%`,
                                  backgroundColor: cat.colorHex,
                                }}
                                title={`ชำระแล้ว ${paidCount} โต๊ะ`}
                              />
                            )}
                            {bookedUnpaid > 0 && (
                              <div
                                className="h-full bg-amber-400 transition-all duration-300"
                                style={{ width: `${bookedUnpaidInnerPct}%` }}
                                title={`จองรอชำระ ${bookedUnpaid} โต๊ะ`}
                              />
                            )}
                            {emptyCount > 0 && (
                              <div
                                className="h-full bg-slate-300/80 transition-all duration-300 flex-1"
                                title={`ว่าง ${emptyCount} โต๊ะ`}
                              />
                            )}
                          </>
                        ) : (
                          <>
                            {cat.transferMethodAmount > 0 && (
                              <div
                                className="h-full bg-blue-600 transition-all duration-300"
                                style={{ width: `${transferInnerPct}%` }}
                                title={`เงินโอน ${formatBaht(cat.transferMethodAmount)}`}
                              />
                            )}
                            {cat.cashAmount > 0 && (
                              <div
                                className="h-full bg-emerald-600 transition-all duration-300"
                                style={{ width: `${cashInnerPct}%` }}
                                title={`เงินสด ${formatBaht(cat.cashAmount)}`}
                              />
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    {/* Compact Sub-Metrics */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-600">
                      {zoneMode === 'seats' ? (
                        <>
                          <span>ชำระแล้ว {paidCount}</span>
                          <span>รอชำระ {bookedUnpaid}</span>
                          <span>ว่าง {emptyCount}</span>
                          <span>รับบัตร {cat.ticketCollectedSeats}</span>
                        </>
                      ) : (
                        <>
                          <span className="text-blue-700 font-semibold">
                            โอน: {formatBaht(cat.transferMethodAmount)}
                          </span>
                          <span className="text-emerald-700 font-semibold">
                            สด: {formatBaht(cat.cashAmount)}
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })}

              {/* Legend */}
              <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
                {zoneMode === 'seats' ? (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-slate-800" />
                      สีประจำโซน = ชำระแล้ว
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-amber-400" />
                      จองรอชำระ
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-slate-300" />
                      โต๊ะว่าง
                    </span>
                  </>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
                      เงินโอน
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600" />
                      เงินสด
                    </span>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* CHART 4: Daily Revenue & Cumulative Trend Chart */}
        <div className="bg-white rounded-2xl border-2 border-slate-200 p-5 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-700">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {trendMode === 'daily'
                    ? 'แนวโน้มยอดรายรับรายวัน (ค่าโต๊ะ + Walk-in/อื่นๆ)'
                    : 'กราฟยอดรายรับสะสมต่อเนื่องตามวันที่'}
                </h3>
                <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {dailySeries.length > 0
                    ? `ข้อมูลที่มีวันที่ทั้งหมด ${dailySeries.length} วัน`
                    : 'จัดกลุ่มตามวันที่จอง/ขายในเวลาท้องถิ่น'}
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
              <button
                type="button"
                onClick={() => setTrendMode('daily')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  trendMode === 'daily'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ยอดรายวัน
              </button>
              <button
                type="button"
                onClick={() => setTrendMode('cumulative')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  trendMode === 'cumulative'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ยอดสะสม
              </button>
            </div>
          </div>

          {dailySeries.length === 0 ? (
            <div className="flex-1 min-h-56 flex flex-col items-center justify-center text-center gap-2.5 py-6">
              <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-500">
                <Calendar className="w-5 h-5" />
              </div>
              <p className="text-sm font-bold text-slate-800">ยังไม่มีข้อมูลยอดจองที่ระบุวันที่</p>
              <p className="text-xs text-slate-500 max-w-xs">
                เมื่อมีการจองโต๊ะ ขายบัตร Walk-in หรือบันทึกรายรับพร้อมวันที่ กราฟแนวโน้มรายวันจะสร้างให้อัตโนมัติ
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${TREND_W} ${TREND_H}`}
                  className="w-full h-52 select-none"
                  role="img"
                  aria-label="กราฟแนวโน้มยอดรายรับรายวันและยอดสะสม"
                >
                  <defs>
                    <linearGradient id="cumulativeAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#4F46E5" stopOpacity="0.28" />
                      <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>

                  {/* Horizontal Gridlines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = TREND_PAD.top + (1 - ratio) * plotH;
                    const tickVal = maxDailyValue * ratio;
                    return (
                      <g key={ratio}>
                        <line
                          x1={TREND_PAD.left}
                          y1={y}
                          x2={TREND_W - TREND_PAD.right}
                          y2={y}
                          stroke={ratio === 0 ? '#CBD5E1' : '#E2E8F0'}
                          strokeWidth={ratio === 0 ? 1.5 : 1}
                          strokeDasharray={ratio === 0 ? undefined : '4 4'}
                        />
                        <text
                          x={TREND_PAD.left - 8}
                          y={y + 4}
                          textAnchor="end"
                          className="fill-slate-500 text-[10px] font-mono tabular-nums"
                        >
                          {formatCompactBaht(tickVal)}
                        </text>
                      </g>
                    );
                  })}

                  {trendMode === 'daily' ? (
                    dailySeries.map((day, idx) => {
                      const slotW = plotW / dailySeries.length;
                      const barW = Math.max(8, Math.min(34, slotW * 0.62));
                      const centerX = TREND_PAD.left + slotW * idx + slotW / 2;
                      const totalH = (day.totalRevenue / maxDailyValue) * plotH;
                      const tableH = (day.tableRevenue / maxDailyValue) * plotH;
                      const extraH = Math.max(0, totalH - tableH);
                      const baseY = TREND_PAD.top + plotH;
                      const isActive = activeDayPoint?.key === day.key;
                      const showLabel =
                        idx % xLabelStride === 0 || idx === dailySeries.length - 1;

                      return (
                        <g
                          key={day.key}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredDayKey(day.key)}
                          onClick={() => setHoveredDayKey(day.key)}
                        >
                          <rect
                            x={centerX - slotW / 2}
                            y={TREND_PAD.top}
                            width={slotW}
                            height={plotH}
                            fill={isActive ? '#EEF2FF' : 'transparent'}
                            opacity={isActive ? 0.65 : 0}
                          />
                          {/* Table Revenue Segment */}
                          {tableH > 0 && (
                            <rect
                              x={centerX - barW / 2}
                              y={baseY - tableH}
                              width={barW}
                              height={Math.max(2, tableH)}
                              rx={extraH > 0 ? 0 : 4}
                              fill="#4F46E5"
                            />
                          )}
                          {/* Walk-in & Other Revenue Segment stacked on top */}
                          {extraH > 0 && (
                            <rect
                              x={centerX - barW / 2}
                              y={baseY - tableH - extraH}
                              width={barW}
                              height={Math.max(2, extraH)}
                              rx={4}
                              fill="#F59E0B"
                            />
                          )}
                          {showLabel && (
                            <text
                              x={centerX}
                              y={TREND_H - 10}
                              textAnchor="middle"
                              className={`text-[10px] font-mono tabular-nums ${
                                isActive ? 'fill-indigo-700 font-bold' : 'fill-slate-500'
                              }`}
                            >
                              {day.shortLabel}
                            </text>
                          )}
                        </g>
                      );
                    })
                  ) : (
                    <>
                      <path d={cumulativePathData.areaPath} fill="url(#cumulativeAreaGrad)" />
                      <path
                        d={cumulativePathData.linePath}
                        fill="none"
                        stroke="#4F46E5"
                        strokeWidth={2.5}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {cumulativePathData.points.map((pt, idx) => {
                        const isActive = activeDayPoint?.key === pt.point.key;
                        const showLabel =
                          idx % xLabelStride === 0 || idx === dailySeries.length - 1;
                        return (
                          <g
                            key={pt.point.key}
                            className="cursor-pointer"
                            onMouseEnter={() => setHoveredDayKey(pt.point.key)}
                            onClick={() => setHoveredDayKey(pt.point.key)}
                          >
                            {isActive && (
                              <line
                                x1={pt.x}
                                y1={TREND_PAD.top}
                                x2={pt.x}
                                y2={TREND_PAD.top + plotH}
                                stroke="#6366F1"
                                strokeWidth={1.25}
                                strokeDasharray="3 3"
                              />
                            )}
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={isActive ? 5.5 : 3.5}
                              fill={isActive ? '#4F46E5' : '#FFFFFF'}
                              stroke="#4F46E5"
                              strokeWidth={2}
                            />
                            {/* Larger invisible hit target */}
                            <circle cx={pt.x} cy={pt.y} r={14} fill="transparent" />
                            {showLabel && (
                              <text
                                x={pt.x}
                                y={TREND_H - 10}
                                textAnchor="middle"
                                className={`text-[10px] font-mono tabular-nums ${
                                  isActive ? 'fill-indigo-700 font-bold' : 'fill-slate-500'
                                }`}
                              >
                                {pt.point.shortLabel}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </>
                  )}
                </svg>
              </div>

              {/* Active Day Summary Strip */}
              {activeDayPoint && (
                <div className="px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-bold text-slate-900">{activeDayPoint.label}</span>
                    <span className="font-mono tabular-nums text-indigo-700 font-bold">
                      ค่าโต๊ะ {formatBaht(activeDayPoint.tableRevenue)} ({activeDayPoint.tableCount} โต๊ะ)
                    </span>
                    {activeDayPoint.walkInAndOtherRevenue > 0 && (
                      <span className="font-mono tabular-nums text-amber-700 font-bold">
                        Walk-in/อื่นๆ {formatBaht(activeDayPoint.walkInAndOtherRevenue)}
                        {activeDayPoint.walkInTickets > 0
                          ? ` (${activeDayPoint.walkInTickets} ใบ)`
                          : ''}
                      </span>
                    )}
                  </div>
                  <span className="font-mono font-extrabold tabular-nums text-slate-900">
                    {trendMode === 'daily'
                      ? `รวมวันนั้น ${formatBaht(activeDayPoint.totalRevenue)}`
                      : `สะสมถึงวันนี้ ${formatBaht(activeDayPoint.cumulativeRevenue)}`}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
