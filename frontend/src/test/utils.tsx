import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import type { ArticleSummary, FiltersResponse, OverviewResponse } from '../types/api';

export let currentLocation = '';

function LocationProbe() {
  const location = useLocation();
  currentLocation = `${location.pathname}${location.search}`;
  return null;
}

export function renderWithProviders(ui: ReactElement, { route = '/', path = '*' }: { route?: string; path?: string } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <LocationProbe />
        <Routes>
          <Route path={path} element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

// ----- Test fixtures (synthetic; used only in unit tests) -----

export function makeArticle(i: number, overrides: Partial<ArticleSummary> = {}): ArticleSummary {
  return {
    id: i.toString(16).padStart(64, '0'),
    title: `Test headline ${i}`,
    description: 'Test description',
    url: `https://example.test/article-${i}`,
    source_name: 'Example Source',
    source_url: 'https://example.test',
    country: 'in',
    categories: [],
    published_at: '2026-01-15',
    sentiment: 'positive',
    positive_score: 0.9,
    negative_score: 0.05,
    neutral_score: 0.05,
    confidence: 0.9,
    confidence_level: 'very_high',
    sentiment_score: 0.85,
    ...overrides,
  };
}

export const FILTERS_FIXTURE: FiltersResponse = {
  categories: [],
  sentiments: [
    { value: 'positive', count: 2 },
    { value: 'negative', count: 1 },
  ],
  sources: [{ value: 'Example Source', count: 3 }],
  countries: [{ value: 'in', count: 3 }],
  date_range: { min_date: '2026-01-01', max_date: '2026-01-31' },
  total_articles: 3,
  capabilities: { categories: false },
};

export const OVERVIEW_FIXTURE: OverviewResponse = {
  total_articles: 120,
  positive_articles: 30,
  negative_articles: 20,
  neutral_articles: 70,
  unclassified_articles: 0,
  positive_percentage: 25,
  negative_percentage: 16.67,
  neutral_percentage: 58.33,
  overall_sentiment_score: 0.042,
  average_confidence: 0.77,
  unique_sources: 12,
  unique_countries: 2,
  data_range: { min_date: '2026-01-01', max_date: '2026-01-31' },
  last_processed_at: '2026-02-01T10:00:00',
  filters: {},
};
