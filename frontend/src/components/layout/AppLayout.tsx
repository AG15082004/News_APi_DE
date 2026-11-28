import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { FilterBar } from '../filters/FilterBar';
import { DataFreshness } from './DataFreshness';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

const PAGE_TITLES: Record<string, string> = {
  '/': 'Overview',
  '/sentiment': 'Sentiment',
  '/explorer': 'Explorer',
  '/sources': 'Sources',
};

export function AppLayout() {
  const [navOpen, setNavOpen] = useState(false);
  const { pathname } = useLocation();
  const title = PAGE_TITLES[pathname] ?? 'Overview';

  useEffect(() => {
    document.title = `${title} · News Intelligence`;
  }, [title]);

  return (
    <div className="min-h-screen lg:flex">
      <div className="lg:w-60 lg:shrink-0 lg:border-r lg:border-black/[0.06] lg:bg-white/50">
        <Sidebar open={navOpen} onClose={() => setNavOpen(false)} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar title={title} onMenu={() => setNavOpen(true)} />
        <FilterBar />
        <DataFreshness />
        <main className="flex-1 px-4 pb-12 pt-6 sm:px-6 lg:px-10">
          {/* key re-mounts the page so it cross-fades on navigation */}
          <div key={pathname} className="mx-auto max-w-[1400px] animate-fade-in">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
