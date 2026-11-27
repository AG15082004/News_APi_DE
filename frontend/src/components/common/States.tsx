import clsx from 'clsx';
import { CloudOff, Inbox, RefreshCw, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { ApiError } from '../../services/api';

export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={clsx('relative overflow-hidden rounded-lg bg-black/[0.05]', className)}>
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/60 to-transparent" />
    </div>
  );
}

export function ChartSkeleton({ height = 260 }: { height?: number }) {
  return (
    <div role="status" aria-label="Loading chart" className="flex flex-col justify-end gap-2" style={{ height }}>
      <div className="flex h-full items-end gap-2.5">
        {[55, 80, 40, 92, 65, 74, 48, 86].map((h, i) => (
          <div key={i} className="flex flex-1" style={{ height: `${h}%` }}>
            <Skeleton className="h-full w-full rounded-md" />
          </div>
        ))}
      </div>
      <Skeleton className="h-2.5 w-full" />
    </div>
  );
}

function StateIcon({ children, tone = 'ink' }: { children: ReactNode; tone?: 'ink' | 'negative' }) {
  return (
    <div
      className={clsx(
        'mb-4 flex h-12 w-12 items-center justify-center rounded-full',
        tone === 'negative' ? 'bg-negative-soft text-negative' : 'bg-black/[0.04] text-ink-400',
      )}
    >
      {children}
    </div>
  );
}

export function EmptyState({
  title = 'No results',
  message = 'Try adjusting your filters.',
  icon,
  action,
  compact,
}: {
  title?: string;
  message?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={clsx('flex animate-fade-in flex-col items-center justify-center text-center', compact ? 'py-8' : 'py-14')}>
      <StateIcon>{icon ?? <Inbox className="h-5 w-5" />}</StateIcon>
      <p className="text-[15px] font-semibold text-ink-900">{title}</p>
      <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-ink-500">{message}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** User-facing error: plain language only (no internal codes, hints or identifiers). */
export function ErrorState({ error, onRetry, compact }: { error: unknown; onRetry?: () => void; compact?: boolean }) {
  const apiError = error instanceof ApiError ? error : null;
  const offline = apiError?.code === 'network_error';
  const title = offline ? 'You’re offline' : 'Something went wrong';
  const message = offline
    ? 'We couldn’t reach the server. Check your connection and try again.'
    : apiError && apiError.status === 404
      ? 'This item is no longer available.'
      : 'We couldn’t load this data right now. Please try again in a moment.';
  return (
    <div role="alert" className={clsx('flex animate-fade-in flex-col items-center justify-center text-center', compact ? 'py-8' : 'py-14')}>
      <StateIcon tone="negative">{offline ? <WifiOff className="h-5 w-5" /> : <CloudOff className="h-5 w-5" />}</StateIcon>
      <p className="text-[15px] font-semibold text-ink-900">{title}</p>
      <p className="mt-1 max-w-sm text-[13px] leading-relaxed text-ink-500">{message}</p>
      {onRetry && (
        <button type="button" className="btn-outline mt-5" onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" /> Try Again
        </button>
      )}
    </div>
  );
}

/** Wraps a data widget with consistent loading / error / empty handling. */
export function DataState<T>({
  query,
  isEmpty,
  skeleton,
  empty,
  children,
}: {
  query: { data: T | undefined; isLoading: boolean; error: unknown; refetch: () => unknown };
  isEmpty?: (data: T) => boolean;
  skeleton?: ReactNode;
  empty?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.isLoading && !query.data) return <>{skeleton ?? <ChartSkeleton />}</>;
  if (query.error && !query.data) return <ErrorState error={query.error} onRetry={() => query.refetch()} compact />;
  if (!query.data) return null;
  if (isEmpty?.(query.data)) return <>{empty ?? <EmptyState compact />}</>;
  return <div className="animate-fade-in">{children(query.data)}</div>;
}
