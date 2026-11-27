import { Building2, Crown, Globe2, Layers, SlidersHorizontal } from 'lucide-react';
import { ScoreBar } from '../components/articles/ScoreBar';
import { RankedBarChart, ScoreBarChart } from '../components/charts/RankedBarCharts';
import { SentimentBreakdownChart } from '../components/charts/SentimentBreakdownChart';
import { AnimatedNumber } from '../components/common/AnimatedNumber';
import { Card } from '../components/common/Card';
import { DataState, ErrorState, Skeleton } from '../components/common/States';
import { KpiCard } from '../components/dashboard/KpiCard';
import { useSources } from '../hooks/useDashboardData';
import { useFilters } from '../hooks/useFilters';
import type { SourceItem } from '../types/api';
import { ACCENT, countryName, formatNumber, formatPercent, formatScore, scoreTone } from '../utils/format';
import { SCORE_EXPLANATION } from './Overview';

function PublisherTable({ items, total, onFilter }: { items: SourceItem[]; total: number; onFilter: (source: string) => void }) {
  return (
    <div className="-mx-6 overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-[13px]">
        <thead className="text-xs font-medium text-ink-500">
          <tr className="border-b border-black/[0.06]">
            <th scope="col" className="w-12 px-6 py-2.5 font-medium">#</th>
            <th scope="col" className="px-3 py-2.5 font-medium">Publisher</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Articles</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Share</th>
            <th scope="col" className="w-48 px-3 py-2.5 font-medium">Sentiment</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Score</th>
            <th scope="col" className="px-6 py-2.5 text-right font-medium"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-black/[0.05]">
          {items.map((s, i) => {
            const classified = s.positive + s.neutral + s.negative;
            const tone = scoreTone(s.avg_sentiment_score);
            return (
              <tr key={s.source_name} className="group transition-colors hover:bg-black/[0.02]">
                <td className="tabular px-6 py-3 text-ink-400">{i + 1}</td>
                <td className="px-3 py-3 font-medium text-ink-900">{s.source_name}</td>
                <td className="tabular px-3 py-3 text-right font-semibold text-ink-900">{formatNumber(s.total)}</td>
                <td className="tabular px-3 py-3 text-right text-ink-500">{formatPercent(total ? (s.total * 100) / total : 0)}</td>
                <td className="px-3 py-3">
                  {classified > 0 ? (
                    <div title={`${s.positive} positive · ${s.neutral} neutral · ${s.negative} negative`}>
                      <ScoreBar positive={s.positive / classified} neutral={s.neutral / classified} negative={s.negative / classified} />
                    </div>
                  ) : (
                    <span className="text-ink-400">—</span>
                  )}
                </td>
                <td
                  className={`tabular px-3 py-3 text-right font-medium ${tone === 'positive' ? 'text-positive-strong' : tone === 'negative' ? 'text-negative-strong' : 'text-ink-500'}`}
                >
                  {formatScore(s.avg_sentiment_score)}
                </td>
                <td className="px-6 py-3 text-right">
                  {s.source_name !== 'Unknown source' && (
                    <button
                      type="button"
                      className="btn-ghost h-7 px-2.5 text-xs text-accent opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100"
                      onClick={() => onFilter(s.source_name)}
                      aria-label={`Filter by ${s.source_name}`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" /> Filter
                    </button>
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

export default function SourceAnalytics() {
  const { filters, setFilter } = useFilters();
  const sources = useSources(filters, 100);
  const d = sources.data;
  const loading = sources.isLoading && !d;

  if (sources.error && !d) {
    return (
      <Card>
        <ErrorState error={sources.error} onRetry={() => sources.refetch()} />
      </Card>
    );
  }

  const top = d?.items[0];
  const top15 = d?.items.slice(0, 15) ?? [];
  const showCountries = (d?.countries.length ?? 0) > 1;

  return (
    <div className="space-y-6">
      <section aria-label="Source metrics" className="stagger grid grid-cols-2 gap-4 xl:grid-cols-4">
        <KpiCard
          label="Sources"
          icon={Building2}
          tone="accent"
          loading={loading}
          value={<AnimatedNumber value={d?.unique_sources} format={formatNumber} />}
        />
        <KpiCard
          label="Top Publisher"
          icon={Crown}
          tone="ink"
          loading={loading}
          value={<span className="block truncate text-[22px] leading-8" title={top?.source_name}>{top?.source_name ?? '—'}</span>}
          caption={top && d ? `${formatNumber(top.total)} articles · ${formatPercent((top.total * 100) / Math.max(d.total_articles, 1))}` : undefined}
        />
        <KpiCard
          label="Countries"
          icon={Globe2}
          tone="positive"
          loading={loading}
          value={<AnimatedNumber value={d?.countries.length} format={formatNumber} />}
          caption={d?.countries.length === 1 ? countryName(d.countries[0].country) : undefined}
        />
        <KpiCard
          label="Articles per Source"
          icon={Layers}
          tone="neutral"
          loading={loading}
          value={<AnimatedNumber value={d && d.unique_sources ? d.total_articles / d.unique_sources : null} format={(n) => (n == null ? '—' : n.toFixed(1))} />}
        />
      </section>

      <div className="stagger grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card title="Articles by Source" subtitle="Top 15">
          <DataState query={sources} isEmpty={(x) => x.items.length === 0}>
            {() => <RankedBarChart data={top15.map((s) => ({ label: s.source_name, value: s.total }))} color={ACCENT} />}
          </DataState>
        </Card>
        <Card title="Sentiment by Source" subtitle="Top 15">
          <DataState query={sources} isEmpty={(x) => x.items.length === 0}>
            {() => <SentimentBreakdownChart mode="stacked" data={top15.map((s) => ({ ...s, label: s.source_name }))} />}
          </DataState>
        </Card>
      </div>

      <div className="stagger grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card
          title="Source Sentiment Comparison"
          subtitle="Average score, top 15"
          info={SCORE_EXPLANATION}
          className={showCountries ? 'lg:col-span-2' : 'lg:col-span-3'}
        >
          <DataState query={sources} isEmpty={(x) => x.items.every((s) => s.avg_sentiment_score === null)}>
            {() => (
              <ScoreBarChart
                data={top15
                  .filter((s) => s.avg_sentiment_score !== null)
                  .sort((a, b) => (b.avg_sentiment_score ?? 0) - (a.avg_sentiment_score ?? 0))
                  .map((s) => ({
                    label: s.source_name,
                    value: s.avg_sentiment_score ?? 0,
                    hint: `${formatNumber(s.total)} article${s.total === 1 ? '' : 's'}`,
                  }))}
              />
            )}
          </DataState>
        </Card>
        {showCountries && (
        <Card title="Countries">
          {loading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <DataState query={sources} isEmpty={(x) => x.countries.length === 0}>
              {(x) => (
                <ul className="space-y-4">
                  {x.countries.map((c) => {
                    const share = x.total_articles ? (c.total * 100) / x.total_articles : 0;
                    return (
                      <li key={c.country}>
                        <div className="flex items-baseline justify-between gap-2 text-[14px]">
                          <button
                            type="button"
                            className="font-medium text-ink-900 transition hover:text-accent"
                            onClick={() => setFilter('country', c.country)}
                          >
                            {countryName(c.country)}
                          </button>
                          <span className="tabular text-[13px] text-ink-500">
                            <span className="font-semibold text-ink-900">{formatNumber(c.total)}</span> · {formatPercent(share)}
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/[0.05]">
                          <div className="h-full rounded-full bg-accent transition-[width] duration-700 ease-spring" style={{ width: `${share}%` }} />
                        </div>
                        <p className="mt-1.5 text-xs text-ink-500">
                          {formatNumber(c.sources)} source{c.sources === 1 ? '' : 's'}
                        </p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </DataState>
          )}
        </Card>
        )}
      </div>

      <Card title="All Publishers" className="animate-rise">
        <DataState
          query={sources}
          isEmpty={(x) => x.items.length === 0}
          skeleton={
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          }
        >
          {(x) => <PublisherTable items={x.items} total={x.total_articles} onFilter={(s) => setFilter('source', s)} />}
        </DataState>
      </Card>
    </div>
  );
}
