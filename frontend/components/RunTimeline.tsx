
'use client';

import type { RunDetail, RunSummary as RunSummaryType } from '@/lib/types';
import { StatusBadge } from './StatusBadge';
import { EventCard } from './EventCard';
import { formatDuration, formatDateTime } from '@/lib/utils';

interface RunTimelineProps {
  run: RunDetail;
}

export function RunTimeline({ run }: RunTimelineProps) {
  return (
    <div className="min-w-0 space-y-6">
      <RunHeader run={run} />

      {run.summary && <RunStats summary={run.summary} />}

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Execution Timeline
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Recorded events in execution order
            </p>
          </div>

          <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
            {run.events.length} events
          </span>
        </div>

        {run.events.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No events recorded
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Events will appear here when this agent run records activity.
            </p>
          </div>
        ) : (
          <div className="min-w-0">
            {run.events.map((event, index) => (
              <EventCard
                key={event.id}
                event={event}
                isLast={index === run.events.length - 1}
              />
            ))}
          </div>
        )}
      </section>

      {run.status === 'error' && run.error_message && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 sm:p-5">
          <p className="mb-1 text-sm font-semibold text-red-700">
            Run failed
          </p>
          <p className="break-all font-mono text-sm text-red-600">
            {run.error_message}
          </p>
        </div>
      )}
    </div>
  );
}

function RunHeader({ run }: { run: RunDetail }) {
  const environment = run.run_metadata?.environment as
    | string
    | undefined;
  const model = run.run_metadata?.model as string | undefined;

  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-blue-600">
            Run Details
          </p>

          <h1 className="break-words text-xl font-bold text-slate-900 sm:text-2xl">
            {run.name}
          </h1>

          <p className="mt-2 break-all font-mono text-xs text-slate-500">
            {run.id}
          </p>
        </div>

        <div className="shrink-0">
          <StatusBadge status={run.status} />
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4 border-t border-slate-100 pt-5 sm:grid-cols-2 lg:grid-cols-4">
        <MetaItem
          label="Started"
          value={formatDateTime(run.started_at)}
          mono
        />

        {run.ended_at && (
          <MetaItem
            label="Ended"
            value={formatDateTime(run.ended_at)}
            mono
          />
        )}

        {environment && (
          <MetaItem label="Environment" value={environment} mono />
        )}

        {model && (
          <MetaItem label="Model" value={model} mono />
        )}
      </div>
    </section>
  );
}

function MetaItem({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <p className="mb-1 text-xs font-medium uppercase tracking-wider text-slate-400">
        {label}
      </p>

      <p
        className={`break-words text-sm text-slate-700 ${mono ? 'font-mono text-xs' : 'font-medium'
          }`}
      >
        {value}
      </p>
    </div>
  );
}

function RunStats({ summary }: { summary: RunSummaryType }) {
  const stats = [
    {
      label: 'Duration',
      value: formatDuration(summary.duration_ms),
    },
    {
      label: 'Events',
      value: String(summary.total_events),
    },
    {
      label: 'LLM Calls',
      value: String(summary.llm_calls),
    },
    {
      label: 'Tool Calls',
      value: String(summary.tool_calls),
    },
    {
      label: 'Errors',
      value: String(summary.errors),
      highlight: summary.errors > 0,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
      {stats.map((stat) => (
        <div
          key={stat.label}
          className={`rounded-xl border p-4 shadow-sm transition-colors ${stat.highlight
              ? 'border-red-200 bg-red-50'
              : 'border-slate-200 bg-white hover:border-blue-200'
            }`}
        >
          <p
            className={`font-mono text-xl font-bold ${stat.highlight ? 'text-red-600' : 'text-slate-900'
              }`}
          >
            {stat.value}
          </p>

          <p className="mt-1 text-xs font-medium uppercase tracking-wider text-slate-500">
            {stat.label}
          </p>
        </div>
      ))}
    </div>
  );
}
