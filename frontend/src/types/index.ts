export type UserRole = 'ADMIN' | 'SELLER';

export type PageKey =
  | 'dashboard'
  | 'pos'
  | 'sales_management'
  | 'sales'
  | 'products'
  | 'masters'
  | 'inventory'
  | 'purchases'
  | 'suppliers'
  | 'customers'
  | 'customer_ledger'
  | 'reports'
  | 'settings';

export type PrintFormat = 'THERMAL_58' | 'THERMAL_80' | 'A4';

export type PermissionCode =
  | 'USER_MANAGE'
  | 'SETTINGS_MANAGE'
  | 'PRODUCT_VIEW'
  | 'PRODUCT_MANAGE'
  | 'CUSTOMER_MANAGE'
  | 'SUPPLIER_MANAGE'
  | 'STOCK_VIEW'
  | 'STOCK_ADJUST'
  | 'STOCK_ADJUST_APPROVE'
  | 'PURCHASE_MANAGE'
  | 'SALE_CREATE'
  | 'SALE_VIEW'
  | 'SALE_DISCOUNT_APPROVE'
  | 'SALE_VOID'
  | 'RETURN_CREATE'
  | 'RETURN_APPROVE'
  | 'REPORT_VIEW'
  | 'REPORT_EXPORT'
  | 'AUDIT_VIEW';

export interface User {
  id: number;
  username: string;
  fullName: string;
  role: UserRole;
  roles: string[];
  permissions: string[];
  active: boolean;
  lastLoginAt?: string | null;
}

export interface ShopSettings {
  id: number;
  shop_name: string;
  address: string | null;
  phone: string | null;
  gstin: string | null;
  invoice_prefix: string;
  print_format: PrintFormat;
  logo_path?: string | null;
  bill_footer?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface StockLocation {
  id: number;
  code: string;
  name: string;
  active: boolean;
  created_at?: string;
}

export interface TaxRate {
  id: number;
  name: string;
  rate: number;
  active: boolean;
  created_at?: string;
}

export interface Category {
  id: number;
  name: string;
  parent_id: number | null;
  parent_name?: string | null;
  active: boolean;
  product_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface Brand {
  id: number;
  name: string;
  active: boolean;
  product_count?: number;
  created_at?: string;
}

export interface Unit {
  id: number;
  name: string;
  symbol: string;
  decimal_allowed: boolean;
  created_at?: string;
}

export interface ProductUnitConversion {
  id?: number;
  product_id?: number;
  unit_id: number;
  unit_name?: string;
  unit_symbol?: string;
  decimal_allowed?: boolean;
  conversion_factor: number;
}

export interface ProductLocationBalance {
  product_id: number;
  location_id: number;
  location_code?: string;
  location_name?: string;
  quantity_on_hand: number;
}

export interface Product {
  id: number;
  sku: string;
  barcode?: string | null;
  name: string;
  category_id: number | null;
  category_name?: string | null;
  brand_id: number | null;
  brand_name?: string | null;
  base_unit_id: number;
  unit_name?: string;
  unit_symbol?: string;
  decimal_allowed?: boolean;
  tax_rate_id: number | null;
  tax_name?: string | null;
  tax_rate: number;
  purchase_cost: number;
  sale_price: number;
  reorder_level: number;
  active: boolean;
  total_stock: number;
  locationBalances?: ProductLocationBalance[];
  conversions?: ProductUnitConversion[];
  created_at?: string;
  updated_at?: string;
}

export interface StockBalanceRow {
  product_id: number;
  location_id: number;
  quantity_on_hand: number;
  sku: string;
  barcode?: string | null;
  product_name: string;
  category_name?: string | null;
  brand_name?: string | null;
  unit_symbol?: string | null;
  purchase_cost: number;
  sale_price: number;
  reorder_level: number;
  location_code: string;
  location_name: string;
  cost_valuation: number;
  sale_valuation: number;
}

export interface StockMovement {
  id: number;
  product_id: number;
  location_id: number;
  movement_type: string;
  quantity_delta: number;
  reference_type: string;
  reference_id?: number | null;
  reason?: string | null;
  created_by: number;
  created_by_name?: string | null;
  created_at: string;
  product_name?: string;
  sku?: string;
  unit_symbol?: string;
  location_name?: string;
  location_code?: string;
}

export interface StockAdjustmentItem {
  id?: number;
  adjustment_id?: number;
  product_id: number;
  quantity_delta: number;
  sku?: string;
  product_name?: string;
  unit_symbol?: string;
}

export interface StockAdjustment {
  id: number;
  adjustment_no: string;
  reason: string;
  status: 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED' | 'POSTED';
  created_by: number;
  created_by_name?: string | null;
  approved_by?: number | null;
  approved_by_name?: string | null;
  created_at: string;
  updated_at: string;
  items: StockAdjustmentItem[];
}

export interface Customer {
  id: number;
  name: string;
  phone?: string | null;
  gstin?: string | null;
  address?: string | null;
  credit_limit: number;
  active: boolean;
  outstanding_balance: number;
  invoice_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface Supplier {
  id: number;
  name: string;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  address?: string | null;
  payment_terms?: string | null;
  active: boolean;
  total_purchases: number;
  total_returns: number;
  total_paid: number;
  outstanding_balance: number;
  created_at?: string;
  updated_at?: string;
}

export interface PurchaseInvoiceItem {
  id?: number;
  purchase_id?: number;
  product_id: number;
  sku?: string;
  product_name?: string;
  unit_symbol?: string;
  quantity: number;
  unit_cost: number;
  discount_amount: number;
  tax_amount: number;
  line_total: number;
}

export interface PurchaseInvoice {
  id: number;
  purchase_no: string;
  supplier_id: number;
  supplier_name?: string;
  supplier_invoice_no?: string | null;
  invoice_date: string;
  location_id: number;
  location_name?: string;
  total_amount: number;
  status: 'DRAFT' | 'POSTED' | 'CANCELLED';
  created_by: number;
  created_by_name?: string | null;
  created_at?: string;
  items: PurchaseInvoiceItem[];
}

export interface PurchaseReturnItem {
  id: number;
  return_id: number;
  product_id: number;
  sku?: string;
  product_name?: string;
  unit_symbol?: string;
  quantity: number;
  unit_cost: number;
}

export interface PurchaseReturn {
  id: number;
  return_no: string;
  supplier_id: number;
  purchase_id: number;
  purchase_no?: string;
  supplier_name?: string;
  total_amount: number;
  status: 'DRAFT' | 'POSTED';
  created_by: number;
  created_by_name?: string | null;
  created_at: string;
  items: PurchaseReturnItem[];
}

export interface SalesInvoiceItem {
  id: number;
  invoice_id: number;
  product_id: number;
  product_name_snapshot: string;
  sku_snapshot: string;
  unit_snapshot: string;
  quantity: number;
  unit_price: number;
  discount_amount: number;
  tax_rate_snapshot: number;
  line_total: number;
}

export interface SalesPayment {
  id: number;
  invoice_id: number;
  payment_mode: 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'CREDIT';
  amount: number;
  reference_no?: string | null;
  paid_at: string;
}

export interface SalesInvoice {
  id: number;
  invoice_no: string;
  customer_id: number | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_gstin?: string | null;
  invoice_date: string;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  grand_total: number;
  paid_amount: number;
  balance_due: number;
  status: 'COMPLETED' | 'PARTIALLY_RETURNED' | 'RETURNED' | 'CANCELLED';
  idempotency_key: string | null;
  created_by: number;
  created_by_name?: string | null;
  created_at?: string;
  updated_at?: string;
  items: SalesInvoiceItem[];
  payments: SalesPayment[];
}

export interface SalesReturnItem {
  id: number;
  return_id: number;
  invoice_item_id: number;
  product_id: number;
  product_name_snapshot?: string;
  sku_snapshot?: string;
  unit_snapshot?: string;
  quantity: number;
  refund_amount: number;
  resalable: boolean;
}

export interface SalesReturn {
  id: number;
  return_no: string;
  original_invoice_id: number;
  invoice_no?: string;
  reason?: string | null;
  total_amount: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  created_by: number;
  created_by_name?: string | null;
  created_at: string;
  items: SalesReturnItem[];
}

export interface AppNotification {
  id: string;
  type: 'info' | 'warning' | 'danger';
  title: string;
  detail: string;
  target: PageKey;
}

export interface InvoiceSequence {
  id: number;
  document_type: string;
  financial_year: string;
  last_number: number;
  updated_at?: string;
}

export interface UserAccountRow {
  id: number;
  username: string;
  full_name: string;
  active: boolean;
  last_login_at?: string | null;
  created_at?: string;
  updated_at?: string;
  role_id: number;
  role_code: UserRole;
  role_name: string;
}

export interface RoleDefinition {
  id: number;
  role_code: UserRole;
  role_name: string;
  description: string | null;
  permissions: string[];
}

export interface PermissionDefinition {
  id: number;
  permission_code: string;
  description: string | null;
}

export interface AuditLogRow {
  id: number;
  user_id: number | null;
  username?: string | null;
  full_name?: string | null;
  action: string;
  entity_type: string;
  entity_id?: number | null;
  details?: string | Record<string, unknown> | null;
  created_at: string;
}

export interface ImportJobRow {
  id: number;
  file_name: string;
  status: string;
  total_rows: number;
  success_rows: number;
  error_rows: number;
  created_by: number;
  created_by_name?: string | null;
  created_by_username?: string | null;
  created_at: string;
  updated_at?: string;
}

export type CustomerLedgerEntryType = 'SALE' | 'PAYMENT' | 'RETURN' | 'ADJUSTMENT';

export interface CustomerLedgerSummaryRow extends Customer {
  customer_code: string;
  total_purchases: number;
  total_payments: number;
  total_returns: number;
  last_transaction_date?: string | null;
  balance_status: 'DUE_PENDING' | 'SETTLED';
}

export interface CustomerLedgerSummaryTotals {
  customerCount: number;
  customersWithDue: number;
  settledCustomers: number;
  totalPurchases: number;
  totalPayments: number;
  totalReturns: number;
  totalOutstanding: number;
}

export interface CustomerLedgerSummaryResponse {
  customers: CustomerLedgerSummaryRow[];
  totals: CustomerLedgerSummaryTotals;
}

export interface CustomerLedgerEntry {
  id: string;
  type: CustomerLedgerEntryType;
  date: string | null;
  transactionId: string;
  invoiceId: number | null;
  invoiceNo: string | null;
  invoiceStatus?: string | null;
  paymentId?: number | null;
  paymentMode?: string | null;
  referenceNo?: string | null;
  returnId?: number | null;
  description: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface CustomerLedgerStatementSummary {
  openingBalance: number;
  totalDebit: number;
  totalCredit: number;
  periodClosingBalance: number;
  currentOutstandingBalance: number;
  hasPendingBalance: boolean;
  balanceStatus: 'DUE_PENDING' | 'SETTLED';
  lastTransactionDate?: string | null;
  totalPurchases: number;
  totalPayments: number;
  totalReturns: number;
  pendingReturnsCount: number;
  pendingReturnsAmount: number;
  totalTimelineEntries: number;
}

export interface CustomerLedgerPagination {
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface CustomerLedgerStatementResponse {
  customer: Customer & { customer_code: string };
  summary: CustomerLedgerStatementSummary;
  entries: CustomerLedgerEntry[];
  pagination: CustomerLedgerPagination;
  appliedFilters: {
    from: string;
    to: string;
    type: string;
    invoiceNo: string;
    paymentRef: string;
    sortDir: 'asc' | 'desc';
  };
}
