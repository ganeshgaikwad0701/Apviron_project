import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  Eye,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import type { Customer, Product, SalesInvoice } from '../types';
import { formatCurrency, formatDateTime, round2, round3 } from '../utils/format';
import { hasPermission } from '../utils/permissions';
import { StatusBadge } from '../components/Common/StatusBadge';
import { PrintInvoiceModal } from '../components/Common/PrintInvoiceModal';
import { downloadSaleBillPdf, saveSaleBillPdf } from '../utils/receiptPdf';

interface BillLine {
  key: string;
  productId: number;
  name: string;
  sku: string;
  unitId: number;
  unitSymbol: string;
  decimalAllowed: boolean;
  conversionFactor: number;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  availableBaseStock: number;
}

type PaymentMode = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'CREDIT';

function formatLiveTimestamp(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function SalesManagementPage() {
  const { shop, locations, activeLocationId, setActivePage, toast, refreshNotifications } = useApp();
  const { user } = useAuth();
  const canManageCustomers = hasPermission(user, 'CUSTOMER_MANAGE');

  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<SalesInvoice[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Customer & bill entry metadata
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('CASH');
  const [liveDate, setLiveDate] = useState(() => formatLiveTimestamp(new Date()));

  // Product picker & quantity
  const [selectedProductId, setSelectedProductId] = useState<number | ''>('');
  const [selectedUnitId, setSelectedUnitId] = useState<number | ''>('');
  const [qtyInput, setQtyInput] = useState<string>('1');

  // Cart & status
  const [cart, setCart] = useState<BillLine[]>([]);
  const [selectedCartKey, setSelectedCartKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());

  // Sales history grid & bill preview/print modal
  const [historySearch, setHistorySearch] = useState('');
  const [selectedSaleId, setSelectedSaleId] = useState<number | null>(null);
  const [modalSale, setModalSale] = useState<SalesInvoice | null>(null);
  const [modalPdfPath, setModalPdfPath] = useState<string | null>(null);
  const [modalAutoPrint, setModalAutoPrint] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => {
      setLiveDate(formatLiveTimestamp(new Date()));
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const loadCatalogAndCustomers = useCallback(async () => {
    try {
      const q = activeLocationId ? `?locationId=${activeLocationId}` : '';
      const [pRes, cRes] = await Promise.all([
        apiFetch<{ products: Product[] }>(`/api/products${q}`),
        apiFetch<{ customers: Customer[] }>('/api/customers'),
      ]);
      const activeProds = (pRes.products || []).filter((p) => Boolean(p.active));
      setProducts(activeProds);
      setCustomers((cRes.customers || []).filter((c) => Boolean(c.active)));

      if (activeProds.length > 0) {
        setSelectedProductId((prev) => prev || activeProds[0].id);
        setSelectedUnitId((prev) => prev || activeProds[0].base_unit_id);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load products catalog', 'error');
    }
  }, [activeLocationId, toast]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const params = new URLSearchParams();
      if (historySearch.trim()) {
        params.set('search', historySearch.trim());
      }
      const qs = params.toString();
      const res = await apiFetch<{ sales: SalesInvoice[] }>(`/api/sales${qs ? `?${qs}` : ''}`);
      const rows = res.sales || [];
      setSales(rows);
      setSelectedSaleId((prev) => {
        if (prev && rows.some((r) => r.id === prev)) return prev;
        return rows[0]?.id ?? null;
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load sales history', 'error');
    } finally {
      setLoadingHistory(false);
    }
  }, [historySearch, toast]);

  useEffect(() => {
    void loadCatalogAndCustomers();
  }, [loadCatalogAndCustomers]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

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

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  const selectedUnitOptions = useMemo(() => {
    if (!selectedProduct) return [];
    return [
      {
        unitId: selectedProduct.base_unit_id,
        symbol: selectedProduct.unit_symbol || 'pcs',
        factor: 1,
        decimalAllowed: Boolean(selectedProduct.decimal_allowed),
      },
      ...(selectedProduct.conversions || []).map((c) => ({
        unitId: c.unit_id,
        symbol: c.unit_symbol || 'alt',
        factor: Number(c.conversion_factor),
        decimalAllowed: Boolean(c.decimal_allowed),
      })),
    ];
  }, [selectedProduct]);

  const activeUnitOption = useMemo(() => {
    if (selectedUnitOptions.length === 0) return null;
    return selectedUnitOptions.find((u) => u.unitId === selectedUnitId) || selectedUnitOptions[0];
  }, [selectedUnitOptions, selectedUnitId]);

  const selectedPrice = useMemo(() => {
    if (!selectedProduct || !activeUnitOption) return 0;
    return round2(Number(selectedProduct.sale_price) * activeUnitOption.factor);
  }, [selectedProduct, activeUnitOption]);

  const selectedAvailableUnitStock = useMemo(() => {
    if (!selectedProduct || !activeUnitOption) return 0;
    const baseAvail = getAvailableBaseStock(selectedProduct);
    return round3(baseAvail / activeUnitOption.factor);
  }, [selectedProduct, activeUnitOption, getAvailableBaseStock]);

  const handleProductChange = (prodIdStr: string) => {
    const pid = prodIdStr ? Number(prodIdStr) : '';
    setSelectedProductId(pid);
    const prod = products.find((p) => p.id === pid);
    setSelectedUnitId(prod ? prod.base_unit_id : '');
    setQtyInput('1');
  };

  const handleCustomerNameChange = (val: string) => {
    setCustomerName(val);
    const matched = customers.find((c) => c.name.trim().toLowerCase() === val.trim().toLowerCase());
    if (matched && matched.phone) {
      setCustomerPhone(matched.phone);
    }
  };

  const handleAddToCart = () => {
    if (!selectedProduct || !activeUnitOption) {
      setStatusMessage({ text: 'Please select a product.', tone: 'error' });
      return;
    }
    const qty = Number(qtyInput);
    if (!Number.isFinite(qty) || qty <= 0) {
      setStatusMessage({ text: 'Quantity must be greater than zero.', tone: 'error' });
      return;
    }
    if (!activeUnitOption.decimalAllowed && !Number.isInteger(qty)) {
      setStatusMessage({ text: `Unit ${activeUnitOption.symbol} requires whole number quantity.`, tone: 'error' });
      return;
    }

    const baseAvail = getAvailableBaseStock(selectedProduct);
    const key = `${selectedProduct.id}-${activeUnitOption.unitId}`;
    const existingCartBaseForProduct = cart
      .filter((it) => it.productId === selectedProduct.id)
      .reduce((sum, it) => sum + round3(it.quantity * it.conversionFactor), 0);

    const addedBase = round3(qty * activeUnitOption.factor);
    if (round3(existingCartBaseForProduct + addedBase) > baseAvail) {
      setStatusMessage({
        text: `Insufficient stock for ${selectedProduct.name} (Available: ${selectedAvailableUnitStock} ${activeUnitOption.symbol}).`,
        tone: 'error',
      });
      toast(`Insufficient stock for ${selectedProduct.name}`, 'error');
      return;
    }

    setCart((prev) => {
      const idx = prev.findIndex((it) => it.key === key);
      if (idx >= 0) {
        return prev.map((it, i) => (i === idx ? { ...it, quantity: round3(it.quantity + qty) } : it));
      }
      return [
        ...prev,
        {
          key,
          productId: selectedProduct.id,
          name: selectedProduct.name,
          sku: selectedProduct.sku,
          unitId: activeUnitOption.unitId,
          unitSymbol: activeUnitOption.symbol,
          decimalAllowed: activeUnitOption.decimalAllowed,
          conversionFactor: activeUnitOption.factor,
          quantity: qty,
          unitPrice: selectedPrice,
          taxRate: Number(selectedProduct.tax_rate || 0),
          availableBaseStock: baseAvail,
        },
      ];
    });
    setSelectedCartKey(key);
    setQtyInput('1');
    setStatusMessage({ text: 'Product added to cart.', tone: 'success' });
  };

  const handleRemoveSelected = () => {
    if (!selectedCartKey) return;
    setCart((prev) => prev.filter((it) => it.key !== selectedCartKey));
    setSelectedCartKey(null);
    setStatusMessage({ text: 'Selected item removed from cart.', tone: 'success' });
  };

  const handleClearCart = () => {
    if (cart.length === 0) return;
    setCart([]);
    setSelectedCartKey(null);
    setStatusMessage({ text: 'Cart cleared.', tone: 'success' });
  };

  const updateCartItemQty = (lineKey: string, delta: number) => {
    setCart((prev) => {
      const target = prev.find((it) => it.key === lineKey);
      if (!target) return prev;
      const nextQty = round3(target.quantity + delta);
      if (nextQty <= 0) {
        if (selectedCartKey === lineKey) setSelectedCartKey(null);
        return prev.filter((it) => it.key !== lineKey);
      }
      const otherBase = prev
        .filter((it) => it.productId === target.productId && it.key !== lineKey)
        .reduce((sum, it) => sum + round3(it.quantity * it.conversionFactor), 0);
      if (round3(otherBase + nextQty * target.conversionFactor) > target.availableBaseStock) {
        toast(`Insufficient stock for ${target.name}`, 'error');
        return prev;
      }
      return prev.map((it) => (it.key === lineKey ? { ...it, quantity: nextQty } : it));
    });
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let taxTotal = 0;
    let grandTotal = 0;
    for (const it of cart) {
      const lineTaxable = round2(it.quantity * it.unitPrice);
      const lineTax = round2(lineTaxable * (it.taxRate / 100));
      const lineTot = round2(lineTaxable + lineTax);
      subtotal = round2(subtotal + lineTaxable);
      taxTotal = round2(taxTotal + lineTax);
      grandTotal = round2(grandTotal + lineTot);
    }
    return { subtotal, taxTotal, grandTotal };
  }, [cart]);

  const resolveCustomerIdForSale = async (): Promise<number | null> => {
    const cleanName = customerName.trim();
    const cleanPhone = customerPhone.trim();
    if (!cleanName && !cleanPhone) return null;

    const existing = customers.find((c) => {
      const nameMatch = cleanName && c.name.trim().toLowerCase() === cleanName.toLowerCase();
      const phoneMatch = cleanPhone && (c.phone || '').trim() === cleanPhone;
      return Boolean(nameMatch || (!cleanName && phoneMatch));
    });
    if (existing) {
      return existing.id;
    }

    if (!canManageCustomers) {
      return null;
    }

    const res = await apiFetch<{ customer: Customer }>('/api/customers', {
      method: 'POST',
      body: JSON.stringify({
        name: cleanName || `Customer ${cleanPhone}`,
        phone: cleanPhone,
        gstin: '',
        creditLimit: 0,
      }),
    });
    setCustomers((prev) => [res.customer, ...prev]);
    return res.customer.id;
  };

  const handleCompleteSale = async () => {
    if (cart.length === 0) {
      setStatusMessage({ text: 'Add at least one item to complete the sale.', tone: 'error' });
      return;
    }

    setSubmitting(true);
    setStatusMessage(null);
    try {
      const resolvedCustomerId = await resolveCustomerIdForSale();
      if (paymentMode === 'CREDIT' && !resolvedCustomerId) {
        setStatusMessage({ text: 'Enter customer name or select a customer for Credit sale.', tone: 'error' });
        setSubmitting(false);
        return;
      }

      const payload = {
        customerId: resolvedCustomerId,
        locationId: activeLocationId || locations[0]?.id,
        idempotencyKey,
        invoiceDiscount: 0,
        items: cart.map((it) => ({
          productId: it.productId,
          unitId: it.unitId,
          quantity: Number(it.quantity),
          unitPrice: Number(it.unitPrice),
          discountPercent: 0,
        })),
        payments: [
          {
            paymentMode,
            amount: totals.grandTotal,
          },
        ],
      };

      const res = await apiFetch<{ sale: SalesInvoice }>('/api/sales', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      let savedPath: string | null = null;
      try {
        const pdfRes = await saveSaleBillPdf(res.sale, shop, 'A4');
        if (pdfRes.mode === 'electron' && pdfRes.filePath) {
          savedPath = pdfRes.filePath;
          const targetPath = pdfRes.filePath;
          toast(`Bill saved: ${pdfRes.fileName}`, 'success', {
            label: 'Open PDF',
            onClick: () => {
              void window.electronAPI?.openBillPdf?.(targetPath);
            },
          });
        } else {
          toast(`Bill downloaded: ${pdfRes.fileName}`, 'success');
        }
      } catch {
        toast(`Bill ${res.sale.invoice_no} created`, 'success');
      }

      setCart([]);
      setSelectedCartKey(null);
      setCustomerName('');
      setCustomerPhone('');
      setPaymentMode('CASH');
      setIdempotencyKey(crypto.randomUUID());
      setStatusMessage({ text: `Sale completed. Bill: ${res.sale.invoice_no}`, tone: 'success' });
      setModalPdfPath(savedPath);

      await Promise.all([loadCatalogAndCustomers(), loadHistory(), refreshNotifications()]);
      setSelectedSaleId(res.sale.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to complete sale';
      setStatusMessage({ text: msg, tone: 'error' });
      toast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedSale = useMemo(
    () => sales.find((s) => s.id === selectedSaleId) || null,
    [sales, selectedSaleId]
  );

  const handleDownloadSelectedPdf = async () => {
    if (!selectedSale) return;
    try {
      const res = await downloadSaleBillPdf(selectedSale, shop, 'A4');
      if (res.canceled) return;
      if (res.mode === 'electron' && res.filePath) {
        const target = res.filePath;
        toast(`Downloaded PDF: ${res.fileName}`, 'success', {
          label: 'Open PDF',
          onClick: () => {
            void window.electronAPI?.openBillPdf?.(target);
          },
        });
      } else {
        toast(`Downloaded ${res.fileName}`, 'success');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'PDF download failed', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Strip */}
      <div className="bg-[#172B4D] text-white rounded-xl px-5 py-3.5 border-b-4 border-[#0F766E] flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div>
          <h1 className="text-lg font-extrabold tracking-wide uppercase">SALES MANAGEMENT</h1>
          <p className="text-xs text-[#CBD5E1] mt-0.5">
            Fast counter billing, itemized bill builder &amp; sales history with instant bill preview and PDF export
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActivePage('dashboard')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#334E68] hover:bg-[#3E5C7A] border border-white/15 text-white transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Dashboard
        </button>
      </div>

      {/* Sales Entry & Current Bill Items */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-4 shadow-xs">
        {/* Customer & Metadata Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Customer Name</label>
            <input
              type="text"
              list="sm-customer-options"
              value={customerName}
              onChange={(e) => handleCustomerNameChange(e.target.value)}
              placeholder="Walk-in or enter customer name..."
              className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg text-[#1E293B] bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            />
            <datalist id="sm-customer-options">
              {customers.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.phone ? `${c.name} (${c.phone})` : c.name}
                </option>
              ))}
            </datalist>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Customer Phone</label>
            <input
              type="text"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="e.g. 9876543210"
              className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg text-[#1E293B] bg-white font-mono focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Payment Mode</label>
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
              className="w-full px-2.5 py-2 text-xs border border-[#E2E8F0] rounded-lg text-[#1E293B] bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="CARD">Card</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CREDIT">Credit</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <div className="text-xs font-semibold text-[#1E293B] mb-1">Sale Date</div>
            <div className="px-3 py-2 text-xs font-mono text-[#334E68] bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              {liveDate}
            </div>
          </div>
        </div>

        {/* Product Selection & Quantity Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end pt-3 border-t border-[#E2E8F0]">
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-[#1E293B] mb-1">Select Product</label>
            <select
              value={selectedProductId}
              onChange={(e) => handleProductChange(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-lg text-[#1E293B] bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            >
              <option value="">Choose a product...</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.sku})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 flex gap-2 items-end">
            <div className="flex-1">
              <label className="block text-xs font-semibold text-[#1E293B] mb-1">Quantity</label>
              <input
                type="number"
                min={activeUnitOption?.decimalAllowed ? '0.001' : '1'}
                step={activeUnitOption?.decimalAllowed ? '0.001' : '1'}
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddToCart();
                  }
                }}
                className="w-full px-3 py-2 text-xs font-mono border border-[#E2E8F0] rounded-lg text-[#1E293B] bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
              />
            </div>
            {selectedUnitOptions.length > 1 && (
              <div className="w-20">
                <label className="block text-xs font-semibold text-[#1E293B] mb-1">Unit</label>
                <select
                  value={activeUnitOption?.unitId || ''}
                  onChange={(e) => setSelectedUnitId(Number(e.target.value))}
                  className="w-full px-2 py-2 text-xs font-mono border border-[#E2E8F0] rounded-lg bg-white text-[#1E293B]"
                >
                  {selectedUnitOptions.map((u) => (
                    <option key={u.unitId} value={u.unitId}>
                      {u.symbol}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={handleAddToCart}
              disabled={!selectedProduct}
              className="w-full py-2 px-3.5 rounded-lg text-xs font-semibold bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add to Cart
            </button>
          </div>

          <div className="md:col-span-3 text-xs font-medium text-[#1E293B] pb-2">
            {selectedProduct && activeUnitOption ? (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>
                  Price: <strong className="font-mono text-[#172B4D]">{formatCurrency(selectedPrice)}</strong>
                </span>
                <span className="text-[#E2E8F0]">|</span>
                <span className={selectedAvailableUnitStock <= 0 ? 'text-[#D97706] font-semibold' : 'text-[#334E68]'}>
                  Available: <strong className="font-mono">{selectedAvailableUnitStock}</strong> {activeUnitOption.symbol}
                </span>
              </div>
            ) : (
              <span className="text-[#64748B]">Select a product to view price &amp; stock</span>
            )}
          </div>
        </div>

        {/* Current Bill Items Table */}
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-[#172B4D]">CURRENT BILL ITEMS</div>
          <div className="border border-[#E2E8F0] rounded-lg overflow-hidden bg-white">
            <div className="overflow-x-auto min-h-[168px]">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                    <th className="py-2 px-3 text-left font-semibold">Product</th>
                    <th className="py-2 px-3 text-right font-semibold">Quantity</th>
                    <th className="py-2 px-3 text-right font-semibold">Unit Price</th>
                    <th className="py-2 px-3 text-right font-semibold">GST %</th>
                    <th className="py-2 px-3 text-right font-semibold">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]/70">
                  {cart.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-[#64748B]">
                        No items added to bill yet. Choose a product and click &ldquo;Add to Cart&rdquo;.
                      </td>
                    </tr>
                  ) : (
                    cart.map((it) => {
                      const isSelected = selectedCartKey === it.key;
                      const lineTaxable = round2(it.quantity * it.unitPrice);
                      const lineTot = round2(lineTaxable + round2(lineTaxable * (it.taxRate / 100)));
                      return (
                        <tr
                          key={it.key}
                          onClick={() => setSelectedCartKey(it.key)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-[#172B4D] text-white' : 'hover:bg-[#F8FAFC] text-[#1E293B]'
                          }`}
                        >
                          <td className="py-2 px-3">
                            <div className="font-semibold">{it.name}</div>
                            <div className={`text-[10px] font-mono ${isSelected ? 'text-[#CBD5E1]' : 'text-[#64748B]'}`}>
                              {it.sku}
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right font-mono">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateCartItemQty(it.key, it.decimalAllowed ? -0.5 : -1);
                                }}
                                className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
                                  isSelected
                                    ? 'bg-[#334E68] text-white hover:bg-[#0F766E]'
                                    : 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#334E68] hover:bg-slate-100'
                                }`}
                                title="Decrease quantity"
                              >
                                -
                              </button>
                              <span>
                                {it.quantity} {it.unitSymbol}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateCartItemQty(it.key, it.decimalAllowed ? 0.5 : 1);
                                }}
                                className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
                                  isSelected
                                    ? 'bg-[#334E68] text-white hover:bg-[#0F766E]'
                                    : 'bg-[#F8FAFC] border border-[#E2E8F0] text-[#334E68] hover:bg-slate-100'
                                }`}
                                title="Increase quantity"
                              >
                                +
                              </button>
                            </div>
                          </td>
                          <td className="py-2 px-3 text-right font-mono">{formatCurrency(it.unitPrice)}</td>
                          <td className="py-2 px-3 text-right font-mono">{it.taxRate}%</td>
                          <td className="py-2 px-3 text-right font-mono font-bold">{formatCurrency(lineTot)}</td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cart Actions & Total Row */}
          <div className="flex flex-wrap items-start justify-between gap-4 pt-2">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!selectedCartKey}
                  onClick={handleRemoveSelected}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#334E68] hover:bg-[#172B4D] disabled:opacity-45 text-white transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove Selected
                </button>
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={handleClearCart}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white border border-[#E2E8F0] hover:bg-[#F8FAFC] disabled:opacity-45 text-[#334E68] transition-colors"
                >
                  Clear Cart
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={cart.length === 0 || submitting}
                  onClick={() => void handleCompleteSale()}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg text-xs font-bold bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-45 text-white transition-colors"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submitting ? 'Creating Bill...' : 'Complete Sale / Create Bill'}
                </button>
                {statusMessage && (
                  <span
                    className={`text-xs font-medium ${
                      statusMessage.tone === 'error' ? 'text-[#991B1B]' : 'text-[#15803D]'
                    }`}
                  >
                    {statusMessage.text}
                  </span>
                )}
              </div>
            </div>

            <div className="text-right">
              <div className="text-xl font-extrabold font-mono text-[#172B4D]">
                TOTAL: {formatCurrency(totals.grandTotal)}
              </div>
              {cart.length > 0 && (
                <div className="text-[11px] font-mono text-[#64748B] mt-0.5">
                  Subtotal: {formatCurrency(totals.subtotal)} | GST: {formatCurrency(totals.taxTotal)}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Inline Sales History Section */}
      <div className="bg-white rounded-xl border border-[#E2E8F0] p-5 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#172B4D]">SALES HISTORY</h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Search bill no, customer, phone..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E2E8F0] rounded-lg text-[#1E293B] bg-[#F8FAFC] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadHistory()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#172B4D] hover:bg-[#334E68] text-white transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
            Refresh History
          </button>
          <button
            type="button"
            disabled={!selectedSale}
            onClick={() => {
              if (!selectedSale) return;
              setModalAutoPrint(false);
              setModalSale(selectedSale);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#334E68] hover:bg-[#172B4D] disabled:opacity-45 text-white transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            Preview Bill
          </button>
          <button
            type="button"
            disabled={!selectedSale}
            onClick={() => {
              if (!selectedSale) return;
              setModalAutoPrint(true);
              setModalSale(selectedSale);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-45 text-white transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Bill
          </button>
          <button
            type="button"
            disabled={!selectedSale}
            onClick={() => void handleDownloadSelectedPdf()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#15803D] hover:bg-[#166534] disabled:opacity-45 text-white transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF
          </button>
        </div>

        <div className="border border-[#E2E8F0] rounded-lg overflow-x-auto max-h-[340px]">
          <table className="w-full text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                <th className="py-2 px-3 text-left font-semibold">Bill Number</th>
                <th className="py-2 px-3 text-left font-semibold">Sale Date</th>
                <th className="py-2 px-3 text-left font-semibold">Customer</th>
                <th className="py-2 px-3 text-left font-semibold">Phone</th>
                <th className="py-2 px-3 text-right font-semibold">Total</th>
                <th className="py-2 px-3 text-center font-semibold">Status</th>
                <th className="py-2 px-3 text-left font-semibold">Created By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]/70">
              {sales.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#64748B]">
                    No sales bills recorded yet.
                  </td>
                </tr>
              ) : (
                sales.map((inv) => {
                  const selected = selectedSaleId === inv.id;
                  return (
                    <tr
                      key={inv.id}
                      onClick={() => setSelectedSaleId(inv.id)}
                      onDoubleClick={() => {
                        setModalAutoPrint(false);
                        setModalSale(inv);
                      }}
                      className={`cursor-pointer transition-colors ${
                        selected ? 'bg-[#172B4D] text-white' : 'hover:bg-[#F8FAFC] text-[#1E293B]'
                      }`}
                    >
                      <td className="py-2 px-3 font-mono font-semibold whitespace-nowrap">{inv.invoice_no}</td>
                      <td className={`py-2 px-3 whitespace-nowrap ${selected ? 'text-[#E2E8F0]' : 'text-[#64748B]'}`}>
                        {formatDateTime(inv.invoice_date)}
                      </td>
                      <td className="py-2 px-3 font-medium">{inv.customer_name || 'Walk-in Customer'}</td>
                      <td className={`py-2 px-3 font-mono ${selected ? 'text-[#E2E8F0]' : 'text-[#64748B]'}`}>
                        {inv.customer_phone || '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold">
                        {formatCurrency(inv.grand_total)}
                      </td>
                      <td className="py-2 px-3 text-center">
                        {selected ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-white/15 text-white border border-white/25">
                            {inv.status.replace(/_/g, ' ')}
                          </span>
                        ) : (
                          <StatusBadge status={inv.status} />
                        )}
                      </td>
                      <td className={`py-2 px-3 ${selected ? 'text-[#E2E8F0]' : 'text-[#64748B]'}`}>
                        {inv.created_by_name}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Preview / Print Customer Sales Bill Modal */}
      <PrintInvoiceModal
        sale={modalSale}
        initialPdfPath={modalPdfPath}
        initialFormat="A4"
        autoPrint={modalAutoPrint}
        onClose={() => {
          setModalSale(null);
          setModalAutoPrint(false);
        }}
      />
    </div>
  );
}
