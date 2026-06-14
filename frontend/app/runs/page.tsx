'use client';

import { useState } from 'react';
import { useRuns } from '@/hooks/useRuns';
import { RunsList } from '@/components/RunsList';

const PAGE_SIZE = 50;

export default function RunsPage() {
  const [skip, setSkip] = useState(0);
  const { runs, total, loading, error, refresh } = useRuns(
    skip,
    PAGE_SIZE
  );

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const currentPage = Math.floor(skip / PAGE_SIZE) + 1;
  const hasPrev = skip > 0;
  const hasNext = skip + PAGE_SIZE < total;

  return (
    <div className="p-6">
      {/* Page header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-stone-900">
            Runs
          </h1>
          {!loading && (
            <p className="text-sm text-stone-400 mt-0.5">
              {total === 0
                ? 'No runs yet'
                : `${total} ${total === 1 ? 'run' : 'runs'}`}
            </p>
          )}
        </div>

        <button
          onClick={refresh}
          className="
            text-sm text-stone-500 hover:text-stone-700
            px-3 py-1.5 rounded-md border border-stone-200
            hover:border-stone-300 transition-colors
          "
        >
          Refresh
        </button>
      </div>

      {/* Table */}
      <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
        <RunsList runs={runs} loading={loading} error={error} />
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4">
          <p className="text-sm text-stone-400">
            Page {currentPage} of {totalPages}
          </p>

          <div className="flex gap-2">
            <button
              onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}
              disabled={!hasPrev}
              className="
                px-3 py-1.5 text-sm border border-stone-200 rounded-md
                text-stone-600 hover:border-stone-300
                disabled:opacity-40 disabled:cursor-not-allowed
                transition-colors
              "
            >
              Previous
            </button>
            <button
              onClick={() => setSkip(skip + PAGE_SIZE)}
              disabled={!hasNext}
              className="
                px-3 py-1.5 text-sm border border-stone-200 rounded-md
                text-stone-600 hover:border-stone-300
                disabled:opacity-40 disabled:cursor-not-allowed
                transition-colors
              "
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}