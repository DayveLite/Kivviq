'use client'

import { useState } from 'react'
import type { RunEvent, EventType } from '@/lib/types'
import { formatTime, formatDuration, getEventTypeLabel, formatJSON } from '@/lib/utils'

interface EventCardProps {
  event: RunEvent
  isLast: boolean
}

const EVENT_STYLES: Record<EventType, {
  bg: string; border: string; dot: string; badge: string
}> = {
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
}

export function EventCard({ event, isLast }: EventCardProps) {
  const [expanded, setExpanded] = useState(false)
  const style = EVENT_STYLES[event.type as EventType] ?? EVENT_STYLES.USER_INPUT
  const payload = event.payload as Record<string, unknown> | null
  const durationMs = payload?.duration_ms as number | undefined
  const hasPayload = payload && Object.keys(payload).length > 0

  return (
    <div className="flex gap-4">
      <div className="flex flex-col items-center shrink-0">
        <div className={`w-2.5 h-2.5 rounded-full mt-3.5 ring-2 ring-white shrink-0 ${style.dot}`} />
        {!isLast && <div className="w-px bg-slate-200 flex-1 mt-1" />}
      </div>

      <div className={`flex-1 mb-4 rounded-lg border overflow-hidden ${style.border} ${style.bg}`}>
        <div className="px-4 pt-3 pb-2 flex items-start justify-between gap-4">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded font-mono shrink-0 ${style.badge}`}>
              {getEventTypeLabel(event.type)}
            </span>
            <span className="text-sm font-medium text-slate-700 truncate">
              {event.name}
            </span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {durationMs !== undefined && (
              <span className="text-xs text-slate-400 font-mono">
                {formatDuration(durationMs)}
              </span>
            )}
            <span className="text-xs text-slate-400 font-mono">
              {formatTime(event.timestamp)}
            </span>
          </div>
        </div>

        {payload && <EventSummary type={event.type} payload={payload} />}

        {hasPayload && (
          <div className="border-t border-slate-200/60">
            <button
              onClick={() => setExpanded(p => !p)}
              className="w-full px-4 py-2 text-left text-xs text-slate-400 hover:text-slate-600 hover:bg-white/40 transition-colors flex items-center gap-1.5"
            >
              <span className={`inline-block transition-transform duration-150 ${expanded ? 'rotate-90' : ''}`}>
                ▶
              </span>
              {expanded ? 'Hide payload' : 'View payload'}
            </button>
            {expanded && (
              <div className="px-4 pb-4">
                <pre className="text-xs font-mono text-slate-600 bg-white rounded-md p-3 border border-slate-200 overflow-auto max-h-64 whitespace-pre-wrap break-all">
                  {formatJSON(payload)}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function EventSummary({ type, payload }: { type: string; payload: Record<string, unknown> }) {
  if (type === 'LLM_CALL') {
    const model    = payload.model as string | undefined
    const tokensIn  = payload.tokens_in as number | undefined
    const tokensOut = payload.tokens_out as number | undefined
    const response  = payload.response as string | undefined
    return (
      <div className="px-4 pb-3 space-y-1.5">
        {model && (
          <p className="text-xs text-slate-600">
            <span className="text-slate-400">Model: </span>
            <span className="font-mono font-medium">{model}</span>
          </p>
        )}
        {(tokensIn !== undefined || tokensOut !== undefined) && (
          <p className="text-xs text-slate-600">
            <span className="text-slate-400">Tokens: </span>
            <span className="font-mono">{tokensIn ?? '?'} in / {tokensOut ?? '?'} out</span>
          </p>
        )}
        {response && (
          <div className="mt-2 text-sm text-slate-700 bg-white/70 rounded-md px-3 py-2 border border-slate-200">
            {response}
          </div>
        )}
      </div>
    )
  }

  if (type === 'TOOL_CALL') {
    const tool   = payload.tool as string | undefined
    const output = payload.output as unknown
    return (
      <div className="px-4 pb-3 space-y-1">
        {tool && (
          <p className="text-xs text-slate-600">
            <span className="text-slate-400">Tool: </span>
            <span className="font-mono font-medium">{tool}</span>
          </p>
        )}
        {output !== undefined && (
          <p className="text-xs text-slate-500">
            {typeof output === 'string' ? output : JSON.stringify(output)}
          </p>
        )}
      </div>
    )
  }

  if (type === 'USER_INPUT') {
    const message = payload.message as string | undefined
    if (!message) return null
    return <div className="px-4 pb-3"><p className="text-sm text-slate-700">{message}</p></div>
  }

  if (type === 'OUTPUT') {
    const text = (payload.message ?? payload.response) as string | undefined
    if (!text) return null
    return <div className="px-4 pb-3"><p className="text-sm text-slate-800 font-medium">{text}</p></div>
  }

  if (type === 'ERROR') {
    const errorType = payload.error_type as string | undefined
    const message   = (payload.message ?? payload.error) as string | undefined
    return (
      <div className="px-4 pb-3 space-y-1">
        {errorType && <p className="text-xs font-mono text-red-500">{errorType}</p>}
        {message   && <p className="text-sm text-red-700 font-mono">{message}</p>}
      </div>
    )
  }

  return null
}