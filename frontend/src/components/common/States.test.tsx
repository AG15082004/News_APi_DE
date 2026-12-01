import { render, screen } from '@testing-library/react';
import { DataState } from './States';

const base = { isLoading: false, error: null, refetch: () => undefined };
const isEmpty = (d: number[]) => d.length === 0;

describe('DataState', () => {
  it('shows "No results" for a real empty result', () => {
    render(<DataState query={{ ...base, data: [] as number[] }} isEmpty={isEmpty}>{() => <p>chart</p>}</DataState>);
    expect(screen.getByText('No results')).toBeInTheDocument();
  });

  it('keeps loading instead of showing the previous filters’ empty result', () => {
    render(
      <DataState query={{ ...base, data: [] as number[], isPlaceholderData: true }} isEmpty={isEmpty}>
        {() => <p>chart</p>}
      </DataState>,
    );
    expect(screen.queryByText('No results')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('shows the error, not placeholder data, when the current request failed', () => {
    render(
      <DataState query={{ ...base, data: [1], isPlaceholderData: true, error: new Error('x') }} isEmpty={isEmpty}>
        {() => <p>chart</p>}
      </DataState>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('chart')).not.toBeInTheDocument();
  });
});
