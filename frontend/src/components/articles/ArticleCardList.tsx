import { ChevronRight, ExternalLink } from 'lucide-react';
import type { ArticleSummary } from '../../types/api';
import { countryName, formatDate, safeUrl } from '../../utils/format';
import { CategoryChips, ConfidenceBadge, NewBadge, SentimentBadge } from '../common/Badges';

/**
 * Phone/tablet-portrait rendering of an article list: one tappable card per article instead of a
 * wide table, with the same click (details drawer) and original-link behaviour.
 */
export function ArticleCardList({
  items,
  onSelect,
  showCategories,
  showCountry = false,
}: {
  items: ArticleSummary[];
  onSelect: (a: ArticleSummary) => void;
  showCategories: boolean;
  showCountry?: boolean;
}) {
  return (
    <ul className="divide-y divide-black/[0.05]">
      {items.map((a) => {
        const href = safeUrl(a.url);
        return (
          <li key={a.id} className="flex items-start gap-3 py-3.5 first:pt-1 last:pb-1">
            <button
              type="button"
              className="min-w-0 flex-1 text-left active:opacity-70"
              onClick={() => onSelect(a)}
              aria-label={`Open details for ${a.title ?? 'untitled article'}`}
            >
              <p className="line-clamp-2 text-[14px] font-medium leading-snug text-ink-900">
                {a.title ?? 'Untitled article'}
                <NewBadge show={a.is_new} />
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[12px] text-ink-500">
                <span className="truncate">{a.source_name ?? 'Unknown source'}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular whitespace-nowrap">{formatDate(a.published_at)}</span>
                {showCountry && a.country && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="whitespace-nowrap">{countryName(a.country)}</span>
                  </>
                )}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
                <SentimentBadge sentiment={a.sentiment} />
                {showCategories && a.categories.length > 0 && <CategoryChips categories={a.categories} max={2} />}
                <span className="text-[12px]">
                  <ConfidenceBadge confidence={a.confidence} level={a.confidence_level} sentiment={a.sentiment} />
                </span>
              </div>
            </button>
            <div className="flex shrink-0 flex-col items-center gap-1 pt-0.5">
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-400 transition hover:bg-accent-soft hover:text-accent"
                  aria-label={`Open original article: ${a.title ?? a.url}`}
                >
                  <ExternalLink className="h-4 w-4" />
                </a>
              ) : (
                <ChevronRight className="mt-2 h-4 w-4 text-ink-300" aria-hidden="true" />
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
