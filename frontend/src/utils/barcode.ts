import QRCode from 'qrcode';

/**
 * Generates a deterministic Code-39 style SVG barcode string for invoice/SKU display.
 */
export function buildBarcodeBars(value: string): { x: number; w: number }[] {
  const clean = value.toUpperCase().replace(/[^A-Z0-9\-. $/+%]/g, '') || '0000';
  const bars: { x: number; w: number }[] = [];
  let cursor = 2;

  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    for (let b = 0; b < 5; b++) {
      const bit = (code >> b) & 1;
      const barW = bit ? 2.5 : 1.2;
      bars.push({ x: cursor, w: barW });
      cursor += barW + (b % 2 === 0 ? 1.4 : 2.1);
    }
    cursor += 1.5;
  }
  return bars;
}

export async function generateUpiQrDataUrl(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
}): Promise<string> {
  const upiUri = `upi://pay?pa=${encodeURIComponent(params.upiId)}&pn=${encodeURIComponent(
    params.payeeName
  )}&am=${params.amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(params.note)}`;
  return QRCode.toDataURL(upiUri, {
    width: 140,
    margin: 1,
    color: { dark: '#0f172a', light: '#ffffff' },
  });
}
