import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download, RefreshCw } from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import { exportToCsv, formatCurrency, formatDateTime } from '../utils/format';

type ReportTab =
  | 'sales-summary'
  | 'product-sales'
  | 'low-stock'
  | 'stock-valuation'
  | 'purchases-suppliers'
  | 'customer-credit'
  | 'tax-summary'
  | 'payments';

const TABS: { key: ReportTab; label: string }[] = [
  { key: 'sales-summary', label: 'Sales Summary' },
  { key: 'product-sales', label: 'Product Profit' },
  { key: 'low-stock', label: 'Low Stock Reorder' },
  { key: 'stock-valuation', label: 'Stock Valuation' },
  { key: 'purchases-suppliers', label: 'Purchases & Suppliers' },
  { key: 'customer-credit', label: 'Customer Credit' },
  { key: 'tax-summary', label: 'Tax & GST' },
  { key: 'payments', label: 'Payments' },
];

export function ReportsPage() {
  const { activeLocationId, toast } = useApp();
  const [tab, setTab] = useState<ReportTab>('sales-summary');
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ from, to });
      if (activeLocationId) p.set('locationId', String(activeLocationId));
      const res = await apiFetch<Record<string, unknown>>(`/api/reports/${tab}?${p.toString()}`);
      setData(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load report', 'error');
    } finally {
      setLoading(false);
    }
  }, [tab, from, to, activeLocationId, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleExport = () => {
    if (!data) return;
    const rows =
      (data.daily as Record<string, unknown>[]) ||
      (data.rows as Record<string, unknown>[]) ||
      (data.purchases as Record<string, unknown>[]) ||
      (data.customers as Record<string, unknown>[]) ||
      (data.outputByRate as Record<string, unknown>[]) ||
      (data.paymentSummary as Record<string, unknown>[]) ||
      [];
    if (rows.length === 0) {
      toast('No rows available to export', 'info');
      return;
    }
    exportToCsv(`hsm_${tab}_${from}_to_${to}`, rows);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#0F766E]" />
            Business Reports &amp; GST Tax Summary
          </h1>
          <p className="text-sm text-slate-500">Live queries from hardware_shop_db with CSV export</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
          />
          <span className="text-slate-400">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
          />
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#172B4D] hover:bg-[#334E68] text-white rounded-lg font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
              tab === t.key ? 'bg-[#0F766E] text-white' : 'bg-white border border-[#E2E8F0] text-[#334E68] hover:bg-[#F8FAFC]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto p-4 text-xs">
        {!data ? (
          <div className="py-10 text-center text-slate-400">Loading report...</div>
        ) : tab === 'sales-summary' ? (
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2 px-3 text-left">Date</th>
                <th className="py-2 px-3 text-right">Bills</th>
                <th className="py-2 px-3 text-right">Subtotal</th>
                <th className="py-2 px-3 text-right">Discount</th>
                <th className="py-2 px-3 text-right">Tax</th>
                <th className="py-2 px-3 text-right">Grand Total</th>
                <th className="py-2 px-3 text-right">Paid</th>
                <th className="py-2 px-3 text-right">Credit Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {((data.daily as Record<string, unknown>[]) || []).map((r, i) => (
                <tr key={i}>
                  <td className="py-2 px-3 font-mono">{String(r.date)}</td>
                  <td className="py-2 px-3 text-right font-mono">{String(r.billCount)}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatCurrency(Number(r.subtotalAmount))}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatCurrency(Number(r.discountAmount))}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatCurrency(Number(r.taxAmount))}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold">{formatCurrency(Number(r.grandTotal))}</td>
                  <td className="py-2 px-3 text-right font-mono text-[#15803D]">{formatCurrency(Number(r.paidAmount))}</td>
                  <td className="py-2 px-3 text-right font-mono text-[#D97706]">{formatCurrency(Number(r.creditAmount))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : tab === 'product-sales' ? (
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2 px-3 text-left">Product & SKU</th>
                <th className="py-2 px-3 text-right">Qty Sold</th>
                <th className="py-2 px-3 text-right">Revenue</th>
                <th className="py-2 px-3 text-right">Est. Cost</th>
                <th className="py-2 px-3 text-right">Est. Profit</th>
                <th className="py-2 px-3 text-right">Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {((data.rows as Record<string, unknown>[]) || []).map((r, i) => (
                <tr key={i}>
                  <td className="py-2 px-3">
                    <div className="font-semibold text-slate-900">{String(r.productName)}</div>
                    <div className="text-[10px] font-mono text-slate-400">{String(r.sku)}</div>
                  </td>
                  <td className="py-2 px-3 text-right font-mono">
                    {String(r.qtySold)} {String(r.unitSymbol || '')}
                  </td>
                  <td className="py-2 px-3 text-right font-mono">{formatCurrency(Number(r.revenueTotal))}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatCurrency(Number(r.estimatedCost))}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                    {formatCurrency(Number(r.estimatedProfit))}
                  </td>
                  <td className="py-2 px-3 text-right font-mono">{String(r.marginPercent)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : tab === 'low-stock' ? (
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2 px-3 text-left">Product</th>
                <th className="py-2 px-3 text-right">Current Stock</th>
                <th className="py-2 px-3 text-right">Reorder Level</th>
                <th className="py-2 px-3 text-right">Suggested Order Qty</th>
                <th className="py-2 px-3 text-right">Est. Order Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {((data.rows as Record<string, unknown>[]) || []).map((r, i) => (
                <tr key={i}>
                  <td className="py-2 px-3">
                    <div className="font-semibold">{String(r.name)}</div>
                    <div className="text-[10px] font-mono text-slate-400">{String(r.sku)}</div>
                  </td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-[#D97706]">
                    {String(r.currentStock)} {String(r.unitSymbol || '')}
                  </td>
                  <td className="py-2 px-3 text-right font-mono">{String(r.reorderLevel)}</td>
                  <td className="py-2 px-3 text-right font-mono">{String(r.suggestedOrderQty)}</td>
                  <td className="py-2 px-3 text-right font-mono font-semibold">
                    {formatCurrency(Number(r.estimatedOrderCost))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : tab === 'stock-valuation' ? (
          <div className="space-y-4">
            {Boolean(data.totals) && (
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div>
                  Total Cost Valuation:{' '}
                  <strong className="font-mono">{formatCurrency(Number((data.totals as Record<string, unknown>).costValue))}</strong>
                </div>
                <div>
                  Total Retail Valuation:{' '}
                  <strong className="font-mono text-emerald-700">
                    {formatCurrency(Number((data.totals as Record<string, unknown>).saleValue))}
                  </strong>
                </div>
              </div>
            )}
            <table className="w-full">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <th className="py-2 px-3 text-left">Product</th>
                  <th className="py-2 px-3 text-right">On Hand</th>
                  <th className="py-2 px-3 text-right">Cost Value</th>
                  <th className="py-2 px-3 text-right">Sale Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {((data.rows as Record<string, unknown>[]) || []).map((r, i) => (
                  <tr key={i}>
                    <td className="py-2 px-3">
                      <div className="font-semibold">{String(r.name)}</div>
                      <div className="text-[10px] font-mono text-slate-400">{String(r.sku)}</div>
                    </td>
                    <td className="py-2 px-3 text-right font-mono">
                      {String(r.quantityOnHand)} {String(r.unitSymbol || '')}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{formatCurrency(Number(r.costValue))}</td>
                    <td className="py-2 px-3 text-right font-mono font-semibold">{formatCurrency(Number(r.saleValue))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : tab === 'purchases-suppliers' ? (
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2 px-3 text-left">Supplier</th>
                <th className="py-2 px-3 text-right">Purchases</th>
                <th className="py-2 px-3 text-right">Returns</th>
                <th className="py-2 px-3 text-right">Paid</th>
                <th className="py-2 px-3 text-right">Outstanding</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {((data.supplierBalances as Record<string, unknown>[]) || []).map((r, i) => (
                <tr key={i}>
                  <td className="py-2 px-3 font-semibold">{String(r.name)}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatCurrency(Number(r.totalPurchases))}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatCurrency(Number(r.totalReturns))}</td>
                  <td className="py-2 px-3 text-right font-mono text-emerald-700">{formatCurrency(Number(r.totalPaid))}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-[#D97706]">
                    {formatCurrency(Number(r.outstandingBalance))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : tab === 'customer-credit' ? (
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2 px-3 text-left">Invoice No</th>
                <th className="py-2 px-3 text-left">Customer</th>
                <th className="py-2 px-3 text-left">Date</th>
                <th className="py-2 px-3 text-right">Grand Total</th>
                <th className="py-2 px-3 text-right">Balance Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {((data.openCreditInvoices as Record<string, unknown>[]) || []).map((r, i) => (
                <tr key={i}>
                  <td className="py-2 px-3 font-mono font-semibold">{String(r.invoiceNo)}</td>
                  <td className="py-2 px-3">{String(r.customerName)}</td>
                  <td className="py-2 px-3">{formatDateTime(String(r.invoiceDate))}</td>
                  <td className="py-2 px-3 text-right font-mono">{formatCurrency(Number(r.grandTotal))}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-[#D97706]">
                    {formatCurrency(Number(r.balanceDue))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : tab === 'tax-summary' ? (
          <div className="space-y-4">
            {Boolean(data.inputSummary) && (
              <div className="grid grid-cols-2 gap-4 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div>
                  Posted Purchase Input Tax:{' '}
                  <strong className="font-mono">
                    {formatCurrency(Number((data.inputSummary as Record<string, unknown>).totalInputTax))}
                  </strong>
                </div>
                <div>
                  Posted Purchase Value:{' '}
                  <strong className="font-mono">
                    {formatCurrency(Number((data.inputSummary as Record<string, unknown>).totalPurchaseValue))}
                  </strong>
                </div>
              </div>
            )}
            <table className="w-full">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <th className="py-2 px-3 text-left">GST Slab Rate (%)</th>
                  <th className="py-2 px-3 text-right">Taxable Value</th>
                  <th className="py-2 px-3 text-right">Output Tax Collected</th>
                  <th className="py-2 px-3 text-right">Invoice Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {((data.outputByRate as Record<string, unknown>[]) || []).map((r, i) => (
                  <tr key={i}>
                    <td className="py-2 px-3 font-mono font-semibold">{String(r.taxRate)}%</td>
                    <td className="py-2 px-3 text-right font-mono">{formatCurrency(Number(r.taxableValue))}</td>
                    <td className="py-2 px-3 text-right font-mono text-[#0F766E]">{formatCurrency(Number(r.taxAmount))}</td>
                    <td className="py-2 px-3 text-right font-mono font-bold">{formatCurrency(Number(r.invoiceValue))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2 px-3 text-left">Payment Mode</th>
                <th className="py-2 px-3 text-right">Invoices</th>
                <th className="py-2 px-3 text-right">Total Collected / Billed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {((data.paymentSummary as Record<string, unknown>[]) || []).map((r, i) => (
                <tr key={i}>
                  <td className="py-2 px-3 font-mono font-semibold">{String(r.mode)}</td>
                  <td className="py-2 px-3 text-right font-mono">{String(r.transactionCount)}</td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                    {formatCurrency(Number(r.totalAmount))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
