import { useQueryClient } from '@tanstack/react-query';
import { Sparkles, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useFreshness } from '../../hooks/useDashboardData';
import type { FreshnessResponse } from '../../types/api';
import { formatDateTime, formatNumber } from '../../utils/format';

/** Queries that describe data-service state rather than Gold data; they are not refreshed on a new batch. */
const STATUS_QUERIES = new Set(['freshness', 'health']);

/**
 * Watches for a new Fabric pipeline batch. When the data version changes, every dashboard query is
 * refetched so all pages show the new records, and a dismissible notice says what arrived.
 */
export function DataFreshness() {
  const queryClient = useQueryClient();
  const { data } = useFreshness();
  const seenVersion = useRef<string | null | undefined>(undefined);
  const [notice, setNotice] = useState<FreshnessResponse | null>(null);

  useEffect(() => {
    if (!data) return;
    const version = data.data_version;
    if (seenVersion.current === undefined) {
      seenVersion.current = version; // baseline: whatever was current when the dashboard opened
      return;
    }
    if (version === seenVersion.current) return;
    seenVersion.current = version;
    // The freshness request that saw the new version already cleared the API's response cache, so
    // these refetches read the new batch. Active widgets refetch now (even in a background tab);
    // cached results of other pages/filters are marked stale and refetch when shown again.
    queryClient.invalidateQueries(
      { predicate: (q) => !STATUS_QUERIES.has(String(q.queryKey[0])) },
      { cancelRefetch: true },
    );
    setNotice(data);
  }, [data, queryClient]);

  if (!notice) return null;
  return (
    <div className="px-4 pt-4 sm:px-6 lg:px-10" role="status" aria-live="polite">
      <div className="mx-auto flex max-w-[1400px] animate-fade-in items-start gap-3 rounded-xl border border-accent/20 bg-accent-soft px-4 py-3 text-[13px] text-accent-strong">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <p className="min-w-0 flex-1">
          <span className="font-semibold">New data loaded.</span>{' '}
          {notice.new_articles > 0 ? (
            <>
              {formatNumber(notice.new_articles)} new {notice.new_articles === 1 ? 'article' : 'articles'} from the latest
              pipeline run
            </>
          ) : (
            <>The latest pipeline run updated existing articles</>
          )}
          {notice.last_processed_at && <> (processed {formatDateTime(notice.last_processed_at)})</>}. The dashboard has
          been refreshed; new articles are marked <span className="font-semibold">New</span>.
        </p>
        <button
          type="button"
          className="-m-1 rounded p-1 transition-colors hover:bg-black/5"
          onClick={() => setNotice(null)}
          aria-label="Dismiss"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
