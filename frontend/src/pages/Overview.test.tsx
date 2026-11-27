import { screen } from '@testing-library/react';
import { ApiError, api } from '../services/api';
import { OVERVIEW_FIXTURE, makeArticle, renderWithProviders } from '../test/utils';
import { resolvePreset } from '../utils/dateRange';
import Overview from './Overview';

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      overview: vi.fn(),
      trends: vi.fn(),
      categories: vi.fn(),
      sources: vi.fn(),
      articles: vi.fn(),
    },
  };
});

const mocked = vi.mocked(api);

beforeEach(() => {
  vi.clearAllMocks();
  mocked.overview.mockResolvedValue(OVERVIEW_FIXTURE);
  mocked.trends.mockResolvedValue({ granularity: 'day', points: [] });
  mocked.categories.mockResolvedValue({ available: false, message: 'Category data is not available yet.', multi_label: false, items: [] });
  mocked.sources.mockResolvedValue({ unique_sources: 0, total_articles: 0, items: [], countries: [] });
  mocked.articles.mockResolvedValue({ items: [makeArticle(1)], page: 1, page_size: 8, total: 1, total_pages: 1, sort_by: 'published_at', sort_order: 'desc' });
});

describe('Overview', () => {
  it('renders KPI values from the API', async () => {
    renderWithProviders(<Overview />);
    expect((await screen.findAllByText('120')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('25.0%').length).toBeGreaterThan(0);
    expect(screen.getByText('+0.042')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
  });

  it('passes URL filters to every dashboard request', async () => {
    renderWithProviders(<Overview />, { route: '/?sentiment=negative&start_date=2026-01-01' });
    await screen.findAllByText('120');
    const expected = { sentiment: 'negative', start_date: '2026-01-01' };
    expect(mocked.overview).toHaveBeenCalledWith(expected, expect.anything());
    expect(mocked.trends).toHaveBeenCalledWith(expected, 'day', expect.anything());
    expect(mocked.articles).toHaveBeenCalledWith(expect.objectContaining({ ...expected, page: 1 }), expect.anything());
  });

  it('ignores malformed URL filter values', async () => {
    renderWithProviders(<Overview />, { route: '/?sentiment=angry&start_date=yesterday' });
    await screen.findAllByText('120');
    // Malformed values are dropped, leaving the default "Yesterday" range.
    expect(mocked.overview).toHaveBeenCalledWith(resolvePreset('yesterday'), expect.anything());
  });

  it('resolves a relative date preset into concrete dates', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 26, 12));
    try {
      renderWithProviders(<Overview />, { route: '/?range=yesterday&start_date=2020-01-01' });
      await screen.findAllByText('120');
      expect(mocked.overview).toHaveBeenCalledWith({ start_date: '2026-11-25', end_date: '2026-11-25' }, expect.anything());
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses URL dates for a custom range', async () => {
    renderWithProviders(<Overview />, { route: '/?range=custom&start_date=2026-11-02&end_date=2026-11-09' });
    await screen.findAllByText('120');
    expect(mocked.overview).toHaveBeenCalledWith({ start_date: '2026-11-02', end_date: '2026-11-09' }, expect.anything());
  });

  it('hides category analytics until category data exists', async () => {
    renderWithProviders(<Overview />);
    await screen.findAllByText('120');
    expect(screen.queryByText('Sentiment by Category')).not.toBeInTheDocument();
  });

  it('shows empty states for charts with no data', async () => {
    renderWithProviders(<Overview />);
    expect(await screen.findAllByText('No results')).not.toHaveLength(0);
  });

  it('shows a page-level error when the overview fails', async () => {
    mocked.overview.mockRejectedValue(new ApiError('Fabric is not configured.', 503, 'configuration_error', ['FABRIC_SQL_SERVER is not set']));
    renderWithProviders(<Overview />);
    expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
    // internal setup hints are never shown to users
    expect(screen.queryByText('FABRIC_SQL_SERVER is not set')).not.toBeInTheDocument();
    expect(screen.queryByText(/Fabric/)).not.toBeInTheDocument();
  });

  it('renders latest articles', async () => {
    renderWithProviders(<Overview />);
    expect(await screen.findByText('Test headline 1')).toBeInTheDocument();
  });
});
