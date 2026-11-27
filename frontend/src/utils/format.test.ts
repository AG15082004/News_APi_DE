import { countryName, formatDate, formatPercent, formatProbability, formatScore, safeUrl, scoreTone, titleCase } from './format';

describe('format utilities', () => {
  it('formats signed sentiment scores', () => {
    expect(formatScore(0.0687)).toBe('+0.069');
    expect(formatScore(-0.5)).toBe('-0.500');
    expect(formatScore(null)).toBe('—');
  });

  it('formats probabilities and percentages', () => {
    expect(formatProbability(0.9279)).toBe('92.8%');
    expect(formatPercent(12.07)).toBe('12.1%');
    expect(formatProbability(undefined)).toBe('—');
  });

  it('renders DATE values without timezone shift', () => {
    expect(formatDate('2026-11-18')).toBe('18 Nov 2026');
    expect(formatDate(null)).toBe('—');
    expect(formatDate('not-a-date')).toBe('—');
  });

  it('maps ISO country codes and unknowns', () => {
    expect(countryName('in')).toBe('India');
    expect(countryName('unknown')).toBe('Unknown');
    expect(countryName(null)).toBe('Unknown');
  });

  it('only allows http(s) URLs', () => {
    expect(safeUrl('https://example.test/a')).toBe('https://example.test/a');
    expect(safeUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeUrl('not a url')).toBeUndefined();
  });

  it('classifies score tone with a neutral band', () => {
    expect(scoreTone(0.2)).toBe('positive');
    expect(scoreTone(-0.2)).toBe('negative');
    expect(scoreTone(0.01)).toBe('neutral');
  });

  it('title-cases categories', () => {
    expect(titleCase('business')).toBe('Business');
    expect(titleCase('world_news')).toBe('World News');
  });
});
