import { SeatRecord } from '../types/booking';

export interface ParsedBookingDay {
  /** Canonical local calendar key: 'YYYY-MM-DD', or '__RAW__:...' for unparseable text, or '__UNDATED__' */
  key: string;
  /** Canonical local YYYY-MM-DD date string when parsed to a calendar date, otherwise null */
  isoDate: string | null;
  /** Human-readable Thai date display, e.g. '25 พ.ย. 2569' */
  displayLabel: string;
  /** Short Thai weekday, e.g. 'พ.' */
  weekdayShort: string;
  /** Compact chart axis label, e.g. '25 พ.ย.' */
  shortAxisLabel: string;
  /** Local midnight timestamp for chronological sorting (-1 raw text, -2 undated) */
  sortTimestamp: number;
  isUndated: boolean;
  isToday: boolean;
}

export type BookingStatusKind = 'empty' | 'cancelled' | 'paid' | 'deposit' | 'booked';

const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

const THAI_WEEKDAYS_SHORT = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

const MONTH_NAME_MAP: Record<string, number> = {
  // Thai short & full
  'ม.ค.': 1,
  'ม.ค': 1,
  มค: 1,
  มกราคม: 1,
  'ก.พ.': 2,
  'ก.พ': 2,
  กพ: 2,
  กุมภาพันธ์: 2,
  'มี.ค.': 3,
  'มี.ค': 3,
  มีค: 3,
  มีนาคม: 3,
  'เม.ย.': 4,
  'เม.ย': 4,
  เมย: 4,
  เมษายน: 4,
  'พ.ค.': 5,
  'พ.ค': 5,
  พค: 5,
  พฤษภาคม: 5,
  'มิ.ย.': 6,
  'มิ.ย': 6,
  มิย: 6,
  มิถุนายน: 6,
  'ก.ค.': 7,
  'ก.ค': 7,
  กค: 7,
  กรกฎาคม: 7,
  'ส.ค.': 8,
  'ส.ค': 8,
  สค: 8,
  สิงหาคม: 8,
  'ก.ย.': 9,
  'ก.ย': 9,
  กย: 9,
  กันยายน: 9,
  'ต.ค.': 10,
  'ต.ค': 10,
  ตค: 10,
  ตุลาคม: 10,
  'พ.ย.': 11,
  'พ.ย': 11,
  พย: 11,
  พฤศจิกายน: 11,
  'ธ.ค.': 12,
  'ธ.ค': 12,
  ธค: 12,
  ธันวาคม: 12,
  // English short & full
  jan: 1,
  'jan.': 1,
  january: 1,
  feb: 2,
  'feb.': 2,
  february: 2,
  mar: 3,
  'mar.': 3,
  march: 3,
  apr: 4,
  'apr.': 4,
  april: 4,
  may: 5,
  jun: 6,
  'jun.': 6,
  june: 6,
  jul: 7,
  'jul.': 7,
  july: 7,
  aug: 8,
  'aug.': 8,
  august: 8,
  sep: 9,
  'sep.': 9,
  sept: 9,
  'sept.': 9,
  september: 9,
  oct: 10,
  'oct.': 10,
  october: 10,
  nov: 11,
  'nov.': 11,
  november: 11,
  dec: 12,
  'dec.': 12,
  december: 12,
};

const THAI_DIGIT_MAP: Record<string, string> = {
  '๐': '0',
  '๑': '1',
  '๒': '2',
  '๓': '3',
  '๔': '4',
  '๕': '5',
  '๖': '6',
  '๗': '7',
  '๘': '8',
  '๙': '9',
};

/**
 * Converts Thai digits (๐-๙) into standard Arabic digits (0-9).
 */
export function toArabicDigits(input: string): string {
  return String(input || '').replace(/[๐-๙]/g, (ch) => THAI_DIGIT_MAP[ch] ?? ch);
}

/**
 * Formats a local Date or (yearCE, month, day) into strict local 'YYYY-MM-DD'.
 */
export function toLocalIsoDateKey(yearCE: number, month: number, day: number): string {
  const yyyy = String(yearCE).padStart(4, '0');
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function getTodayLocalIsoDateKey(): string {
  const now = new Date();
  return toLocalIsoDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * Formats today's local calendar date into Thai DD/MM/BBBB string (e.g. 26/11/2569)
 */
export function getTodayThaiDateString(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const beYear = now.getFullYear() + 543;
  return `${dd}/${mm}/${beYear}`;
}

/**
 * Converts a local 'YYYY-MM-DD' date input value into Thai DD/MM/BBBB format (e.g. 26/11/2569).
 */
export function isoDateToThaiInputString(isoDate: string): string {
  const match = String(isoDate || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!match) return '';
  const yearCE = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${yearCE + 543}`;
}

/**
 * Returns true when a transfer/booking date string contains a meaningful non-placeholder value.
 */
export function hasValidTransferDate(raw?: string | null): boolean {
  const cleaned = String(raw ?? '').trim();
  if (!cleaned) return false;
  return !['-', '--', 'n/a', 'none', 'null', 'undefined', 'ไม่ระบุ'].includes(
    cleaned.toLowerCase()
  );
}

/**
 * Returns the existing date when valid, otherwise automatically stamps today's local Thai date (DD/MM/BBBB).
 */
export function ensureTodayBookingDate(raw?: string | null): string {
  const cleaned = String(raw ?? '').trim();
  return hasValidTransferDate(cleaned) ? cleaned : getTodayThaiDateString();
}

function normalizeYearToCE(rawYear: number): number {
  if (!Number.isFinite(rawYear)) return new Date().getFullYear();
  if (rawYear >= 2400 && rawYear <= 2700) {
    return rawYear - 543; // 4-digit Thai Buddhist Era (e.g., 2569 -> 2026)
  }
  if (rawYear >= 1900 && rawYear <= 2200) {
    return rawYear; // 4-digit Common Era
  }
  if (rawYear >= 0 && rawYear < 100) {
    // 2-digit Thai Buddhist year (e.g., 67, 68, 69 -> 2567..2569 -> 2024..2026)
    if (rawYear >= 55) {
      return 2500 + rawYear - 543;
    }
    return 2000 + rawYear;
  }
  return rawYear;
}

function buildValidParsedDay(ceYear: number, month: number, day: number): ParsedBookingDay | null {
  if (
    !Number.isInteger(ceYear) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    ceYear < 1970 ||
    ceYear > 2200 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  // Construct strictly in LOCAL timezone midnight (ignoring any time-of-day / UTC offset shifts)
  const dt = new Date(ceYear, month - 1, day, 0, 0, 0, 0);
  if (
    dt.getFullYear() !== ceYear ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }

  const todayIso = getTodayLocalIsoDateKey();
  const isoDate = toLocalIsoDateKey(ceYear, month, day);
  const beYear = ceYear + 543;
  const monthShort = THAI_MONTHS_SHORT[month - 1];
  const weekdayShort = THAI_WEEKDAYS_SHORT[dt.getDay()];

  return {
    key: isoDate,
    isoDate,
    displayLabel: `${day} ${monthShort} ${beYear}`,
    weekdayShort,
    shortAxisLabel: `${day} ${monthShort}`,
    sortTimestamp: dt.getTime(),
    isUndated: false,
    isToday: isoDate === todayIso,
  };
}

/**
 * Formats a canonical 'YYYY-MM-DD' string into a ParsedBookingDay.
 */
export function parseIsoDateToDay(isoDate: string): ParsedBookingDay | null {
  const m = String(isoDate || '').trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return null;
  return buildValidParsedDay(Number(m[1]), Number(m[2]), Number(m[3]));
}

/**
 * Resilient date parser that normalizes all Thai, ISO, Excel serial, and free-text date/time strings
 * into a canonical local YYYY-MM-DD calendar day key (ignoring time-of-day and timezone offsets).
 */
export function parseBookingDay(rawDateStr?: string | number | null): ParsedBookingDay {
  const cleaned = toArabicDigits(String(rawDateStr ?? '')).trim();
  const lower = cleaned.toLowerCase();

  if (
    !cleaned ||
    cleaned === '-' ||
    cleaned === '--' ||
    lower === 'n/a' ||
    lower === 'none' ||
    lower === 'null' ||
    lower === 'undefined' ||
    lower === 'ไม่ระบุ'
  ) {
    return {
      key: '__UNDATED__',
      isoDate: null,
      displayLabel: 'ไม่ระบุวันที่จอง / โอน',
      weekdayShort: '',
      shortAxisLabel: 'ไม่ระบุวัน',
      sortTimestamp: -2,
      isUndated: true,
      isToday: false,
    };
  }

  // 1. Full ISO-8601 timestamp with explicit UTC 'Z' or timezone offset (e.g. 2026-11-25T23:30:00.000Z)
  // Convert to LOCAL calendar YYYY-MM-DD so late-night bookings match the local date accurately
  if (/^\d{4}-\d{1,2}-\d{1,2}T\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(cleaned)) {
    const parsedInstant = new Date(cleaned);
    if (!Number.isNaN(parsedInstant.getTime())) {
      const built = buildValidParsedDay(
        parsedInstant.getFullYear(),
        parsedInstant.getMonth() + 1,
        parsedInstant.getDate()
      );
      if (built) return built;
    }
  }

  // 2. Excel serial date number (e.g. "46350" or "46350.6041667" between ~1980 and ~2099)
  if (/^\d{5}(?:\.\d+)?$/.test(cleaned)) {
    const serial = Math.floor(Number(cleaned));
    if (serial >= 29221 && serial <= 73050) {
      // Excel epoch: 1899-12-30 in local calendar days
      const excelEpochLocal = new Date(1899, 11, 30, 0, 0, 0, 0);
      excelEpochLocal.setDate(excelEpochLocal.getDate() + serial);
      const built = buildValidParsedDay(
        excelEpochLocal.getFullYear(),
        excelEpochLocal.getMonth() + 1,
        excelEpochLocal.getDate()
      );
      if (built) return built;
    }
  }

  // 3. YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD (anywhere in string, ignoring trailing time)
  const isoMatch = cleaned.match(/(?:^|\D)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\D|$)/);
  if (isoMatch) {
    const year = normalizeYearToCE(Number(isoMatch[1]));
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const built = buildValidParsedDay(year, month, day);
    if (built) return built;
  }

  // 4. D/M/YYYY or DD-MM-YY or DD.MM.YYYY (Thai / International standard, with optional prefixes or time)
  const dmyMatch = cleaned.match(/(?:^|\D)(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\D|$)/);
  if (dmyMatch) {
    let first = Number(dmyMatch[1]);
    let second = Number(dmyMatch[2]);
    const year = normalizeYearToCE(Number(dmyMatch[3]));
    // Auto-swap US MM/DD/YYYY when second number > 12 (e.g. 11/26/2026)
    if (first <= 12 && second > 12) {
      const tmp = first;
      first = second;
      second = tmp;
    }
    const built = buildValidParsedDay(year, second, first);
    if (built) return built;
  }

  // 5. Named month (Thai or English): handles "25 พ.ย. 2569", "25พ.ย.69", "25 พ.ย.69", "25 Nov 2026", "วันที่ 25 พฤศจิกายน 2569"
  const namedDmyMatch = cleaned.match(
    /(?:^|\D)(\d{1,2})\s*([ก-๙a-zA-Z.]{2,14})\s*(\d{2,4})?/
  );
  if (namedDmyMatch) {
    const day = Number(namedDmyMatch[1]);
    const rawMonth = namedDmyMatch[2].toLowerCase().trim();
    const month = MONTH_NAME_MAP[rawMonth] ?? MONTH_NAME_MAP[rawMonth.replace(/\.+$/, '')];
    if (month) {
      const year = namedDmyMatch[3]
        ? normalizeYearToCE(Number(namedDmyMatch[3]))
        : new Date().getFullYear();
      const built = buildValidParsedDay(year, month, day);
      if (built) return built;
    }
  }

  // 6. Named month first: "Nov 25, 2026" or "November 25 2026"
  const namedMdyMatch = cleaned.match(/([a-zA-Z.]{3,12})\s+(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{2,4})?/i);
  if (namedMdyMatch) {
    const rawMonth = namedMdyMatch[1].toLowerCase().trim();
    const month = MONTH_NAME_MAP[rawMonth] ?? MONTH_NAME_MAP[rawMonth.replace(/\.+$/, '')];
    const day = Number(namedMdyMatch[2]);
    if (month) {
      const year = namedMdyMatch[3]
        ? normalizeYearToCE(Number(namedMdyMatch[3]))
        : new Date().getFullYear();
      const built = buildValidParsedDay(year, month, day);
      if (built) return built;
    }
  }

  // 7. Day/Month without year (e.g. "25/11 18:30 น." or "โอน 5/11")
  const dmOnlyMatch = cleaned.match(/(?:^|\D)(\d{1,2})[-/](\d{1,2})(?:\D|$)/);
  if (dmOnlyMatch) {
    let first = Number(dmOnlyMatch[1]);
    let second = Number(dmOnlyMatch[2]);
    if (first <= 12 && second > 12) {
      const tmp = first;
      first = second;
      second = tmp;
    }
    const built = buildValidParsedDay(new Date().getFullYear(), second, first);
    if (built) return built;
  }

  // 8. Fallback: strip trailing HH:MM time and group by normalized text token
  const stripped =
    cleaned
      .replace(/\s*(?:เวลา\s*)?\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s*น\.?)?$/i, '')
      .trim() || cleaned;

  return {
    key: `__RAW__:${stripped.toLowerCase()}`,
    isoDate: null,
    displayLabel: stripped,
    weekdayShort: '',
    shortAxisLabel: stripped.length > 10 ? `${stripped.slice(0, 9)}…` : stripped,
    sortTimestamp: -1,
    isUndated: false,
    isToday: false,
  };
}

/**
 * Strips common Thai/English table prefixes (e.g. "โต๊ะ A1", "Table VIP-01", "No. 5", "#A01").
 */
export function stripTablePrefix(raw: string): string {
  return toArabicDigits(String(raw || ''))
    .trim()
    .replace(/^(?:หมายเลขโต๊ะ|เลขโต๊ะ|โต๊ะที่|โต๊ะ|table|seat|no\.?|#)\s*/i, '')
    .trim();
}

/**
 * Canonical table identifier for consistent matching across views & duplicate checks:
 * - Trims whitespace & strips prefixes ("โต๊ะ", "Table", "No.", "#")
 * - Uppercases & removes spaces, hyphens, underscores
 * - Strips leading zeros on numeric runs (e.g. "A01", "a1", "A-1", "โต๊ะ A1" -> "A1"; "VIP-01", "vip 1" -> "VIP1")
 */
export function canonicalizeTableKey(raw: string): string {
  const stripped = stripTablePrefix(raw)
    .replace(/[\s\-_]+/g, '')
    .toUpperCase();
  if (!stripped) return '';
  return stripped.replace(/(\d+)/g, (digits) => {
    const n = parseInt(digits, 10);
    return Number.isFinite(n) ? String(n) : digits;
  });
}

/**
 * Extracts digits only from a phone number for hyphen/space-insensitive search.
 */
export function normalizePhoneDigits(phone: string): string {
  return toArabicDigits(String(phone || '')).replace(/\D+/g, '');
}

/**
 * Unified seat search matcher supporting normalized table IDs ("A1", "a1", "A01", "โต๊ะ A1", "VIP 1"),
 * customer name (with spaces), phone (with or without dashes), and notes.
 */
export function matchesSeatSearchQuery(seat: SeatRecord, rawQuery: string): boolean {
  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) return true;

  const qLower = toArabicDigits(trimmed).toLowerCase();
  const qNoSpaces = qLower.replace(/\s+/g, '');
  const qCanonical = canonicalizeTableKey(trimmed);
  const qPhoneDigits = normalizePhoneDigits(trimmed);

  const seatTableCanonical = canonicalizeTableKey(seat.tableNumber);
  const seatNormLower = (seat.normalizedTableNumber || '').toLowerCase();
  const seatCompactLower = (seat.compactTableNumber || '').toLowerCase();

  // Table ID matching (exact or substring across canonical/normalized/compact forms)
  if (
    seatTableCanonical === qCanonical ||
    (qCanonical.length >= 1 && seatTableCanonical.includes(qCanonical)) ||
    seatNormLower.includes(qNoSpaces) ||
    seatCompactLower.includes(qNoSpaces.replace(/[-_]+/g, ''))
  ) {
    return true;
  }

  // Customer name matching (preserves spaces!)
  if (seat.fullName && toArabicDigits(seat.fullName).toLowerCase().includes(qLower)) {
    return true;
  }

  // Phone matching (supports with or without hyphens/spaces)
  if (seat.phone) {
    if (toArabicDigits(seat.phone).toLowerCase().includes(qLower)) return true;
    if (qPhoneDigits.length >= 3 && normalizePhoneDigits(seat.phone).includes(qPhoneDigits)) {
      return true;
    }
  }

  // Note matching
  if (seat.note && toArabicDigits(seat.note).toLowerCase().includes(qLower)) {
    return true;
  }

  // Date matching
  if (seat.transferDate && toArabicDigits(seat.transferDate).toLowerCase().includes(qLower)) {
    return true;
  }

  // 16-digit Barcode / QR Code matching
  if (seat.barcodeCode) {
    const cleanBarcode = toArabicDigits(seat.barcodeCode).replace(/\D+/g, '');
    const cleanQueryDigits = toArabicDigits(trimmed).replace(/\D+/g, '');
    if (
      cleanBarcode &&
      ((cleanQueryDigits.length >= 6 && cleanBarcode.includes(cleanQueryDigits)) ||
        cleanBarcode === cleanQueryDigits)
    ) {
      return true;
    }
  }

  return false;
}

const CANCELLED_STATUS_KEYWORDS = [
  'ยกเลิก',
  'cancel',
  'canceled',
  'cancelled',
  'void',
  'refund',
  'คืนเงิน',
  'คืนโต๊ะ',
];

const DEPOSIT_STATUS_KEYWORDS = [
  'มัดจำ',
  'deposit',
  'partial',
  'บางส่วน',
  'งวดแรก',
  'งวดที่ 1',
  'งวด1',
  'วางมัดจำ',
];

const ACTIVE_BOOKING_STATUS_KEYWORDS = [
  'จอง',
  'booked',
  'reserved',
  'reserve',
  'pending',
  'รอโอน',
  'รอชำระ',
  'รอตรวจสอบ',
  'hold',
  'confirmed',
  'ยืนยัน',
];

export function isCancelledStatusText(text?: string): boolean {
  const norm = String(text || '').trim().toLowerCase();
  if (!norm) return false;
  return CANCELLED_STATUS_KEYWORDS.some((kw) => norm.includes(kw));
}

export function isDepositStatusText(text?: string): boolean {
  const norm = String(text || '').trim().toLowerCase();
  if (!norm) return false;
  return DEPOSIT_STATUS_KEYWORDS.some((kw) => norm.includes(kw));
}

export function isExplicitActiveBookingStatusText(text?: string): boolean {
  const norm = String(text || '').trim().toLowerCase();
  if (!norm) return false;
  if (isCancelledStatusText(norm)) return false;
  return (
    isDepositStatusText(norm) ||
    ACTIVE_BOOKING_STATUS_KEYWORDS.some((kw) => norm.includes(kw))
  );
}

/**
 * Classifies a SeatRecord into its true operational booking status so ALL active non-cancelled
 * bookings (fully paid, deposit/partial, reserved/booked, checked-in, ticketed) are always
 * included in Daily Booking Status without accidentally dropping records.
 */
export function classifyBookingStatus(seat: SeatRecord): BookingStatusKind {
  if (
    isCancelledStatusText(seat.rawPaidStatus) ||
    isCancelledStatusText(seat.fullName)
  ) {
    return 'cancelled';
  }

  const hasCustomerName =
    Boolean(seat.fullName?.trim()) &&
    !['-', '--', 'ว่าง', 'ไม่มี', 'empty', 'available', 'none', 'n/a'].includes(
      seat.fullName.trim().toLowerCase()
    );
  const hasPhone = Boolean(seat.phone?.trim() && seat.phone.trim() !== '-');
  const hasAmount =
    (Number.isFinite(seat.transferAmount) && seat.transferAmount > 0) ||
    (Boolean(seat.rawTransferAmount?.trim()) &&
      !['0', '-', '--', 'n/a'].includes(seat.rawTransferAmount.trim().toLowerCase()));
  const hasDate = Boolean(
    seat.transferDate?.trim() &&
      !['-', '--', 'n/a', 'none'].includes(seat.transferDate.trim().toLowerCase())
  );
  const hasSlip = Boolean(seat.slipUrl?.trim() || seat.slipUrl2?.trim());
  const hasStatus = isExplicitActiveBookingStatusText(seat.rawPaidStatus);

  const active =
    Boolean(seat.isBooked) ||
    hasCustomerName ||
    hasPhone ||
    hasAmount ||
    hasDate ||
    hasSlip ||
    Boolean(seat.isPaid) ||
    Boolean(seat.isCheckedIn) ||
    Boolean(seat.isTicketCollected) ||
    hasStatus;

  if (!active) return 'empty';
  if (seat.isPaid) return 'paid';
  if (
    isDepositStatusText(seat.rawPaidStatus) ||
    isDepositStatusText(seat.note) ||
    (hasAmount && !seat.isPaid)
  ) {
    return 'deposit';
  }
  return 'booked';
}

/**
 * Returns true for ALL non-cancelled active bookings (booked, deposit paid, fully paid, reserved, etc.).
 */
export function isActiveBookedSeat(seat: SeatRecord): boolean {
  const kind = classifyBookingStatus(seat);
  return kind === 'paid' || kind === 'deposit' || kind === 'booked';
}
