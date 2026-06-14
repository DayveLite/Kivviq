'use client';

import Link from 'next/link';
import { useRun } from '@/hooks/useRun';
import { RunTimeline } from '@/components/RunTimeline';

interface Props {
  params: { runId: string };
}

export default function RunDetailPage({ params }: Props) {
  const { runId } = params;
  const { run, loading, error } = useRun(runId);

  if (loading) {
    return <LoadingState />;
  }

  if (error) {
    return (
      <div className="p-6 max-w-4xl">
        <BackLink />
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm font-semibold text-red-700">
            Failed to load run
          </p>
          <p className="text-sm text-red-600 mt-1">{error}</p>
        </div>
      </div>
    );
  }

  if (!run) return null;

  return (
    <div className="p-6 max-w-4xl">
      <BackLink />
      <div className="mt-5">
        <RunTimeline run={run} />
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Link
      href="/runs"
      className="
        inline-flex items-center gap-1.5 text-sm text-stone-400
        hover:text-stone-700 transition-colors
      "
    >
      ← Back to runs
    </Link>
  );
}

function LoadingState() {
  return (
    <div className="p-6 max-w-4xl">
      <div className="h-4 w-24 bg-stone-100 rounded mb-6" />
      <div className="text-center py-16 text-stone-400 text-sm">
        Loading trace...
      </div>
    </div>
  );
}