import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TrendPoint } from '../../types/api';
import { ACCENT, SENTIMENT_COLORS, formatDate, formatNumber, formatScore, shortDate } from '../../utils/format';
import { AXIS_PROPS, CURSOR, ChartTooltip, GRID_PROPS } from './ChartTooltip';

const legendFormatter = (value: string) => <span className="text-xs text-slate-600">{value}</span>;

export function VolumeTrendChart({ points, height = 260 }: { points: TrendPoint[]; height?: number }) {
  if (points.length === 1) {
    return (
        <ResponsiveContainer width="100%" height={height}>
          <BarChart data={points} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid {...GRID_PROPS} vertical={false} />
            <XAxis dataKey="period" tickFormatter={shortDate} {...AXIS_PROPS} />
            <YAxis allowDecimals={false} {...AXIS_PROPS} />
            <Tooltip content={<ChartTooltip labelFormatter={formatDate} valueFormatter={(v) => formatNumber(v)} />} cursor={CURSOR} />
            <Bar dataKey="total" name="Articles" fill={ACCENT} radius={[8, 8, 0, 0]} maxBarSize={72} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={points} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id="volumeFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={ACCENT} stopOpacity={0.25} />
            <stop offset="100%" stopColor={ACCENT} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid {...GRID_PROPS} vertical={false} />
        <XAxis dataKey="period" tickFormatter={shortDate} minTickGap={24} {...AXIS_PROPS} />
        <YAxis allowDecimals={false} {...AXIS_PROPS} />
        <Tooltip content={<ChartTooltip labelFormatter={formatDate} valueFormatter={(v) => formatNumber(v)} />} />
        <Area type="monotone" dataKey="total" name="Articles" stroke={ACCENT} strokeWidth={2.25} fill="url(#volumeFill)" dot={points.length < 20} activeDot={{ r: 4 }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Sentiment counts over time. `keys` controls which series are drawn. */
export function SentimentTrendChart({
  points,
  keys = ['positive', 'negative'],
  height = 260,
}: {
  points: TrendPoint[];
  keys?: Array<'positive' | 'negative' | 'neutral'>;
  height?: number;
}) {
  const names = { positive: 'Positive', negative: 'Negative', neutral: 'Neutral' };
  const tooltip = (
    <ChartTooltip
      labelFormatter={formatDate}
      valueFormatter={(v) => formatNumber(v)}
      footer={(row) => `Avg sentiment score ${formatScore(row.avg_sentiment_score as number | null)}`}
    />
  );
  if (points.length === 1) {
    return (
        <ResponsiveContainer width="100%" height={height}>
          <BarChart data={points} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barGap={6}>
            <CartesianGrid {...GRID_PROPS} vertical={false} />
            <XAxis dataKey="period" tickFormatter={shortDate} {...AXIS_PROPS} />
            <YAxis allowDecimals={false} {...AXIS_PROPS} />
            <Tooltip content={tooltip} cursor={CURSOR} />
            <Legend iconType="circle" iconSize={8} formatter={legendFormatter} />
            {keys.map((k) => (
              <Bar key={k} dataKey={k} name={names[k]} fill={SENTIMENT_COLORS[k]} radius={[8, 8, 0, 0]} maxBarSize={56} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={points} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
        <CartesianGrid {...GRID_PROPS} vertical={false} />
        <XAxis dataKey="period" tickFormatter={shortDate} minTickGap={24} {...AXIS_PROPS} />
        <YAxis allowDecimals={false} {...AXIS_PROPS} />
        <Tooltip content={tooltip} />
        <Legend iconType="circle" iconSize={8} formatter={legendFormatter} />
        {keys.map((k) => (
          <Line
            key={k}
            type="monotone"
            dataKey={k}
            name={names[k]}
            stroke={SENTIMENT_COLORS[k]}
            strokeWidth={2.25}
            dot={points.length < 20}
            activeDot={{ r: 4 }}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
