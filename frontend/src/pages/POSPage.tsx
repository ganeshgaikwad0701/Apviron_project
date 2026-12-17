import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  CreditCard,
  Banknote,
  Smartphone,
  CheckCircle2,
  UserPlus,
} from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import type { Customer, Product, SalesInvoice } from '../types';
import { formatCurrency, round2, round3 } from '../utils/format';
import { hasPermission } from '../utils/permissions';
import { Modal } from '../components/Common/Modal';
import { ConfirmOverrideModal } from '../components/Common/ConfirmOverrideModal';
import { PrintInvoiceModal } from '../components/Common/PrintInvoiceModal';
import { getCategoryIconMeta } from '../components/Common/SohanLogo';
import { saveSaleBillPdf } from '../utils/receiptPdf';

interface CartItem {
  productId: number;
  name: string;
  sku: string;
  unitId: number;
  unitSymbol: string;
  decimalAllowed: boolean;
  conversionFactor: number;
  unitOptions: { unitId: number; symbol: string; factor: number; decimalAllowed: boolean }[];
  quantity: number;
  catalogBasePrice: number;
  unitPrice: number;
  discountPercent: number;
  taxRate: number;
  availableBaseStock: number;
}

interface PaymentEntry {
  paymentMode: 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'CREDIT';
  amount: number;
  referenceNo: string;
}

export function POSPage() {
  const { shop, locations, activeLocationId, toast, refreshNotifications } = useApp();
  const { user } = useAuth();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');
  const [posCategory, setPosCategory] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | ''>('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [invoiceDiscount, setInvoiceDiscount] = useState(0);

  const [payments, setPayments] = useState<PaymentEntry[]>([{ paymentMode: 'CASH', amount: 0, referenceNo: '' }]);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());

  // Quick Add Customer Modal
  const [custOpen, setCustOpen] = useState(false);
  const [newCust, setNewCust] = useState({ name: '', phone: '', gstin: '', creditLimit: 0 });

  // Override & Print Modals
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [completedSale, setCompletedSale] = useState<SalesInvoice | null>(null);
  const [savedPdfPath, setSavedPdfPath] = useState<string | null>(null);

  const loadPosData = useCallback(async () => {
    try {
      const q = activeLocationId ? `?locationId=${activeLocationId}` : '';
      const [pRes, cRes] = await Promise.all([
        apiFetch<{ products: Product[] }>(`/api/products${q}`),
        apiFetch<{ customers: Customer[] }>('/api/customers'),
      ]);
      setProducts((pRes.products || []).filter((p) => Boolean(p.active)));
      setCustomers((cRes.customers || []).filter((c) => Boolean(c.active)));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load POS catalog', 'error');
    }
  }, [activeLocationId, toast]);

  useEffect(() => {
    void loadPosData();
  }, [loadPosData]);

  const getAvailableBaseStock = useCallback(
    (p: Product) => {
      if (activeLocationId && p.locationBalances) {
        const bal = p.locationBalances.find((b) => b.location_id === activeLocationId);
        if (bal) return Number(bal.quantity_on_hand || 0);
      }
      return Number(p.total_stock || 0);
    },
    [activeLocationId]
  );

  const addToCart = useCallback(
    (p: Product) => {
      const avail = getAvailableBaseStock(p);
      if (avail <= 0) {
        toast(`${p.name} is out of stock at current location`, 'error');
        return;
      }

      setCart((prev) => {
        const idx = prev.findIndex((i) => i.productId === p.id && i.unitId === p.base_unit_id);
        if (idx >= 0) {
          const cur = prev[idx];
          const nextQty = cur.quantity + 1;
          if (round3(nextQty * cur.conversionFactor) > cur.availableBaseStock) {
            toast(`Insufficient stock for ${cur.name}`, 'error');
            return prev;
          }
          return prev.map((it, i) => (i === idx ? { ...it, quantity: nextQty } : it));
        }

        const unitOptions = [
          {
            unitId: p.base_unit_id,
            symbol: p.unit_symbol || 'pcs',
            factor: 1,
            decimalAllowed: Boolean(p.decimal_allowed),
          },
          ...(p.conversions || []).map((c) => ({
            unitId: c.unit_id,
            symbol: c.unit_symbol || 'alt',
            factor: Number(c.conversion_factor),
            decimalAllowed: Boolean(c.decimal_allowed),
          })),
        ];

        return [
          ...prev,
          {
            productId: p.id,
            name: p.name,
            sku: p.sku,
            unitId: p.base_unit_id,
            unitSymbol: p.unit_symbol || 'pcs',
            decimalAllowed: Boolean(p.decimal_allowed),
            conversionFactor: 1,
            unitOptions,
            quantity: 1,
            catalogBasePrice: Number(p.sale_price),
            unitPrice: Number(p.sale_price),
            discountPercent: 0,
            taxRate: Number(p.tax_rate || 0),
            availableBaseStock: avail,
          },
        ];
      });
    },
    [getAvailableBaseStock, toast]
  );

  const posCategories = useMemo(() => {
    const names = Array.from(new Set(products.map((p) => p.category_name).filter(Boolean) as string[]));
    return names.sort();
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (posCategory && p.category_name !== posCategory) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q)) ||
          (p.category_name && p.category_name.toLowerCase().includes(q)) ||
          (p.brand_name && p.brand_name.toLowerCase().includes(q))
        );
      })
      .slice(0, 60);
  }, [products, search, posCategory]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let discountTotal = 0;
    let taxTotal = 0;
    let grandTotal = 0;

    cart.forEach((it) => {
      const lineGross = round2(it.quantity * it.unitPrice);
      const lineDisc = round2(lineGross * (it.discountPercent / 100));
      const lineTaxable = round2(lineGross - lineDisc);
      const lineTax = round2(lineTaxable * (it.taxRate / 100));
      const lineTot = round2(lineTaxable + lineTax);
      subtotal = round2(subtotal + lineGross);
      discountTotal = round2(discountTotal + lineDisc);
      taxTotal = round2(taxTotal + lineTax);
      grandTotal = round2(grandTotal + lineTot);
    });

    const clampedInvDisc = Math.min(grandTotal, Math.max(0, round2(invoiceDiscount)));
    discountTotal = round2(discountTotal + clampedInvDisc);
    grandTotal = round2(grandTotal - clampedInvDisc);

    return { subtotal, discountTotal, taxTotal, grandTotal };
  }, [cart, invoiceDiscount]);

  useEffect(() => {
    if (payments.length === 1) {
      setPayments((prev) => [{ ...prev[0], amount: totals.grandTotal }]);
    }
  }, [totals.grandTotal, payments.length]);

  const needsDiscountOverride = useMemo(() => {
    if (hasPermission(user, 'SALE_DISCOUNT_APPROVE')) return false;
    if (invoiceDiscount > 0) return true;
    return cart.some(
      (it) =>
        it.discountPercent > 0 ||
        Math.abs(it.unitPrice - round2(it.catalogBasePrice * it.conversionFactor)) > 0.01
    );
  }, [user, cart, invoiceDiscount]);

  const executeCheckout = async (overrideAuth?: { username: string; password: string }) => {
    if (cart.length === 0) {
      toast('Add at least one item to bill', 'error');
      return;
    }

    const totalTendered = round2(payments.reduce((s, p) => s + Number(p.amount || 0), 0));
    if (totalTendered + 0.05 < totals.grandTotal) {
      toast('Payment amounts must cover invoice total (or allocate Credit)', 'error');
      return;
    }

    const hasCredit = payments.some((p) => p.paymentMode === 'CREDIT' && p.amount > 0);
    if (hasCredit && !selectedCustomerId) {
      toast('Select a registered customer for Credit payment', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        customerId: selectedCustomerId || null,
        locationId: activeLocationId || locations[0]?.id,
        idempotencyKey,
        invoiceDiscount: Number(invoiceDiscount || 0),
        items: cart.map((it) => ({
          productId: it.productId,
          unitId: it.unitId,
          quantity: Number(it.quantity),
          unitPrice: Number(it.unitPrice),
          discountPercent: Number(it.discountPercent || 0),
        })),
        payments: payments
          .filter((p) => Number(p.amount) > 0)
          .map((p) => ({
            paymentMode: p.paymentMode,
            amount: Number(p.amount),
            referenceNo: p.referenceNo.trim() || undefined,
          })),
      };
      if (overrideAuth) {
        payload.overrideAuth = overrideAuth;
      }

      const res = await apiFetch<{ sale: SalesInvoice }>('/api/sales', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      let generatedPath: string | null = null;
      try {
        const pdfRes = await saveSaleBillPdf(res.sale, shop);
        if (pdfRes.mode === 'electron' && pdfRes.filePath) {
          generatedPath = pdfRes.filePath;
          const targetPath = pdfRes.filePath;
          toast(`Bill PDF auto-saved: ${pdfRes.fileName}`, 'success', {
            label: 'Open PDF',
            onClick: () => {
              void window.electronAPI?.openBillPdf?.(targetPath);
            },
          });
        } else {
          toast(`Bill PDF downloaded: ${pdfRes.fileName}`, 'success');
        }
      } catch {
        toast(`Invoice ${res.sale.invoice_no} generated (PDF auto-save skipped)`, 'info');
      }

      setSavedPdfPath(generatedPath);
      setCompletedSale(res.sale);
      setCart([]);
      setInvoiceDiscount(0);
      setPayments([{ paymentMode: 'CASH', amount: 0, referenceNo: '' }]);
      setSelectedCustomerId('');
      setIdempotencyKey(crypto.randomUUID());
      setOverrideOpen(false);
      await Promise.all([loadPosData(), refreshNotifications()]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Checkout failed';
      toast(msg, 'error');
      throw err;
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckoutClick = () => {
    if (cart.length === 0) return;
    if (needsDiscountOverride) {
      setOverrideOpen(true);
      return;
    }
    void executeCheckout();
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ customer: Customer }>('/api/customers', {
        method: 'POST',
        body: JSON.stringify(newCust),
      });
      toast(`Customer "${res.customer.name}" added`, 'success');
      setCustomers((prev) => [res.customer, ...prev]);
      setSelectedCustomerId(res.customer.id);
      setCustOpen(false);
      setNewCust({ name: '', phone: '', gstin: '', creditLimit: 0 });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create customer', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
      {/* Left: Catalog Search & Grid */}
      <div className="xl:col-span-7 space-y-4">
        <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && search.trim()) {
                  const exact = products.find(
                    (p) =>
                      p.barcode?.toLowerCase() === search.trim().toLowerCase() ||
                      p.sku.toLowerCase() === search.trim().toLowerCase()
                  );
                  if (exact) {
                    addToCart(exact);
                    setSearch('');
                  } else if (filteredProducts.length === 1) {
                    addToCart(filteredProducts[0]);
                    setSearch('');
                  }
                }
              }}
              placeholder="Scan barcode or search PVC pipes, bolts, tools, SKU (Enter to add)..."
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-[#E2E8F0] rounded-lg text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              autoFocus
            />
          </div>
          {posCategories.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setPosCategory('')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                  posCategory === ''
                    ? 'bg-[#172B4D] text-white'
                    : 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#334E68] hover:bg-slate-100'
                }`}
              >
                All Items
              </button>
              {posCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setPosCategory(cat === posCategory ? '' : cat)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                    posCategory === cat
                      ? 'bg-[#0F766E] text-white'
                      : 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#334E68] hover:bg-slate-100'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[66vh] overflow-y-auto pr-1">
          {filteredProducts.map((p) => {
            const stock = getAvailableBaseStock(p);
            const badge = getCategoryIconMeta(p.category_name);
            const CatIcon = badge.Icon;
            return (
              <button
                key={p.id}
                type="button"
                disabled={stock <= 0}
                onClick={() => addToCart(p)}
                className={`text-left p-3.5 rounded-xl border transition-all ${
                  stock <= 0
                    ? 'bg-[#F8FAFC] border-[#E2E8F0] opacity-55 cursor-not-allowed'
                    : 'bg-white border-[#E2E8F0] hover:border-[#0F766E] hover:shadow-xs'
                }`}
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[#64748B]">
                    <span className={`p-1 rounded border ${badge.bgCls} ${badge.textCls}`}>
                      <CatIcon className="w-3 h-3" />
                    </span>
                    {p.sku}
                  </span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                      stock <= p.reorder_level
                        ? 'bg-[#FFFBEB] text-[#D97706] font-semibold'
                        : 'bg-[#F0FDF4] text-[#15803D]'
                    }`}
                  >
                    {stock} {p.unit_symbol}
                  </span>
                </div>
                <div className="font-semibold text-xs text-[#1E293B] mt-1.5 line-clamp-2 min-h-[32px]">{p.name}</div>
                <div className="flex items-baseline justify-between mt-2">
                  <span className="font-mono font-bold text-sm text-[#172B4D]">{formatCurrency(p.sale_price)}</span>
                  <span className="text-[10px] text-[#64748B]">
                    /{p.unit_symbol} {p.tax_rate > 0 ? `+${p.tax_rate}%` : ''}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Bill Cart & Payments */}
      <div className="xl:col-span-5 bg-white rounded-xl border border-[#E2E8F0] border-t-4 border-t-[#0F766E] shadow-xs p-4 space-y-4">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-[#0F766E]" />
            <h2 className="font-bold text-sm text-[#1E293B]">Sohan Hardware POS Bill ({cart.length} items)</h2>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-xs text-[#64748B] hover:text-[#1E293B] hover:underline"
            >
              Clear
            </button>
          )}
        </div>

        {/* Customer Select */}
        <div className="flex items-center gap-2">
          <select
            value={selectedCustomerId}
            onChange={(e) => setSelectedCustomerId(e.target.value ? Number(e.target.value) : '')}
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
          >
            <option value="">Walk-in Customer</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.phone ? `(${c.phone})` : ''} {c.outstanding_balance > 0 ? `[Due: ₹${c.outstanding_balance}]` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setCustOpen(true)}
            title="Quick add customer"
            className="p-2 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50"
          >
            <UserPlus className="w-4 h-4" />
          </button>
        </div>

        {/* Cart Items */}
        <div className="space-y-2.5 max-h-[34vh] overflow-y-auto pr-1">
          {cart.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Select products on the left or scan barcode to start billing
            </div>
          ) : (
            cart.map((it, idx) => (
              <div key={`${it.productId}-${it.unitId}`} className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{it.name}</div>
                    <div className="text-[10px] font-mono text-slate-400">
                      {it.sku} | GST {it.taxRate}%
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCart((p) => p.filter((_, i) => i !== idx))}
                    className="p-1 text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-12 gap-2 items-center">
                  {/* Unit Selector */}
                  <select
                    value={it.unitId}
                    onChange={(e) => {
                      const nextUid = Number(e.target.value);
                      const opt = it.unitOptions.find((o) => o.unitId === nextUid);
                      if (!opt) return;
                      setCart((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? {
                                ...row,
                                unitId: opt.unitId,
                                unitSymbol: opt.symbol,
                                conversionFactor: opt.factor,
                                decimalAllowed: opt.decimalAllowed,
                                unitPrice: round2(row.catalogBasePrice * opt.factor),
                              }
                            : row
                        )
                      );
                    }}
                    className="col-span-3 px-1.5 py-1 border border-slate-300 rounded bg-white text-[11px]"
                  >
                    {it.unitOptions.map((o) => (
                      <option key={o.unitId} value={o.unitId}>
                        {o.symbol}
                      </option>
                    ))}
                  </select>

                  {/* Qty Controls */}
                  <div className="col-span-4 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setCart((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, quantity: Math.max(it.decimalAllowed ? 0.25 : 1, r.quantity - 1) } : r
                          )
                        )
                      }
                      className="p-1 bg-white border border-slate-300 rounded"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      step={it.decimalAllowed ? '0.001' : '1'}
                      min={it.decimalAllowed ? '0.001' : '1'}
                      value={it.quantity}
                      onChange={(e) => {
                        const q = Number(e.target.value);
                        if (q <= 0) return;
                        if (round3(q * it.conversionFactor) > it.availableBaseStock) {
                          toast('Exceeds available location stock', 'error');
                          return;
                        }
                        setCart((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: q } : r)));
                      }}
                      className="w-full text-center px-1 py-1 border border-slate-300 rounded bg-white font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const nextQ = it.quantity + 1;
                        if (round3(nextQ * it.conversionFactor) > it.availableBaseStock) {
                          toast('Exceeds available location stock', 'error');
                          return;
                        }
                        setCart((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: nextQ } : r)));
                      }}
                      className="p-1 bg-white border border-slate-300 rounded"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Disc % */}
                  <div className="col-span-2">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      title="Line discount %"
                      value={it.discountPercent}
                      onChange={(e) =>
                        setCart((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, discountPercent: Number(e.target.value) } : r))
                        )
                      }
                      className="w-full px-1.5 py-1 border border-slate-300 rounded bg-white font-mono text-right"
                      placeholder="%"
                    />
                  </div>

                  {/* Line Subtotal */}
                  <div className="col-span-3 text-right font-mono font-semibold text-slate-900">
                    {formatCurrency(
                      round2(
                        round2(it.quantity * it.unitPrice) -
                          round2(round2(it.quantity * it.unitPrice) * (it.discountPercent / 100))
                      )
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Summary */}
        <div className="border-t border-slate-200 pt-3 space-y-1.5 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="font-mono">{formatCurrency(totals.subtotal)}</span>
          </div>
          <div className="flex justify-between items-center text-slate-600">
            <span>Extra Invoice Discount (₹)</span>
            <input
              type="number"
              min="0"
              step="1"
              value={invoiceDiscount}
              onChange={(e) => setInvoiceDiscount(Number(e.target.value))}
              className="w-24 px-2 py-1 border border-slate-300 rounded text-right font-mono"
            />
          </div>
          {totals.discountTotal > 0 && (
            <div className="flex justify-between text-emerald-700">
              <span>Total Discount</span>
              <span className="font-mono">-{formatCurrency(totals.discountTotal)}</span>
            </div>
          )}
          <div className="flex justify-between text-slate-600">
            <span>GST Tax</span>
            <span className="font-mono">{formatCurrency(totals.taxTotal)}</span>
          </div>
          <div className="flex justify-between text-base font-bold text-[#1E293B] border-t border-[#E2E8F0] pt-2">
            <span>Grand Total</span>
            <span className="font-mono text-[#172B4D]">{formatCurrency(totals.grandTotal)}</span>
          </div>
        </div>

        {/* Payments */}
        <div className="space-y-2 border-t border-[#E2E8F0] pt-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[#1E293B]">Payment Tender</span>
            <button
              type="button"
              onClick={() =>
                setPayments((prev) => [...prev, { paymentMode: 'UPI', amount: 0, referenceNo: '' }])
              }
              className="text-[#0F766E] font-semibold hover:underline"
            >
              + Split Payment
            </button>
          </div>
          {payments.map((pm, idx) => (
            <div key={idx} className="grid grid-cols-12 gap-2 items-center">
              <select
                value={pm.paymentMode}
                onChange={(e) =>
                  setPayments((prev) =>
                    prev.map((p, i) =>
                      i === idx ? { ...p, paymentMode: e.target.value as PaymentEntry['paymentMode'] } : p
                    )
                  )
                }
                className="col-span-4 px-2 py-1.5 border border-slate-300 rounded bg-white"
              >
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
                <option value="CARD">Card</option>
                <option value="BANK_TRANSFER">Bank</option>
                <option value="CREDIT">Credit (Due)</option>
              </select>
              <input
                type="number"
                step="0.01"
                min="0"
                value={pm.amount}
                onChange={(e) =>
                  setPayments((prev) =>
                    prev.map((p, i) => (i === idx ? { ...p, amount: Number(e.target.value) } : p))
                  )
                }
                className="col-span-4 px-2 py-1.5 border border-slate-300 rounded font-mono text-right"
              />
              <input
                type="text"
                placeholder="Ref #"
                value={pm.referenceNo}
                onChange={(e) =>
                  setPayments((prev) =>
                    prev.map((p, i) => (i === idx ? { ...p, referenceNo: e.target.value } : p))
                  )
                }
                className="col-span-3 px-2 py-1.5 border border-slate-300 rounded"
              />
              {payments.length > 1 && (
                <button
                  type="button"
                  onClick={() => setPayments((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 text-[#64748B] hover:text-[#1E293B] font-bold"
                >
                  ×
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Quick Mode Buttons */}
        <div className="grid grid-cols-3 gap-2 text-xs">
          <button
            type="button"
            onClick={() => setPayments([{ paymentMode: 'CASH', amount: totals.grandTotal, referenceNo: '' }])}
            className="py-1.5 border border-slate-300 rounded-lg flex items-center justify-center gap-1 hover:bg-slate-50"
          >
            <Banknote className="w-3.5 h-3.5 text-[#15803D]" />
            Full Cash
          </button>
          <button
            type="button"
            onClick={() => setPayments([{ paymentMode: 'UPI', amount: totals.grandTotal, referenceNo: '' }])}
            className="py-1.5 border border-[#E2E8F0] rounded-lg flex items-center justify-center gap-1 hover:bg-[#F8FAFC]"
          >
            <Smartphone className="w-3.5 h-3.5 text-[#0F766E]" />
            Full UPI
          </button>
          <button
            type="button"
            onClick={() => setPayments([{ paymentMode: 'CREDIT', amount: totals.grandTotal, referenceNo: '' }])}
            className="py-1.5 border border-[#E2E8F0] rounded-lg flex items-center justify-center gap-1 hover:bg-[#F8FAFC]"
          >
            <CreditCard className="w-3.5 h-3.5 text-[#D97706]" />
            Credit
          </button>
        </div>

        <button
          type="button"
          disabled={cart.length === 0 || submitting}
          onClick={handleCheckoutClick}
          className="w-full py-3 rounded-xl bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4" />
          {submitting
            ? 'Generating Invoice...'
            : needsDiscountOverride
            ? 'Authorize Discount & Generate Bill'
            : 'Complete Sale & Print Bill'}
        </button>
      </div>

      {/* Quick Customer Modal */}
      <Modal open={custOpen} onClose={() => setCustOpen(false)} title="Quick Add Customer" maxWidth="max-w-md">
        <form onSubmit={handleCreateCustomer} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Name *</label>
            <input
              type="text"
              required
              value={newCust.name}
              onChange={(e) => setNewCust((c) => ({ ...c, name: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={newCust.phone}
                onChange={(e) => setNewCust((c) => ({ ...c, phone: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Credit Limit (₹)</label>
              <input
                type="number"
                min="0"
                value={newCust.creditLimit}
                onChange={(e) => setNewCust((c) => ({ ...c, creditLimit: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCustOpen(false)} className="px-4 py-2 bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg">
              Create &amp; Select
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmOverrideModal
        open={overrideOpen}
        title="Discount Approval Required"
        description="A price override or discount was applied. Enter Administrator credentials to approve and bill."
        onClose={() => setOverrideOpen(false)}
        onConfirm={async (auth) => {
          await executeCheckout(auth);
        }}
      />

      <PrintInvoiceModal
        sale={completedSale}
        initialPdfPath={savedPdfPath}
        onClose={() => {
          setCompletedSale(null);
          setSavedPdfPath(null);
        }}
      />
    </div>
  );
}
