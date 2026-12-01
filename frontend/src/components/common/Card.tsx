import clsx from 'clsx';
import type { ReactNode } from 'react';
import { InfoTip } from './InfoTip';

interface CardProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  info?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

export function Card({ title, subtitle, info, actions, children, className, bodyClassName }: CardProps) {
  return (
    <section
      className={clsx(
        'flex min-w-0 flex-col rounded-2xl bg-white shadow-card ring-1 ring-black/[0.04] transition-shadow duration-300 ease-apple hover:shadow-hover',
        className,
      )}
    >
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 px-5 pb-1 pt-4 sm:px-6 sm:pt-5">
          <div className="min-w-0">
            {title && (
              <h2 className="flex items-center gap-1.5 font-display text-[16px] font-semibold text-ink-900 sm:text-[17px]">
                {title}
                {info && <InfoTip text={info} />}
              </h2>
            )}
            {subtitle && <p className="mt-0.5 text-[13px] text-ink-500">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={clsx('min-w-0 flex-1 px-5 pb-5 pt-3 sm:px-6 sm:pb-6 sm:pt-4', bodyClassName)}>{children}</div>
    </section>
  );
}
