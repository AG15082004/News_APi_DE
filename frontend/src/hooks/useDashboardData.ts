import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api, type ArticleQuery } from '../services/api';
import type { Filters, Granularity } from '../types/api';

// Query keys include every filter so each combination is cached independently and
// identical requests from different widgets are de-duplicated.

export const useHealth = () =>
  useQuery({ queryKey: ['health'], queryFn: ({ signal }) => api.health(signal), refetchInterval: 120_000, retry: 0 });

/** How often an open dashboard re-reads its data from the API (also re-read on tab focus). */
export const DATA_REFRESH_MS = 60_000;

/**
 * How often an open dashboard checks Fabric for a new pipeline batch (also re-checked on tab focus).
 * The check is one cheap request; it keeps running in background tabs so a dashboard left open on
 * another tab or screen picks up a new batch without the refresh button.
 */
export const FRESHNESS_POLL_MS = 30_000;

export const useFreshness = () =>
  useQuery({
    queryKey: ['freshness'],
    queryFn: ({ signal }) => api.freshness(signal),
    refetchInterval: FRESHNESS_POLL_MS,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    staleTime: 0,
    retry: 0,
  });

export const useFilterOptions = () =>
  useQuery({ queryKey: ['filters'], queryFn: ({ signal }) => api.filters(signal), staleTime: 5 * 60_000 });

/** Source/category/country options narrowed to the active filters (so dropdowns match the KPIs). */
export const useFilterFacets = (f: Filters) =>
  useQuery({ queryKey: ['facets', f], queryFn: ({ signal }) => api.facets(f, signal), placeholderData: keepPreviousData });

export const useOverview = (f: Filters) =>
  useQuery({ queryKey: ['overview', f], queryFn: ({ signal }) => api.overview(f, signal), placeholderData: keepPreviousData });

export const useTrends = (f: Filters, granularity: Granularity = 'day') =>
  useQuery({
    queryKey: ['trends', f, granularity],
    queryFn: ({ signal }) => api.trends(f, granularity, signal),
    placeholderData: keepPreviousData,
  });

export const useCategories = (f: Filters) =>
  useQuery({ queryKey: ['categories', f], queryFn: ({ signal }) => api.categories(f, signal), placeholderData: keepPreviousData });

export const useSources = (f: Filters, limit = 15) =>
  useQuery({
    queryKey: ['sources', f, limit],
    queryFn: ({ signal }) => api.sources(f, limit, signal),
    placeholderData: keepPreviousData,
  });

export const useConfidence = (f: Filters, topN = 5) =>
  useQuery({
    queryKey: ['confidence', f, topN],
    queryFn: ({ signal }) => api.confidence(f, topN, signal),
    placeholderData: keepPreviousData,
  });

export const useArticles = (q: ArticleQuery) =>
  useQuery({ queryKey: ['articles', q], queryFn: ({ signal }) => api.articles(q, signal), placeholderData: keepPreviousData });

export const useArticle = (id: string | null) =>
  useQuery({
    queryKey: ['article', id],
    queryFn: ({ signal }) => api.article(id as string, signal),
    enabled: Boolean(id),
    staleTime: 5 * 60_000,
  });
