import { useEffect, useState } from 'react';

/**
 * Tracks a CSS media query. Falls back to `fallback` where matchMedia is unavailable (tests, old
 * browsers), so layouts that switch on it default to the desktop rendering there.
 */
export function useMediaQuery(query: string, fallback = false): boolean {
  const supported = typeof window !== 'undefined' && typeof window.matchMedia === 'function';
  const [matches, setMatches] = useState(() => (supported ? window.matchMedia(query).matches : fallback));

  useEffect(() => {
    if (!supported) return;
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener?.('change', update);
    return () => mql.removeEventListener?.('change', update);
  }, [query, supported]);

  return matches;
}

/** Phones and small tablets in portrait (below Tailwind's `md`, 768px). */
export const useIsCompact = () => useMediaQuery('(max-width: 767.98px)');
