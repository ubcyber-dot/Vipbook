import { CategoryConfig, SeatRecord, WalkInSaleRecord } from '../types/booking';
import {
  getTodayLocalIsoDateKey,
  parseBookingDay,
  stripTablePrefix,
  toArabicDigits,
} from './dateAndTable';

export interface Decoded16DigitTicketCode {
  raw: string;
  isValid: boolean;
  datePartDDMMYY: string;
  day: number;
  month: number;
  yearCE: number;
  yearBE: number;
  formattedDateThai: string;
  zoneCode: string;
  zoneLabel: string;
  isWalkIn: boolean;
  tableDigits8: string;
  sequenceNumber: number;
}

/**
 * Resolves the 2-digit zone/type code for the 16-digit ticket identifier:
 * - '01' = VIP
 * - '02' = Standard
 * - '03' = Walk-in
 * - '04'..'99' = Additional custom zones
 */
export function resolveZoneCode2Digits(options: {
  categoryId?: string;
  categoryName?: string;
  isWalkIn?: boolean;
  categoryIndex?: number;
}): string {
  if (options.isWalkIn) return '03';

  const idLower = String(options.categoryId || '').trim().toLowerCase();
  const nameLower = String(options.categoryName || '').trim().toLowerCase();

  if (
    idLower === 'walkin' ||
    idLower === 'walk-in' ||
    nameLower.includes('walk-in') ||
    nameLower.includes('walkin')
  ) {
    return '03';
  }
  if (idLower === 'vip' || nameLower.includes('vip')) {
    return '01';
  }
  if (idLower === 'standard' || nameLower.includes('standard')) {
    return '02';
  }

  if (
    typeof options.categoryIndex === 'number' &&
    Number.isFinite(options.categoryIndex) &&
    options.categoryIndex >= 0
  ) {
    const codeNum = Math.min(99, 4 + Math.floor(options.categoryIndex));
    return String(codeNum).padStart(2, '0');
  }

  // Deterministic numeric hash fallback in 04..99
  const source = `${idLower}:${nameLower}`;
  let hash = 0;
  for (let i = 0; i < source.length; i++) {
    hash = (hash * 31 + source.charCodeAt(i)) % 96;
  }
  return String(4 + Math.abs(hash)).padStart(2, '0');
}

/**
 * Formats a date string (Thai DD/MM/BBBB, ISO YYYY-MM-DD, etc.) into strict 6-digit DDMMYY (CE year).
 * Example: 16/12/2569 -> '161226'. Falls back to today's local date when empty/invalid.
 */
export function formatDateDDMMYY(rawDateStr?: string | null): string {
  const parsed = parseBookingDay(rawDateStr);
  const iso = parsed.isoDate || getTodayLocalIsoDateKey();
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yy = String(now.getFullYear() % 100).padStart(2, '0');
    return `${dd}${mm}${yy}`;
  }
  const yy = match[1].slice(-2);
  const mm = match[2];
  const dd = match[3];
  return `${dd}${mm}${yy}`;
}

/**
 * Extracts an 8-digit zero-padded table or sequence number from a table label or integer.
 * Examples:
 * - 'VIP-01' -> '00000001'
 * - 'A15'    -> '00000015'
 * - 'โต๊ะ 7' -> '00000007'
 * - 1        -> '00000001'
 */
export function formatTableDigits8(
  tableNumberOrSeq: string | number,
  fallbackSequence?: number
): string {
  if (typeof tableNumberOrSeq === 'number' && Number.isFinite(tableNumberOrSeq)) {
    const cleanNum = Math.max(0, Math.floor(Math.abs(tableNumberOrSeq)));
    return String(cleanNum).slice(-8).padStart(8, '0');
  }

  const stripped = stripTablePrefix(String(tableNumberOrSeq || ''));
  const trailingDigitsMatch = stripped.match(/(\d+)\s*$/);
  if (trailingDigitsMatch?.[1]) {
    const numVal = parseInt(trailingDigitsMatch[1], 10);
    if (Number.isFinite(numVal)) {
      return String(numVal).slice(-8).padStart(8, '0');
    }
  }

  const allDigits = toArabicDigits(stripped).replace(/\D+/g, '');
  if (allDigits) {
    const numVal = parseInt(allDigits, 10);
    if (Number.isFinite(numVal)) {
      return String(numVal).slice(-8).padStart(8, '0');
    }
  }

  if (typeof fallbackSequence === 'number' && Number.isFinite(fallbackSequence) && fallbackSequence > 0) {
    return String(Math.floor(fallbackSequence)).slice(-8).padStart(8, '0');
  }

  // Deterministic 8-digit numeric fallback for purely alphabetic table labels
  let hash = 0;
  for (let i = 0; i < stripped.length; i++) {
    hash = (hash * 33 + stripped.charCodeAt(i)) % 89999999;
  }
  return String(10000000 + Math.abs(hash)).padStart(8, '0');
}

/**
 * Generates the exact 16-digit numeric ticket/table code:
 * [DDMMYY (6 digits)] + [ZoneCode 01=VIP, 02=Standard, 03=Walk-in (2 digits)] + [Table/Ticket # (8 digits)]
 * Example: VIP Table 1 on 16/12/2026 => '1612260100000001'
 */
export function generate16DigitTicketCode(options: {
  dateStr?: string | null;
  categoryId?: string;
  categoryName?: string;
  tableNumber?: string | number;
  isWalkIn?: boolean;
  sequenceNumber?: number;
  categories?: CategoryConfig[];
}): string {
  const datePart = formatDateDDMMYY(options.dateStr);

  let categoryIndex: number | undefined;
  if (options.categories && options.categoryId) {
    const customCats = options.categories.filter((c) => {
      const id = c.id.toLowerCase();
      const name = c.name.toLowerCase();
      return (
        id !== 'vip' &&
        !name.includes('vip') &&
        id !== 'standard' &&
        !name.includes('standard') &&
        id !== 'walkin' &&
        id !== 'walk-in' &&
        !name.includes('walk-in') &&
        !name.includes('walkin')
      );
    });
    const idx = customCats.findIndex((c) => c.id === options.categoryId);
    if (idx >= 0) categoryIndex = idx;
  }

  const zoneCode = resolveZoneCode2Digits({
    categoryId: options.categoryId,
    categoryName: options.categoryName,
    isWalkIn: options.isWalkIn,
    categoryIndex,
  });

  const seqDigits = formatTableDigits8(
    options.tableNumber !== undefined && options.tableNumber !== ''
      ? options.tableNumber
      : options.sequenceNumber ?? 1,
    options.sequenceNumber
  );

  return `${datePart}${zoneCode}${seqDigits}`;
}

export function isValid16DigitCode(raw?: string | null): boolean {
  const digits = toArabicDigits(String(raw ?? '')).replace(/\D+/g, '');
  return /^\d{16}$/.test(digits);
}

export function normalize16DigitCodeInput(raw?: string | null): string {
  const digits = toArabicDigits(String(raw ?? '')).replace(/\D+/g, '');
  return /^\d{16}$/.test(digits) ? digits : '';
}

/**
 * Parses a 16-digit ticket code back into human-readable components (Date, Zone/Type, Table #).
 */
export function parse16DigitTicketCode(raw?: string | null): Decoded16DigitTicketCode | null {
  const digits = normalize16DigitCodeInput(raw);
  if (!digits) return null;

  const datePart = digits.slice(0, 6);
  const zoneCode = digits.slice(6, 8);
  const tableDigits8 = digits.slice(8, 16);

  const day = Number(datePart.slice(0, 2));
  const month = Number(datePart.slice(2, 4));
  const yy = Number(datePart.slice(4, 6));
  const yearCE = 2000 + yy;
  const yearBE = yearCE + 543;

  const zoneLabel =
    zoneCode === '01'
      ? 'VIP'
      : zoneCode === '02'
        ? 'Standard'
        : zoneCode === '03'
          ? 'Walk-in'
          : `โซน ${zoneCode}`;

  const sequenceNumber = parseInt(tableDigits8, 10) || 0;
  const formattedDateThai = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${yearBE}`;

  return {
    raw: digits,
    isValid: month >= 1 && month <= 12 && day >= 1 && day <= 31,
    datePartDDMMYY: datePart,
    day,
    month,
    yearCE,
    yearBE,
    formattedDateThai,
    zoneCode,
    zoneLabel,
    isWalkIn: zoneCode === '03',
    tableDigits8,
    sequenceNumber,
  };
}

/**
 * Returns the persisted valid 16-digit code for a SeatRecord, or generates one cleanly if missing.
 */
export function getSeatBarcodeCode(
  seat: SeatRecord,
  categories?: CategoryConfig[]
): string {
  const existing = normalize16DigitCodeInput(seat.barcodeCode);
  if (existing) return existing;
  return generate16DigitTicketCode({
    dateStr: seat.transferDate || undefined,
    categoryId: seat.categoryId,
    categoryName: seat.categoryName,
    tableNumber: seat.tableNumber,
    sequenceNumber: seat.rowNumber,
    categories,
  });
}

/**
 * Returns the persisted valid 16-digit code for a WalkInSaleRecord, or generates one cleanly if missing.
 */
export function getWalkInBarcodeCode(
  sale: WalkInSaleRecord,
  fallbackSequence = 1
): string {
  const existing = normalize16DigitCodeInput(sale.barcodeCode);
  if (existing) return existing;
  return generate16DigitTicketCode({
    dateStr: sale.saleDate || sale.createdAt,
    isWalkIn: true,
    sequenceNumber: fallbackSequence,
  });
}

/**
 * Computes the next sequential Walk-in ticket number for the target date so new Walk-in codes never collide.
 */
export function getNextWalkInSequenceNumber(
  existingSales: WalkInSaleRecord[],
  targetDateStr?: string
): number {
  const targetDDMMYY = formatDateDDMMYY(targetDateStr);
  let maxSeq = 0;

  for (const s of existingSales) {
    const parsed = parse16DigitTicketCode(s.barcodeCode);
    if (parsed && parsed.datePartDDMMYY === targetDDMMYY && parsed.isWalkIn) {
      if (parsed.sequenceNumber > maxSeq) maxSeq = parsed.sequenceNumber;
    } else if (formatDateDDMMYY(s.saleDate || s.createdAt) === targetDDMMYY) {
      maxSeq += 1;
    }
  }

  return maxSeq + 1;
}
