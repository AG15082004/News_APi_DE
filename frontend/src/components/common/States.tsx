import clsx from 'clsx';
import { CloudOff, Inbox, Loader2, RefreshCw, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { ApiError } from '../../services/api';

export function Spinner({
  label = 'Loading',
  className,
  size = 'md',
  height,
}: {
  label?: string;
  className?: string;
  size?: 'sm' | 'md';
  height?: number;
}) {
  return (
    <div role="status" aria-label={label} className={clsx('flex items-center justify-center', className)} style={height ? { height } : undefined}>
      <Loader2 aria-hidden="true" className={clsx('animate-spin text-accent', size === 'sm' ? 'h-5 w-5' : 'h-7 w-7')} />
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
  query: {
    data: T | undefined;
    isLoading: boolean;
    error: unknown;
    refetch: () => unknown;
    /** True while `data` is the previous filter combination's result (keepPreviousData). */
    isPlaceholderData?: boolean;
  };
  isEmpty?: (data: T) => boolean;
  skeleton?: ReactNode;
  empty?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  const loader = <>{skeleton ?? <Spinner label="Loading chart" height={260} />}</>;
  const placeholder = Boolean(query.isPlaceholderData);
  if (query.isLoading && !query.data) return loader;
  // Placeholder data belongs to other filters: never present it as the answer when the real request failed.
  if (query.error && (!query.data || placeholder)) {
    return <ErrorState error={query.error} onRetry={() => query.refetch()} compact />;
  }
  if (!query.data) return null;
  if (isEmpty?.(query.data)) {
    // An empty result from the previous filters says nothing about the current ones: keep loading.
    return placeholder ? loader : <>{empty ?? <EmptyState compact />}</>;
  }
  return (
    <div className={clsx('animate-fade-in transition-opacity', placeholder && 'opacity-60')} aria-busy={placeholder}>
      {children(query.data)}
    </div>
  );
}
