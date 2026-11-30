import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { Menu, RotateCw } from 'lucide-react';
import { useOverview } from '../../hooks/useDashboardData';
import { useFilters } from '../../hooks/useFilters';
import { api } from '../../services/api';
import { DATE_PRESETS } from '../../utils/dateRange';
import { formatDate, formatNumber } from '../../utils/format';

function spanLabel(start?: string | null, end?: string | null): string | null {
  if (start && end) return start === end ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`;
  if (start) return `From ${formatDate(start)}`;
  if (end) return `Until ${formatDate(end)}`;
  return null;
}

export function Topbar({ title, onMenu }: { title: string; onMenu: () => void }) {
  const queryClient = useQueryClient();
  const fetching = useIsFetching() > 0;
  const { filters, datePreset } = useFilters();
  // Same query key as the pages, so this reuses their request: the count follows every filter.
  const { data } = useOverview(filters);
  const coverage =
    datePreset === 'all'
      ? spanLabel(data?.data_range.min_date, data?.data_range.max_date) ?? 'All time'
      : datePreset === 'custom'
        ? spanLabel(filters.start_date, filters.end_date) ?? 'Custom range'
        : DATE_PRESETS.find((p) => p.value === datePreset)?.label;

  return (
    <header className="glass sticky top-0 z-20 border-b border-black/[0.06]">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-10">
        <button type="button" className="btn-ghost -ml-2 h-9 w-9 p-0 lg:hidden" onClick={onMenu} aria-label="Open navigation">
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="min-w-0 flex-1 truncate font-display text-[22px] font-bold tracking-tight text-ink-900 sm:text-[26px]">{title}</h1>
        {data && (
          <p className="hidden text-[13px] text-ink-500 md:block">
            <span className="tabular font-medium text-ink-900">{formatNumber(data.total_articles)}</span> {data.total_articles === 1 ? 'article' : 'articles'}
            {coverage && <> · {coverage}</>}
          </p>
        )}
        <button
          type="button"
          className="btn-outline h-9 w-9 p-0"
          onClick={() =>
            // Ask the API to drop its caches first, then refetch everything (a failed purge still refetches).
            queryClient
              .fetchQuery({ queryKey: ['freshness'], queryFn: ({ signal }) => api.freshness(signal, true), staleTime: 0 })
              .catch(() => undefined)
              .finally(() => queryClient.invalidateQueries())
          }
          disabled={fetching}
          aria-label="Refresh data"
          title="Refresh"
        >
          <RotateCw className={clsx('h-4 w-4', fetching && 'animate-spin')} />
        </button>
      </div>
    </header>
  );
}
