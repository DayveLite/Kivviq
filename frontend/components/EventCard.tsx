'use client';

import { useState } from 'react';
import type { RunEvent, EventType } from '@/lib/types';
import { formatTime, formatDuration, getEventTypeLabel, formatJSON } from '@/lib/utils';

interface EventCardProps {
  event: RunEvent;
  isLast: boolean;
}

interface EventTypeStyle {
  bgColor: string;
  borderColor: string;
  dotColor: string;
  badgeClass: string;
}

const EVENT_STYLES: Record<EventType, EventTypeStyle> = {
  LLM_CALL: {
    bgColor: 'bg-blue-50',
    borderColor: 'border-blue-200',
    dotColor: 'bg-blue-500',
    badgeClass: 'bg-blue-100 text-blue-700',
  },
  TOOL_CALL: {
    bgColor: 'bg-amber-50',
    borderColor: 'border-amber-200',
    dotColor: 'bg-amber-500',
    badgeClass: 'bg-amber-100 text-amber-700',
  },
  USER_INPUT: {
    bgColor: 'bg-stone-50',
    borderColor: 'border-stone-200',
    dotColor: 'bg-stone-400',
    badgeClass: 'bg-stone-100 text-stone-600',
  },
  OUTPUT: {
    bgColor: 'bg-green-50',
    borderColor: 'border-green-200',
    dotColor: 'bg-green-500',
    badgeClass: 'bg-green-100 text-green-700',
  },
  ERROR: {
    bgColor: 'bg-red-50',
    borderColor: 'border-red-200',
    dotColor: 'bg-red-500',
    badgeClass: 'bg-red-100 text-red-700',
  },
};

export function EventCard({ event, isLast }: EventCardProps) {
  const [expanded, setExpanded] = useState(false);

  const style =
    EVENT_STYLES[event.type as EventType] ?? EVENT_STYLES.USER_INPUT;

  const payload = event.payload as Record<string, unknown> | null;
  const durationMs = payload?.duration_ms as number | undefined;
  const hasPayload =
    payload !== null &&
    payload !== undefined &&
    Object.keys(payload).length > 0;

  return (
    <div className="flex gap-4">
      {/* Timeline dot + connector line */}
      <div className="flex flex-col items-center shrink-0">
        <div
          className={`
            w-3 h-3 rounded-full mt-3.5 ring-2 ring-white shrink-0
            ${style.dotColor}
          `}
        />
        {!isLast && (
          <div className="w-px bg-stone-200 flex-1 mt-1 mb-0" />
        )}
      </div>

      {/* Card */}
      <div
        className={`
          flex-1 mb-4 rounded-lg border overflow-hidden
          ${style.borderColor} ${style.bgColor}
        `}
      >
        {/* Card header */}
        <div className="px-4 pt-3 pb-2 flex items-start justify-between gap-4">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span
              className={`
                text-xs font-medium px-2 py-0.5 rounded font-mono shrink-0
                ${style.badgeClass}
              `}
            >
              {getEventTypeLabel(event.type)}
            </span>
            <span className="text-sm font-medium text-stone-700 truncate">
              {event.name}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {durationMs !== undefined && (
              <span className="text-xs text-stone-400 font-mono">
                {formatDuration(durationMs)}
              </span>
            )}
            <span className="text-xs text-stone-400 font-mono">
              {formatTime(event.timestamp)}
            </span>
          </div>
        </div>

        {/* Event-type-specific summary */}
        {payload && <EventSummary type={event.type} payload={payload} />}

        {/* Expandable full payload */}
        {hasPayload && (
          <div className="border-t border-stone-200/60">
            <button
              onClick={() => setExpanded((prev) => !prev)}
              className="
                w-full px-4 py-2 text-left text-xs text-stone-400
                hover:text-stone-600 hover:bg-white/50 transition-colors
                flex items-center gap-1.5
              "
            >
              <span
                className={`
                  inline-block transition-transform duration-150
                  ${expanded ? 'rotate-90' : 'rotate-0'}
                `}
              >
                ▶
              </span>
              {expanded ? 'Hide payload' : 'View payload'}
            </button>

            {expanded && (
              <div className="px-4 pb-4">
                <pre className="
                  text-xs font-mono text-stone-600 bg-white rounded-md
                  p-3 border border-stone-200 overflow-auto max-h-72
                  whitespace-pre-wrap break-all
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

interface EventSummaryProps {
  type: string;
  payload: Record<string, unknown>;
}

function EventSummary({ type, payload }: EventSummaryProps) {
  if (type === 'LLM_CALL') {
    const model = payload.model as string | undefined;
    const tokensIn = payload.tokens_in as number | undefined;
    const tokensOut = payload.tokens_out as number | undefined;
    const response = payload.response as string | undefined;

    return (
      <div className="px-4 pb-3 space-y-1.5">
        {model && (
          <p className="text-xs text-stone-600">
            <span className="text-stone-400">Model: </span>
            <span className="font-mono font-medium">{model}</span>
          </p>
        )}
        {(tokensIn !== undefined || tokensOut !== undefined) && (
          <p className="text-xs text-stone-600">
            <span className="text-stone-400">Tokens: </span>
            <span className="font-mono">
              {tokensIn ?? '?'} in / {tokensOut ?? '?'} out
            </span>
          </p>
        )}
        {response && (
          <div className="mt-2 text-sm text-stone-700 bg-white/70 rounded-md px-3 py-2 border border-stone-200">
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
      <div className="px-4 pb-3 space-y-1">
        {tool && (
          <p className="text-xs text-stone-600">
            <span className="text-stone-400">Tool: </span>
            <span className="font-mono font-medium">{tool}</span>
          </p>
        )}
        {output !== undefined && (
          <p className="text-xs text-stone-500">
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
      <div className="px-4 pb-3">
        <p className="text-sm text-stone-700">{message}</p>
      </div>
    );
  }

  if (type === 'OUTPUT') {
    const message = payload.message as string | undefined;
    const response = payload.response as string | undefined;
    const text = message ?? response;
    if (!text) return null;
    return (
      <div className="px-4 pb-3">
        <p className="text-sm text-stone-800 font-medium">{text}</p>
      </div>
    );
  }

  if (type === 'ERROR') {
    const message = payload.message as string | undefined;
    const errorType = payload.error_type as string | undefined;
    const error = payload.error as string | undefined;
    const text = message ?? error;

    return (
      <div className="px-4 pb-3 space-y-1">
        {errorType && (
          <p className="text-xs font-mono text-red-500">{errorType}</p>
        )}
        {text && (
          <p className="text-sm text-red-700 font-mono">{text}</p>
        )}
      </div>
    );
  }

  return null;
}