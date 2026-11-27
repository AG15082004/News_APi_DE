import { SENTIMENT_COLORS, formatProbability } from '../../utils/format';

/** Compact stacked bar of the three model scores. */
export function ScoreBar({
  positive,
  neutral,
  negative,
  showLabels = false,
}: {
  positive: number | null;
  neutral: number | null;
  negative: number | null;
  showLabels?: boolean;
}) {
  if (positive === null || neutral === null || negative === null) return <span className="text-xs text-slate-400">—</span>;
  const parts = [
    { key: 'positive', label: 'Positive', value: positive, color: SENTIMENT_COLORS.positive },
    { key: 'neutral', label: 'Neutral', value: neutral, color: SENTIMENT_COLORS.neutral },
    { key: 'negative', label: 'Negative', value: negative, color: SENTIMENT_COLORS.negative },
  ];
  return (
    <div className="w-full">
      <div
        className="flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-black/[0.05]"
        role="img"
        aria-label={parts.map((p) => `${p.label} ${formatProbability(p.value)}`).join(', ')}
      >
        {parts.map((p) => (
          <div key={p.key} className="transition-[width] duration-700 ease-spring" style={{ width: `${p.value * 100}%`, background: p.color }} />
        ))}
      </div>
      {showLabels && (
        <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
          {parts.map((p) => (
            <div key={p.key}>
              <p className="flex items-center gap-1.5 text-slate-500">
                <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
                {p.label}
              </p>
              <p className="tabular mt-0.5 font-semibold text-ink-900">{formatProbability(p.value)}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
