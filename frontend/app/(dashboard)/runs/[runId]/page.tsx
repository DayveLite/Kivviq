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
      <div className="max-w-4xl p-6 lg:p-8">
        <BackLink />
        <div className="mt-4 rounded-xl border border-red-500/20 bg-red-500/10 p-4">
          <p className="text-sm font-semibold text-red-300">
            Failed to load run
          </p>
          <p className="mt-1 text-sm text-red-200">{error}</p>
        </div>
      </div>
    );
  }

  if (!run) return null;

  return (
    <div className="max-w-4xl p-6 lg:p-8">
      <BackLink />
      <div className="mt-5">
        <RunTimeline run={run} />
      </div>
    </div>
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
      className="
        inline-flex items-center gap-1.5 text-sm text-brand-muted
        transition duration-200 hover:text-white
      "
    >
      Back to runs
    </Link>
  );
}

function LoadingState() {
  return (
    <div className="max-w-4xl p-6 lg:p-8">
      <div className="mb-6 h-4 w-24 rounded bg-brand-elevated" />
      <div className="py-16 text-center text-sm text-brand-muted">
        Loading trace...
      </div>
    </div>
  );
}
