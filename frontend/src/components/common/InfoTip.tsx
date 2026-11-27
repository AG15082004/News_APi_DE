import { Info } from 'lucide-react';
import { useId, useState } from 'react';

/** Accessible hover/focus tooltip for short explanations. */
export function InfoTip({ text, label = 'More information' }: { text: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-label={label}
        aria-describedby={open ? id : undefined}
        className="rounded-full text-ink-400 transition hover:text-ink-700"
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((v) => !v)}
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="glass absolute left-1/2 top-full z-50 mt-2 w-64 -translate-x-1/2 animate-pop-in rounded-xl px-3.5 py-2.5 text-left text-xs font-normal leading-relaxed text-ink-700 shadow-lift ring-1 ring-black/[0.06]"
        >
          {text}
        </span>
      )}
    </span>
  );
}
