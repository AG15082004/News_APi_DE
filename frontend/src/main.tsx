import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './index.css';
import { DATA_REFRESH_MS } from './hooks/useDashboardData';
import { ApiError } from './services/api';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      // New Gold rows must show up without a reload: re-poll every minute and when the tab regains focus.
      // Background refetches keep the current data on screen (no loading flash) and the server caps its cache at 60 s.
      refetchInterval: DATA_REFRESH_MS,
      refetchOnWindowFocus: true,
      // Don't retry client errors (validation, not found) or configuration problems.
      retry: (failureCount, error) =>
        failureCount < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500) &&
        !(error instanceof ApiError && error.code === 'configuration_error'),
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
