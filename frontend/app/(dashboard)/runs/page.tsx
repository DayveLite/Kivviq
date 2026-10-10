'use client';

import { useState } from 'react';
import { useRuns } from '@/hooks/useRuns';
import { RunsList } from '@/components/RunsList';
import { RequireAuth } from '@/components/RequireAuth';

const PAGE_SIZE = 50;

function RunsPageContent() {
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
    <div className="p-6 lg:p-8">
      {/* Page header */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Runs
          </h1>
          {!loading && (
            <p className="mt-1 text-sm text-brand-muted">
              {total === 0
                ? 'No runs yet'
                : `${total} ${total === 1 ? 'run' : 'runs'}`}
            </p>
          )}
        </div>

        <button
          onClick={refresh}
          className="
            rounded-xl border border-brand-border bg-brand-elevated/70 px-3 py-1.5
            text-sm text-brand-muted transition duration-200
            hover:border-orange-600/50 hover:text-white
          "
        >
          Refresh
        </button>
      </div>

      {/* Table */}
      <div className="surface-panel overflow-hidden rounded-2xl">
        <RunsList runs={runs} loading={loading} error={error} />
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between mt-4">
          <p className="text-sm text-brand-muted">
            Page {currentPage} of {totalPages}
          </p>

          <div className="flex gap-2">
            <button
              onClick={() => setSkip(Math.max(0, skip - PAGE_SIZE))}
              disabled={!hasPrev}
              className="
                rounded-xl border border-brand-border px-3 py-1.5 text-sm
                text-brand-muted hover:border-orange-600/50 hover:text-white
                disabled:opacity-40 disabled:cursor-not-allowed
                transition duration-200
              "
            >
              Previous
            </button>
            <button
              onClick={() => setSkip(skip + PAGE_SIZE)}
              disabled={!hasNext}
              className="
                rounded-xl border border-brand-border px-3 py-1.5 text-sm
                text-brand-muted hover:border-orange-600/50 hover:text-white
                disabled:opacity-40 disabled:cursor-not-allowed
                transition duration-200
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

export default function RunsPage() {
  return (
    <RequireAuth>
      <RunsPageContent />
    </RequireAuth>
  );
}
