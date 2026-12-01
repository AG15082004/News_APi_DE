import { ChevronRight, Gauge, Minus, Newspaper, Radio, Tags, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArticleDetailDrawer } from '../components/articles/ArticleDetailDrawer';
import { LatestArticlesTable } from '../components/articles/ArticleLists';
import { RankedBarChart } from '../components/charts/RankedBarCharts';
import { SentimentBreakdownChart } from '../components/charts/SentimentBreakdownChart';
import { SentimentDonut } from '../components/charts/SentimentDonut';
import { SentimentTrendChart, VolumeTrendChart } from '../components/charts/TrendCharts';
import { AnimatedNumber } from '../components/common/AnimatedNumber';
import { Card } from '../components/common/Card';
import { DataState, EmptyState, ErrorState, Spinner } from '../components/common/States';
import { KpiCard } from '../components/dashboard/KpiCard';
import { useArticles, useCategories, useOverview, useSources, useTrends } from '../hooks/useDashboardData';
import { filtersToSearch, useFilters } from '../hooks/useFilters';
import { formatNumber, formatPercent, formatScore, titleCase } from '../utils/format';

export const SCORE_EXPLANATION =
  'Average of positive minus negative probability across articles, from −1 (negative) to +1 (positive). Reflects the tone of the text, not the impact of the event.';

export default function Overview() {
  const { filters } = useFilters();
  const location = useLocation();
  const [selected, setSelected] = useState<string | null>(null);
  const closeDrawer = useCallback(() => setSelected(null), []);

  const overview = useOverview(filters);
  const trends = useTrends(filters);
  const categories = useCategories(filters);
  const sources = useSources(filters, 10);
  const latest = useArticles({ ...filters, page: 1, page_size: 8, sort_by: 'published_at', sort_order: 'desc' });

  const o = overview.data;
  const loading = overview.isLoading && !o;
  const showCategories = Boolean(categories.data?.available);
  const score = o?.overall_sentiment_score;
  // Distinct named categories in the filtered articles (same data as "Sentiment by Category").
  const categoryCount = categories.data?.items.filter((c) => c.category !== 'uncategorized').length;

  if (overview.error && (!o || overview.isPlaceholderData)) {
    return (
      <Card>
        <ErrorState error={overview.error} onRetry={() => overview.refetch()} />
      </Card>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <section aria-label="Key metrics" className={`stagger grid grid-cols-2 gap-3 sm:gap-4 ${showCategories ? 'md:grid-cols-4 2xl:grid-cols-7' : 'md:grid-cols-3 2xl:grid-cols-6'}`}>
        <KpiCard
          label="Articles"
          icon={Newspaper}
          tone="accent"
          loading={loading}
          value={<AnimatedNumber value={o?.total_articles} format={formatNumber} />}
          info="Unique articles, each story counted once."
        />
        <KpiCard
          label="Positive"
          icon={ThumbsUp}
          tone="positive"
          loading={loading}
          value={<AnimatedNumber value={o?.positive_articles} format={formatNumber} />}
          caption={formatPercent(o?.positive_percentage)}
          share={o?.positive_percentage}
        />
        <KpiCard
          label="Negative"
          icon={ThumbsDown}
          tone="negative"
          loading={loading}
          value={<AnimatedNumber value={o?.negative_articles} format={formatNumber} />}
          caption={formatPercent(o?.negative_percentage)}
          share={o?.negative_percentage}
        />
        <KpiCard
          label="Neutral"
          icon={Minus}
          tone="neutral"
          loading={loading}
          value={<AnimatedNumber value={o?.neutral_articles} format={formatNumber} />}
          caption={formatPercent(o?.neutral_percentage)}
          share={o?.neutral_percentage}
        />
        <KpiCard
          label="Sources"
          icon={Radio}
          tone="ink"
          loading={loading}
          value={<AnimatedNumber value={o?.unique_sources} format={formatNumber} />}
        />
        {showCategories && (
          <KpiCard
            label="Categories"
            icon={Tags}
            tone="accent"
            loading={categories.isLoading && !categories.data}
            value={<AnimatedNumber value={categoryCount} format={formatNumber} />}
            info="Distinct categories among these articles. An article can belong to several categories."
          />
        )}
        <KpiCard
          label="Score"
          icon={Gauge}
          tone={score == null ? 'neutral' : score > 0.05 ? 'positive' : score < -0.05 ? 'negative' : 'neutral'}
          loading={loading}
          value={<AnimatedNumber value={score} format={(n) => formatScore(n)} />}
          caption="Scale −1 to +1"
          info={SCORE_EXPLANATION}
          className={showCategories ? 'col-span-2 2xl:col-span-1' : undefined}
        />
      </section>

      <div className="stagger grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        <Card title="News Volume" subtitle="Articles by publication date" className="lg:col-span-2">
          <DataState query={trends} isEmpty={(d) => d.points.length === 0}>
            {(d) => <VolumeTrendChart points={d.points} />}
          </DataState>
        </Card>
        <Card title="Sentiment Mix">
          {loading || (overview.isPlaceholderData && o && o.total_articles === 0) ? (
            <Spinner label="Loading sentiment mix" height={260} />
          ) : o && o.positive_articles + o.negative_articles + o.neutral_articles > 0 ? (
            <SentimentDonut
              data={[
                { sentiment: 'positive', count: o.positive_articles, percentage: o.positive_percentage },
                { sentiment: 'neutral', count: o.neutral_articles, percentage: o.neutral_percentage },
                { sentiment: 'negative', count: o.negative_articles, percentage: o.negative_percentage },
              ]}
            />
          ) : (
            <EmptyState compact />
          )}
        </Card>
      </div>

      <div className="stagger grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
        <Card title="Positive vs Negative" subtitle="Articles by publication date">
          <DataState query={trends} isEmpty={(d) => d.points.length === 0}>
            {(d) => <SentimentTrendChart points={d.points} keys={['positive', 'negative']} />}
          </DataState>
        </Card>
        <Card title="Top Sources" subtitle="By number of articles">
          <DataState query={sources} isEmpty={(d) => d.items.length === 0}>
            {(d) => (
              <RankedBarChart
                data={d.items.map((s) => ({
                  label: s.source_name,
                  value: s.total,
                  hint: `${s.positive} positive · ${s.neutral} neutral · ${s.negative} negative`,
                }))}
              />
            )}
          </DataState>
        </Card>
      </div>

      {showCategories && (
        <Card
          title="Sentiment by Category"
          subtitle={categories.data?.multi_label ? 'Articles with several categories count in each' : undefined}
          className="animate-rise"
        >
          <DataState query={categories} isEmpty={(d) => d.items.length === 0}>
            {(d) => <SentimentBreakdownChart mode="grouped" data={d.items.map((c) => ({ ...c, label: titleCase(c.category) }))} />}
          </DataState>
        </Card>
      )}

      <Card
        title="Latest Articles"
        className="animate-rise"
        actions={
          <Link
            to={{ pathname: '/explorer', search: filtersToSearch(new URLSearchParams(location.search)) }}
            className="btn-ghost h-8 px-3 text-accent hover:text-accent-strong"
          >
            See All <ChevronRight className="h-4 w-4" />
          </Link>
        }
      >
        <DataState
          query={latest}
          skeleton={<Spinner label="Loading latest articles" height={240} />}
          isEmpty={(d) => d.items.length === 0}
        >
          {(d) => <LatestArticlesTable items={d.items} showCategories={showCategories} onSelect={(a) => setSelected(a.id)} />}
        </DataState>
      </Card>

      <ArticleDetailDrawer articleId={selected} onClose={closeDrawer} />
    </div>
  );
}
