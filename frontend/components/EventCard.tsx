
'use client';

import { useState } from 'react';
import type { RunEvent, EventType } from '@/lib/types';
import {
  formatTime,
  formatDuration,
  getEventTypeLabel,
  formatJSON,
} from '@/lib/utils';

interface EventCardProps {
  event: RunEvent;
  isLast: boolean;
}

const EVENT_STYLES: Record<
  EventType,
  {
    bg: string;
    border: string;
    dot: string;
    badge: string;
  }
> = {
  LLM_CALL: {
    bg: 'bg-blue-50',
    border: 'border-blue-200',
    dot: 'bg-blue-500',
    badge: 'bg-blue-100 text-blue-700',
  },
  TOOL_CALL: {
    bg: 'bg-amber-50',
    border: 'border-amber-200',
    dot: 'bg-amber-500',
    badge: 'bg-amber-100 text-amber-700',
  },
  USER_INPUT: {
    bg: 'bg-slate-50',
    border: 'border-slate-200',
    dot: 'bg-slate-400',
    badge: 'bg-slate-100 text-slate-600',
  },
  OUTPUT: {
    bg: 'bg-emerald-50',
    border: 'border-emerald-200',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-100 text-emerald-700',
  },
  ERROR: {
    bg: 'bg-red-50',
    border: 'border-red-200',
    dot: 'bg-red-500',
    badge: 'bg-red-100 text-red-700',
  },
};

export function EventCard({ event, isLast }: EventCardProps) {
  const [expanded, setExpanded] = useState(false);

  const style =
    EVENT_STYLES[event.type as EventType] ?? EVENT_STYLES.USER_INPUT;

  const payload = event.payload as Record<string, unknown> | null;
  const durationMs = payload?.duration_ms as number | undefined;
  const hasPayload = payload && Object.keys(payload).length > 0;

  return (
    <div className="flex min-w-0 gap-3 sm:gap-4">
      <div className="flex shrink-0 flex-col items-center">
        <div
          className={`mt-3.5 h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white ${style.dot}`}
        />
        {!isLast && (
          <div className="mt-1 w-px flex-1 bg-slate-200" />
        )}
      </div>

      <div
        className={`mb-4 min-w-0 flex-1 overflow-hidden rounded-xl border ${style.border} ${style.bg}`}
      >
        <div className="flex flex-col gap-2 px-3 pb-2 pt-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${style.badge}`}
            >
              {getEventTypeLabel(event.type)}
            </span>

            <span className="min-w-0 break-words text-sm font-medium text-slate-700">
              {event.name}
            </span>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1">
            {durationMs !== undefined && (
              <span className="font-mono text-xs text-slate-500">
                {formatDuration(durationMs)}
              </span>
            )}

            <span className="font-mono text-xs text-slate-500">
              {formatTime(event.timestamp)}
            </span>
          </div>
        </div>

        {payload && (
          <EventSummary type={event.type} payload={payload} />
        )}

        {hasPayload && (
          <div className="border-t border-slate-200/70">
            <button
              type="button"
              onClick={() => setExpanded((previous) => !previous)}
              aria-expanded={expanded}
              className="
                flex w-full items-center gap-2 px-4 py-2 text-left
                text-xs font-medium text-slate-500 transition-colors
                hover:bg-white/60 hover:text-blue-700
              "
            >
              <span
                className={`inline-block text-[10px] transition-transform duration-150 ${
                  expanded ? 'rotate-90' : ''
                }`}
                aria-hidden="true"
              >
                ▶
              </span>

              {expanded ? 'Hide payload' : 'View payload'}
            </button>

            {expanded && (
              <div className="px-3 pb-3 sm:px-4 sm:pb-4">
                <pre className="
                  max-h-64 overflow-auto whitespace-pre-wrap break-all
                  rounded-lg border border-slate-200 bg-white p-3
                  font-mono text-xs text-slate-700
                ">
                  {formatJSON(payload)}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function EventSummary({
  type,
  payload,
}: {
  type: string;
  payload: Record<string, unknown>;
}) {
  if (type === 'LLM_CALL') {
    const model = payload.model as string | undefined;
    const tokensIn = payload.tokens_in as number | undefined;
    const tokensOut = payload.tokens_out as number | undefined;
    const response = payload.response as string | undefined;

    return (
      <div className="space-y-1.5 px-3 pb-3 sm:px-4">
        {model && (
          <p className="text-xs text-slate-600">
            <span className="text-slate-400">Model: </span>
            <span className="font-mono font-medium">{model}</span>
          </p>
        )}

        {(tokensIn !== undefined || tokensOut !== undefined) && (
          <p className="text-xs text-slate-600">
            <span className="text-slate-400">Tokens: </span>
            <span className="font-mono">
              {tokensIn ?? '?'} in / {tokensOut ?? '?'} out
            </span>
          </p>
        )}

        {response && (
          <div className="mt-2 break-words rounded-lg border border-slate-200 bg-white/80 px-3 py-2 text-sm text-slate-700">
            {response}
          </div>
        )}
      </div>
    );
  }

  if (type === 'TOOL_CALL') {
    const tool = payload.tool as string | undefined;
    const output = payload.output as unknown;

    return (
      <div className="space-y-1 px-3 pb-3 sm:px-4">
        {tool && (
          <p className="text-xs text-slate-600">
            <span className="text-slate-400">Tool: </span>
            <span className="font-mono font-medium">{tool}</span>
          </p>
        )}

        {output !== undefined && (
          <p className="break-words text-xs text-slate-600">
            {typeof output === 'string'
              ? output
              : JSON.stringify(output)}
          </p>
        )}
      </div>
    );
  }

  if (type === 'USER_INPUT') {
    const message = payload.message as string | undefined;

    if (!message) return null;

    return (
      <div className="px-3 pb-3 sm:px-4">
        <p className="break-words text-sm text-slate-700">{message}</p>
      </div>
    );
  }

  if (type === 'OUTPUT') {
    const text = (payload.message ?? payload.response) as
      | string
      | undefined;

    if (!text) return null;

    return (
      <div className="px-3 pb-3 sm:px-4">
        <p className="break-words text-sm font-medium text-slate-800">
          {text}
        </p>
      </div>
    );
  }

  if (type === 'ERROR') {
    const errorType = payload.error_type as string | undefined;
    const message = (payload.message ?? payload.error) as
      | string
      | undefined;

    return (
      <div className="space-y-1 px-3 pb-3 sm:px-4">
        {errorType && (
          <p className="font-mono text-xs text-red-600">{errorType}</p>
        )}

        {message && (
          <p className="break-words font-mono text-sm text-red-700">
            {message}
          </p>
        )}
      </div>
    );
  }

  return null;
}
