import { useQueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useOverview } from '../../hooks/useDashboardData';
import { api } from '../../services/api';
import { OVERVIEW_FIXTURE, renderWithProviders } from '../../test/utils';
import type { FreshnessResponse } from '../../types/api';
import { DataFreshness } from './DataFreshness';

vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/api')>();
  return { ...actual, api: { ...actual.api, freshness: vi.fn(), overview: vi.fn() } };
});

const mocked = vi.mocked(api);

function version(batch: string, newArticles: number): FreshnessResponse {
  return {
    data_version: `${batch}|2026-11-27T18:34:28|132`,
    latest_batch_id: batch,
    last_processed_at: '2026-11-27T18:34:28',
    max_published_at: '2026-11-27',
    total_articles: 132,
    new_articles: newArticles,
    changed: false,
    checked_at: '2026-11-28T04:00:00Z',
  };
}

function Harness() {
  const client = useQueryClient();
  const overview = useOverview({});
  return (
    <>
      <DataFreshness />
      <p>total {overview.data?.total_articles}</p>
      <button type="button" onClick={() => client.refetchQueries({ queryKey: ['freshness'] })}>
        check
      </button>
    </>
  );
}

beforeEach(() => {
  mocked.freshness.mockReset();
  mocked.overview.mockReset();
});

describe('DataFreshness', () => {
  it('stays quiet on first load, then refreshes the dashboard when a new batch arrives', async () => {
    mocked.freshness.mockResolvedValue(version('20261127_183131', 62));
    mocked.overview.mockResolvedValue(OVERVIEW_FIXTURE);
    renderWithProviders(<Harness />);

    expect(await screen.findByText('total 120')).toBeInTheDocument();
    await waitFor(() => expect(mocked.freshness).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/New data loaded/)).not.toBeInTheDocument();

    mocked.freshness.mockResolvedValue(version('20261128_183131', 58));
    mocked.overview.mockResolvedValue({ ...OVERVIEW_FIXTURE, total_articles: 190 });
    await userEvent.click(screen.getByRole('button', { name: 'check' }));

    expect(await screen.findByText(/New data loaded/)).toBeInTheDocument();
    expect(screen.getByText(/58 new articles/)).toBeInTheDocument();
    expect(await screen.findByText('total 190')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText(/New data loaded/)).not.toBeInTheDocument();
  });

  it('does not refetch dashboard data when the version is unchanged', async () => {
    mocked.freshness.mockResolvedValue(version('20261127_183131', 62));
    mocked.overview.mockResolvedValue(OVERVIEW_FIXTURE);
    renderWithProviders(<Harness />);
    expect(await screen.findByText('total 120')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'check' }));
    await waitFor(() => expect(mocked.freshness).toHaveBeenCalledTimes(2));
    expect(mocked.overview).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/New data loaded/)).not.toBeInTheDocument();
  });
});
