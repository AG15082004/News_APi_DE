import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError, api } from '../services/api';
import { FILTERS_FIXTURE, currentLocation, makeArticle, renderWithProviders } from '../test/utils';
import type { ArticleListResponse } from '../types/api';
import NewsExplorer from './NewsExplorer';

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return {
    ...actual,
    api: { ...actual.api, articles: vi.fn(), filters: vi.fn(), article: vi.fn() },
  };
});

const mocked = vi.mocked(api);

function page(items: number, total: number, pageNo = 1, pageSize = 20): ArticleListResponse {
  return {
    items: Array.from({ length: items }, (_, i) => makeArticle((pageNo - 1) * pageSize + i + 1)),
    page: pageNo,
    page_size: pageSize,
    total,
    total_pages: Math.ceil(total / pageSize),
    sort_by: 'published_at',
    sort_order: 'desc',
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocked.filters.mockResolvedValue(FILTERS_FIXTURE);
});

describe('NewsExplorer', () => {
  it('shows a loading skeleton, then article rows', async () => {
    mocked.articles.mockResolvedValue(page(3, 3));
    renderWithProviders(<NewsExplorer />, { route: '/explorer' });
    expect(screen.getByRole('status', { name: 'Loading articles' })).toBeInTheDocument();
    expect(await screen.findByText('Test headline 1')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(4); // header + 3
    const link = screen.getAllByRole('link', { name: /Open original article/ })[0];
    expect(link).toHaveAttribute('href', 'https://example.test/article-1');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('renders the empty state', async () => {
    mocked.articles.mockResolvedValue(page(0, 0));
    renderWithProviders(<NewsExplorer />, { route: '/explorer?sentiment=negative' });
    expect(await screen.findByText('No articles found')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear search & filters' })).toBeInTheDocument();
  });

  it('renders an error state with retry', async () => {
    mocked.articles.mockRejectedValueOnce(new ApiError('Fabric unavailable', 503, 'database_unavailable', [], 'req-1'));
    mocked.articles.mockResolvedValue(page(1, 1));
    renderWithProviders(<NewsExplorer />, { route: '/explorer' });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong');
    expect(alert).not.toHaveTextContent('Fabric');
    expect(alert).not.toHaveTextContent('req-1');
    await userEvent.click(screen.getByRole('button', { name: 'Try Again' }));
    expect(await screen.findByText('Test headline 1')).toBeInTheDocument();
  });

  it('requests the next page with the active filters', async () => {
    mocked.articles.mockImplementation(async (q) => page(20, 45, q.page ?? 1));
    renderWithProviders(<NewsExplorer />, { route: '/explorer?sentiment=positive' });
    await screen.findByText('Test headline 1');
    await userEvent.click(screen.getByRole('button', { name: 'Page 2' }));
    await waitFor(() =>
      expect(mocked.articles).toHaveBeenLastCalledWith(
        expect.objectContaining({ page: 2, sentiment: 'positive', page_size: 20 }),
        expect.anything(),
      ),
    );
    expect(currentLocation).toContain('page=2');
    expect(await screen.findByText('Test headline 21')).toBeInTheDocument();
  });

  it('debounces search and resets to page 1', async () => {
    mocked.articles.mockImplementation(async (q) => page(1, 1, q.page ?? 1));
    renderWithProviders(<NewsExplorer />, { route: '/explorer?page=3' });
    await screen.findByText(/Test headline/);
    fireEvent.change(screen.getByLabelText('Search headlines and descriptions'), { target: { value: 'budget' } });
    await waitFor(() =>
      expect(mocked.articles).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'budget', page: 1 }), expect.anything()),
    );
    expect(currentLocation).toContain('search=budget');
    expect(currentLocation).not.toContain('page=3');
  });

  it('toggles sorting from a column header', async () => {
    mocked.articles.mockResolvedValue(page(2, 2));
    renderWithProviders(<NewsExplorer />, { route: '/explorer' });
    await screen.findByText('Test headline 1');
    const table = screen.getByRole('table');
    await userEvent.click(within(table).getByRole('button', { name: /Positive/ }));
    await waitFor(() =>
      expect(mocked.articles).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort_by: 'positive_score', sort_order: 'desc' }),
        expect.anything(),
      ),
    );
  });

  it('opens the article detail drawer', async () => {
    mocked.articles.mockResolvedValue(page(1, 1));
    mocked.article.mockResolvedValue({ ...makeArticle(1), sentiment_model: 'test-model', sentiment_processed_at: '2026-01-16T10:00:00' });
    renderWithProviders(<NewsExplorer />, { route: '/explorer' });
    await userEvent.click(await screen.findByText('Test headline 1'));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByRole('heading', { name: 'Sentiment' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: /Read Full Article/ })).toHaveAttribute('href', 'https://example.test/article-1');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
