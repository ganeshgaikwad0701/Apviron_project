import React, { useCallback, useEffect, useState } from 'react';
import { Plus, IndianRupee, FileSpreadsheet, Edit2, Truck } from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import type { PurchaseInvoice, PurchaseReturn, Supplier } from '../types';
import { formatCurrency, formatDate, formatDateTime } from '../utils/format';
import { Modal } from '../components/Common/Modal';
import { StatusBadge } from '../components/Common/StatusBadge';

interface SupplierPaymentRow {
  id: number;
  supplier_id: number;
  purchase_id?: number | null;
  purchase_no?: string | null;
  amount: number;
  payment_mode: string;
  paid_at: string;
}

export function SuppliersPage() {
  const { toast, refreshNotifications } = useApp();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    gstin: '',
    address: '',
    paymentTerms: '',
    active: true,
  });

  const [ledgerData, setLedgerData] = useState<{
    supplier: Supplier;
    purchases: PurchaseInvoice[];
    returns: PurchaseReturn[];
    payments: SupplierPaymentRow[];
  } | null>(null);

  const [payTarget, setPayTarget] = useState<Supplier | null>(null);
  const [payForm, setPayForm] = useState({ amount: 0, paymentMode: 'BANK_TRANSFER' });

  const loadSuppliers = useCallback(async () => {
    try {
      const res = await apiFetch<{ suppliers: Supplier[] }>('/api/suppliers');
      setSuppliers(res.suppliers || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load suppliers', 'error');
    }
  }, [toast]);

  useEffect(() => {
    void loadSuppliers();
  }, [loadSuppliers]);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: '', phone: '', email: '', gstin: '', address: '', paymentTerms: '', active: true });
    setFormOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditing(s);
    setForm({
      name: s.name,
      phone: s.phone || '',
      email: s.email || '',
      gstin: s.gstin || '',
      address: s.address || '',
      paymentTerms: s.payment_terms || '',
      active: Boolean(s.active),
    });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/suppliers/${editing.id}`, { method: 'PUT', body: JSON.stringify(form) });
        toast('Supplier updated', 'success');
      } else {
        await apiFetch('/api/suppliers', { method: 'POST', body: JSON.stringify(form) });
        toast('Supplier created', 'success');
      }
      setFormOpen(false);
      await loadSuppliers();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  const openLedger = async (id: number) => {
    try {
      const res = await apiFetch<{
        supplier: Supplier;
        purchases: PurchaseInvoice[];
        returns: PurchaseReturn[];
        payments: SupplierPaymentRow[];
      }>(`/api/suppliers/${id}/ledger`);
      setLedgerData(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load ledger', 'error');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || payForm.amount <= 0) {
      toast('Enter valid payment amount', 'error');
      return;
    }
    try {
      await apiFetch(`/api/suppliers/${payTarget.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount: Number(payForm.amount), paymentMode: payForm.paymentMode }),
      });
      toast('Supplier payment recorded', 'success');
      setPayTarget(null);
      await Promise.all([loadSuppliers(), refreshNotifications()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Payment failed', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Suppliers & Accounts Payable</h1>
          <p className="text-sm text-slate-500">
            Vendor directory, dynamic payables from posted purchase invoices &amp; returns, and payment settlement
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg"
        >
          <Plus className="w-4 h-4" />
          Add Supplier
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <th className="py-2.5 px-4 text-left font-medium">Supplier Name & Terms</th>
              <th className="py-2.5 px-3 text-left font-medium">Contact & GSTIN</th>
              <th className="py-2.5 px-3 text-right font-medium">Posted Purchases</th>
              <th className="py-2.5 px-3 text-right font-medium">Paid + Returns</th>
              <th className="py-2.5 px-3 text-right font-medium">Balance Due</th>
              <th className="py-2.5 px-3 text-center font-medium">Status</th>
              <th className="py-2.5 px-4 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {suppliers.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-slate-400">
                  <Truck className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  No suppliers added yet.
                </td>
              </tr>
            ) : (
              suppliers.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-900">{s.name}</div>
                    {s.payment_terms && <div className="text-[11px] text-slate-500">Terms: {s.payment_terms}</div>}
                  </td>
                  <td className="py-2.5 px-3">
                    <div>{s.phone || '—'} {s.email ? `| ${s.email}` : ''}</div>
                    {s.gstin && <div className="text-[10px] font-mono text-slate-500">GSTIN: {s.gstin}</div>}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">{formatCurrency(s.total_purchases)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                    {formatCurrency(Number(s.total_paid || 0) + Number(s.total_returns || 0))}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-[#D97706]">
                    {formatCurrency(s.outstanding_balance)}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <StatusBadge status={s.active ? 'ACTIVE' : 'INACTIVE'} />
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => void openLedger(s.id)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-slate-100 hover:bg-slate-200 rounded"
                    >
                      <FileSpreadsheet className="w-3 h-3" />
                      Ledger
                    </button>
                    {s.outstanding_balance > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayTarget(s);
                          setPayForm({ amount: Number(s.outstanding_balance), paymentMode: 'BANK_TRANSFER' });
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] bg-[#15803D] hover:bg-[#166534] text-white rounded"
                      >
                        <IndianRupee className="w-3 h-3" />
                        Pay
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(s)}
                      className="p-1.5 text-[#64748B] hover:text-[#0F766E] hover:bg-[#F0FDFA] rounded"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Supplier Add/Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Supplier — ${editing.name}` : 'Add Supplier'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Supplier Name *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">GSTIN</label>
              <input
                type="text"
                value={form.gstin}
                onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value.toUpperCase() }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Payment Terms</label>
              <input
                type="text"
                placeholder="e.g. Net 30 days"
                value={form.paymentTerms}
                onChange={(e) => setForm((f) => ({ ...f, paymentTerms: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Address</label>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          {editing && (
            <label className="inline-flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))}
              />
              Supplier active
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg">
              Save Supplier
            </button>
          </div>
        </form>
      </Modal>

      {/* Supplier Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Pay Supplier — ${payTarget?.name || ''}`}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4 text-xs">
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex justify-between">
            <span>Current Outstanding</span>
            <span className="font-mono font-bold text-[#D97706]">{formatCurrency(payTarget?.outstanding_balance || 0)}</span>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Payment Amount *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={payForm.amount}
              onChange={(e) => setPayForm((f) => ({ ...f, amount: Number(e.target.value) }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Payment Mode *</label>
            <select
              value={payForm.paymentMode}
              onChange={(e) => setPayForm((f) => ({ ...f, paymentMode: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="CHEQUE">Cheque</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayTarget(null)} className="px-4 py-2 bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 font-semibold bg-[#15803D] hover:bg-[#166534] text-white rounded-lg">
              Confirm Payment
            </button>
          </div>
        </form>
      </Modal>

      {/* Ledger Modal */}
      <Modal
        open={Boolean(ledgerData)}
        onClose={() => setLedgerData(null)}
        title={`Supplier Ledger — ${ledgerData?.supplier.name || ''}`}
        maxWidth="max-w-3xl"
      >
        {ledgerData && (
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex justify-between items-center">
              <span>Net Payable Balance</span>
              <span className="text-base font-mono font-bold text-[#D97706]">
                {formatCurrency(ledgerData.supplier.outstanding_balance)}
              </span>
            </div>

            <div>
              <h4 className="font-semibold text-slate-800 mb-2">Purchase Invoices</h4>
              <table className="w-full border border-slate-200 rounded">
                <thead>
                  <tr className="bg-slate-50 text-slate-500">
                    <th className="py-1.5 px-3 text-left">No</th>
                    <th className="py-1.5 px-3 text-left">Date</th>
                    <th className="py-1.5 px-3 text-center">Status</th>
                    <th className="py-1.5 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerData.purchases.map((p) => (
                    <tr key={p.id}>
                      <td className="py-1.5 px-3 font-mono">{p.purchase_no}</td>
                      <td className="py-1.5 px-3">{formatDate(p.invoice_date)}</td>
                      <td className="py-1.5 px-3 text-center">
                        <StatusBadge status={p.status} />
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono">{formatCurrency(p.total_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h4 className="font-semibold text-slate-800 mb-2">Payments Made</h4>
              <table className="w-full border border-slate-200 rounded">
                <thead>
                  <tr className="bg-slate-50 text-slate-500">
                    <th className="py-1.5 px-3 text-left">Paid At</th>
                    <th className="py-1.5 px-3 text-left">Mode</th>
                    <th className="py-1.5 px-3 text-left">Invoice</th>
                    <th className="py-1.5 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerData.payments.map((pm) => (
                    <tr key={pm.id}>
                      <td className="py-1.5 px-3">{formatDateTime(pm.paid_at)}</td>
                      <td className="py-1.5 px-3 font-mono">{pm.payment_mode}</td>
                      <td className="py-1.5 px-3 font-mono">{pm.purchase_no || 'On Account'}</td>
                      <td className="py-1.5 px-3 text-right font-mono text-emerald-700 font-semibold">
                        {formatCurrency(pm.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
