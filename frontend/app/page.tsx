import { redirect } from 'next/navigation';

/**
 * Root page redirects to /runs.
 * The runs list is the default view for the dashboard.
 */
export default function HomePage() {
  redirect('/runs');
}