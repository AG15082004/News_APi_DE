import type { TooltipProps } from 'recharts';

type Formatter = (value: number, name: string) => string;

export interface ChartTooltipProps extends TooltipProps<number, string> {
  valueFormatter?: Formatter;
  labelFormatter?: (label: string) => string;
  footer?: (payload: Record<string, unknown>) => string | null;
}

export function ChartTooltip({ active, payload, label, valueFormatter, labelFormatter, footer }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  const row = (payload[0]?.payload ?? {}) as Record<string, unknown>;
  const heading = labelFormatter ? labelFormatter(String(label ?? row.name ?? '')) : String(label ?? row.name ?? '');
  const footerText = footer?.(row);
  return (
    <div className="glass min-w-[170px] animate-pop-in rounded-xl px-3.5 py-2.5 text-xs shadow-lift ring-1 ring-black/[0.06]">
      {heading && <p className="mb-1.5 text-[13px] font-semibold text-ink-900">{heading}</p>}
      <ul className="space-y-1">
        {payload.map((item) => (
          <li key={String(item.dataKey ?? item.name)} className="flex items-center justify-between gap-5">
            <span className="flex items-center gap-1.5 text-ink-600">
              <span className="h-2 w-2 rounded-full" style={{ background: (item.color || item.payload?.fill) as string }} />
              {item.name}
            </span>
            <span className="tabular font-semibold text-ink-900">
              {valueFormatter ? valueFormatter(Number(item.value), String(item.name)) : String(item.value)}
            </span>
          </li>
        ))}
      </ul>
      {footerText && <p className="mt-2 border-t border-black/[0.06] pt-1.5 text-[11px] text-ink-500">{footerText}</p>}
    </div>
  );
}

export const AXIS_PROPS = {
  tick: { fill: '#8e8e93', fontSize: 11 },
  tickLine: false,
  axisLine: false,
} as const;

export const GRID_PROPS = { stroke: 'rgba(0,0,0,0.06)', strokeDasharray: '0' } as const;

export const CURSOR = { fill: 'rgba(0,0,0,0.035)', radius: 8 } as const;

export function truncateTick(value: string, max = 18): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}
