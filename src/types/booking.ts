export type PaymentMethod = 'transfer' | 'cash';

export interface CategoryConfig {
  id: string;
  name: string;
  sheetName: string;
  colorHex: string;
  isDefault?: boolean;
}

export interface SheetColumnMap {
  tableNumberIdx: number;
  fullNameIdx: number;
  phoneIdx: number;
  transferAmountIdx: number;
  transferDateIdx: number;
  slipUrlIdx: number;
  paidStatusIdx: number;
  checkedInStatusIdx?: number;
  checkedInAtIdx?: number;
  ticketStatusIdx?: number;
  ticketCollectedAtIdx?: number;
  noteIdx?: number;
  slipUrl2Idx?: number;
  paymentMethodIdx?: number;
  barcodeCodeIdx?: number;
  headers: string[];
  matchedByHeader: boolean;
}

export interface SeatRecord {
  id: string;
  concertId?: string;
  rowNumber: number;
  categoryId: string;
  categoryName: string;
  sheetName: string;
  tableNumber: string;
  normalizedTableNumber: string;
  compactTableNumber: string;
  fullName: string;
  phone: string;
  transferAmount: number;
  rawTransferAmount: string;
  transferDate: string;
  paymentMethod?: PaymentMethod;
  slipUrl: string;
  slipFileId?: string;
  slipUrl2?: string;
  slipFileId2?: string;
  rawPaidStatus: string;
  isPaid: boolean;
  isBooked: boolean;
  isCheckedIn?: boolean;
  checkedInAt?: string;
  isTicketCollected?: boolean;
  ticketCollectedAt?: string;
  note?: string;
  barcodeCode?: string;
}

export interface CategorySheetResult {
  categoryId: string;
  categoryName: string;
  sheetName: string;
  foundSheet: boolean;
  columnMap: SheetColumnMap | null;
  records: SeatRecord[];
  error?: string;
}

export interface SpreadsheetFileItem {
  id: string;
  name: string;
  modifiedTime?: string;
  webViewLink?: string;
  shared?: boolean;
  owners?: Array<{
    displayName?: string;
    emailAddress?: string;
  }>;
}

export type DriveFilterMode = 'sharedWithMe' | 'all';

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl?: string;
  sheets: Array<{
    sheetId: number;
    title: string;
    rowCount?: number;
    columnCount?: number;
  }>;
}

export interface CategorySummaryStats {
  categoryId: string;
  categoryName: string;
  sheetName: string;
  colorHex: string;
  foundSheet: boolean;
  totalSeats: number;
  bookedSeats: number;
  unbookedSeats: number;
  paidSeats: number;
  unpaidSeats: number;
  checkedInSeats: number;
  uncheckedInSeats: number;
  ticketCollectedSeats: number;
  unticketedSeats: number;
  totalTransferAmount: number;
  cashAmount: number;
  transferMethodAmount: number;
  paidCashAmount: number;
  paidTransferAmount: number;
  cashSeats: number;
  transferSeats: number;
}

export interface OverallDashboardStats {
  totalSeats: number;
  totalVipSeats: number;
  totalStandardSeats: number;
  bookedSeats: number;
  unbookedSeats: number;
  paidSeats: number;
  unpaidSeats: number;
  checkedInSeats: number;
  uncheckedInSeats: number;
  ticketCollectedSeats: number;
  unticketedSeats: number;
  totalTransferAmount: number;
  vipTransferAmount: number;
  standardTransferAmount: number;
  cashAmount: number;
  transferMethodAmount: number;
  paidCashAmount: number;
  paidTransferAmount: number;
  cashSeats: number;
  transferSeats: number;
  byCategory: CategorySummaryStats[];
}

export type ExpenseCategoryId =
  | 'venue'
  | 'food'
  | 'equipment'
  | 'staff'
  | 'marketing'
  | 'other';

export interface ExpenseRecord {
  id: string;
  concertId?: string;
  title: string;
  category: ExpenseCategoryId;
  categoryLabel: string;
  amount: number;
  expenseDate: string;
  payeeOrNote: string;
  receiptUrl: string;
  receiptFileId?: string;
  createdAt: string;
}

export type IncomeCategoryId =
  | 'sponsor'
  | 'ticket_walkin'
  | 'food_drink'
  | 'merchandise'
  | 'donation'
  | 'other_income';

export interface IncomeRecord {
  id: string;
  concertId?: string;
  title: string;
  category: IncomeCategoryId;
  categoryLabel: string;
  amount: number;
  paymentMethod: PaymentMethod;
  incomeDate: string;
  payerOrNote: string;
  receiptUrl: string;
  receiptFileId?: string;
  createdAt: string;
}

export interface WalkInSaleRecord {
  id: string;
  concertId?: string;
  quantity: number;
  unitPrice: number;
  totalAmount: number;
  pricingMode: 'unit' | 'total';
  paymentMethod: PaymentMethod;
  saleDate: string;
  saleTime?: string;
  slipUrl: string;
  slipFileId?: string;
  customerNote: string;
  barcodeCode?: string;
  isCheckedIn?: boolean;
  checkedInAt?: string;
  createdAt: string;
}

export interface ConcertEvent {
  id: string;
  name: string;
  eventDate: string;
  notes?: string;
  defaultPrice?: number;
  categories: CategoryConfig[];
  categoryResults: CategorySheetResult[];
  expenses: ExpenseRecord[];
  incomes: IncomeRecord[];
  walkInSales: WalkInSaleRecord[];
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl?: string;
  availableSheets: string[];
  lastSyncedAt: string | null;
  createdAt: string;
}

export type ActiveTab = 'lookup' | 'dashboard' | 'seatmap' | 'walkin' | 'backoffice';
