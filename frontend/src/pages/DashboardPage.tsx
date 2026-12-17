import { useCallback, useEffect, useState } from 'react';
import {
  IndianRupee,
  Package,
  AlertTriangle,
  Users,
  Truck,
  ShoppingCart,
  ClipboardCheck,
  RotateCcw,
  RefreshCw,
  TrendingUp,
  ClipboardList,
} from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import { formatCurrency, formatDateTime, formatShortCurrency } from '../utils/format';
import { SalesPurchaseChart } from '../components/Charts/SalesPurchaseChart';
import { StatusBadge } from '../components/Common/StatusBadge';
import { SohanLogo, getCategoryIconMeta, resolveDisplayShopName } from '../components/Common/SohanLogo';

interface AdminDashboardData {
  kpis: {
    todaySales: number;
    todayBills: number;
    monthlySales: number;
    monthlyBills: number;
    totalProducts: number;
    totalStockValue: number;
    totalSaleValue: number;
    lowStockCount: number;
    pendingCustomerCredit: number;
    pendingCustomerCount: number;
    supplierOutstanding: number;
    supplierOutstandingCount: number;
    pendingAdjustmentsCount: number;
    pendingReturnsCount: number;
  };
  lowStockProducts: {
    id: number;
    sku: string;
    name: string;
    category_name: string;
    unit_symbol: string;
    reorderLevel: number;
    currentStock: number;
  }[];
  recentTransactions: {
    id: number;
    invoiceNo: string;
    status: string;
    grandTotal: number;
    paidAmount: number;
    balanceDue: number;
    invoiceDate: string;
    customerName: string;
    createdByName: string;
  }[];
  salesPurchaseChart: {
    date: string;
    label: string;
    sales: number;
    purchases: number;
  }[];
  categoryValuation: {
    category: string;
    value: number;
    skuCount: number;
  }[];
}

interface TopProductRow {
  productId: number;
  sku: string;
  productName: string;
  categoryName: string;
  brandName: string;
  unitSymbol: string;
  qtySold: number;
  revenueTotal: number;
  estimatedProfit: number;
}

interface PurchaseSummaryState {
  postedTotal: number;
  postedCount: number;
  draftCount: number;
}

export function DashboardPage() {
  const { shop, activeLocationId, setActivePage, toast } = useApp();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [topProducts, setTopProducts] = useState<TopProductRow[]>([]);
  const [purchaseSummary, setPurchaseSummary] = useState<PurchaseSummaryState>({
    postedTotal: 0,
    postedCount: 0,
    draftCount: 0,
  });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = activeLocationId ? `?locationId=${activeLocationId}` : '';
      const [dashRes, prodSalesRes, purRes] = await Promise.all([
        apiFetch<AdminDashboardData>(`/api/dashboard/admin${q}`),
        apiFetch<{ rows: TopProductRow[] }>('/api/reports/product-sales').catch(() => ({ rows: [] })),
        apiFetch<{
          purchases: { status: string; totalAmount: number }[];
        }>('/api/reports/purchases-suppliers').catch(() => ({ purchases: [] })),
      ]);

      setData(dashRes);
      const sortedTop = [...(prodSalesRes.rows || [])]
        .sort((a, b) => Number(b.qtySold || 0) - Number(a.qtySold || 0))
        .slice(0, 6);
      setTopProducts(sortedTop);

      const allPurchases = purRes.purchases || [];
      const posted = allPurchases.filter((p) => p.status === 'POSTED');
      const drafts = allPurchases.filter((p) => p.status === 'DRAFT');
      setPurchaseSummary({
        postedTotal: posted.reduce((s, p) => s + Number(p.totalAmount || 0), 0),
        postedCount: posted.length,
        draftCount: drafts.length,
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load dashboard', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeLocationId, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const k = data?.kpis;
  const shopName = resolveDisplayShopName(shop.shop_name);

  return (
    <div className="space-y-6">
      {/* Sohan Hardware Brand Banner */}
      <div className="bg-[#172B4D] text-white rounded-2xl p-5 border-b-4 border-[#0F766E] flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-4">
          <SohanLogo variant="mark" darkBg markHeightClass="h-10" />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                {shopName} — Operations Overview
              </h1>
            </div>
            <p className="text-xs text-[#CBD5E1] mt-0.5">
              Live hardware inventory valuation, daily sales, procurement summary &amp; top moving materials
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#334E68] border border-white/15 text-white rounded-lg hover:bg-[#3E5C7A]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setActivePage('pos')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            New POS Sale (F1)
          </button>
        </div>
      </div>

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl border border-[#E2E8F0] border-t-2 border-t-[#0F766E] p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Today&apos;s Sales</span>
            <IndianRupee className="w-4 h-4 text-[#0F766E]" />
          </div>
          <div className="text-2xl font-bold text-[#1E293B] mt-1 font-mono">
            {formatShortCurrency(k?.todaySales || 0)}
          </div>
          <div className="text-xs text-[#64748B] mt-1">
            {k?.todayBills || 0} bills | Month: {formatShortCurrency(k?.monthlySales || 0)}
          </div>
        </div>

        <div
          onClick={() => setActivePage('products')}
          className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs cursor-pointer hover:border-[#0F766E]/50"
        >
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Total Products</span>
            <Package className="w-4 h-4 text-[#172B4D]" />
          </div>
          <div className="text-2xl font-bold text-[#1E293B] mt-1 font-mono">
            {k?.totalProducts || 0}
          </div>
          <div className="text-xs text-[#D97706] mt-1">
            {k?.lowStockCount || 0} at/below reorder level
          </div>
        </div>

        <div
          onClick={() => setActivePage('inventory')}
          className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs cursor-pointer hover:border-[#0F766E]/50"
        >
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Total Inventory Value</span>
            <ClipboardCheck className="w-4 h-4 text-[#334E68]" />
          </div>
          <div className="text-2xl font-bold text-[#1E293B] mt-1 font-mono">
            {formatShortCurrency(k?.totalStockValue || 0)}
          </div>
          <div className="text-xs text-[#64748B] mt-1">
            Sale Est: {formatShortCurrency(k?.totalSaleValue || 0)}
          </div>
        </div>

        <div
          onClick={() => setActivePage('purchases')}
          className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs cursor-pointer hover:border-[#0F766E]/50"
        >
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>30-Day Purchases</span>
            <ClipboardList className="w-4 h-4 text-[#0F766E]" />
          </div>
          <div className="text-2xl font-bold text-[#1E293B] mt-1 font-mono">
            {formatShortCurrency(purchaseSummary.postedTotal)}
          </div>
          <div className="text-xs text-[#64748B] mt-1">
            {purchaseSummary.postedCount} posted · {purchaseSummary.draftCount} draft
          </div>
        </div>

        <div
          onClick={() => setActivePage('suppliers')}
          className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs cursor-pointer hover:border-[#0F766E]/50"
        >
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Receivables / Payables</span>
            <Truck className="w-4 h-4 text-[#334E68]" />
          </div>
          <div className="text-sm font-bold text-[#D97706] mt-1 font-mono">
            Due In: {formatShortCurrency(k?.pendingCustomerCredit || 0)}
          </div>
          <div className="text-sm font-bold text-[#334E68] mt-0.5 font-mono">
            Due Out: {formatShortCurrency(k?.supplierOutstanding || 0)}
          </div>
        </div>
      </div>

      {/* Operational Alert Strip */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setActivePage('inventory')}
          className="flex items-center justify-between p-4 bg-white rounded-xl border border-[#E2E8F0] hover:border-[#D97706]/50 text-left"
        >
          <div>
            <div className="text-xs text-[#64748B]">Low Stock Items</div>
            <div className="text-lg font-bold text-[#D97706] font-mono">{k?.lowStockCount || 0}</div>
          </div>
          <AlertTriangle className="w-5 h-5 text-[#D97706]" />
        </button>

        <button
          type="button"
          onClick={() => setActivePage('customers')}
          className="flex items-center justify-between p-4 bg-white rounded-xl border border-[#E2E8F0] hover:border-[#0F766E]/50 text-left"
        >
          <div>
            <div className="text-xs text-[#64748B]">Credit Accounts</div>
            <div className="text-lg font-bold text-[#1E293B] font-mono">{k?.pendingCustomerCount || 0}</div>
          </div>
          <Users className="w-5 h-5 text-[#334E68]" />
        </button>

        <button
          type="button"
          onClick={() => setActivePage('inventory')}
          className="flex items-center justify-between p-4 bg-white rounded-xl border border-[#E2E8F0] hover:border-[#334E68]/50 text-left"
        >
          <div>
            <div className="text-xs text-[#64748B]">Pending Adjustments</div>
            <div className="text-lg font-bold text-[#1E293B] font-mono">{k?.pendingAdjustmentsCount || 0}</div>
          </div>
          <ClipboardCheck className="w-5 h-5 text-[#172B4D]" />
        </button>

        <button
          type="button"
          onClick={() => setActivePage('sales')}
          className="flex items-center justify-between p-4 bg-white rounded-xl border border-[#E2E8F0] hover:border-[#0F766E]/50 text-left"
        >
          <div>
            <div className="text-xs text-[#64748B]">Pending Sales Returns</div>
            <div className="text-lg font-bold text-[#334E68] font-mono">{k?.pendingReturnsCount || 0}</div>
          </div>
          <RotateCcw className="w-5 h-5 text-[#0F766E]" />
        </button>
      </div>

      {/* Chart + Frequently Sold Products */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-[#1E293B] mb-3">14-Day Sales vs Posted Purchases</h2>
          <SalesPurchaseChart data={data?.salesPurchaseChart || []} />
        </div>

        <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#1E293B] flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[#0F766E]" />
              Frequently Sold Products
            </h2>
            <button
              type="button"
              onClick={() => setActivePage('reports')}
              className="text-xs font-medium text-[#0F766E] hover:underline"
            >
              Reports
            </button>
          </div>
          <div className="space-y-2.5">
            {topProducts.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#64748B]">
                Complete POS sales to track top-moving hardware items
              </div>
            ) : (
              topProducts.map((tp) => {
                const badge = getCategoryIconMeta(tp.categoryName);
                const CatIcon = badge.Icon;
                return (
                  <div key={tp.productId} className="flex items-center justify-between gap-2 text-xs border-b border-[#E2E8F0]/60 pb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`p-1.5 rounded-lg border shrink-0 ${badge.bgCls} ${badge.textCls}`}>
                        <CatIcon className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-[#1E293B] truncate">{tp.productName}</div>
                        <div className="text-[10px] font-mono text-[#64748B] truncate">
                          {tp.sku} · {tp.categoryName}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono">
                      <div className="font-bold text-[#1E293B]">
                        {tp.qtySold} {tp.unitSymbol}
                      </div>
                      <div className="text-[10px] text-[#0F766E]">{formatCurrency(tp.revenueTotal)}</div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Category Valuation + Low Stock + Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#1E293B]">Inventory Value by Category</h2>
            <button
              type="button"
              onClick={() => setActivePage('masters')}
              className="text-xs font-medium text-[#0F766E] hover:underline"
            >
              Masters
            </button>
          </div>
          <div className="space-y-3">
            {(data?.categoryValuation || []).length === 0 ? (
              <div className="py-8 text-center text-xs text-[#64748B]">No inventory valuation data yet</div>
            ) : (
              (data?.categoryValuation || []).map((cv) => {
                const badge = getCategoryIconMeta(cv.category);
                const CatIcon = badge.Icon;
                return (
                  <div key={cv.category} className="flex items-center justify-between text-xs border-b border-[#E2E8F0]/60 pb-2">
                    <div className="flex items-center gap-2">
                      <span className={`p-1.5 rounded-lg border ${badge.bgCls} ${badge.textCls}`}>
                        <CatIcon className="w-3.5 h-3.5" />
                      </span>
                      <div>
                        <div className="font-semibold text-[#1E293B]">{cv.category}</div>
                        <div className="text-[11px] text-[#64748B]">{cv.skuCount} item(s)</div>
                      </div>
                    </div>
                    <div className="font-mono font-semibold text-[#1E293B]">{formatCurrency(cv.value)}</div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1E293B]">Low Stock Watchlist</h2>
            <button
              type="button"
              onClick={() => setActivePage('inventory')}
              className="text-xs font-medium text-[#0F766E] hover:underline"
            >
              Open Inventory
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <th className="py-2 px-4 text-left font-medium">Product</th>
                  <th className="py-2 px-3 text-right font-medium">Stock</th>
                  <th className="py-2 px-4 text-right font-medium">Min</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]/60">
                {(data?.lowStockProducts || []).length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-[#64748B]">
                      All active items are above reorder level
                    </td>
                  </tr>
                ) : (
                  (data?.lowStockProducts || []).slice(0, 7).map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 px-4">
                        <div className="font-medium text-[#1E293B]">{p.name}</div>
                        <div className="text-[10px] font-mono text-[#64748B]">
                          {p.sku} · {p.category_name}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-[#D97706]">
                        {p.currentStock} {p.unit_symbol}
                      </td>
                      <td className="py-2 px-4 text-right font-mono text-[#64748B]">{p.reorderLevel}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1E293B]">Recent Transactions</h2>
            <button
              type="button"
              onClick={() => setActivePage('sales')}
              className="text-xs font-medium text-[#0F766E] hover:underline"
            >
              View All
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <th className="py-2 px-4 text-left font-medium">Invoice &amp; Customer</th>
                  <th className="py-2 px-3 text-center font-medium">Status</th>
                  <th className="py-2 px-4 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]/60">
                {(data?.recentTransactions || []).length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-[#64748B]">
                      No invoices recorded yet
                    </td>
                  </tr>
                ) : (
                  (data?.recentTransactions || []).slice(0, 7).map((t) => (
                    <tr key={t.id}>
                      <td className="py-2 px-4">
                        <div className="font-mono font-semibold text-[#1E293B]">{t.invoiceNo}</div>
                        <div className="text-[11px] text-[#64748B]">
                          {t.customerName} | {formatDateTime(t.invoiceDate)}
                        </div>
                      </td>
                      <td className="py-2 px-3 text-center">
                        <StatusBadge status={t.status} />
                      </td>
                      <td className="py-2 px-4 text-right font-mono">
                        <div className="font-semibold text-[#1E293B]">{formatCurrency(t.grandTotal)}</div>
                        {t.balanceDue > 0 && (
                          <div className="text-[10px] text-[#D97706]">Due: {formatCurrency(t.balanceDue)}</div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
