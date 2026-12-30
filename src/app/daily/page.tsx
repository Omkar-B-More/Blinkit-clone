import type { Metadata } from 'next';
import DailyDashboardClient from '@/components/DailyDashboardClient';

export const metadata: Metadata = {
  title: 'Blinkit Daily Morning — Milk, Bread & Biscuits Subscription Dashboard',
  description:
    'Schedule daily early-morning deliveries of milk, bread, and biscuits with custom 10/15-day date ranges, one-tap date cancellation, and daily payment billing.',
};

export default function DailyPage() {
  return <DailyDashboardClient />;
}
