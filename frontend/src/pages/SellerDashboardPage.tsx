import { useCallback, useEffect, useState } from 'react';
import {
  ShoppingCart,
  FileSpreadsheet,
  ReceiptText,
  Users,
  Package,
  AlertTriangle,
  RotateCcw,
  RefreshCw,
  IndianRupee,
} from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { formatCurrency, formatDateTime, formatShortCurrency } from '../utils/format';
import { StatusBadge } from '../components/Common/StatusBadge';
import { SohanLogo, resolveDisplayShopName } from '../components/Common/SohanLogo';

interface SellerDashboardData {
  kpis: {
    todaySales: number;
    todayBills: number;
    monthlySales: number;
    monthlyBills: number;
    pendingReturnsCount: number;
    creditInvoicesCount: number;
    creditDueTotal: number;
    activeProductsCount: number;
    lowStockCount: number;
  };
  lowStockAlerts: {
    id: number;
    sku: string;
    name: string;
    unit_symbol: string;
    reorderLevel: number;
    salePrice: number;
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
  }[];
}

export function SellerDashboardPage() {
  const { shop, activeLocationId, setActivePage, toast } = useApp();
  const { user } = useAuth();
  const [data, setData] = useState<SellerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = activeLocationId ? `?locationId=${activeLocationId}` : '';
      const res = await apiFetch<SellerDashboardData>(`/api/dashboard/seller${q}`);
      setData(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load seller dashboard', 'error');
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
      <div className="bg-[#172B4D] text-white rounded-2xl p-5 border-b-4 border-[#0F766E] flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-4">
          <SohanLogo variant="mark" darkBg markHeightClass="h-10" />
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
              {shopName} — Counter Billing Desk
            </h1>
            <p className="text-xs text-[#CBD5E1] mt-0.5">
              Signed in as {user?.fullName}. Fast hardware POS billing, PDF receipts, customers &amp; products.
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
            Open POS Counter (F1)
          </button>
        </div>
      </div>

      {/* Seller KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-[#E2E8F0] border-t-2 border-t-[#0F766E] p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>My Sales Today</span>
            <IndianRupee className="w-4 h-4 text-[#0F766E]" />
          </div>
          <div className="text-2xl font-bold text-[#1E293B] mt-1 font-mono">
            {formatShortCurrency(k?.todaySales || 0)}
          </div>
          <div className="text-xs text-[#64748B] mt-1">
            {k?.todayBills || 0} bills today | Month: {formatShortCurrency(k?.monthlySales || 0)}
          </div>
        </div>

        <div
          onClick={() => setActivePage('sales')}
          className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs cursor-pointer hover:border-[#0F766E]/50"
        >
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Pending Credit Dues</span>
            <ReceiptText className="w-4 h-4 text-[#D97706]" />
          </div>
          <div className="text-2xl font-bold text-[#D97706] mt-1 font-mono">
            {formatShortCurrency(k?.creditDueTotal || 0)}
          </div>
          <div className="text-xs text-[#64748B] mt-1">
            {k?.creditInvoicesCount || 0} open invoice(s) billed
          </div>
        </div>

        <div
          onClick={() => setActivePage('sales')}
          className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs cursor-pointer hover:border-[#0F766E]/50"
        >
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>My Pending Returns</span>
            <RotateCcw className="w-4 h-4 text-[#334E68]" />
          </div>
          <div className="text-2xl font-bold text-[#1E293B] mt-1 font-mono">
            {k?.pendingReturnsCount || 0}
          </div>
          <div className="text-xs text-[#64748B] mt-1">Awaiting administrator approval</div>
        </div>

        <div
          onClick={() => setActivePage('products')}
          className="bg-white rounded-xl border border-[#E2E8F0] p-4 shadow-xs cursor-pointer hover:border-[#0F766E]/50"
        >
          <div className="flex items-center justify-between text-xs text-[#64748B]">
            <span>Active Catalog</span>
            <Package className="w-4 h-4 text-[#172B4D]" />
          </div>
          <div className="text-2xl font-bold text-[#1E293B] mt-1 font-mono">
            {k?.activeProductsCount || 0}
          </div>
          <div className="text-xs text-[#D97706] mt-1">{k?.lowStockCount || 0} low stock alert(s)</div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => setActivePage('pos')}
          className="p-3.5 bg-[#0F766E] hover:bg-[#115E59] text-white rounded-xl text-left flex items-center gap-2.5"
        >
          <ShoppingCart className="w-4 h-4 shrink-0" />
          <span className="text-xs font-semibold">POS Billing &amp; PDF</span>
        </button>
        <button
          type="button"
          onClick={() => setActivePage('sales_management')}
          className="p-3.5 bg-[#172B4D] hover:bg-[#334E68] text-white rounded-xl text-left flex items-center gap-2.5"
        >
          <FileSpreadsheet className="w-4 h-4 shrink-0" />
          <span className="text-xs font-semibold">Sales Management</span>
        </button>
        <button
          type="button"
          onClick={() => setActivePage('sales')}
          className="p-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-left flex items-center gap-2.5"
        >
          <ReceiptText className="w-4 h-4 text-[#172B4D] shrink-0" />
          <span className="text-xs font-semibold text-[#1E293B]">Sales &amp; Returns</span>
        </button>
        <button
          type="button"
          onClick={() => setActivePage('customers')}
          className="p-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-left flex items-center gap-2.5"
        >
          <Users className="w-4 h-4 text-[#334E68] shrink-0" />
          <span className="text-xs font-semibold text-[#1E293B]">Customer Desk</span>
        </button>
        <button
          type="button"
          onClick={() => setActivePage('products')}
          className="p-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl text-left flex items-center gap-2.5"
        >
          <Package className="w-4 h-4 text-[#0F766E] shrink-0" />
          <span className="text-xs font-semibold text-[#1E293B]">Products &amp; Add Item</span>
        </button>
      </div>

      {/* Bottom Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1E293B]">My Recent Invoices</h2>
            <button
              type="button"
              onClick={() => setActivePage('sales')}
              className="text-xs font-medium text-[#0F766E] hover:underline"
            >
              View Sales
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <th className="py-2 px-4 text-left font-medium">Invoice &amp; Customer</th>
                  <th className="py-2 px-3 text-center font-medium">Status</th>
                  <th className="py-2 px-4 text-right font-medium">Total / Due</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]/60">
                {(data?.recentTransactions || []).length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-[#64748B]">
                      No bills generated yet
                    </td>
                  </tr>
                ) : (
                  (data?.recentTransactions || []).map((t) => (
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

        <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1E293B] flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-[#D97706]" />
              Counter Low Stock Alerts
            </h2>
            <button
              type="button"
              onClick={() => setActivePage('products')}
              className="text-xs font-medium text-[#0F766E] hover:underline"
            >
              Catalog
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <th className="py-2 px-4 text-left font-medium">Item</th>
                  <th className="py-2 px-3 text-right font-medium">Sale Price</th>
                  <th className="py-2 px-4 text-right font-medium">Remaining Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]/60">
                {(data?.lowStockAlerts || []).length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-6 text-center text-[#64748B]">
                      No low stock alerts at selected location
                    </td>
                  </tr>
                ) : (
                  (data?.lowStockAlerts || []).map((a) => (
                    <tr key={a.id}>
                      <td className="py-2 px-4">
                        <div className="font-medium text-[#1E293B]">{a.name}</div>
                        <div className="text-[10px] font-mono text-[#64748B]">{a.sku}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono">{formatCurrency(a.salePrice)}</td>
                      <td className="py-2 px-4 text-right font-mono font-semibold text-[#D97706]">
                        {a.currentStock} {a.unit_symbol}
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
