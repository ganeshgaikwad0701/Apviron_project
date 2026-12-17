import { useState } from 'react';
import { formatShortCurrency } from '../../utils/format';

interface ChartPoint {
  date: string;
  label: string;
  sales: number;
  purchases: number;
}

export function SalesPurchaseChart({ data, currency = '₹' }: { data: ChartPoint[]; currency?: string }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return <div className="h-56 flex items-center justify-center text-sm text-slate-400">No chart data available</div>;
  }

  const rawMax = Math.max(0, ...data.flatMap((d) => [d.sales, d.purchases]));
  const maxVal = rawMax > 0 ? rawMax : 1;
  const barGroupWidth = 100 / data.length;

  return (
    <div className="w-full">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-4 text-xs font-medium text-[#64748B]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#0F766E] inline-block" />
            Sales
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#172B4D] inline-block" />
            Purchases
          </span>
        </div>
        {hoverIdx !== null && data[hoverIdx] && (
          <div className="text-xs font-medium text-[#1E293B] bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 py-1 rounded-md">
            <span className="font-semibold">{data[hoverIdx].label}:</span> Sales{' '}
            <span className="text-[#0F766E] font-mono">{formatShortCurrency(data[hoverIdx].sales, currency)}</span> | Purchases{' '}
            <span className="text-[#172B4D] font-mono">{formatShortCurrency(data[hoverIdx].purchases, currency)}</span>
          </div>
        )}
      </div>

      <div className="relative h-56 border-b border-l border-[#E2E8F0] pl-10 pb-6 pt-2">
        {/* Y-axis gridlines */}
        {[1, 0.75, 0.5, 0.25, 0].map((frac) => (
          <div
            key={frac}
            style={{ bottom: `${24 + frac * 184}px` }}
            className="absolute left-0 right-0 flex items-center pointer-events-none"
          >
            <span className="text-[10px] font-mono text-[#64748B] w-9 text-right pr-1.5">
              {formatShortCurrency(rawMax * frac, currency)}
            </span>
            <div className="flex-1 border-t border-dashed border-[#E2E8F0]/70" />
          </div>
        ))}

        {/* Bars */}
        <div className="relative h-full flex items-end justify-between gap-1">
          {data.map((d, idx) => {
            const sPct = Math.max(d.sales > 0 ? 3 : 0, (d.sales / maxVal) * 100);
            const pPct = Math.max(d.purchases > 0 ? 3 : 0, (d.purchases / maxVal) * 100);
            return (
              <div
                key={d.date}
                style={{ width: `${barGroupWidth}%` }}
                className="h-full flex flex-col justify-end items-center group cursor-pointer relative"
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
              >
                <div className="w-full h-full flex items-end justify-center gap-0.5 px-0.5">
                  <div
                    style={{ height: `${sPct}%` }}
                    className="w-1/2 max-w-[14px] bg-[#0F766E] group-hover:bg-[#115E59] rounded-t-sm transition-all"
                  />
                  <div
                    style={{ height: `${pPct}%` }}
                    className="w-1/2 max-w-[14px] bg-[#172B4D] group-hover:bg-[#334E68] rounded-t-sm transition-all"
                  />
                </div>
                <span className="absolute -bottom-5 text-[10px] text-[#64748B] whitespace-nowrap">
                  {idx % 2 === 0 ? d.label.split(' ')[0] : ''}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
