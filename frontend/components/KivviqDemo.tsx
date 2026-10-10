'use client'

import { useState, useEffect } from 'react'

const CODE_LINES = [
  { text: 'from kivviq import Kivviq', color: '#93C5FD' },
  { text: '', color: '' },
  { text: 'kivviq = Kivviq(api_key="kvq_...")', color: '#E2E8F0' },
  { text: '', color: '' },
  { text: '@kivviq.trace', color: '#FCD34D' },
  { text: 'def search_agent(query):', color: '#7DD3FC' },
  { text: '    # your agent code', color: '#475569' },
  { text: '    ...', color: '#475569' },
  { text: '', color: '' },
  { text: 'search_agent("find flights")', color: '#E2E8F0' },
]

const EVENTS = [
  { type: 'USER_INPUT', name: 'user_question', time: '10:00:01', dot: '#64748B', bg: '#F8FAFC', border: '#E2E8F0', label: '#475569' },
  { type: 'LLM_CALL',   name: 'openai/gpt-4',  time: '10:00:02', dur: '2.3s', dot: '#3B82F6', bg: '#EFF6FF', border: '#BFDBFE', label: '#2563EB' },
  { type: 'TOOL_CALL',  name: 'search_flights', time: '10:00:04', dur: '0.8s', dot: '#8B5CF6', bg: '#F5F3FF', border: '#DDD6FE', label: '#7C3AED' },
  { type: 'OUTPUT',     name: 'agent_response', time: '10:00:05', dot: '#10B981', bg: '#ECFDF5', border: '#A7F3D0', label: '#059669' },
]

type Phase = 'code' | 'running' | 'timeline' | 'done'

export function KivviqDemo() {
  const [phase, setPhase]           = useState<Phase>('code')
  const [visibleLines, setLines]    = useState(0)
  const [visibleEvents, setEvents]  = useState(0)
  const [cycle, setCycle]           = useState(0)

  useEffect(() => {
    const t: ReturnType<typeof setTimeout>[] = []
    setPhase('code'); setLines(0); setEvents(0)

    CODE_LINES.forEach((_, i) => {
      t.push(setTimeout(() => setLines(i + 1), 140 * i))
    })

    const base = 140 * CODE_LINES.length
    t.push(setTimeout(() => setPhase('running'),  base + 300))
    t.push(setTimeout(() => setPhase('timeline'), base + 1200))

    EVENTS.forEach((_, i) => {
      t.push(setTimeout(() => setEvents(i + 1), base + 1200 + 380 * i))
    })

    t.push(setTimeout(() => setPhase('done'),    base + 1200 + 380 * EVENTS.length + 300))
    t.push(setTimeout(() => setCycle(c => c + 1), base + 1200 + 380 * EVENTS.length + 2800))

    return () => t.forEach(clearTimeout)
  }, [cycle])

  return (
    <div className="w-full max-w-sm mx-auto select-none">
      <div className="rounded-xl overflow-hidden shadow-2xl border border-white/10">
        {/* Title bar */}
        <div className="bg-[#1E293B] px-4 py-3 flex items-center gap-2 border-b border-white/5">
          <div className="w-2.5 h-2.5 rounded-full bg-[#FF5F57]" />
          <div className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E]" />
          <div className="w-2.5 h-2.5 rounded-full bg-[#28C840]" />
          <span className="ml-2 text-[10px] text-white/25 font-mono">agent.py</span>
        </div>

        {/* Code phase */}
        {(phase === 'code' || phase === 'running') && (
          <div className="bg-[#0F172A] p-5 min-h-[272px]">
            <div className="font-mono text-[12px] leading-[1.85]">
              {CODE_LINES.slice(0, visibleLines).map((line, i) => (
                <div key={i} style={{ color: line.color || 'transparent' }}>
                  {line.text || '\u00A0'}
                </div>
              ))}
              {visibleLines < CODE_LINES.length && (
                <span className="inline-block w-[2px] h-[14px] bg-blue-400 animate-blink" />
              )}
            </div>
            {phase === 'running' && (
              <div className="mt-4 pt-4 border-t border-white/5 flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse-soft" />
                <span className="text-[11px] text-white/30 font-mono">Running search_agent...</span>
              </div>
            )}
          </div>
        )}

        {/* Timeline phase */}
        {(phase === 'timeline' || phase === 'done') && (
          <div className="bg-white min-h-[272px] p-4">
            <div className="flex items-center justify-between mb-4">
              <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">
                Timeline
              </span>
              {phase === 'done' && (
                <span className="text-[10px] font-mono text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 animate-fade-in">
                  ✓ 2.4s
                </span>
              )}
            </div>
            <div className="space-y-2">
              {EVENTS.slice(0, visibleEvents).map((ev, i) => (
                <div key={i} className="flex items-center gap-2.5 animate-event">
                  <div className="w-2 h-2 rounded-full shrink-0" style={{ background: ev.dot }} />
                  <div
                    className="flex-1 flex items-center justify-between rounded-lg px-3 py-1.5 border"
                    style={{ background: ev.bg, borderColor: ev.border }}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-semibold font-mono" style={{ color: ev.label }}>
                        {ev.type.replace('_', ' ')}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">{ev.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-300 font-mono">
                      {(ev as any).dur && <span>{(ev as any).dur}</span>}
                      <span>{ev.time}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      <p className="text-center text-[11px] text-white/25 mt-4 font-mono tracking-wide">
        every call · every token · every step
      </p>
    </div>
  )
}