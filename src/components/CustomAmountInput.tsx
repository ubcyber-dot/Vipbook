import React from 'react';
import { Banknote, RotateCcw } from 'lucide-react';
import { toArabicDigits } from '../utils/dateAndTable';

interface CustomAmountInputProps {
  value: string;
  onChange: (nextRaw: string) => void;
  placeholder?: string;
  defaultPrice?: number;
  disabled?: boolean;
  compact?: boolean;
  quickChips?: number[];
  id?: string;
  ariaLabel?: string;
}

const DEFAULT_QUICK_CHIPS = [10, 20, 50, 100, 500, 1000];

/**
 * Cleans free-form user numeric input while preserving decimals and never forcing
 * step locks or overwriting exact numbers like 10, 20, 50, 100, 125.50.
 */
function sanitizeEditableAmountString(raw: string): string {
  const arabic = toArabicDigits(raw).replace(/,/g, '');
  let result = '';
  let hasDot = false;
  for (let i = 0; i < arabic.length; i++) {
    const ch = arabic[i];
    if (ch >= '0' && ch <= '9') {
      result += ch;
    } else if (ch === '.' && !hasDot) {
      hasDot = true;
      result += ch;
    }
  }
  return result;
}

function parseCurrentNumber(raw: string): number {
  const cleaned = sanitizeEditableAmountString(raw);
  if (!cleaned || cleaned === '.') return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function formatNumberToRaw(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return '';
  // Avoid floating point noise like 10.300000000000001
  const rounded = Math.round(num * 100) / 100;
  return String(rounded);
}

export const CustomAmountInput: React.FC<CustomAmountInputProps> = ({
  value,
  onChange,
  placeholder = 'ใส่ยอดเงินเอง เช่น 10, 20, 50, 100...',
  defaultPrice,
  disabled = false,
  compact = false,
  quickChips = DEFAULT_QUICK_CHIPS,
  id,
  ariaLabel,
}) => {
  const currentNum = parseCurrentNumber(value);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = sanitizeEditableAmountString(e.target.value);
    onChange(next);
  };

  const handleAddChip = (amountToAdd: number) => {
    if (disabled) return;
    const nextVal = currentNum + amountToAdd;
    onChange(formatNumberToRaw(nextVal));
  };

  const handleSetExact = (exactAmount: number) => {
    if (disabled) return;
    onChange(formatNumberToRaw(exactAmount));
  };

  const handleClear = () => {
    if (disabled) return;
    onChange('');
  };

  return (
    <div className="space-y-2">
      <div className="relative flex items-center">
        <Banknote className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
        <input
          id={id}
          type="text"
          inputMode="decimal"
          aria-label={ariaLabel || 'จำนวนเงิน (บาท)'}
          value={value}
          onChange={handleInputChange}
          disabled={disabled}
          placeholder={placeholder}
          autoComplete="off"
          className={`w-full pl-9 pr-14 ${
            compact ? 'py-2 text-sm' : 'py-2.5 text-sm'
          } bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 font-semibold text-slate-900 tabular-nums disabled:bg-slate-100 disabled:text-slate-500`}
        />
        <span className="absolute right-3 text-xs font-medium text-slate-400 pointer-events-none">
          บาท
        </span>
      </div>

      {/* Optional quick-add chips (never block manual typing) */}
      <div className="flex flex-wrap items-center gap-1.5">
        {quickChips.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={disabled}
            onClick={() => handleAddChip(chip)}
            title={`เพิ่มทีละ +${chip.toLocaleString('th-TH')} บาท`}
            className="px-2 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 hover:border-indigo-300 text-slate-700 border border-slate-200 rounded-md transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed tabular-nums"
          >
            +{chip.toLocaleString('th-TH')}
          </button>
        ))}

        {typeof defaultPrice === 'number' && defaultPrice > 0 && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => handleSetExact(defaultPrice)}
            title={`ตั้งยอดตามราคางาน ฿${defaultPrice.toLocaleString('th-TH')}`}
            className="px-2 py-1 text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-md transition-colors cursor-pointer disabled:opacity-40 tabular-nums"
          >
            ราคางาน ฿{defaultPrice.toLocaleString('th-TH')}
          </button>
        )}

        {value.trim() !== '' && (
          <button
            type="button"
            disabled={disabled}
            onClick={handleClear}
            title="ล้างยอดเงิน"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium bg-white hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-500 border border-slate-200 rounded-md transition-colors cursor-pointer disabled:opacity-40"
          >
            <RotateCcw className="w-3 h-3" />
            ล้าง
          </button>
        )}
      </div>
    </div>
  );
};
