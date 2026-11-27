import clsx from 'clsx';
import { Gauge, Minus, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useCallback, useState } from 'react';
import { ArticleDetailDrawer } from '../components/articles/ArticleDetailDrawer';
import { TopArticlesList } from '../components/articles/ArticleLists';
import { ScoreBarChart } from '../components/charts/RankedBarCharts';
import { SentimentBreakdownChart } from '../components/charts/SentimentBreakdownChart';
import { SentimentDonut } from '../components/charts/SentimentDonut';
import { SentimentTrendChart } from '../components/charts/TrendCharts';
import { AnimatedNumber } from '../components/common/AnimatedNumber';
import { Card } from '../components/common/Card';
import { DataState, Skeleton } from '../components/common/States';
import { KpiCard } from '../components/dashboard/KpiCard';
import { useCategories, useConfidence, useOverview, useTrends } from '../hooks/useDashboardData';
import { useFilters } from '../hooks/useFilters';
import type { Granularity } from '../types/api';
import { formatNumber, formatProbability, formatScore, titleCase } from '../utils/format';
import { SCORE_EXPLANATION } from './Overview';

const CONFIDENCE_EXPLANATION =
  'How certain the classification was, on average, for articles with this sentiment.';

function SegmentedControl({ value, onChange }: { value: Granularity; onChange: (g: Granularity) => void }) {
  const options = ['day', 'week', 'month'] as const;
  const index = options.indexOf(value);
  return (
    <div className="relative inline-grid grid-cols-3 rounded-[9px] bg-black/[0.05] p-0.5" role="group" aria-label="Time granularity">
      <span
        aria-hidden="true"
        className="absolute inset-y-0.5 left-0.5 w-[calc((100%-4px)/3)] rounded-[7px] bg-white shadow-sm transition-transform duration-300 ease-spring"
        style={{ transform: `translateX(${index * 100}%)` }}
      />
      {options.map((g) => (
        <button
          key={g}
          type="button"
          onClick={() => onChange(g)}
          aria-pressed={value === g}
          className={clsx(
            'relative z-10 px-3 py-1 text-xs font-medium capitalize transition-colors',
            value === g ? 'text-ink-900' : 'text-ink-500 hover:text-ink-900',
          )}
        >
          {g}
        </button>
      ))}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading articles">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="flex gap-3">
          <Skeleton className="h-6 w-6 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function SentimentAnalytics() {
  const { filters } = useFilters();
  const [granularity, setGranularity] = useState<Granularity>('day');
  const [selected, setSelected] = useState<string | null>(null);
  const closeDrawer = useCallback(() => setSelected(null), []);

  const overview = useOverview(filters);
  const trends = useTrends(filters, granularity);
  const categories = useCategories(filters);
  const confidence = useConfidence(filters, 5);

  const o = overview.data;
  const c = confidence.data;
  const loadingConf = confidence.isLoading && !c;
  const showCategories = Boolean(categories.data?.available);
  const pct = (n: number | null | undefined) => formatProbability(n);

  return (
    <div className="space-y-6">
      <section aria-label="Confidence metrics" className="stagger grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard
          label="Positive Confidence"
          icon={ThumbsUp}
          tone="positive"
          loading={loadingConf}
          value={<AnimatedNumber value={c?.average_label_confidence.positive} format={pct} />}
          caption="Average for positive articles"
          info={CONFIDENCE_EXPLANATION}
        />
        <KpiCard
          label="Negative Confidence"
          icon={ThumbsDown}
          tone="negative"
          loading={loadingConf}
          value={<AnimatedNumber value={c?.average_label_confidence.negative} format={pct} />}
          caption="Average for negative articles"
        />
        <KpiCard
          label="Neutral Confidence"
          icon={Minus}
          tone="neutral"
          loading={loadingConf}
          value={<AnimatedNumber value={c?.average_label_confidence.neutral} format={pct} />}
          caption="Average for neutral articles"
        />
        <KpiCard
          label="Sentiment Score"
          icon={Gauge}
          tone="accent"
          loading={overview.isLoading && !o}
          value={<AnimatedNumber value={o?.overall_sentiment_score} format={(n) => formatScore(n)} />}
          caption="Scale −1 to +1"
          info={SCORE_EXPLANATION}
        />
      </section>

      <div className="stagger grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card
          title="Sentiment Over Time"
          className="lg:col-span-2"
          actions={<SegmentedControl value={granularity} onChange={setGranularity} />}
        >
          <DataState query={trends} isEmpty={(d) => d.points.length === 0}>
            {(d) => <SentimentTrendChart points={d.points} keys={['positive', 'neutral', 'negative']} height={280} />}
          </DataState>
        </Card>
        <Card title="Distribution">
          {overview.isLoading && !o ? (
            <Skeleton className="mx-auto h-44 w-44 rounded-full" />
          ) : (
            <DataState query={overview} isEmpty={(d) => d.positive_articles + d.negative_articles + d.neutral_articles === 0}>
              {(d) => (
                <SentimentDonut
                  data={[
                    { sentiment: 'positive', count: d.positive_articles, percentage: d.positive_percentage },
                    { sentiment: 'neutral', count: d.neutral_articles, percentage: d.neutral_percentage },
                    { sentiment: 'negative', count: d.negative_articles, percentage: d.negative_percentage },
                  ]}
                />
              )}
            </DataState>
          )}
        </Card>
      </div>

      {showCategories && (
        <div className="stagger grid grid-cols-1 gap-6 lg:grid-cols-5">
          <Card title="Category Comparison" subtitle="Share of each sentiment" className="lg:col-span-3">
            <DataState query={categories} isEmpty={(d) => d.items.length === 0}>
              {(d) => <SentimentBreakdownChart mode="percent" data={d.items.map((i) => ({ ...i, label: titleCase(i.category) }))} />}
            </DataState>
          </Card>
          <Card title="Score by Category" info={SCORE_EXPLANATION} className="lg:col-span-2">
            <DataState query={categories} isEmpty={(d) => d.items.length === 0}>
              {(d) => (
                <ScoreBarChart
                  data={[...d.items]
                    .filter((i) => i.avg_sentiment_score !== null)
                    .sort((a, b) => (b.avg_sentiment_score ?? 0) - (a.avg_sentiment_score ?? 0))
                    .map((i) => ({ label: titleCase(i.category), value: i.avg_sentiment_score ?? 0, hint: `${formatNumber(i.total)} articles` }))}
                />
              )}
            </DataState>
          </Card>
        </div>
      )}

      <div className="stagger grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Most Positive">
          <DataState query={confidence} skeleton={<ListSkeleton />}>
            {(d) => (
              <TopArticlesList items={d.top_positive} scoreKey="positive_score" onSelect={(a) => setSelected(a.id)} emptyLabel="No positive articles" />
            )}
          </DataState>
        </Card>
        <Card title="Most Negative">
          <DataState query={confidence} skeleton={<ListSkeleton />}>
            {(d) => (
              <TopArticlesList items={d.top_negative} scoreKey="negative_score" onSelect={(a) => setSelected(a.id)} emptyLabel="No negative articles" />
            )}
          </DataState>
        </Card>
      </div>

      <ArticleDetailDrawer articleId={selected} onClose={closeDrawer} />
    </div>
  );
}
