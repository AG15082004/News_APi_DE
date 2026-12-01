import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { SentimentCounts } from '../../types/api';
import { SENTIMENT_COLORS, formatNumber, formatPercent, formatScore } from '../../utils/format';
import { AXIS_PROPS, CURSOR, ChartTooltip, GRID_PROPS, truncateTick } from './ChartTooltip';

type Mode = 'grouped' | 'stacked' | 'percent';

export interface BreakdownDatum extends SentimentCounts {
  label: string;
}

const legendFormatter = (value: string) => <span className="text-xs text-slate-600">{value}</span>;

/**
 * Positive / negative / neutral counts per entity (category, source...).
 * grouped: side-by-side columns · stacked: horizontal stacked counts · percent: 100% stacked share.
 */
export function SentimentBreakdownChart({ data, mode = 'grouped', height }: { data: BreakdownDatum[]; mode?: Mode; height?: number }) {
  const horizontal = mode !== 'grouped';
  const rows = data.map((d) => {
    const classified = d.positive + d.negative + d.neutral;
    return mode === 'percent' && classified
      ? {
          ...d,
          positive: (d.positive * 100) / classified,
          negative: (d.negative * 100) / classified,
          neutral: (d.neutral * 100) / classified,
          raw: d,
        }
      : { ...d, raw: d };
  });
  const chartHeight = height ?? (horizontal ? Math.max(200, rows.length * 34 + 56) : 280);
  const valueFormatter = (v: number) => (mode === 'percent' ? formatPercent(v) : formatNumber(v));
  const tooltip = (
    <ChartTooltip
      valueFormatter={valueFormatter}
      footer={(row) => {
        const raw = row.raw as BreakdownDatum;
        return `${formatNumber(raw.total)} articles · avg score ${formatScore(raw.avg_sentiment_score)}`;
      }}
    />
  );
  const stackId = mode === 'grouped' ? undefined : 's';
  const radius: [number, number, number, number] = mode === 'grouped' ? [4, 4, 0, 0] : [0, 0, 0, 0];

  const chart = (
    <ResponsiveContainer width="100%" height={chartHeight}>
      <BarChart
        data={rows}
        layout={horizontal ? 'vertical' : 'horizontal'}
        margin={{ top: 4, right: 12, left: horizontal ? 4 : -12, bottom: 0 }}
        barCategoryGap={horizontal ? 8 : '20%'}
        barGap={2}
      >
        <CartesianGrid {...GRID_PROPS} horizontal={!horizontal} vertical={horizontal} />
        {horizontal ? (
          <>
            <XAxis type="number" {...AXIS_PROPS} domain={mode === 'percent' ? [0, 100] : [0, 'auto']} tickFormatter={(v) => (mode === 'percent' ? `${v}%` : String(v))} allowDecimals={false} />
            <YAxis type="category" dataKey="label" width={132} tickFormatter={(v: string) => truncateTick(v, 20)} {...AXIS_PROPS} />
          </>
        ) : (
          <>
            <XAxis dataKey="label" interval={0} tickFormatter={(v: string) => truncateTick(v, 12)} {...AXIS_PROPS} />
            <YAxis allowDecimals={false} {...AXIS_PROPS} />
          </>
        )}
        <Tooltip content={tooltip} cursor={CURSOR} />
        <Legend iconType="circle" iconSize={8} formatter={legendFormatter} />
        <Bar dataKey="positive" name="Positive" stackId={stackId} fill={SENTIMENT_COLORS.positive} radius={radius} maxBarSize={horizontal ? 22 : 28} />
        <Bar dataKey="neutral" name="Neutral" stackId={stackId} fill={SENTIMENT_COLORS.neutral} radius={radius} maxBarSize={horizontal ? 22 : 28} />
        <Bar dataKey="negative" name="Negative" stackId={stackId} fill={SENTIMENT_COLORS.negative} radius={radius} maxBarSize={horizontal ? 22 : 28} />
      </BarChart>
    </ResponsiveContainer>
  );
  if (horizontal) return chart;
  // Each category group needs ~76px for its bars and label; narrower screens scroll the chart sideways.
  return (
    <div className="relative -mx-2 overflow-x-auto overscroll-x-contain px-2">
      <div style={{ minWidth: rows.length * 76 }}>{chart}</div>
    </div>
  );
}
