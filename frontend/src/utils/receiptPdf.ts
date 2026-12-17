import { jsPDF } from 'jspdf';
import type { PrintFormat, SalesInvoice, ShopSettings } from '../types';
import { formatCurrency, formatDateTime, round2 } from './format';
import { buildBarcodeBars } from './barcode';
import { SOHAN_LOGO_SRC, resolveDisplayShopName } from '../components/Common/SohanLogo';

let cachedLogoDataUrl: string | null = null;

async function getLogoDataUrl(): Promise<string | null> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  try {
    const res = await fetch(SOHAN_LOGO_SRC);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
    if (dataUrl) cachedLogoDataUrl = dataUrl;
    return cachedLogoDataUrl;
  } catch {
    return null;
  }
}

export interface GeneratedPdfOutcome {
  mode: 'electron' | 'browser';
  canceled?: boolean;
  filePath?: string;
  fileName: string;
  directory?: string;
}

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPdfMoney(amount: number | string | null | undefined): string {
  const num = Number(amount || 0);
  return `Rs. ${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function sanitizePdfFilename(invoiceNo: string): string {
  return (String(invoiceNo || 'bill').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'bill') + '.pdf';
}

function buildGstSlabSummary(sale: SalesInvoice) {
  const map = new Map<number, { rate: number; taxable: number; tax: number; total: number }>();
  for (const it of sale.items || []) {
    const rate = Number(it.tax_rate_snapshot || 0);
    const gross = round2(Number(it.quantity) * Number(it.unit_price));
    const taxable = round2(Math.max(0, gross - Number(it.discount_amount || 0)));
    const total = round2(Number(it.line_total || taxable));
    const tax = round2(Math.max(0, total - taxable));
    const existing = map.get(rate) || { rate, taxable: 0, tax: 0, total: 0 };
    existing.taxable = round2(existing.taxable + taxable);
    existing.tax = round2(existing.tax + tax);
    existing.total = round2(existing.total + total);
    map.set(rate, existing);
  }
  return Array.from(map.values()).sort((a, b) => a.rate - b.rate);
}

/**
 * Generates clean self-contained HTML styled after a DMart retail POS receipt (thermal roll or A4).
 */
export function buildBillReceiptHtml(
  sale: SalesInvoice,
  shop: ShopSettings,
  formatOverride?: PrintFormat,
  options?: { duplicateMark?: boolean; showBarcode?: boolean; logoDataUrl?: string | null }
): string {
  const format = formatOverride || shop.print_format || 'THERMAL_80';
  const displayShopName = resolveDisplayShopName(shop.shop_name);
  const isA4 = format === 'A4';
  const bodyWidth = format === 'A4' ? '740px' : format === 'THERMAL_58' ? '200px' : '284px';
  const baseFontSize = format === 'A4' ? '12px' : format === 'THERMAL_58' ? '9.5px' : '10.5px';
  const showBarcode = options?.showBarcode ?? true;
  const duplicateMark = options?.duplicateMark ?? false;
  const logoImgHtml = options?.logoDataUrl
    ? `<img src="${options.logoDataUrl}" alt="${escapeHtml(displayShopName)}" style="height:${
        isA4 ? '44px' : format === 'THERMAL_58' ? '26px' : '32px'
      };width:auto;object-fit:contain;margin:0 auto 4px;display:block;" />`
    : '';

  const items = sale.items || [];
  const totalQty = items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);
  const slabs = buildGstSlabSummary(sale);
  const bars = buildBarcodeBars(sale.invoice_no);
  const barcodeSvg = bars
    .map((b) => `<rect x="${b.x}" y="0" width="${b.w}" height="24" fill="#0f172a" />`)
    .join('');

  const itemsRowsHtml = items
    .map((it, idx) => {
      const discText =
        Number(it.discount_amount || 0) > 0 ? ` | Disc: -${formatCurrency(it.discount_amount)}` : '';
      if (isA4) {
        return `
          <tr>
            <td>${idx + 1}</td>
            <td>
              <div class="bold">${escapeHtml(it.product_name_snapshot)}</div>
              <div class="muted">${escapeHtml(it.sku_snapshot)}</div>
            </td>
            <td class="right mono">${escapeHtml(it.quantity)} ${escapeHtml(it.unit_snapshot)}</td>
            <td class="right mono">${escapeHtml(formatCurrency(it.unit_price))}</td>
            <td class="right mono">${Number(it.discount_amount) > 0 ? escapeHtml(formatCurrency(it.discount_amount)) : '—'}</td>
            <td class="right mono">${escapeHtml(it.tax_rate_snapshot)}%</td>
            <td class="right mono bold">${escapeHtml(formatCurrency(it.line_total))}</td>
          </tr>
        `;
      }
      return `
        <tr>
          <td colspan="4" class="item-name">${idx + 1}. ${escapeHtml(it.product_name_snapshot)}</td>
        </tr>
        <tr class="item-sub">
          <td>${escapeHtml(it.sku_snapshot)} | ${escapeHtml(it.tax_rate_snapshot)}%${escapeHtml(discText)}</td>
          <td class="right">${escapeHtml(it.quantity)} ${escapeHtml(it.unit_snapshot)}</td>
          <td class="right">${escapeHtml(Number(it.unit_price).toFixed(2))}</td>
          <td class="right bold">${escapeHtml(Number(it.line_total).toFixed(2))}</td>
        </tr>
      `;
    })
    .join('');

  const gstBreakupRows = slabs
    .map(
      (s) => `
      <tr>
        <td>${s.rate}%</td>
        <td class="right">${escapeHtml(Number(s.taxable).toFixed(2))}</td>
        <td class="right">${escapeHtml(Number(s.tax / 2).toFixed(2))}</td>
        <td class="right">${escapeHtml(Number(s.tax / 2).toFixed(2))}</td>
        <td class="right bold">${escapeHtml(Number(s.tax).toFixed(2))}</td>
      </tr>
    `
    )
    .join('');

  const paymentsHtml = (sale.payments || [])
    .map(
      (p) => `
      <div class="row">
        <span>Paid (${escapeHtml(p.payment_mode)}${p.reference_no ? ` · ${escapeHtml(p.reference_no)}` : ''})</span>
        <span class="mono">${escapeHtml(formatCurrency(p.amount))}</span>
      </div>
    `
    )
    .join('');

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Bill ${escapeHtml(sale.invoice_no)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: ${bodyWidth};
    margin: 0 auto;
    padding: ${isA4 ? '20px' : '6px'};
    font-family: ${isA4 ? "'Segoe UI', Arial, sans-serif" : "'Consolas', 'Courier New', monospace"};
    font-size: ${baseFontSize};
    line-height: 1.35;
    color: #0f172a;
    background: #ffffff;
  }
  .center { text-align: center; }
  .right { text-align: right; }
  .bold { font-weight: 700; }
  .mono { font-family: 'Consolas', 'Courier New', monospace; }
  .muted { color: #475569; font-size: 0.88em; }
  .shop-title { font-size: ${isA4 ? '18px' : '1.25em'}; font-weight: 800; letter-spacing: 0.4px; text-transform: uppercase; color: #172B4D; }
  .dash-line { border-top: 1px dashed #334E68; margin: 6px 0; }
  .double-line { border-top: 2px solid #0F766E; border-bottom: 1px solid #172B4D; height: 4px; margin: 6px 0; }
  .badge { display: inline-block; border: 1px solid #0f172a; padding: 1px 6px; font-weight: 700; font-size: 0.85em; margin-bottom: 4px; }
  .row { display: flex; justify-content: space-between; gap: 6px; margin: 2px 0; }
  table { width: 100%; border-collapse: collapse; margin: 4px 0; }
  th { text-align: left; border-top: 1px dashed #334155; border-bottom: 1px dashed #334155; padding: 3px 2px; font-weight: 700; }
  td { padding: 2px 2px; vertical-align: top; }
  .item-name { padding-top: 4px; font-weight: 700; }
  .item-sub td { padding-bottom: 4px; border-bottom: 1px dotted #cbd5e1; font-size: 0.92em; color: #1e293b; }
  .totals-grand { font-size: ${isA4 ? '15px' : '1.2em'}; font-weight: 800; border-top: 1px dashed #0f172a; border-bottom: 1px dashed #0f172a; padding: 4px 0; margin: 4px 0; }
  .savings-box {
    border: 1.5px dashed #0f172a;
    background: #f8fafc;
    padding: 4px 6px;
    margin: 6px 0;
    text-align: center;
    font-weight: 800;
  }
  .gst-table th, .gst-table td { font-size: 0.85em; border-bottom: 1px dotted #cbd5e1; padding: 2px; }
  .barcode { margin: 8px auto 4px; text-align: center; }
  .footer { text-align: center; margin-top: 8px; font-size: 0.9em; color: #334155; }
</style>
</head>
<body>
  <div class="center">
    ${duplicateMark ? '<div class="badge">DUPLICATE COPY</div>' : ''}
    ${logoImgHtml}
    <div class="shop-title">${escapeHtml(displayShopName)}</div>
    ${shop.address ? `<div>${escapeHtml(shop.address)}</div>` : ''}
    ${shop.phone ? `<div>Tel: ${escapeHtml(shop.phone)}</div>` : ''}
    ${shop.gstin ? `<div class="bold">GSTIN: ${escapeHtml(shop.gstin)}</div>` : ''}
    <div class="double-line"></div>
    <div class="bold">TAX INVOICE / CASH MEMO</div>
  </div>

  <div class="dash-line"></div>
  <div class="row"><span>Bill No: <strong class="mono">${escapeHtml(sale.invoice_no)}</strong></span><span>Status: ${escapeHtml(sale.status)}</span></div>
  <div class="row"><span>Date: ${escapeHtml(formatDateTime(sale.invoice_date))}</span><span>Cashier: ${escapeHtml(sale.created_by_name || 'Seller')}</span></div>
  <div>Customer: <strong>${escapeHtml(sale.customer_name || 'Walk-in Customer')}</strong>${sale.customer_phone ? ` (${escapeHtml(sale.customer_phone)})` : ''}</div>
  ${sale.customer_gstin ? `<div>Cust GSTIN: <span class="mono">${escapeHtml(sale.customer_gstin)}</span></div>` : ''}

  <table>
    <thead>
      ${
        isA4
          ? '<tr><th>#</th><th>Item &amp; SKU</th><th class="right">Qty</th><th class="right">Rate</th><th class="right">Disc</th><th class="right">GST</th><th class="right">Amount</th></tr>'
          : '<tr><th>Item / GST</th><th class="right">Qty</th><th class="right">Rate</th><th class="right">Amt</th></tr>'
      }
    </thead>
    <tbody>
      ${itemsRowsHtml}
    </tbody>
  </table>

  <div class="row muted">
    <span>Items: ${items.length}</span>
    <span>Total Qty: ${round2(totalQty)}</span>
  </div>
  <div class="dash-line"></div>

  <div class="row"><span>Sub Total</span><span class="mono">${escapeHtml(formatCurrency(sale.subtotal))}</span></div>
  ${Number(sale.discount_amount) > 0 ? `<div class="row"><span>Discount / Savings</span><span class="mono">-${escapeHtml(formatCurrency(sale.discount_amount))}</span></div>` : ''}
  <div class="row"><span>GST Tax Total</span><span class="mono">${escapeHtml(formatCurrency(sale.tax_amount))}</span></div>

  <div class="row totals-grand">
    <span>NET PAYABLE</span>
    <span class="mono">${escapeHtml(formatCurrency(sale.grand_total))}</span>
  </div>

  ${
    Number(sale.discount_amount) > 0
      ? `<div class="savings-box">*** YOU SAVED ${escapeHtml(formatCurrency(sale.discount_amount))} ON THIS BILL ***</div>`
      : ''
  }

  ${paymentsHtml}
  ${Number(sale.balance_due) > 0 ? `<div class="row bold"><span>Balance Credit Due</span><span class="mono">${escapeHtml(formatCurrency(sale.balance_due))}</span></div>` : ''}

  ${
    slabs.length > 0
      ? `
    <div class="dash-line"></div>
    <div class="bold" style="font-size:0.88em; margin-bottom:2px;">GST TAX BREAKUP</div>
    <table class="gst-table">
      <thead><tr><th>GST%</th><th class="right">Taxable</th><th class="right">CGST</th><th class="right">SGST</th><th class="right">Tax</th></tr></thead>
      <tbody>${gstBreakupRows}</tbody>
    </table>
  `
      : ''
  }

  ${
    showBarcode
      ? `
    <div class="barcode">
      <svg width="${format === 'THERMAL_58' ? '160' : '210'}" height="26" viewBox="0 0 220 26">${barcodeSvg}</svg>
      <div class="mono" style="font-size:0.85em;">${escapeHtml(sale.invoice_no)}</div>
    </div>
  `
      : ''
  }

  <div class="dash-line"></div>
  <div class="footer">${escapeHtml(shop.bill_footer || 'Thank you for shopping with us! Visit again.')}</div>
</body>
</html>`;
}

/**
 * Generates and downloads a real DMart-style PDF directly in the browser using jsPDF.
 */
function downloadBrowserJsPdf(
  sale: SalesInvoice,
  shop: ShopSettings,
  format: PrintFormat,
  options?: { duplicateMark?: boolean; showBarcode?: boolean; logoDataUrl?: string | null }
): string {
  const items = sale.items || [];
  const slabs = buildGstSlabSummary(sale);
  const totalQty = items.reduce((sum, it) => sum + Number(it.quantity || 0), 0);
  const isA4 = format === 'A4';
  const pageW = isA4 ? 210 : format === 'THERMAL_58' ? 58 : 80;
  const margin = isA4 ? 14 : 4;
  const usableW = pageW - margin * 2;
  const logoH = options?.logoDataUrl ? (isA4 ? 14 : format === 'THERMAL_58' ? 8 : 10) : 0;
  const estHeight = isA4
    ? 297
    : Math.max(128, 72 + logoH + 4 + items.length * 11 + slabs.length * 5 + (sale.payments?.length || 1) * 5 + 34);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: isA4 ? 'a4' : [pageW, estHeight],
  });

  const fontName = isA4 ? 'helvetica' : 'courier';
  let y = isA4 ? 14 : 7;

  const drawDash = () => {
    doc.setDrawColor(100);
    doc.setLineDashPattern([1, 1], 0);
    doc.line(margin, y, pageW - margin, y);
    doc.setLineDashPattern([], 0);
    y += 3.2;
  };

  if (options?.duplicateMark) {
    doc.setFont(fontName, 'bold');
    doc.setFontSize(isA4 ? 9 : 7.5);
    doc.text('DUPLICATE COPY', pageW / 2, y, { align: 'center' });
    y += 4;
  }

  if (options?.logoDataUrl && logoH > 0) {
    try {
      const logoW = logoH * 1.5;
      doc.addImage(options.logoDataUrl, 'PNG', (pageW - logoW) / 2, y - 2, logoW, logoH);
      y += logoH + 1.5;
    } catch {
      // Proceed cleanly with text header if image decode fails
    }
  }

  // Shop Header
  const displayShopName = resolveDisplayShopName(shop.shop_name);
  doc.setFont(fontName, 'bold');
  doc.setFontSize(isA4 ? 15 : format === 'THERMAL_58' ? 9.5 : 11);
  doc.text(displayShopName.toUpperCase(), pageW / 2, y, { align: 'center' });
  y += isA4 ? 6 : 4.2;

  doc.setFont(fontName, 'normal');
  doc.setFontSize(isA4 ? 9.5 : format === 'THERMAL_58' ? 7 : 7.8);
  if (shop.address) {
    const addrLines = doc.splitTextToSize(shop.address, usableW);
    doc.text(addrLines, pageW / 2, y, { align: 'center' });
    y += addrLines.length * (isA4 ? 4.2 : 3.2);
  }
  if (shop.phone) {
    doc.text(`Tel: ${shop.phone}`, pageW / 2, y, { align: 'center' });
    y += isA4 ? 4.2 : 3.2;
  }
  if (shop.gstin) {
    doc.setFont(fontName, 'bold');
    doc.text(`GSTIN: ${shop.gstin}`, pageW / 2, y, { align: 'center' });
    y += isA4 ? 4.5 : 3.5;
  }

  doc.setFont(fontName, 'bold');
  doc.text('TAX INVOICE / CASH MEMO', pageW / 2, y, { align: 'center' });
  y += 3.5;
  drawDash();

  // Meta
  doc.setFont(fontName, 'normal');
  doc.setFontSize(isA4 ? 9 : format === 'THERMAL_58' ? 6.8 : 7.6);
  doc.text(`Bill: ${sale.invoice_no}`, margin, y);
  doc.text(`Status: ${sale.status}`, pageW - margin, y, { align: 'right' });
  y += isA4 ? 4.5 : 3.4;

  doc.text(`Date: ${formatDateTime(sale.invoice_date)}`, margin, y);
  doc.text(`Cashier: ${sale.created_by_name || 'Seller'}`, pageW - margin, y, { align: 'right' });
  y += isA4 ? 4.5 : 3.4;

  doc.text(`Customer: ${sale.customer_name || 'Walk-in Customer'}`, margin, y);
  y += isA4 ? 4.5 : 3.4;
  if (sale.customer_gstin) {
    doc.text(`Cust GSTIN: ${sale.customer_gstin}`, margin, y);
    y += isA4 ? 4.5 : 3.4;
  }
  drawDash();

  // Items Header
  doc.setFont(fontName, 'bold');
  doc.text('Particulars', margin, y);
  doc.text('Qty', margin + usableW * 0.56, y, { align: 'right' });
  doc.text('Rate', margin + usableW * 0.77, y, { align: 'right' });
  doc.text('Amt', pageW - margin, y, { align: 'right' });
  y += 3;
  drawDash();

  doc.setFont(fontName, 'normal');
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (isA4 && y > 265) {
      doc.addPage();
      y = 14;
    }
    doc.setFont(fontName, 'bold');
    const nameLines = doc.splitTextToSize(`${i + 1}. ${it.product_name_snapshot}`, usableW);
    doc.text(nameLines, margin, y);
    y += nameLines.length * (isA4 ? 4.2 : 3.2);

    doc.setFont(fontName, 'normal');
    doc.text(`${it.sku_snapshot} (${it.tax_rate_snapshot}%)`, margin, y);
    doc.text(`${it.quantity} ${it.unit_snapshot}`, margin + usableW * 0.56, y, { align: 'right' });
    doc.text(Number(it.unit_price).toFixed(2), margin + usableW * 0.77, y, { align: 'right' });
    doc.setFont(fontName, 'bold');
    doc.text(Number(it.line_total).toFixed(2), pageW - margin, y, { align: 'right' });
    doc.setFont(fontName, 'normal');
    y += isA4 ? 5 : 3.8;
  }

  drawDash();
  doc.text(`Items: ${items.length}`, margin, y);
  doc.text(`Total Qty: ${round2(totalQty)}`, pageW - margin, y, { align: 'right' });
  y += isA4 ? 4.8 : 3.6;

  doc.text('Sub Total', margin, y);
  doc.text(formatPdfMoney(sale.subtotal), pageW - margin, y, { align: 'right' });
  y += isA4 ? 4.5 : 3.4;

  if (Number(sale.discount_amount) > 0) {
    doc.text('Discount / Savings', margin, y);
    doc.text(`-${formatPdfMoney(sale.discount_amount)}`, pageW - margin, y, { align: 'right' });
    y += isA4 ? 4.5 : 3.4;
  }

  doc.text('GST Tax Total', margin, y);
  doc.text(formatPdfMoney(sale.tax_amount), pageW - margin, y, { align: 'right' });
  y += isA4 ? 4.5 : 3.5;

  drawDash();
  doc.setFont(fontName, 'bold');
  doc.setFontSize(isA4 ? 11 : format === 'THERMAL_58' ? 8.5 : 9.5);
  doc.text('NET PAYABLE', margin, y);
  doc.text(formatPdfMoney(sale.grand_total), pageW - margin, y, { align: 'right' });
  y += isA4 ? 5.5 : 4.2;

  doc.setFontSize(isA4 ? 9 : format === 'THERMAL_58' ? 6.8 : 7.6);
  if (Number(sale.discount_amount) > 0) {
    doc.rect(margin, y - 2.5, usableW, 5.5);
    doc.text(`*** YOU SAVED ${formatPdfMoney(sale.discount_amount)} ON THIS BILL ***`, pageW / 2, y + 1, {
      align: 'center',
    });
    y += 7;
  }

  doc.setFont(fontName, 'normal');
  for (const p of sale.payments || []) {
    doc.text(`Paid (${p.payment_mode}${p.reference_no ? ` · ${p.reference_no}` : ''})`, margin, y);
    doc.text(formatPdfMoney(p.amount), pageW - margin, y, { align: 'right' });
    y += isA4 ? 4.4 : 3.4;
  }
  if (Number(sale.balance_due) > 0) {
    doc.setFont(fontName, 'bold');
    doc.text('Balance Credit Due', margin, y);
    doc.text(formatPdfMoney(sale.balance_due), pageW - margin, y, { align: 'right' });
    y += isA4 ? 4.5 : 3.5;
  }

  if (slabs.length > 0) {
    drawDash();
    doc.setFont(fontName, 'bold');
    doc.text('GST TAX BREAKUP', margin, y);
    y += 3.5;
    doc.text('GST%', margin, y);
    doc.text('Taxable', margin + usableW * 0.42, y, { align: 'right' });
    doc.text('CGST', margin + usableW * 0.7, y, { align: 'right' });
    doc.text('SGST', pageW - margin, y, { align: 'right' });
    y += 3.2;
    doc.setFont(fontName, 'normal');
    for (const s of slabs) {
      doc.text(`${s.rate}%`, margin, y);
      doc.text(s.taxable.toFixed(2), margin + usableW * 0.42, y, { align: 'right' });
      doc.text((s.tax / 2).toFixed(2), margin + usableW * 0.7, y, { align: 'right' });
      doc.text((s.tax / 2).toFixed(2), pageW - margin, y, { align: 'right' });
      y += 3.2;
    }
  }

  if (options?.showBarcode ?? true) {
    y += 2;
    const bars = buildBarcodeBars(sale.invoice_no);
    const barW = Math.min(usableW - 4, 48);
    const startX = (pageW - barW) / 2;
    const scale = barW / 220;
    doc.setFillColor(15, 23, 42);
    for (const b of bars) {
      doc.rect(startX + b.x * scale, y, Math.max(0.25, b.w * scale), 6, 'F');
    }
    y += 8.5;
    doc.text(sale.invoice_no, pageW / 2, y, { align: 'center' });
    y += 4;
  }

  drawDash();
  doc.setFont(fontName, 'normal');
  const footerLines = doc.splitTextToSize(shop.bill_footer || 'Thank you for shopping with us! Visit again.', usableW);
  doc.text(footerLines, pageW / 2, y, { align: 'center' });

  const fileName = sanitizePdfFilename(sale.invoice_no);
  doc.save(fileName);
  return fileName;
}

/**
 * Automatically saves a DMart-style PDF bill silently to Documents/HSM-Bills in Electron,
 * or directly downloads the generated PDF in browser mode.
 */
export async function saveSaleBillPdf(
  sale: SalesInvoice,
  shop: ShopSettings,
  formatOverride?: PrintFormat,
  options?: { duplicateMark?: boolean; showBarcode?: boolean }
): Promise<GeneratedPdfOutcome> {
  const format = formatOverride || shop.print_format || 'THERMAL_80';
  const logoDataUrl = await getLogoDataUrl();
  const mergedOptions = { ...options, logoDataUrl };

  if (typeof window !== 'undefined' && window.electronAPI?.saveBillPdf) {
    const html = buildBillReceiptHtml(sale, shop, format, mergedOptions);
    const res = await window.electronAPI.saveBillPdf({
      html,
      invoiceNo: sale.invoice_no,
      format,
    });
    return {
      mode: 'electron',
      filePath: res.filePath,
      fileName: res.fileName || sanitizePdfFilename(sale.invoice_no),
      directory: res.directory,
    };
  }

  const fileName = downloadBrowserJsPdf(sale, shop, format, mergedOptions);
  return {
    mode: 'browser',
    fileName,
  };
}

/**
 * Explicitly downloads the PDF (opens Save As dialog defaulting to Downloads in Electron,
 * or downloads directly via browser Save in Chrome/Edge).
 */
export async function downloadSaleBillPdf(
  sale: SalesInvoice,
  shop: ShopSettings,
  formatOverride?: PrintFormat,
  options?: { duplicateMark?: boolean; showBarcode?: boolean }
): Promise<GeneratedPdfOutcome> {
  const format = formatOverride || shop.print_format || 'THERMAL_80';
  const logoDataUrl = await getLogoDataUrl();
  const mergedOptions = { ...options, logoDataUrl };

  if (typeof window !== 'undefined' && window.electronAPI?.downloadBillPdf) {
    const html = buildBillReceiptHtml(sale, shop, format, mergedOptions);
    const res = await window.electronAPI.downloadBillPdf({
      html,
      invoiceNo: sale.invoice_no,
      format,
    });
    return {
      mode: 'electron',
      canceled: Boolean(res.canceled),
      filePath: res.filePath,
      fileName: res.fileName || sanitizePdfFilename(sale.invoice_no),
      directory: res.directory,
    };
  }

  const fileName = downloadBrowserJsPdf(sale, shop, format, mergedOptions);
  return {
    mode: 'browser',
    fileName,
  };
}
