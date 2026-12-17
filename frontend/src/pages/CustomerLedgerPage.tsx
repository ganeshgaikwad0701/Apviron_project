import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Eye,
  FileText,
  FilterX,
  Phone,
  Printer,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import type {
  CustomerLedgerEntry,
  CustomerLedgerEntryType,
  CustomerLedgerStatementResponse,
  CustomerLedgerSummaryResponse,
  CustomerLedgerSummaryRow,
  SalesInvoice,
} from '../types';
import { formatCurrency, formatDate, formatDateTime } from '../utils/format';
import { StatusBadge } from '../components/Common/StatusBadge';
import { Modal } from '../components/Common/Modal';
import { PrintInvoiceModal } from '../components/Common/PrintInvoiceModal';
import { SOHAN_LOGO_SRC, resolveDisplayShopName } from '../components/Common/SohanLogo';
import { exportCustomerLedgerPdf } from '../utils/ledgerPdf';

type DirectoryDueFilter = 'ALL' | 'DUE' | 'SETTLED';

const ENTRY_TYPE_STYLES: Record<CustomerLedgerEntryType, string> = {
  SALE: 'bg-[#F1F5F9] text-[#172B4D] border-[#CBD5E1]',
  PAYMENT: 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]',
  RETURN: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]',
  ADJUSTMENT: 'bg-[#F0FDFA] text-[#0F766E] border-[#99F6E4]',
};

function formatSignedCurrency(value: number | string | null | undefined): string {
  const num = Number(value || 0);
  if (num < -0.005) {
    return `-${formatCurrency(Math.abs(num))}`;
  }
  return formatCurrency(num);
}

export function CustomerLedgerPage() {
  const { shop, toast } = useApp();

  // Directory State
  const [directorySearch, setDirectorySearch] = useState('');
  const [dueFilter, setDueFilter] = useState<DirectoryDueFilter>('ALL');
  const [directoryLoading, setDirectoryLoading] = useState(true);
  const [summaryData, setSummaryData] = useState<CustomerLedgerSummaryResponse>({
    customers: [],
    totals: {
      customerCount: 0,
      customersWithDue: 0,
      settledCustomers: 0,
      totalPurchases: 0,
      totalPayments: 0,
      totalReturns: 0,
      totalOutstanding: 0,
    },
  });

  // Selected Customer Statement State
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const [statementLoading, setStatementLoading] = useState(false);
  const [statement, setStatement] = useState<CustomerLedgerStatementResponse | null>(null);

  // Filters & Pagination
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [txnType, setTxnType] = useState<'ALL' | CustomerLedgerEntryType>('ALL');
  const [invoiceQuery, setInvoiceQuery] = useState('');
  const [paymentRefQuery, setPaymentRefQuery] = useState('');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(15);

  // Actions / Modals
  const [exportingPdf, setExportingPdf] = useState(false);
  const [printInvoiceTarget, setPrintInvoiceTarget] = useState<SalesInvoice | null>(null);
  const [loadingInvoiceId, setLoadingInvoiceId] = useState<number | null>(null);
  const [paymentDetailTarget, setPaymentDetailTarget] = useState<{
    entry: CustomerLedgerEntry;
    invoice: SalesInvoice | null;
  } | null>(null);

  const loadDirectory = useCallback(async () => {
    setDirectoryLoading(true);
    try {
      const q = directorySearch.trim()
        ? `?search=${encodeURIComponent(directorySearch.trim())}`
        : '';
      const res = await apiFetch<CustomerLedgerSummaryResponse>(`/api/customers/ledger-summary${q}`);
      setSummaryData(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load customer ledger summary', 'error');
    } finally {
      setDirectoryLoading(false);
    }
  }, [directorySearch, toast]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const buildStatementQueryParams = useCallback(
    (overrides?: { page?: number; size?: number; sortDir?: 'asc' | 'desc' }) => {
      const params = new URLSearchParams();
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      if (txnType !== 'ALL') params.set('type', txnType);
      if (invoiceQuery.trim()) params.set('invoiceNo', invoiceQuery.trim());
      if (paymentRefQuery.trim()) params.set('paymentRef', paymentRefQuery.trim());
      params.set('sortDir', overrides?.sortDir ?? sortDir);
      params.set('page', String(overrides?.page ?? page));
      params.set('size', String(overrides?.size ?? pageSize));
      return params.toString();
    },
    [fromDate, toDate, txnType, invoiceQuery, paymentRefQuery, sortDir, page, pageSize]
  );

  const loadStatement = useCallback(async () => {
    if (!selectedCustomerId) return;
    if (fromDate && toDate && fromDate > toDate) {
      toast('From date cannot be after To date', 'error');
      return;
    }
    setStatementLoading(true);
    try {
      const qs = buildStatementQueryParams();
      const res = await apiFetch<CustomerLedgerStatementResponse>(
        `/api/customers/${selectedCustomerId}/ledger/entries?${qs}`
      );
      setStatement(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load customer ledger entries', 'error');
    } finally {
      setStatementLoading(false);
    }
  }, [selectedCustomerId, fromDate, toDate, buildStatementQueryParams, toast]);

  useEffect(() => {
    if (selectedCustomerId) {
      void loadStatement();
    }
  }, [selectedCustomerId, loadStatement]);

  const openCustomerLedger = (customerId: number) => {
    setPage(0);
    setSelectedCustomerId(customerId);
  };

  const clearStatementFilters = () => {
    setFromDate('');
    setToDate('');
    setTxnType('ALL');
    setInvoiceQuery('');
    setPaymentRefQuery('');
    setPage(0);
  };

  const hasActiveFilters = Boolean(
    fromDate || toDate || txnType !== 'ALL' || invoiceQuery.trim() || paymentRefQuery.trim()
  );

  const handleOpenInvoice = async (invoiceId: number | null) => {
    if (!invoiceId) return;
    setLoadingInvoiceId(invoiceId);
    try {
      const res = await apiFetch<{ sale: SalesInvoice }>(`/api/sales/${invoiceId}`);
      setPrintInvoiceTarget(res.sale);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load sales invoice details', 'error');
    } finally {
      setLoadingInvoiceId(null);
    }
  };

  const handleOpenPaymentDetails = async (entry: CustomerLedgerEntry) => {
    if (!entry.invoiceId) {
      setPaymentDetailTarget({ entry, invoice: null });
      return;
    }
    setLoadingInvoiceId(entry.invoiceId);
    try {
      const res = await apiFetch<{ sale: SalesInvoice }>(`/api/sales/${entry.invoiceId}`);
      setPaymentDetailTarget({ entry, invoice: res.sale });
    } catch {
      setPaymentDetailTarget({ entry, invoice: null });
    } finally {
      setLoadingInvoiceId(null);
    }
  };

  const handleExportPdf = async () => {
    if (!selectedCustomerId || !statement) return;
    setExportingPdf(true);
    try {
      // Export full filtered statement in chronological order (Opening Balance -> Closing Balance)
      const qs = buildStatementQueryParams({ page: 0, size: 1000, sortDir: 'asc' });
      const fullRes = await apiFetch<CustomerLedgerStatementResponse>(
        `/api/customers/${selectedCustomerId}/ledger/entries?${qs}`
      );
      const outcome = await exportCustomerLedgerPdf({
        customer: fullRes.customer,
        summary: fullRes.summary,
        entries: fullRes.entries,
        shop,
        filters: {
          from: fromDate,
          to: toDate,
          type: txnType,
          invoiceNo: invoiceQuery,
          paymentRef: paymentRefQuery,
        },
      });
      if (outcome.canceled) return;
      if (outcome.mode === 'electron' && outcome.filePath) {
        const targetPath = outcome.filePath;
        toast(`Exported Ledger PDF: ${outcome.fileName}`, 'success', {
          label: 'Open PDF',
          onClick: () => {
            void window.electronAPI?.openBillPdf?.(targetPath);
          },
        });
      } else {
        toast(`Downloaded ${outcome.fileName}`, 'success');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to export customer ledger PDF', 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrintLedger = () => {
    setTimeout(() => window.print(), 80);
  };

  const filteredDirectoryCustomers: CustomerLedgerSummaryRow[] = summaryData.customers.filter((c) => {
    if (dueFilter === 'DUE') return c.balance_status === 'DUE_PENDING';
    if (dueFilter === 'SETTLED') return c.balance_status === 'SETTLED';
    return true;
  });

  const displayShopName = resolveDisplayShopName(shop.shop_name);

  // =========================================================================
  // VIEW 2: INDIVIDUAL CUSTOMER LEDGER STATEMENT
  // =========================================================================
  if (selectedCustomerId && statement) {
    const { customer, summary, entries, pagination } = statement;
    const isDuePending = summary.hasPendingBalance;
    const periodLabel =
      fromDate && toDate
        ? `${formatDate(fromDate)} to ${formatDate(toDate)}`
        : fromDate
        ? `From ${formatDate(fromDate)}`
        : toDate
        ? `Up to ${formatDate(toDate)}`
        : 'All Historical Transactions';

    const startItem = pagination.totalElements === 0 ? 0 : pagination.page * pagination.size + 1;
    const endItem = Math.min(pagination.totalElements, (pagination.page + 1) * pagination.size);

    return (
      <div className="space-y-5">
        {/* Screen Action & Navigation Header */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSelectedCustomerId(null);
                setStatement(null);
                void loadDirectory();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] text-[#1E293B] rounded-lg"
            >
              <ArrowLeft className="w-4 h-4" />
              All Customers
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-[#172B4D]">{customer.name}</h1>
                <span className="px-2 py-0.5 rounded bg-[#F1F5F9] border border-[#CBD5E1] text-[11px] font-mono font-semibold text-[#334E68]">
                  {customer.customer_code}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                    isDuePending
                      ? 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]'
                      : 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                  }`}
                >
                  {isDuePending ? <Clock className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                  {isDuePending ? 'Outstanding Due Pending' : 'No Pending Balance'}
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-0.5">
                Mobile: {customer.phone || '—'}
                {customer.gstin ? ` · GSTIN: ${customer.gstin}` : ''}
                {customer.credit_limit > 0 ? ` · Credit Limit: ${formatCurrency(customer.credit_limit)}` : ' · Credit Limit: Unlimited'}
                {customer.address ? ` · ${customer.address}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedCustomerId}
              onChange={(e) => {
                const nextId = Number(e.target.value);
                if (nextId > 0) openCustomerLedger(nextId);
              }}
              className="px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-lg text-[#1E293B]"
              aria-label="Switch customer ledger"
            >
              {summaryData.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.customer_code} — {c.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void loadStatement()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] text-[#334E68] rounded-lg"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${statementLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            <button
              type="button"
              onClick={handlePrintLedger}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#172B4D] hover:bg-[#334E68] text-white rounded-lg"
            >
              <Printer className="w-4 h-4" />
              Print Ledger
            </button>

            <button
              type="button"
              disabled={exportingPdf}
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white rounded-lg"
            >
              <Download className="w-4 h-4" />
              {exportingPdf ? 'Exporting PDF...' : 'Export PDF'}
            </button>
          </div>
        </div>

        {/* Filters & Search Bar (no-print) */}
        <div className="no-print bg-white rounded-xl border border-[#E2E8F0] p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">From Date</label>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(0);
                }}
                className="w-full px-2.5 py-2 border border-[#CBD5E1] rounded-lg text-[#1E293B]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">To Date</label>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(0);
                }}
                className="w-full px-2.5 py-2 border border-[#CBD5E1] rounded-lg text-[#1E293B]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">Transaction Type</label>
              <select
                value={txnType}
                onChange={(e) => {
                  setTxnType(e.target.value as 'ALL' | CustomerLedgerEntryType);
                  setPage(0);
                }}
                className="w-full px-2.5 py-2 border border-[#CBD5E1] rounded-lg bg-white text-[#1E293B]"
              >
                <option value="ALL">All Transactions</option>
                <option value="SALE">Sales Invoices (Debit)</option>
                <option value="PAYMENT">Payments Received (Credit)</option>
                <option value="RETURN">Approved Returns (Credit)</option>
                <option value="ADJUSTMENT">Return / Void Adjustments</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">Invoice Number</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={invoiceQuery}
                  onChange={(e) => {
                    setInvoiceQuery(e.target.value);
                    setPage(0);
                  }}
                  placeholder="e.g. INV-0003"
                  className="w-full pl-8 pr-2.5 py-2 border border-[#CBD5E1] rounded-lg text-[#1E293B]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#64748B] mb-1">Payment Reference</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={paymentRefQuery}
                  onChange={(e) => {
                    setPaymentRefQuery(e.target.value);
                    setPage(0);
                  }}
                  placeholder="e.g. UPI-778, NEFT, CASH"
                  className="w-full pl-8 pr-2.5 py-2 border border-[#CBD5E1] rounded-lg text-[#1E293B]"
                />
              </div>
            </div>

            <div className="flex items-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
                  setPage(0);
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-2 border border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334E68] rounded-lg font-medium"
                title="Toggle chronological sort order"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                {sortDir === 'desc' ? 'Newest' : 'Oldest'}
              </button>
              <button
                type="button"
                disabled={!hasActiveFilters}
                onClick={clearStatementFilters}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-2 border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] disabled:opacity-40 text-[#64748B] rounded-lg font-medium"
                title="Clear all filters"
              >
                <FilterX className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>
          </div>
        </div>

        {/* Pending Returns Advisory (strictly informational; pending returns do not adjust accounting balance) */}
        {summary.pendingReturnsCount > 0 && (
          <div className="no-print px-4 py-2.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-xs text-[#92400E] flex items-center justify-between gap-2">
            <span>
              Note: This customer has <strong>{summary.pendingReturnsCount}</strong> pending sales return request(s) totaling{' '}
              <strong className="font-mono">{formatCurrency(summary.pendingReturnsAmount)}</strong> awaiting Admin approval. Ledger balances update only when returns are approved.
            </span>
          </div>
        )}

        {/* Printable Statement Container */}
        <div
          id={printInvoiceTarget ? undefined : 'printable-document'}
          className="space-y-4"
        >
          {/* Print-only Sohan Hardware Header */}
          <div className="hidden print:block bg-white border-b-2 border-[#0F766E] pb-4 mb-4">
            <div className="flex justify-between items-start gap-4">
              <div className="flex items-center gap-3">
                <img src={SOHAN_LOGO_SRC} alt={displayShopName} className="h-12 w-auto object-contain" />
                <div>
                  <h2 className="text-lg font-extrabold text-[#172B4D] uppercase">{displayShopName}</h2>
                  {shop.address && <p className="text-xs text-[#64748B]">{shop.address}</p>}
                  <p className="text-xs text-[#334E68]">
                    {shop.gstin ? `GSTIN: ${shop.gstin}` : ''}
                    {shop.gstin && shop.phone ? ' | ' : ''}
                    {shop.phone ? `Ph: ${shop.phone}` : ''}
                  </p>
                </div>
              </div>
              <div className="text-right text-xs">
                <div className="text-sm font-bold text-[#172B4D]">CUSTOMER ACCOUNT LEDGER</div>
                <div className="text-[#64748B]">Period: {periodLabel}</div>
                <div className="text-[#64748B]">Generated: {formatDateTime(new Date().toISOString())}</div>
              </div>
            </div>
            <div className="mt-3 pt-2 border-t border-[#E2E8F0] flex justify-between text-xs text-[#1E293B]">
              <div>
                <strong>{customer.name}</strong> ({customer.customer_code}) · Mobile: {customer.phone || '—'}
                {customer.gstin ? ` · GSTIN: ${customer.gstin}` : ''}
              </div>
              <div className="font-semibold">
                {isDuePending ? 'Status: Outstanding Due Pending' : 'Status: Settled / No Pending Balance'}
              </div>
            </div>
          </div>

          {/* 4 Ledger Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs">
              <div className="text-xs font-medium text-[#64748B]">Opening Balance</div>
              <div className="mt-1 text-xl font-bold font-mono text-[#172B4D]">
                {formatSignedCurrency(summary.openingBalance)}
              </div>
              <div className="mt-1 text-[11px] text-[#64748B]">
                {fromDate ? `Carried forward before ${formatDate(fromDate)}` : 'Account inception balance'}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs">
              <div className="text-xs font-medium text-[#64748B]">Total Debit</div>
              <div className="mt-1 text-xl font-bold font-mono text-[#172B4D]">
                {formatCurrency(summary.totalDebit)}
              </div>
              <div className="mt-1 text-[11px] text-[#64748B]">
                {hasActiveFilters ? 'Debits in filtered view' : `All-time billed: ${formatCurrency(summary.totalPurchases)}`}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs">
              <div className="text-xs font-medium text-[#64748B]">Total Credit</div>
              <div className="mt-1 text-xl font-bold font-mono text-[#15803D]">
                {formatCurrency(summary.totalCredit)}
              </div>
              <div className="mt-1 text-[11px] text-[#64748B]">
                {hasActiveFilters ? 'Credits in filtered view' : `Payments: ${formatCurrency(summary.totalPayments)}`}
              </div>
            </div>

            <div
              className={`rounded-xl border p-4 shadow-xs ${
                isDuePending
                  ? 'bg-[#FFFBEB] border-[#FDE68A]'
                  : 'bg-[#F0FDF4] border-[#BBF7D0]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#334E68]">Current Outstanding Balance</span>
                <span
                  className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                    isDuePending
                      ? 'bg-white text-[#D97706] border-[#FDE68A]'
                      : 'bg-white text-[#15803D] border-[#BBF7D0]'
                  }`}
                >
                  {isDuePending ? 'Due Pending' : 'No Pending Due'}
                </span>
              </div>
              <div
                className={`mt-1 text-xl font-extrabold font-mono ${
                  isDuePending ? 'text-[#D97706]' : 'text-[#15803D]'
                }`}
              >
                {formatCurrency(summary.currentOutstandingBalance)}
              </div>
              <div className="mt-1 text-[11px] text-[#64748B]">
                {hasActiveFilters
                  ? `Filtered closing: ${formatSignedCurrency(summary.periodClosingBalance)}`
                  : summary.lastTransactionDate
                  ? `Last txn: ${formatDate(summary.lastTransactionDate)}`
                  : 'No recorded transactions'}
              </div>
            </div>
          </div>

          {/* Ledger Transaction Table */}
          <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-x-auto shadow-xs">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#172B4D] text-white">
                  <th className="py-2.5 px-4 text-left font-semibold whitespace-nowrap">Date</th>
                  <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">Transaction ID</th>
                  <th className="py-2.5 px-3 text-left font-semibold">Description</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Debit</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Credit</th>
                  <th className="py-2.5 px-4 text-right font-semibold whitespace-nowrap">Balance</th>
                  <th className="no-print py-2.5 px-4 text-right font-semibold whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {statementLoading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[#64748B]">
                      Loading ledger entries...
                    </td>
                  </tr>
                ) : entries.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-[#64748B]">
                      <BookOpen className="w-8 h-8 mx-auto mb-2 opacity-40" />
                      No transactions match the current filters.
                    </td>
                  </tr>
                ) : (
                  entries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-4 whitespace-nowrap text-[#334E68]">
                        {formatDateTime(entry.date)}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#172B4D]">{entry.transactionId}</div>
                        <span
                          className={`inline-block mt-0.5 px-1.5 py-0.2 rounded text-[10px] font-semibold border ${
                            ENTRY_TYPE_STYLES[entry.type]
                          }`}
                        >
                          {entry.type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[#1E293B]">
                        <div>{entry.description}</div>
                        {entry.invoiceNo && entry.type !== 'SALE' && (
                          <div className="text-[11px] text-[#64748B] font-mono mt-0.5">
                            Ref Invoice: {entry.invoiceNo}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-medium text-[#172B4D] whitespace-nowrap">
                        {entry.debit > 0 ? formatCurrency(entry.debit) : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-medium text-[#15803D] whitespace-nowrap">
                        {entry.credit > 0 ? formatCurrency(entry.credit) : '—'}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-mono font-bold whitespace-nowrap ${
                          entry.balance > 0.005
                            ? 'text-[#D97706]'
                            : entry.balance < -0.005
                            ? 'text-[#0F766E]'
                            : 'text-[#15803D]'
                        }`}
                      >
                        {formatSignedCurrency(entry.balance)}
                      </td>
                      <td className="no-print py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                        {entry.type === 'PAYMENT' && (
                          <button
                            type="button"
                            disabled={loadingInvoiceId === entry.invoiceId}
                            onClick={() => void handleOpenPaymentDetails(entry)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] hover:bg-[#DCFCE7] text-[11px] font-medium"
                          >
                            <CreditCard className="w-3 h-3" />
                            Payment
                          </button>
                        )}
                        {entry.invoiceId && (
                          <button
                            type="button"
                            disabled={loadingInvoiceId === entry.invoiceId}
                            onClick={() => void handleOpenInvoice(entry.invoiceId)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#F1F5F9] border border-[#CBD5E1] text-[#172B4D] hover:bg-[#E2E8F0] text-[11px] font-medium"
                          >
                            <FileText className="w-3 h-3" />
                            Invoice
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot>
                <tr className="bg-[#F8FAFC] border-t-2 border-[#CBD5E1] font-semibold text-[#172B4D]">
                  <td colSpan={3} className="py-2.5 px-4 text-xs">
                    Filtered Totals &amp; Current Account Outstanding Balance
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(summary.totalDebit)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-[#15803D]">
                    {formatCurrency(summary.totalCredit)}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right font-mono font-bold ${
                      isDuePending ? 'text-[#D97706]' : 'text-[#15803D]'
                    }`}
                  >
                    {formatCurrency(summary.currentOutstandingBalance)}
                  </td>
                  <td className="no-print" />
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Print-only footer */}
          <div className="hidden print:flex justify-between text-[11px] text-[#64748B] pt-2 border-t border-dashed border-[#CBD5E1]">
            <span>{shop.bill_footer || 'Sohan Hardware — Official Customer Account Statement'}</span>
            <span>Closing Outstanding Balance: {formatCurrency(summary.currentOutstandingBalance)}</span>
          </div>
        </div>

        {/* Pagination Bar */}
        <div className="no-print bg-white rounded-xl border border-[#E2E8F0] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-[#64748B]">
          <div>
            Showing <strong className="text-[#1E293B]">{startItem}</strong>–
            <strong className="text-[#1E293B]">{endItem}</strong> of{' '}
            <strong className="text-[#1E293B]">{pagination.totalElements}</strong> transactions
          </div>

          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-1.5">
              <span>Rows:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(0);
                }}
                className="px-2 py-1 border border-[#CBD5E1] rounded bg-white text-[#1E293B]"
              >
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </label>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={pagination.page <= 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="px-3 py-1 rounded border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] disabled:opacity-40 text-[#1E293B] font-medium"
              >
                Previous
              </button>
              <span className="px-2 font-mono text-[#1E293B]">
                Page {pagination.page + 1} / {Math.max(1, pagination.totalPages)}
              </span>
              <button
                type="button"
                disabled={pagination.page + 1 >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] disabled:opacity-40 text-[#1E293B] font-medium"
              >
                Next
              </button>
            </div>
          </div>
        </div>

        {/* Related Sales Invoice Preview / Print / PDF Modal */}
        <PrintInvoiceModal
          sale={printInvoiceTarget}
          onClose={() => setPrintInvoiceTarget(null)}
        />

        {/* Payment Transaction Details Modal */}
        <Modal
          open={Boolean(paymentDetailTarget)}
          onClose={() => setPaymentDetailTarget(null)}
          title={`Payment Details — ${paymentDetailTarget?.entry.transactionId || ''}`}
          subtitle="Customer receipt & invoice allocation breakdown"
          maxWidth="max-w-md"
        >
          {paymentDetailTarget && (
            <div className="space-y-4 text-xs text-[#1E293B]">
              <div className="p-3.5 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-[#64748B]">Amount Received (Credit)</div>
                  <div className="text-lg font-bold font-mono text-[#15803D]">
                    {formatCurrency(paymentDetailTarget.entry.credit)}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-white border border-[#BBF7D0] font-semibold text-[#15803D]">
                  {paymentDetailTarget.entry.paymentMode || 'PAYMENT'}
                </span>
              </div>

              <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-lg bg-white">
                <div className="px-3 py-2 flex justify-between">
                  <span className="text-[#64748B]">Payment Date</span>
                  <span className="font-medium">{formatDateTime(paymentDetailTarget.entry.date)}</span>
                </div>
                <div className="px-3 py-2 flex justify-between">
                  <span className="text-[#64748B]">Transaction / Receipt ID</span>
                  <span className="font-mono font-semibold">{paymentDetailTarget.entry.transactionId}</span>
                </div>
                <div className="px-3 py-2 flex justify-between">
                  <span className="text-[#64748B]">Reference Number</span>
                  <span className="font-mono">{paymentDetailTarget.entry.referenceNo || '—'}</span>
                </div>
                <div className="px-3 py-2 flex justify-between">
                  <span className="text-[#64748B]">Applied to Invoice</span>
                  <span className="font-mono font-semibold text-[#172B4D]">
                    {paymentDetailTarget.entry.invoiceNo || '—'}
                  </span>
                </div>
                {paymentDetailTarget.invoice && (
                  <>
                    <div className="px-3 py-2 flex justify-between">
                      <span className="text-[#64748B]">Invoice Grand Total</span>
                      <span className="font-mono">{formatCurrency(paymentDetailTarget.invoice.grand_total)}</span>
                    </div>
                    <div className="px-3 py-2 flex justify-between">
                      <span className="text-[#64748B]">Total Paid on Invoice</span>
                      <span className="font-mono text-[#15803D]">
                        {formatCurrency(paymentDetailTarget.invoice.paid_amount)}
                      </span>
                    </div>
                    <div className="px-3 py-2 flex justify-between">
                      <span className="text-[#64748B]">Remaining Invoice Due</span>
                      <span
                        className={`font-mono font-bold ${
                          Number(paymentDetailTarget.invoice.balance_due) > 0
                            ? 'text-[#D97706]'
                            : 'text-[#15803D]'
                        }`}
                      >
                        {formatCurrency(paymentDetailTarget.invoice.balance_due)}
                      </span>
                    </div>
                  </>
                )}
              </div>

              <div className="flex justify-end gap-2">
                {paymentDetailTarget.entry.invoiceId && (
                  <button
                    type="button"
                    onClick={() => {
                      const invId = paymentDetailTarget.entry.invoiceId;
                      setPaymentDetailTarget(null);
                      void handleOpenInvoice(invId);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    View Sales Invoice
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPaymentDetailTarget(null)}
                  className="px-4 py-2 rounded-lg bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#334E68] font-medium"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </Modal>
      </div>
    );
  }

  // =========================================================================
  // VIEW 1: CUSTOMER LEDGER DIRECTORY DASHBOARD
  // =========================================================================
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#172B4D]">Customer Ledger</h1>
          <p className="text-sm text-[#64748B]">
            Customer receivable accounts, running debit/credit statements, invoice links &amp; PDF export
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadDirectory()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] text-[#334E68] rounded-lg"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${directoryLoading ? 'animate-spin' : ''}`} />
          Refresh Ledger Summary
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs">
          <div className="text-xs font-medium text-[#64748B]">Registered Customers</div>
          <div className="mt-1 text-xl font-bold text-[#172B4D]">{summaryData.totals.customerCount}</div>
          <div className="mt-1 text-[11px] text-[#64748B]">
            {summaryData.totals.customersWithDue} with due · {summaryData.totals.settledCustomers} settled
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs">
          <div className="text-xs font-medium text-[#64748B]">Total Purchases (Billed)</div>
          <div className="mt-1 text-xl font-bold font-mono text-[#172B4D]">
            {formatCurrency(summaryData.totals.totalPurchases)}
          </div>
          <div className="mt-1 text-[11px] text-[#64748B]">Valid credit &amp; cash sales</div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs">
          <div className="text-xs font-medium text-[#64748B]">Total Payments Received</div>
          <div className="mt-1 text-xl font-bold font-mono text-[#15803D]">
            {formatCurrency(summaryData.totals.totalPayments)}
          </div>
          <div className="mt-1 text-[11px] text-[#64748B]">Cash, UPI, Card &amp; Bank</div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs">
          <div className="text-xs font-medium text-[#64748B]">Approved Returns</div>
          <div className="mt-1 text-xl font-bold font-mono text-[#334E68]">
            {formatCurrency(summaryData.totals.totalReturns)}
          </div>
          <div className="mt-1 text-[11px] text-[#64748B]">Adjusted against invoices</div>
        </div>

        <div className="bg-[#FFFBEB] rounded-xl border border-[#FDE68A] p-4 shadow-xs">
          <div className="text-xs font-semibold text-[#92400E]">Total Outstanding Due</div>
          <div className="mt-1 text-xl font-extrabold font-mono text-[#D97706]">
            {formatCurrency(summaryData.totals.totalOutstanding)}
          </div>
          <div className="mt-1 text-[11px] text-[#B45309]">
            {summaryData.totals.customersWithDue} pending credit account(s)
          </div>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[260px] max-w-lg">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={directorySearch}
            onChange={(e) => setDirectorySearch(e.target.value)}
            placeholder="Search by customer name, mobile number, or customer code (e.g. CUST-0003)..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-[#CBD5E1] rounded-lg text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
          />
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setDueFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg font-medium border ${
              dueFilter === 'ALL'
                ? 'bg-[#172B4D] text-white border-[#172B4D]'
                : 'bg-white text-[#334E68] border-[#E2E8F0] hover:bg-[#F8FAFC]'
            }`}
          >
            All ({summaryData.customers.length})
          </button>
          <button
            type="button"
            onClick={() => setDueFilter('DUE')}
            className={`px-3 py-1.5 rounded-lg font-medium border ${
              dueFilter === 'DUE'
                ? 'bg-[#D97706] text-white border-[#D97706]'
                : 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A] hover:bg-[#FEF3C7]'
            }`}
          >
            Due Pending ({summaryData.totals.customersWithDue})
          </button>
          <button
            type="button"
            onClick={() => setDueFilter('SETTLED')}
            className={`px-3 py-1.5 rounded-lg font-medium border ${
              dueFilter === 'SETTLED'
                ? 'bg-[#15803D] text-white border-[#15803D]'
                : 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0] hover:bg-[#DCFCE7]'
            }`}
          >
            No Pending Balance ({summaryData.totals.settledCustomers})
          </button>
        </div>
      </div>

      {/* Searchable Customer Ledger Directory Table */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] overflow-x-auto shadow-xs">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#172B4D] text-white">
              <th className="py-2.5 px-4 text-left font-semibold whitespace-nowrap">Code / ID</th>
              <th className="py-2.5 px-3 text-left font-semibold">Customer Name</th>
              <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">Mobile Number</th>
              <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Total Purchases</th>
              <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Total Payments</th>
              <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Outstanding Balance</th>
              <th className="py-2.5 px-3 text-left font-semibold whitespace-nowrap">Last Transaction</th>
              <th className="py-2.5 px-4 text-right font-semibold whitespace-nowrap">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {directoryLoading ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-[#64748B]">
                  Loading customer ledger directory...
                </td>
              </tr>
            ) : filteredDirectoryCustomers.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-[#64748B]">
                  <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  No customers match your search.
                </td>
              </tr>
            ) : (
              filteredDirectoryCustomers.map((c) => {
                const isDue = c.balance_status === 'DUE_PENDING';
                return (
                  <tr
                    key={c.id}
                    onClick={() => openCustomerLedger(c.id)}
                    className="hover:bg-[#F8FAFC] cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="font-mono font-semibold text-[#172B4D]">{c.customer_code}</span>
                      <div className="text-[10px] text-[#64748B]">ID #{c.id}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[#1E293B]">{c.name}</span>
                        {!c.active && <StatusBadge status="INACTIVE" />}
                      </div>
                      {(c.gstin || c.address) && (
                        <div className="text-[11px] text-[#64748B] truncate max-w-xs">
                          {c.gstin ? `GSTIN: ${c.gstin}` : ''}
                          {c.gstin && c.address ? ' · ' : ''}
                          {c.address || ''}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-[#334E68]">
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3 text-[#64748B]" />
                        {c.phone || '—'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#172B4D] whitespace-nowrap">
                      {formatCurrency(c.total_purchases)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#15803D] whitespace-nowrap">
                      {formatCurrency(c.total_payments)}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div
                        className={`font-mono font-bold ${
                          isDue ? 'text-[#D97706]' : 'text-[#15803D]'
                        }`}
                      >
                        {formatCurrency(c.outstanding_balance)}
                      </div>
                      <span
                        className={`inline-block mt-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-semibold border ${
                          isDue
                            ? 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]'
                            : 'bg-[#F0FDF4] text-[#15803D] border-[#BBF7D0]'
                        }`}
                      >
                        {isDue ? 'Due Pending' : 'No Pending Due'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-[#64748B]">
                      {c.last_transaction_date ? formatDateTime(c.last_transaction_date) : 'No transactions'}
                    </td>
                    <td
                      className="py-2.5 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => openCustomerLedger(c.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0F766E] hover:bg-[#115E59] text-white text-[11px] font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Open Ledger
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
