import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Music2,
  Plus,
  Save,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { ConcertEvent } from '../types/booking';
import {
  getTodayThaiDateString,
  isoDateToThaiInputString,
  parseBookingDay,
} from '../utils/dateAndTable';
import { parseTransferAmount } from '../utils/excelTemplate';
import { CustomAmountInput } from './CustomAmountInput';

export interface ConcertFormValues {
  name: string;
  eventDate: string;
  notes: string;
  defaultPrice?: number;
  useEmptyLayout: boolean;
}

interface ConcertModalProps {
  isOpen: boolean;
  editingConcert: ConcertEvent | null;
  canDelete: boolean;
  onClose: () => void;
  onSubmit: (values: ConcertFormValues, editingConcertId?: string) => void;
  onDelete?: (concertId: string) => void;
}

export const ConcertModal: React.FC<ConcertModalProps> = ({
  isOpen,
  editingConcert,
  canDelete,
  onClose,
  onSubmit,
  onDelete,
}) => {
  const [name, setName] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [notes, setNotes] = useState('');
  const [defaultPriceRaw, setDefaultPriceRaw] = useState('');
  const [useEmptyLayout, setUseEmptyLayout] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingConcert) {
      setName(editingConcert.name || '');
      setEventDate(editingConcert.eventDate || '');
      setNotes(editingConcert.notes || '');
      setDefaultPriceRaw(
        editingConcert.defaultPrice && editingConcert.defaultPrice > 0
          ? String(editingConcert.defaultPrice)
          : ''
      );
      setUseEmptyLayout(false);
    } else {
      setName('');
      setEventDate(getTodayThaiDateString());
      setNotes('');
      setDefaultPriceRaw('');
      setUseEmptyLayout(false);
    }
    setError(null);
    setConfirmDelete(false);
  }, [isOpen, editingConcert]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isoDateForPicker = parseBookingDay(eventDate).isoDate || '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('กรุณาระบุชื่องานคอนเสิร์ตหรืออีเวนต์');
      return;
    }

    const parsedPrice = parseTransferAmount(defaultPriceRaw);
    onSubmit(
      {
        name: trimmedName,
        eventDate: eventDate.trim(),
        notes: notes.trim(),
        defaultPrice: parsedPrice > 0 ? parsedPrice : undefined,
        useEmptyLayout,
      },
      editingConcert?.id
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
              <Music2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {editingConcert ? 'แก้ไขข้อมูลงานคอนเสิร์ต' : 'เพิ่มงานคอนเสิร์ต / อีเวนต์ใหม่'}
              </h2>
              <p className="text-xs text-slate-500">
                {editingConcert
                  ? 'แก้ไขชื่อ วันจัดงาน ราคาแนะนำ หรือหมายเหตุของงานนี้'
                  : 'แยกผังโต๊ะ รายการจอง รายรับ-รายจ่าย และสถานะรายวันออกจากงานอื่นอย่างชัดเจน'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Concert Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              ชื่องานคอนเสิร์ต / อีเวนต์ <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="เช่น คอนเสิร์ต คาราบาว 15 ธ.ค., งานเลี้ยงปีใหม่ 2569..."
              autoFocus
              className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-lg text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          {/* Event Date */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              วันจัดงาน (ไม่บังคับ)
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  placeholder="เช่น 15/12/2569"
                  className="w-full pl-9 pr-3 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
              <input
                type="date"
                aria-label="เลือกวันจัดงานจากปฏิทิน"
                value={isoDateForPicker}
                onChange={(e) => {
                  const thai = isoDateToThaiInputString(e.target.value);
                  if (thai) setEventDate(thai);
                }}
                className="px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
              />
            </div>
          </div>

          {/* Optional Default Price */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              ราคาบัตร / โต๊ะแนะนำ (ไม่บังคับ — ยังพิมพ์แก้เองได้อิสระทุกโต๊ะ)
            </label>
            <CustomAmountInput
              value={defaultPriceRaw}
              onChange={setDefaultPriceRaw}
              placeholder="เว้นว่างได้ หรือระบุราคาแนะนำ เช่น 500, 1500"
              compact
            />
          </div>

          {/* Optional Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              หมายเหตุ / รายละเอียดสถานที่ (ไม่บังคับ)
            </label>
            <div className="relative">
              <StickyNote className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="เช่น เวทีกลางแจ้ง, ประตูเปิด 18:00 น., โซน VIP แถมเครื่องดื่ม..."
                className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 resize-none"
              />
            </div>
          </div>

          {/* Layout choice (Create mode only) */}
          {!editingConcert && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
              <p className="text-xs font-bold text-slate-700">รูปแบบผังโต๊ะเริ่มต้นของงานนี้</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setUseEmptyLayout(false)}
                  className={`flex items-start gap-2 p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                    !useEmptyLayout
                      ? 'bg-indigo-50 border-indigo-400 text-indigo-900 ring-1 ring-indigo-300'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div
                    className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center shrink-0 border ${
                      !useEmptyLayout
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'border-slate-300'
                    }`}
                  >
                    {!useEmptyLayout && <Check className="w-2.5 h-2.5" />}
                  </div>
                  <div>
                    <p className="text-xs font-bold">ผังมาตรฐาน (แนะนำ)</p>
                    <p className="text-[11px] text-slate-500">
                      สร้างโต๊ะว่าง VIP-01..20 และ A01..30 พร้อมใช้งานทันที
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setUseEmptyLayout(true)}
                  className={`flex items-start gap-2 p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                    useEmptyLayout
                      ? 'bg-indigo-50 border-indigo-400 text-indigo-900 ring-1 ring-indigo-300'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <div
                    className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center shrink-0 border ${
                      useEmptyLayout
                        ? 'bg-indigo-600 border-indigo-600 text-white'
                        : 'border-slate-300'
                    }`}
                  >
                    {useEmptyLayout && <Check className="w-2.5 h-2.5" />}
                  </div>
                  <div>
                    <p className="text-xs font-bold">เริ่มจากผังว่าง</p>
                    <p className="text-[11px] text-slate-500">
                      ยังไม่สร้างเลขโต๊ะ เพื่อเพิ่มโต๊ะหรือนำเข้า Excel เอง
                    </p>
                  </div>
                </button>
              </div>
            </div>
          )}

          {/* Delete Concert section (Edit mode only, when > 1 concert exists) */}
          {editingConcert && canDelete && onDelete && (
            <div className="pt-2 border-t border-slate-200">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  ลบงานคอนเสิร์ตนี้
                </button>
              ) : (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-rose-800">
                    ยืนยันลบ "{editingConcert.name}" และข้อมูลจองทั้งหมดในงานนี้?
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2.5 py-1 text-xs font-semibold bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDelete(editingConcert.id);
                        onClose();
                      }}
                      className="px-3 py-1 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white rounded-lg cursor-pointer"
                    >
                      ยืนยันลบงานนี้
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-xs transition-colors cursor-pointer"
            >
              {editingConcert ? (
                <>
                  <Save className="w-3.5 h-3.5" />
                  บันทึกการแก้ไข
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" />
                  สร้างงานคอนเสิร์ต
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
