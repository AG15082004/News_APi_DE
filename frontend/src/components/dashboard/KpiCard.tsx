import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { InfoTip } from '../common/InfoTip';
import { Skeleton } from '../common/States';

const tones = {
  ink: { icon: 'bg-ink-900 text-white', bar: 'bg-ink-900' },
  accent: { icon: 'bg-accent text-white', bar: 'bg-accent' },
  positive: { icon: 'bg-positive text-white', bar: 'bg-positive' },
  negative: { icon: 'bg-negative text-white', bar: 'bg-negative' },
  neutral: { icon: 'bg-ink-400 text-white', bar: 'bg-ink-400' },
};

export interface KpiCardProps {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  tone?: keyof typeof tones;
  caption?: ReactNode;
  share?: number | null; // 0-100, renders a thin share bar
  info?: string;
  loading?: boolean;
}

export function KpiCard({ label, value, icon: Icon, tone = 'ink', caption, share, info, loading }: KpiCardProps) {
  return (
    <div className="group relative flex min-w-0 flex-col rounded-2xl bg-white p-5 shadow-card ring-1 ring-black/[0.04] transition duration-300 ease-apple hover:-translate-y-0.5 hover:shadow-hover">
      <div className="flex items-center gap-2.5">
        <span className={clsx('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', tones[tone].icon)}>
          <Icon className="h-[15px] w-[15px]" strokeWidth={2.2} />
        </span>
        <p className="flex min-w-0 items-center gap-1 text-[13px] font-medium text-ink-600">
          <span className="truncate">{label}</span>
          {info && <InfoTip text={info} />}
        </p>
      </div>
      {loading ? (
        <>
          <Skeleton className="mt-4 h-9 w-24" />
          <Skeleton className="mt-2 h-3 w-20" />
        </>
      ) : (
        <>
          <p className="tabular mt-4 truncate font-display text-[32px] font-semibold leading-none tracking-tight text-ink-900">{value}</p>
          {caption && <p className="mt-2 truncate text-[13px] text-ink-500">{caption}</p>}
          {share !== undefined && share !== null && (
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-black/[0.05]" aria-hidden="true">
              <div
                className={clsx('h-full rounded-full transition-[width] duration-700 ease-spring', tones[tone].bar)}
                style={{ width: `${Math.min(100, Math.max(0, share))}%` }}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
