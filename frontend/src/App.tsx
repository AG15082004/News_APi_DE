import { Compass } from 'lucide-react';
import { Link, Route, Routes } from 'react-router-dom';
import { Card } from './components/common/Card';
import { EmptyState } from './components/common/States';
import { AppLayout } from './components/layout/AppLayout';
import NewsExplorer from './pages/NewsExplorer';
import Overview from './pages/Overview';
import SentimentAnalytics from './pages/SentimentAnalytics';
import SourceAnalytics from './pages/SourceAnalytics';

function NotFound() {
  return (
    <Card>
      <EmptyState
        icon={<Compass className="h-5 w-5" />}
        title="Page not found"
        message="The page you are looking for does not exist."
        action={
          <Link to="/" className="btn-primary h-8 text-xs">
            Back to overview
          </Link>
        }
      />
    </Card>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Overview />} />
        <Route path="sentiment" element={<SentimentAnalytics />} />
        <Route path="explorer" element={<NewsExplorer />} />
        <Route path="sources" element={<SourceAnalytics />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
