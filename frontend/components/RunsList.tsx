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
      <div className="rounded-3xl border border-brand-border bg-brand-surface/80 p-8 text-center text-sm text-brand-muted shadow-panel">
        Loading runs...
      </div>
    );
  }

  if (error) {
    return (
      <div className="m-4 rounded-3xl border border-red-500/25 bg-red-500/10 p-5 shadow-panel">
        <p className="text-sm font-semibold text-red-300">
          Could not load runs
        </p>
        <p className="mt-1 text-sm text-red-200">{error}</p>
        <p className="mt-2 text-xs text-red-300/70">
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
          <tr className="border-b border-brand-border bg-[#131319]/95">
            {['Agent', 'Status', 'Duration', 'Environment', 'Started'].map(
              (col) => (
                <th
                  key={col}
                  className="
                    px-6 py-3 text-left text-xs font-semibold
                    uppercase tracking-wider text-brand-muted
                  "
                >
                  {col}
                </th>
              )
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-brand-border">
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
      className="cursor-pointer transition duration-200 hover:bg-brand-elevated/80 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
    >
      <td className="px-6 py-4">
        <p className="font-medium text-white">{run.name}</p>
        <p className="mt-0.5 max-w-xs truncate font-mono text-xs text-brand-faint">
          {run.id}
        </p>
      </td>

      <td className="px-6 py-4">
        <StatusBadge status={run.status} size="sm" />
        {run.error_message && (
          <p className="mt-1 max-w-xs truncate text-xs text-red-300">
            {run.error_message}
          </p>
        )}
      </td>

      <td className="px-6 py-4 font-mono text-xs text-zinc-300">
        {formatDuration(duration)}
      </td>

      <td className="px-6 py-4">
        <span className="rounded-md border border-brand-border bg-brand-elevated px-2 py-0.5 font-mono text-xs text-brand-muted">
          {environment}
        </span>
      </td>

      <td className="px-6 py-4 text-xs text-brand-muted">
        {formatDateTime(run.created_at)}
      </td>
    </tr>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-orange-600/25 bg-orange-600/10">
        <span className="font-mono text-xl text-orange-400">R</span>
      </div>

      <h3 className="mb-1 font-semibold text-white">No runs yet</h3>
      <p className="mb-6 max-w-sm text-sm text-brand-muted">
        Instrument your agent with the Kivviq SDK and run it to see traces here.
      </p>

      <div className="w-full max-w-sm rounded-2xl border border-brand-border bg-[#0D0D10] p-5 text-left">
        <p className="mb-3 font-mono text-xs text-brand-muted">
          Quick start
        </p>
        <pre className="font-mono text-xs leading-relaxed text-green-300">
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
