import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatNumber } from '../../utils/format';

interface Props {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  disabled?: boolean;
}

function pageWindow(page: number, totalPages: number): Array<number | 'gap'> {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages = new Set([1, totalPages, page - 1, page, page + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
  const out: Array<number | 'gap'> = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push('gap');
    out.push(p);
  });
  return out;
}

export function Pagination({ page, pageSize, total, totalPages, onPageChange, onPageSizeChange, disabled }: Props) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <nav className="flex flex-col items-center justify-between gap-3 border-t border-black/[0.05] px-6 py-3 sm:flex-row" aria-label="Pagination">
      <div className="flex items-center gap-3 text-xs text-slate-500">
        <span>
          Showing <span className="tabular font-medium text-ink-900">{formatNumber(from)}</span>–
          <span className="tabular font-medium text-ink-900">{formatNumber(to)}</span> of{' '}
          <span className="tabular font-medium text-ink-900">{formatNumber(total)}</span>
        </span>
        <label className="flex items-center gap-1.5">
          <span className="sr-only sm:not-sr-only">Rows</span>
          <select
            className="field h-8 w-auto py-0 text-xs"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label="Rows per page"
            disabled={disabled}
          >
            {[10, 20, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="btn-ghost h-8 w-8 p-0"
          onClick={() => onPageChange(page - 1)}
          disabled={disabled || page <= 1}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        {pageWindow(page, totalPages).map((p, i) =>
          p === 'gap' ? (
            <span key={`gap-${i}`} className="px-1 text-xs text-slate-400">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              onClick={() => onPageChange(p)}
              disabled={disabled}
              aria-current={p === page ? 'page' : undefined}
              aria-label={`Page ${p}`}
              className={
                p === page
                  ? 'tabular h-8 min-w-8 rounded-full bg-accent px-2 text-xs font-semibold text-white shadow-sm transition'
                  : 'tabular h-8 min-w-8 rounded-full px-2 text-xs text-ink-600 transition hover:bg-black/[0.05] active:scale-95'
              }
            >
              {p}
            </button>
          ),
        )}
        <button
          type="button"
          className="btn-ghost h-8 w-8 p-0"
          onClick={() => onPageChange(page + 1)}
          disabled={disabled || page >= totalPages}
          aria-label="Next page"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </nav>
  );
}
