import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { Sentiment } from '../../types/api';
import { SENTIMENTS, SENTIMENT_COLORS, SENTIMENT_LABELS, formatNumber, formatPercent } from '../../utils/format';
import { ChartTooltip } from './ChartTooltip';

export interface DonutDatum {
  sentiment: Sentiment;
  count: number;
  percentage: number;
}

export function SentimentDonut({ data, height = 220 }: { data: DonutDatum[]; height?: number }) {
  const total = data.reduce((sum, d) => sum + d.count, 0);
  const rows = SENTIMENTS.map((s) => data.find((d) => d.sentiment === s) ?? { sentiment: s, count: 0, percentage: 0 }).map(
    (d) => ({ ...d, name: SENTIMENT_LABELS[d.sentiment] }),
  );
  return (
    <div className="flex h-full flex-col items-center justify-center gap-6">
      <div className="relative w-full max-w-[220px]" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={rows.filter((r) => r.count > 0)}
              dataKey="count"
              nameKey="name"
              innerRadius="70%"
              outerRadius="96%"
              paddingAngle={2.5} cornerRadius={6} animationDuration={900} animationEasing="ease-out"
              stroke="none"
              startAngle={90}
              endAngle={-270}
            >
              {rows
                .filter((r) => r.count > 0)
                .map((r) => (
                  <Cell key={r.sentiment} fill={SENTIMENT_COLORS[r.sentiment]} />
                ))}
            </Pie>
            <Tooltip
              // Keep the tooltip above the centered total, which is absolutely positioned after the chart.
              wrapperStyle={{ zIndex: 20 }}
              content={
                <ChartTooltip
                  valueFormatter={(v) => `${formatNumber(v)} (${formatPercent(total ? (v * 100) / total : 0)})`}
                />
              }
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="tabular font-display text-[34px] font-semibold tracking-tight text-ink-900">{formatNumber(total)}</span>
          <span className="text-[11px] text-ink-500">articles</span>
        </div>
      </div>
      <ul className="w-full max-w-[280px] space-y-2.5">
        {rows.map((r) => (
          <li key={r.sentiment} className="flex items-center gap-3">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: SENTIMENT_COLORS[r.sentiment] }} />
            <span className="flex-1 text-sm text-slate-600">{r.name}</span>
            <span className="tabular text-sm font-semibold text-ink-900">{formatNumber(r.count)}</span>
            <span className="tabular w-14 text-right text-xs text-slate-500">{formatPercent(r.percentage)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
