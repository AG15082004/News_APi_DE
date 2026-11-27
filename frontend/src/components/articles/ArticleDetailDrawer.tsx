import { ArrowUpRight, X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useArticle } from '../../hooks/useDashboardData';
import { countryName, formatDate, formatScore, safeUrl, scoreTone } from '../../utils/format';
import { CategoryChips, ConfidenceBadge, SentimentBadge } from '../common/Badges';
import { ErrorState, Skeleton } from '../common/States';
import { ScoreBar } from './ScoreBar';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <span className="text-[13px] text-ink-500">{label}</span>
      <span className="text-right text-[14px] font-medium text-ink-900">{children}</span>
    </div>
  );
}

export function ArticleDetailDrawer({ articleId, onClose }: { articleId: string | null; onClose: () => void }) {
  const { data, isLoading, error, refetch } = useArticle(articleId);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!articleId) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [articleId, onClose]);

  if (!articleId) return null;
  const href = safeUrl(data?.url);
  const tone = scoreTone(data?.sentiment_score);
  const toneClass =
    tone === 'positive' ? 'text-positive-strong' : tone === 'negative' ? 'text-negative-strong' : 'text-ink-600';

  // Portal to <body>: animated page containers create stacking contexts that would trap z-index.
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="article-title">
      <div className="absolute inset-0 animate-fade-in bg-black/25 backdrop-blur-[3px]" onClick={onClose} aria-hidden="true" />
      <aside className="relative flex h-full w-full max-w-[520px] animate-sheet-in flex-col bg-canvas shadow-2xl sm:m-3 sm:h-[calc(100%-1.5rem)] sm:rounded-[22px]">
        <header className="flex items-center justify-end px-5 pt-4">
          <button
            ref={closeRef}
            type="button"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.06] text-ink-600 transition hover:bg-black/[0.1] active:scale-95"
            onClick={onClose}
            aria-label="Close details"
          >
            <X className="h-4 w-4" strokeWidth={2.4} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-6 pb-6">
          {isLoading && (
            <div className="space-y-3 pt-2" role="status" aria-label="Loading article">
              <Skeleton className="h-7 w-4/5" />
              <Skeleton className="h-7 w-3/5" />
              <Skeleton className="mt-6 h-20 w-full" />
              <Skeleton className="h-32 w-full rounded-2xl" />
            </div>
          )}
          {error && <ErrorState error={error} onRetry={() => refetch()} />}
          {data && (
            <div className="animate-fade-in space-y-6">
              <div>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <SentimentBadge sentiment={data.sentiment} />
                  {data.categories.length > 0 && <CategoryChips categories={data.categories} max={4} />}
                </div>
                <h2 id="article-title" className="font-display text-[24px] font-bold leading-tight tracking-tight text-ink-900">
                  {data.title ?? 'Untitled article'}
                </h2>
                {data.description && <p className="mt-3 text-[15px] leading-relaxed text-ink-600">{data.description}</p>}
              </div>

              <div className="divide-y divide-black/[0.05] rounded-2xl bg-white ring-1 ring-black/[0.04]">
                <Row label="Source">{data.source_name ?? 'Unknown'}</Row>
                <Row label="Published">{formatDate(data.published_at)}</Row>
                <Row label="Country">{countryName(data.country)}</Row>
              </div>

              <section className="rounded-2xl bg-white p-4 ring-1 ring-black/[0.04]">
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-[15px] font-semibold text-ink-900">Sentiment</h3>
                  <ConfidenceBadge confidence={data.confidence} level={data.confidence_level} sentiment={data.sentiment} />
                </div>
                <ScoreBar positive={data.positive_score} neutral={data.neutral_score} negative={data.negative_score} showLabels />
                <div className="mt-4 flex items-center justify-between border-t border-black/[0.05] pt-3">
                  <span className="text-[13px] text-ink-500">Score</span>
                  <span className={`tabular text-[15px] font-semibold ${toneClass}`}>{formatScore(data.sentiment_score)}</span>
                </div>
              </section>
            </div>
          )}
        </div>

        {href && (
          <footer className="px-6 pb-6">
            <a href={href} target="_blank" rel="noopener noreferrer" className="btn-primary h-11 w-full text-[15px]">
              Read Full Article <ArrowUpRight className="h-4 w-4" />
            </a>
          </footer>
        )}
      </aside>
    </div>,
    document.body,
  );
}
