import { jsPDF } from 'jspdf';
import type {
  Customer,
  CustomerLedgerEntry,
  CustomerLedgerStatementSummary,
  ShopSettings,
} from '../types';
import { formatDate, formatDateTime } from './format';
import { SOHAN_LOGO_SRC, resolveDisplayShopName } from '../components/Common/SohanLogo';
import type { GeneratedPdfOutcome } from './receiptPdf';

let cachedLedgerLogoDataUrl: string | null = null;

async function getLedgerLogoDataUrl(): Promise<string | null> {
  if (cachedLedgerLogoDataUrl) return cachedLedgerLogoDataUrl;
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
    if (dataUrl) cachedLedgerLogoDataUrl = dataUrl;
    return cachedLedgerLogoDataUrl;
  } catch {
    return null;
  }
}

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoneyRs(amount: number | string | null | undefined): string {
  const num = Number(amount || 0);
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return num < -0.005 ? `-Rs. ${formatted}` : `Rs. ${formatted}`;
}

function formatMoneyInr(amount: number | string | null | undefined): string {
  const num = Number(amount || 0);
  const abs = Math.abs(num);
  const formatted = abs.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return num < -0.005 ? `-₹${formatted}` : `₹${formatted}`;
}

function sanitizeStem(code: string, name: string): string {
  const base = `${code || 'CUST'}_${name || 'Ledger'}`
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (base || 'Customer_Ledger').slice(0, 64);
}

export interface CustomerLedgerPdfInput {
  customer: Customer & { customer_code?: string };
  summary: CustomerLedgerStatementSummary;
  entries: CustomerLedgerEntry[];
  shop: ShopSettings;
  filters: {
    from: string;
    to: string;
    type: string;
    invoiceNo: string;
    paymentRef: string;
  };
}

function buildPeriodLabel(filters: CustomerLedgerPdfInput['filters']): string {
  if (filters.from && filters.to) {
    return `${formatDate(filters.from)} to ${formatDate(filters.to)}`;
  }
  if (filters.from) {
    return `From ${formatDate(filters.from)} onwards`;
  }
  if (filters.to) {
    return `Up to ${formatDate(filters.to)}`;
  }
  return 'All Historical Transactions';
}

export function buildCustomerLedgerHtml(
  data: CustomerLedgerPdfInput,
  logoDataUrl?: string | null
): string {
  const { customer, summary, entries, shop, filters } = data;
  const displayShopName = resolveDisplayShopName(shop.shop_name);
  const customerCode = customer.customer_code || `CUST-${String(customer.id).padStart(4, '0')}`;
  const periodLabel = buildPeriodLabel(filters);
  const activeFilterNotes: string[] = [];
  if (filters.type && filters.type !== 'ALL') activeFilterNotes.push(`Type: ${filters.type}`);
  if (filters.invoiceNo.trim()) activeFilterNotes.push(`Invoice: ${filters.invoiceNo.trim()}`);
  if (filters.paymentRef.trim()) activeFilterNotes.push(`Payment Ref: ${filters.paymentRef.trim()}`);

  const closingValue =
    filters.from || filters.to || activeFilterNotes.length > 0
      ? summary.periodClosingBalance
      : summary.currentOutstandingBalance;

  const isDuePending = summary.hasPendingBalance;

  const rowsHtml = entries.length === 0
    ? `<tr><td colspan="6" style="text-align:center;padding:18px;color:#64748B;">No ledger transactions found for the selected criteria.</td></tr>`
    : entries
        .map(
          (row) => `
        <tr>
          <td>${escapeHtml(formatDateTime(row.date))}</td>
          <td class="mono">${escapeHtml(row.transactionId)}<br><span class="type-pill">${escapeHtml(row.type)}</span></td>
          <td>${escapeHtml(row.description)}</td>
          <td class="right mono">${row.debit > 0 ? escapeHtml(formatMoneyInr(row.debit)) : '—'}</td>
          <td class="right mono credit-text">${row.credit > 0 ? escapeHtml(formatMoneyInr(row.credit)) : '—'}</td>
          <td class="right mono bold ${row.balance > 0 ? 'due-text' : 'settled-text'}">${escapeHtml(formatMoneyInr(row.balance))}</td>
        </tr>
      `
        )
        .join('');

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<title>Customer Ledger — ${escapeHtml(customer.name)}</title>
<style>
  @page { size: A4; margin: 12mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'Segoe UI', Arial, sans-serif;
    font-size: 11px;
    line-height: 1.4;
    color: #1E293B;
    background: #FFFFFF;
    padding: 8px 12px;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 2px solid #0F766E;
    padding-bottom: 10px;
    margin-bottom: 12px;
  }
  .shop-brand { display: flex; gap: 12px; align-items: center; }
  .shop-logo { height: 46px; width: auto; object-fit: contain; }
  .shop-name { font-size: 17px; font-weight: 800; color: #172B4D; text-transform: uppercase; letter-spacing: 0.4px; }
  .muted { color: #64748B; font-size: 10px; }
  .doc-title { text-align: right; }
  .doc-title h1 { font-size: 14px; font-weight: 800; color: #172B4D; letter-spacing: 0.5px; }
  .status-pill {
    display: inline-block;
    margin-top: 4px;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 700;
    border: 1px solid ${isDuePending ? '#FDE68A' : '#BBF7D0'};
    background: ${isDuePending ? '#FFFBEB' : '#F0FDF4'};
    color: ${isDuePending ? '#D97706' : '#15803D'};
  }
  .info-grid {
    display: grid;
    grid-template-columns: 1.4fr 1fr;
    gap: 12px;
    background: #F8FAFC;
    border: 1px solid #E2E8F0;
    border-radius: 6px;
    padding: 10px 12px;
    margin-bottom: 12px;
  }
  .info-label { font-size: 9.5px; text-transform: uppercase; color: #64748B; font-weight: 700; letter-spacing: 0.4px; margin-bottom: 3px; }
  .cust-name { font-size: 13px; font-weight: 700; color: #172B4D; }
  .summary-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin-bottom: 14px;
  }
  .sum-card {
    border: 1px solid #E2E8F0;
    border-radius: 6px;
    padding: 8px 10px;
    background: #FFFFFF;
  }
  .sum-card.highlight {
    background: ${closingValue > 0.005 ? '#FFFBEB' : '#F0FDF4'};
    border-color: ${closingValue > 0.005 ? '#FDE68A' : '#BBF7D0'};
  }
  .sum-label { font-size: 9.5px; color: #64748B; font-weight: 600; }
  .sum-val { font-size: 13px; font-weight: 800; color: #172B4D; font-family: 'Consolas', monospace; margin-top: 2px; }
  .credit-text { color: #15803D; }
  .due-text { color: #D97706; }
  .settled-text { color: #15803D; }
  .mono { font-family: 'Consolas', 'Courier New', monospace; }
  .right { text-align: right; }
  .bold { font-weight: 700; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
  th {
    background: #172B4D;
    color: #FFFFFF;
    text-align: left;
    padding: 6px 7px;
    font-size: 10px;
    font-weight: 600;
  }
  td {
    border-bottom: 1px solid #E2E8F0;
    padding: 6px 7px;
    vertical-align: top;
    font-size: 10.2px;
  }
  tr:nth-child(even) td { background: #F8FAFC; }
  tfoot td {
    background: #F1F5F9 !important;
    border-top: 2px solid #334E68;
    border-bottom: 2px solid #172B4D;
    font-weight: 700;
    color: #172B4D;
    padding: 7px;
  }
  .type-pill {
    display: inline-block;
    font-size: 8.5px;
    color: #334E68;
    background: #E2E8F0;
    padding: 0 4px;
    border-radius: 3px;
    margin-top: 2px;
  }
  .footer {
    margin-top: 12px;
    padding-top: 8px;
    border-top: 1px dashed #CBD5E1;
    display: flex;
    justify-content: space-between;
    font-size: 9.5px;
    color: #64748B;
  }
</style>
</head>
<body>
  <div class="header">
    <div class="shop-brand">
      ${logoDataUrl ? `<img src="${logoDataUrl}" alt="${escapeHtml(displayShopName)}" class="shop-logo" />` : ''}
      <div>
        <div class="shop-name">${escapeHtml(displayShopName)}</div>
        ${shop.address ? `<div class="muted">${escapeHtml(shop.address)}</div>` : ''}
        <div class="muted">${shop.gstin ? `GSTIN: ${escapeHtml(shop.gstin)}` : ''}${shop.gstin && shop.phone ? ' · ' : ''}${shop.phone ? `Ph: ${escapeHtml(shop.phone)}` : ''}</div>
      </div>
    </div>
    <div class="doc-title">
      <h1>CUSTOMER ACCOUNT LEDGER</h1>
      <div class="muted">Generated: ${escapeHtml(formatDateTime(new Date().toISOString()))}</div>
      <div class="status-pill">${isDuePending ? 'OUTSTANDING DUE PENDING' : 'NO PENDING BALANCE'}</div>
    </div>
  </div>

  <div class="info-grid">
    <div>
      <div class="info-label">Customer Details</div>
      <div class="cust-name">${escapeHtml(customer.name)} <span class="mono muted">(${escapeHtml(customerCode)})</span></div>
      <div class="muted" style="margin-top:2px;">
        Mobile: <strong>${escapeHtml(customer.phone || '—')}</strong>
        ${customer.gstin ? ` &nbsp;|&nbsp; GSTIN: <span class="mono">${escapeHtml(customer.gstin)}</span>` : ''}
      </div>
      ${customer.address ? `<div class="muted" style="margin-top:2px;">Address: ${escapeHtml(customer.address)}</div>` : ''}
    </div>
    <div>
      <div class="info-label">Statement Scope</div>
      <div><strong>Period:</strong> ${escapeHtml(periodLabel)}</div>
      <div class="muted" style="margin-top:2px;">Entries Included: ${entries.length}</div>
      ${activeFilterNotes.length > 0 ? `<div class="muted" style="margin-top:2px;">Filters: ${escapeHtml(activeFilterNotes.join(' · '))}</div>` : ''}
      <div class="muted" style="margin-top:2px;">Credit Limit: ${customer.credit_limit > 0 ? escapeHtml(formatMoneyInr(customer.credit_limit)) : 'Unlimited'}</div>
    </div>
  </div>

  <div class="summary-grid">
    <div class="sum-card">
      <div class="sum-label">Opening Balance</div>
      <div class="sum-val">${escapeHtml(formatMoneyInr(summary.openingBalance))}</div>
    </div>
    <div class="sum-card">
      <div class="sum-label">Total Debit (Billed)</div>
      <div class="sum-val">${escapeHtml(formatMoneyInr(summary.totalDebit))}</div>
    </div>
    <div class="sum-card">
      <div class="sum-label">Total Credit (Paid / Ret)</div>
      <div class="sum-val credit-text">${escapeHtml(formatMoneyInr(summary.totalCredit))}</div>
    </div>
    <div class="sum-card highlight">
      <div class="sum-label">${filters.from || filters.to ? 'Period Closing Balance' : 'Closing Outstanding'}</div>
      <div class="sum-val ${closingValue > 0.005 ? 'due-text' : 'settled-text'}">${escapeHtml(formatMoneyInr(closingValue))}</div>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th style="width:17%">Date</th>
        <th style="width:16%">Transaction ID</th>
        <th style="width:31%">Description</th>
        <th class="right" style="width:12%">Debit</th>
        <th class="right" style="width:12%">Credit</th>
        <th class="right" style="width:12%">Balance</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
    <tfoot>
      <tr>
        <td colspan="3">Period Totals &amp; Closing Outstanding Balance</td>
        <td class="right mono">${escapeHtml(formatMoneyInr(summary.totalDebit))}</td>
        <td class="right mono credit-text">${escapeHtml(formatMoneyInr(summary.totalCredit))}</td>
        <td class="right mono ${summary.currentOutstandingBalance > 0.005 ? 'due-text' : 'settled-text'}">${escapeHtml(formatMoneyInr(summary.currentOutstandingBalance))}</td>
      </tr>
    </tfoot>
  </table>

  <div class="footer">
    <span>${escapeHtml(shop.bill_footer || 'Sohan Hardware Management System — Official Customer Statement')}</span>
    <span>Current Account Outstanding: <strong>${escapeHtml(formatMoneyInr(summary.currentOutstandingBalance))}</strong></span>
  </div>
</body>
</html>`;
}

function downloadLedgerBrowserJsPdf(
  data: CustomerLedgerPdfInput,
  logoDataUrl?: string | null
): string {
  const { customer, summary, entries, shop, filters } = data;
  const displayShopName = resolveDisplayShopName(shop.shop_name);
  const customerCode = customer.customer_code || `CUST-${String(customer.id).padStart(4, '0')}`;
  const periodLabel = buildPeriodLabel(filters);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const margin = 12;
  const usableW = pageW - margin * 2;
  let y = 13;

  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, 'PNG', margin, y - 2, 20, 13);
    } catch {
      // Ignore logo decode issues cleanly
    }
  }

  const textLeft = logoDataUrl ? margin + 23 : margin;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(23, 43, 77);
  doc.text(displayShopName.toUpperCase(), textLeft, y + 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  if (shop.address) {
    doc.text(doc.splitTextToSize(shop.address, 95), textLeft, y + 6.5);
  }
  const taxPh = [shop.gstin ? `GSTIN: ${shop.gstin}` : '', shop.phone ? `Ph: ${shop.phone}` : '']
    .filter(Boolean)
    .join(' | ');
  if (taxPh) {
    doc.text(taxPh, textLeft, y + 11.5);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(15, 118, 110);
  doc.text('CUSTOMER ACCOUNT LEDGER', pageW - margin, y + 2, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Printed: ${formatDateTime(new Date().toISOString())}`, pageW - margin, y + 6.5, { align: 'right' });
  doc.text(
    summary.hasPendingBalance ? 'Status: OUTSTANDING DUE PENDING' : 'Status: NO PENDING BALANCE',
    pageW - margin,
    y + 11,
    { align: 'right' }
  );

  y += 16;
  doc.setDrawColor(15, 118, 110);
  doc.setLineWidth(0.6);
  doc.line(margin, y, pageW - margin, y);
  y += 5;

  // Customer info + period box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, usableW, 19, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(23, 43, 77);
  doc.text(`${customer.name} (${customerCode})`, margin + 3, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(51, 78, 104);
  doc.text(
    `Mobile: ${customer.phone || '—'}${customer.gstin ? ` | GSTIN: ${customer.gstin}` : ''}`,
    margin + 3,
    y + 10.5
  );
  if (customer.address) {
    doc.text(doc.splitTextToSize(`Address: ${customer.address}`, 105)[0], margin + 3, y + 15);
  }

  doc.text(`Period: ${periodLabel}`, pageW - margin - 3, y + 5.5, { align: 'right' });
  doc.text(`Entries: ${entries.length}`, pageW - margin - 3, y + 10.5, { align: 'right' });
  doc.text(
    `Credit Limit: ${customer.credit_limit > 0 ? formatMoneyRs(customer.credit_limit) : 'Unlimited'}`,
    pageW - margin - 3,
    y + 15,
    { align: 'right' }
  );
  y += 23;

  // 4 Summary boxes
  const boxW = (usableW - 6) / 4;
  const closingVal =
    filters.from || filters.to || (filters.type && filters.type !== 'ALL') || filters.invoiceNo || filters.paymentRef
      ? summary.periodClosingBalance
      : summary.currentOutstandingBalance;

  const cards = [
    { label: 'Opening Balance', value: formatMoneyRs(summary.openingBalance), color: [23, 43, 77] as const },
    { label: 'Total Debit', value: formatMoneyRs(summary.totalDebit), color: [23, 43, 77] as const },
    { label: 'Total Credit', value: formatMoneyRs(summary.totalCredit), color: [21, 128, 61] as const },
    {
      label: filters.from || filters.to ? 'Period Closing' : 'Closing Balance',
      value: formatMoneyRs(closingVal),
      color: (closingVal > 0.005 ? [217, 119, 6] : [21, 128, 61]) as readonly [number, number, number],
    },
  ];
  cards.forEach((c, idx) => {
    const bx = margin + idx * (boxW + 2);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(bx, y, boxW, 13, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(c.label, bx + 2.5, y + 4.5);
    doc.setFont('courier', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(c.color[0], c.color[1], c.color[2]);
    doc.text(c.value, bx + 2.5, y + 10);
  });
  y += 17;

  // Table header helper
  const drawTableHeader = () => {
    doc.setFillColor(23, 43, 77);
    doc.rect(margin, y, usableW, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text('Date', margin + 2, y + 4.7);
    doc.text('Transaction ID', margin + 33, y + 4.7);
    doc.text('Description', margin + 62, y + 4.7);
    doc.text('Debit', margin + 132, y + 4.7, { align: 'right' });
    doc.text('Credit', margin + 158, y + 4.7, { align: 'right' });
    doc.text('Balance', pageW - margin - 2, y + 4.7, { align: 'right' });
    y += 7;
  };

  drawTableHeader();

  doc.setFontSize(7.8);
  for (let i = 0; i < entries.length; i++) {
    const row = entries[i];
    const descLines = doc.splitTextToSize(row.description || '', 50);
    const rowH = Math.max(7.5, descLines.length * 3.8 + 3);

    if (y + rowH > 274) {
      doc.addPage();
      y = 14;
      drawTableHeader();
    }

    if (i % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, y, usableW, rowH, 'F');
    }

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    doc.text(formatDateTime(row.date), margin + 2, y + 4.5);

    doc.setFont('courier', 'bold');
    doc.text(row.transactionId.slice(0, 18), margin + 33, y + 4.5);

    doc.setFont('helvetica', 'normal');
    doc.text(descLines, margin + 62, y + 4.5);

    doc.setFont('courier', 'normal');
    doc.setTextColor(23, 43, 77);
    doc.text(row.debit > 0 ? formatMoneyRs(row.debit) : '—', margin + 132, y + 4.5, { align: 'right' });

    doc.setTextColor(21, 128, 61);
    doc.text(row.credit > 0 ? formatMoneyRs(row.credit) : '—', margin + 158, y + 4.5, { align: 'right' });

    doc.setFont('courier', 'bold');
    if (row.balance > 0.005) doc.setTextColor(217, 119, 6);
    else doc.setTextColor(21, 128, 61);
    doc.text(formatMoneyRs(row.balance), pageW - margin - 2, y + 4.5, { align: 'right' });

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y + rowH, pageW - margin, y + rowH);
    y += rowH;
  }

  if (y + 18 > 282) {
    doc.addPage();
    y = 14;
  }

  y += 2;
  doc.setFillColor(241, 245, 249);
  doc.rect(margin, y, usableW, 8, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(23, 43, 77);
  doc.text('Totals & Current Outstanding', margin + 2, y + 5.2);
  doc.setFont('courier', 'bold');
  doc.text(formatMoneyRs(summary.totalDebit), margin + 132, y + 5.2, { align: 'right' });
  doc.setTextColor(21, 128, 61);
  doc.text(formatMoneyRs(summary.totalCredit), margin + 158, y + 5.2, { align: 'right' });
  doc.setTextColor(summary.currentOutstandingBalance > 0.005 ? 217 : 21, summary.currentOutstandingBalance > 0.005 ? 119 : 128, summary.currentOutstandingBalance > 0.005 ? 6 : 61);
  doc.text(formatMoneyRs(summary.currentOutstandingBalance), pageW - margin - 2, y + 5.2, { align: 'right' });

  y += 13;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    shop.bill_footer || 'Thank you for doing business with Sohan Hardware.',
    margin,
    y
  );

  const fileName = `${sanitizeStem(customerCode, customer.name)}.pdf`;
  doc.save(fileName);
  return fileName;
}

export async function exportCustomerLedgerPdf(data: CustomerLedgerPdfInput): Promise<GeneratedPdfOutcome> {
  const logoDataUrl = await getLedgerLogoDataUrl();
  const customerCode = data.customer.customer_code || `CUST-${String(data.customer.id).padStart(4, '0')}`;
  const stem = sanitizeStem(customerCode, data.customer.name);

  if (typeof window !== 'undefined' && window.electronAPI?.downloadBillPdf) {
    const html = buildCustomerLedgerHtml(data, logoDataUrl);
    const res = await window.electronAPI.downloadBillPdf({
      html,
      invoiceNo: stem,
      format: 'A4',
    });
    return {
      mode: 'electron',
      canceled: Boolean(res.canceled),
      filePath: res.filePath,
      fileName: res.fileName || `${stem}.pdf`,
      directory: res.directory,
    };
  }

  const fileName = downloadLedgerBrowserJsPdf(data, logoDataUrl);
  return {
    mode: 'browser',
    fileName,
  };
}
