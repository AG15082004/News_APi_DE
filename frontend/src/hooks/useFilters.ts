import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Filters, Sentiment } from '../types/api';
import { isDatePreset, resolvePreset, type DatePreset } from '../utils/dateRange';
import { useCalendarDay } from './useCalendarDay';

const FILTER_KEYS = ['start_date', 'end_date', 'category', 'sentiment', 'source', 'country', 'search'] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];
/** URL-only key holding the date preset; never sent to the API (dates are resolved from it). */
const RANGE_KEY = 'range';
const URL_KEYS = [...FILTER_KEYS, RANGE_KEY] as const;
const SENTIMENTS = new Set(['positive', 'negative', 'neutral']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Preset used when the URL carries no date filter (what "Clear" returns to). */
export const DEFAULT_PRESET: DatePreset = 'yesterday';

function readDate(params: URLSearchParams, key: 'start_date' | 'end_date') {
  const value = params.get(key)?.trim();
  return value && DATE_RE.test(value) ? value : undefined;
}

/** Effective date preset: an explicit `range`, or `custom` for legacy links that only carry dates. */
function readPreset(params: URLSearchParams): DatePreset {
  const range = params.get(RANGE_KEY);
  if (isDatePreset(range)) return range;
  return readDate(params, 'start_date') || readDate(params, 'end_date') ? 'custom' : DEFAULT_PRESET;
}

/**
 * Dashboard filters live in the URL so they are shareable, survive reloads and stay in sync
 * when moving between pages. Changing any filter resets explorer pagination.
 */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const datePreset = readPreset(params);
  // Relative presets ("Today", "Yesterday", ...) roll over at local midnight even if the tab stays open.
  const today = useCalendarDay();

  const filters: Filters = useMemo(() => {
    const f: Filters = {};
    for (const key of FILTER_KEYS) {
      if (key === 'start_date' || key === 'end_date') continue;
      const value = params.get(key)?.trim();
      if (!value) continue;
      if (key === 'sentiment') {
        if (SENTIMENTS.has(value)) f.sentiment = value as Sentiment;
        continue;
      }
      f[key] = value;
    }
    if (datePreset === 'custom') {
      const start = readDate(params, 'start_date');
      const end = readDate(params, 'end_date');
      if (start) f.start_date = start;
      if (end) f.end_date = end;
    } else {
      Object.assign(f, resolvePreset(datePreset));
    }
    return f;
  }, [params, datePreset, today]);

  const update = useCallback(
    (mutate: (next: URLSearchParams) => void) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          mutate(next);
          next.delete('page');
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const setFilter = useCallback(
    (key: FilterKey, value: string | undefined) => {
      update((next) => {
        if (value) next.set(key, value);
        else next.delete(key);
        if (key === 'start_date' || key === 'end_date') {
          // Editing a date directly always means a custom range.
          next.set(RANGE_KEY, 'custom');
          // Keep the range valid: moving one bound past the other drags the other along.
          const start = readDate(next, 'start_date');
          const end = readDate(next, 'end_date');
          if (start && end && start > end) next.set(key === 'start_date' ? 'end_date' : 'start_date', value!);
        }
      });
    },
    [update],
  );

  const setDatePreset = useCallback(
    (preset: DatePreset) => {
      update((next) => {
        if (preset === 'custom') {
          // Seed the custom inputs with the range currently in view so they never start blank.
          const current = readPreset(next);
          if (current !== 'custom') {
            const seed = current === 'all' ? resolvePreset('last_7_days') : resolvePreset(current);
            if (seed.start_date) next.set('start_date', seed.start_date);
            if (seed.end_date) next.set('end_date', seed.end_date);
          }
          next.set(RANGE_KEY, 'custom');
          return;
        }
        next.delete('start_date');
        next.delete('end_date');
        next.set(RANGE_KEY, preset);
      });
    },
    [update],
  );

  const clearFilters = useCallback(() => {
    update((next) => URL_KEYS.forEach((k) => next.delete(k)));
  }, [update]);

  const activeCount =
    // The default range is not a user filter; counting it kept "Clear" visible while it did nothing.
    (datePreset !== DEFAULT_PRESET ? 1 : 0) +
    (['category', 'sentiment', 'source', 'country'] as const).filter((k) => filters[k]).length;

  return { filters, datePreset, setFilter, setDatePreset, clearFilters, activeCount, params, setParams };
}

/** Query string carrying only the shared filters (used when navigating between pages). */
export function filtersToSearch(params: URLSearchParams): string {
  const next = new URLSearchParams();
  for (const key of URL_KEYS) {
    if (key === 'search') continue;
    const value = params.get(key);
    if (value) next.set(key, value);
  }
  const text = next.toString();
  return text ? `?${text}` : '';
}
