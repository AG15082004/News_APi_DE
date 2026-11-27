import type { ConfidenceLevel, Sentiment } from '../types/api';

export const SENTIMENT_COLORS: Record<Sentiment, string> = {
  positive: '#34c759',
  negative: '#ff3b30',
  neutral: '#aeaeb2',
};

export const SENTIMENT_LABELS: Record<Sentiment, string> = {
  positive: 'Positive',
  negative: 'Negative',
  neutral: 'Neutral',
};

export const SENTIMENTS: Sentiment[] = ['positive', 'neutral', 'negative'];

export const ACCENT = '#007aff';

export const CONFIDENCE_LABELS: Record<ConfidenceLevel, string> = {
  very_high: 'Very High',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const numberFmt = new Intl.NumberFormat('en-US');

export function formatNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : numberFmt.format(value);
}

export function formatPercent(value: number | null | undefined, digits = 1): string {
  return value === null || value === undefined ? '—' : `${value.toFixed(digits)}%`;
}

/** Model scores (0..1) shown as percentages. */
export function formatProbability(value: number | null | undefined, digits = 1): string {
  return value === null || value === undefined ? '—' : `${(value * 100).toFixed(digits)}%`;
}

/** Signed sentiment score (-1..1). */
export function formatScore(value: number | null | undefined, digits = 3): string {
  if (value === null || value === undefined) return '—';
  const fixed = value.toFixed(digits);
  return value > 0 ? `+${fixed}` : fixed;
}

function parseDate(value: string): Date {
  // Gold published_at is a DATE ("YYYY-MM-DD"): render as a calendar date, no timezone shift.
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
}

export function formatDate(value: string | null | undefined, opts: Intl.DateTimeFormatOptions = {}): string {
  if (!value) return '—';
  const date = parseDate(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...opts });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function shortDate(value: string): string {
  return formatDate(value, { year: undefined });
}

export function titleCase(value: string | null | undefined): string {
  if (!value) return '—';
  return value.replace(/(^|[\s-_])(\w)/g, (_, sep: string, ch: string) => `${sep === '_' ? ' ' : sep}${ch.toUpperCase()}`);
}

let regionNames: Intl.DisplayNames | null = null;
try {
  regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
} catch {
  regionNames = null;
}

export function countryName(code: string | null | undefined): string {
  if (!code || code === 'unknown') return 'Unknown';
  if (code.length === 2 && regionNames) {
    try {
      return regionNames.of(code.toUpperCase()) ?? code.toUpperCase();
    } catch {
      return code.toUpperCase();
    }
  }
  return code.toUpperCase();
}

export function hostname(url: string | null | undefined): string {
  if (!url) return '';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Only allow http(s) links from data into href attributes. */
export function safeUrl(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function scoreTone(value: number | null | undefined): 'positive' | 'negative' | 'neutral' {
  if (value === null || value === undefined || Math.abs(value) < 0.05) return 'neutral';
  return value > 0 ? 'positive' : 'negative';
}

export function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}
