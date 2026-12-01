import clsx from 'clsx';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { InfoTip } from '../common/InfoTip';
import { Spinner } from '../common/States';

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
  className?: string;
}

export function KpiCard({ label, value, icon: Icon, tone = 'ink', caption, share, info, loading, className }: KpiCardProps) {
  return (
    <div
      className={clsx(
        'group relative flex min-w-0 flex-col rounded-2xl bg-white p-4 shadow-card ring-1 ring-black/[0.04] transition duration-300 ease-apple hover:-translate-y-0.5 hover:shadow-hover sm:p-5',
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <span className={clsx('flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', tones[tone].icon)}>
          <Icon className="h-[15px] w-[15px]" strokeWidth={2.2} />
        </span>
        <p className="flex min-h-7 min-w-0 items-center gap-1 text-[12px] font-medium leading-tight text-ink-600 sm:text-[13px]">
          <span className="line-clamp-2 break-words">{label}</span>
          {info && <InfoTip text={info} />}
        </p>
      </div>
      {loading ? (
        <Spinner label={`Loading ${label}`} size="sm" className="mt-4 h-14 !justify-start" />
      ) : (
        <>
          <p className="tabular mt-3 truncate font-display text-[26px] font-semibold leading-none tracking-tight text-ink-900 sm:mt-4 sm:text-[30px] 2xl:text-[32px]">{value}</p>
          {caption && <p className="mt-2 line-clamp-2 text-[12px] leading-snug text-ink-500 sm:text-[13px]">{caption}</p>}
          {share !== undefined && share !== null && (
            // Pinned to the bottom so the bars line up across a row even when captions wrap.
            <div className="mt-auto pt-4" aria-hidden="true">
              <div className="h-1.5 overflow-hidden rounded-full bg-black/[0.05]">
                <div
                  className={clsx('h-full rounded-full transition-[width] duration-700 ease-spring', tones[tone].bar)}
                  style={{ width: `${Math.min(100, Math.max(0, share))}%` }}
                />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
