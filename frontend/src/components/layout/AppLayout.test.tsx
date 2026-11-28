import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { api } from '../../services/api';
import { FILTERS_FIXTURE, OVERVIEW_FIXTURE, currentLocation, renderWithProviders } from '../../test/utils';
import { AppLayout } from './AppLayout';

vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/api')>();
  return { ...actual, api: { ...actual.api, filters: vi.fn(), health: vi.fn(), overview: vi.fn(), freshness: vi.fn().mockResolvedValue({ data_version: null, latest_batch_id: null, last_processed_at: null, max_published_at: null, total_articles: 0, new_articles: 0, changed: false, checked_at: '2026-01-01T00:00:00Z' }) } };
});

const mocked = vi.mocked(api);

function Shell() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<p>overview page</p>} />
        <Route path="sentiment" element={<p>sentiment page</p>} />
      </Route>
    </Routes>
  );
}

beforeEach(() => {
  mocked.filters.mockResolvedValue(FILTERS_FIXTURE);
  mocked.overview.mockResolvedValue(OVERVIEW_FIXTURE);
  mocked.health.mockResolvedValue({
    status: 'ok',
    version: '1.0.0',
    environment: 'test',
    database: { status: 'ok', latency_ms: 10, auth_mode: 'azure_cli', categories_available: false, code: null, message: null, details: [] },
  });
});

describe('AppLayout', () => {
  it('shows data source health and coverage', async () => {
    renderWithProviders(<Shell />);
    expect(await screen.findByText('Live')).toBeInTheDocument();
    expect(await screen.findByText(/articles ·/)).toBeInTheDocument();
  });

  it('keeps shared filters when navigating between pages', async () => {
    renderWithProviders(<Shell />, { route: '/?sentiment=positive&search=x' });
    const nav = screen.getByRole('complementary', { name: 'Primary' });
    await userEvent.click(within(nav).getByRole('link', { name: /Sentiment/ }));
    expect(await screen.findByText('sentiment page')).toBeInTheDocument();
    expect(currentLocation).toBe('/sentiment?sentiment=positive');
  });

  it('updates filters in the URL and hides category when unavailable', async () => {
    renderWithProviders(<Shell />);
    const sentiment = await screen.findByLabelText('Sentiment');
    await screen.findByRole('option', { name: 'Positive' });
    await userEvent.selectOptions(sentiment, 'positive');
    expect(currentLocation).toContain('sentiment=positive');
    expect(screen.queryByLabelText('Category')).not.toBeInTheDocument();
  });

  it('switches between date presets and a custom range', async () => {
    renderWithProviders(<Shell />);
    const range = screen.getByLabelText('Date range');
    expect(screen.queryByLabelText('Start date')).not.toBeInTheDocument();

    await userEvent.selectOptions(range, 'last_7_days');
    expect(currentLocation).toBe('/?range=last_7_days');
    expect(await screen.findByText(/· Last 7 Days/)).toBeInTheDocument();

    await userEvent.selectOptions(range, 'custom');
    expect(currentLocation).toMatch(/range=custom/);
    expect(currentLocation).toMatch(/start_date=\d{4}-\d{2}-\d{2}/);
    expect(screen.getByLabelText('Start date')).toHaveValue(new URLSearchParams(currentLocation.split('?')[1]).get('start_date'));

    await userEvent.selectOptions(range, 'all');
    expect(currentLocation).toBe('/?range=all');
    expect(screen.queryByLabelText('Start date')).not.toBeInTheDocument();
  });

  it('keeps a custom range valid when the start moves past the end', async () => {
    const { fireEvent } = await import('@testing-library/react');
    renderWithProviders(<Shell />, { route: '/?range=custom&start_date=2026-10-01&end_date=2026-10-31' });
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-11-24' } });
    expect(currentLocation).toContain('start_date=2026-11-24');
    expect(currentLocation).toContain('end_date=2026-11-24');
  });

  it('opens the mobile navigation drawer', async () => {
    renderWithProviders(<Shell />);
    const nav = screen.getByRole('complementary', { name: 'Primary' });
    expect(nav.className).toContain('-translate-x-full');
    await userEvent.click(screen.getByRole('button', { name: 'Open navigation' }));
    expect(nav.className).toContain('translate-x-0');
    await userEvent.click(screen.getByRole('button', { name: 'Close navigation' }));
    expect(nav.className).toContain('-translate-x-full');
  });
});
