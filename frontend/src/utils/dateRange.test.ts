import { isDatePreset, resolvePreset, toIsoDate } from './dateRange';

// 26 Nov 2026, mid-afternoon local time.
const NOW = new Date(2026, 10, 26, 15, 30);

describe('resolvePreset', () => {
  it.each([
    ['today', '2026-11-26', '2026-11-26'],
    ['yesterday', '2026-11-25', '2026-11-25'],
    ['last_7_days', '2026-11-20', '2026-11-26'],
    ['last_30_days', '2026-10-28', '2026-11-26'],
    ['this_month', '2026-11-01', '2026-11-26'],
    ['last_month', '2026-10-01', '2026-10-31'],
  ] as const)('%s → %s..%s', (preset, start, end) => {
    expect(resolvePreset(preset, NOW)).toEqual({ start_date: start, end_date: end });
  });

  it('crosses year boundaries', () => {
    expect(resolvePreset('last_month', new Date(2027, 0, 5))).toEqual({ start_date: '2026-12-01', end_date: '2026-12-31' });
    expect(resolvePreset('yesterday', new Date(2027, 0, 1))).toEqual({ start_date: '2026-12-31', end_date: '2026-12-31' });
  });

  it('returns no bounds for all and custom', () => {
    expect(resolvePreset('all', NOW)).toEqual({});
    expect(resolvePreset('custom', NOW)).toEqual({});
  });

  it('uses the local calendar date', () => {
    expect(toIsoDate(new Date(2026, 0, 1, 0, 5))).toBe('2026-01-01');
  });

  it('validates preset names', () => {
    expect(isDatePreset('last_7_days')).toBe(true);
    expect(isDatePreset('forever')).toBe(false);
    expect(isDatePreset(null)).toBe(false);
  });
});
