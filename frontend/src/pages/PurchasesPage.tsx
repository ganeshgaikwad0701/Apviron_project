import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList, RotateCcw, Plus, CheckCircle2, Ban } from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import type { Product, PurchaseInvoice, PurchaseReturn, Supplier } from '../types';
import { formatCurrency, formatDate, formatDateTime, round2 } from '../utils/format';
import { StatusBadge } from '../components/Common/StatusBadge';
import { Modal } from '../components/Common/Modal';

type PurTab = 'invoices' | 'returns';

interface PurchaseFormItem {
  productId: number | '';
  quantity: number;
  unitCost: number;
  discountAmount: number;
  taxAmount: number;
}

export function PurchasesPage() {
  const { locations, activeLocationId, toast, refreshNotifications } = useApp();
  const [tab, setTab] = useState<PurTab>('invoices');

  const [purchases, setPurchases] = useState<PurchaseInvoice[]>([]);
  const [returns, setReturns] = useState<PurchaseReturn[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  // New Purchase Modal
  const [purOpen, setPurOpen] = useState(false);
  const [purForm, setPurForm] = useState({
    supplierId: '' as number | '',
    supplierInvoiceNo: '',
    invoiceDate: new Date().toISOString().slice(0, 10),
    locationId: '' as number | '',
    postImmediately: true,
    paidAmount: 0,
    paymentMode: 'BANK_TRANSFER',
  });
  const [purItems, setPurItems] = useState<PurchaseFormItem[]>([
    { productId: '', quantity: 1, unitCost: 0, discountAmount: 0, taxAmount: 0 },
  ]);

  // Purchase Return Modal
  const [retTarget, setRetTarget] = useState<PurchaseInvoice | null>(null);
  const [retQtys, setRetQtys] = useState<Record<number, number>>({});

  const loadAll = useCallback(async () => {
    try {
      const [pRes, rRes, sRes, prRes] = await Promise.all([
        apiFetch<{ purchases: PurchaseInvoice[] }>('/api/purchases'),
        apiFetch<{ returns: PurchaseReturn[] }>('/api/purchases/returns'),
        apiFetch<{ suppliers: Supplier[] }>('/api/suppliers'),
        apiFetch<{ products: Product[] }>('/api/products'),
      ]);
      setPurchases(pRes.purchases || []);
      setReturns(rRes.returns || []);
      setSuppliers(sRes.suppliers || []);
      setProducts(prRes.products || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load purchases', 'error');
    }
  }, [toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openNewPurchase = () => {
    const activeSups = suppliers.filter((s) => Boolean(s.active));
    const firstProd = products[0];
    setPurForm({
      supplierId: activeSups[0]?.id || '',
      supplierInvoiceNo: '',
      invoiceDate: new Date().toISOString().slice(0, 10),
      locationId: activeLocationId || locations[0]?.id || '',
      postImmediately: true,
      paidAmount: 0,
      paymentMode: 'BANK_TRANSFER',
    });
    setPurItems([
      {
        productId: firstProd?.id || '',
        quantity: 1,
        unitCost: Number(firstProd?.purchase_cost || 0),
        discountAmount: 0,
        taxAmount: 0,
      },
    ]);
    setPurOpen(true);
  };

  const purchaseTotalPreview = purItems.reduce((sum, it) => {
    const line = Math.max(0, Number(it.quantity) * Number(it.unitCost) - Number(it.discountAmount)) + Number(it.taxAmount);
    return round2(sum + line);
  }, 0);

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    const valid = purItems.filter((i) => i.productId && i.quantity > 0);
    if (!purForm.supplierId || valid.length === 0) {
      toast('Select supplier and add at least one product line', 'error');
      return;
    }
    try {
      await apiFetch('/api/purchases', {
        method: 'POST',
        body: JSON.stringify({
          supplierId: Number(purForm.supplierId),
          supplierInvoiceNo: purForm.supplierInvoiceNo.trim(),
          invoiceDate: purForm.invoiceDate,
          locationId: Number(purForm.locationId || activeLocationId || locations[0]?.id),
          postImmediately: purForm.postImmediately,
          paidAmount: Number(purForm.paidAmount || 0),
          paymentMode: purForm.paymentMode,
          items: valid.map((i) => ({
            productId: Number(i.productId),
            quantity: Number(i.quantity),
            unitCost: Number(i.unitCost),
            discountAmount: Number(i.discountAmount || 0),
            taxAmount: Number(i.taxAmount || 0),
          })),
        }),
      });
      toast(purForm.postImmediately ? 'Purchase posted to stock' : 'Draft purchase saved', 'success');
      setPurOpen(false);
      await Promise.all([loadAll(), refreshNotifications()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create purchase', 'error');
    }
  };

  const handleInvoiceAction = async (id: number, action: 'post' | 'cancel') => {
    try {
      await apiFetch(`/api/purchases/${id}/${action}`, { method: 'POST' });
      toast(action === 'post' ? 'Purchase posted & stock increased' : 'Purchase cancelled', 'success');
      await Promise.all([loadAll(), refreshNotifications()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : `Failed to ${action} purchase`, 'error');
    }
  };

  const handleCreateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retTarget) return;
    const items = (retTarget.items || [])
      .map((it) => ({
        productId: it.product_id,
        quantity: Number(retQtys[it.product_id] || 0),
        unitCost: Number(it.unit_cost),
      }))
      .filter((it) => it.quantity > 0);
    if (items.length === 0) {
      toast('Enter return quantity > 0 for at least one line item', 'error');
      return;
    }
    try {
      await apiFetch('/api/purchases/returns', {
        method: 'POST',
        body: JSON.stringify({
          purchaseId: retTarget.id,
          postImmediately: true,
          items,
        }),
      });
      toast('Purchase return posted & stock reduced', 'success');
      setRetTarget(null);
      await Promise.all([loadAll(), refreshNotifications()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Purchase return failed', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Purchases &amp; Supplier Returns</h1>
          <p className="text-sm text-slate-500">
            Record supplier purchase invoices (Draft / Posted), update stock cost &amp; issue purchase returns
          </p>
        </div>

        <button
          type="button"
          onClick={openNewPurchase}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg"
        >
          <Plus className="w-4 h-4" />
          Record Purchase Invoice
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setTab('invoices')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
            tab === 'invoices' ? 'bg-[#172B4D] text-white' : 'bg-white border border-[#E2E8F0] text-[#334E68]'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5" />
          Purchase Invoices ({purchases.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('returns')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
            tab === 'returns' ? 'bg-[#172B4D] text-white' : 'bg-white border border-[#E2E8F0] text-[#334E68]'
          }`}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Purchase Returns ({returns.length})
        </button>
      </div>

      {tab === 'invoices' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2.5 px-4 text-left font-medium">Purchase No & Date</th>
                <th className="py-2.5 px-3 text-left font-medium">Supplier & Inv Ref</th>
                <th className="py-2.5 px-3 text-left font-medium">Location</th>
                <th className="py-2.5 px-3 text-right font-medium">Items</th>
                <th className="py-2.5 px-3 text-right font-medium">Total</th>
                <th className="py-2.5 px-3 text-center font-medium">Status</th>
                <th className="py-2.5 px-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {purchases.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No purchase invoices recorded yet.
                  </td>
                </tr>
              ) : (
                purchases.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-semibold text-slate-900">{p.purchase_no}</div>
                      <div className="text-[11px] text-slate-500">{formatDate(p.invoice_date)}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{p.supplier_name}</div>
                      {p.supplier_invoice_no && (
                        <div className="text-[10px] font-mono text-slate-500">Ref: {p.supplier_invoice_no}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{p.location_name || 'Main Shop'}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{(p.items || []).length}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold">{formatCurrency(p.total_amount)}</td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                      {p.status === 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() => void handleInvoiceAction(p.id, 'post')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 text-white rounded text-[11px] font-medium"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Post
                        </button>
                      )}
                      {p.status === 'POSTED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRetTarget(p);
                            const init: Record<number, number> = {};
                            (p.items || []).forEach((it) => {
                              init[it.product_id] = 0;
                            });
                            setRetQtys(init);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded text-[11px]"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Return
                        </button>
                      )}
                      {p.status !== 'CANCELLED' && (
                        <button
                          type="button"
                          onClick={() => void handleInvoiceAction(p.id, 'cancel')}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[#64748B] hover:text-[#991B1B] hover:bg-[#FEF2F2] rounded text-[11px]"
                        >
                          <Ban className="w-3 h-3" />
                          Cancel
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2.5 px-4 text-left font-medium">Return No</th>
                <th className="py-2.5 px-3 text-left font-medium">Original Purchase & Supplier</th>
                <th className="py-2.5 px-3 text-left font-medium">Items</th>
                <th className="py-2.5 px-3 text-center font-medium">Status</th>
                <th className="py-2.5 px-4 text-right font-medium">Total Credit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {returns.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-400">
                    No purchase returns recorded yet.
                  </td>
                </tr>
              ) : (
                returns.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-semibold text-slate-900">{r.return_no}</div>
                      <div className="text-[10px] text-slate-400">{formatDateTime(r.created_at)}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{r.supplier_name}</div>
                      <div className="text-[11px] font-mono text-slate-500">Purchase: {r.purchase_no}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      {(r.items || []).map((it) => (
                        <div key={it.id} className="font-mono text-[11px]">
                          {it.product_name}: {it.quantity} {it.unit_symbol} @ {formatCurrency(it.unit_cost)}
                        </div>
                      ))}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold text-[#D97706]">
                      {formatCurrency(r.total_amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* New Purchase Invoice Modal */}
      <Modal
        open={purOpen}
        onClose={() => setPurOpen(false)}
        title="Record Supplier Purchase Invoice"
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleCreatePurchase} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Supplier *</label>
              <select
                required
                value={purForm.supplierId}
                onChange={(e) => setPurForm((f) => ({ ...f, supplierId: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select Supplier...</option>
                {suppliers
                  .filter((s) => Boolean(s.active))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Vendor Inv No</label>
              <input
                type="text"
                value={purForm.supplierInvoiceNo}
                onChange={(e) => setPurForm((f) => ({ ...f, supplierInvoiceNo: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Invoice Date *</label>
              <input
                type="date"
                required
                value={purForm.invoiceDate}
                onChange={(e) => setPurForm((f) => ({ ...f, invoiceDate: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Receiving Location *</label>
              <select
                value={purForm.locationId}
                onChange={(e) => setPurForm((f) => ({ ...f, locationId: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code} — {l.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Initial Payment</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={purForm.paidAmount}
                onChange={(e) => setPurForm((f) => ({ ...f, paidAmount: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Payment Mode</label>
              <select
                value={purForm.paymentMode}
                onChange={(e) => setPurForm((f) => ({ ...f, paymentMode: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CASH">Cash</option>
                <option value="UPI">UPI</option>
              </select>
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-2 border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">Purchase Line Items</span>
              <button
                type="button"
                onClick={() =>
                  setPurItems((prev) => [
                    ...prev,
                    { productId: products[0]?.id || '', quantity: 1, unitCost: 0, discountAmount: 0, taxAmount: 0 },
                  ])
                }
                className="text-[#0F766E] font-semibold hover:underline"
              >
                + Add Line Item
              </button>
            </div>

            {purItems.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={it.productId}
                  onChange={(e) => {
                    const pid = Number(e.target.value);
                    const p = products.find((x) => x.id === pid);
                    setPurItems((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? { ...row, productId: pid, unitCost: p ? Number(p.purchase_cost || 0) : row.unitCost }
                          : row
                      )
                    );
                  }}
                  className="col-span-5 px-2 py-1.5 border border-slate-300 rounded bg-white"
                >
                  <option value="">Select Product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.001"
                  min="0.001"
                  placeholder="Qty"
                  value={it.quantity}
                  onChange={(e) =>
                    setPurItems((prev) => prev.map((r, i) => (i === idx ? { ...r, quantity: Number(e.target.value) } : r)))
                  }
                  className="col-span-2 px-2 py-1.5 border border-slate-300 rounded font-mono"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Cost"
                  value={it.unitCost}
                  onChange={(e) =>
                    setPurItems((prev) => prev.map((r, i) => (i === idx ? { ...r, unitCost: Number(e.target.value) } : r)))
                  }
                  className="col-span-2 px-2 py-1.5 border border-slate-300 rounded font-mono"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Tax"
                  value={it.taxAmount}
                  onChange={(e) =>
                    setPurItems((prev) => prev.map((r, i) => (i === idx ? { ...r, taxAmount: Number(e.target.value) } : r)))
                  }
                  className="col-span-2 px-2 py-1.5 border border-slate-300 rounded font-mono"
                />
                <button
                  type="button"
                  onClick={() => setPurItems((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 text-[#64748B] hover:text-[#1E293B] font-bold"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between pt-3 border-t border-slate-200 gap-3">
            <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={purForm.postImmediately}
                onChange={(e) => setPurForm((f) => ({ ...f, postImmediately: e.target.checked }))}
              />
              Post immediately to stock &amp; update cost price
            </label>
            <div className="text-sm font-bold font-mono text-slate-900">
              Invoice Total: {formatCurrency(purchaseTotalPreview)}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPurOpen(false)} className="px-4 py-2 bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg">
              Save Purchase
            </button>
          </div>
        </form>
      </Modal>

      {/* Purchase Return Modal */}
      <Modal
        open={Boolean(retTarget)}
        onClose={() => setRetTarget(null)}
        title={`Purchase Return — ${retTarget?.purchase_no || ''}`}
        maxWidth="max-w-xl"
      >
        {retTarget && (
          <form onSubmit={handleCreateReturn} className="space-y-4 text-xs">
            <table className="w-full border border-slate-200 rounded">
              <thead>
                <tr className="bg-slate-50 text-slate-500">
                  <th className="py-2 px-3 text-left">Item</th>
                  <th className="py-2 px-3 text-right">Billed Qty</th>
                  <th className="py-2 px-3 text-right">Unit Cost</th>
                  <th className="py-2 px-3 text-right">Return Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(retTarget.items || []).map((it) => (
                  <tr key={it.product_id}>
                    <td className="py-2 px-3 font-medium">{it.product_name}</td>
                    <td className="py-2 px-3 text-right font-mono">
                      {it.quantity} {it.unit_symbol}
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{formatCurrency(it.unit_cost)}</td>
                    <td className="py-2 px-3 text-right">
                      <input
                        type="number"
                        step="0.001"
                        min="0"
                        max={it.quantity}
                        value={retQtys[it.product_id] ?? 0}
                        onChange={(e) =>
                          setRetQtys((q) => ({ ...q, [it.product_id]: Number(e.target.value) }))
                        }
                        className="w-24 px-2 py-1 border border-slate-300 rounded text-right font-mono"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRetTarget(null)} className="px-4 py-2 bg-slate-100 rounded-lg">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 font-semibold bg-[#172B4D] hover:bg-[#334E68] text-white rounded-lg">
                Post Purchase Return
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
