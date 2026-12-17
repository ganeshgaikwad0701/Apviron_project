import React, { useCallback, useEffect, useState } from 'react';
import { Layers, Plus, Edit2, Tag, Scale, Percent } from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import type { Brand, Category, TaxRate, Unit } from '../types';
import { Modal } from '../components/Common/Modal';
import { StatusBadge } from '../components/Common/StatusBadge';

type MasterTab = 'categories' | 'brands' | 'units' | 'taxes';

export function CatalogMastersPage() {
  const { toast, refreshBootstrap } = useApp();
  const [tab, setTab] = useState<MasterTab>('categories');

  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [taxRates, setTaxRates] = useState<TaxRate[]>([]);

  // Category Modal
  const [catOpen, setCatOpen] = useState(false);
  const [editCat, setEditCat] = useState<Category | null>(null);
  const [catForm, setCatForm] = useState({ name: '', parentId: '' as number | '', active: true });

  // Brand Modal
  const [brandOpen, setBrandOpen] = useState(false);
  const [editBrand, setEditBrand] = useState<Brand | null>(null);
  const [brandForm, setBrandForm] = useState({ name: '', active: true });

  // Unit Modal
  const [unitOpen, setUnitOpen] = useState(false);
  const [editUnit, setEditUnit] = useState<Unit | null>(null);
  const [unitForm, setUnitForm] = useState({ name: '', symbol: '', decimalAllowed: false });

  // Tax Rate Modal
  const [taxOpen, setTaxOpen] = useState(false);
  const [editTax, setEditTax] = useState<TaxRate | null>(null);
  const [taxForm, setTaxForm] = useState({ name: '', rate: 0, active: true });

  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [cRes, bRes, uRes, tRes] = await Promise.all([
        apiFetch<{ categories: Category[] }>('/api/catalog/categories'),
        apiFetch<{ brands: Brand[] }>('/api/catalog/brands'),
        apiFetch<{ units: Unit[] }>('/api/catalog/units'),
        apiFetch<{ taxRates: TaxRate[] }>('/api/catalog/tax-rates'),
      ]);
      setCategories(cRes.categories || []);
      setBrands(bRes.brands || []);
      setUnits(uRes.units || []);
      setTaxRates(tRes.taxRates || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load catalog masters', 'error');
    }
  }, [toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const saveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editCat) {
        const payload = {
          name: catForm.name.trim(),
          parentId: catForm.parentId || null,
          active: catForm.active,
        };
        await apiFetch(`/api/catalog/categories/${editCat.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Category updated', 'success');
      } else {
        const res = await apiFetch<{ created: Category[]; skipped: string[] }>('/api/catalog/categories/bulk', {
          method: 'POST',
          body: JSON.stringify({
            namesText: catForm.name,
            parentId: catForm.parentId || null,
          }),
        });
        const count = res.created?.length || 0;
        if (count === 0 && res.skipped?.length) {
          toast(`Already exists: ${res.skipped.join(', ')}`, 'info');
        } else {
          toast(
            `${count} categor${count === 1 ? 'y' : 'ies'} added${res.skipped?.length ? ` (skipped ${res.skipped.length})` : ''}`,
            'success'
          );
        }
      }
      setCatOpen(false);
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save category', 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { name: brandForm.name.trim(), active: brandForm.active };
      if (editBrand) {
        await apiFetch(`/api/catalog/brands/${editBrand.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Brand updated', 'success');
      } else {
        await apiFetch('/api/catalog/brands', { method: 'POST', body: JSON.stringify(payload) });
        toast('Brand added', 'success');
      }
      setBrandOpen(false);
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save brand', 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: unitForm.name.trim(),
        symbol: unitForm.symbol.trim(),
        decimalAllowed: unitForm.decimalAllowed,
      };
      if (editUnit) {
        await apiFetch(`/api/catalog/units/${editUnit.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Unit updated', 'success');
      } else {
        await apiFetch('/api/catalog/units', { method: 'POST', body: JSON.stringify(payload) });
        toast('Unit added', 'success');
      }
      setUnitOpen(false);
      await loadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save unit', 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveTax = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { name: taxForm.name.trim(), rate: Number(taxForm.rate), active: taxForm.active };
      if (editTax) {
        await apiFetch(`/api/catalog/tax-rates/${editTax.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Tax rate updated', 'success');
      } else {
        await apiFetch('/api/catalog/tax-rates', { method: 'POST', body: JSON.stringify(payload) });
        toast('Tax rate added', 'success');
      }
      setTaxOpen(false);
      await Promise.all([loadAll(), refreshBootstrap()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save tax rate', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Catalog Masters</h1>
          <p className="text-sm text-slate-500">
            Configure Categories, Brands, Units of Measure, and GST Tax Rates for products
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            if (tab === 'categories') {
              setEditCat(null);
              setCatForm({ name: '', parentId: '', active: true });
              setCatOpen(true);
            } else if (tab === 'brands') {
              setEditBrand(null);
              setBrandForm({ name: '', active: true });
              setBrandOpen(true);
            } else if (tab === 'units') {
              setEditUnit(null);
              setUnitForm({ name: '', symbol: '', decimalAllowed: false });
              setUnitOpen(true);
            } else {
              setEditTax(null);
              setTaxForm({ name: '', rate: 18, active: true });
              setTaxOpen(true);
            }
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white"
        >
          <Plus className="w-4 h-4" />
          Add {tab === 'categories' ? 'Category' : tab === 'brands' ? 'Brand' : tab === 'units' ? 'Unit' : 'Tax Slab'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {[
          { key: 'categories' as MasterTab, label: `Categories (${categories.length})`, icon: Layers },
          { key: 'brands' as MasterTab, label: `Brands (${brands.length})`, icon: Tag },
          { key: 'units' as MasterTab, label: `Units (${units.length})`, icon: Scale },
          { key: 'taxes' as MasterTab, label: `Tax Rates (${taxRates.length})`, icon: Percent },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold ${
                active ? 'bg-[#172B4D] text-white' : 'bg-white border border-[#E2E8F0] text-[#334E68] hover:bg-[#F8FAFC]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'categories' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2.5 px-4 text-left font-medium">Category Name</th>
                <th className="py-2.5 px-3 text-left font-medium">Parent Category</th>
                <th className="py-2.5 px-3 text-right font-medium">Products</th>
                <th className="py-2.5 px-3 text-center font-medium">Status</th>
                <th className="py-2.5 px-4 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {categories.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    No categories yet. Add your first category (e.g. Hand Tools, Plumbing, Fasteners).
                  </td>
                </tr>
              ) : (
                categories.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{c.name}</td>
                    <td className="py-2.5 px-3 text-slate-600">{c.parent_name || 'Top Level'}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{c.product_count ?? 0}</td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={c.active ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditCat(c);
                          setCatForm({ name: c.name, parentId: c.parent_id || '', active: Boolean(c.active) });
                          setCatOpen(true);
                        }}
                        className="p-1.5 rounded text-[#64748B] hover:text-[#0F766E] hover:bg-[#F0FDFA]"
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
      )}

      {tab === 'brands' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2.5 px-4 text-left font-medium">Brand Name</th>
                <th className="py-2.5 px-3 text-right font-medium">Products</th>
                <th className="py-2.5 px-3 text-center font-medium">Status</th>
                <th className="py-2.5 px-4 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {brands.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-400">
                    No brands configured yet (optional per product).
                  </td>
                </tr>
              ) : (
                brands.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{b.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{b.product_count ?? 0}</td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={b.active ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditBrand(b);
                          setBrandForm({ name: b.name, active: Boolean(b.active) });
                          setBrandOpen(true);
                        }}
                        className="p-1.5 rounded text-[#64748B] hover:text-[#0F766E] hover:bg-[#F0FDFA]"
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
      )}

      {tab === 'units' && (
        <div className="space-y-3">
          {!units.some((u) => u.symbol.toLowerCase() === 'ft') && (
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-3 flex items-center justify-between text-xs">
              <span className="text-[#64748B]">Need Foot (ft) measurement for PVC pipes, steel rods &amp; cables?</span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiFetch('/api/catalog/units', {
                      method: 'POST',
                      body: JSON.stringify({ name: 'Foot', symbol: 'ft', decimalAllowed: true }),
                    });
                    toast('Added Foot (ft) unit', 'success');
                    await loadAll();
                  } catch (err) {
                    toast(err instanceof Error ? err.message : 'Failed to add Foot unit', 'error');
                  }
                }}
                className="px-3 py-1.5 rounded-lg bg-[#172B4D] hover:bg-[#334E68] text-white font-semibold"
              >
                + Quick-Add Foot (ft)
              </button>
            </div>
          )}
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2.5 px-4 text-left font-medium">Unit Name</th>
                <th className="py-2.5 px-3 text-left font-medium">Symbol</th>
                <th className="py-2.5 px-3 text-center font-medium">Decimal Quantities</th>
                <th className="py-2.5 px-4 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {units.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-semibold text-slate-900">{u.name}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-700">{u.symbol}</td>
                  <td className="py-2.5 px-3 text-center">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded text-[11px] font-medium ${
                        u.decimal_allowed ? 'bg-[#F0FDFA] text-[#0F766E]' : 'bg-[#F8FAFC] text-[#64748B]'
                      }`}
                    >
                      {u.decimal_allowed ? 'Allowed (e.g. 1.5)' : 'Integer Only'}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setEditUnit(u);
                        setUnitForm({
                          name: u.name,
                          symbol: u.symbol,
                          decimalAllowed: Boolean(u.decimal_allowed),
                        });
                        setUnitOpen(true);
                      }}
                      className="p-1.5 rounded text-[#64748B] hover:text-[#0F766E] hover:bg-[#F0FDFA]"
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

      {tab === 'taxes' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <th className="py-2.5 px-4 text-left font-medium">Tax Slab Name</th>
                <th className="py-2.5 px-3 text-right font-medium">Rate (%)</th>
                <th className="py-2.5 px-3 text-center font-medium">Status</th>
                <th className="py-2.5 px-4 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {taxRates.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-slate-400">
                    No tax rates defined yet. Add GST slabs (e.g. GST 0%, GST 5%, GST 12%, GST 18%, GST 28%).
                  </td>
                </tr>
              ) : (
                taxRates.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-semibold text-slate-900">{t.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold">{Number(t.rate).toFixed(2)}%</td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={t.active ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditTax(t);
                          setTaxForm({ name: t.name, rate: Number(t.rate), active: Boolean(t.active) });
                          setTaxOpen(true);
                        }}
                        className="p-1.5 rounded text-[#64748B] hover:text-[#0F766E] hover:bg-[#F0FDFA]"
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
      )}

      {/* Category Modal */}
      <Modal
        open={catOpen}
        onClose={() => setCatOpen(false)}
        title={editCat ? 'Edit Category' : 'Add Category (Single or Multiple)'}
        maxWidth="max-w-md"
      >
        <form onSubmit={saveCategory} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {editCat ? 'Category Name *' : 'Category Name(s) *'}
            </label>
            {editCat ? (
              <input
                type="text"
                required
                value={catForm.name}
                onChange={(e) => setCatForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            ) : (
              <>
                <textarea
                  rows={3}
                  required
                  placeholder="Enter one or multiple names (comma or line separated), e.g.&#10;PVC Pipes, CPVC Fittings, Brass Valves"
                  value={catForm.name}
                  onChange={(e) => setCatForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Separate multiple categories with commas or new lines.
                </p>
              </>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Parent Category</label>
            <select
              value={catForm.parentId}
              onChange={(e) => setCatForm((f) => ({ ...f, parentId: e.target.value ? Number(e.target.value) : '' }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            >
              <option value="">Top Level (No Parent)</option>
              {categories
                .filter((c) => c.id !== editCat?.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
          {editCat && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={catForm.active}
                onChange={(e) => setCatForm((f) => ({ ...f, active: e.target.checked }))}
              />
              Category active
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCatOpen(false)} className="px-4 py-2 text-xs bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg">
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Brand Modal */}
      <Modal open={brandOpen} onClose={() => setBrandOpen(false)} title={editBrand ? 'Edit Brand' : 'Add Brand'} maxWidth="max-w-md">
        <form onSubmit={saveBrand} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Brand Name *</label>
            <input
              type="text"
              required
              value={brandForm.name}
              onChange={(e) => setBrandForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          {editBrand && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={brandForm.active}
                onChange={(e) => setBrandForm((f) => ({ ...f, active: e.target.checked }))}
              />
              Brand active
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setBrandOpen(false)} className="px-4 py-2 text-xs bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg">
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Unit Modal */}
      <Modal open={unitOpen} onClose={() => setUnitOpen(false)} title={editUnit ? 'Edit Unit' : 'Add Unit'} maxWidth="max-w-md">
        <form onSubmit={saveUnit} className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit Name *</label>
              <input
                type="text"
                required
                placeholder="e.g. Carton"
                value={unitForm.name}
                onChange={(e) => setUnitForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Symbol *</label>
              <input
                type="text"
                required
                placeholder="e.g. ctn"
                value={unitForm.symbol}
                onChange={(e) => setUnitForm((f) => ({ ...f, symbol: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={unitForm.decimalAllowed}
              onChange={(e) => setUnitForm((f) => ({ ...f, decimalAllowed: e.target.checked }))}
            />
            Allow fractional/decimal quantities (e.g. kg, m, L)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUnitOpen(false)} className="px-4 py-2 text-xs bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg">
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Tax Rate Modal */}
      <Modal open={taxOpen} onClose={() => setTaxOpen(false)} title={editTax ? 'Edit Tax Rate' : 'Add Tax Rate'} maxWidth="max-w-md">
        <form onSubmit={saveTax} className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Tax Slab Name *</label>
            <input
              type="text"
              required
              placeholder="e.g. GST 18%"
              value={taxForm.name}
              onChange={(e) => setTaxForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Rate (%) *</label>
            <input
              type="number"
              step="0.01"
              min="0"
              max="100"
              required
              value={taxForm.rate}
              onChange={(e) => setTaxForm((f) => ({ ...f, rate: Number(e.target.value) }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
            />
          </div>
          {editTax && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={taxForm.active}
                onChange={(e) => setTaxForm((f) => ({ ...f, active: e.target.checked }))}
              />
              Tax slab active
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTaxOpen(false)} className="px-4 py-2 text-xs bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg">
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
