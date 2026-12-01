import { ExternalLink } from 'lucide-react';
import type { ArticleSummary } from '../../types/api';
import { formatDate, formatProbability, safeUrl } from '../../utils/format';
import { CategoryChips, ConfidenceBadge, NewBadge, SentimentBadge } from '../common/Badges';
import { EmptyState } from '../common/States';
import { useIsCompact } from '../../hooks/useMediaQuery';
import { ArticleCardList } from './ArticleCardList';

/** Latest articles: compact table for the overview page. */
export function LatestArticlesTable({
  items,
  showCategories,
  onSelect,
}: {
  items: ArticleSummary[];
  showCategories: boolean;
  onSelect: (a: ArticleSummary) => void;
}) {
  const compact = useIsCompact();
  if (!items.length) return <EmptyState compact />;
  if (compact) return <ArticleCardList items={items} onSelect={onSelect} showCategories={showCategories} />;
  return (
    <div className="relative -mx-5 overflow-x-auto overscroll-x-contain sm:-mx-6">
      <table className="w-full min-w-[760px] text-left text-[13px]">
        <thead className="border-y border-black/[0.06] text-xs font-medium text-ink-500">
          <tr>
            <th scope="col" className="px-6 py-2.5 font-medium">Headline</th>
            <th scope="col" className="px-3 py-2.5">Source</th>
            {showCategories && <th scope="col" className="px-3 py-2.5">Category</th>}
            <th scope="col" className="px-3 py-2.5">Published</th>
            <th scope="col" className="px-3 py-2.5">Sentiment</th>
            <th scope="col" className="px-6 py-2.5 font-medium">Confidence</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black/[0.05]">
          {items.map((a) => (
            <tr
              key={a.id}
              tabIndex={0}
              onClick={() => onSelect(a)}
              onKeyDown={(e) => (e.key === 'Enter' ? onSelect(a) : undefined)}
              className="group cursor-pointer transition-colors duration-150 hover:bg-black/[0.025]"
            >
              <td className="max-w-[440px] px-6 py-3.5">
                <p className="line-clamp-1 font-medium text-ink-900">{a.title ?? 'Untitled article'}<NewBadge show={a.is_new} /></p>
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-slate-600">{a.source_name ?? 'Unknown source'}</td>
              {showCategories && (
                <td className="px-3 py-3">
                  <CategoryChips categories={a.categories} />
                </td>
              )}
              <td className="tabular whitespace-nowrap px-3 py-3 text-slate-600">{formatDate(a.published_at)}</td>
              <td className="px-3 py-3">
                <SentimentBadge sentiment={a.sentiment} />
              </td>
              <td className="px-6 py-3.5">
                <ConfidenceBadge confidence={a.confidence} level={a.confidence_level} sentiment={a.sentiment} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Ranked list of the most strongly positive / negative articles. */
export function TopArticlesList({
  items,
  scoreKey,
  onSelect,
  emptyLabel,
}: {
  items: ArticleSummary[];
  scoreKey: 'positive_score' | 'negative_score';
  onSelect: (a: ArticleSummary) => void;
  emptyLabel: string;
}) {
  if (!items.length) return <EmptyState compact title={emptyLabel} message="No articles match the current filters." />;
  const color = scoreKey === 'positive_score' ? 'text-positive-strong' : 'text-negative-strong';
  return (
    <ol className="divide-y divide-black/[0.05]">
      {items.map((a, i) => {
        const href = safeUrl(a.url);
        return (
          <li key={a.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
            <span className="tabular mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black/[0.05] text-[11px] font-semibold text-ink-600">
              {i + 1}
            </span>
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onSelect(a)}>
              <p className="line-clamp-2 text-[14px] font-medium leading-snug text-ink-900 transition-colors hover:text-accent">{a.title ?? 'Untitled article'}<NewBadge show={a.is_new} /></p>
              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                <span>{a.source_name ?? 'Unknown source'}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDate(a.published_at)}</span>
                {a.categories.length > 0 && <CategoryChips categories={a.categories} max={1} />}
              </p>
            </button>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className={`tabular text-sm font-semibold ${color}`}>{formatProbability(a[scoreKey])}</span>
              {href && (
                <a href={href} target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-accent" aria-label="Open original article">
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
