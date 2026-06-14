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
      <div className="flex items-center justify-center py-16 text-sm text-stone-400">
        Loading runs...
      </div>
    );
  }

  if (error) {
    return (
      <div className="m-4 rounded-lg border border-red-200 bg-red-50 p-4">
        <p className="text-sm font-semibold text-red-700">
          Could not load runs
        </p>
        <p className="text-sm text-red-600 mt-1">{error}</p>
        <p className="text-xs text-red-400 mt-2">
          Make sure the backend is running on port 8000.
        </p>
      </div>
    );
  }

  if (runs.length === 0) {
    return <EmptyState />;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-stone-200 bg-stone-50">
            {['Agent', 'Status', 'Duration', 'Environment', 'Started'].map(
              (col) => (
                <th
                  key={col}
                  className="
                    px-6 py-3 text-left text-xs font-semibold
                    text-stone-500 uppercase tracking-wider
                  "
                >
                  {col}
                </th>
              )
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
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
    (run.run_metadata?.environment as string | undefined) ?? '—';

  return (
    <tr
      onClick={() => router.push(`/runs/${run.id}`)}
      className="hover:bg-stone-50 cursor-pointer transition-colors"
    >
      {/* Agent name + ID */}
      <td className="px-6 py-4">
        <p className="font-medium text-stone-900">{run.name}</p>
        <p className="text-xs text-stone-400 font-mono mt-0.5 truncate max-w-xs">
          {run.id}
        </p>
      </td>

      {/* Status */}
      <td className="px-6 py-4">
        <StatusBadge status={run.status} size="sm" />
        {run.error_message && (
          <p className="text-xs text-red-500 mt-1 max-w-xs truncate">
            {run.error_message}
          </p>
        )}
      </td>

      {/* Duration */}
      <td className="px-6 py-4 text-stone-600 font-mono text-xs">
        {formatDuration(duration)}
      </td>

      {/* Environment */}
      <td className="px-6 py-4">
        <span className="text-xs font-mono bg-stone-100 text-stone-500 px-2 py-0.5 rounded">
          {environment}
        </span>
      </td>

      {/* Started */}
      <td className="px-6 py-4 text-stone-500 text-xs">
        {formatDateTime(run.created_at)}
      </td>
    </tr>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-6 text-center">
      <div className="w-12 h-12 rounded-full bg-orange-50 flex items-center justify-center mb-4">
        <span className="text-orange-400 text-xl">↳</span>
      </div>

      <h3 className="text-stone-800 font-semibold mb-1">No runs yet</h3>
      <p className="text-stone-500 text-sm max-w-sm mb-6">
        Instrument your agent with the Kivviq SDK and run it to see
        traces here.
      </p>

      <div className="bg-stone-900 rounded-lg p-5 text-left max-w-sm w-full">
        <p className="text-stone-400 text-xs mb-3 font-mono">
          Quick start
        </p>
        <pre className="text-green-400 text-xs font-mono leading-relaxed">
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