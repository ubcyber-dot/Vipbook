import * as XLSX from 'xlsx';
import {
  CategoryConfig,
  CategorySheetResult,
  ConcertEvent,
  ExpenseCategoryId,
  ExpenseRecord,
  IncomeCategoryId,
  IncomeRecord,
  PaymentMethod,
  SeatRecord,
  SheetColumnMap,
  WalkInSaleRecord,
} from '../types/booking';
import {
  BatchReadResponse,
  CloudSystemState,
  TemplateSheetPayload,
} from '../services/sheetsApi';
import { sanitizeSafeUrl } from './media';
import {
  getTodayThaiDateString,
  isCancelledStatusText,
  isExplicitActiveBookingStatusText,
  stripTablePrefix,
  toArabicDigits,
} from './dateAndTable';
import {
  generate16DigitTicketCode,
  normalize16DigitCodeInput,
} from './ticketCode';

export const DEFAULT_CONCERT_ID = 'concert-default';
export const DEFAULT_CONCERT_NAME = 'งานคอนเสิร์ตหลัก (เริ่มต้น)';

export function parsePaymentMethod(raw: unknown): PaymentMethod {
  const norm = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (!norm) return 'transfer';
  if (
    norm === 'cash' ||
    norm === 'สด' ||
    norm.includes('เงินสด') ||
    norm.includes('cash')
  ) {
    return 'cash';
  }
  return 'transfer';
}

export function getPaymentMethodLabel(method?: PaymentMethod): string {
  return method === 'cash' ? 'เงินสด' : 'เงินโอน';
}

export const STANDARD_TEMPLATE_HEADERS = [
  'เลขโต๊ะ',
  'ชื่อ-นามสกุล',
  'เบอร์โทร',
  'ยอดโอน',
  'วันที่โอน',
  'ลิ้งค์สลีป',
  'โอนแล้ว',
];

export const EXPENSE_TEMPLATE_HEADERS = [
  'วันที่จ่าย',
  'รายการค่าใช้จ่าย',
  'หมวดหมู่',
  'จำนวนเงิน',
  'ผู้เบิก/หมายเหตุ',
  'ลิงก์ใบเสร็จ',
];

export const EXPENSE_CATEGORY_OPTIONS: Array<{
  id: ExpenseCategoryId;
  label: string;
  colorHex: string;
}> = [
  { id: 'venue', label: 'ค่าสถานที่ / จัดงาน', colorHex: '#7C3AED' },
  { id: 'food', label: 'ค่าอาหารและเครื่องดื่ม', colorHex: '#EA580C' },
  { id: 'equipment', label: 'ค่าอุปกรณ์ / เวที / แสงสีเสียง', colorHex: '#0284C7' },
  { id: 'staff', label: 'ค่าทีมงาน / สตาฟ / นักแสดง', colorHex: '#0D9488' },
  { id: 'marketing', label: 'ค่าประชาสัมพันธ์ / สิ่งพิมพ์', colorHex: '#DB2777' },
  { id: 'other', label: 'ค่าใช้จ่ายอื่นๆ', colorHex: '#475569' },
];

export function getExpenseCategoryLabel(id: ExpenseCategoryId): string {
  return (
    EXPENSE_CATEGORY_OPTIONS.find((c) => c.id === id)?.label || 'ค่าใช้จ่ายอื่นๆ'
  );
}

export function matchExpenseCategoryByText(rawText: string): {
  id: ExpenseCategoryId;
  label: string;
} {
  const norm = String(rawText || '').trim().toLowerCase();
  if (norm.includes('สถานที่') || norm.includes('venue') || norm.includes('เช่า')) {
    return { id: 'venue', label: getExpenseCategoryLabel('venue') };
  }
  if (norm.includes('อาหาร') || norm.includes('เครื่องดื่ม') || norm.includes('โต๊ะจีน') || norm.includes('food')) {
    return { id: 'food', label: getExpenseCategoryLabel('food') };
  }
  if (norm.includes('อุปกรณ์') || norm.includes('เวที') || norm.includes('เสียง') || norm.includes('ไฟ')) {
    return { id: 'equipment', label: getExpenseCategoryLabel('equipment') };
  }
  if (norm.includes('ทีมงาน') || norm.includes('สตาฟ') || norm.includes('staff') || norm.includes('นักแสดง')) {
    return { id: 'staff', label: getExpenseCategoryLabel('staff') };
  }
  if (norm.includes('ประชาสัมพันธ์') || norm.includes('ป้าย') || norm.includes('พิมพ์')) {
    return { id: 'marketing', label: getExpenseCategoryLabel('marketing') };
  }
  return { id: 'other', label: getExpenseCategoryLabel('other') };
}

export const INCOME_TEMPLATE_HEADERS = [
  'วันที่รับเงิน',
  'รายการรายรับ',
  'หมวดหมู่',
  'ช่องทางชำระเงิน',
  'จำนวนเงิน',
  'ผู้จ่าย/หมายเหตุ',
  'ลิงก์หลักฐาน/สลิป',
];

export const WALKIN_TEMPLATE_HEADERS = [
  'วันที่ขาย',
  'เวลา',
  'จำนวนบัตร (ใบ)',
  'ราคาต่อใบ (บาท)',
  'ยอดรวม (บาท)',
  'วิธีชำระเงิน',
  'หมายเหตุ / ลูกค้า',
  'ลิงก์สลิป',
  'รหัส 16 หลัก (Barcode/QR)',
];

export const INCOME_CATEGORY_OPTIONS: Array<{
  id: IncomeCategoryId;
  label: string;
  colorHex: string;
}> = [
  { id: 'sponsor', label: 'สปอนเซอร์ / ผู้สนับสนุน', colorHex: '#059669' },
  { id: 'ticket_walkin', label: 'จำหน่ายบัตรหน้างาน / Walk-in', colorHex: '#2563EB' },
  { id: 'food_drink', label: 'ขายอาหาร / เครื่องดื่ม / เปิดบิล', colorHex: '#D97706' },
  { id: 'merchandise', label: 'ของที่ระลึก / สินค้าหน้างาน', colorHex: '#7C3AED' },
  { id: 'donation', label: 'เงินสนับสนุน / บริจาค / ทิป', colorHex: '#0D9488' },
  { id: 'other_income', label: 'รายรับอื่นๆ', colorHex: '#475569' },
];

export function getIncomeCategoryLabel(id: IncomeCategoryId): string {
  return (
    INCOME_CATEGORY_OPTIONS.find((c) => c.id === id)?.label || 'รายรับอื่นๆ'
  );
}

export function matchIncomeCategoryByText(rawText: string): {
  id: IncomeCategoryId;
  label: string;
} {
  const norm = String(rawText || '').trim().toLowerCase();
  if (norm.includes('สปอนเซอร์') || norm.includes('sponsor') || norm.includes('ผู้สนับสนุน')) {
    return { id: 'sponsor', label: getIncomeCategoryLabel('sponsor') };
  }
  if (norm.includes('บัตร') || norm.includes('walk') || norm.includes('ticket') || norm.includes('หน้างาน')) {
    return { id: 'ticket_walkin', label: getIncomeCategoryLabel('ticket_walkin') };
  }
  if (norm.includes('อาหาร') || norm.includes('เครื่องดื่ม') || norm.includes('บิล') || norm.includes('food') || norm.includes('drink')) {
    return { id: 'food_drink', label: getIncomeCategoryLabel('food_drink') };
  }
  if (norm.includes('ของที่ระลึก') || norm.includes('สินค้า') || norm.includes('merch')) {
    return { id: 'merchandise', label: getIncomeCategoryLabel('merchandise') };
  }
  if (norm.includes('บริจาค') || norm.includes('ทิป') || norm.includes('donation')) {
    return { id: 'donation', label: getIncomeCategoryLabel('donation') };
  }
  return { id: 'other_income', label: getIncomeCategoryLabel('other_income') };
}

export interface ParsedSheetData {
  sheetName: string;
  rows: string[][];
  formulaRows: string[][];
  dataRowCount: number;
}

export interface ParsedExcelWorkbook {
  fileName: string;
  sheetNames: string[];
  sheets: Record<string, ParsedSheetData>;
}

/**
 * Clean header string for resilient comparison
 */
export function normalizeHeader(text: string): string {
  return String(text || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .replace(/\s+/g, '')
    .toLowerCase();
}

/**
 * Normalize table number for exact search (converts Thai digits, removes spaces, uppercases)
 */
export function normalizeTableNo(raw: string): string {
  return toArabicDigits(String(raw || ''))
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

/**
 * Compact table number (strips prefixes/hyphens/underscores/spaces) for secondary resilient matching
 */
export function compactTableNo(raw: string): string {
  return stripTablePrefix(String(raw || ''))
    .replace(/[\s\-_]+/g, '')
    .toUpperCase();
}

/**
 * Strict Column G (โอนแล้ว) evaluation rule:
 * - TRUE / TRUE Checkbox / Yes / โอนแล้ว = ชำระแล้ว (true)
 * - FALSE / FALSE Checkbox / No / ยังไม่โอน / ว่าง = ยังไม่ยืนยันการชำระ (false)
 * Never guess from transfer amount!
 */
export function evaluatePaidStatus(rawPaidValue: unknown): boolean {
  if (typeof rawPaidValue === 'boolean') {
    return rawPaidValue === true;
  }
  const normalized = String(rawPaidValue ?? '')
    .trim()
    .toLowerCase();

  if (!normalized) {
    return false;
  }

  const negativeValues = new Set([
    'false',
    'no',
    'ยังไม่โอน',
    'ยังไม่ชำระ',
    'ยังไม่ยืนยัน',
    'ยังไม่ยืนยันการชำระ',
    '0',
    '-',
    'none',
    'null',
    'n/a',
  ]);
  if (negativeValues.has(normalized) || normalized.includes('ยังไม่')) {
    return false;
  }

  const positiveValues = new Set([
    'true',
    'yes',
    'โอนแล้ว',
    'ชำระแล้ว',
    'จ่ายแล้ว',
    'ยืนยันแล้ว',
    'paid',
    'y',
    '1',
    '✓',
    '✔',
  ]);

  return positiveValues.has(normalized);
}

/**
 * Evaluate Check-In status from cell value
 */
export function evaluateCheckedInStatus(rawVal: unknown): boolean {
  if (typeof rawVal === 'boolean') return rawVal;
  const normalized = String(rawVal ?? '')
    .trim()
    .toLowerCase();
  if (!normalized) return false;
  if (normalized.includes('ยังไม่') || normalized === 'false' || normalized === '0' || normalized === '-') {
    return false;
  }
  const positive = new Set([
    'true',
    'yes',
    'เช็คอินแล้ว',
    'เช็คอิน',
    'เข้างานแล้ว',
    'มาแล้ว',
    'checkedin',
    'checked-in',
    '1',
    '✓',
    '✔',
  ]);
  return positive.has(normalized) || normalized.includes('เช็คอินแล้ว') || normalized.includes('เข้างานแล้ว');
}

/**
 * Evaluate Ticket Collection (รับบัตรแล้ว) status from cell value
 */
export function evaluateTicketCollectedStatus(rawVal: unknown): boolean {
  if (typeof rawVal === 'boolean') return rawVal;
  const normalized = String(rawVal ?? '')
    .trim()
    .toLowerCase();
  if (!normalized) return false;
  if (
    normalized.includes('ยังไม่') ||
    normalized === 'false' ||
    normalized === '0' ||
    normalized === '-'
  ) {
    return false;
  }
  const positive = new Set([
    'true',
    'yes',
    'รับบัตรแล้ว',
    'รับบัตร',
    'รับแล้ว',
    'แจกบัตรแล้ว',
    'collected',
    'ticketed',
    '1',
    '✓',
    '✔',
  ]);
  return (
    positive.has(normalized) ||
    normalized.includes('รับบัตรแล้ว') ||
    normalized.includes('แจกบัตรแล้ว')
  );
}

/**
 * Parse numeric transfer amount safely (handles Thai digits, commas, "บาท", "฿", spaces)
 */
export function parseTransferAmount(rawAmount: unknown): number {
  if (typeof rawAmount === 'number') {
    return Number.isFinite(rawAmount) ? Math.max(0, rawAmount) : 0;
  }
  const cleaned = toArabicDigits(String(rawAmount ?? ''))
    .replace(/[,฿\s]|บาท|thb/gi, '')
    .trim();
  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

/**
 * Extract valid URL from cell text or =HYPERLINK("url", "label") formula
 */
export function extractSlipUrl(rawCell: unknown, formulaCell?: unknown): string {
  const candidates = [formulaCell, rawCell]
    .map((v) => String(v ?? '').trim())
    .filter(Boolean);

  for (const text of candidates) {
    if (text.startsWith('data:image/')) {
      return text;
    }
    const formulaLinkMatch = text.match(/(?:HYPERLINK|IMAGE)\s*\(\s*["']([^"']+)["']/i);
    if (formulaLinkMatch?.[1]) {
      return formulaLinkMatch[1].trim();
    }
    const urlMatch = text.match(/https?:\/\/[^\s"'<>]+/i);
    if (urlMatch?.[0]) {
      return urlMatch[0].trim();
    }
    if (/^(drive\.google\.com|docs\.google\.com|lh3\.googleusercontent\.com)\//i.test(text)) {
      return `https://${text}`;
    }
  }

  const fallback = String(rawCell ?? '').trim();
  const ignoreTokens = new Set(['-', 'ไม่มี', 'ไม่มีสลิป', 'none', 'n/a', 'null', 'false']);
  if (!fallback || ignoreTokens.has(fallback.toLowerCase())) {
    return '';
  }

  return /^(https?:\/\/|data:image\/)/i.test(fallback) ? fallback : '';
}

/**
 * Resolve column indices from a candidate header row
 */
export function resolveColumnMapFromRow(headerRow: string[]): {
  columnMap: SheetColumnMap;
  matchCount: number;
} {
  const normalizedHeaders = headerRow.map(normalizeHeader);

  const findIndexByAliases = (
    aliases: string[],
    fallbackIdx: number
  ): { idx: number; matched: boolean } => {
    const normalizedAliases = aliases.map(normalizeHeader);
    for (let i = 0; i < normalizedHeaders.length; i++) {
      if (normalizedAliases.includes(normalizedHeaders[i])) {
        return { idx: i, matched: true };
      }
    }
    for (let i = 0; i < normalizedHeaders.length; i++) {
      const h = normalizedHeaders[i];
      if (!h) continue;
      if (normalizedAliases.some((alias) => h.includes(alias))) {
        return { idx: i, matched: true };
      }
    }
    return { idx: fallbackIdx, matched: false };
  };

  const colA = findIndexByAliases(
    ['เลขโต๊ะ', 'โต๊ะ', 'หมายเลขโต๊ะ', 'เบอร์โต๊ะ', 'tableno', 'tablenumber', 'table', 'seat'],
    0
  );
  const colB = findIndexByAliases(
    ['ชื่อ-นามสกุล', 'ชื่อนามสกุล', 'ชื่อผู้จอง', 'ชื่อลูกค้า', 'ชื่อ', 'fullname', 'name', 'customer'],
    1
  );
  const colC = findIndexByAliases(
    ['เบอร์โทร', 'เบอร์โทรศัพท์', 'โทรศัพท์', 'โทร', 'phone', 'tel', 'mobile'],
    2
  );
  const colD = findIndexByAliases(
    ['ยอดโอน', 'จำนวนเงิน', 'ยอดชำระ', 'ยอดเงิน', 'ราคา', 'amount', 'transferamount', 'total'],
    3
  );
  const colE = findIndexByAliases(
    ['วันที่โอน', 'เวลาโอน', 'วันเวลาโอน', 'วันที่ชำระ', 'วันที่', 'transferdate', 'date'],
    4
  );
  const colF = findIndexByAliases(
    [
      'ลิ้งค์สลีป',
      'ลิงก์สลิป',
      'ลิ้งค์สลิป',
      'ลิงค์สลีป',
      'ลิงค์สลิป',
      'สลีป',
      'สลิป',
      'หลักฐานการโอน',
      'หลักฐาน',
      'slip',
      'sliplink',
      'slipurl',
    ],
    5
  );
  const colG = findIndexByAliases(
    ['โอนแล้ว', 'สถานะการโอน', 'สถานะชำระเงิน', 'สถานะ', 'ชำระแล้ว', 'paid', 'status'],
    6
  );
  const colH = findIndexByAliases(
    ['เช็คอินแล้ว', 'เช็คอิน', 'สถานะเช็คอิน', 'เข้างานแล้ว', 'checkin', 'checkedin'],
    7
  );
  const colI = findIndexByAliases(
    ['เวลาเช็คอิน', 'วันเวลาเช็คอิน', 'checkintime', 'checkedinat'],
    8
  );
  const colJ = findIndexByAliases(
    ['รับบัตรแล้ว', 'รับบัตร', 'สถานะรับบัตร', 'แจกบัตรแล้ว', 'ticketcollected', 'ticketstatus'],
    9
  );
  const colK = findIndexByAliases(
    ['เวลารับบัตร', 'วันเวลารับบัตร', 'tickettime', 'ticketcollectedat'],
    10
  );
  const colL = findIndexByAliases(
    ['หมายเหตุ', 'บันทึก', 'บันทึกเพิ่มเติม', 'รายละเอียดเพิ่มเติม', 'note', 'notes', 'remark', 'remarks'],
    11
  );
  const colM = findIndexByAliases(
    [
      'ลิ้งค์สลีป2',
      'ลิงก์สลิป2',
      'ลิ้งค์สลิป2',
      'ลิงค์สลีป2',
      'สลิป2',
      'สลีป2',
      'สลิปที่2',
      'สลีปที่2',
      'หลักฐานการโอน2',
      'หลักฐาน2',
      'slip2',
      'slipurl2',
      'sliplink2',
    ],
    12
  );
  const colN = findIndexByAliases(
    [
      'วิธีชำระเงิน',
      'ช่องทางชำระเงิน',
      'ช่องทางชำระ',
      'ประเภทการชำระ',
      'รูปแบบการชำระ',
      'ชำระด้วย',
      'paymentmethod',
      'payment',
      'method',
    ],
    13
  );
  const colO = findIndexByAliases(
    [
      'รหัส16หลัก',
      'รหัสบาร์โค้ด',
      'รหัสqr',
      'บาร์โค้ด',
      'barcode',
      'barcodecode',
      'qrcode',
      'ticketcode',
    ],
    14
  );

  const matches = [colA, colB, colC, colD, colE, colF, colG].filter((c) => c.matched).length;

  return {
    columnMap: {
      tableNumberIdx: colA.idx,
      fullNameIdx: colB.idx,
      phoneIdx: colC.idx,
      transferAmountIdx: colD.idx,
      transferDateIdx: colE.idx,
      slipUrlIdx: colF.idx,
      paidStatusIdx: colG.idx,
      checkedInStatusIdx: colH.matched ? colH.idx : 7,
      checkedInAtIdx: colI.matched ? colI.idx : 8,
      ticketStatusIdx: colJ.matched ? colJ.idx : 9,
      ticketCollectedAtIdx: colK.matched ? colK.idx : 10,
      noteIdx: colL.matched ? colL.idx : 11,
      slipUrl2Idx: colM.matched ? colM.idx : 12,
      paymentMethodIdx: colN.matched ? colN.idx : 13,
      barcodeCodeIdx: colO.matched ? colO.idx : 14,
      headers: headerRow.map((h) => String(h ?? '').replace(/^\uFEFF/, '').trim()),
      matchedByHeader: matches > 0,
    },
    matchCount: matches,
  };
}

/**
 * Smart Multi-Row Header Scanner:
 * Scans the first 20 rows of a sheet to locate the actual header row
 * (handles Excel sheets that have a title banner or blank rows at the top).
 */
export function scanHeaderRowAndResolveColumnMap(rows: string[][]): {
  headerRowIndex: number;
  columnMap: SheetColumnMap;
} {
  if (rows.length === 0) {
    const fallback = resolveColumnMapFromRow(STANDARD_TEMPLATE_HEADERS);
    return { headerRowIndex: -1, columnMap: fallback.columnMap };
  }

  let bestRowIdx = 0;
  let bestMatchCount = -1;
  let bestColumnMap: SheetColumnMap | null = null;

  const scanLimit = Math.min(rows.length, 20);
  for (let r = 0; r < scanLimit; r++) {
    const candidateRow = (rows[r] || []).map((c) => String(c ?? ''));
    const { columnMap, matchCount } = resolveColumnMapFromRow(candidateRow);
    if (matchCount > bestMatchCount) {
      bestMatchCount = matchCount;
      bestRowIdx = r;
      bestColumnMap = columnMap;
    }
    // If we found at least 3 matching headers, we found the exact header row
    if (matchCount >= 3) {
      break;
    }
  }

  if (!bestColumnMap || bestMatchCount === 0) {
    // Fallback to row 0 with A-G default mapping
    const fallback = resolveColumnMapFromRow((rows[0] || []).map((c) => String(c ?? '')));
    const firstCell = normalizeHeader(rows[0]?.[0] || '');
    const isHeader =
      firstCell.includes('เลขโต๊ะ') || firstCell.includes('โต๊ะ') || firstCell.includes('table');
    return {
      headerRowIndex: isHeader ? 0 : -1,
      columnMap: fallback.columnMap,
    };
  }

  return {
    headerRowIndex: bestRowIdx,
    columnMap: bestColumnMap,
  };
}

/**
 * Converts 2D sheet rows into a CategorySheetResult on the client or server
 */
export function parseSheetRowsToCategoryResult(
  rows: string[][],
  formulaRows: string[][],
  cat: { id: string; name: string },
  actualSheetTitle: string
): CategorySheetResult {
  if (!rows || rows.length === 0) {
    return {
      categoryId: cat.id,
      categoryName: cat.name,
      sheetName: actualSheetTitle,
      foundSheet: true,
      columnMap: resolveColumnMapFromRow(STANDARD_TEMPLATE_HEADERS).columnMap,
      records: [],
    };
  }

  const { headerRowIndex, columnMap } = scanHeaderRowAndResolveColumnMap(rows);
  const startRowIdx = headerRowIndex >= 0 ? headerRowIndex + 1 : 0;

  const records: SeatRecord[] = [];
  for (let r = startRowIdx; r < rows.length; r++) {
    const row = rows[r] || [];
    const formulaRow = formulaRows[r] || [];

    const rawTableNo = String(row[columnMap.tableNumberIdx] ?? '').trim();
    const fullName = String(row[columnMap.fullNameIdx] ?? '').trim();
    const phone = String(row[columnMap.phoneIdx] ?? '').trim();
    const rawTransferAmount = String(row[columnMap.transferAmountIdx] ?? '').trim();
    const transferAmount = parseTransferAmount(rawTransferAmount);
    const transferDate = String(row[columnMap.transferDateIdx] ?? '').trim();

    const rawSlipCell = row[columnMap.slipUrlIdx];
    const formulaSlipCell = formulaRow[columnMap.slipUrlIdx];
    const slipUrl = extractSlipUrl(rawSlipCell, formulaSlipCell);

    const rawSlip2Cell =
      columnMap.slipUrl2Idx !== undefined ? row[columnMap.slipUrl2Idx] : '';
    const formulaSlip2Cell =
      columnMap.slipUrl2Idx !== undefined ? formulaRow[columnMap.slipUrl2Idx] : '';
    const slipUrl2 = extractSlipUrl(rawSlip2Cell, formulaSlip2Cell);

    const rawPaidCell = row[columnMap.paidStatusIdx];
    const rawPaidStatus = String(rawPaidCell ?? '').trim();
    // STRICT RULE: Evaluate payment status exclusively from Column G (โอนแล้ว), never from transferAmount!
    const isPaid = evaluatePaidStatus(rawPaidCell);

    const rawCheckedInCell =
      columnMap.checkedInStatusIdx !== undefined ? row[columnMap.checkedInStatusIdx] : '';
    const isCheckedIn = evaluateCheckedInStatus(rawCheckedInCell);
    const checkedInAt =
      columnMap.checkedInAtIdx !== undefined
        ? String(row[columnMap.checkedInAtIdx] ?? '').trim()
        : '';

    const rawTicketCell =
      columnMap.ticketStatusIdx !== undefined ? row[columnMap.ticketStatusIdx] : '';
    const isTicketCollected = evaluateTicketCollectedStatus(rawTicketCell);
    const ticketCollectedAt =
      columnMap.ticketCollectedAtIdx !== undefined
        ? String(row[columnMap.ticketCollectedAtIdx] ?? '').trim()
        : '';

    const rawNote =
      columnMap.noteIdx !== undefined
        ? String(row[columnMap.noteIdx] ?? '').trim()
        : '';
    const note = rawNote === '-' ? '' : rawNote;

    const rawPaymentMethod =
      columnMap.paymentMethodIdx !== undefined ? row[columnMap.paymentMethodIdx] : '';
    const paymentMethod = parsePaymentMethod(rawPaymentMethod);

    const rawBarcodeCell =
      columnMap.barcodeCodeIdx !== undefined ? row[columnMap.barcodeCodeIdx] : '';
    const existingBarcode = normalize16DigitCodeInput(String(rawBarcodeCell ?? ''));

    // Skip completely blank rows
    if (
      !rawTableNo &&
      !fullName &&
      !phone &&
      !rawTransferAmount &&
      !transferDate &&
      !slipUrl &&
      !slipUrl2 &&
      !rawPaidStatus &&
      !note
    ) {
      continue;
    }

    // Skip repeated header rows
    if (normalizeHeader(rawTableNo) === 'เลขโต๊ะ') {
      continue;
    }

    const tableNumber = rawTableNo || `แถวที่ ${r + 1}`;
    const normalizedTableNumber = normalizeTableNo(tableNumber);
    const compactTableNumber = compactTableNo(tableNumber);

    const hasCustomerName =
      Boolean(fullName) &&
      !['-', '--', 'ว่าง', 'ไม่มี', 'empty', 'available', 'none', 'n/a'].includes(
        fullName.toLowerCase()
      );
    const cleanTransferDate =
      transferDate && !['-', '--', 'n/a', 'none'].includes(transferDate.toLowerCase())
        ? transferDate
        : '';
    const isCancelled =
      isCancelledStatusText(rawPaidStatus) || isCancelledStatusText(fullName);
    const hasBookingData =
      !isCancelled &&
      (hasCustomerName ||
        Boolean(phone && phone !== '-') ||
        transferAmount > 0 ||
        Boolean(cleanTransferDate) ||
        Boolean(slipUrl) ||
        Boolean(slipUrl2) ||
        isPaid ||
        isCheckedIn ||
        isTicketCollected ||
        isExplicitActiveBookingStatusText(rawPaidStatus));

    const barcodeCode =
      existingBarcode ||
      generate16DigitTicketCode({
        dateStr: cleanTransferDate || undefined,
        categoryId: cat.id,
        categoryName: cat.name,
        tableNumber,
        sequenceNumber: r + 1,
      });

    records.push({
      id: `${cat.id}-row-${r + 1}-${normalizedTableNumber}`,
      rowNumber: r + 1,
      categoryId: cat.id,
      categoryName: cat.name,
      sheetName: actualSheetTitle,
      tableNumber,
      normalizedTableNumber,
      compactTableNumber,
      fullName: hasCustomerName ? fullName : '',
      phone: phone === '-' ? '' : phone,
      transferAmount,
      rawTransferAmount: transferAmount > 0 ? String(transferAmount) : '',
      transferDate: cleanTransferDate,
      paymentMethod,
      slipUrl,
      slipUrl2,
      rawPaidStatus,
      isPaid: isCancelled ? false : isPaid,
      isBooked: hasBookingData,
      isCheckedIn,
      checkedInAt: checkedInAt === '-' ? '' : checkedInAt,
      isTicketCollected,
      ticketCollectedAt: ticketCollectedAt === '-' ? '' : ticketCollectedAt,
      note,
      barcodeCode,
    });
  }

  return {
    categoryId: cat.id,
    categoryName: cat.name,
    sheetName: actualSheetTitle,
    foundSheet: true,
    columnMap,
    records,
  };
}

/**
 * Builds a complete BatchReadResponse directly on the client from uploaded Excel template sheets
 */
export function buildBatchReadResponseFromSheets(
  categories: CategoryConfig[],
  sheets: TemplateSheetPayload[],
  title = 'นำเข้าจากแม่แบบ Excel (VIP & Standard)',
  availableSheets?: string[]
): BatchReadResponse {
  const categoryResults: CategorySheetResult[] = categories.map((cat) => {
    const uploaded = sheets.find((s) => s.categoryId === cat.id);
    if (!uploaded) {
      return {
        categoryId: cat.id,
        categoryName: cat.name,
        sheetName: cat.sheetName,
        foundSheet: false,
        columnMap: null,
        records: [],
        error: `ไม่ได้เลือกแผ่นงานสำหรับประเภท "${cat.name}"`,
      };
    }

    const rows = Array.isArray(uploaded.rows) ? uploaded.rows : [];
    const formulaRows = Array.isArray(uploaded.formulaRows) ? uploaded.formulaRows : [];

    return parseSheetRowsToCategoryResult(
      rows,
      formulaRows,
      { id: cat.id, name: cat.name },
      uploaded.sheetName || uploaded.fileName || cat.sheetName
    );
  });

  return {
    spreadsheetId: 'template-import',
    spreadsheetTitle: title,
    availableSheets:
      availableSheets && availableSheets.length > 0
        ? availableSheets
        : categories.map((c) => c.sheetName),
    categoryResults,
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Generates pre-numbered blank table rows for a category so the template has ready-to-use table numbers
 * (with all customer booking fields blank and โอนแล้ว = FALSE).
 */
function buildPreNumberedTemplateRows(categoryName: string, count: number): string[][] {
  const isVip = categoryName.trim().toLowerCase().includes('vip');
  const prefix = isVip ? 'VIP-' : 'A';
  const rows: string[][] = [STANDARD_TEMPLATE_HEADERS];

  for (let i = 1; i <= count; i++) {
    const numStr = String(i).padStart(2, '0');
    rows.push([`${prefix}${numStr}`, '', '', '', '', '', 'FALSE']);
  }

  return rows;
}

/**
 * Creates an instant ready-to-use blank template response (VIP-01..VIP-20 & A01..A30)
 * so the user can open and use the Seat Map, Lookup, and Dashboard immediately.
 */
export function createInitialTemplateResponse(categories: CategoryConfig[]): BatchReadResponse {
  const payloads: TemplateSheetPayload[] = categories.map((cat) => {
    const isVip = cat.name.trim().toLowerCase().includes('vip');
    const rows = buildPreNumberedTemplateRows(cat.name, isVip ? 20 : 30);
    return {
      categoryId: cat.id,
      categoryName: cat.name,
      sheetName: cat.sheetName,
      rows,
      formulaRows: rows.map(() => ['', '', '', '', '', '', '']),
    };
  });

  return buildBatchReadResponseFromSheets(
    categories,
    payloads,
    'แม่แบบมาตรฐาน Excel (VIP & Standard)',
    categories.map((c) => c.sheetName)
  );
}

/**
 * Helper to cleanly recalculate all derived SeatRecord fields whenever a record is edited or added
 */
export function buildUpdatedSeatRecord(
  base: SeatRecord,
  patch: Partial<SeatRecord>
): SeatRecord {
  const merged = { ...base, ...patch };
  const tableNumber = String(merged.tableNumber || '').trim() || base.tableNumber;
  const normalizedTableNumber = normalizeTableNo(tableNumber);
  const compactTableNumber = compactTableNo(tableNumber);

  const fullName = String(merged.fullName ?? '').trim();
  const phone = String(merged.phone ?? '').trim();
  const transferAmount =
    typeof patch.transferAmount === 'number' && Number.isFinite(patch.transferAmount)
      ? Math.max(0, patch.transferAmount)
      : parseTransferAmount(
          patch.rawTransferAmount !== undefined
            ? patch.rawTransferAmount
            : merged.transferAmount !== undefined
            ? merged.transferAmount
            : merged.rawTransferAmount
        );
  const rawTransferAmount = transferAmount > 0 ? String(transferAmount) : '';
  const rawTransferDate = String(merged.transferDate ?? '').trim();
  const transferDate =
    rawTransferDate && !['-', '--', 'n/a', 'none'].includes(rawTransferDate.toLowerCase())
      ? rawTransferDate
      : '';
  const slipUrl = String(merged.slipUrl ?? '').trim();
  const slipUrl2 = String(merged.slipUrl2 ?? '').trim();
  const isPaid = Boolean(merged.isPaid);

  const incomingRawStatus = String(merged.rawPaidStatus ?? '').trim();
  let rawPaidStatus: string;
  if (patch.isBooked === false) {
    rawPaidStatus = 'FALSE';
  } else if (isPaid) {
    rawPaidStatus = 'TRUE';
  } else if (patch.rawPaidStatus !== undefined) {
    rawPaidStatus = String(patch.rawPaidStatus).trim() || 'FALSE';
  } else if (
    incomingRawStatus &&
    !['true', 'false'].includes(incomingRawStatus.toLowerCase())
  ) {
    // Preserve descriptive non-paid status labels such as "มัดจำ", "จองแล้ว", "ยกเลิก"
    rawPaidStatus = incomingRawStatus;
  } else {
    rawPaidStatus = 'FALSE';
  }

  const isCheckedIn = Boolean(merged.isCheckedIn);
  const checkedInAt = isCheckedIn ? String(merged.checkedInAt ?? '').trim() : '';
  const isTicketCollected = Boolean(merged.isTicketCollected);
  const ticketCollectedAt = isTicketCollected
    ? String(merged.ticketCollectedAt ?? '').trim()
    : '';
  const rawNote = String(merged.note ?? '').trim();
  const note = rawNote === '-' ? '' : rawNote;

  const hasCustomerName =
    Boolean(fullName) &&
    !['-', '--', 'ว่าง', 'ไม่มี', 'empty', 'available', 'none', 'n/a'].includes(
      fullName.toLowerCase()
    );
  const isCancelled =
    isCancelledStatusText(rawPaidStatus) || isCancelledStatusText(fullName);

  const hasActiveSignal =
    hasCustomerName ||
    Boolean(phone && phone !== '-') ||
    transferAmount > 0 ||
    Boolean(transferDate) ||
    Boolean(slipUrl) ||
    Boolean(slipUrl2) ||
    isPaid ||
    isCheckedIn ||
    isTicketCollected ||
    isExplicitActiveBookingStatusText(rawPaidStatus);

  const isBooked =
    patch.isBooked === false || isCancelled
      ? false
      : hasActiveSignal || Boolean(patch.isBooked === true || merged.isBooked);

  const paymentMethod: PaymentMethod = parsePaymentMethod(merged.paymentMethod);

  const explicitBarcode = normalize16DigitCodeInput(
    patch.barcodeCode !== undefined ? patch.barcodeCode : merged.barcodeCode
  );
  const barcodeCode =
    explicitBarcode ||
    generate16DigitTicketCode({
      dateStr: transferDate || undefined,
      categoryId: merged.categoryId,
      categoryName: merged.categoryName,
      tableNumber,
      sequenceNumber: merged.rowNumber,
    });

  return {
    ...merged,
    tableNumber,
    normalizedTableNumber,
    compactTableNumber,
    fullName: hasCustomerName ? fullName : '',
    phone: phone === '-' ? '' : phone,
    transferAmount,
    rawTransferAmount,
    transferDate,
    paymentMethod,
    slipUrl,
    slipUrl2,
    rawPaidStatus,
    isPaid: isCancelled ? false : isPaid,
    isBooked,
    isCheckedIn,
    checkedInAt,
    isTicketCollected,
    ticketCollectedAt,
    note,
    barcodeCode,
  };
}

/**
 * Generates and downloads a single multi-sheet Excel (.xlsx) template file
 * containing VIP and Standard sheets (plus any custom categories) and an Expenses sheet.
 */
export function downloadExcelTemplate(categories: CategoryConfig[]) {
  const wb = XLSX.utils.book_new();

  const targetCategories =
    categories.length > 0
      ? categories
      : [
          { id: 'vip', name: 'VIP', sheetName: 'VIP', colorHex: '#D97706' },
          { id: 'standard', name: 'Standard', sheetName: 'Standard', colorHex: '#2563EB' },
        ];

  const usedNames = new Set<string>();

  for (const cat of targetCategories) {
    let rawSheetName = (cat.sheetName || cat.name || 'Sheet')
      .replace(/[\\/?*[\]:]/g, '')
      .trim()
      .slice(0, 31);
    if (!rawSheetName) rawSheetName = 'Sheet';

    let finalName = rawSheetName;
    let counter = 2;
    while (usedNames.has(finalName.toLowerCase())) {
      finalName = `${rawSheetName.slice(0, 28)}_${counter}`;
      counter++;
    }
    usedNames.add(finalName.toLowerCase());

    const isVip = cat.name.trim().toLowerCase().includes('vip');
    const sheetRows = buildPreNumberedTemplateRows(cat.name, isVip ? 20 : 30);
    const ws = XLSX.utils.aoa_to_sheet(sheetRows);

    ws['!cols'] = [
      { wch: 14 }, // A: เลขโต๊ะ
      { wch: 26 }, // B: ชื่อ-นามสกุล
      { wch: 18 }, // C: เบอร์โทร
      { wch: 16 }, // D: ยอดโอน
      { wch: 18 }, // E: วันที่โอน
      { wch: 36 }, // F: ลิ้งค์สลีป
      { wch: 16 }, // G: โอนแล้ว
    ];

    XLSX.utils.book_append_sheet(wb, ws, finalName);
  }

  // Also append an Expenses (รายจ่าย) sheet in the template
  const expenseWs = XLSX.utils.aoa_to_sheet([EXPENSE_TEMPLATE_HEADERS]);
  expenseWs['!cols'] = [
    { wch: 16 }, // วันที่จ่าย
    { wch: 32 }, // รายการค่าใช้จ่าย
    { wch: 24 }, // หมวดหมู่
    { wch: 16 }, // จำนวนเงิน
    { wch: 28 }, // ผู้เบิก/หมายเหตุ
    { wch: 36 }, // ลิงก์ใบเสร็จ
  ];
  XLSX.utils.book_append_sheet(wb, expenseWs, 'รายจ่าย');

  XLSX.writeFile(wb, 'Seat_Booking_Template_VIP_Standard.xlsx');
}

/**
 * Builds the multi-sheet XLSX workbook containing all configured seat categories,
 * Additional Incomes ("รายรับเพิ่มเติม"), Expenses ("รายจ่าย"), and Financial Summary ("สรุปงบการเงิน").
 */
export function buildCurrentDataWorkbook(
  categories: CategoryConfig[],
  categoryResults: CategorySheetResult[],
  expenses: ExpenseRecord[],
  concertName?: string,
  incomes: IncomeRecord[] = [],
  walkInSales: WalkInSaleRecord[] = []
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  for (const cat of categories) {
    let rawSheetName = (cat.sheetName || cat.name || 'Sheet')
      .replace(/[\\/?*[\]:]/g, '')
      .trim()
      .slice(0, 31);
    if (!rawSheetName) rawSheetName = 'Sheet';

    let finalName = rawSheetName;
    let counter = 2;
    while (usedNames.has(finalName.toLowerCase())) {
      finalName = `${rawSheetName.slice(0, 28)}_${counter}`;
      counter++;
    }
    usedNames.add(finalName.toLowerCase());

    const catRes = categoryResults.find((r) => r.categoryId === cat.id);
    const records = catRes?.records || [];

    const rows: (string | number)[][] = [
      [
        ...STANDARD_TEMPLATE_HEADERS,
        'เช็คอินแล้ว',
        'เวลาเช็คอิน',
        'รับบัตรแล้ว',
        'เวลารับบัตร',
        'หมายเหตุ',
        'ลิ้งค์สลีป 2',
        'วิธีชำระเงิน',
        'รหัส 16 หลัก (Barcode/QR)',
      ],
    ];
    for (const r of records) {
      const code16 =
        normalize16DigitCodeInput(r.barcodeCode) ||
        generate16DigitTicketCode({
          dateStr: r.transferDate || undefined,
          categoryId: r.categoryId,
          categoryName: r.categoryName,
          tableNumber: r.tableNumber,
          sequenceNumber: r.rowNumber,
          categories,
        });
      rows.push([
        r.tableNumber,
        r.fullName || '',
        r.phone || '',
        r.transferAmount > 0 ? r.transferAmount : r.rawTransferAmount || '',
        r.transferDate || '',
        // Avoid dumping huge base64 strings into Excel cells (Excel cell limit is 32,767 chars)
        r.slipUrl && !r.slipUrl.startsWith('data:') ? r.slipUrl : r.slipUrl ? '[แนบรูปสลิปในระบบ]' : '',
        r.isPaid ? 'TRUE' : 'FALSE',
        r.isCheckedIn ? 'TRUE' : 'FALSE',
        r.checkedInAt || '',
        r.isTicketCollected ? 'TRUE' : 'FALSE',
        r.ticketCollectedAt || '',
        r.note || '',
        r.slipUrl2 && !r.slipUrl2.startsWith('data:') ? r.slipUrl2 : r.slipUrl2 ? '[แนบรูปสลิป 2 ในระบบ]' : '',
        getPaymentMethodLabel(r.paymentMethod),
        code16,
      ]);
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [
      { wch: 14 },
      { wch: 26 },
      { wch: 18 },
      { wch: 16 },
      { wch: 18 },
      { wch: 36 },
      { wch: 16 },
      { wch: 16 },
      { wch: 20 },
      { wch: 16 },
      { wch: 20 },
      { wch: 32 },
      { wch: 36 },
      { wch: 16 },
      { wch: 22 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, finalName);
  }

  // Sheet: รายรับเพิ่มเติม (Additional Incomes)
  const incomeRows: (string | number)[][] = [INCOME_TEMPLATE_HEADERS];
  for (const inc of incomes) {
    incomeRows.push([
      inc.incomeDate || '',
      inc.title || '',
      inc.categoryLabel || getIncomeCategoryLabel(inc.category),
      getPaymentMethodLabel(inc.paymentMethod),
      inc.amount || 0,
      inc.payerOrNote || '',
      inc.receiptUrl && !inc.receiptUrl.startsWith('data:')
        ? inc.receiptUrl
        : inc.receiptUrl
        ? '[แนบรูปหลักฐานในระบบ]'
        : '',
    ]);
  }
  const incWs = XLSX.utils.aoa_to_sheet(incomeRows);
  incWs['!cols'] = [
    { wch: 16 },
    { wch: 32 },
    { wch: 26 },
    { wch: 16 },
    { wch: 16 },
    { wch: 28 },
    { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(wb, incWs, 'รายรับเพิ่มเติม');

  // Sheet: รายจ่าย (Expenses)
  const expenseRows: (string | number)[][] = [EXPENSE_TEMPLATE_HEADERS];
  for (const exp of expenses) {
    expenseRows.push([
      exp.expenseDate || '',
      exp.title || '',
      exp.categoryLabel || getExpenseCategoryLabel(exp.category),
      exp.amount || 0,
      exp.payeeOrNote || '',
      exp.receiptUrl && !exp.receiptUrl.startsWith('data:')
        ? exp.receiptUrl
        : exp.receiptUrl
        ? '[แนบรูปใบเสร็จในระบบ]'
        : '',
    ]);
  }
  const expWs = XLSX.utils.aoa_to_sheet(expenseRows);
  expWs['!cols'] = [
    { wch: 16 },
    { wch: 32 },
    { wch: 26 },
    { wch: 16 },
    { wch: 28 },
    { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(wb, expWs, 'รายจ่าย');

  // Sheet: ขายบัตร Walk-in (Standalone Walk-in Ticket Sales)
  const walkInRows: (string | number)[][] = [WALKIN_TEMPLATE_HEADERS];
  walkInSales.forEach((w, idx) => {
    const code16 =
      normalize16DigitCodeInput(w.barcodeCode) ||
      generate16DigitTicketCode({
        dateStr: w.saleDate || w.createdAt,
        isWalkIn: true,
        sequenceNumber: idx + 1,
      });
    walkInRows.push([
      w.saleDate || '',
      w.saleTime || '',
      w.quantity || 1,
      w.unitPrice || 0,
      w.totalAmount || 0,
      getPaymentMethodLabel(w.paymentMethod),
      w.customerNote || '',
      w.slipUrl && !w.slipUrl.startsWith('data:')
        ? w.slipUrl
        : w.slipUrl
        ? '[แนบรูปสลิปในระบบ]'
        : '',
      code16,
    ]);
  });
  const walkInWs = XLSX.utils.aoa_to_sheet(walkInRows);
  walkInWs['!cols'] = [
    { wch: 16 },
    { wch: 12 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 30 },
    { wch: 36 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, walkInWs, 'ขายบัตร Walk-in');

  // Sheet: สรุปงบการเงิน (Financial Summary)
  const safeNum = (value: unknown): number => {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };
  const activeCatIds = new Set(categories.map((c) => c.id));
  const allRecords = categoryResults
    .filter((r) => activeCatIds.has(r.categoryId))
    .flatMap((r) => r.records || [])
    .filter((r) => !isCancelledStatusText(r.rawPaidStatus));
  const seatCashTotal = allRecords
    .filter((r) => parsePaymentMethod(r.paymentMethod) === 'cash')
    .reduce((sum, r) => sum + safeNum(r.transferAmount), 0);
  const seatCashPaid = allRecords
    .filter((r) => r.isPaid && parsePaymentMethod(r.paymentMethod) === 'cash')
    .reduce((sum, r) => sum + safeNum(r.transferAmount), 0);
  const seatTransferTotal = allRecords
    .filter((r) => parsePaymentMethod(r.paymentMethod) !== 'cash')
    .reduce((sum, r) => sum + safeNum(r.transferAmount), 0);
  const seatTransferPaid = allRecords
    .filter((r) => r.isPaid && parsePaymentMethod(r.paymentMethod) !== 'cash')
    .reduce((sum, r) => sum + safeNum(r.transferAmount), 0);

  const walkInCash = walkInSales
    .filter((w) => parsePaymentMethod(w.paymentMethod) === 'cash')
    .reduce((sum, w) => sum + safeNum(w.totalAmount), 0);
  const walkInTransfer = walkInSales
    .filter((w) => parsePaymentMethod(w.paymentMethod) !== 'cash')
    .reduce((sum, w) => sum + safeNum(w.totalAmount), 0);
  const walkInTotal = walkInCash + walkInTransfer;
  const walkInTicketCount = walkInSales.reduce((sum, w) => sum + safeNum(w.quantity), 0);

  const extraIncomeCash = incomes
    .filter((i) => parsePaymentMethod(i.paymentMethod) === 'cash')
    .reduce((sum, i) => sum + safeNum(i.amount), 0);
  const extraIncomeTransfer = incomes
    .filter((i) => parsePaymentMethod(i.paymentMethod) !== 'cash')
    .reduce((sum, i) => sum + safeNum(i.amount), 0);
  const extraIncomeTotal = extraIncomeCash + extraIncomeTransfer;

  const cashTotalRevenue = seatCashTotal + walkInCash + extraIncomeCash;
  const cashPaidRevenue = seatCashPaid + walkInCash + extraIncomeCash;
  const transferTotalRevenue = seatTransferTotal + walkInTransfer + extraIncomeTransfer;
  const transferPaidRevenue = seatTransferPaid + walkInTransfer + extraIncomeTransfer;

  const seatPaidRevenue = seatCashPaid + seatTransferPaid;
  const seatTotalRevenue = seatCashTotal + seatTransferTotal;
  const unpaidRevenue = Math.max(0, seatTotalRevenue - seatPaidRevenue);
  const paidRevenue = seatPaidRevenue + walkInTotal + extraIncomeTotal;
  const totalRevenue = seatTotalRevenue + walkInTotal + extraIncomeTotal;
  const totalExpenses = expenses.reduce((sum, e) => sum + safeNum(e.amount), 0);
  const netProfitPaid = paidRevenue - totalExpenses;

  const summaryRows: (string | number)[][] = [
    ['รายการสรุปงบการเงิน', 'จำนวนเงิน (บาท)'],
    ...(concertName ? [['ชื่องานคอนเสิร์ต / อีเวนต์', concertName]] : []),
    ['ยอดเงินโอนทั้งหมด (ค่าโต๊ะ + Walk-in + รายรับเพิ่มเติม)', transferTotalRevenue],
    ['  • เงินโอนที่ยืนยันชำระแล้ว', transferPaidRevenue],
    ['ยอดเงินสดทั้งหมด (ค่าโต๊ะ + Walk-in + รายรับเพิ่มเติม)', cashTotalRevenue],
    ['  • เงินสดที่ยืนยันชำระแล้ว', cashPaidRevenue],
    ['รายรับค่าโต๊ะที่ยืนยันชำระแล้ว (Table Revenue)', seatPaidRevenue],
    [`รายรับขายบัตร Walk-in (${walkInTicketCount} ใบ · โอน ${walkInTransfer} / สด ${walkInCash})`, walkInTotal],
    ['รายรับเพิ่มเติมหลังบ้าน (ทั้งหมด)', extraIncomeTotal],
    ['รายรับที่ยืนยันชำระแล้วรวม (ค่าโต๊ะ + Walk-in + รายรับเพิ่มเติม)', paidRevenue],
    ['ยอดค่าโต๊ะที่รอยืนยันการชำระรวม', unpaidRevenue],
    ['ยอดรายรับรวมทั้งหมด (ทุกช่องทาง)', totalRevenue],
    ['รายจ่ายรวมทั้งหมด', totalExpenses],
    ['คงเหลือสุทธิ / กำไรสุทธิ (รายรับยืนยันชำระแล้วรวม - รายจ่ายรวม)', netProfitPaid],
  ];
  const sumWs = XLSX.utils.aoa_to_sheet(summaryRows);
  sumWs['!cols'] = [{ wch: 62 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, sumWs, 'สรุปงบการเงิน');

  return wb;
}

/**
 * Generates raw binary .xlsx bytes (Uint8Array) for real Google Drive multipart uploads.
 */
export function generateCurrentDataExcelBytes(
  categories: CategoryConfig[],
  categoryResults: CategorySheetResult[],
  expenses: ExpenseRecord[],
  concertName?: string,
  incomes: IncomeRecord[] = [],
  walkInSales: WalkInSaleRecord[] = []
): Uint8Array {
  const wb = buildCurrentDataWorkbook(
    categories,
    categoryResults,
    expenses,
    concertName,
    incomes,
    walkInSales
  );
  const arrayBuffer = XLSX.write(wb, {
    bookType: 'xlsx',
    type: 'array',
  }) as ArrayBuffer | Uint8Array;
  return arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
}

/**
 * Exports all current edited SeatRecord items across categories, Walk-in Ticket Sales,
 * IncomeRecord items, and ExpenseRecord items plus a Financial Summary sheet into Excel (.xlsx).
 */
export function exportCurrentDataToExcel(
  categories: CategoryConfig[],
  categoryResults: CategorySheetResult[],
  expenses: ExpenseRecord[],
  fileName = 'Seat_Bookings_And_Finance_Updated.xlsx',
  concertName?: string,
  incomes: IncomeRecord[] = [],
  walkInSales: WalkInSaleRecord[] = []
) {
  const wb = buildCurrentDataWorkbook(
    categories,
    categoryResults,
    expenses,
    concertName,
    incomes,
    walkInSales
  );
  const safeFileName = fileName.toLowerCase().endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(wb, safeFileName);
}

/**
 * Extracts WalkInSaleRecord items if the uploaded Excel workbook contains a Walk-in Ticket Sales sheet
 */
export function parseWalkInSalesFromWorkbook(workbook: ParsedExcelWorkbook): WalkInSaleRecord[] {
  const walkInSheetName = workbook.sheetNames.find((name) => {
    const n = normalizeHeader(name);
    return n.includes('walk-in') || n.includes('walkin') || n.includes('ขายบัตร');
  });

  if (!walkInSheetName) return [];
  const sheet = workbook.sheets[walkInSheetName];
  if (!sheet || !sheet.rows || sheet.rows.length <= 1) return [];

  const result: WalkInSaleRecord[] = [];
  for (let r = 1; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] || [];
    const dateVal = String(row[0] ?? '').trim();
    const timeVal = String(row[1] ?? '').trim();
    const qtyVal = Math.max(1, Math.floor(parseTransferAmount(row[2]) || 0));
    const unitPriceVal = parseTransferAmount(row[3]);
    const totalAmountVal = parseTransferAmount(row[4]);
    const methodVal = parsePaymentMethod(row[5]);
    const noteVal = String(row[6] ?? '').trim();
    const slipVal = extractSlipUrl(row[7], sheet.formulaRows?.[r]?.[7]);
    const rawBarcodeVal = normalize16DigitCodeInput(String(row[8] ?? ''));

    if (totalAmountVal <= 0 && unitPriceVal <= 0 && !noteVal) continue;
    if (normalizeHeader(dateVal).includes('วันที่ขาย')) continue;

    const finalTotal =
      totalAmountVal > 0 ? totalAmountVal : Math.round(unitPriceVal * qtyVal * 100) / 100;
    const finalUnit =
      unitPriceVal > 0
        ? unitPriceVal
        : qtyVal > 0
        ? Math.round((finalTotal / qtyVal) * 100) / 100
        : 0;
    const saleDateClean = dateVal || getTodayThaiDateString();

    result.push({
      id: `walkin-import-${Date.now()}-${r}`,
      quantity: qtyVal,
      unitPrice: finalUnit,
      totalAmount: finalTotal,
      pricingMode: 'unit',
      paymentMethod: methodVal,
      saleDate: saleDateClean,
      saleTime: timeVal,
      slipUrl: slipVal,
      customerNote: noteVal,
      barcodeCode:
        rawBarcodeVal ||
        generate16DigitTicketCode({
          dateStr: saleDateClean,
          isWalkIn: true,
          sequenceNumber: r,
        }),
      createdAt: new Date().toISOString(),
    });
  }
  return result;
}

/**
 * Extracts IncomeRecord items if the uploaded Excel workbook contains an Additional Incomes ("รายรับเพิ่มเติม") sheet
 */
export function parseIncomesFromWorkbook(workbook: ParsedExcelWorkbook): IncomeRecord[] {
  const incomeSheetName = workbook.sheetNames.find((name) => {
    const n = normalizeHeader(name);
    return n.includes('รายรับ') || n.includes('income');
  });

  if (!incomeSheetName) return [];
  const sheet = workbook.sheets[incomeSheetName];
  if (!sheet || !sheet.rows || sheet.rows.length <= 1) return [];

  const result: IncomeRecord[] = [];
  for (let r = 1; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] || [];
    const dateVal = String(row[0] ?? '').trim();
    const titleVal = String(row[1] ?? '').trim();
    const catVal = String(row[2] ?? '').trim();
    const methodVal = parsePaymentMethod(row[3]);
    const amountVal = parseTransferAmount(row[4]);
    const noteVal = String(row[5] ?? '').trim();
    const receiptVal = extractSlipUrl(row[6], sheet.formulaRows?.[r]?.[6]);

    if (!titleVal && amountVal <= 0) continue;
    if (normalizeHeader(titleVal).includes('รายการรายรับ')) continue;

    const matchedCat = matchIncomeCategoryByText(catVal);
    result.push({
      id: `inc-import-${Date.now()}-${r}`,
      incomeDate: dateVal || new Date().toLocaleDateString('th-TH'),
      title: titleVal || `รายการรายรับที่ ${r}`,
      category: matchedCat.id,
      categoryLabel: catVal || matchedCat.label,
      paymentMethod: methodVal,
      amount: amountVal,
      payerOrNote: noteVal,
      receiptUrl: receiptVal,
      createdAt: new Date().toISOString(),
    });
  }
  return result;
}

/**
 * Extracts ExpenseRecord items if the uploaded Excel workbook contains an Expenses ("รายจ่าย") sheet
 */
export function parseExpensesFromWorkbook(workbook: ParsedExcelWorkbook): ExpenseRecord[] {
  const expenseSheetName = workbook.sheetNames.find((name) => {
    const n = normalizeHeader(name);
    return n.includes('รายจ่าย') || n.includes('ค่าใช้จ่าย') || n.includes('expense');
  });

  if (!expenseSheetName) return [];
  const sheet = workbook.sheets[expenseSheetName];
  if (!sheet || !sheet.rows || sheet.rows.length <= 1) return [];

  const result: ExpenseRecord[] = [];
  for (let r = 1; r < sheet.rows.length; r++) {
    const row = sheet.rows[r] || [];
    const dateVal = String(row[0] ?? '').trim();
    const titleVal = String(row[1] ?? '').trim();
    const catVal = String(row[2] ?? '').trim();
    const amountVal = parseTransferAmount(row[3]);
    const noteVal = String(row[4] ?? '').trim();
    const receiptVal = extractSlipUrl(row[5], sheet.formulaRows?.[r]?.[5]);

    if (!titleVal && amountVal <= 0) continue;
    if (normalizeHeader(titleVal).includes('รายการค่าใช้จ่าย')) continue;

    const matchedCat = matchExpenseCategoryByText(catVal);
    result.push({
      id: `exp-import-${Date.now()}-${r}`,
      expenseDate: dateVal || new Date().toLocaleDateString('th-TH'),
      title: titleVal || `รายการค่าใช้จ่ายที่ ${r}`,
      category: matchedCat.id,
      categoryLabel: catVal || matchedCat.label,
      amount: amountVal,
      payeeOrNote: noteVal,
      receiptUrl: receiptVal,
      createdAt: new Date().toISOString(),
    });
  }
  return result;
}

/**
 * Parses raw Excel (.xlsx, .xls) or CSV binary bytes into structured sheets,
 * preserving formatted display values, dates, hyperlinks, and formulas.
 */
export function parseExcelWorkbookBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string
): ParsedExcelWorkbook {
  const wb = XLSX.read(buffer, {
    type: 'array',
    cellFormula: true,
    cellNF: true,
    cellText: true,
    cellDates: true,
  });

  const sheets: Record<string, ParsedSheetData> = {};

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws || !ws['!ref']) {
      sheets[sheetName] = {
        sheetName,
        rows: [],
        formulaRows: [],
        dataRowCount: 0,
      };
      continue;
    }

    const range = XLSX.utils.decode_range(ws['!ref']);
    const maxRow = Math.min(range.e.r, 3000);
    const maxCol = Math.min(range.e.c, 30);

    const rows: string[][] = [];
    const formulaRows: string[][] = [];

    for (let r = range.s.r; r <= maxRow; r++) {
      const rowCells: string[] = [];
      const formulaCells: string[] = [];
      let hasAnyValueInRow = false;

      for (let c = range.s.c; c <= maxCol; c++) {
        const cellAddress = XLSX.utils.encode_cell({ r, c });
        const cell = ws[cellAddress];

        if (!cell) {
          rowCells.push('');
          formulaCells.push('');
          continue;
        }

        let displayVal = '';
        if (cell.t === 'b') {
          displayVal = cell.v ? 'TRUE' : 'FALSE';
        } else if (cell.t === 'd' && cell.v instanceof Date) {
          displayVal = cell.w || cell.v.toLocaleDateString('th-TH');
        } else if (cell.w !== undefined && String(cell.w).trim() !== '') {
          displayVal = String(cell.w).trim();
        } else if (cell.v !== undefined && cell.v !== null) {
          displayVal = String(cell.v).trim();
        }

        let formulaOrLink = '';
        if (cell.l && cell.l.Target) {
          formulaOrLink = String(cell.l.Target).trim();
        } else if (cell.f) {
          formulaOrLink = `=${cell.f}`;
        }

        if (displayVal || formulaOrLink) {
          hasAnyValueInRow = true;
        }

        rowCells.push(displayVal);
        formulaCells.push(formulaOrLink);
      }

      if (hasAnyValueInRow) {
        rows.push(rowCells);
        formulaRows.push(formulaCells);
      }
    }

    const { headerRowIndex } = scanHeaderRowAndResolveColumnMap(rows);
    const dataRowCount =
      headerRowIndex >= 0
        ? Math.max(0, rows.length - (headerRowIndex + 1))
        : rows.length;

    sheets[sheetName] = {
      sheetName,
      rows,
      formulaRows,
      dataRowCount,
    };
  }

  return {
    fileName,
    sheetNames: wb.SheetNames,
    sheets,
  };
}

/**
 * Parses an uploaded Excel (.xlsx, .xls) or CSV file into structured sheets,
 * preserving formatted display values, dates, hyperlinks, and formulas.
 */
export async function parseExcelWorkbookFile(file: File): Promise<ParsedExcelWorkbook> {
  const buffer = await file.arrayBuffer();
  return parseExcelWorkbookBuffer(buffer, file.name);
}

/**
 * Normalizes a hex color string to a valid #RRGGBB format.
 */
export function normalizeHexColor(raw: unknown, fallback = '#2563EB'): string {
  const str = String(raw ?? '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(str)) {
    return str.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(str)) {
    const r = str[1];
    const g = str[2];
    const b = str[3];
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  return fallback;
}

const VALID_EXPENSE_CATEGORY_IDS = new Set<ExpenseCategoryId>([
  'venue',
  'food',
  'equipment',
  'staff',
  'marketing',
  'other',
]);

const VALID_INCOME_CATEGORY_IDS = new Set<IncomeCategoryId>([
  'sponsor',
  'ticket_walkin',
  'food_drink',
  'merchandise',
  'donation',
  'other_income',
]);

const FALLBACK_DEFAULT_CATEGORIES: CategoryConfig[] = [
  { id: 'vip', name: 'VIP', sheetName: 'VIP', colorHex: '#D97706', isDefault: true },
  {
    id: 'standard',
    name: 'Standard',
    sheetName: 'Standard',
    colorHex: '#2563EB',
    isDefault: true,
  },
];

/**
 * Creates a fresh ConcertEvent with either the default VIP/Standard layout or empty zones.
 */
export function createConcertEvent(options: {
  id?: string;
  name: string;
  eventDate?: string;
  notes?: string;
  defaultPrice?: number;
  categories?: CategoryConfig[];
  useEmptyLayout?: boolean;
}): ConcertEvent {
  const concertId = options.id || `concert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const categories = (options.categories && options.categories.length > 0
    ? options.categories
    : FALLBACK_DEFAULT_CATEGORIES
  ).map((c) => ({ ...c }));

  const defaultColMap = resolveColumnMapFromRow(STANDARD_TEMPLATE_HEADERS).columnMap;
  let categoryResults: CategorySheetResult[];
  let availableSheets = categories.map((c) => c.sheetName);
  let spreadsheetTitle = options.name.trim() || DEFAULT_CONCERT_NAME;

  if (options.useEmptyLayout) {
    categoryResults = categories.map((cat) => ({
      categoryId: cat.id,
      categoryName: cat.name,
      sheetName: cat.sheetName,
      foundSheet: true,
      columnMap: defaultColMap,
      records: [],
    }));
  } else {
    const initial = createInitialTemplateResponse(categories);
    categoryResults = initial.categoryResults.map((catRes) => ({
      ...catRes,
      records: catRes.records.map((rec) => ({
        ...rec,
        concertId,
        paymentMethod: rec.paymentMethod === 'cash' ? 'cash' : 'transfer',
      })),
    }));
    availableSheets = initial.availableSheets;
  }

  return {
    id: concertId,
    name: options.name.trim() || DEFAULT_CONCERT_NAME,
    eventDate: (options.eventDate ?? '').trim() || getTodayThaiDateString(),
    notes: (options.notes ?? '').trim(),
    defaultPrice:
      typeof options.defaultPrice === 'number' && Number.isFinite(options.defaultPrice) && options.defaultPrice > 0
        ? options.defaultPrice
        : undefined,
    categories,
    categoryResults,
    expenses: [],
    incomes: [],
    walkInSales: [],
    spreadsheetId: 'template-import',
    spreadsheetTitle,
    availableSheets,
    lastSyncedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };
}

/**
 * Sanitizes a single concert payload (used both for legacy single-concert backups and per-concert entries).
 */
function sanitizeSingleConcertData(
  obj: Record<string, unknown>,
  fallbackCategories: CategoryConfig[],
  concertId: string
): {
  categories: CategoryConfig[];
  categoryResults: CategorySheetResult[];
  expenses: ExpenseRecord[];
  incomes: IncomeRecord[];
  walkInSales: WalkInSaleRecord[];
  spreadsheetTitle: string;
  availableSheets: string[];
} {
  // 1. Validate & sanitize categories
  const rawCats = Array.isArray(obj.categories) ? obj.categories : [];
  const seenCatIds = new Set<string>();
  const sanitizedCategories: CategoryConfig[] = [];

  for (let i = 0; i < rawCats.length; i++) {
    const item = rawCats[i];
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    const rawId = String(c.id ?? '').trim() || `cat-${i + 1}`;
    if (seenCatIds.has(rawId)) continue;
    seenCatIds.add(rawId);

    const name = String(c.name ?? '').trim() || rawId;
    const sheetName = String(c.sheetName ?? '').trim() || name;
    const defaultFallbackColor =
      rawId === 'vip' || name.toLowerCase().includes('vip') ? '#D97706' : '#2563EB';
    sanitizedCategories.push({
      id: rawId,
      name,
      sheetName,
      colorHex: normalizeHexColor(c.colorHex, defaultFallbackColor),
      isDefault: Boolean(c.isDefault || rawId === 'vip' || rawId === 'standard'),
    });
  }

  const finalCategories =
    sanitizedCategories.length > 0
      ? sanitizedCategories
      : fallbackCategories.length > 0
      ? fallbackCategories
      : FALLBACK_DEFAULT_CATEGORIES;

  // 2. Validate & sanitize categoryResults & every SeatRecord
  const rawResults = Array.isArray(obj.categoryResults) ? obj.categoryResults : [];
  const rawResultByCatId = new Map<string, Record<string, unknown>>();
  const rawResultByLowerId = new Map<string, Record<string, unknown>>();
  const rawResultByNameOrSheet = new Map<string, Record<string, unknown>>();

  for (const item of rawResults) {
    if (item && typeof item === 'object') {
      const recObj = item as Record<string, unknown>;
      const catId = String(recObj.categoryId ?? '').trim();
      const catName = String(recObj.categoryName ?? '').trim().toLowerCase();
      const sheetName = String(recObj.sheetName ?? '').trim().toLowerCase();
      if (catId && !rawResultByCatId.has(catId)) {
        rawResultByCatId.set(catId, recObj);
      }
      if (catId && !rawResultByLowerId.has(catId.toLowerCase())) {
        rawResultByLowerId.set(catId.toLowerCase(), recObj);
      }
      if (catName && !rawResultByNameOrSheet.has(catName)) {
        rawResultByNameOrSheet.set(catName, recObj);
      }
      if (sheetName && !rawResultByNameOrSheet.has(sheetName)) {
        rawResultByNameOrSheet.set(sheetName, recObj);
      }
    }
  }

  const defaultColMap = resolveColumnMapFromRow(STANDARD_TEMPLATE_HEADERS).columnMap;
  const sanitizedCategoryResults: CategorySheetResult[] = finalCategories.map((cat) => {
    const rawCatRes =
      rawResultByCatId.get(cat.id) ||
      rawResultByLowerId.get(cat.id.toLowerCase()) ||
      rawResultByNameOrSheet.get(cat.name.trim().toLowerCase()) ||
      rawResultByNameOrSheet.get(cat.sheetName.trim().toLowerCase());
    const rawRecords = Array.isArray(rawCatRes?.records) ? rawCatRes.records : [];
    const seenRecIds = new Set<string>();
    const cleanRecords: SeatRecord[] = [];

    for (let idx = 0; idx < rawRecords.length; idx++) {
      const recItem = rawRecords[idx];
      if (!recItem || typeof recItem !== 'object') continue;
      const r = recItem as Record<string, unknown>;
      const tableNo =
        String(r.tableNumber ?? '').trim() || `แถวที่ ${idx + 2}`;
      const normTable = normalizeTableNo(tableNo);
      let recId =
        String(r.id ?? '').trim() || `${cat.id}-row-${idx + 2}-${normTable}`;
      if (seenRecIds.has(recId)) {
        recId = `${recId}-${idx}`;
      }
      seenRecIds.add(recId);

      const parsedAmount = parseTransferAmount(
        r.transferAmount !== undefined ? r.transferAmount : r.rawTransferAmount
      );
      const isPaid =
        typeof r.isPaid === 'boolean'
          ? r.isPaid
          : evaluatePaidStatus(r.rawPaidStatus);
      const isCheckedIn =
        typeof r.isCheckedIn === 'boolean'
          ? r.isCheckedIn
          : evaluateCheckedInStatus(r.isCheckedIn);
      const isTicketCollected =
        typeof r.isTicketCollected === 'boolean'
          ? r.isTicketCollected
          : evaluateTicketCollectedStatus(r.isTicketCollected);
      const originalRawPaidStatus = String(r.rawPaidStatus ?? '').trim();
      const paymentMethod = parsePaymentMethod(r.paymentMethod);

      const baseRecord: SeatRecord = {
        id: recId,
        concertId,
        rowNumber: Number.isFinite(Number(r.rowNumber))
          ? Math.max(1, Math.floor(Number(r.rowNumber)))
          : idx + 2,
        categoryId: cat.id,
        categoryName: cat.name,
        sheetName: String(rawCatRes?.sheetName ?? '').trim() || cat.sheetName,
        tableNumber: tableNo,
        normalizedTableNumber: normTable,
        compactTableNumber: compactTableNo(tableNo),
        fullName: String(r.fullName ?? '').trim(),
        phone: String(r.phone ?? '').trim(),
        transferAmount: parsedAmount,
        rawTransferAmount: parsedAmount > 0 ? String(parsedAmount) : '',
        transferDate: String(r.transferDate ?? '').trim(),
        paymentMethod,
        slipUrl: sanitizeSafeUrl(String(r.slipUrl ?? '')),
        slipFileId: typeof r.slipFileId === 'string' && r.slipFileId.trim() ? r.slipFileId.trim() : undefined,
        slipUrl2: sanitizeSafeUrl(String(r.slipUrl2 ?? '')),
        slipFileId2: typeof r.slipFileId2 === 'string' && r.slipFileId2.trim() ? r.slipFileId2.trim() : undefined,
        rawPaidStatus: originalRawPaidStatus || (isPaid ? 'TRUE' : 'FALSE'),
        isPaid,
        isBooked: Boolean(r.isBooked),
        isCheckedIn,
        checkedInAt: String(r.checkedInAt ?? '').trim(),
        isTicketCollected,
        ticketCollectedAt: String(r.ticketCollectedAt ?? '').trim(),
        note: String(r.note ?? '').trim(),
        barcodeCode: normalize16DigitCodeInput(String(r.barcodeCode ?? '')) || undefined,
      };

      cleanRecords.push(buildUpdatedSeatRecord(baseRecord, { concertId, paymentMethod }));
    }

    return {
      categoryId: cat.id,
      categoryName: cat.name,
      sheetName: String(rawCatRes?.sheetName ?? '').trim() || cat.sheetName,
      foundSheet: rawCatRes ? rawCatRes.foundSheet !== false : true,
      columnMap:
        rawCatRes?.columnMap && typeof rawCatRes.columnMap === 'object'
          ? (rawCatRes.columnMap as SheetColumnMap)
          : defaultColMap,
      records: cleanRecords,
      error: typeof rawCatRes?.error === 'string' ? rawCatRes.error : undefined,
    };
  });

  // 3. Validate & sanitize expenses
  const rawExpenses = Array.isArray(obj.expenses) ? obj.expenses : [];
  const seenExpenseIds = new Set<string>();
  const sanitizedExpenses: ExpenseRecord[] = [];

  for (let idx = 0; idx < rawExpenses.length; idx++) {
    const item = rawExpenses[idx];
    if (!item || typeof item !== 'object') continue;
    const e = item as Record<string, unknown>;
    const title = String(e.title ?? '').trim();
    const amount = Math.max(0, parseTransferAmount(e.amount));
    if (!title && amount <= 0) continue;

    let expId = String(e.id ?? '').trim() || `exp-restored-${Date.now()}-${idx}`;
    if (seenExpenseIds.has(expId)) {
      expId = `${expId}-${idx}`;
    }
    seenExpenseIds.add(expId);

    const rawCatId = String(e.category ?? '').trim() as ExpenseCategoryId;
    const resolvedCat = VALID_EXPENSE_CATEGORY_IDS.has(rawCatId)
      ? { id: rawCatId, label: getExpenseCategoryLabel(rawCatId) }
      : matchExpenseCategoryByText(String(e.categoryLabel ?? rawCatId));

    sanitizedExpenses.push({
      id: expId,
      concertId,
      expenseDate: String(e.expenseDate ?? '').trim() || new Date().toLocaleDateString('th-TH'),
      title: title || `รายการค่าใช้จ่ายที่ ${idx + 1}`,
      category: resolvedCat.id,
      categoryLabel: String(e.categoryLabel ?? '').trim() || resolvedCat.label,
      amount,
      payeeOrNote: String(e.payeeOrNote ?? '').trim(),
      receiptUrl: sanitizeSafeUrl(String(e.receiptUrl ?? '')),
      receiptFileId:
        typeof e.receiptFileId === 'string' && e.receiptFileId.trim()
          ? e.receiptFileId.trim()
          : undefined,
      createdAt:
        typeof e.createdAt === 'string' && e.createdAt.trim()
          ? e.createdAt
          : new Date().toISOString(),
    });
  }

  // 4. Validate & sanitize additional incomes (backward compatible: defaults to [])
  const rawIncomes = Array.isArray(obj.incomes) ? obj.incomes : [];
  const seenIncomeIds = new Set<string>();
  const sanitizedIncomes: IncomeRecord[] = [];

  for (let idx = 0; idx < rawIncomes.length; idx++) {
    const item = rawIncomes[idx];
    if (!item || typeof item !== 'object') continue;
    const inc = item as Record<string, unknown>;
    const title = String(inc.title ?? '').trim();
    const amount = Math.max(0, parseTransferAmount(inc.amount));
    if (!title && amount <= 0) continue;

    let incId = String(inc.id ?? '').trim() || `inc-restored-${Date.now()}-${idx}`;
    if (seenIncomeIds.has(incId)) {
      incId = `${incId}-${idx}`;
    }
    seenIncomeIds.add(incId);

    const rawCatId = String(inc.category ?? '').trim() as IncomeCategoryId;
    const resolvedCat = VALID_INCOME_CATEGORY_IDS.has(rawCatId)
      ? { id: rawCatId, label: getIncomeCategoryLabel(rawCatId) }
      : matchIncomeCategoryByText(String(inc.categoryLabel ?? rawCatId));

    sanitizedIncomes.push({
      id: incId,
      concertId,
      incomeDate: String(inc.incomeDate ?? '').trim() || new Date().toLocaleDateString('th-TH'),
      title: title || `รายการรายรับที่ ${idx + 1}`,
      category: resolvedCat.id,
      categoryLabel: String(inc.categoryLabel ?? '').trim() || resolvedCat.label,
      amount,
      paymentMethod: parsePaymentMethod(inc.paymentMethod),
      payerOrNote: String(inc.payerOrNote ?? '').trim(),
      receiptUrl: sanitizeSafeUrl(String(inc.receiptUrl ?? '')),
      receiptFileId:
        typeof inc.receiptFileId === 'string' && inc.receiptFileId.trim()
          ? inc.receiptFileId.trim()
          : undefined,
      createdAt:
        typeof inc.createdAt === 'string' && inc.createdAt.trim()
          ? inc.createdAt
          : new Date().toISOString(),
    });
  }

  // 5. Validate & sanitize standalone Walk-in Ticket Sales (backward compatible: defaults to [])
  const rawWalkIns = Array.isArray(obj.walkInSales) ? obj.walkInSales : [];
  const seenWalkInIds = new Set<string>();
  const sanitizedWalkInSales: WalkInSaleRecord[] = [];

  for (let idx = 0; idx < rawWalkIns.length; idx++) {
    const item = rawWalkIns[idx];
    if (!item || typeof item !== 'object') continue;
    const w = item as Record<string, unknown>;
    const qty = Math.max(1, Math.floor(parseTransferAmount(w.quantity) || 1));
    const unitPrice = Math.max(0, parseTransferAmount(w.unitPrice));
    const totalAmount = Math.max(0, parseTransferAmount(w.totalAmount));
    const note = String(w.customerNote ?? '').trim();
    if (totalAmount <= 0 && unitPrice <= 0 && !note) continue;

    let wId = String(w.id ?? '').trim() || `walkin-restored-${Date.now()}-${idx}`;
    if (seenWalkInIds.has(wId)) {
      wId = `${wId}-${idx}`;
    }
    seenWalkInIds.add(wId);

    const finalTotal =
      totalAmount > 0 ? totalAmount : Math.round(unitPrice * qty * 100) / 100;
    const finalUnit =
      unitPrice > 0 ? unitPrice : qty > 0 ? Math.round((finalTotal / qty) * 100) / 100 : 0;

    const saleDateClean = String(w.saleDate ?? '').trim() || getTodayThaiDateString();
    const createdAtClean =
      typeof w.createdAt === 'string' && w.createdAt.trim()
        ? w.createdAt
        : new Date().toISOString();
    const existingWalkInBarcode = normalize16DigitCodeInput(String(w.barcodeCode ?? ''));

    sanitizedWalkInSales.push({
      id: wId,
      concertId,
      quantity: qty,
      unitPrice: finalUnit,
      totalAmount: finalTotal,
      pricingMode: w.pricingMode === 'total' ? 'total' : 'unit',
      paymentMethod: parsePaymentMethod(w.paymentMethod),
      saleDate: saleDateClean,
      saleTime: String(w.saleTime ?? '').trim(),
      slipUrl: sanitizeSafeUrl(String(w.slipUrl ?? '')),
      slipFileId:
        typeof w.slipFileId === 'string' && w.slipFileId.trim()
          ? w.slipFileId.trim()
          : undefined,
      customerNote: note,
      barcodeCode:
        existingWalkInBarcode ||
        generate16DigitTicketCode({
          dateStr: saleDateClean || createdAtClean,
          isWalkIn: true,
          sequenceNumber: idx + 1,
        }),
      isCheckedIn: Boolean(w.isCheckedIn),
      checkedInAt: String(w.checkedInAt ?? '').trim(),
      createdAt: createdAtClean,
    });
  }

  const availableSheets = Array.isArray(obj.availableSheets)
    ? obj.availableSheets.map((s) => String(s ?? '').trim()).filter(Boolean)
    : finalCategories.map((c) => c.sheetName);

  const spreadsheetTitle =
    String(obj.spreadsheetTitle ?? '').trim() || 'ข้อมูลระบบจองโต๊ะ VIP & Standard';

  return {
    categories: finalCategories,
    categoryResults: sanitizedCategoryResults,
    expenses: sanitizedExpenses,
    incomes: sanitizedIncomes,
    walkInSales: sanitizedWalkInSales,
    spreadsheetTitle,
    availableSheets,
  };
}

/**
 * Strictly validates and sanitizes a JSON backup payload loaded from Google Drive
 * (both new multi-concert backups and legacy single-event backups)
 * so malformed, partial, or empty fields never crash the UI.
 */
export function validateAndHydrateCloudState(
  raw: unknown,
  fallbackCategories: CategoryConfig[] = FALLBACK_DEFAULT_CATEGORIES
): CloudSystemState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(
      'รูปแบบไฟล์สำรอง JSON ไม่ถูกต้อง (ข้อมูลต้องเป็นออบเจ็กต์ JSON ของระบบจองโต๊ะ)'
    );
  }

  const obj = raw as Record<string, unknown>;
  const hasConcerts = Array.isArray(obj.concerts) && obj.concerts.length > 0;
  const hasCategoryResults = Array.isArray(obj.categoryResults);
  const hasCategories = Array.isArray(obj.categories);
  const hasExpenses = Array.isArray(obj.expenses);
  const hasIncomes = Array.isArray(obj.incomes);
  const hasWalkInSales = Array.isArray(obj.walkInSales);

  if (!hasConcerts && !hasCategoryResults && !hasCategories && !hasExpenses && !hasIncomes && !hasWalkInSales) {
    throw new Error(
      'ไฟล์ JSON นี้ไม่ตรงกับโครงสร้างข้อมูลของระบบจองโต๊ะ (ไม่พบ concerts, categoryResults, categories, expenses, incomes หรือ walkInSales)'
    );
  }

  const updatedAt =
    typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
      ? obj.updatedAt
      : new Date().toISOString();

  // Multi-concert payload
  if (hasConcerts) {
    const rawConcerts = obj.concerts as unknown[];
    const seenConcertIds = new Set<string>();
    const hydratedConcerts: ConcertEvent[] = [];

    for (let i = 0; i < rawConcerts.length; i++) {
      const cItem = rawConcerts[i];
      if (!cItem || typeof cItem !== 'object') continue;
      const cObj = cItem as Record<string, unknown>;
      let cId = String(cObj.id ?? '').trim() || (i === 0 ? DEFAULT_CONCERT_ID : `concert-${i + 1}`);
      if (seenConcertIds.has(cId)) {
        cId = `${cId}-${i}`;
      }
      seenConcertIds.add(cId);

      const sanitized = sanitizeSingleConcertData(cObj, fallbackCategories, cId);
      const parsedDefaultPrice = parseTransferAmount(cObj.defaultPrice);

      hydratedConcerts.push({
        id: cId,
        name: String(cObj.name ?? '').trim() || sanitized.spreadsheetTitle || `งานคอนเสิร์ต ${i + 1}`,
        eventDate: String(cObj.eventDate ?? '').trim() || '',
        notes: String(cObj.notes ?? '').trim(),
        defaultPrice: parsedDefaultPrice > 0 ? parsedDefaultPrice : undefined,
        categories: sanitized.categories,
        categoryResults: sanitized.categoryResults,
        expenses: sanitized.expenses,
        incomes: sanitized.incomes,
        walkInSales: sanitized.walkInSales,
        spreadsheetId: String(cObj.spreadsheetId ?? '').trim() || 'template-import',
        spreadsheetTitle: sanitized.spreadsheetTitle,
        spreadsheetUrl:
          typeof cObj.spreadsheetUrl === 'string' && cObj.spreadsheetUrl.trim()
            ? cObj.spreadsheetUrl.trim()
            : undefined,
        availableSheets: sanitized.availableSheets,
        lastSyncedAt:
          typeof cObj.lastSyncedAt === 'string' && cObj.lastSyncedAt.trim()
            ? cObj.lastSyncedAt
            : updatedAt,
        createdAt:
          typeof cObj.createdAt === 'string' && cObj.createdAt.trim()
            ? cObj.createdAt
            : updatedAt,
      });
    }

    if (hydratedConcerts.length > 0) {
      const requestedActiveId = String(obj.activeConcertId ?? '').trim();
      const activeConcert =
        hydratedConcerts.find((c) => c.id === requestedActiveId) || hydratedConcerts[0];

      return {
        categories: activeConcert.categories,
        categoryResults: activeConcert.categoryResults,
        expenses: activeConcert.expenses,
        incomes: activeConcert.incomes,
        walkInSales: activeConcert.walkInSales,
        spreadsheetTitle: activeConcert.spreadsheetTitle,
        availableSheets: activeConcert.availableSheets,
        updatedAt,
        concerts: hydratedConcerts,
        activeConcertId: activeConcert.id,
      };
    }
  }

  // Legacy single-event backup -> migrate smoothly into DEFAULT_CONCERT_ID
  const single = sanitizeSingleConcertData(obj, fallbackCategories, DEFAULT_CONCERT_ID);
  const legacyConcert: ConcertEvent = {
    id: DEFAULT_CONCERT_ID,
    name:
      single.spreadsheetTitle && single.spreadsheetTitle !== 'ข้อมูลระบบจองโต๊ะ VIP & Standard'
        ? single.spreadsheetTitle
        : DEFAULT_CONCERT_NAME,
    eventDate: '',
    notes: '',
    categories: single.categories,
    categoryResults: single.categoryResults,
    expenses: single.expenses,
    incomes: single.incomes,
    walkInSales: single.walkInSales,
    spreadsheetId: 'template-import',
    spreadsheetTitle: single.spreadsheetTitle,
    availableSheets: single.availableSheets,
    lastSyncedAt: updatedAt,
    createdAt: updatedAt,
  };

  return {
    categories: single.categories,
    categoryResults: single.categoryResults,
    expenses: single.expenses,
    incomes: single.incomes,
    walkInSales: single.walkInSales,
    spreadsheetTitle: single.spreadsheetTitle,
    availableSheets: single.availableSheets,
    updatedAt,
    concerts: [legacyConcert],
    activeConcertId: legacyConcert.id,
  };
}

/**
 * Hydrates a CloudSystemState directly from an .xlsx workbook downloaded from Google Drive.
 */
export function buildCloudSystemStateFromExcelBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string,
  fallbackCategories: CategoryConfig[] = FALLBACK_DEFAULT_CATEGORIES
): CloudSystemState {
  const parsed = parseExcelWorkbookBuffer(buffer, fileName);
  if (!parsed.sheetNames.length) {
    throw new Error(`ไฟล์ Excel "${fileName}" ไม่มีแผ่นงานข้อมูล`);
  }

  const nonSeatSheetCheck = (name: string) => {
    const n = normalizeHeader(name);
    return (
      n.includes('รายรับ') ||
      n.includes('income') ||
      n.includes('รายจ่าย') ||
      n.includes('ค่าใช้จ่าย') ||
      n.includes('expense') ||
      n.includes('สรุปงบ') ||
      n.includes('summary') ||
      n.includes('walk-in') ||
      n.includes('walkin') ||
      n.includes('ขายบัตร')
    );
  };

  const seatSheets = parsed.sheetNames.filter((s) => !nonSeatSheetCheck(s));
  const usedSheets = new Set<string>();
  const targetCategories: CategoryConfig[] = [];
  const payloads: TemplateSheetPayload[] = [];

  for (const cat of fallbackCategories) {
    const desired = normalizeHeader(cat.sheetName || cat.name);
    const matched =
      seatSheets.find(
        (s) => !usedSheets.has(s) && normalizeHeader(s) === desired
      ) ||
      seatSheets.find(
        (s) =>
          !usedSheets.has(s) &&
          (normalizeHeader(s).includes(desired) ||
            desired.includes(normalizeHeader(s)))
      );

    if (matched && parsed.sheets[matched]) {
      usedSheets.add(matched);
      targetCategories.push({ ...cat, sheetName: matched });
      payloads.push({
        categoryId: cat.id,
        categoryName: cat.name,
        sheetName: matched,
        rows: parsed.sheets[matched].rows,
        formulaRows: parsed.sheets[matched].formulaRows,
        fileName,
      });
    }
  }

  // Include any additional seat sheets that were not in fallbackCategories
  const extraColors = ['#7C3AED', '#0891B2', '#0D9488', '#DB2777', '#4F46E5'];
  let extraIdx = 0;
  for (const sheetName of seatSheets) {
    if (usedSheets.has(sheetName)) continue;
    const sheetData = parsed.sheets[sheetName];
    if (!sheetData) continue;
    const newId = `cat-drive-${normalizeHeader(sheetName) || extraIdx}`;
    const colorHex = extraColors[extraIdx % extraColors.length];
    extraIdx++;
    targetCategories.push({
      id: newId,
      name: sheetName,
      sheetName,
      colorHex,
      isDefault: false,
    });
    payloads.push({
      categoryId: newId,
      categoryName: sheetName,
      sheetName,
      rows: sheetData.rows,
      formulaRows: sheetData.formulaRows,
      fileName,
    });
  }

  const finalCategories =
    targetCategories.length > 0 ? targetCategories : fallbackCategories;

  const batch = buildBatchReadResponseFromSheets(
    finalCategories,
    payloads,
    `กู้คืนจาก Google Drive (${fileName})`,
    parsed.sheetNames
  );
  const importedExpenses = parseExpensesFromWorkbook(parsed);
  const importedIncomes = parseIncomesFromWorkbook(parsed);
  const importedWalkInSales = parseWalkInSalesFromWorkbook(parsed);

  return validateAndHydrateCloudState(
    {
      categories: finalCategories,
      categoryResults: batch.categoryResults,
      expenses: importedExpenses,
      incomes: importedIncomes,
      walkInSales: importedWalkInSales,
      spreadsheetTitle: batch.spreadsheetTitle,
      availableSheets: batch.availableSheets,
      updatedAt: new Date().toISOString(),
    },
    finalCategories
  );
}


