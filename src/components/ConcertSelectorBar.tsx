import React from 'react';
import {
  Calendar,
  ChevronDown,
  Music2,
  Pencil,
  Plus,
  StickyNote,
  Users,
} from 'lucide-react';
import { ConcertEvent } from '../types/booking';
import { isActiveBookedSeat } from '../utils/dateAndTable';

interface ConcertSelectorBarProps {
  concerts: ConcertEvent[];
  activeConcert: ConcertEvent;
  onSelectConcert: (concertId: string) => void;
  onOpenAddConcert: () => void;
  onOpenEditConcert: (concert: ConcertEvent) => void;
}

export const ConcertSelectorBar: React.FC<ConcertSelectorBarProps> = ({
  concerts,
  activeConcert,
  onSelectConcert,
  onOpenAddConcert,
  onOpenEditConcert,
}) => {
  const activeCategoryIds = new Set(
    (activeConcert.categories || []).map((c) => c.id)
  );
  const activeRecords = (activeConcert.categoryResults || [])
    .filter((c) => activeCategoryIds.size === 0 || activeCategoryIds.has(c.categoryId))
    .flatMap((c) => c.records || []);
  const totalSeats = activeRecords.length;
  const bookedSeats = activeRecords.filter((r) => isActiveBookedSeat(r)).length;

  return (
    <div className="bg-white border-b border-slate-200 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          {/* Left: Concert Switcher + Active Event Info */}
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-1.5 rounded-lg shrink-0">
              <Music2 className="w-3.5 h-3.5" />
              <span>งานคอนเสิร์ต</span>
              <span className="bg-indigo-600 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-md tabular-nums">
                {concerts.length}
              </span>
            </div>

            {/* Event Selector Dropdown */}
            <div className="relative min-w-[220px] max-w-full sm:max-w-[340px] flex-1 sm:flex-initial">
              <select
                aria-label="เลือกงานคอนเสิร์ต"
                value={activeConcert.id}
                onChange={(e) => onSelectConcert(e.target.value)}
                className="w-full appearance-none pl-3 pr-9 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer transition-colors truncate"
              >
                {concerts.map((concert) => {
                  const catIdSet = new Set((concert.categories || []).map((c) => c.id));
                  const recs = (concert.categoryResults || [])
                    .filter((c) => catIdSet.size === 0 || catIdSet.has(c.categoryId))
                    .flatMap((c) => c.records || []);
                  const bCount = recs.filter((r) => isActiveBookedSeat(r)).length;
                  const datePart = concert.eventDate ? ` (${concert.eventDate})` : '';
                  return (
                    <option key={concert.id} value={concert.id}>
                      {concert.name}
                      {datePart} • จอง {bCount}/{recs.length}
                    </option>
                  );
                })}
              </select>
              <ChevronDown className="w-4 h-4 text-slate-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {/* Active Concert Metadata Badges */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              {activeConcert.eventDate && (
                <span className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 text-slate-700 rounded-md font-medium">
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  {activeConcert.eventDate}
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-md font-semibold tabular-nums">
                <Users className="w-3.5 h-3.5" />
                จองแล้ว {bookedSeats}/{totalSeats} โต๊ะ
              </span>
              {activeConcert.defaultPrice && activeConcert.defaultPrice > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded-md font-semibold tabular-nums">
                  ราคาแนะนำ ฿{activeConcert.defaultPrice.toLocaleString('th-TH')}
                </span>
              )}
              {activeConcert.notes && (
                <span
                  title={activeConcert.notes}
                  className="hidden xl:inline-flex items-center gap-1 px-2 py-1 bg-slate-50 text-slate-600 border border-slate-200 rounded-md max-w-[240px] truncate"
                >
                  <StickyNote className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{activeConcert.notes}</span>
                </span>
              )}
            </div>
          </div>

          {/* Right: Edit Active Concert + Add New Concert */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onOpenEditConcert(activeConcert)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-slate-500" />
              <span>แก้ไขงานนี้</span>
            </button>

            <button
              type="button"
              onClick={onOpenAddConcert}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>เพิ่มงานคอนเสิร์ต</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
