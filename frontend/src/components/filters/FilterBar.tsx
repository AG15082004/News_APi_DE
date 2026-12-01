import clsx from 'clsx';
import { SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useFilterFacets, useFilterOptions } from '../../hooks/useDashboardData';
import { useFilters, type FilterKey } from '../../hooks/useFilters';
import type { FilterOption, Sentiment } from '../../types/api';
import { DATE_PRESETS, type DatePreset } from '../../utils/dateRange';
import { SENTIMENT_LABELS, countryName, titleCase } from '../../utils/format';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="eyebrow pl-1">{label}</span>
      {children}
    </label>
  );
}

export function FilterBar() {
  const { filters, datePreset, setFilter, setDatePreset, clearFilters, activeCount } = useFilters();
  const { data, isLoading, isFetching } = useFilterOptions();
  // Options that actually occur within the other active filters (e.g. only the sources that published
  // Business news in India yesterday), so the dropdowns agree with the KPI counts. Falls back to the
  // full lists until the narrowed ones load. The selected value is always kept so it stays visible.
  const facets = useFilterFacets(filters).data;
  const narrow = (all: FilterOption[] | undefined, scoped: FilterOption[] | undefined, selected?: string) => {
    const list = scoped ?? all ?? [];
    if (selected && !list.some((o) => o.value === selected)) {
      return [...list, { value: selected, count: 0 }].sort((a, b) => a.value.localeCompare(b.value));
    }
    return list;
  };
  const sourceOptions = narrow(data?.sources, facets?.sources, filters.source);
  const categoryOptions = narrow(data?.categories, facets?.categories, filters.category);
  const countryOptions = narrow(data?.countries, facets?.countries, filters.country);
  const [openMobile, setOpenMobile] = useState(false);
  const showCategories = Boolean(data?.capabilities.categories);
  const showCountries = (data?.countries.length ?? 0) > 1 || Boolean(filters.country);
  const min = data?.date_range.min_date ?? undefined;
  const max = data?.date_range.max_date ?? undefined;

  // Drop URL filter values that no longer exist in the data (e.g. a stale `country=gb` link).
  // Otherwise the dropdown shows "All" while the stale value silently filters everything out.
  // Only judged against fresh options (a just-arrived batch may add values the cached list lacks), and
  // categories only when the API reports them available (a temporary OneLake failure returns none).
  useEffect(() => {
    if (!data || isFetching) return;
    const lists = {
      source: data.sources,
      country: data.countries,
      ...(data.capabilities.categories ? { category: data.categories } : {}),
    } as Partial<Record<'source' | 'country' | 'category', { value: string }[]>>;
    for (const key of Object.keys(lists) as (keyof typeof lists)[]) {
      const value = filters[key];
      if (!value) continue;
      const options = lists[key] ?? [];
      // Sources match exactly (the API compares them case-sensitively); categories/countries are lower-cased by the API.
      const same = (o: { value: string }) => (key === 'source' ? o.value === value : o.value.toLowerCase() === value.toLowerCase());
      if (!options.some(same)) setFilter(key, undefined);
    }
  }, [data, isFetching, filters, setFilter]);

  const bind = (key: FilterKey) => ({
    value: (filters[key] as string | undefined) ?? '',
    onChange: (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => setFilter(key, e.target.value || undefined),
  });

  return (
    <div className="border-b border-black/[0.05] bg-canvas/60">
      <div className="px-4 py-3 sm:px-6 lg:px-10">
        <div className="flex items-center justify-between lg:hidden">
          <button
            type="button"
            className="btn-outline h-8 text-xs"
            onClick={() => setOpenMobile((v) => !v)}
            aria-expanded={openMobile}
            aria-controls="filter-panel"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
            {activeCount > 0 && <span className="tabular rounded-full bg-accent px-1.5 text-[10px] font-semibold text-white">{activeCount}</span>}
          </button>
          {activeCount > 0 && (
            <button type="button" className="btn-ghost h-8 text-xs text-accent" onClick={clearFilters}>
              Clear
            </button>
          )}
        </div>

        <div
          id="filter-panel"
          className={clsx(
            'grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end lg:[&>label]:w-36 2xl:[&>label]:w-44',
            openMobile ? 'mt-3 grid animate-fade-in' : 'hidden',
          )}
        >
          <Field label="Date">
            <select
              className="field"
              aria-label="Date range"
              value={datePreset}
              onChange={(e) => setDatePreset(e.target.value as DatePreset)}
            >
              {DATE_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
          {datePreset === 'custom' && (
            <>
              <Field label="From">
                <input
                  type="date"
                  className="field animate-pop-in"
                  min={min}
                  max={filters.end_date ?? max}
                  aria-label="Start date"
                  {...bind('start_date')}
                />
              </Field>
              <Field label="To">
                <input
                  type="date"
                  className="field animate-pop-in"
                  min={filters.start_date ?? min}
                  max={max}
                  aria-label="End date"
                  {...bind('end_date')}
                />
              </Field>
            </>
          )}
          <Field label="Sentiment">
            <select className="field" aria-label="Sentiment" {...bind('sentiment')}>
              <option value="">All</option>
              {(data?.sentiments ?? []).map((o) => (
                <option key={o.value} value={o.value}>
                  {SENTIMENT_LABELS[o.value as Sentiment] ?? o.value}
                </option>
              ))}
            </select>
          </Field>
          {showCategories && (
            <Field label="Category">
              <select className="field" aria-label="Category" disabled={isLoading} {...bind('category')}>
                <option value="">All</option>
                {categoryOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {titleCase(o.value)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Source">
            <select className="field" aria-label="Source" disabled={isLoading} {...bind('source')}>
              <option value="">All</option>
              {sourceOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.value}
                </option>
              ))}
            </select>
          </Field>
          {showCountries && (
            <Field label="Country">
              <select className="field" aria-label="Country" disabled={isLoading} {...bind('country')}>
                <option value="">All</option>
                {countryOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {countryName(o.value)}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <button
            type="button"
            className={clsx('btn-ghost hidden h-9 text-accent lg:ml-auto lg:inline-flex', activeCount === 0 && !filters.search && 'invisible')}
            onClick={clearFilters}
          >
            <X className="h-3.5 w-3.5" /> Clear
          </button>
        </div>
      </div>
    </div>
  );
}
