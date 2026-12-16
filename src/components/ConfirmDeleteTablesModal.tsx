import React, { useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Landmark,
  Ticket,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { SeatRecord } from '../types/booking';
import { isActiveBookedSeat } from '../utils/dateAndTable';
import { parsePaymentMethod } from '../utils/excelTemplate';
import { formatBaht } from './BookingCard';

interface ConfirmDeleteTablesModalProps {
  isOpen: boolean;
  tables: SeatRecord[];
  categoryColorMap?: Record<string, string>;
  concertName?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDeleteTablesModal: React.FC<ConfirmDeleteTablesModalProps> = ({
  isOpen,
  tables,
  categoryColorMap = {},
  concertName,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  const summary = useMemo(() => {
    let bookedCount = 0;
    let paidCount = 0;
    let checkedInCount = 0;
    let ticketCollectedCount = 0;
    let totalAmount = 0;
    const zoneCounts = new Map<string, { name: string; color: string; count: number }>();

    for (const t of tables) {
      const booked = isActiveBookedSeat(t);
      if (booked) bookedCount += 1;
      if (t.isPaid) paidCount += 1;
      if (t.isCheckedIn) checkedInCount += 1;
      if (t.isTicketCollected) ticketCollectedCount += 1;
      const amt = Number(t.transferAmount);
      if (Number.isFinite(amt) && amt > 0) {
        totalAmount += amt;
      }

      const existingZone = zoneCounts.get(t.categoryId);
      if (existingZone) {
        existingZone.count += 1;
      } else {
        zoneCounts.set(t.categoryId, {
          name: t.categoryName || 'ไม่ระบุโซน',
          color: categoryColorMap[t.categoryId] || '#475569',
          count: 1,
        });
      }
    }

    return {
      bookedCount,
      paidCount,
      checkedInCount,
      ticketCollectedCount,
      totalAmount,
      zones: Array.from(zoneCounts.values()),
    };
  }, [tables, categoryColorMap]);

  if (!isOpen || tables.length === 0) return null;

  const hasBookedOrPaid = summary.bookedCount > 0 || summary.paidCount > 0 || summary.totalAmount > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-xs"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-tables-title"
    >
      <div
        className="w-full max-w-xl bg-white border-[2.5px] border-rose-500 rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Danger Header */}
        <div className="px-6 py-4 bg-rose-50 border-b border-rose-200 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="confirm-delete-tables-title"
                className="text-lg font-extrabold text-slate-900"
              >
                ยืนยันการลบโต๊ะที่เลือก ({tables.length} โต๊ะ)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {concertName ? `งาน: ${concertName} · ` : ''}
                การลบจะนำโต๊ะและรหัสบาร์โค้ด/QR Code ที่เลือกออกจากระบบทันที
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-rose-100 transition-colors cursor-pointer"
            aria-label="ปิดหน้าต่างยืนยันการลบ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {/* Warning or Empty-table info */}
          {hasBookedOrPaid ? (
            <div className="p-4 rounded-xl bg-rose-50 border-2 border-rose-300 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs text-rose-900">
                <p className="font-extrabold text-sm text-rose-800">
                  คำเตือน: มีโต๊ะที่มีข้อมูลการจองหรือยอดเงินรวมอยู่ด้วย!
                </p>
                <p className="leading-relaxed">
                  ใน {tables.length} โต๊ะที่เลือก มีโต๊ะที่ถูกจองแล้ว{' '}
                  <strong className="font-mono">{summary.bookedCount}</strong> โต๊ะ
                  {summary.paidCount > 0 && (
                    <>
                      {' '}· ชำระเงินแล้ว{' '}
                      <strong className="font-mono">{summary.paidCount}</strong> โต๊ะ
                    </>
                  )}
                  {summary.totalAmount > 0 && (
                    <>
                      {' '}· ยอดเงินรวม{' '}
                      <strong className="font-mono">
                        {formatBaht(summary.totalAmount)}
                      </strong>
                    </>
                  )}
                  {(summary.ticketCollectedCount > 0 || summary.checkedInCount > 0) && (
                    <>
                      {' '}· (รับบัตรแล้ว {summary.ticketCollectedCount} / เช็คอินแล้ว{' '}
                      {summary.checkedInCount})
                    </>
                  )}
                </p>
                <p className="text-rose-700 font-semibold">
                  หากต้องการเก็บโต๊ะไว้และลบเฉพาะชื่อผู้จอง ให้ใช้ปุ่ม “ล้างข้อมูลผู้จอง (คืนโต๊ะว่าง)” แทนการลบโต๊ะ
                </p>
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2.5 text-xs text-slate-700">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                โต๊ะที่เลือกทั้งหมด ({tables.length} โต๊ะ) เป็นโต๊ะว่างที่ยังไม่มีข้อมูลผู้จอง
              </span>
            </div>
          )}

          {/* Zone Breakdown */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-500">สรุปตามโซน:</span>
            {summary.zones.map((z) => (
              <span
                key={z.name}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold text-white"
                style={{ backgroundColor: z.color }}
              >
                {z.name} × {z.count}
              </span>
            ))}
          </div>

          {/* Scrollable List of Selected Tables */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-500">
              <span>รายการโต๊ะที่จะถูกลบ</span>
              <span className="font-mono tabular-nums">{tables.length} รายการ</span>
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
              {tables.map((seat) => {
                const zoneColor = categoryColorMap[seat.categoryId] || '#475569';
                const booked = isActiveBookedSeat(seat);
                const method = parsePaymentMethod(seat.paymentMethod);

                return (
                  <div
                    key={seat.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="px-2 py-0.5 rounded text-[11px] font-bold text-white shrink-0"
                        style={{ backgroundColor: zoneColor }}
                      >
                        {seat.categoryName}
                      </span>
                      <span
                        className="font-mono font-extrabold text-sm shrink-0"
                        style={{ color: zoneColor }}
                      >
                        {seat.tableNumber}
                      </span>
                      <span
                        className={`truncate ${
                          booked ? 'font-semibold text-slate-900' : 'text-slate-400 italic'
                        }`}
                      >
                        {booked ? seat.fullName || 'จองแล้ว (ไม่ระบุชื่อ)' : 'โต๊ะว่าง'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {seat.isTicketCollected && (
                        <span
                          title="รับบัตรแล้ว"
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 text-[10px] font-bold"
                        >
                          <Ticket className="w-3 h-3" />
                          รับบัตร
                        </span>
                      )}
                      {seat.isCheckedIn && (
                        <span
                          title="เช็คอินแล้ว"
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 text-[10px] font-bold"
                        >
                          <UserCheck className="w-3 h-3" />
                          เช็คอิน
                        </span>
                      )}
                      {(booked || seat.transferAmount > 0) && (
                        <>
                          <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold text-white ${
                              method === 'cash' ? 'bg-emerald-600' : 'bg-blue-600'
                            }`}
                          >
                            {method === 'cash' ? (
                              <Banknote className="w-2.5 h-2.5" />
                            ) : (
                              <Landmark className="w-2.5 h-2.5" />
                            )}
                            {method === 'cash' ? 'สด' : 'โอน'}
                          </span>
                          <span className="font-mono font-bold text-slate-800">
                            {formatBaht(seat.transferAmount, seat.rawTransferAmount)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl transition-colors cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-extrabold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            ยืนยันลบโต๊ะที่เลือก ({tables.length} โต๊ะ)
          </button>
        </div>
      </div>
    </div>
  );
};
