import React, { useCallback, useEffect, useState } from 'react';
import { Store, Hash, Users, ShieldCheck, History, FileSpreadsheet, Plus, Edit2, Save } from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import type {
  AuditLogRow,
  ImportJobRow,
  InvoiceSequence,
  PermissionDefinition,
  PrintFormat,
  RoleDefinition,
  ShopSettings,
  UserAccountRow,
  UserRole,
} from '../types';
import { formatDateTime } from '../utils/format';
import { Modal } from '../components/Common/Modal';
import { StatusBadge } from '../components/Common/StatusBadge';

type SetTab = 'shop' | 'sequences' | 'users' | 'roles' | 'audit' | 'imports';

const SELLER_ELIGIBLE = new Set([
  'PRODUCT_VIEW',
  'PRODUCT_MANAGE',
  'CUSTOMER_MANAGE',
  'SALE_CREATE',
  'SALE_VIEW',
  'RETURN_CREATE',
]);

export function SettingsPage() {
  const { toast, refreshBootstrap } = useApp();
  const [tab, setTab] = useState<SetTab>('shop');

  const [shopForm, setShopForm] = useState({
    shop_name: '',
    address: '',
    phone: '',
    gstin: '',
    invoice_prefix: 'INV',
    print_format: 'THERMAL_80' as PrintFormat,
    logo_path: '',
    bill_footer: '',
  });
  const [sequences, setSequences] = useState<InvoiceSequence[]>([]);
  const [seqEdits, setSeqEdits] = useState<Record<number, number>>({});

  const [users, setUsers] = useState<UserAccountRow[]>([]);
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [allPerms, setAllPerms] = useState<PermissionDefinition[]>([]);
  const [sellerPerms, setSellerPerms] = useState<string[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [auditEntityFilter, setAuditEntityFilter] = useState('ALL');
  const [imports, setImports] = useState<ImportJobRow[]>([]);

  // User Modal
  const [userOpen, setUserOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserAccountRow | null>(null);
  const [userForm, setUserForm] = useState({
    username: '',
    fullName: '',
    role: 'SELLER' as UserRole,
    password: '',
    active: true,
  });

  const loadShopAndSeq = useCallback(async () => {
    try {
      const res = await apiFetch<{ shop: ShopSettings; sequences: InvoiceSequence[] }>('/api/settings');
      if (res.shop) {
        setShopForm({
          shop_name: res.shop.shop_name || '',
          address: res.shop.address || '',
          phone: res.shop.phone || '',
          gstin: res.shop.gstin || '',
          invoice_prefix: res.shop.invoice_prefix || 'INV',
          print_format: res.shop.print_format || 'THERMAL_80',
          logo_path: res.shop.logo_path || '',
          bill_footer: res.shop.bill_footer || '',
        });
      }
      const seqs = res.sequences || [];
      setSequences(seqs);
      const map: Record<number, number> = {};
      seqs.forEach((s) => {
        map[s.id] = Number(s.last_number || 0);
      });
      setSeqEdits(map);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load shop settings', 'error');
    }
  }, [toast]);

  const loadUsersAndRoles = useCallback(async () => {
    try {
      const [uRes, rRes] = await Promise.all([
        apiFetch<{ users: UserAccountRow[] }>('/api/settings/users'),
        apiFetch<{ roles: RoleDefinition[]; permissions: PermissionDefinition[] }>('/api/settings/roles'),
      ]);
      setUsers(uRes.users || []);
      const rList = rRes.roles || [];
      setRoles(rList);
      setAllPerms(rRes.permissions || []);
      const seller = rList.find((r) => r.role_code === 'SELLER');
      if (seller) setSellerPerms(seller.permissions || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load users & roles', 'error');
    }
  }, [toast]);

  const loadAudit = useCallback(async () => {
    try {
      const q = auditEntityFilter !== 'ALL' ? `?entityType=${auditEntityFilter}` : '';
      const res = await apiFetch<{ logs: AuditLogRow[] }>(`/api/settings/audit-logs${q}`);
      setAuditLogs(res.logs || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load audit logs', 'error');
    }
  }, [auditEntityFilter, toast]);

  const loadImports = useCallback(async () => {
    try {
      const res = await apiFetch<{ imports: ImportJobRow[] }>('/api/settings/imports');
      setImports(res.imports || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load import jobs', 'error');
    }
  }, [toast]);

  useEffect(() => {
    if (tab === 'shop' || tab === 'sequences') void loadShopAndSeq();
    else if (tab === 'users' || tab === 'roles') void loadUsersAndRoles();
    else if (tab === 'audit') void loadAudit();
    else void loadImports();
  }, [tab, loadShopAndSeq, loadUsersAndRoles, loadAudit, loadImports]);

  const saveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/settings/shop', { method: 'PUT', body: JSON.stringify(shopForm) });
      toast('Shop settings saved', 'success');
      await refreshBootstrap();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save shop settings', 'error');
    }
  };

  const saveSequence = async (id: number) => {
    try {
      await apiFetch(`/api/settings/sequences/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ lastNumber: Number(seqEdits[id] ?? 0) }),
      });
      toast('Sequence counter updated', 'success');
      await loadShopAndSeq();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update sequence', 'error');
    }
  };

  const saveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editUser) {
        await apiFetch(`/api/settings/users/${editUser.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            fullName: userForm.fullName.trim(),
            role: userForm.role,
            password: userForm.password || undefined,
            active: userForm.active,
          }),
        });
        toast('User updated', 'success');
      } else {
        await apiFetch('/api/settings/users', {
          method: 'POST',
          body: JSON.stringify({
            username: userForm.username.trim(),
            fullName: userForm.fullName.trim(),
            role: userForm.role,
            password: userForm.password,
            active: userForm.active,
          }),
        });
        toast('User created', 'success');
      }
      setUserOpen(false);
      await loadUsersAndRoles();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save user', 'error');
    }
  };

  const saveSellerPerms = async () => {
    const seller = roles.find((r) => r.role_code === 'SELLER');
    if (!seller) return;
    try {
      await apiFetch(`/api/settings/roles/${seller.id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissions: sellerPerms }),
      });
      toast('Seller role permissions updated', 'success');
      await loadUsersAndRoles();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update permissions', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">Settings, Users &amp; Governance</h1>
        <p className="text-sm text-slate-500">
          Shop profile, invoice number sequences, Admin &amp; Seller user access, role permissions, audit logs &amp; import jobs
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {[
          { key: 'shop' as SetTab, label: 'Shop Profile', icon: Store },
          { key: 'sequences' as SetTab, label: 'Invoice Sequences', icon: Hash },
          { key: 'users' as SetTab, label: 'Users (Admin / Seller)', icon: Users },
          { key: 'roles' as SetTab, label: 'Role Permissions', icon: ShieldCheck },
          { key: 'audit' as SetTab, label: 'Audit Logs', icon: History },
          { key: 'imports' as SetTab, label: 'CSV Import Jobs', icon: FileSpreadsheet },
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

      {tab === 'shop' && (
        <form onSubmit={saveShop} className="bg-white rounded-xl border border-slate-200 p-6 max-w-2xl space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Shop Name *</label>
              <input
                type="text"
                required
                value={shopForm.shop_name}
                onChange={(e) => setShopForm((s) => ({ ...s, shop_name: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={shopForm.phone}
                onChange={(e) => setShopForm((s) => ({ ...s, phone: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">GSTIN</label>
              <input
                type="text"
                value={shopForm.gstin}
                onChange={(e) => setShopForm((s) => ({ ...s, gstin: e.target.value.toUpperCase() }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Invoice Prefix *</label>
              <input
                type="text"
                required
                value={shopForm.invoice_prefix}
                onChange={(e) => setShopForm((s) => ({ ...s, invoice_prefix: e.target.value.toUpperCase() }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Default Print Format</label>
              <select
                value={shopForm.print_format}
                onChange={(e) => setShopForm((s) => ({ ...s, print_format: e.target.value as PrintFormat }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="THERMAL_80">THERMAL 80mm</option>
                <option value="THERMAL_58">THERMAL 58mm</option>
                <option value="A4">A4 Tax Layout</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Shop Address</label>
            <textarea
              rows={2}
              value={shopForm.address}
              onChange={(e) => setShopForm((s) => ({ ...s, address: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Bill Footer / Declaration</label>
            <input
              type="text"
              value={shopForm.bill_footer}
              onChange={(e) => setShopForm((s) => ({ ...s, bill_footer: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg"
          >
            <Save className="w-3.5 h-3.5" />
            Save Shop Profile
          </button>
        </form>
      )}

      {tab === 'sequences' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto max-w-2xl">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2.5 px-4 text-left">Document Type</th>
                <th className="py-2.5 px-3 text-left">Financial Year</th>
                <th className="py-2.5 px-3 text-right">Last Issued No</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sequences.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{s.document_type}</td>
                  <td className="py-2.5 px-3 font-mono">{s.financial_year}</td>
                  <td className="py-2.5 px-3 text-right">
                    <input
                      type="number"
                      min="0"
                      value={seqEdits[s.id] ?? s.last_number}
                      onChange={(e) => setSeqEdits((m) => ({ ...m, [s.id]: Number(e.target.value) }))}
                      className="w-24 px-2 py-1 border border-slate-300 rounded font-mono text-right"
                    />
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => void saveSequence(s.id)}
                      className="px-3 py-1 bg-[#172B4D] hover:bg-[#334E68] text-white rounded text-[11px] font-semibold"
                    >
                      Update
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'users' && (
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setEditUser(null);
                setUserForm({ username: '', fullName: '', role: 'SELLER', password: '', active: true });
                setUserOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg"
            >
              <Plus className="w-4 h-4" />
              Create User
            </button>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <th className="py-2.5 px-4 text-left">Username & Full Name</th>
                  <th className="py-2.5 px-3 text-center">Role</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-left">Last Login</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900">{u.full_name}</div>
                      <div className="text-[11px] font-mono text-slate-400">@{u.username}</div>
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-semibold">{u.role_code}</td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={u.active ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{formatDateTime(u.last_login_at)}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditUser(u);
                          setUserForm({
                            username: u.username,
                            fullName: u.full_name,
                            role: u.role_code,
                            password: '',
                            active: Boolean(u.active),
                          });
                          setUserOpen(true);
                        }}
                        className="p-1.5 text-[#64748B] hover:text-[#0F766E] hover:bg-[#F0FDFA] rounded"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'roles' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h3 className="font-bold text-sm text-slate-900">ADMIN Role (Full Access)</h3>
            <p className="text-slate-500">Administrator retains all 19 permissions and exclusive access to masters, stock adjustments, purchasing, reports &amp; system settings.</p>
            <div className="flex flex-wrap gap-1.5">
              {allPerms.map((p) => (
                <span key={p.id} className="px-2 py-1 rounded bg-slate-100 text-slate-700 font-mono text-[10px]">
                  {p.permission_code}
                </span>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">SELLER Role Permissions</h3>
              <button
                type="button"
                onClick={() => void saveSellerPerms()}
                className="px-3 py-1.5 bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold rounded-lg"
              >
                Save Seller Matrix
              </button>
            </div>
            <p className="text-slate-500">Toggle counter &amp; sales permissions granted to Seller accounts (Admin routes remain restricted):</p>
            <div className="space-y-2 pt-1">
              {allPerms
                .filter((p) => SELLER_ELIGIBLE.has(p.permission_code))
                .map((p) => {
                  const checked = sellerPerms.includes(p.permission_code);
                  return (
                    <label key={p.id} className="flex items-start gap-2.5 p-2 rounded border border-slate-200 cursor-pointer hover:bg-slate-50">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSellerPerms((prev) => [...prev, p.permission_code]);
                          } else {
                            setSellerPerms((prev) => prev.filter((c) => c !== p.permission_code));
                          }
                        }}
                      />
                      <div>
                        <div className="font-mono font-semibold text-slate-900">{p.permission_code}</div>
                        <div className="text-[11px] text-slate-500">{p.description}</div>
                      </div>
                    </label>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-slate-700">Entity Filter:</span>
            <select
              value={auditEntityFilter}
              onChange={(e) => setAuditEntityFilter(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">All Entities</option>
              <option value="AUTH">Auth</option>
              <option value="USER">User</option>
              <option value="SALES_INVOICE">Sales Invoice</option>
              <option value="SALES_RETURN">Sales Return</option>
              <option value="PURCHASE_INVOICE">Purchase Invoice</option>
              <option value="STOCK_ADJUSTMENT">Stock Adjustment</option>
              <option value="PRODUCT">Product</option>
            </select>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <th className="py-2.5 px-4 text-left">Timestamp</th>
                  <th className="py-2.5 px-3 text-left">Actor</th>
                  <th className="py-2.5 px-3 text-left">Action</th>
                  <th className="py-2.5 px-3 text-left">Entity</th>
                  <th className="py-2.5 px-4 text-left">Details JSON</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2 px-4 whitespace-nowrap text-slate-500">{formatDateTime(l.created_at)}</td>
                    <td className="py-2 px-3">
                      <span className="font-medium text-slate-900">{l.full_name}</span>{' '}
                      <span className="font-mono text-[10px] text-slate-400">@{l.username}</span>
                    </td>
                    <td className="py-2 px-3 font-mono font-semibold text-[#0F766E]">{l.action}</td>
                    <td className="py-2 px-3 font-mono">
                      {l.entity_type} {l.entity_id ? `#${l.entity_id}` : ''}
                    </td>
                    <td className="py-2 px-4 font-mono text-[11px] text-slate-600 max-w-md truncate">
                      {typeof l.details === 'string' ? l.details : JSON.stringify(l.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'imports' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2.5 px-4 text-left">File / Batch Name</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                <th className="py-2.5 px-3 text-right">Success</th>
                <th className="py-2.5 px-3 text-right">Errors</th>
                <th className="py-2.5 px-4 text-left">Uploaded By &amp; Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {imports.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No CSV product import jobs recorded yet.
                  </td>
                </tr>
              ) : (
                imports.map((j) => (
                  <tr key={j.id}>
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-900">{j.file_name}</td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={j.status} />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">{j.total_rows}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#15803D] font-semibold">{j.success_rows}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#991B1B]">{j.error_rows}</td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {j.created_by_name} | {formatDateTime(j.created_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Edit User Modal */}
      <Modal
        open={userOpen}
        onClose={() => setUserOpen(false)}
        title={editUser ? `Edit User — @${editUser.username}` : 'Create User (ADMIN or SELLER)'}
        maxWidth="max-w-md"
      >
        <form onSubmit={saveUser} className="space-y-4 text-xs">
          {!editUser && (
            <div>
              <label className="block font-medium text-slate-700 mb-1">Username *</label>
              <input
                type="text"
                required
                value={userForm.username}
                onChange={(e) => setUserForm((u) => ({ ...u, username: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
          )}
          <div>
            <label className="block font-medium text-slate-700 mb-1">Full Name *</label>
            <input
              type="text"
              required
              value={userForm.fullName}
              onChange={(e) => setUserForm((u) => ({ ...u, fullName: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Role *</label>
            <select
              value={userForm.role}
              onChange={(e) => setUserForm((u) => ({ ...u, role: e.target.value as UserRole }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="ADMIN">ADMIN (Administrator)</option>
              <option value="SELLER">SELLER (Sales Counter)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              {editUser ? 'New Password (leave blank to keep current)' : 'Password *'}
            </label>
            <input
              type="password"
              required={!editUser}
              value={userForm.password}
              onChange={(e) => setUserForm((u) => ({ ...u, password: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          {editUser && (
            <label className="inline-flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={userForm.active}
                onChange={(e) => setUserForm((u) => ({ ...u, active: e.target.checked }))}
              />
              Account active
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setUserOpen(false)} className="px-4 py-2 bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg">
              Save User
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
