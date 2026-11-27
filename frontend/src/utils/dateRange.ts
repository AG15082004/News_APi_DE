/**
 * Relative date presets for the global date filter. Presets are stored in the URL by name
 * (e.g. `range=last_7_days`) and resolved against the viewer's local calendar on every read,
 * so a shared or reloaded "Today" link always means today rather than a fixed date.
 */
export const DATE_PRESETS = [
  { value: 'all', label: 'All Time' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'last_7_days', label: 'Last 7 Days' },
  { value: 'last_30_days', label: 'Last 30 Days' },
  { value: 'this_month', label: 'This Month' },
  { value: 'last_month', label: 'Last Month' },
  { value: 'custom', label: 'Custom Range' },
] as const;

export type DatePreset = (typeof DATE_PRESETS)[number]['value'];
const PRESET_VALUES = new Set<string>(DATE_PRESETS.map((p) => p.value));

export function isDatePreset(value: string | null | undefined): value is DatePreset {
  return value != null && PRESET_VALUES.has(value);
}

/** YYYY-MM-DD in the viewer's local time zone (not UTC, which can be a day off). */
export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  return next;
}

/** Resolves a relative preset to an inclusive date range. `all` and `custom` resolve to no bounds. */
export function resolvePreset(preset: DatePreset, now: Date = new Date()): { start_date?: string; end_date?: string } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (preset) {
    case 'today':
      return { start_date: toIsoDate(today), end_date: toIsoDate(today) };
    case 'yesterday': {
      const y = addDays(today, -1);
      return { start_date: toIsoDate(y), end_date: toIsoDate(y) };
    }
    case 'last_7_days':
      return { start_date: toIsoDate(addDays(today, -6)), end_date: toIsoDate(today) };
    case 'last_30_days':
      return { start_date: toIsoDate(addDays(today, -29)), end_date: toIsoDate(today) };
    case 'this_month':
      return { start_date: toIsoDate(new Date(today.getFullYear(), today.getMonth(), 1)), end_date: toIsoDate(today) };
    case 'last_month':
      return {
        start_date: toIsoDate(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
        end_date: toIsoDate(new Date(today.getFullYear(), today.getMonth(), 0)),
      };
    default:
      return {};
  }
}
