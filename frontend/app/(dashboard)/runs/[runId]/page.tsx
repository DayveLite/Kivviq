
'use client';

import Link from 'next/link';
import { useRun } from '@/hooks/useRun';
import { RunTimeline } from '@/components/RunTimeline';
import { RequireAuth } from '@/components/RequireAuth';

interface Props {
  params: { runId: string };
}

function RunDetailPageContent({ params }: Props) {
  const { runId } = params;
  const { run, loading, error } = useRun(runId);

  if (loading) {
    return <LoadingState />;
  }

  if (error) {
    return (
      <main className="mx-auto w-full min-w-0 max-w-5xl overflow-x-hidden p-3 sm:p-6 lg:p-8">
        <BackLink />

        <div className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 sm:mt-6 sm:p-5">
          <p className="text-sm font-semibold text-red-700">
            Failed to load run
          </p>
          <p className="mt-1 break-words text-sm text-red-600">
            {error}
          </p>
        </div>
      </main>
    );
  }

  if (!run) return null;

  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl overflow-x-hidden p-3 sm:p-6 lg:p-8">
      <BackLink />

      <div className="mt-5 min-w-0 sm:mt-6">
        <RunTimeline run={run} />
      </div>
    </main>
  );
}

export default function RunDetailPage(props: Props) {
  return (
    <RequireAuth>
      <RunDetailPageContent {...props} />
    </RequireAuth>
  );
}

function BackLink() {
  return (
    <Link
      href="/runs"
      className="inline-flex min-h-10 items-center gap-2 text-sm font-medium text-slate-500 transition-colors hover:text-blue-600"
    >
      <span aria-hidden="true">←</span>
      Back to runs
    </Link>
  );
}

function LoadingState() {
  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl overflow-x-hidden p-3 sm:p-6 lg:p-8">
      <div className="h-4 w-28 animate-pulse rounded bg-slate-200" />

      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 sm:mt-8 sm:p-6">
        <div className="h-6 w-48 max-w-full animate-pulse rounded bg-slate-200" />
        <div className="mt-4 h-4 w-72 max-w-full animate-pulse rounded bg-slate-100" />

        <div className="mt-6 space-y-3 sm:mt-8 sm:space-y-4">
          <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
          <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
        </div>
      </div>

      <p className="mt-4 text-center text-sm text-slate-500">
        Loading trace...
      </p>
    </main>
  );
}
