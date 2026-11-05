
'use client';

import { useRouter } from 'next/navigation';
import type { Run } from '@/lib/types';
import { StatusBadge } from './StatusBadge';
import {
  formatDuration,
  formatDateTime,
  calcDurationMs,
} from '@/lib/utils';

interface RunsListProps {
  runs: Run[];
  loading: boolean;
  error: string | null;
}

export function RunsList({ runs, loading, error }: RunsListProps) {
  if (loading) {
    return (
      <div className="p-10 text-center text-sm text-slate-500">
        <div className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-slate-200 border-t-blue-600" />
        Loading runs...
      </div>
    );
  }

  if (error) {
    return (
      <div className="m-4 rounded-xl border border-red-200 bg-red-50 p-5">
        <p className="text-sm font-semibold text-red-700">
          Could not load runs
        </p>
        <p className="mt-1 text-sm text-red-600">{error}</p>
        <p className="mt-2 text-xs text-red-500">
          Check your connection to the Kivviq backend.
        </p>
      </div>
    );
  }

  if (runs.length === 0) {
    return <EmptyState />;
  }

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-slate-100 bg-slate-50">
            {['Agent', 'Status', 'Duration', 'Environment', 'Started'].map(
              (col) => (
                <th
                  key={col}
                  className="px-5 py-4 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 sm:px-6"
                >
                  {col}
                </th>
              )
            )}
          </tr>
        </thead>

        <tbody className="divide-y divide-slate-100">
          {runs.map((run) => (
            <RunRow key={run.id} run={run} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RunRow({ run }: { run: Run }) {
  const router = useRouter();
  const duration = calcDurationMs(run.started_at, run.ended_at);
  const environment =
    (run.run_metadata?.environment as string | undefined) ?? '-';

  return (
    <tr
      onClick={() => router.push(`/runs/${run.id}`)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          router.push(`/runs/${run.id}`);
        }
      }}
      tabIndex={0}
      role="link"
      aria-label={`View run ${run.name}`}
      className="cursor-pointer transition-colors hover:bg-blue-50/50 focus:bg-blue-50 focus:outline-none"
    >
      <td className="px-5 py-4 sm:px-6">
        <p className="font-semibold text-slate-800">{run.name}</p>
        <p className="mt-1 max-w-xs truncate font-mono text-[11px] text-slate-400">
          {run.id}
        </p>
      </td>

      <td className="px-5 py-4 sm:px-6">
        <StatusBadge status={run.status} size="sm" />
        {run.error_message && (
          <p className="mt-1 max-w-xs truncate text-xs text-red-600">
            {run.error_message}
          </p>
        )}
      </td>

      <td className="whitespace-nowrap px-5 py-4 font-mono text-xs text-slate-600 sm:px-6">
        {formatDuration(duration)}
      </td>

      <td className="px-5 py-4 sm:px-6">
        <span className="inline-flex rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-xs text-slate-600">
          {environment}
        </span>
      </td>

      <td className="whitespace-nowrap px-5 py-4 text-xs text-slate-500 sm:px-6">
        {formatDateTime(run.created_at)}
      </td>
    </tr>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-blue-100 bg-blue-50">
        <span className="text-xl font-bold text-blue-600">R</span>
      </div>

      <h3 className="mb-1 font-semibold text-slate-900">No runs yet</h3>
      <p className="mb-6 max-w-sm text-sm leading-6 text-slate-500">
        Instrument your agent with the Kivviq SDK and run it to see traces here.
      </p>

      <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-slate-50 p-5 text-left">
        <p className="mb-3 font-mono text-xs font-medium text-slate-500">
          Quick start
        </p>
        <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-slate-700">
{`from kivviq import Kivviq

kivviq = Kivviq(api_key="your-key")

@kivviq.trace
def my_agent():
    # your agent code
    ...

my_agent()`}
        </pre>
      </div>
    </div>
  );
}
