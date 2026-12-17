import React, { useCallback, useEffect, useState } from 'react';
import { Warehouse, History, ClipboardCheck, MapPin, Plus, Check, X, Send, Search } from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import type { Product, StockAdjustment, StockBalanceRow, StockLocation, StockMovement } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';
import { hasPermission } from '../utils/permissions';
import { Modal } from '../components/Common/Modal';
import { StatusBadge } from '../components/Common/StatusBadge';

type InvTab = 'balances' | 'movements' | 'adjustments' | 'locations';

export function InventoryPage() {
  const { locations, activeLocationId, toast, refreshBootstrap, refreshNotifications } = useApp();
  const { user } = useAuth();
  const canAdjust = hasPermission(user, 'STOCK_ADJUST');
  const canApprove = hasPermission(user, 'STOCK_ADJUST_APPROVE');

  const [tab, setTab] = useState<InvTab>('balances');
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [movementType, setMovementType] = useState('ALL');

  const [balances, setBalances] = useState<StockBalanceRow[]>([]);
  const [summary, setSummary] = useState({ totalCostValue: 0, totalSaleValue: 0, rowCount: 0 });
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [adjustments, setAdjustments] = useState<StockAdjustment[]>([]);
  const [allLocations, setAllLocations] = useState<StockLocation[]>(locations);
  const [products, setProducts] = useState<Product[]>([]);

  // New Stock Adjustment Modal
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjReason, setAdjReason] = useState('');
  const [adjStatus, setAdjStatus] = useState<'DRAFT' | 'PENDING'>('PENDING');
  const [adjPostNow, setAdjPostNow] = useState(false);
  const [adjLocationId, setAdjLocationId] = useState<number | ''>(activeLocationId || '');
  const [adjItems, setAdjItems] = useState<{ productId: number | ''; quantityDelta: number }[]>([
    { productId: '', quantityDelta: 0 },
  ]);

  // Location Modal
  const [locOpen, setLocOpen] = useState(false);
  const [editLoc, setEditLoc] = useState<StockLocation | null>(null);
  const [locForm, setLocForm] = useState({ code: '', name: '', active: true });

  const loadBalances = useCallback(async () => {
    try {
      const p = new URLSearchParams();
      if (activeLocationId) p.set('locationId', String(activeLocationId));
      if (search.trim()) p.set('search', search.trim());
      if (lowOnly) p.set('lowOnly', 'true');
      const res = await apiFetch<{
        balances: StockBalanceRow[];
        summary: { totalCostValue: number; totalSaleValue: number; rowCount: number };
      }>(`/api/inventory/balances?${p.toString()}`);
      setBalances(res.balances || []);
      setSummary(res.summary || { totalCostValue: 0, totalSaleValue: 0, rowCount: 0 });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load stock balances', 'error');
    }
  }, [activeLocationId, search, lowOnly, toast]);

  const loadMovements = useCallback(async () => {
    try {
      const p = new URLSearchParams();
      if (activeLocationId) p.set('locationId', String(activeLocationId));
      if (movementType !== 'ALL') p.set('movementType', movementType);
      const res = await apiFetch<{ movements: StockMovement[] }>(`/api/inventory/movements?${p.toString()}`);
      setMovements(res.movements || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load movements', 'error');
    }
  }, [activeLocationId, movementType, toast]);

  const loadAdjustments = useCallback(async () => {
    try {
      const [aRes, pRes] = await Promise.all([
        apiFetch<{ adjustments: StockAdjustment[] }>('/api/inventory/adjustments'),
        apiFetch<{ products: Product[] }>('/api/products'),
      ]);
      setAdjustments(aRes.adjustments || []);
      setProducts(pRes.products || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load adjustments', 'error');
    }
  }, [toast]);

  const loadLocations = useCallback(async () => {
    try {
      const res = await apiFetch<{ locations: StockLocation[] }>('/api/inventory/locations');
      setAllLocations(res.locations || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load locations', 'error');
    }
  }, [toast]);

  useEffect(() => {
    if (tab === 'balances') void loadBalances();
    else if (tab === 'movements') void loadMovements();
    else if (tab === 'adjustments') void loadAdjustments();
    else void loadLocations();
  }, [tab, loadBalances, loadMovements, loadAdjustments, loadLocations]);

  const handleCreateAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = adjItems.filter((i) => i.productId && i.quantityDelta !== 0);
    if (!adjReason.trim() || validItems.length === 0) {
      toast('Enter reason and at least one non-zero item delta', 'error');
      return;
    }
    try {
      await apiFetch('/api/inventory/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          reason: adjReason.trim(),
          status: adjStatus,
          postImmediately: adjPostNow,
          locationId: adjLocationId || activeLocationId || locations[0]?.id,
          items: validItems.map((i) => ({ productId: Number(i.productId), quantityDelta: Number(i.quantityDelta) })),
        }),
      });
      toast('Stock adjustment saved', 'success');
      setAdjOpen(false);
      await Promise.all([loadAdjustments(), loadBalances(), refreshNotifications()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Adjustment creation failed', 'error');
    }
  };

  const handleAdjAction = async (id: number, action: 'approve' | 'reject' | 'post') => {
    try {
      await apiFetch(`/api/inventory/adjustments/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ locationId: activeLocationId || locations[0]?.id }),
      });
      toast(`Adjustment ${action}ed`, 'success');
      await Promise.all([loadAdjustments(), loadBalances(), refreshNotifications()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : `Failed to ${action} adjustment`, 'error');
    }
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editLoc) {
        await apiFetch(`/api/inventory/locations/${editLoc.id}`, {
          method: 'PUT',
          body: JSON.stringify(locForm),
        });
        toast('Location updated', 'success');
      } else {
        await apiFetch('/api/inventory/locations', {
          method: 'POST',
          body: JSON.stringify(locForm),
        });
        toast('Location added', 'success');
      }
      setLocOpen(false);
      await Promise.all([loadLocations(), refreshBootstrap()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Location save failed', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Inventory & Stock Control</h1>
          <p className="text-sm text-slate-500">
            Location balances, stock movement ledger, approval-based adjustments & storage locations
          </p>
        </div>

        <div className="flex items-center gap-2">
          {canAdjust && (
            <button
              type="button"
              onClick={() => {
                setAdjReason('');
                setAdjStatus('PENDING');
                setAdjPostNow(false);
                setAdjLocationId(activeLocationId || locations[0]?.id || '');
                setAdjItems([{ productId: products[0]?.id || '', quantityDelta: 0 }]);
                setAdjOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg"
            >
              <Plus className="w-4 h-4" />
              New Adjustment
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {[
          { key: 'balances' as InvTab, label: 'Stock Balances', icon: Warehouse },
          { key: 'movements' as InvTab, label: 'Movements Ledger', icon: History },
          { key: 'adjustments' as InvTab, label: 'Stock Adjustments', icon: ClipboardCheck },
          { key: 'locations' as InvTab, label: 'Stock Locations', icon: MapPin },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
                tab === t.key ? 'bg-[#172B4D] text-white' : 'bg-white border border-[#E2E8F0] text-[#334E68] hover:bg-[#F8FAFC]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'balances' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Tracked Balance Rows</div>
              <div className="text-xl font-bold font-mono text-slate-900 mt-1">{summary.rowCount}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Inventory Valuation (Cost)</div>
              <div className="text-xl font-bold font-mono text-slate-900 mt-1">{formatCurrency(summary.totalCostValue)}</div>
            </div>
            <div className="bg-white rounded-xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Potential Sale Value</div>
              <div className="text-xl font-bold font-mono text-emerald-700 mt-1">{formatCurrency(summary.totalSaleValue)}</div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by product name, SKU or barcode..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
              <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
              Low Stock Only
            </label>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <th className="py-2.5 px-4 text-left font-medium">Location</th>
                  <th className="py-2.5 px-3 text-left font-medium">Product & SKU</th>
                  <th className="py-2.5 px-3 text-right font-medium">On Hand</th>
                  <th className="py-2.5 px-3 text-right font-medium">Reorder</th>
                  <th className="py-2.5 px-3 text-right font-medium">Cost Value</th>
                  <th className="py-2.5 px-4 text-right font-medium">Sale Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {balances.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      No stock balances match filters
                    </td>
                  </tr>
                ) : (
                  balances.map((b) => {
                    const low = Number(b.quantity_on_hand) <= Number(b.reorder_level);
                    return (
                      <tr key={`${b.product_id}-${b.location_id}`} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4 font-mono text-slate-600">{b.location_code}</td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{b.product_name}</div>
                          <div className="text-[10px] font-mono text-slate-400">{b.sku}</div>
                        </td>
                        <td className={`py-2.5 px-3 text-right font-mono font-bold ${low ? 'text-[#D97706]' : 'text-[#1E293B]'}`}>
                          {b.quantity_on_hand} {b.unit_symbol}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-500">{b.reorder_level}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(b.cost_valuation)}</td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold">{formatCurrency(b.sale_valuation)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'movements' && (
        <>
          <div className="bg-white rounded-xl border border-slate-200 p-3 flex items-center gap-3">
            <span className="text-xs font-medium text-slate-700">Movement Type:</span>
            <select
              value={movementType}
              onChange={(e) => setMovementType(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">All Movements</option>
              <option value="OPENING">Opening</option>
              <option value="PURCHASE">Purchase</option>
              <option value="PURCHASE_RETURN">Purchase Return</option>
              <option value="SALE">Sale</option>
              <option value="SALES_RETURN">Sales Return / Void</option>
              <option value="ADJUSTMENT">Adjustment</option>
            </select>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <th className="py-2.5 px-4 text-left font-medium">Date</th>
                  <th className="py-2.5 px-3 text-left font-medium">Product</th>
                  <th className="py-2.5 px-3 text-left font-medium">Location</th>
                  <th className="py-2.5 px-3 text-left font-medium">Type & Reference</th>
                  <th className="py-2.5 px-3 text-right font-medium">Delta</th>
                  <th className="py-2.5 px-4 text-left font-medium">User / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      No stock movements recorded yet
                    </td>
                  </tr>
                ) : (
                  movements.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">{formatDateTime(m.created_at)}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">{m.product_name}</div>
                        <div className="text-[10px] font-mono text-slate-400">{m.sku}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600">{m.location_code}</td>
                      <td className="py-2.5 px-3">
                        <span className="font-semibold text-slate-800">{m.movement_type}</span>
                        <div className="text-[10px] text-slate-400">
                          {m.reference_type} #{m.reference_id || '-'}
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono font-bold ${
                          m.quantity_delta >= 0 ? 'text-[#15803D]' : 'text-[#D97706]'
                        }`}
                      >
                        {m.quantity_delta > 0 ? `+${m.quantity_delta}` : m.quantity_delta} {m.unit_symbol}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">
                        <div>{m.reason || '—'}</div>
                        <div className="text-[10px] text-slate-400">By {m.created_by_name}</div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'adjustments' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2.5 px-4 text-left font-medium">Adj No & Date</th>
                <th className="py-2.5 px-3 text-left font-medium">Reason</th>
                <th className="py-2.5 px-3 text-left font-medium">Items</th>
                <th className="py-2.5 px-3 text-center font-medium">Status</th>
                <th className="py-2.5 px-4 text-right font-medium">Workflow Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {adjustments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    No stock adjustments created yet
                  </td>
                </tr>
              ) : (
                adjustments.map((adj) => (
                  <tr key={adj.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-semibold text-slate-900">{adj.adjustment_no}</div>
                      <div className="text-[10px] text-slate-400">{formatDateTime(adj.created_at)}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="text-slate-900">{adj.reason}</div>
                      <div className="text-[10px] text-slate-400">
                        By {adj.created_by_name}
                        {adj.approved_by_name ? ` | Approved: ${adj.approved_by_name}` : ''}
                      </div>
                    </td>
                    <td className="py-2.5 px-3">
                      {(adj.items || []).map((it, idx) => (
                        <div key={idx} className="font-mono text-[11px]">
                          {it.product_name}:{' '}
                          <span className={it.quantity_delta >= 0 ? 'text-[#15803D] font-semibold' : 'text-[#D97706] font-semibold'}>
                            {it.quantity_delta > 0 ? `+${it.quantity_delta}` : it.quantity_delta} {it.unit_symbol}
                          </span>
                        </div>
                      ))}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={adj.status} />
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1.5">
                      {(adj.status === 'DRAFT' || adj.status === 'PENDING') && canApprove && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleAdjAction(adj.id, 'approve')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#15803D] hover:bg-[#166534] text-white rounded text-[11px] font-medium"
                          >
                            <Check className="w-3 h-3" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleAdjAction(adj.id, 'reject')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#334E68] hover:bg-[#172B4D] text-white rounded text-[11px] font-medium"
                          >
                            <X className="w-3 h-3" />
                            Reject
                          </button>
                        </>
                      )}
                      {adj.status === 'APPROVED' && canApprove && (
                        <button
                          type="button"
                          onClick={() => void handleAdjAction(adj.id, 'post')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0F766E] hover:bg-[#115E59] text-white rounded text-[11px] font-medium"
                        >
                          <Send className="w-3 h-3" />
                          Post to Stock
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'locations' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setEditLoc(null);
                setLocForm({ code: '', name: '', active: true });
                setLocOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#172B4D] hover:bg-[#334E68] text-white rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Stock Location
            </button>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <th className="py-2.5 px-4 text-left font-medium">Code</th>
                  <th className="py-2.5 px-3 text-left font-medium">Location Name</th>
                  <th className="py-2.5 px-3 text-center font-medium">Status</th>
                  <th className="py-2.5 px-4 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {allLocations.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 px-4 font-mono font-semibold">{l.code}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">{l.name}</td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={l.active ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditLoc(l);
                          setLocForm({ code: l.code, name: l.name, active: Boolean(l.active) });
                          setLocOpen(true);
                        }}
                        className="text-xs font-medium text-[#0F766E] hover:underline"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* New Adjustment Modal */}
      <Modal
        open={adjOpen}
        onClose={() => setAdjOpen(false)}
        title="Create Stock Adjustment"
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleCreateAdjustment} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Reason *</label>
            <input
              type="text"
              required
              placeholder="e.g. Physical count variance / Damaged cement bags"
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Initial Status</label>
              <select
                value={adjStatus}
                onChange={(e) => setAdjStatus(e.target.value as 'DRAFT' | 'PENDING')}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="PENDING">PENDING (Submit for Approval)</option>
                <option value="DRAFT">DRAFT</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Posting Location</label>
              <select
                value={adjLocationId}
                onChange={(e) => setAdjLocationId(Number(e.target.value))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code} — {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-800">Adjustment Items (+ increase / - decrease)</span>
              <button
                type="button"
                onClick={() => setAdjItems((p) => [...p, { productId: products[0]?.id || '', quantityDelta: 0 }])}
                className="text-[#0F766E] font-semibold hover:underline"
              >
                + Add Item
              </button>
            </div>
            {adjItems.map((it, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={it.productId}
                  onChange={(e) =>
                    setAdjItems((p) => p.map((x, i) => (i === idx ? { ...x, productId: Number(e.target.value) } : x)))
                  }
                  className="col-span-8 px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Select Product...</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name} ({p.total_stock} {p.unit_symbol})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.001"
                  value={it.quantityDelta}
                  onChange={(e) =>
                    setAdjItems((p) =>
                      p.map((x, i) => (i === idx ? { ...x, quantityDelta: Number(e.target.value) } : x))
                    )
                  }
                  className="col-span-3 px-2.5 py-2 border border-slate-300 rounded-lg font-mono"
                />
                <button
                  type="button"
                  onClick={() => setAdjItems((p) => p.filter((_, i) => i !== idx))}
                  className="col-span-1 text-[#64748B] hover:text-[#1E293B] font-bold"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          {canApprove && (
            <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
              <input type="checkbox" checked={adjPostNow} onChange={(e) => setAdjPostNow(e.target.checked)} />
              Approve &amp; Post immediately to stock balances
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button type="button" onClick={() => setAdjOpen(false)} className="px-4 py-2 bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg">
              Save Adjustment
            </button>
          </div>
        </form>
      </Modal>

      {/* Location Modal */}
      <Modal
        open={locOpen}
        onClose={() => setLocOpen(false)}
        title={editLoc ? 'Edit Stock Location' : 'Add Stock Location'}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveLocation} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Location Code *</label>
            <input
              type="text"
              required
              value={locForm.code}
              onChange={(e) => setLocForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Location Name *</label>
            <input
              type="text"
              required
              value={locForm.name}
              onChange={(e) => setLocForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          {editLoc && (
            <label className="inline-flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={locForm.active}
                onChange={(e) => setLocForm((f) => ({ ...f, active: e.target.checked }))}
              />
              Location active
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setLocOpen(false)} className="px-4 py-2 bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg">
              Save
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
