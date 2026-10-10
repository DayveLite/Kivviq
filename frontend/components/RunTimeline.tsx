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
    <div className="space-y-6 rounded-3xl border border-brand-border bg-brand-surface/85 p-6 shadow-panel backdrop-blur-xl">
      <RunHeader run={run} />

      {run.summary && <RunStats summary={run.summary} />}

      <section>
        <h2 className="text-xs font-semibold text-stone-400 uppercase tracking-widest mb-4">
          Timeline
        </h2>

        {run.events.length === 0 ? (
          <div className="text-sm text-stone-400 py-10 text-center">
            No events recorded for this run.
          </div>
        ) : (
          <div>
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
        <div className="rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm font-semibold text-red-700 mb-1">
            Run failed
          </p>
          <p className="text-sm text-red-600 font-mono break-all">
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
    <div className="rounded-3xl border border-brand-border bg-[#0C0D11] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold text-white">
            {run.name}
          </h1>
          <p className="mt-1 truncate font-mono text-xs text-brand-muted">
            {run.id}
          </p>
        </div>
        <StatusBadge status={run.status} />
      </div>

      <div className="mt-5 flex flex-wrap gap-x-8 gap-y-3 text-zinc-300">
        <MetaItem label="Started" value={formatDateTime(run.started_at)} mono />

        {run.ended_at && (
          <MetaItem label="Ended" value={formatDateTime(run.ended_at)} mono />
        )}

        {environment && (
          <MetaItem label="Environment" value={environment} mono />
        )}

        {model && (
          <MetaItem label="Model" value={model} mono />
        )}
      </div>
    </div>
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
    <div>
      <p className="mb-0.5 text-xs uppercase tracking-[0.18em] text-brand-muted">{label}</p>
      <p
        className={`text-sm text-zinc-200 ${mono ? 'font-mono text-xs' : ''}`}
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
    <div className="grid grid-cols-5 gap-3">
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="rounded-2xl border border-brand-border bg-[#121318] p-4 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition hover:border-orange-600/40 hover:bg-[#17191F]"
        >
          <p
            className={`text-lg font-semibold font-mono ${stat.highlight ? 'text-red-300' : 'text-white'
              }`}
          >
            {stat.value}
          </p>
          <p className="mt-0.5 text-xs uppercase tracking-[0.18em] text-brand-muted">{stat.label}</p>
        </div>
      ))}
    </div>
  );
}