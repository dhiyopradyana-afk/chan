import { useState } from 'react';
import { formatIDR } from '../utils/laundryLogic';

export interface FinanceChartPoint {
  label: string;
  income: number;
  expense: number;
}

interface FinanceChartProps {
  data: FinanceChartPoint[];
  height?: number;
}

export function FinanceChart({ data, height = 260 }: FinanceChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (data.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-500">
        Belum ada data pemasukan atau pengeluaran pada periode ini.
      </div>
    );
  }

  const maxVal = Math.max(10000, ...data.map((d) => Math.max(d.income, d.expense)));
  const svgWidth = 720;
  const svgHeight = height;
  const padLeft = 74;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 38;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;
  const groupW = plotW / data.length;
  const barW = Math.min(20, Math.max(6, groupW * 0.28));

  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="w-full">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-5 text-xs font-medium text-slate-600">
          <span className="inline-flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-600" aria-hidden="true" />
            Pemasukan Diterima
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-blue-900" aria-hidden="true" />
            Pengeluaran Operasional
          </span>
        </div>
        {hoveredIdx !== null && data[hoveredIdx] && (
          <div className="flex items-center gap-3 text-xs text-slate-700 font-mono tabular-nums">
            <span className="font-semibold text-slate-900">{data[hoveredIdx].label}</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700">Masuk: {formatIDR(data[hoveredIdx].income)}</span>
            <span aria-hidden="true">·</span>
            <span className="text-blue-900">Keluar: {formatIDR(data[hoveredIdx].expense)}</span>
          </div>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="h-auto w-full min-w-[460px]"
          role="img"
          aria-label="Grafik pemasukan dan pengeluaran"
        >
          {ticks.map((ratio) => {
            const y = padTop + plotH - ratio * plotH;
            const val = Math.round(maxVal * ratio);
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={svgWidth - padRight}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray={ratio === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px]"
                  style={{ fontFamily: 'JetBrains Mono, monospace' }}
                >
                  {val >= 1000000
                    ? `${(val / 1000000).toFixed(1)}jt`
                    : val >= 1000
                    ? `${Math.round(val / 1000)}rb`
                    : `${val}`}
                </text>
              </g>
            );
          })}

          {data.map((d, i) => {
            const cx = padLeft + i * groupW + groupW / 2;
            const incH = (d.income / maxVal) * plotH;
            const expH = (d.expense / maxVal) * plotH;
            const incY = padTop + plotH - incH;
            const expY = padTop + plotH - expH;
            const isHovered = hoveredIdx === i;

            return (
              <g
                key={`${d.label}-${i}`}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={padLeft + i * groupW}
                  y={padTop}
                  width={groupW}
                  height={plotH}
                  fill={isHovered ? '#F1F5F9' : 'transparent'}
                  rx={4}
                />
                <rect
                  x={cx - barW - 1.5}
                  y={incY}
                  width={barW}
                  height={Math.max(incH, d.income > 0 ? 2 : 0)}
                  fill="#059669"
                  rx={3}
                />
                <rect
                  x={cx + 1.5}
                  y={expY}
                  width={barW}
                  height={Math.max(expH, d.expense > 0 ? 2 : 0)}
                  fill="#1E3A8A"
                  rx={3}
                />
                <text
                  x={cx}
                  y={svgHeight - 12}
                  textAnchor="middle"
                  className="fill-slate-500 text-[10px]"
                >
                  {d.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
