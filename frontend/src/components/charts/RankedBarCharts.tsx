import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ACCENT, SENTIMENT_COLORS, formatNumber, formatScore } from '../../utils/format';
import { AXIS_PROPS, CURSOR, ChartTooltip, GRID_PROPS, truncateTick } from './ChartTooltip';

export interface RankedDatum {
  label: string;
  value: number;
  hint?: string;
}

/** Horizontal ranked bars (e.g. top sources by article count). */
export function RankedBarChart({ data, color = ACCENT, valueName = 'Articles' }: { data: RankedDatum[]; color?: string; valueName?: string }) {
  const height = Math.max(180, data.length * 30 + 32);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 28, left: 4, bottom: 0 }} barCategoryGap={6}>
        <CartesianGrid {...GRID_PROPS} horizontal={false} />
        <XAxis type="number" allowDecimals={false} {...AXIS_PROPS} />
        <YAxis type="category" dataKey="label" width={140} tickFormatter={(v: string) => truncateTick(v, 21)} {...AXIS_PROPS} />
        <Tooltip
          cursor={CURSOR}
          content={<ChartTooltip valueFormatter={(v) => formatNumber(v)} footer={(row) => (row.hint as string) ?? null} />}
        />
        <Bar
          dataKey="value"
          name={valueName}
          fill={color}
          radius={[0, 6, 6, 0]}
          maxBarSize={20}
          label={{ position: 'right', fill: '#6e6e73', fontSize: 11, formatter: (v: number) => formatNumber(v) }}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Diverging bars for the signed sentiment score (positive_score - negative_score). */
export function ScoreBarChart({ data }: { data: RankedDatum[] }) {
  const height = Math.max(180, data.length * 30 + 32);
  const maxAbs = Math.max(0.1, ...data.map((d) => Math.abs(d.value)));
  const bound = Math.min(1, Math.ceil(maxAbs * 10) / 10);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 4, bottom: 0 }} barCategoryGap={6}>
        <CartesianGrid {...GRID_PROPS} horizontal={false} />
        <XAxis type="number" domain={[-bound, bound]} tickFormatter={(v: number) => v.toFixed(1)} {...AXIS_PROPS} />
        <YAxis type="category" dataKey="label" width={140} tickFormatter={(v: string) => truncateTick(v, 21)} {...AXIS_PROPS} />
        <ReferenceLine x={0} stroke="#c7c7cc" />
        <Tooltip
          cursor={CURSOR}
          content={<ChartTooltip valueFormatter={(v) => formatScore(v)} footer={(row) => (row.hint as string) ?? null} />}
        />
        <Bar dataKey="value" name="Avg sentiment score" radius={6} maxBarSize={18}>
          {data.map((d) => (
            <Cell
              key={d.label}
              fill={Math.abs(d.value) < 0.05 ? SENTIMENT_COLORS.neutral : d.value > 0 ? SENTIMENT_COLORS.positive : SENTIMENT_COLORS.negative}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
