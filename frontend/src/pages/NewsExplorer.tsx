import { ArrowDownWideNarrow, ArrowUpNarrowWide, Search, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ArticleDetailDrawer } from '../components/articles/ArticleDetailDrawer';
import { ArticleTable } from '../components/articles/ArticleTable';
import { Pagination } from '../components/articles/Pagination';
import { Card } from '../components/common/Card';
import { EmptyState, ErrorState, Skeleton } from '../components/common/States';
import { useArticles, useFilterOptions } from '../hooks/useDashboardData';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useFilters } from '../hooks/useFilters';
import type { SortBy, SortOrder } from '../types/api';
import { formatNumber } from '../utils/format';

const SORT_OPTIONS: Array<{ value: SortBy; label: string }> = [
  { value: 'published_at', label: 'Publication date' },
  { value: 'confidence', label: 'Sentiment confidence' },
  { value: 'sentiment_score', label: 'Sentiment score' },
  { value: 'positive_score', label: 'Positive score' },
  { value: 'negative_score', label: 'Negative score' },
  { value: 'neutral_score', label: 'Neutral score' },
  { value: 'title', label: 'Title' },
  { value: 'source_name', label: 'Source' },
];
const SORT_VALUES = new Set(SORT_OPTIONS.map((o) => o.value));
const PAGE_SIZES = new Set([10, 20, 50, 100]);

function TableSkeleton() {
  return (
    <div className="space-y-2 px-5 py-4" role="status" aria-label="Loading articles">
      {Array.from({ length: 8 }).map((_, i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
    </div>
  );
}

export default function NewsExplorer() {
  const { filters, setFilter, clearFilters, params, setParams } = useFilters();
  const { data: options } = useFilterOptions();
  const [selected, setSelected] = useState<string | null>(null);
  const closeDrawer = useCallback(() => setSelected(null), []);

  // Pagination & sorting live in the URL next to the filters.
  const page = Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1);
  const rawSize = Number.parseInt(params.get('page_size') ?? '20', 10);
  const pageSize = PAGE_SIZES.has(rawSize) ? rawSize : 20;
  const rawSort = params.get('sort_by') as SortBy | null;
  const sortBy: SortBy = rawSort && SORT_VALUES.has(rawSort) ? rawSort : 'published_at';
  const sortOrder: SortOrder = params.get('sort_order') === 'asc' ? 'asc' : 'desc';

  const updateParams = useCallback(
    (changes: Record<string, string | undefined>, resetPage = true) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
          if (resetPage && !('page' in changes)) next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  // Debounced search box synced with the URL.
  const [searchText, setSearchText] = useState(filters.search ?? '');
  const debounced = useDebouncedValue(searchText.trim(), 350);
  useEffect(() => setSearchText(filters.search ?? ''), [filters.search]);
  useEffect(() => {
    if ((filters.search ?? '') !== debounced) setFilter('search', debounced || undefined);
  }, [debounced]);

  const query = useArticles({ ...filters, page, page_size: pageSize, sort_by: sortBy, sort_order: sortOrder });
  const data = query.data;

  // If filters shrink the result set below the current page, jump to the last page.
  useEffect(() => {
    if (data && data.total_pages > 0 && page > data.total_pages) updateParams({ page: String(data.total_pages) }, false);
  }, [data, page, updateParams]);

  const onSort = (column: SortBy) => {
    if (column === sortBy) updateParams({ sort_order: sortOrder === 'asc' ? 'desc' : 'asc' });
    else updateParams({ sort_by: column, sort_order: column === 'title' || column === 'source_name' ? 'asc' : 'desc' });
  };

  const hasAnyFilter = Object.keys(filters).length > 0;

  return (
    <div className="space-y-4">
      <Card bodyClassName="p-0">
        <div className="flex flex-col gap-3 p-5 md:flex-row md:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search"
              className="field h-10 rounded-xl pl-9 pr-9 text-[14px]"
              aria-label="Search headlines and descriptions"
              maxLength={200}
            />
            {searchText && (
              <button
                type="button"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-ink-900"
                onClick={() => setSearchText('')}
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 text-xs text-slate-500">
              <span className="whitespace-nowrap text-ink-500">Sort by</span>
              <select
                className="field h-10 w-48 rounded-xl"
                value={sortBy}
                onChange={(e) => updateParams({ sort_by: e.target.value })}
                aria-label="Sort by"
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn-outline h-10 w-10 rounded-xl p-0"
              onClick={() => updateParams({ sort_order: sortOrder === 'asc' ? 'desc' : 'asc' })}
              aria-label={sortOrder === 'asc' ? 'Sort descending' : 'Sort ascending'}
              title={sortOrder === 'asc' ? 'Ascending' : 'Descending'}
            >
              {sortOrder === 'asc' ? <ArrowUpNarrowWide className="h-4 w-4" /> : <ArrowDownWideNarrow className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between px-6 pb-3 text-[13px] text-ink-500">
          <span aria-live="polite">
            {data ? (
              <>
                <span className="tabular font-semibold text-ink-900">{formatNumber(data.total)}</span>{' '}
                {data.total === 1 ? 'article' : 'articles'}
                {filters.search && (
                  <>
                    {' '}
                    matching “<span className="font-medium text-ink-900">{filters.search}</span>”
                  </>
                )}
              </>
            ) : (
              'Loading articles…'
            )}
          </span>
          {query.isFetching && data && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" aria-label="Updating" />}
        </div>

        {query.isLoading && !data ? (
          <TableSkeleton />
        ) : query.error && !data ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : data && data.items.length === 0 ? (
          <EmptyState
            title="No articles found"
            message={hasAnyFilter ? 'No articles match your search and filters.' : 'There are no articles yet.'}
            action={
              hasAnyFilter ? (
                <button type="button" className="btn-outline h-8 text-xs" onClick={clearFilters}>
                  Clear search & filters
                </button>
              ) : undefined
            }
          />
        ) : data ? (
          <>
            <ArticleTable
              items={data.items}
              sortBy={sortBy}
              sortOrder={sortOrder}
              onSort={onSort}
              onSelect={(a) => setSelected(a.id)}
              showCategories={Boolean(options?.capabilities.categories)}
              dimmed={query.isPlaceholderData}
            />
            <Pagination
              page={data.page}
              pageSize={data.page_size}
              total={data.total}
              totalPages={data.total_pages}
              disabled={query.isFetching}
              onPageChange={(p) => updateParams({ page: p > 1 ? String(p) : undefined }, false)}
              onPageSizeChange={(size) => updateParams({ page_size: size === 20 ? undefined : String(size) })}
            />
          </>
        ) : null}
      </Card>

      <ArticleDetailDrawer articleId={selected} onClose={closeDrawer} />
    </div>
  );
}
