// The only module that talks to the network. The browser calls FastAPI; it never reaches Fabric.
import type {
  ApiErrorBody,
  ArticleDetail,
  ArticleListResponse,
  CategoriesResponse,
  ConfidenceResponse,
  Filters,
  FilterFacetsResponse,
  FiltersResponse,
  FreshnessResponse,
  Granularity,
  HealthResponse,
  OverviewResponse,
  SortBy,
  SortOrder,
  SourcesResponse,
  TrendsResponse,
} from '../types/api';

const BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '/api';
const TIMEOUT_MS = 45_000;

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
    public readonly details: string[] = [],
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Params = Record<string, string | number | boolean | undefined | null>;

export function buildQuery(params: Params): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    search.set(key, String(value));
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}

export async function request<T>(path: string, params: Params = {}, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('Timeout', 'TimeoutError')), TIMEOUT_MS);
  signal?.addEventListener('abort', () => controller.abort(signal.reason), { once: true });

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}${buildQuery(params)}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    const timedOut = controller.signal.aborted;
    throw new ApiError(
      timedOut ? 'The request timed out. Please try again.' : 'Cannot reach the News Intelligence API.',
      0,
      timedOut ? 'client_timeout' : 'network_error',
      timedOut ? [] : ['Make sure the FastAPI backend is running on port 8000.'],
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    let body: Partial<ApiErrorBody> = {};
    try {
      body = await response.json();
    } catch {
      /* non-JSON error (e.g. proxy) */
    }
    const e = body.error;
    throw new ApiError(
      e?.message || `Request failed with status ${response.status}.`,
      response.status,
      e?.code || 'http_error',
      e?.details || [],
      e?.request_id,
    );
  }
  const data = (await response.json()) as T;
  if (import.meta.env.DEV && import.meta.env.MODE !== 'test') logFreshness(path, data);
  return data;
}

/** Development only: row count and newest published_at per data call, to compare with the lakehouse. */
function logFreshness(path: string, data: unknown): void {
  const d = data as Record<string, any>;
  const rows = d.total_articles ?? d.total ?? d.points?.length ?? d.items?.length;
  const dates: string[] = (d.items ?? []).map((i: any) => i?.published_at).filter(Boolean);
  const maxPublished =
    d.data_range?.max_date ?? d.max_published_at ?? dates.sort()[dates.length - 1];
  console.debug(`[api] ${path} rows=${rows ?? '-'} max_published_at=${maxPublished ?? '-'}`);
}

export interface ArticleQuery extends Filters {
  page?: number;
  page_size?: number;
  sort_by?: SortBy;
  sort_order?: SortOrder;
}

export const api = {
  health: (signal?: AbortSignal) => request<HealthResponse>('/health', {}, signal),
  filters: (signal?: AbortSignal) => request<FiltersResponse>('/filters', {}, signal),
  facets: (f: Filters, signal?: AbortSignal) => request<FilterFacetsResponse>('/filters/facets', { ...f }, signal),
  /** `refresh` makes the API drop its short-lived caches first (used by the refresh button). */
  freshness: (signal?: AbortSignal, refresh = false) =>
    request<FreshnessResponse>('/dashboard/freshness', { refresh: refresh || undefined }, signal),
  overview: (f: Filters, signal?: AbortSignal) => request<OverviewResponse>('/dashboard/overview', { ...f }, signal),
  trends: (f: Filters, granularity: Granularity = 'day', signal?: AbortSignal) =>
    request<TrendsResponse>('/dashboard/trends', { ...f, granularity }, signal),
  categories: (f: Filters, signal?: AbortSignal) =>
    request<CategoriesResponse>('/dashboard/categories', { ...f }, signal),
  sources: (f: Filters, limit = 15, signal?: AbortSignal) =>
    request<SourcesResponse>('/dashboard/sources', { ...f, limit }, signal),
  confidence: (f: Filters, topN = 5, signal?: AbortSignal) =>
    request<ConfidenceResponse>('/dashboard/confidence', { ...f, top_n: topN }, signal),
  articles: (q: ArticleQuery, signal?: AbortSignal) => request<ArticleListResponse>('/articles', { ...q }, signal),
  article: (id: string, signal?: AbortSignal) =>
    request<ArticleDetail>(`/articles/${encodeURIComponent(id)}`, {}, signal),
};
