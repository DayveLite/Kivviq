'use client'

import { useState } from 'react'
import Link from 'next/link'
import { LandingNav } from '@/components/LandingNav'

// ── Small reusable pieces ─────────────────────────────

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
    return (
        <div className="flex gap-5 mb-10">
            <div className="flex flex-col items-center shrink-0">
                <div className="w-8 h-8 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {n}
                </div>
                <div className="w-px flex-1 bg-slate-200 mt-2" />
            </div>
            <div className="flex-1 pb-10">
                <h3 className="text-base font-semibold text-slate-900 mb-3 mt-1">{title}</h3>
                {children}
            </div>
        </div>
    )
}

function Code({ code, filename, language = 'python' }: {
    code: string; filename?: string; language?: string
}) {
    const [copied, setCopied] = useState(false)

    function copy() {
        navigator.clipboard.writeText(code)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
    }

    return (
        <div className="code-block my-4 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-white/5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <div className="flex gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-full bg-[#FF5F57]" />
                        <div className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E]" />
                        <div className="w-2.5 h-2.5 rounded-full bg-[#28C840]" />
                    </div>
                    {filename && (
                        <span className="text-[10px] text-white/25 font-mono ml-1">{filename}</span>
                    )}
                </div>
                <button
                    onClick={copy}
                    className="text-[10px] text-white/20 hover:text-white/50 transition-colors font-mono"
                >
                    {copied ? '✓ Copied' : 'Copy'}
                </button>
            </div>
            <pre className="p-5 text-[12.5px] leading-[1.85] overflow-auto">
                <code className="text-[#E2E8F0]">{code}</code>
            </pre>
        </div>
    )
}

function Callout({ type, children }: { type: 'info' | 'warning' | 'tip'; children: React.ReactNode }) {
    const styles = {
        info: 'bg-blue-50 border-blue-200 text-blue-900',
        warning: 'bg-amber-50 border-amber-200 text-amber-900',
        tip: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    }
    const icons = { info: 'ℹ', warning: '⚠', tip: '✓' }

    return (
        <div className={`border rounded-lg px-4 py-3 my-4 text-sm leading-relaxed flex gap-3 ${styles[type]}`}>
            <span className="shrink-0 font-bold">{icons[type]}</span>
            <span>{children}</span>
        </div>
    )
}

function ApiRow({ method, path, desc }: { method: string; path: string; desc: string }) {
    const colors: Record<string, string> = {
        GET: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        POST: 'bg-blue-50 text-blue-700 border-blue-200',
        PATCH: 'bg-amber-50 text-amber-700 border-amber-200',
        DELETE: 'bg-red-50 text-red-700 border-red-200',
    }
    return (
        <div className="flex items-start gap-3 py-3 border-b border-slate-100 last:border-0">
            <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border shrink-0 mt-0.5 ${colors[method]}`}>
                {method}
            </span>
            <code className="text-sm font-mono text-slate-700 shrink-0">{path}</code>
            <span className="text-sm text-slate-500">{desc}</span>
        </div>
    )
}

// ── Sidebar nav ───────────────────────────────────────

const NAV_SECTIONS = [
    {
        title: 'Getting Started',
        items: [
            { id: 'overview', label: 'Overview' },
            { id: 'install', label: 'Installation' },
            { id: 'first-trace', label: 'Your first trace' },
            { id: 'dashboard', label: 'The dashboard' },
        ],
    },
    {
        title: 'Core Concepts',
        items: [
            { id: 'runs', label: 'Runs' },
            { id: 'events', label: 'Events' },
            { id: 'api-key', label: 'API keys' },
        ],
    },
    {
        title: 'SDK Reference',
        items: [
            { id: 'sdk-client', label: 'Kivviq client' },
            { id: 'trace-dec', label: '@trace decorator' },
            { id: 'manual', label: 'Manual logging' },
            { id: 'openai-hook', label: 'OpenAI hook' },
            { id: 'event-types', label: 'Event types' },
        ],
    },
    {
        title: 'Configuration',
        items: [
            { id: 'env-vars', label: 'Environment variables' },
            { id: 'backend-url', label: 'Backend URL' },
        ],
    },
    {
        title: 'API Reference',
        items: [
            { id: 'api-auth', label: 'Authentication' },
            { id: 'api-runs', label: 'Runs endpoints' },
            { id: 'api-events', label: 'Events endpoint' },
        ],
    },
    {
        title: 'Troubleshooting',
        items: [
            { id: 'faq', label: 'FAQ' },
        ],
    },
]

function Sidebar({ active }: { active: string }) {
    return (
        <aside className="w-56 shrink-0">
            <div className="sticky top-24 space-y-6">
                {NAV_SECTIONS.map((section) => (
                    <div key={section.title}>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">
                            {section.title}
                        </p>
                        <ul className="space-y-0.5">
                            {section.items.map((item) => (
                                <li key={item.id}>
                                    <a
                                        href={`#${item.id}`}
                                        className={`
                      block text-sm px-3 py-1.5 rounded-md transition-colors
                      ${active === item.id
                                                ? 'bg-blue-50 text-blue-700 font-medium'
                                                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-50'
                                            }
                    `}
                                    >
                                        {item.label}
                                    </a>
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}
            </div>
        </aside>
    )
}

// ── Main page ─────────────────────────────────────────

export default function InstructionsPage() {
    const [active] = useState('overview')

    return (
        <div className="bg-white min-h-screen">
            <LandingNav />

            <div className="max-w-6xl mx-auto px-6 pt-24 pb-24">
                <div className="flex gap-14">
                    <Sidebar active={active} />

                    <main className="flex-1 min-w-0">

                        {/* ── Overview ───────────────────────── */}
                        <section id="overview" className="mb-16">
                            <div className="mb-2">
                                <span className="text-xs font-mono text-blue-500 uppercase tracking-widest">
                                    Getting Started
                                </span>
                            </div>
                            <h1 className="text-3xl font-bold text-slate-900 tracking-tight mb-4">
                                Kivviq Developer Guide
                            </h1>
                            <p className="text-slate-500 leading-relaxed mb-6">
                                Kivviq gives you full visibility into what happens inside your AI agents.
                                This guide walks you from installation through to understanding the
                                dashboard, with reference material for every SDK method and API endpoint.
                            </p>

                            {/* Quick nav cards */}
                            <div className="grid sm:grid-cols-3 gap-3 not-prose">
                                {[
                                    { href: '#install', title: 'Installation', desc: 'pip install and setup' },
                                    { href: '#first-trace', title: 'First trace', desc: 'Run your first traced agent' },
                                    { href: '#sdk-client', title: 'SDK Reference', desc: 'Full API documentation' },
                                ].map((card) => (
                                    <a
                                        key={card.href}
                                        href={card.href}
                                        className="border border-slate-200 rounded-xl p-4 hover:border-blue-200 hover:bg-blue-50/30 transition-colors group block"
                                    >
                                        <p className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 transition-colors mb-1">
                                            {card.title} →
                                        </p>
                                        <p className="text-xs text-slate-400">{card.desc}</p>
                                    </a>
                                ))}
                            </div>
                        </section>

                        {/* ── Installation ───────────────────── */}
                        <section id="install" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                Installation
                            </h2>
                            <p className="text-sm text-slate-500 mb-4 mt-3">
                                Python 3.9 or higher is required. Kivviq works with any AI framework —
                                LangChain, CrewAI, plain OpenAI, PydanticAI, or nothing at all.
                            </p>

                            <Code filename="terminal" code={`pip install kivviq`} />

                            <p className="text-sm text-slate-500 mb-2 mt-4">
                                If you are using OpenAI, install the OpenAI extras to enable auto-instrumentation:
                            </p>
                            <Code filename="terminal" code={`pip install "kivviq[openai]"`} />

                            <Callout type="info">
                                Kivviq never affects your agent logic. If the backend is unreachable,
                                your code runs exactly as if Kivviq was not there.
                            </Callout>
                        </section>

                        {/* ── First trace ────────────────────── */}
                        <section id="first-trace" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                Your first trace
                            </h2>
                            <p className="text-sm text-slate-500 mb-4 mt-3">
                                From zero to a full execution timeline in four steps.
                            </p>

                            <div className="mt-6">
                                <Step n={1} title="Get your API key">
                                    <p className="text-sm text-slate-500 mb-3">
                                        Sign up at{' '}
                                        <Link href="/register" className="text-blue-600 hover:underline">
                                            kivviq.com/register
                                        </Link>
                                        . A default API key is created for you automatically.
                                        Copy it from the dashboard — it starts with{' '}
                                        <code className="text-xs font-mono bg-slate-100 px-1.5 py-0.5 rounded text-slate-700">
                                            kvq_
                                        </code>.
                                    </p>
                                    <Callout type="tip">
                                        Store your API key in an environment variable.
                                        Never commit it to version control.
                                    </Callout>
                                </Step>

                                <Step n={2} title="Initialize Kivviq">
                                    <Code
                                        filename="agent.py"
                                        code={`import os
from kivviq import Kivviq

kivviq = Kivviq(
    api_key=os.getenv("KIVVIQ_API_KEY"),
    backend_url="https://your-api.up.railway.app"  # or localhost:8000
)`}
                                    />
                                </Step>

                                <Step n={3} title="Add the decorator">
                                    <Code
                                        filename="agent.py"
                                        code={`from openai import OpenAI

client = OpenAI()

@kivviq.trace
def my_agent(question: str) -> str:
    # Your existing code — nothing changes here
    response = client.chat.completions.create(
        model="gpt-4",
        messages=[{"role": "user", "content": question}]
    )
    return response.choices[0].message.content

# Run it normally
result = my_agent("What is the capital of France?")`}
                                    />
                                    <p className="text-sm text-slate-500 mt-3">
                                        The decorator automatically captures the OpenAI call —
                                        model name, token counts, latency, input messages, and the response.
                                    </p>
                                </Step>

                                <Step n={4} title="Open the dashboard">
                                    <p className="text-sm text-slate-500 mb-3">
                                        Run your agent. Then open the Kivviq dashboard. You should see
                                        the run appear within a few seconds with a full event timeline.
                                    </p>
                                    <div className="bg-slate-900 rounded-xl p-5 font-mono text-[12px] leading-[1.9]">
                                        <p className="text-slate-400 text-[10px] uppercase tracking-widest mb-3">Timeline</p>
                                        {[
                                            { type: 'USER_INPUT', name: 'user_question', time: '10:00:01', col: '#64748B' },
                                            { type: 'LLM_CALL', name: 'openai/gpt-4', time: '10:00:02', dur: '1.8s', col: '#3B82F6' },
                                            { type: 'OUTPUT', name: 'agent_response', time: '10:00:04', col: '#10B981' },
                                        ].map((ev, i) => (
                                            <div key={i} className="flex items-center gap-3 mb-2">
                                                <div className="w-2 h-2 rounded-full shrink-0" style={{ background: ev.col }} />
                                                <span style={{ color: ev.col }} className="font-semibold">
                                                    {ev.type.replace('_', ' ')}
                                                </span>
                                                <span className="text-slate-500">{ev.name}</span>
                                                {(ev as any).dur && (
                                                    <span className="text-slate-600">{(ev as any).dur}</span>
                                                )}
                                                <span className="text-slate-600 ml-auto">{ev.time}</span>
                                            </div>
                                        ))}
                                        <p className="text-emerald-400 mt-3 text-[11px]">✓ Success · 2.1s total</p>
                                    </div>
                                </Step>
                            </div>
                        </section>

                        {/* ── Dashboard ──────────────────────── */}
                        <section id="dashboard" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                The dashboard
                            </h2>
                            <p className="text-sm text-slate-500 mb-5 mt-3">
                                The dashboard has two main views.
                            </p>
                            <div className="space-y-4">
                                {[
                                    {
                                        title: '/runs — Runs list',
                                        desc: 'Shows all agent runs for your API key, sorted by most recent. Each row shows the agent name, status (running/success/error), duration, environment tag, and start time. Click any row to open the timeline.',
                                    },
                                    {
                                        title: '/runs/[id] — Run detail',
                                        desc: 'The full execution timeline for a single run. Shows every event in chronological order with timestamps, durations, and expandable payloads. The summary bar at the top shows total duration, event counts, LLM call count, and error count.',
                                    },
                                ].map((item) => (
                                    <div key={item.title} className="border border-slate-200 rounded-xl p-5">
                                        <p className="text-sm font-semibold text-slate-900 font-mono mb-1.5">
                                            {item.title}
                                        </p>
                                        <p className="text-sm text-slate-500 leading-relaxed">{item.desc}</p>
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* ── Runs ───────────────────────────── */}
                        <section id="runs" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                Runs
                            </h2>
                            <p className="text-sm text-slate-500 mb-4 mt-3">
                                A <strong>Run</strong> represents one complete execution of your agent function —
                                from when it starts to when it finishes or fails. Every run has:
                            </p>
                            <div className="border border-slate-200 rounded-xl overflow-hidden">
                                {[
                                    { field: 'id', type: 'UUID', desc: 'Unique identifier for the run' },
                                    { field: 'name', type: 'string', desc: 'The function or agent name' },
                                    { field: 'status', type: 'enum', desc: 'running · success · error' },
                                    { field: 'started_at', type: 'datetime', desc: 'When the run began' },
                                    { field: 'ended_at', type: 'datetime', desc: 'When the run finished (null if still running)' },
                                    { field: 'run_metadata', type: 'JSON', desc: 'Any extra context you pass (environment, model, version, etc.)' },
                                    { field: 'error_message', type: 'string', desc: 'Error description if status is error' },
                                ].map((row, i) => (
                                    <div key={row.field} className={`flex items-start gap-4 px-5 py-3 ${i < 6 ? 'border-b border-slate-100' : ''}`}>
                                        <code className="text-xs font-mono text-blue-600 bg-blue-50 px-2 py-0.5 rounded shrink-0 mt-0.5">
                                            {row.field}
                                        </code>
                                        <code className="text-xs font-mono text-slate-400 shrink-0 mt-0.5 w-16">{row.type}</code>
                                        <span className="text-sm text-slate-500">{row.desc}</span>
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* ── Events ─────────────────────────── */}
                        <section id="events" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                Events
                            </h2>
                            <p className="text-sm text-slate-500 mb-4 mt-3">
                                An <strong>Event</strong> is a single step inside a run. Events have
                                a type, a name, a timestamp, and a flexible JSON payload.
                            </p>
                            <div className="space-y-3">
                                {[
                                    { type: 'LLM_CALL', col: 'bg-blue-500', badge: 'bg-blue-100 text-blue-700', desc: 'A language model was called. Captured automatically for OpenAI. Payload includes model, tokens, latency, and response.' },
                                    { type: 'TOOL_CALL', col: 'bg-purple-500', badge: 'bg-purple-100 text-purple-700', desc: 'An external tool or function was invoked. Log input, output, and duration.' },
                                    { type: 'USER_INPUT', col: 'bg-slate-400', badge: 'bg-slate-100 text-slate-600', desc: 'Input received from a user or external trigger. Log the message or query.' },
                                    { type: 'OUTPUT', col: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-700', desc: 'The agent produced a final response or result.' },
                                    { type: 'ERROR', col: 'bg-red-500', badge: 'bg-red-100 text-red-700', desc: 'Something went wrong. Log error_type, message, and traceback.' },
                                ].map((ev) => (
                                    <div key={ev.type} className="flex items-start gap-4 border border-slate-200 rounded-xl p-4">
                                        <div className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1.5 ${ev.col}`} />
                                        <div>
                                            <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${ev.badge}`}>
                                                {ev.type}
                                            </span>
                                            <p className="text-sm text-slate-500 mt-1.5 leading-relaxed">{ev.desc}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* ── API Keys ───────────────────────── */}
                        <section id="api-key" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                API keys
                            </h2>
                            <p className="text-sm text-slate-500 mb-4 mt-3">
                                API keys authenticate SDK requests and scope all data. Each key only
                                sees the runs it created. You can have multiple keys per account —
                                one per project or environment.
                            </p>
                            <Callout type="warning">
                                Treat API keys like passwords. Store them in environment variables,
                                never in source code or config files you commit.
                            </Callout>
                            <p className="text-sm text-slate-500 mt-4">
                                Keys are managed from your dashboard settings. You can generate new keys
                                and revoke old ones at any time. Revoking a key is permanent.
                            </p>
                        </section>

                        {/* ── SDK — Kivviq client ─────────────── */}
                        <section id="sdk-client" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                Kivviq client
                            </h2>
                            <p className="text-sm text-slate-500 mb-4 mt-3">
                                Initialize the client once at the top level of your application.
                            </p>
                            <Code
                                filename="agent.py"
                                code={`from kivviq import Kivviq

# Explicit initialization — recommended
kivviq = Kivviq(
    api_key="kvq_your_key",
    backend_url="https://your-api.up.railway.app"
)

# Via environment variables — zero-code init
# Set KIVVIQ_API_KEY and KIVVIQ_BACKEND_URL
# Then import and use directly:
from kivviq import trace`}
                            />
                            <div className="border border-slate-200 rounded-xl overflow-hidden mt-4">
                                <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200">
                                    <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">Parameters</p>
                                </div>
                                {[
                                    { name: 'api_key', type: 'str', req: true, desc: 'Your Kivviq API key. Falls back to KIVVIQ_API_KEY env var.' },
                                    { name: 'backend_url', type: 'str', req: false, desc: 'Kivviq backend URL. Defaults to http://localhost:8000 or KIVVIQ_BACKEND_URL.' },
                                ].map((p, i) => (
                                    <div key={p.name} className={`px-5 py-3.5 ${i === 0 ? 'border-b border-slate-100' : ''}`}>
                                        <div className="flex items-center gap-2 mb-1">
                                            <code className="text-sm font-mono text-blue-600">{p.name}</code>
                                            <code className="text-xs font-mono text-slate-400">{p.type}</code>
                                            {p.req && (
                                                <span className="text-[10px] bg-red-50 text-red-500 border border-red-100 px-1.5 py-0.5 rounded font-mono">
                                                    required
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-sm text-slate-500">{p.desc}</p>
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* ── @trace ─────────────────────────── */}
                        <section id="trace-dec" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                @trace decorator
                            </h2>
                            <p className="text-sm text-slate-500 mb-4 mt-3">
                                The simplest way to use Kivviq. Wrap any function and get a full trace.
                            </p>
                            <Code
                                filename="agent.py"
                                code={`# Option 1 — on the Kivviq instance
@kivviq.trace
def my_agent(query: str) -> str:
    ...

# Option 2 — standalone (uses env var or global instance)
from kivviq import trace

@trace
def my_agent(query: str) -> str:
    ...`}
                            />

                            <div className="mt-5 space-y-2">
                                {[
                                    'A run is created in the backend when the function is called.',
                                    'All OpenAI calls inside the function are captured automatically.',
                                    'The run is ended with success when the function returns.',
                                    'The run is ended with error if the function raises an exception.',
                                    'Exceptions are always re-raised — the decorator never swallows them.',
                                    'If the backend is unreachable, your function still executes normally.',
                                ].map((item) => (
                                    <div key={item} className="flex items-start gap-2.5 text-sm text-slate-600">
                                        <span className="text-blue-500 shrink-0 mt-0.5">→</span>
                                        {item}
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* ── Manual logging ─────────────────── */}
                        <section id="manual" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                Manual event logging
                            </h2>
                            <p className="text-sm text-slate-500 mb-4 mt-3">
                                For full control, start and end runs manually and log each event explicitly.
                            </p>
                            <Code
                                filename="agent.py"
                                code={`run = kivviq.start_run(
    name="flight-finder",
    metadata={
        "environment": "production",
        "model": "gpt-4",
        "version": "2.1.0"
    }
)

# Log user input
run._log_event(
    event_type="USER_INPUT",
    name="user_query",
    payload={"message": "Find flights NYC to LA"}
)

# Log an LLM call manually
run._log_event(
    event_type="LLM_CALL",
    name="openai_gpt4",
    payload={
        "model": "gpt-4",
        "tokens_in": 125,
        "tokens_out": 302,
        "duration_ms": 2300,
        "response": "Here are 3 flights..."
    }
)

# Log a tool call
run._log_event(
    event_type="TOOL_CALL",
    name="search_flights",
    payload={
        "tool": "search_flights",
        "input": {"origin": "NYC", "destination": "LA"},
        "output": {"flights": 3, "cheapest": "$245"},
        "duration_ms": 800
    }
)

# Log output
run._log_event(
    event_type="OUTPUT",
    name="agent_response",
    payload={"message": "Cheapest flight is United at $245."}
)

# End the run
run.end(status="success")
# Or on failure:
# run.end(status="error", error_message="Tool timed out")`}
                            />
                        </section>

                        {/* ── OpenAI hook ────────────────────── */}
                        <section id="openai-hook" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                OpenAI hook
                            </h2>
                            <p className="text-sm text-slate-500 mb-4 mt-3">
                                When you use <code className="text-xs font-mono bg-slate-100 px-1 rounded">@kivviq.trace</code>,
                                all calls to <code className="text-xs font-mono bg-slate-100 px-1 rounded">client.chat.completions.create()</code> inside
                                your function are intercepted automatically.
                            </p>
                            <Code
                                filename="agent.py"
                                code={`from openai import OpenAI
from kivviq import Kivviq

kivviq = Kivviq(api_key="kvq_...")
client = OpenAI()

@kivviq.trace
def my_agent(question: str) -> str:
    # This is captured automatically — no extra code
    response = client.chat.completions.create(
        model="gpt-4",
        messages=[{"role": "user", "content": question}]
    )
    return response.choices[0].message.content`}
                            />
                            <p className="text-sm text-slate-500 mt-4">
                                The following data is captured from each OpenAI call automatically:
                            </p>
                            <div className="grid grid-cols-3 gap-2 mt-3">
                                {['provider', 'model', 'tokens_in', 'tokens_out', 'duration_ms', 'response'].map((field) => (
                                    <div key={field} className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-center">
                                        <code className="text-xs font-mono text-slate-600">{field}</code>
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* ── Event types ────────────────────── */}
                        <section id="event-types" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                Event types
                            </h2>
                            <Code
                                filename="event_types.py"
                                code={`from kivviq.event import EventType

EventType.LLM_CALL    # "LLM_CALL"
EventType.TOOL_CALL   # "TOOL_CALL"
EventType.USER_INPUT  # "USER_INPUT"
EventType.OUTPUT      # "OUTPUT"
EventType.ERROR       # "ERROR"`}
                            />
                        </section>

                        {/* ── Env vars ───────────────────────── */}
                        <section id="env-vars" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                Environment variables
                            </h2>
                            <p className="text-sm text-slate-500 mb-4 mt-3">
                                All SDK configuration can be set via environment variables.
                                This lets you use Kivviq with zero code changes by using
                                the standalone <code className="text-xs font-mono bg-slate-100 px-1 rounded">@trace</code> import.
                            </p>
                            <Code
                                filename=".env"
                                code={`# Required — your Kivviq API key
KIVVIQ_API_KEY=kvq_your_key_here

# Optional — backend URL (default: http://localhost:8000)
KIVVIQ_BACKEND_URL=https://your-api.up.railway.app`}
                            />
                            <Code
                                filename="agent.py"
                                code={`# When env vars are set, no explicit init needed
from kivviq import trace

@trace
def my_agent(query: str) -> str:
    ...`}
                            />
                        </section>

                        {/* ── Backend URL ────────────────────── */}
                        <section id="backend-url" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                Backend URL
                            </h2>
                            <div className="border border-slate-200 rounded-xl overflow-hidden">
                                {[
                                    { env: 'Local development', url: 'http://localhost:8000' },
                                    { env: 'Production (Railway)', url: 'https://your-api.up.railway.app' },
                                ].map((row, i) => (
                                    <div key={row.env} className={`flex items-center gap-4 px-5 py-3.5 ${i === 0 ? 'border-b border-slate-100' : ''}`}>
                                        <span className="text-sm text-slate-600 w-44 shrink-0">{row.env}</span>
                                        <code className="text-sm font-mono text-slate-500">{row.url}</code>
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* ── API auth ───────────────────────── */}
                        <section id="api-auth" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                API — Authentication
                            </h2>
                            <p className="text-sm text-slate-500 mb-4 mt-3">
                                All API requests require an Authorization header. Two token formats are accepted:
                            </p>
                            <div className="space-y-3">
                                <div className="border border-slate-200 rounded-xl p-4">
                                    <p className="text-sm font-semibold text-slate-900 mb-1.5">API key (from SDK)</p>
                                    <code className="text-xs font-mono text-slate-500 bg-slate-50 px-3 py-2 rounded-lg block">
                                        Authorization: Bearer kvq_A3kP9mN2...
                                    </code>
                                </div>
                                <div className="border border-slate-200 rounded-xl p-4">
                                    <p className="text-sm font-semibold text-slate-900 mb-1.5">JWT token (from dashboard login)</p>
                                    <code className="text-xs font-mono text-slate-500 bg-slate-50 px-3 py-2 rounded-lg block">
                                        Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
                                    </code>
                                </div>
                            </div>
                        </section>

                        {/* ── API — Runs ─────────────────────── */}
                        <section id="api-runs" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                API — Runs
                            </h2>
                            <div className="border border-slate-200 rounded-xl overflow-hidden mt-4">
                                <ApiRow method="POST" path="/api/v1/runs" desc="Create a new run. Returns the run ID." />
                                <ApiRow method="GET" path="/api/v1/runs" desc="List all runs for your API key. Most recent first." />
                                <ApiRow method="GET" path="/api/v1/runs/{run_id}" desc="Get a single run with its complete event timeline." />
                                <ApiRow method="PATCH" path="/api/v1/runs/{run_id}" desc="End a run. Set status to success or error." />
                            </div>
                            <Code
                                code={`# Create a run
POST /api/v1/runs
{ "name": "my-agent", "metadata": { "environment": "production" } }

# Response
{ "id": "uuid", "name": "my-agent", "status": "running", ... }

# End a run
PATCH /api/v1/runs/{id}
{ "status": "success" }
# or
{ "status": "error", "error_message": "Tool timed out after 5s" }`}
                            />
                        </section>

                        {/* ── API — Events ───────────────────── */}
                        <section id="api-events" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                API — Events
                            </h2>
                            <div className="border border-slate-200 rounded-xl overflow-hidden mt-4">
                                <ApiRow method="POST" path="/api/v1/runs/{run_id}/events" desc="Log an event inside a run." />
                            </div>
                            <Code
                                code={`POST /api/v1/runs/{run_id}/events
{
  "type": "LLM_CALL",
  "name": "openai_gpt4",
  "payload": {
    "model": "gpt-4",
    "tokens_in": 125,
    "tokens_out": 302,
    "duration_ms": 2300
  }
}

# Response
{ "event_id": "uuid", "timestamp": "2026-06-14T10:00:01.000" }`}
                            />
                        </section>

                        {/* ── FAQ ────────────────────────────── */}
                        <section id="faq" className="mb-16 scroll-mt-24">
                            <h2 className="text-xl font-bold text-slate-900 mb-1 pb-3 border-b border-slate-100">
                                FAQ
                            </h2>
                            <div className="mt-4 space-y-4">
                                {[
                                    {
                                        q: 'What happens if the backend is down?',
                                        a: 'Your agent code runs exactly as normal. Kivviq fails silently — it never raises exceptions or blocks execution. Tracing is simply disabled for that run.',
                                    },
                                    {
                                        q: 'Does Kivviq work with LangChain or CrewAI?',
                                        a: 'Yes. The @trace decorator works with any Python function regardless of what AI framework is inside it. Native LangChain and CrewAI hooks are on the roadmap.',
                                    },
                                    {
                                        q: 'Can I log events from async code?',
                                        a: 'Yes. The @trace decorator supports both sync and async functions. Use @kivviq.trace on any async def function and it works identically.',
                                    },
                                    {
                                        q: 'My runs appear empty — no events showing.',
                                        a: 'This means your agent ran but no events were logged. If you are using OpenAI, make sure you installed kivviq[openai] and that your OpenAI client is initialized inside or before the decorated function.',
                                    },
                                    {
                                        q: 'How do I add context like environment or model name?',
                                        a: 'Pass a metadata dict to start_run(). It appears in the run detail view and can be used for filtering in future versions.',
                                    },
                                    {
                                        q: 'Is data shared between API keys?',
                                        a: 'No. Each API key only has access to the runs it created. Kivviq enforces key-level isolation on every API endpoint.',
                                    },
                                ].map((item) => (
                                    <div key={item.q} className="border border-slate-200 rounded-xl p-5">
                                        <p className="text-sm font-semibold text-slate-900 mb-2">{item.q}</p>
                                        <p className="text-sm text-slate-500 leading-relaxed">{item.a}</p>
                                    </div>
                                ))}
                            </div>
                        </section>

                        {/* Final CTA */}
                        <div className="border border-blue-200 bg-blue-50 rounded-xl p-6">
                            <p className="text-base font-semibold text-slate-900 mb-2">
                                Ready to trace your first agent?
                            </p>
                            <p className="text-sm text-slate-500 mb-4">
                                Create a free account and get your API key in under a minute.
                            </p>
                            <div className="flex gap-3">
                                <Link
                                    href="/register"
                                    className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
                                >
                                    Create free account
                                </Link>
                                <Link
                                    href="/login"
                                    className="px-4 py-2 border border-slate-200 text-slate-600 text-sm font-medium rounded-lg hover:border-slate-300 transition-colors bg-white"
                                >
                                    Sign in
                                </Link>
                            </div>
                        </div>

                    </main>
                </div>
            </div>
        </div>
    )
}