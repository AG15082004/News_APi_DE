import clsx from 'clsx';
import type { ConfidenceLevel, Sentiment } from '../../types/api';
import { CONFIDENCE_LABELS, SENTIMENT_LABELS, formatProbability, titleCase } from '../../utils/format';

const sentimentStyles: Record<Sentiment, string> = {
  positive: 'bg-positive-soft text-positive-strong',
  negative: 'bg-negative-soft text-negative-strong',
  neutral: 'bg-neutral-soft text-neutral-strong',
};

const dotStyles: Record<Sentiment, string> = {
  positive: 'bg-positive',
  negative: 'bg-negative',
  neutral: 'bg-neutral',
};

export function SentimentBadge({ sentiment }: { sentiment: Sentiment | null }) {
  if (!sentiment) {
    return <span className="inline-flex rounded-full bg-black/[0.04] px-2.5 py-0.5 text-xs text-ink-400">Unscored</span>;
  }
  return (
    <span className={clsx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium', sentimentStyles[sentiment])}>
      <span className={clsx('h-1.5 w-1.5 rounded-full', dotStyles[sentiment])} />
      {SENTIMENT_LABELS[sentiment]}
    </span>
  );
}

const levelBars: Record<ConfidenceLevel, number> = { very_high: 4, high: 3, medium: 2, low: 1 };

export function ConfidenceBadge({
  confidence,
  level,
  sentiment,
}: {
  confidence: number | null;
  level: ConfidenceLevel | null;
  sentiment?: Sentiment | null;
}) {
  if (confidence === null || !level) return <span className="text-xs text-ink-400">—</span>;
  const color = sentiment === 'positive' ? 'bg-positive' : sentiment === 'negative' ? 'bg-negative' : 'bg-ink-500';
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap" title={`${CONFIDENCE_LABELS[level]} confidence`}>
      <span className="flex items-end gap-[2px]" aria-hidden="true">
        {[1, 2, 3, 4].map((bar) => (
          <span
            key={bar}
            className={clsx('w-[3px] rounded-full', bar <= levelBars[level] ? color : 'bg-black/10')}
            style={{ height: 4 + bar * 2.5 }}
          />
        ))}
      </span>
      <span className="tabular text-[13px] font-medium text-ink-900">{formatProbability(confidence)}</span>
      <span className="text-xs text-ink-500">{CONFIDENCE_LABELS[level]}</span>
    </span>
  );
}

/** Marks an article that arrived in the latest pipeline run. */
export function NewBadge({ show }: { show?: boolean }) {
  if (!show) return null;
  return (
    <span
      className="ml-1.5 inline-flex translate-y-[-1px] items-center rounded-full bg-accent-soft px-1.5 py-px align-middle text-[10px] font-semibold uppercase tracking-wide text-accent-strong"
      title="Arrived in the latest pipeline run"
    >
      New
    </span>
  );
}

export function CategoryChips({ categories, max = 2 }: { categories: string[]; max?: number }) {
  if (!categories.length) return <span className="text-xs text-ink-400">—</span>;
  const shown = categories.slice(0, max);
  return (
    <span className="flex flex-wrap gap-1">
      {shown.map((c) => (
        <span key={c} className="whitespace-nowrap rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-strong">
          {titleCase(c)}
        </span>
      ))}
      {categories.length > max && <span className="text-[11px] text-ink-400">+{categories.length - max}</span>}
    </span>
  );
}
