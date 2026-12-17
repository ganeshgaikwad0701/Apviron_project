import React, { useCallback, useEffect, useState } from 'react';
import { Users, Plus, Edit2, FileSpreadsheet, IndianRupee, Search } from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import type { Customer, SalesInvoice, SalesPayment } from '../types';
import { formatCurrency, formatDateTime } from '../utils/format';
import { Modal } from '../components/Common/Modal';
import { StatusBadge } from '../components/Common/StatusBadge';

export function CustomersPage() {
  const { toast, refreshNotifications } = useApp();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [search, setSearch] = useState('');

  // Customer Form
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    gstin: '',
    address: '',
    creditLimit: 0,
    active: true,
  });

  // Ledger Modal
  const [ledgerData, setLedgerData] = useState<{
    customer: Customer;
    invoices: SalesInvoice[];
    payments: (SalesPayment & { invoice_no?: string })[];
  } | null>(null);

  // Invoice Due Collection Modal
  const [payInvoice, setPayInvoice] = useState<SalesInvoice | null>(null);
  const [payForm, setPayForm] = useState({ amount: 0, paymentMode: 'CASH', referenceNo: '' });

  const loadCustomers = useCallback(async () => {
    try {
      const q = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const res = await apiFetch<{ customers: Customer[] }>(`/api/customers${q}`);
      setCustomers(res.customers || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load customers', 'error');
    }
  }, [search, toast]);

  useEffect(() => {
    void loadCustomers();
  }, [loadCustomers]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        name: form.name.trim(),
        phone: form.phone.trim() || null,
        gstin: form.gstin.trim() || null,
        address: form.address.trim() || null,
        creditLimit: Number(form.creditLimit || 0),
        active: form.active,
      };
      if (editing) {
        await apiFetch(`/api/customers/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Customer updated', 'success');
      } else {
        await apiFetch('/api/customers', { method: 'POST', body: JSON.stringify(payload) });
        toast('Customer created', 'success');
      }
      setFormOpen(false);
      await loadCustomers();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  };

  const openLedger = async (id: number) => {
    try {
      const res = await apiFetch<{
        customer: Customer;
        invoices: SalesInvoice[];
        payments: (SalesPayment & { invoice_no?: string })[];
      }>(`/api/customers/${id}/ledger`);
      setLedgerData(res);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load customer ledger', 'error');
    }
  };

  const handleCollectDue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice || payForm.amount <= 0) return;
    try {
      await apiFetch(`/api/sales/${payInvoice.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payForm.amount),
          paymentMode: payForm.paymentMode,
          referenceNo: payForm.referenceNo.trim() || undefined,
        }),
      });
      toast('Payment recorded against invoice', 'success');
      const cid = ledgerData?.customer.id;
      setPayInvoice(null);
      await Promise.all([loadCustomers(), refreshNotifications(), cid ? openLedger(cid) : Promise.resolve()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to record payment', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Customers &amp; Credit Accounts</h1>
          <p className="text-sm text-slate-500">
            Customer registry, credit limits, invoice-level receivable tracking &amp; due collection
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setForm({ name: '', phone: '', gstin: '', address: '', creditLimit: 0, active: true });
            setFormOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg"
        >
          <Plus className="w-4 h-4" />
          Add Customer
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customers by name, phone or GSTIN..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <th className="py-2.5 px-4 text-left font-medium">Customer Name</th>
              <th className="py-2.5 px-3 text-left font-medium">Phone & GSTIN</th>
              <th className="py-2.5 px-3 text-right font-medium">Invoices</th>
              <th className="py-2.5 px-3 text-right font-medium">Credit Limit</th>
              <th className="py-2.5 px-3 text-right font-medium">Balance Due</th>
              <th className="py-2.5 px-3 text-center font-medium">Status</th>
              <th className="py-2.5 px-4 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {customers.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center text-slate-400">
                  <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  No customers found.
                </td>
              </tr>
            ) : (
              customers.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-900">{c.name}</div>
                    {c.address && <div className="text-[11px] text-slate-500 truncate max-w-xs">{c.address}</div>}
                  </td>
                  <td className="py-2.5 px-3">
                    <div>{c.phone || '—'}</div>
                    {c.gstin && <div className="text-[10px] font-mono text-slate-500">GSTIN: {c.gstin}</div>}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono">{c.invoice_count ?? 0}</td>
                  <td className="py-2.5 px-3 text-right font-mono">
                    {c.credit_limit > 0 ? formatCurrency(c.credit_limit) : 'No Limit'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-[#D97706]">
                    {formatCurrency(c.outstanding_balance)}
                  </td>
                  <td className="py-2.5 px-3 text-center">
                    <StatusBadge status={c.active ? 'ACTIVE' : 'INACTIVE'} />
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1">
                    <button
                      type="button"
                      onClick={() => void openLedger(c.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded text-[11px]"
                    >
                      <FileSpreadsheet className="w-3 h-3" />
                      Ledger &amp; Pay Due
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(c);
                        setForm({
                          name: c.name,
                          phone: c.phone || '',
                          gstin: c.gstin || '',
                          address: c.address || '',
                          creditLimit: Number(c.credit_limit || 0),
                          active: Boolean(c.active),
                        });
                        setFormOpen(true);
                      }}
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

      {/* Add / Edit Customer Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Customer — ${editing.name}` : 'Add Customer'}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Customer Name *</label>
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
              <label className="block font-medium text-slate-700 mb-1">GSTIN</label>
              <input
                type="text"
                value={form.gstin}
                onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value.toUpperCase() }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Credit Limit (0 = Unlimited)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.creditLimit}
              onChange={(e) => setForm((f) => ({ ...f, creditLimit: Number(e.target.value) }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
            />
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
              Customer active
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg">
              Save Customer
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer Ledger Modal */}
      <Modal
        open={Boolean(ledgerData)}
        onClose={() => setLedgerData(null)}
        title={`Customer Ledger — ${ledgerData?.customer.name || ''}`}
        maxWidth="max-w-3xl"
      >
        {ledgerData && (
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex justify-between items-center">
              <span>Outstanding Balance Due</span>
              <span className="text-base font-mono font-bold text-[#D97706]">
                {formatCurrency(ledgerData.customer.outstanding_balance)}
              </span>
            </div>

            <div>
              <h4 className="font-semibold text-slate-800 mb-2">Invoices</h4>
              <table className="w-full border border-slate-200 rounded">
                <thead>
                  <tr className="bg-slate-50 text-slate-500">
                    <th className="py-1.5 px-3 text-left">Invoice No</th>
                    <th className="py-1.5 px-3 text-left">Date</th>
                    <th className="py-1.5 px-3 text-center">Status</th>
                    <th className="py-1.5 px-3 text-right">Total</th>
                    <th className="py-1.5 px-3 text-right">Due</th>
                    <th className="py-1.5 px-3 text-right">Collect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerData.invoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="py-1.5 px-3 font-mono font-semibold">{inv.invoice_no}</td>
                      <td className="py-1.5 px-3">{formatDateTime(inv.invoice_date)}</td>
                      <td className="py-1.5 px-3 text-center">
                        <StatusBadge status={inv.status} />
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono">{formatCurrency(inv.grand_total)}</td>
                      <td className="py-1.5 px-3 text-right font-mono font-semibold text-[#D97706]">
                        {formatCurrency(inv.balance_due)}
                      </td>
                      <td className="py-1.5 px-3 text-right">
                        {inv.balance_due > 0 && inv.status !== 'CANCELLED' && (
                          <button
                            type="button"
                            onClick={() => {
                              setPayInvoice(inv);
                              setPayForm({ amount: Number(inv.balance_due), paymentMode: 'CASH', referenceNo: '' });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#15803D] hover:bg-[#166534] text-white rounded text-[11px]"
                          >
                            <IndianRupee className="w-3 h-3" />
                            Pay
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h4 className="font-semibold text-slate-800 mb-2">Payments History</h4>
              <table className="w-full border border-slate-200 rounded">
                <thead>
                  <tr className="bg-slate-50 text-slate-500">
                    <th className="py-1.5 px-3 text-left">Paid At</th>
                    <th className="py-1.5 px-3 text-left">Invoice No</th>
                    <th className="py-1.5 px-3 text-left">Mode / Ref</th>
                    <th className="py-1.5 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ledgerData.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-1.5 px-3">{formatDateTime(p.paid_at)}</td>
                      <td className="py-1.5 px-3 font-mono">{p.invoice_no}</td>
                      <td className="py-1.5 px-3">
                        {p.payment_mode}
                        {p.reference_no ? ` (${p.reference_no})` : ''}
                      </td>
                      <td className="py-1.5 px-3 text-right font-mono font-semibold text-emerald-700">
                        {formatCurrency(p.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {/* Collect Due Modal */}
      <Modal
        open={Boolean(payInvoice)}
        onClose={() => setPayInvoice(null)}
        title={`Collect Due — ${payInvoice?.invoice_no || ''}`}
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleCollectDue} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Amount *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={payInvoice?.balance_due}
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
            <button type="button" onClick={() => setPayInvoice(null)} className="px-4 py-2 bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 font-semibold bg-emerald-600 text-white rounded-lg">
              Record Payment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
