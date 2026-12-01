// Typed mirror of the FastAPI Pydantic response schemas (backend/app/schemas).

export type Sentiment = 'positive' | 'negative' | 'neutral';
export type ConfidenceLevel = 'very_high' | 'high' | 'medium' | 'low';
export type Granularity = 'day' | 'week' | 'month';
export type SortBy =
  | 'published_at'
  | 'confidence'
  | 'positive_score'
  | 'negative_score'
  | 'neutral_score'
  | 'sentiment_score'
  | 'title'
  | 'source_name';
export type SortOrder = 'asc' | 'desc';

export interface Filters {
  start_date?: string;
  end_date?: string;
  category?: string;
  sentiment?: Sentiment;
  source?: string;
  country?: string;
  search?: string;
}

export interface DateRange {
  min_date: string | null;
  max_date: string | null;
}

export interface SentimentCounts {
  total: number;
  positive: number;
  negative: number;
  neutral: number;
  avg_sentiment_score: number | null;
}

export interface OverviewResponse {
  total_articles: number;
  positive_articles: number;
  negative_articles: number;
  neutral_articles: number;
  unclassified_articles: number;
  positive_percentage: number;
  negative_percentage: number;
  neutral_percentage: number;
  overall_sentiment_score: number | null;
  average_confidence: number | null;
  unique_sources: number;
  unique_countries: number;
  data_range: DateRange;
  last_processed_at: string | null;
  /** Articles (within the filters) from the latest pipeline batch. */
  new_articles?: number;
  filters: Filters;
}

export interface FreshnessResponse {
  /** Changes whenever the Fabric pipeline delivers new or changed Gold data. */
  data_version: string | null;
  latest_batch_id: string | null;
  last_processed_at: string | null;
  max_published_at: string | null;
  total_articles: number;
  new_articles: number;
  changed: boolean;
  checked_at: string;
}

export interface TrendPoint extends SentimentCounts {
  period: string;
}

export interface TrendsResponse {
  granularity: Granularity;
  points: TrendPoint[];
}

export interface CategoryItem extends SentimentCounts {
  category: string;
}

export interface CategoriesResponse {
  available: boolean;
  message: string | null;
  multi_label: boolean;
  items: CategoryItem[];
}

export interface SourceItem extends SentimentCounts {
  source_name: string;
  source_url: string | null;
  countries: number;
}

export interface CountryItem extends SentimentCounts {
  country: string;
  sources: number;
}

export interface SourcesResponse {
  unique_sources: number;
  total_articles: number;
  items: SourceItem[];
  countries: CountryItem[];
}

export interface ArticleSummary {
  id: string;
  title: string | null;
  description: string | null;
  url: string;
  source_name: string | null;
  source_url: string | null;
  country: string | null;
  categories: string[];
  published_at: string | null;
  sentiment: Sentiment | null;
  positive_score: number | null;
  negative_score: number | null;
  neutral_score: number | null;
  confidence: number | null;
  confidence_level: ConfidenceLevel | null;
  sentiment_score: number | null;
  /** True when the article arrived in the latest pipeline batch. */
  is_new?: boolean;
}

export interface ArticleDetail extends ArticleSummary {
  sentiment_model: string | null;
  sentiment_processed_at: string | null;
}

export interface ArticleListResponse {
  items: ArticleSummary[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  sort_by: SortBy;
  sort_order: SortOrder;
}

export interface SentimentAverages {
  positive: number | null;
  negative: number | null;
  neutral: number | null;
}

export interface ConfidenceLevelCounts {
  sentiment: Sentiment;
  very_high: number;
  high: number;
  medium: number;
  low: number;
}

export interface HistogramBin {
  bin_start: number;
  bin_end: number;
  positive: number;
  negative: number;
  neutral: number;
}

export interface ConfidenceResponse {
  thresholds: { very_high: number; high: number; medium: number; note: string };
  classified_articles: number;
  average_confidence: number | null;
  average_label_confidence: SentimentAverages;
  average_scores: SentimentAverages;
  levels: ConfidenceLevelCounts[];
  histogram: HistogramBin[];
  top_positive: ArticleSummary[];
  top_negative: ArticleSummary[];
}

export interface FilterOption {
  value: string;
  count: number;
}

/** Dropdown options within the active filters; each list ignores its own filter. */
export interface FilterFacetsResponse {
  categories: FilterOption[];
  sources: FilterOption[];
  countries: FilterOption[];
  filters: Filters;
}

export interface FiltersResponse {
  categories: FilterOption[];
  sentiments: FilterOption[];
  sources: FilterOption[];
  countries: FilterOption[];
  date_range: DateRange;
  total_articles: number;
  capabilities: { categories: boolean };
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  version: string;
  environment: string;
  database: {
    status: 'ok' | 'not_configured' | 'error' | 'skipped';
    latency_ms: number | null;
    auth_mode: string;
    categories_available: boolean | null;
    code: string | null;
    message: string | null;
    details: string[];
  };
}

export interface ApiErrorBody {
  error: { code: string; message: string; details: string[]; request_id: string };
}
