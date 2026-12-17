import React, { useCallback, useEffect, useState } from 'react';
import { Package, Plus, Edit2, Upload, Power, Search, Trash2, Download } from 'lucide-react';
import { apiFetch } from '../utils/api';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import type { Brand, Category, Product, ProductUnitConversion, TaxRate, Unit } from '../types';
import { formatCurrency, parseCsvText, exportToCsv } from '../utils/format';
import { hasPermission, isAdminUser } from '../utils/permissions';
import { Modal } from '../components/Common/Modal';
import { StatusBadge } from '../components/Common/StatusBadge';
import { getCategoryIconMeta } from '../components/Common/SohanLogo';

export function ProductsPage() {
  const { locations, activeLocationId, globalSearch, toast, setActivePage } = useApp();
  const { user } = useAuth();
  const isAdmin = isAdminUser(user);
  const canManage = hasPermission(user, 'PRODUCT_MANAGE');
  const showCost = isAdmin || canManage;

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [taxRates, setTaxRates] = useState<TaxRate[]>([]);

  const [search, setSearch] = useState(globalSearch || '');
  const [catFilter, setCatFilter] = useState('');
  const [brandFilter, setBrandFilter] = useState('');
  const [showInactive, setShowInactive] = useState(false);

  // Add/Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    sku: '',
    barcode: '',
    name: '',
    categoryId: '' as number | '',
    brandId: '' as number | '',
    baseUnitId: '' as number | '',
    taxRateId: '' as number | '',
    purchaseCost: 0,
    salePrice: 0,
    reorderLevel: 5,
    openingStock: 0,
    locationId: '' as number | '',
    active: true,
  });
  const [conversions, setConversions] = useState<ProductUnitConversion[]>([]);

  // Inline Quick Category & Brand Creation inside Product Modal
  const [quickCatOpen, setQuickCatOpen] = useState(false);
  const [quickCatNames, setQuickCatNames] = useState('');
  const [quickCatParentId, setQuickCatParentId] = useState<number | ''>('');
  const [quickBrandOpen, setQuickBrandOpen] = useState(false);
  const [quickBrandName, setQuickBrandName] = useState('');

  // Bulk CSV Import Modal
  const [importOpen, setImportOpen] = useState(false);
  const [importFileName, setImportFileName] = useState('products_import.csv');
  const [importText, setImportText] = useState(
    'sku,name,category,brand,unit,purchaseCost,salePrice,reorderLevel,openingStock,barcode\n' +
      'HDW-101,Stanley Claw Hammer 16oz,Hand Tools,Stanley,pcs,240,360,10,25,890100101\n' +
      'PLB-202,CPVC Pipe 1 inch 3m,Plumbing,Astral,pcs,180,260,15,40,890100202'
  );
  const [importLocationId, setImportLocationId] = useState<number | ''>('');
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (globalSearch) setSearch(globalSearch);
  }, [globalSearch]);

  const loadProducts = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (catFilter) params.set('categoryId', catFilter);
      if (brandFilter) params.set('brandId', brandFilter);
      if (showInactive) params.set('includeInactive', 'true');
      if (activeLocationId) params.set('locationId', String(activeLocationId));
      const res = await apiFetch<{ products: Product[] }>(`/api/products?${params.toString()}`);
      setProducts(res.products || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to load products', 'error');
    }
  }, [search, catFilter, brandFilter, showInactive, activeLocationId, toast]);

  const loadMasters = useCallback(async () => {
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
    } catch {
      // ignore if user doesn't have catalog read access
    }
  }, []);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    void loadMasters();
  }, [loadMasters]);

  const openCreate = () => {
    setEditing(null);
    const activeCats = categories.filter((c) => Boolean(c.active));
    const activeTax = taxRates.filter((t) => Boolean(t.active));
    setForm({
      sku: '',
      barcode: '',
      name: '',
      categoryId: activeCats[0]?.id || '',
      brandId: '',
      baseUnitId: units[0]?.id || '',
      taxRateId: activeTax[0]?.id || '',
      purchaseCost: 0,
      salePrice: 0,
      reorderLevel: 5,
      openingStock: 0,
      locationId: activeLocationId || locations[0]?.id || '',
      active: true,
    });
    setConversions([]);
    setFormOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      sku: p.sku,
      barcode: p.barcode || '',
      name: p.name,
      categoryId: p.category_id || '',
      brandId: p.brand_id || '',
      baseUnitId: p.base_unit_id,
      taxRateId: p.tax_rate_id || '',
      purchaseCost: Number(p.purchase_cost || 0),
      salePrice: Number(p.sale_price || 0),
      reorderLevel: Number(p.reorder_level || 0),
      openingStock: 0,
      locationId: activeLocationId || locations[0]?.id || '',
      active: Boolean(p.active),
    });
    setConversions(
      (p.conversions || []).map((c) => ({
        unit_id: c.unit_id,
        unit_name: c.unit_name,
        unit_symbol: c.unit_symbol,
        conversion_factor: Number(c.conversion_factor),
      }))
    );
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.categoryId) {
      toast('Please create/select a Category in Catalog Masters first', 'error');
      return;
    }
    if (!form.baseUnitId) {
      toast('Please select a Base Unit', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        sku: form.sku.trim(),
        barcode: form.barcode.trim() || null,
        name: form.name.trim(),
        categoryId: Number(form.categoryId),
        brandId: form.brandId ? Number(form.brandId) : null,
        baseUnitId: Number(form.baseUnitId),
        taxRateId: form.taxRateId ? Number(form.taxRateId) : null,
        purchaseCost: Number(form.purchaseCost),
        salePrice: Number(form.salePrice),
        reorderLevel: Number(form.reorderLevel),
        openingStock: Number(form.openingStock || 0),
        locationId: form.locationId ? Number(form.locationId) : activeLocationId || locations[0]?.id,
        active: form.active,
        conversions: conversions
          .filter((c) => c.unit_id && Number(c.conversion_factor) > 0 && Number(c.unit_id) !== Number(form.baseUnitId))
          .map((c) => ({ unitId: Number(c.unit_id), conversionFactor: Number(c.conversion_factor) })),
      };

      if (editing) {
        await apiFetch(`/api/products/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Product updated', 'success');
      } else {
        await apiFetch('/api/products', { method: 'POST', body: JSON.stringify(payload) });
        toast('Product created', 'success');
      }
      setFormOpen(false);
      await loadProducts();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save product', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (p: Product) => {
    try {
      await apiFetch(`/api/products/${p.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !p.active }),
      });
      toast(`Product ${p.active ? 'deactivated' : 'activated'}`, 'success');
      await loadProducts();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Status update failed', 'error');
    }
  };

  const handleImport = async () => {
    const parsed = parseCsvText(importText);
    if (parsed.length === 0) {
      toast('No valid CSV rows found (include header + data rows)', 'error');
      return;
    }
    setImporting(true);
    try {
      const res = await apiFetch<{
        createdCount: number;
        updatedCount: number;
        errorCount: number;
        status: string;
        errors: string[];
      }>('/api/products/bulk-import', {
        method: 'POST',
        body: JSON.stringify({
          fileName: importFileName.trim() || 'products_import.csv',
          locationId: importLocationId || activeLocationId || locations[0]?.id,
          rows: parsed,
        }),
      });
      toast(
        `Import ${res.status}: ${res.createdCount} added, ${res.updatedCount} updated, ${res.errorCount} errors`,
        res.errorCount > 0 ? 'info' : 'success'
      );
      setImportOpen(false);
      await Promise.all([loadProducts(), loadMasters()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Bulk import failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleQuickAddCategories = async () => {
    if (!quickCatNames.trim()) {
      toast('Enter at least one category name', 'error');
      return;
    }
    try {
      const res = await apiFetch<{ created: Category[]; skipped: string[] }>('/api/catalog/categories/bulk', {
        method: 'POST',
        body: JSON.stringify({
          namesText: quickCatNames,
          parentId: quickCatParentId || null,
        }),
      });
      await loadMasters();
      if (res.created && res.created.length > 0) {
        setForm((f) => ({ ...f, categoryId: res.created[0].id }));
        toast(`Added ${res.created.length} categor${res.created.length === 1 ? 'y' : 'ies'}`, 'success');
      } else if (res.skipped && res.skipped.length > 0) {
        toast(`Already exists: ${res.skipped.join(', ')}`, 'info');
      }
      setQuickCatNames('');
      setQuickCatParentId('');
      setQuickCatOpen(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to create categories', 'error');
    }
  };

  const handleQuickAddBrand = async () => {
    if (!quickBrandName.trim()) {
      toast('Enter brand name', 'error');
      return;
    }
    try {
      const res = await apiFetch<{ brand: Brand }>('/api/catalog/brands', {
        method: 'POST',
        body: JSON.stringify({ name: quickBrandName.trim(), active: true }),
      });
      await loadMasters();
      if (res.brand?.id) {
        setForm((f) => ({ ...f, brandId: res.brand.id }));
      }
      toast(`Brand "${quickBrandName.trim()}" added`, 'success');
      setQuickBrandName('');
      setQuickBrandOpen(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add brand', 'error');
    }
  };

  const handleExportCsv = () => {
    exportToCsv(
      'products_catalog',
      products.map((p) => ({
        SKU: p.sku,
        Barcode: p.barcode || '',
        Name: p.name,
        Category: p.category_name || '',
        Brand: p.brand_name || '',
        Unit: p.unit_symbol || '',
        TaxPercent: p.tax_rate,
        ...(showCost ? { PurchaseCost: p.purchase_cost } : {}),
        SalePrice: p.sale_price,
        Stock: p.total_stock,
        ReorderLevel: p.reorder_level,
        Active: p.active ? 'YES' : 'NO',
      }))
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#1E293B]">Hardware Products Catalog</h1>
          <p className="text-sm text-[#64748B]">
            Pipes, fittings, steel &amp; metal, fasteners, tools &amp; building supplies with multi-unit conversions (pcs, box, m, ft, kg, pkt)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>

          {canManage && (
            <>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setActivePage('masters')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Manage Masters
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setImportLocationId(activeLocationId || locations[0]?.id || '');
                  setImportOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                <Upload className="w-3.5 h-3.5" />
                CSV Import
              </button>
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg"
              >
                <Plus className="w-4 h-4" />
                Add Product
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by SKU, name, barcode, category or brand..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-[#E2E8F0] rounded-lg text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          value={brandFilter}
          onChange={(e) => setBrandFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Brands</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
          />
          Show Inactive
        </label>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <th className="py-2.5 px-4 text-left font-medium">SKU / Barcode</th>
              <th className="py-2.5 px-3 text-left font-medium">Product Name</th>
              <th className="py-2.5 px-3 text-left font-medium">Category & Brand</th>
              <th className="py-2.5 px-3 text-center font-medium">Unit & Conv</th>
              <th className="py-2.5 px-3 text-right font-medium">Tax</th>
              {showCost && <th className="py-2.5 px-3 text-right font-medium">Purchase Cost</th>}
              <th className="py-2.5 px-3 text-right font-medium">Sale Price</th>
              <th className="py-2.5 px-3 text-right font-medium">Stock</th>
              <th className="py-2.5 px-3 text-center font-medium">Status</th>
              {canManage && <th className="py-2.5 px-4 text-right font-medium">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {products.length === 0 ? (
              <tr>
                <td colSpan={canManage ? 10 : isAdmin ? 9 : 8} className="py-10 text-center text-slate-400">
                  <Package className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  No products found.
                </td>
              </tr>
            ) : (
              products.map((p) => {
                const low = Number(p.total_stock) <= Number(p.reorder_level);
                const badge = getCategoryIconMeta(p.category_name);
                const CatIcon = badge.Icon;
                return (
                  <tr key={p.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 px-4 font-mono">
                      <div className="font-semibold text-[#1E293B]">{p.sku}</div>
                      {p.barcode && <div className="text-[10px] text-[#64748B]">{p.barcode}</div>}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-[#1E293B]">
                      <div className="flex items-center gap-2">
                        <span className={`p-1 rounded border shrink-0 ${badge.bgCls} ${badge.textCls}`}>
                          <CatIcon className="w-3.5 h-3.5" />
                        </span>
                        <span>{p.name}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-[#334E68]">
                      <div>{p.category_name || '—'}</div>
                      {p.brand_name && <div className="text-[10px] text-[#64748B]">{p.brand_name}</div>}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <span className="font-mono font-semibold">{p.unit_symbol}</span>
                      {(p.conversions || []).length > 0 && (
                        <div className="text-[10px] text-[#0F766E]">
                          {(p.conversions || []).map((c) => `1 ${c.unit_symbol}=${c.conversion_factor}`).join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">{Number(p.tax_rate || 0)}%</td>
                    {showCost && (
                      <td className="py-2.5 px-3 text-right font-mono text-[#64748B]">
                        {formatCurrency(p.purchase_cost)}
                      </td>
                    )}
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#1E293B]">
                      {formatCurrency(p.sale_price)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      <span className={low ? 'font-bold text-[#D97706]' : 'font-semibold text-[#1E293B]'}>
                        {p.total_stock} {p.unit_symbol}
                      </span>
                      <div className="text-[10px] text-[#64748B]">Min: {p.reorder_level}</div>
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <StatusBadge status={p.active ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    {canManage && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          title="Edit product"
                          className="p-1.5 rounded text-[#64748B] hover:text-[#0F766E] hover:bg-[#F0FDFA]"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(p)}
                          title={p.active ? 'Deactivate' : 'Activate'}
                          className="p-1.5 rounded text-[#64748B] hover:text-[#D97706] hover:bg-[#FFFBEB]"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Create/Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit Product — ${editing.sku}` : 'Add New Product'}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {categories.length === 0 && !quickCatOpen && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex items-center justify-between gap-2">
              <span>No categories exist yet. Add one or multiple categories right below:</span>
              <button
                type="button"
                onClick={() => setQuickCatOpen(true)}
                className="px-2.5 py-1 bg-amber-600 text-white rounded font-semibold shrink-0"
              >
                + Add Category
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">SKU *</label>
              <input
                type="text"
                required
                value={form.sku}
                onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Barcode</label>
              <input
                type="text"
                value={form.barcode}
                onChange={(e) => setForm((f) => ({ ...f, barcode: e.target.value }))}
                placeholder="Auto-generated if empty"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Product Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-medium text-slate-700">Category *</label>
                <button
                  type="button"
                  onClick={() => setQuickCatOpen((v) => !v)}
                  className="text-[11px] font-semibold text-[#0F766E] hover:underline"
                >
                  {quickCatOpen ? 'Close' : '+ New / Multi'}
                </button>
              </div>
              <select
                required
                value={form.categoryId}
                onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value ? Number(e.target.value) : '' }))}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select Category...</option>
                {categories
                  .filter((c) => c.active || c.id === form.categoryId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parent_id ? `↳ ${c.name}` : c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-medium text-slate-700">Brand</label>
                <button
                  type="button"
                  onClick={() => setQuickBrandOpen((v) => !v)}
                  className="text-[11px] font-semibold text-[#0F766E] hover:underline"
                >
                  {quickBrandOpen ? 'Close' : '+ New'}
                </button>
              </div>
              <select
                value={form.brandId}
                onChange={(e) => setForm((f) => ({ ...f, brandId: e.target.value ? Number(e.target.value) : '' }))}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">No Brand</option>
                {brands
                  .filter((b) => b.active || b.id === form.brandId)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Base Unit *</label>
              <select
                required
                value={form.baseUnitId}
                onChange={(e) => setForm((f) => ({ ...f, baseUnitId: Number(e.target.value) }))}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Select Unit...</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.symbol})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-slate-700 mb-1">Tax Slab (GST)</label>
              <select
                value={form.taxRateId}
                onChange={(e) => setForm((f) => ({ ...f, taxRateId: e.target.value ? Number(e.target.value) : '' }))}
                className="w-full px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
              >
                <option value="">0% / Exempt</option>
                {taxRates
                  .filter((t) => t.active || t.id === form.taxRateId)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.rate}%)
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {quickCatOpen && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              <div className="font-semibold text-slate-800">Quick Add One or Multiple Categories</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-start">
                <div className="sm:col-span-2">
                  <textarea
                    rows={2}
                    placeholder="Enter category name(s), separated by commas or new lines (e.g. PVC Pipes, CPVC Elbows, Brass Valves)"
                    value={quickCatNames}
                    onChange={(e) => setQuickCatNames(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                  />
                </div>
                <div className="space-y-2">
                  <select
                    value={quickCatParentId}
                    onChange={(e) => setQuickCatParentId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="">Top-Level Category</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        Under: {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleQuickAddCategories()}
                    className="w-full py-1.5 px-3 bg-[#0F766E] hover:bg-[#115E59] text-white font-semibold rounded-lg"
                  >
                    Save Categories
                  </button>
                </div>
              </div>
            </div>
          )}

          {quickBrandOpen && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center gap-2">
              <input
                type="text"
                placeholder="Enter new Brand name (e.g. Astral, Stanley)..."
                value={quickBrandName}
                onChange={(e) => setQuickBrandName(e.target.value)}
                className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
              />
              <button
                type="button"
                onClick={() => void handleQuickAddBrand()}
                className="py-1.5 px-3 bg-[#172B4D] hover:bg-[#334E68] text-white font-semibold rounded-lg"
              >
                Add Brand
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Purchase Cost *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.purchaseCost}
                onChange={(e) => setForm((f) => ({ ...f, purchaseCost: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Sale Price *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.salePrice}
                onChange={(e) => setForm((f) => ({ ...f, salePrice: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Reorder Level</label>
              <input
                type="number"
                step="0.001"
                min="0"
                value={form.reorderLevel}
                onChange={(e) => setForm((f) => ({ ...f, reorderLevel: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
              />
            </div>
            {!editing && (
              <div>
                <label className="block font-medium text-slate-700 mb-1">Opening Stock</label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={form.openingStock}
                  onChange={(e) => setForm((f) => ({ ...f, openingStock: Number(e.target.value) }))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                />
              </div>
            )}
          </div>

          {!editing && locations.length > 0 && (
            <div>
              <label className="block font-medium text-slate-700 mb-1">Opening Stock Location</label>
              <select
                value={form.locationId}
                onChange={(e) => setForm((f) => ({ ...f, locationId: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.code} — {l.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Unit Conversions */}
          <div className="border-t border-slate-200 pt-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-slate-800">Alternate Unit Conversions (optional)</span>
              <button
                type="button"
                onClick={() => {
                  const altUnit = units.find((u) => u.id !== form.baseUnitId);
                  if (altUnit) {
                    setConversions((prev) => [...prev, { unit_id: altUnit.id, conversion_factor: 10 }]);
                  }
                }}
                className="text-xs font-semibold text-[#0F766E] hover:underline"
              >
                + Add Alternate Unit
              </button>
            </div>
            {conversions.map((conv, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center mb-2">
                <div className="col-span-6">
                  <select
                    value={conv.unit_id}
                    onChange={(e) =>
                      setConversions((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, unit_id: Number(e.target.value) } : c))
                      )
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    {units
                      .filter((u) => u.id !== form.baseUnitId)
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.symbol})
                        </option>
                      ))}
                  </select>
                </div>
                <div className="col-span-5 flex items-center gap-1.5">
                  <span className="text-slate-500">=</span>
                  <input
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={conv.conversion_factor}
                    onChange={(e) =>
                      setConversions((prev) =>
                        prev.map((c, i) => (i === idx ? { ...c, conversion_factor: Number(e.target.value) } : c))
                      )
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                  <span className="text-slate-500">base</span>
                </div>
                <div className="col-span-1 text-right">
                  <button
                    type="button"
                    onClick={() => setConversions((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 text-[#64748B] hover:text-[#1E293B] hover:bg-slate-100 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-4 py-2 font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg">
              {saving ? 'Saving...' : editing ? 'Update Product' : 'Create Product'}
            </button>
          </div>
        </form>
      </Modal>

      {/* CSV Bulk Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Bulk CSV Import Products"
        subtitle="Creates a tracked job in import_jobs and inserts opening stock"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Import Batch Name</label>
              <input
                type="text"
                value={importFileName}
                onChange={(e) => setImportFileName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Target Stock Location</label>
              <select
                value={importLocationId}
                onChange={(e) => setImportLocationId(Number(e.target.value))}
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

          <div>
            <label className="block font-medium text-slate-700 mb-1">Paste CSV Data or Upload .CSV File</label>
            <input
              type="file"
              accept=".csv,text/csv"
              className="mb-2 block"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setImportFileName(file.name);
                void file.text().then(setImportText);
              }}
            />
            <textarea
              rows={8}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-[11px]"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setImportOpen(false)} className="px-4 py-2 bg-slate-100 rounded-lg">
              Cancel
            </button>
            <button
              type="button"
              disabled={importing}
              onClick={() => void handleImport()}
              className="px-4 py-2 font-semibold bg-[#0F766E] hover:bg-[#115E59] text-white rounded-lg"
            >
              {importing ? 'Importing...' : 'Run Bulk Import'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
