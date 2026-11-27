import { useEffect, useRef, useState } from 'react';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Counts smoothly from the previous value to `value` (ease-out), like Apple's stat tiles. */
export function AnimatedNumber({
  value,
  format,
  duration = 700,
}: {
  value: number | null | undefined;
  format: (n: number | null | undefined) => string;
  duration?: number;
}) {
  const [display, setDisplay] = useState<number | null | undefined>(() => (prefersReducedMotion() ? value : value == null ? value : 0));
  const from = useRef(0);

  useEffect(() => {
    if (value == null || prefersReducedMotion()) {
      setDisplay(value);
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(origin + (value - origin) * eased);
      if (t < 1) frame = requestAnimationFrame(tick);
      else from.current = value;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  const isInteger = value != null && Number.isInteger(value);
  const shown = display == null ? display : isInteger ? Math.round(display) : display;
  return <>{format(shown)}</>;
}
