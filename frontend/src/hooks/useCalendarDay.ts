import { useEffect, useState } from 'react';
import { toIsoDate } from '../utils/dateRange';

/**
 * Today's local date (YYYY-MM-DD) that updates at midnight, and when the tab regains focus
 * (sleeping laptops can skip timers). Lets relative date presets follow the calendar.
 */
export function useCalendarDay(): string {
  const [day, setDay] = useState(() => toIsoDate(new Date()));

  useEffect(() => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    const timer = setTimeout(() => setDay(toIsoDate(new Date())), nextMidnight.getTime() - now.getTime());
    return () => clearTimeout(timer);
  }, [day]);

  useEffect(() => {
    const sync = () => setDay(toIsoDate(new Date()));
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.removeEventListener('focus', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  return day;
}
