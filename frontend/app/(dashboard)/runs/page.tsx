
'use client';

import { useState } from 'react';
import { useRuns } from '@/hooks/useRuns';
import { RunsList } from '@/components/RunsList';

const PAGE_SIZE = 50;

export default function RunsPage() {
  const [skip, setSkip] = useState(0);
  const { runs, total, loading, error, refresh } = useRuns(skip, PAGE_SIZE);

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const currentPage = Math.floor(skip / PAGE_SIZE) + 1;
  const hasPrev = skip > 0;
  const hasNext = skip + PAGE_SIZE < total;

  return (
    <div className="mx-auto w-full max-w-[1600px] min-w-0 space-y-5 overflow-x-hidden p-3 pb-6 sm:space-y-6 sm:p-6 lg:p-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium text-blue-600">Observability</p>

          <h1 className="mt-1 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
            Agent Runs
          </h1>

          <p className="mt-1 text-sm leading-5 text-slate-500">
            Inspect executions and see what happened inside your agents.
          </p>

          {!loading && (
            <p className="mt-2 text-xs text-slate-400">
              {total} {total === 1 ? 'run' : 'runs'} recorded
            </p>
          )}
        </div>

        <button
          onClick={refresh}
          disabled={loading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition hover:border-blue-300 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
        >
          <span aria-hidden="true">↻</span>
          Refresh
        </button>
      </div>

      <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-4 sm:px-5">
          <h2 className="font-semibold text-slate-900">Run history</h2>

          <p className="mt-1 text-xs leading-5 text-slate-500">
            Select a run to inspect its events and execution details.
          </p>
        </div>

        <div className="min-w-0 overflow-x-auto">
          <RunsList runs={runs} loading={loading} error={error} />
        </div>
      </section>

      {totalPages > 1 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-500">
            Page {currentPage} of {totalPages}
          </p>

          <div className="grid grid-cols-2 gap-2 sm:flex">
            <button
              onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}
              disabled={!hasPrev}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:border-blue-300 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>

            <button
              onClick={() => setSkip(skip + PAGE_SIZE)}
              disabled={!hasNext}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:border-blue-300 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
