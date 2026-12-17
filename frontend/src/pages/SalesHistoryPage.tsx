import React, { useCallback, useEffect, useState } from 'react';
import { ReceiptText, RotateCcw, Printer, Download, IndianRupee, Ban, Check, X, Search } from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import type { SalesInvoice, SalesReturn } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';
import { hasPermission } from '../utils/permissions';
import { StatusBadge } from '../components/Common/StatusBadge';
import { Modal } from '../components/Common/Modal';
import { PrintInvoiceModal } from '../components/Common/PrintInvoiceModal';
import { ConfirmOverrideModal } from '../components/Common/ConfirmOverrideModal';
import { downloadSaleBillPdf } from '../utils/receiptPdf';

type SalesTab = 'invoices' | 'returns';

export function SalesHistoryPage() {
  const { shop, locations, activeLocationId, toast, refreshNotifications } = useApp();
  const { user } = useAuth();
  const canApproveReturn = hasPermission(user, 'RETURN_APPROVE');
  const canVoidDirect = hasPermission(user, 'SALE_VOID');

  const [tab, setTab] = useState<SalesTab>('invoices');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [sales, setSales] = useState<SalesInvoice[]>([]);
  const [returns, setReturns] = useState<SalesReturn[]>([]);

  const [printTarget, setPrintTarget] = useState<SalesInvoice | null>(null);

  // Collect Due Payment Modal
  const [payTarget, setPayTarget] = useState<SalesInvoice | null>(null);
  const [payForm, setPayForm] = useState({ amount: 0, paymentMode: 'CASH', referenceNo: '' });

  // Sales Return Request Modal
  const [retTarget, setRetTarget] = useState<SalesInvoice | null>(null);
  const [retReason, setRetReason] = useState('');
  const [retItems, setRetItems] = useState<Record<number, { qty: number; resalable: boolean }>>({});

  // Override Void Modal
  const [voidTarget, setVoidTarget] = useState<SalesInvoice | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const p = new URLSearchParams();
      if (statusFilter !== 'ALL') p.set('status', statusFilter);
      if (search.trim()) p.set('search', search.trim());
      const [sRes, rRes] = await Promise.all([
        apiFetch<{ sales: SalesInvoice[] }>(`/api/sales?${p.toString()}`),
        apiFetch<{ returns: SalesReturn[] }>('/api/sales/returns'),
      ]);
      setSales(sRes.sales || []);
      setReturns(rRes.returns || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load sales', 'error');
    }
  }, [statusFilter, search, toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handlePayDue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || payForm.amount <= 0) return;
    try {
      await apiFetch(`/api/sales/${payTarget.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payForm.amount),
          paymentMode: payForm.paymentMode,
          referenceNo: payForm.referenceNo.trim() || undefined,
        }),
      });
      toast('Payment recorded against invoice', 'success');
      setPayTarget(null);
      await Promise.all([loadAll(), refreshNotifications()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Payment failed', 'error');
    }
  };

  const handleCreateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retTarget) return;
    const lines = Object.entries(retItems)
      .map(([itemId, val]) => ({
        invoiceItemId: Number(itemId),
        quantity: Number(val.qty),
        resalable: val.resalable,
      }))
      .filter((x) => x.quantity > 0);
    if (lines.length === 0) {
      toast('Enter return quantity > 0 for at least one line', 'error');
      return;
    }
    try {
      await apiFetch('/api/sales/returns', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId: retTarget.id,
          reason: retReason.trim() || 'Customer return',
          approveImmediately: canApproveReturn,
          locationId: activeLocationId || locations[0]?.id,
          items: lines,
        }),
      });
      toast(canApproveReturn ? 'Sales return approved & restocked' : 'Sales return submitted for Admin approval', 'success');
      setRetTarget(null);
      await Promise.all([loadAll(), refreshNotifications()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Return failed', 'error');
    }
  };

  const handleReturnDecision = async (retId: number, action: 'approve' | 'reject') => {
    try {
      await apiFetch(`/api/sales/returns/${retId}/${action}`, {
        method: 'POST',
        body: JSON.stringify({ locationId: activeLocationId || locations[0]?.id }),
      });
      toast(`Sales return ${action}ed`, 'success');
      await Promise.all([loadAll(), refreshNotifications()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : `Failed to ${action} return`, 'error');
    }
  };

  const executeVoid = async (inv: SalesInvoice, overrideAuth?: { username: string; password: string }) => {
    await apiFetch(`/api/sales/${inv.id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({
        reason: 'Voided from Sales History',
        locationId: activeLocationId || locations[0]?.id,
        overrideAuth,
      }),
    });
    toast(`Invoice ${inv.invoice_no} cancelled & stock restored`, 'success');
    setVoidTarget(null);
    await Promise.all([loadAll(), refreshNotifications()]);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Sales Invoices &amp; Returns</h1>
        <p className="text-sm text-slate-500">
          Tax invoices, credit due settlements, print previews &amp; sales return approvals
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('invoices')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
              tab === 'invoices' ? 'bg-[#172B4D] text-white' : 'bg-white border border-[#E2E8F0] text-[#334E68]'
            }`}
          >
            <ReceiptText className="w-3.5 h-3.5" />
            Sales Invoices ({sales.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('returns')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
              tab === 'returns' ? 'bg-[#172B4D] text-white' : 'bg-white border border-[#E2E8F0] text-[#334E68]'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Sales Returns ({returns.length})
          </button>
        </div>

        {tab === 'invoices' && (
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search invoice # or customer..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="COMPLETED">Completed</option>
              <option value="PARTIALLY_RETURNED">Partially Returned</option>
              <option value="RETURNED">Returned</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
          </div>
        )}
      </div>

      {tab === 'invoices' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2.5 px-4 text-left font-medium">Invoice No & Date</th>
                <th className="py-2.5 px-3 text-left font-medium">Customer & Cashier</th>
                <th className="py-2.5 px-3 text-right font-medium">Total</th>
                <th className="py-2.5 px-3 text-right font-medium">Paid / Due</th>
                <th className="py-2.5 px-3 text-center font-medium">Status</th>
                <th className="py-2.5 px-4 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sales.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No sales invoices found.
                  </td>
                </tr>
              ) : (
                sales.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-semibold text-slate-900">{inv.invoice_no}</div>
                      <div className="text-[11px] text-slate-500">{formatDateTime(inv.invoice_date)}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900">{inv.customer_name || 'Walk-in Customer'}</div>
                      <div className="text-[10px] text-slate-400">By {inv.created_by_name}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold">{formatCurrency(inv.grand_total)}</td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      <div className="text-[#15803D]">{formatCurrency(inv.paid_amount)}</div>
                      {inv.balance_due > 0 && (
                        <div className="text-[10px] font-bold text-[#D97706]">Due: {formatCurrency(inv.balance_due)}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                      <button
                        type="button"
                        onClick={() => {
                          void downloadSaleBillPdf(inv, shop).then((res) => {
                            if (res.canceled) return;
                            if (res.mode === 'electron' && res.filePath) {
                              const target = res.filePath;
                              toast(`Downloaded ${res.fileName}`, 'success', {
                                label: 'Open PDF',
                                onClick: () => {
                                  void window.electronAPI?.openBillPdf?.(target);
                                },
                              });
                            } else {
                              toast(`Downloaded ${res.fileName}`, 'success');
                            }
                          }).catch((err) => {
                            toast(err instanceof Error ? err.message : 'PDF download failed', 'error');
                          });
                        }}
                        title="Download PDF"
                        className="p-1.5 rounded text-[#0F766E] hover:bg-[#F0FDFA]"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrintTarget(inv)}
                        title="Print Preview"
                        className="p-1.5 rounded text-slate-600 hover:bg-slate-100"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      {inv.balance_due > 0 && inv.status !== 'CANCELLED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayTarget(inv);
                            setPayForm({ amount: Number(inv.balance_due), paymentMode: 'CASH', referenceNo: '' });
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 bg-[#15803D] hover:bg-[#166534] text-white rounded text-[11px]"
                        >
                          <IndianRupee className="w-3 h-3" />
                          Pay
                        </button>
                      )}
                      {(inv.status === 'COMPLETED' || inv.status === 'PARTIALLY_RETURNED') && (
                        <button
                          type="button"
                          onClick={() => {
                            setRetTarget(inv);
                            setRetReason('');
                            const map: Record<number, { qty: number; resalable: boolean }> = {};
                            (inv.items || []).forEach((it) => {
                              map[it.id] = { qty: 0, resalable: true };
                            });
                            setRetItems(map);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-[11px]"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Return
                        </button>
                      )}
                      {inv.status !== 'CANCELLED' && (
                        <button
                          type="button"
                          onClick={() => {
                            if (canVoidDirect) {
                              void executeVoid(inv);
                            } else {
                              setVoidTarget(inv);
                            }
                          }}
                          title="Void Invoice"
                          className="p-1.5 rounded text-[#64748B] hover:text-[#991B1B] hover:bg-[#FEF2F2]"
                        >
                          <Ban className="w-3.5 h-3.5" />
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
                <th className="py-2.5 px-4 text-left font-medium">Return No & Invoice</th>
                <th className="py-2.5 px-3 text-left font-medium">Items Returned</th>
                <th className="py-2.5 px-3 text-left font-medium">Reason & User</th>
                <th className="py-2.5 px-3 text-right font-medium">Refund Total</th>
                <th className="py-2.5 px-3 text-center font-medium">Status</th>
                <th className="py-2.5 px-4 text-right font-medium">Approval</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {returns.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No sales returns submitted yet.
                  </td>
                </tr>
              ) : (
                returns.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-semibold text-slate-900">{r.return_no}</div>
                      <div className="text-[11px] font-mono text-slate-500">Inv: {r.invoice_no}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      {(r.items || []).map((it) => (
                        <div key={it.id} className="font-mono text-[11px]">
                          {it.product_name_snapshot}: {it.quantity} {it.unit_snapshot}{' '}
                          <span className="text-slate-400">({it.resalable ? 'Resalable' : 'Damaged'})</span>
                        </div>
                      ))}
                    </td>
                    <td className="py-2.5 px-3">
                      <div>{r.reason || '—'}</div>
                      <div className="text-[10px] text-slate-400">
                        By {r.created_by_name} | {formatDateTime(r.created_at)}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-[#D97706]">
                      {formatCurrency(r.total_amount)}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                      {r.status === 'PENDING' && canApproveReturn && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleReturnDecision(r.id, 'approve')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#15803D] hover:bg-[#166534] text-white rounded text-[11px]"
                          >
                            <Check className="w-3 h-3" />
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReturnDecision(r.id, 'reject')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#334E68] hover:bg-[#172B4D] text-white rounded text-[11px]"
                          >
                            <X className="w-3 h-3" />
                            Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Collect Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Record Payment — ${payTarget?.invoice_no || ''}`}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handlePayDue} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Amount *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={payTarget?.balance_due}
              required
              value={payForm.amount}
              onChange={(e) => setPayForm((f) => ({ ...f, amount: Number(e.target.value) }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Mode</label>
            <select
              value={payForm.paymentMode}
              onChange={(e) => setPayForm((f) => ({ ...f, paymentMode: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="CARD">Card</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Reference No</label>
            <input
              type="text"
              value={payForm.referenceNo}
              onChange={(e) => setPayForm((f) => ({ ...f, referenceNo: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 font-semibold bg-emerald-600 text-white rounded-lg">
              Confirm Payment
            </button>
          </div>
        </form>
      </Modal>

      {/* Sales Return Modal */}
      <Modal
        open={Boolean(retTarget)}
        onClose={() => setRetTarget(null)}
        title={`Create Sales Return — ${retTarget?.invoice_no || ''}`}
        maxWidth="max-w-2xl"
      >
        {retTarget && (
          <form onSubmit={handleCreateReturn} className="space-y-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Return Reason *</label>
              <input
                type="text"
                required
                placeholder="e.g. Wrong size / Customer cancelled"
                value={retReason}
                onChange={(e) => setRetReason(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>

            <table className="w-full border border-slate-200 rounded">
              <thead>
                <tr className="bg-slate-50 text-slate-500">
                  <th className="py-2 px-3 text-left">Item</th>
                  <th className="py-2 px-3 text-right">Billed Qty</th>
                  <th className="py-2 px-3 text-right">Return Qty</th>
                  <th className="py-2 px-3 text-center">Resalable?</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(retTarget.items || []).map((it) => {
                  const st = retItems[it.id] || { qty: 0, resalable: true };
                  return (
                    <tr key={it.id}>
                      <td className="py-2 px-3 font-medium">{it.product_name_snapshot}</td>
                      <td className="py-2 px-3 text-right font-mono">
                        {it.quantity} {it.unit_snapshot}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <input
                          type="number"
                          step="0.001"
                          min="0"
                          max={it.quantity}
                          value={st.qty}
                          onChange={(e) =>
                            setRetItems((m) => ({ ...m, [it.id]: { ...st, qty: Number(e.target.value) } }))
                          }
                          className="w-24 px-2 py-1 border border-slate-300 rounded text-right font-mono"
                        />
                      </td>
                      <td className="py-2 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={st.resalable}
                          onChange={(e) =>
                            setRetItems((m) => ({ ...m, [it.id]: { ...st, resalable: e.target.checked } }))
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRetTarget(null)} className="px-4 py-2 bg-slate-100 rounded-lg">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 font-semibold bg-[#172B4D] hover:bg-[#334E68] text-white rounded-lg">
                {canApproveReturn ? 'Create & Approve Return' : 'Submit Return Request'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmOverrideModal
        open={Boolean(voidTarget)}
        title={`Void Invoice — ${voidTarget?.invoice_no || ''}`}
        description="Voiding an invoice restores stock and cancels balances. Administrator credentials are required."
        onClose={() => setVoidTarget(null)}
        onConfirm={async (auth) => {
          if (voidTarget) {
            await executeVoid(voidTarget, auth);
          }
        }}
      />

      <PrintInvoiceModal sale={printTarget} onClose={() => setPrintTarget(null)} />
    </div>
  );
}
