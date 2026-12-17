import { useEffect, useMemo, useState } from 'react';
import { Printer, FileText, Receipt, Download, ExternalLink, FolderOpen } from 'lucide-react';
import { Modal } from './Modal';
import type { PrintFormat, SalesInvoice } from '../../types';
import { useApp } from '../../context/AppContext';
import { formatCurrency, formatDateTime, round2 } from '../../utils/format';
import { buildBarcodeBars } from '../../utils/barcode';
import { saveSaleBillPdf, downloadSaleBillPdf } from '../../utils/receiptPdf';
import { SOHAN_LOGO_SRC, resolveDisplayShopName } from './SohanLogo';

interface PrintInvoiceModalProps {
  sale: SalesInvoice | null;
  initialPdfPath?: string | null;
  initialFormat?: PrintFormat;
  autoPrint?: boolean;
  onClose: () => void;
}

export function PrintInvoiceModal({
  sale,
  initialPdfPath = null,
  initialFormat,
  autoPrint = false,
  onClose,
}: PrintInvoiceModalProps) {
  const { shop, toast } = useApp();
  const [format, setFormat] = useState<PrintFormat>(initialFormat || shop.print_format || 'THERMAL_80');
  const [showBarcode, setShowBarcode] = useState(true);
  const [duplicateMark, setDuplicateMark] = useState(false);
  const [pdfPath, setPdfPath] = useState<string | null>(initialPdfPath);
  const [savingPdf, setSavingPdf] = useState(false);

  useEffect(() => {
    setFormat(initialFormat || shop.print_format || 'THERMAL_80');
    setDuplicateMark(false);
    setPdfPath(initialPdfPath || null);
  }, [sale, initialPdfPath, initialFormat, shop.print_format]);

  useEffect(() => {
    if (sale && autoPrint) {
      const timer = setTimeout(() => window.print(), 180);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [sale, autoPrint]);

  const barcodeBars = useMemo(() => (sale ? buildBarcodeBars(sale.invoice_no) : []), [sale]);

  const gstSlabs = useMemo(() => {
    if (!sale) return [];
    const map = new Map<number, { rate: number; taxable: number; tax: number }>();
    for (const it of sale.items || []) {
      const rate = Number(it.tax_rate_snapshot || 0);
      const gross = round2(Number(it.quantity) * Number(it.unit_price));
      const taxable = round2(Math.max(0, gross - Number(it.discount_amount || 0)));
      const tax = round2(Math.max(0, Number(it.line_total || taxable) - taxable));
      const cur = map.get(rate) || { rate, taxable: 0, tax: 0 };
      cur.taxable = round2(cur.taxable + taxable);
      cur.tax = round2(cur.tax + tax);
      map.set(rate, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.rate - b.rate);
  }, [sale]);

  if (!sale) return null;

  const isThermal = format === 'THERMAL_80' || format === 'THERMAL_58';
  const thermalWidth = format === 'THERMAL_58' ? 'w-[220px]' : 'w-[302px]';
  const totalQty = (sale.items || []).reduce((sum, it) => sum + Number(it.quantity || 0), 0);
  const displayShopName = resolveDisplayShopName(shop.shop_name);

  const handlePrint = () => {
    setTimeout(() => window.print(), 80);
  };

  const handleSavePdf = async () => {
    setSavingPdf(true);
    try {
      const res = await downloadSaleBillPdf(sale, shop, format, { duplicateMark, showBarcode });
      if (res.canceled) return;
      if (res.mode === 'electron' && res.filePath) {
        setPdfPath(res.filePath);
        const targetPath = res.filePath;
        toast(`Downloaded PDF: ${res.fileName}`, 'success', {
          label: 'Open PDF',
          onClick: () => {
            void window.electronAPI?.openBillPdf?.(targetPath);
          },
        });
      } else {
        toast(`Downloaded ${res.fileName}`, 'success');
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : 'PDF download failed', 'error');
    } finally {
      setSavingPdf(false);
    }
  };

  return (
    <Modal
      open={Boolean(sale)}
      onClose={onClose}
      title={`Print Preview — ${sale.invoice_no}`}
      subtitle="Switch between A4 Invoice, 80mm Thermal, and 58mm Thermal layouts"
      maxWidth="max-w-4xl"
    >
      <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-[#E2E8F0]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFormat('A4')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
              format === 'A4'
                ? 'bg-[#172B4D] text-white border-[#172B4D]'
                : 'bg-white text-[#1E293B] border-[#E2E8F0] hover:bg-[#F8FAFC]'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            A4 Invoice
          </button>
          <button
            type="button"
            onClick={() => setFormat('THERMAL_80')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
              format === 'THERMAL_80'
                ? 'bg-[#172B4D] text-white border-[#172B4D]'
                : 'bg-white text-[#1E293B] border-[#E2E8F0] hover:bg-[#F8FAFC]'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            80mm Thermal
          </button>
          <button
            type="button"
            onClick={() => setFormat('THERMAL_58')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border ${
              format === 'THERMAL_58'
                ? 'bg-[#172B4D] text-white border-[#172B4D]'
                : 'bg-white text-[#1E293B] border-[#E2E8F0] hover:bg-[#F8FAFC]'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            58mm Thermal
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-[#1E293B]">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showBarcode}
              onChange={(e) => setShowBarcode(e.target.checked)}
              className="rounded"
            />
            Barcode
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={duplicateMark}
              onChange={(e) => setDuplicateMark(e.target.checked)}
              className="rounded"
            />
            Duplicate Copy Mark
          </label>
          <button
            type="button"
            disabled={savingPdf}
            onClick={() => void handleSavePdf()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white"
          >
            <Download className="w-4 h-4" />
            {savingPdf ? 'Downloading...' : 'Download PDF'}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-[#172B4D] hover:bg-[#334E68] text-white"
          >
            <Printer className="w-4 h-4" />
            Print Document
          </button>
        </div>
      </div>

      {pdfPath && (
        <div className="no-print mb-4 px-3.5 py-2.5 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#15803D]">
          <div className="truncate font-mono">
            Saved PDF: <strong>{pdfPath}</strong>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void window.electronAPI?.openBillPdf?.(pdfPath)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#15803D] hover:bg-[#166534] text-white font-semibold"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open PDF
            </button>
            <button
              type="button"
              onClick={() => void window.electronAPI?.showBillFolder?.(pdfPath)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-[#BBF7D0] hover:bg-[#F0FDF4] text-[#15803D] font-medium"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Show in Folder
            </button>
          </div>
        </div>
      )}

      <div className="bg-[#F8FAFC] p-4 rounded-lg overflow-x-auto flex justify-center">
        {!isThermal ? (
          <div
            id="printable-document"
            className="bg-white text-[#1E293B] w-full max-w-[760px] p-8 border border-[#E2E8F0] shadow-sm text-xs leading-relaxed relative"
          >
            {duplicateMark && (
              <div className="absolute top-6 right-8 border-2 border-[#64748B] text-[#64748B] px-2.5 py-0.5 text-[10px] font-bold tracking-widest uppercase rounded">
                DUPLICATE COPY
              </div>
            )}

            <div className="flex justify-between items-start border-b-2 border-[#0F766E] pb-4 mb-4">
              <div className="flex items-start gap-3">
                <img
                  src={SOHAN_LOGO_SRC}
                  alt={displayShopName}
                  className="h-14 w-auto object-contain shrink-0"
                />
                <div>
                  <h2 className="text-lg font-extrabold text-[#172B4D] uppercase">{displayShopName}</h2>
                  {shop.address && <p className="text-slate-600 whitespace-pre-line">{shop.address}</p>}
                  {(shop.gstin || shop.phone) && (
                    <p className="text-slate-700 font-medium mt-0.5">
                      {shop.gstin ? `GSTIN: ${shop.gstin}` : ''}
                      {shop.gstin && shop.phone ? ' | ' : ''}
                      {shop.phone ? `Ph: ${shop.phone}` : ''}
                    </p>
                  )}
                </div>
              </div>
              <div className="text-right pt-4">
                <div className="text-sm font-bold tracking-wide text-slate-900">TAX INVOICE</div>
                <div className="font-mono font-semibold text-sm mt-1">{sale.invoice_no}</div>
                <div className="text-slate-600 mt-0.5">Date: {formatDateTime(sale.invoice_date)}</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 mb-4 bg-slate-50 p-3 rounded border border-slate-200">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Bill To</div>
                <div className="font-semibold text-slate-900 text-sm">{sale.customer_name || 'Walk-in Customer'}</div>
                {sale.customer_phone && <div className="text-slate-600">Phone: {sale.customer_phone}</div>}
                {sale.customer_gstin && (
                  <div className="text-slate-700 font-mono">GSTIN: {sale.customer_gstin}</div>
                )}
              </div>
              <div className="text-right">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Billing Details</div>
                <div>Status: {sale.status.replace(/_/g, ' ')}</div>
                <div>Billed By: {sale.created_by_name || 'Staff'}</div>
              </div>
            </div>

            <table className="w-full border-collapse mb-4">
              <thead>
                <tr className="bg-[#172B4D] text-white text-[11px]">
                  <th className="py-2 px-2 text-left">#</th>
                  <th className="py-2 px-2 text-left">Item & SKU</th>
                  <th className="py-2 px-2 text-right">Qty</th>
                  <th className="py-2 px-2 text-right">Rate</th>
                  <th className="py-2 px-2 text-right">Disc</th>
                  <th className="py-2 px-2 text-right">Tax %</th>
                  <th className="py-2 px-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {(sale.items || []).map((it, idx) => (
                  <tr key={it.id} className="border-b border-slate-200">
                    <td className="py-1.5 px-2">{idx + 1}</td>
                    <td className="py-1.5 px-2">
                      <div className="font-medium text-slate-900">{it.product_name_snapshot}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{it.sku_snapshot}</div>
                    </td>
                    <td className="py-1.5 px-2 text-right">
                      {it.quantity} {it.unit_snapshot}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono">{formatCurrency(it.unit_price)}</td>
                    <td className="py-1.5 px-2 text-right font-mono">
                      {it.discount_amount > 0 ? formatCurrency(it.discount_amount) : '—'}
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono">{it.tax_rate_snapshot}%</td>
                    <td className="py-1.5 px-2 text-right font-mono font-semibold">
                      {formatCurrency(it.line_total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="grid grid-cols-12 gap-4 items-start border-t border-slate-300 pt-4">
              <div className="col-span-7 space-y-3">
                {showBarcode && (
                  <div>
                    <svg width="220" height="32" viewBox="0 0 220 32" className="mb-1">
                      {barcodeBars.map((b, i) => (
                        <rect key={i} x={b.x} y={0} width={b.w} height={26} fill="#0f172a" />
                      ))}
                    </svg>
                    <div className="font-mono text-[10px] text-slate-600">{sale.invoice_no}</div>
                  </div>
                )}
                <div className="text-[11px] text-slate-600 pt-1">
                  <div className="font-semibold text-slate-800 mb-0.5">Payment Breakdown:</div>
                  {(sale.payments || []).map((p, idx) => (
                    <div key={idx}>
                      {p.payment_mode}: {formatCurrency(p.amount)}
                      {p.reference_no ? ` (Ref: ${p.reference_no})` : ''}
                    </div>
                  ))}
                </div>
                {shop.bill_footer && (
                  <p className="text-[11px] text-slate-600 border-t border-slate-200 pt-2">{shop.bill_footer}</p>
                )}
              </div>

              <div className="col-span-5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-600">Subtotal</span>
                  <span className="font-mono">{formatCurrency(sale.subtotal)}</span>
                </div>
                {sale.discount_amount > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">Discount</span>
                    <span className="font-mono">-{formatCurrency(sale.discount_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-600">Tax Total</span>
                  <span className="font-mono">{formatCurrency(sale.tax_amount)}</span>
                </div>
                <div className="flex justify-between text-sm font-bold border-t border-slate-300 pt-2 text-slate-900">
                  <span>Grand Total</span>
                  <span className="font-mono">{formatCurrency(sale.grand_total)}</span>
                </div>
                <div className="flex justify-between text-xs pt-1">
                  <span className="text-[#64748B]">Paid Amount</span>
                  <span className="font-mono text-[#15803D]">{formatCurrency(sale.paid_amount)}</span>
                </div>
                {sale.balance_due > 0 && (
                  <div className="flex justify-between text-xs font-semibold text-[#D97706]">
                    <span>Balance Due</span>
                    <span className="font-mono">{formatCurrency(sale.balance_due)}</span>
                  </div>
                )}
                <div className="pt-8 text-right text-[10px] text-[#64748B]">
                  For {displayShopName}
                  <div className="mt-4 border-t border-[#E2E8F0] pt-1">Authorized Signatory</div>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            id="printable-document"
            className={`bg-white text-slate-900 ${thermalWidth} p-3 border border-slate-300 shadow-sm font-mono text-[11px] leading-snug`}
          >
            <div className="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
              {duplicateMark && (
                <div className="font-bold text-[10px] border border-slate-800 inline-block px-2 py-0.5 mb-1">
                  DUPLICATE COPY
                </div>
              )}
              <img
                src={SOHAN_LOGO_SRC}
                alt={displayShopName}
                className="h-9 w-auto object-contain mx-auto mb-1"
              />
              <div className="font-bold text-sm">{displayShopName}</div>
              {shop.address && <div className="text-[10px]">{shop.address}</div>}
              {shop.phone && <div className="text-[10px]">Ph: {shop.phone}</div>}
              {shop.gstin && <div className="text-[10px]">GSTIN: {shop.gstin}</div>}
              <div className="font-bold mt-1 border-t border-dashed border-slate-300 pt-1">TAX INVOICE</div>
            </div>

            <div className="space-y-0.5 border-b border-dashed border-slate-400 pb-2 mb-2 text-[10px]">
              <div>Bill: {sale.invoice_no}</div>
              <div>Date: {formatDateTime(sale.invoice_date)}</div>
              <div>Cust: {sale.customer_name || 'Walk-in Customer'}</div>
              {sale.customer_phone && <div>Ph: {sale.customer_phone}</div>}
            </div>

            <table className="w-full text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
              <thead>
                <tr className="border-b border-slate-300">
                  <th className="text-left py-1">Item</th>
                  <th className="text-right py-1">Qty</th>
                  <th className="text-right py-1">Amt</th>
                </tr>
              </thead>
              <tbody>
                {(sale.items || []).map((it) => (
                  <tr key={it.id}>
                    <td className="py-1 pr-1">
                      <div className="font-semibold">{it.product_name_snapshot}</div>
                      <div className="text-[9px] text-slate-600">
                        @{it.unit_price} | GST {it.tax_rate_snapshot}%
                      </div>
                    </td>
                    <td className="text-right py-1 align-top">
                      {it.quantity} {it.unit_snapshot}
                    </td>
                    <td className="text-right py-1 align-top font-semibold">{Number(it.line_total).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="space-y-0.5 text-[10px] border-b border-dashed border-slate-400 pb-2 mb-2">
              <div className="flex justify-between text-slate-600">
                <span>Items: {(sale.items || []).length}</span>
                <span>Total Qty: {round2(totalQty)}</span>
              </div>
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{formatCurrency(sale.subtotal)}</span>
              </div>
              {sale.discount_amount > 0 && (
                <div className="flex justify-between">
                  <span>Discount / Savings</span>
                  <span>-{formatCurrency(sale.discount_amount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>GST Tax</span>
                <span>{formatCurrency(sale.tax_amount)}</span>
              </div>
              <div className="flex justify-between font-bold text-xs pt-1 border-t border-slate-300">
                <span>NET PAYABLE</span>
                <span>{formatCurrency(sale.grand_total)}</span>
              </div>
              {sale.discount_amount > 0 && (
                <div className="text-center font-bold border border-dashed border-slate-700 py-1 my-1 bg-slate-50">
                  *** YOU SAVED {formatCurrency(sale.discount_amount)} ***
                </div>
              )}
              {(sale.payments || []).map((p, idx) => (
                <div key={idx} className="flex justify-between text-[10px]">
                  <span>Paid ({p.payment_mode})</span>
                  <span>{formatCurrency(p.amount)}</span>
                </div>
              ))}
              {sale.balance_due > 0 && (
                <div className="flex justify-between font-bold">
                  <span>Balance Due</span>
                  <span>{formatCurrency(sale.balance_due)}</span>
                </div>
              )}
            </div>

            {gstSlabs.length > 0 && (
              <div className="border-b border-dashed border-slate-400 pb-2 mb-2 text-[9px]">
                <div className="font-bold mb-0.5">GST TAX BREAKUP</div>
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-slate-300 text-slate-600">
                      <th className="text-left">GST%</th>
                      <th className="text-right">Taxable</th>
                      <th className="text-right">CGST</th>
                      <th className="text-right">SGST</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gstSlabs.map((g) => (
                      <tr key={g.rate}>
                        <td>{g.rate}%</td>
                        <td className="text-right">{g.taxable.toFixed(2)}</td>
                        <td className="text-right">{(g.tax / 2).toFixed(2)}</td>
                        <td className="text-right">{(g.tax / 2).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {showBarcode && (
              <div className="flex flex-col items-center my-2">
                <svg width="180" height="26" viewBox="0 0 220 26">
                  {barcodeBars.map((b, i) => (
                    <rect key={i} x={b.x} y={0} width={b.w} height={22} fill="#0f172a" />
                  ))}
                </svg>
                <span className="text-[9px]">{sale.invoice_no}</span>
              </div>
            )}

            <div className="text-center text-[10px] pt-1">{shop.bill_footer || 'Thank you for your business!'}</div>
          </div>
        )}
      </div>
    </Modal>
  );
}
