import clsx from 'clsx';
import { Activity, Building2, LayoutGrid, Newspaper, X } from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { useHealth } from '../../hooks/useDashboardData';
import { filtersToSearch } from '../../hooks/useFilters';

export const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutGrid, tint: 'bg-accent' },
  { to: '/sentiment', label: 'Sentiment', icon: Activity, tint: 'bg-positive' },
  { to: '/explorer', label: 'Explorer', icon: Newspaper, tint: 'bg-[#ff9500]' },
  { to: '/sources', label: 'Sources', icon: Building2, tint: 'bg-[#af52de]' },
] as const;

function LiveStatus() {
  const { data, isLoading, error } = useHealth();
  const ok = data?.database.status === 'ok';
  const label = isLoading ? 'Connecting…' : ok ? 'Live' : error ? 'Offline' : 'Unavailable';
  return (
    <div className="flex items-center gap-2 px-3 text-xs text-ink-500" role="status">
      <span className="relative flex h-2 w-2">
        {ok && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-positive opacity-60" />}
        <span className={clsx('relative inline-flex h-2 w-2 rounded-full', isLoading ? 'bg-ink-300' : ok ? 'bg-positive' : 'bg-negative')} />
      </span>
      {label}
    </div>
  );
}

export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const location = useLocation();
  const search = filtersToSearch(new URLSearchParams(location.search));

  return (
    <>
      <div
        className={clsx(
          'fixed inset-0 z-30 bg-black/20 backdrop-blur-sm transition-opacity duration-300 lg:hidden',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={clsx(
          'glass fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-black/[0.06] transition-transform duration-500 ease-spring lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:translate-x-0 lg:border-r-0 lg:bg-transparent lg:backdrop-blur-none',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-label="Primary"
      >
        <div className="flex h-16 items-center justify-between px-5">
          <div className="flex items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="h-8 w-8 rounded-[9px] shadow-sm" />
            <p className="font-display text-[15px] font-semibold tracking-tight text-ink-900">News Intelligence</p>
          </div>
          <button type="button" className="btn-ghost h-8 w-8 p-0 lg:hidden" onClick={onClose} aria-label="Close navigation">
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="mt-3 flex-1 space-y-0.5 px-3">
          {NAV_ITEMS.map(({ to, label, icon: Icon, tint }) => (
            <NavLink
              key={to}
              to={{ pathname: to, search }}
              end={to === '/'}
              onClick={onClose}
              className={({ isActive }) =>
                clsx(
                  'flex items-center gap-3 rounded-[10px] px-2.5 py-2 text-[14px] transition duration-200 ease-apple active:scale-[0.98]',
                  isActive ? 'bg-black/[0.06] font-semibold text-ink-900' : 'font-medium text-ink-700 hover:bg-black/[0.035]',
                )
              }
            >
              <span className={clsx('flex h-7 w-7 items-center justify-center rounded-[8px] text-white shadow-sm', tint)}>
                <Icon className="h-4 w-4" strokeWidth={2.2} />
              </span>
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-black/[0.05] py-4">
          <LiveStatus />
        </div>
      </aside>
    </>
  );
}
