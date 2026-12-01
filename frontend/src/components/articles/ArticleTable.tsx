import clsx from 'clsx';
import { ArrowDown, ArrowUp, ArrowUpDown, ExternalLink } from 'lucide-react';
import type { ArticleSummary, SortBy, SortOrder } from '../../types/api';
import { countryName, formatDate, formatProbability, safeUrl } from '../../utils/format';
import { CategoryChips, NewBadge, SentimentBadge } from '../common/Badges';
import { useIsCompact } from '../../hooks/useMediaQuery';
import { ArticleCardList } from './ArticleCardList';

interface Props {
  items: ArticleSummary[];
  sortBy: SortBy;
  sortOrder: SortOrder;
  onSort: (column: SortBy) => void;
  onSelect: (article: ArticleSummary) => void;
  showCategories: boolean;
  dimmed?: boolean;
}

function SortHeader({
  label,
  column,
  sortBy,
  sortOrder,
  onSort,
  align = 'left',
}: {
  label: string;
  column: SortBy;
  sortBy: SortBy;
  sortOrder: SortOrder;
  onSort: (c: SortBy) => void;
  align?: 'left' | 'right';
}) {
  const active = sortBy === column;
  const Icon = !active ? ArrowUpDown : sortOrder === 'asc' ? ArrowUp : ArrowDown;
  return (
    <th scope="col" aria-sort={active ? (sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'} className={clsx('px-3 py-2.5 font-bold', align === 'right' && 'text-right')}>
      <button
        type="button"
        onClick={() => onSort(column)}
        className={clsx('inline-flex items-center gap-1 transition-colors hover:text-ink-900', active && 'text-accent')}
      >
        {label}
        <Icon className={clsx('h-3 w-3', !active && 'opacity-40')} />
      </button>
    </th>
  );
}

export function ArticleTable({ items, sortBy, sortOrder, onSort, onSelect, showCategories, dimmed }: Props) {
  const sortProps = { sortBy, sortOrder, onSort };
  // Sorting stays available on phones through the page's "Sort by" control.
  if (useIsCompact()) {
    return (
      <div className={clsx('px-5 transition-opacity', dimmed && 'opacity-60')}>
        <ArticleCardList items={items} onSelect={onSelect} showCategories={showCategories} showCountry />
      </div>
    );
  }
  return (
    <div className={clsx('relative overflow-x-auto overscroll-x-contain transition-opacity', dimmed && 'opacity-60')}>
      <table className="w-full min-w-[1040px] text-left text-[13px]">
        <thead className="border-y border-black/[0.06] text-xs font-medium text-black">
          <tr>
            <SortHeader label="Title" column="title" {...sortProps} />
            <SortHeader label="Source" column="source_name" {...sortProps} />
            {showCategories && <th scope="col" className="px-3 py-2.5">Category</th>}
            <th scope="col" className="px-3 py-2.5 ">Country</th>
            <SortHeader label="Published" column="published_at" {...sortProps} />
            <th scope="col" className="px-3 py-2.5">Sentiment</th>
            <SortHeader label="Positive" column="positive_score" align="right" {...sortProps} />
            <SortHeader label="Negative" column="negative_score" align="right" {...sortProps} />
            <SortHeader label="Neutral" column="neutral_score" align="right" {...sortProps} />
            <th scope="col" className="px-3 py-2.5 text-right">Link</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black/[0.05]">
          {items.map((a) => {
            const href = safeUrl(a.url);
            return (
              <tr
                key={a.id}
                className="group cursor-pointer transition-colors duration-150 hover:bg-black/[0.025]"
                onClick={() => onSelect(a)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(a);
                  }
                }}
                tabIndex={0}
                aria-label={`Open details for ${a.title ?? 'untitled article'}`}
              >
                <td className="max-w-[360px] px-3 py-3">
                  <p className="line-clamp-2 font-medium leading-snug text-ink-900">{a.title ?? 'Untitled article'}<NewBadge show={a.is_new} /></p>
                </td>
                <td className="px-3 py-3">
                  <p className="whitespace-nowrap text-ink-700">{a.source_name ?? 'Unknown'}</p>
                </td>
                {showCategories && (
                  <td className="px-3 py-3">
                    <CategoryChips categories={a.categories} />
                  </td>
                )}
                <td className="whitespace-nowrap px-3 py-3 text-ink-600">{countryName(a.country)}</td>
                <td className="tabular whitespace-nowrap px-3 py-3 text-ink-600">{formatDate(a.published_at)}</td>
                <td className="px-3 py-3">
                  <SentimentBadge sentiment={a.sentiment} />
                </td>
                <td className="tabular px-3 py-3 text-right text-positive-strong">{formatProbability(a.positive_score)}</td>
                <td className="tabular px-3 py-3 text-right text-negative-strong">{formatProbability(a.negative_score)}</td>
                <td className="tabular px-3 py-3 text-right text-ink-600">{formatProbability(a.neutral_score)}</td>
                <td className="px-3 py-3 text-right">
                  {href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-400 transition hover:bg-accent-soft hover:text-accent"
                      aria-label={`Open original article: ${a.title ?? a.url}`}
                      title="Open original article"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  ) : (
                    <span className="text-xs text-slate-400">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
