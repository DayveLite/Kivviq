
'use client'

import { OPENAI_COMPATIBLE, PROVIDERS } from '@/lib/integrations'
import { useState } from 'react'
import Link from 'next/link'
import { LandingNav } from '@/components/LandingNav'

function Step({
    n,
    title,
    children,
}: {
    n: number
    title: string
    children: React.ReactNode
}) {
    return (
        <div className="mb-8 flex gap-3 sm:mb-10 sm:gap-5">
            <div className="flex shrink-0 flex-col items-center">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
                    {n}
                </div>
                <div className="mt-2 w-px flex-1 bg-slate-200" />
            </div>
            <div className="min-w-0 flex-1 pb-6 sm:pb-10">
                <h3 className="mb-3 mt-1 text-base font-semibold text-slate-900">
                    {title}
                </h3>
                {children}
            </div>
        </div>
    )
}

function Code({
    code,
    filename,
    language = 'python',
}: {
    code: string
    filename?: string
    language?: string
}) {
    const [copied, setCopied] = useState(false)

    async function copy() {
        try {
            await navigator.clipboard.writeText(code)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
        } catch {
            setCopied(false)
        }
    }

    return (
        <div className="code-block my-4 min-w-0 max-w-full overflow-hidden rounded-xl">
            <div className="flex items-center justify-between gap-3 border-b border-white/5 px-3 py-2.5 sm:px-4">
                <div className="flex min-w-0 items-center gap-2">
                    <div className="flex shrink-0 gap-1.5">
                        <div className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
                        <div className="h-2.5 w-2.5 rounded-full bg-[#FFBD2E]" />
                        <div className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
                    </div>
                    {filename && (
                        <span className="ml-1 truncate text-[10px] font-mono text-white/40">
                            {filename}
                        </span>
                    )}
                    <span className="hidden text-[10px] font-mono text-white/20 sm:inline">
                        {language}
                    </span>
                </div>
                <button
                    type="button"
                    onClick={copy}
                    className="min-h-8 shrink-0 rounded px-2 text-xs font-mono text-white/50 transition-colors hover:bg-white/10 hover:text-white"
                >
                    {copied ? '✓ Copied' : 'Copy'}
                </button>
            </div>
            <pre className="max-h-[520px] max-w-full overflow-x-auto p-3 text-xs leading-6 sm:p-5 sm:text-[12.5px] sm:leading-[1.85]">
                <code className="whitespace-pre text-[#E2E8F0]">{code}</code>
            </pre>
        </div>
    )
}

function Callout({
    type,
    children,
}: {
    type: 'info' | 'warning' | 'tip'
    children: React.ReactNode
}) {
    const styles = {
        info: 'bg-blue-50 border-blue-200 text-blue-900',
        warning: 'bg-amber-50 border-amber-200 text-amber-900',
        tip: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    }

    const icons = {
        info: 'i',
        warning: '!',
        tip: '✓',
    }

    return (
        <div className={`my-4 flex min-w-0 items-start gap-3 rounded-lg border px-3 py-3 text-sm leading-relaxed sm:px-4 ${styles[type]}`}>
            <span className="shrink-0 font-bold">{icons[type]}</span>
            <span className="min-w-0">{children}</span>
        </div>
    )
}

function ApiRow({
    method,
    path,
    desc,
}: {
    method: string
    path: string
    desc: string
}) {
    const colors: Record<string, string> = {
        GET: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        POST: 'bg-blue-50 text-blue-700 border-blue-200',
        PATCH: 'bg-amber-50 text-amber-700 border-amber-200',
        DELETE: 'bg-red-50 text-red-700 border-red-200',
    }

    return (
        <div className="flex min-w-0 flex-col gap-2 border-b border-slate-100 py-3 last:border-0 sm:flex-row sm:items-start sm:gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-mono font-bold ${colors[method] || 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                    {method}
                </span>
                <code className="break-all text-xs font-mono text-slate-700 sm:text-sm">
                    {path}
                </code>
            </div>
            <span className="min-w-0 text-sm leading-relaxed text-slate-500">
                {desc}
            </span>
        </div>
    )
}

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
            { id: 'providers', label: 'Supported models' },
            { id: 'langchain', label: 'LangChain' },
            { id: 'event-types', label: 'Event types' },
        ],
    },
    {
        title: 'Other Languages',
        items: [{ id: 'languages', label: 'TypeScript, Go, Java, C#' }],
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
        items: [{ id: 'faq', label: 'FAQ' }],
    },
]

function Sidebar({ active }: { active: string }) {
    return (
        <aside className="hidden w-52 shrink-0 lg:block xl:w-56">
            <div className="sticky top-24 space-y-6">
                {NAV_SECTIONS.map((section) => (
                    <div key={section.title}>
                        <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                            {section.title}
                        </p>
                        <ul className="space-y-0.5">
                            {section.items.map((item) => (
                                <li key={item.id}>
                                    <a
                                        href={`#${item.id}`}
                                        className={`block rounded-md px-3 py-2 text-sm transition-colors ${active === item.id
                                                ? 'bg-blue-50 font-medium text-blue-700'
                                                : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                                            }`}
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

function MobileNav() {
    return (
        <nav
            aria-label="Documentation sections"
            className="mb-8 -mx-3 border-y border-slate-100 bg-white px-3 py-3 lg:hidden sm:mx-0 sm:rounded-xl sm:border sm:px-4"
        >
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Jump to section
            </p>
            <div className="flex gap-2 overflow-x-auto pb-1">
                {NAV_SECTIONS.flatMap((section) => section.items).map((item) => (
                    <a
                        key={item.id}
                        href={`#${item.id}`}
                        className="min-h-9 shrink-0 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                    >
                        {item.label}
                    </a>
                ))}
            </div>
        </nav>
    )
}

export default function InstructionsPage() {
    const [active] = useState('overview')

    return (
        <div className="min-h-screen overflow-x-clip bg-white">
            <LandingNav />

            <div className="mx-auto w-full max-w-6xl min-w-0 px-3 pb-16 pt-20 sm:px-6 sm:pb-24 sm:pt-24">
                <div className="flex min-w-0 flex-col gap-8 lg:flex-row lg:gap-12 xl:gap-14">
                    <Sidebar active={active} />

                    <main className="min-w-0 flex-1">
                        <MobileNav />

                        <section id="overview" className="mb-14 scroll-mt-24 sm:mb-16">
                            <div className="mb-2">
                                <span className="text-xs font-mono uppercase tracking-widest text-blue-500">
                                    Getting Started
                                </span>
                            </div>
                            <h1 className="mb-4 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                                Kivviq Developer Guide
                            </h1>
                            <p className="mb-6 text-sm leading-relaxed text-slate-500 sm:text-base">
                                Kivviq gives you full visibility into what happens inside your AI agents.
                                This guide walks you from installation through to understanding the
                                dashboard, with reference material for every SDK method and API endpoint.
                            </p>

                            <div className="grid grid-cols-1 gap-3 not-prose sm:grid-cols-3">
                                {[
                                    { href: '#install', title: 'Installation', desc: 'pip install and setup' },
                                    { href: '#first-trace', title: 'First trace', desc: 'Run your first traced agent' },
                                    { href: '#sdk-client', title: 'SDK Reference', desc: 'Full API documentation' },
                                ].map((card) => (
                                    <a
                                        key={card.href}
                                        href={card.href}
                                        className="group block rounded-xl border border-slate-200 p-4 transition-colors hover:border-blue-200 hover:bg-blue-50/30"
                                    >
                                        <p className="mb-1 text-sm font-semibold text-slate-900 transition-colors group-hover:text-blue-700">
                                            {card.title} →
                                        </p>
                                        <p className="text-xs text-slate-400">{card.desc}</p>
                                    </a>
                                ))}
                            </div>
                        </section>

                        <section id="install" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                Installation
                            </h2>
                            <p className="mb-4 mt-3 text-sm leading-relaxed text-slate-500">
                                Python 3.9 or higher is required. Kivviq works with any AI framework —
                                LangChain, CrewAI, plain OpenAI, PydanticAI, or nothing at all.
                            </p>
                            <Code filename="terminal" code={`pip install kivviq`} />
                            <p className="mb-2 mt-4 text-sm text-slate-500">
                                Add the extra for the model provider you use. Calls to that provider are
                                then captured automatically:
                            </p>
                            <Code
                                filename="terminal"
                                code={`pip install "kivviq[openai]"
pip install "kivviq[anthropic]"
pip install "kivviq[gemini]"
pip install "kivviq[mistral]"
pip install "kivviq[ollama]"
pip install "kivviq[bedrock]"
pip install "kivviq[langchain]"
pip install "kivviq[all]"      # everything above`}
                            />
                            <p className="mt-2 text-sm text-slate-500">
                                Not using Python? See{' '}
                                <a href="#languages" className="text-blue-600 hover:text-blue-700">other languages</a>.
                            </p>
                            <Callout type="info">
                                Kivviq never affects your agent logic. If the backend is unreachable,
                                your code runs exactly as if Kivviq was not there.
                            </Callout>
                        </section>

                        <section id="first-trace" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                Your first trace
                            </h2>
                            <p className="mb-4 mt-3 text-sm text-slate-500">
                                From zero to a full execution timeline in four steps.
                            </p>

                            <div className="mt-6">
                                <Step n={1} title="Get your API key">
                                    <p className="mb-3 text-sm leading-relaxed text-slate-500">
                                        Sign up at{' '}
                                        <Link href="/register" className="text-blue-600 hover:underline">
                                            kivviq.com/register
                                        </Link>
                                        . A default API key is created for you automatically.
                                        Copy it from the dashboard — it starts with{' '}
                                        <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-mono text-slate-700">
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
    backend_url="https://kivviq.ethiodeploy.app"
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
                                    <p className="mt-3 text-sm leading-relaxed text-slate-500">
                                        The decorator automatically captures the OpenAI call —
                                        model name, token counts, latency, input messages, and the response.
                                    </p>
                                </Step>

                                <Step n={4} title="Open the dashboard">
                                    <p className="mb-3 text-sm leading-relaxed text-slate-500">
                                        Run your agent. Then open the Kivviq dashboard. You should see
                                        the run appear within a few seconds with a full event timeline.
                                    </p>
                                    <div className="min-w-0 overflow-hidden rounded-xl bg-slate-900 p-3 font-mono text-xs leading-[1.9] sm:p-5">
                                        <p className="mb-3 text-[10px] uppercase tracking-widest text-slate-400">
                                            Timeline
                                        </p>
                                        {[
                                            { type: 'USER_INPUT', name: 'user_question', time: '10:00:01', col: '#64748B' },
                                            { type: 'LLM_CALL', name: 'openai/gpt-4', time: '10:00:02', dur: '1.8s', col: '#3B82F6' },
                                            { type: 'OUTPUT', name: 'agent_response', time: '10:00:04', col: '#10B981' },
                                        ].map((ev) => (
                                            <div key={ev.type} className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                                                <div className="h-2 w-2 shrink-0 rounded-full" style={{ background: ev.col }} />
                                                <span className="font-semibold" style={{ color: ev.col }}>
                                                    {ev.type.replace('_', ' ')}
                                                </span>
                                                <span className="break-all text-slate-500">{ev.name}</span>
                                                {ev.dur && <span className="text-slate-600">{ev.dur}</span>}
                                                <span className="ml-auto text-slate-600">{ev.time}</span>
                                            </div>
                                        ))}
                                        <p className="mt-3 text-[11px] text-emerald-400">✓ Success · 2.1s total</p>
                                    </div>
                                </Step>
                            </div>
                        </section>

                        <section id="dashboard" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                The dashboard
                            </h2>
                            <p className="mb-5 mt-3 text-sm text-slate-500">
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
                                    <div key={item.title} className="rounded-xl border border-slate-200 p-4 sm:p-5">
                                        <p className="mb-1.5 break-all text-sm font-semibold font-mono text-slate-900">
                                            {item.title}
                                        </p>
                                        <p className="text-sm leading-relaxed text-slate-500">{item.desc}</p>
                                    </div>
                                ))}
                            </div>
                        </section>

                        <section id="runs" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                Runs
                            </h2>
                            <p className="mb-4 mt-3 text-sm leading-relaxed text-slate-500">
                                A <strong>Run</strong> represents one complete execution of your agent function —
                                from when it starts to when it finishes or fails. Every run has:
                            </p>
                            <div className="overflow-hidden rounded-xl border border-slate-200">
                                {[
                                    { field: 'id', type: 'UUID', desc: 'Unique identifier for the run' },
                                    { field: 'name', type: 'string', desc: 'The function or agent name' },
                                    { field: 'status', type: 'enum', desc: 'running · success · error' },
                                    { field: 'started_at', type: 'datetime', desc: 'When the run began' },
                                    { field: 'ended_at', type: 'datetime', desc: 'When the run finished (null if still running)' },
                                    { field: 'run_metadata', type: 'JSON', desc: 'Any extra context you pass (environment, model, version, etc.)' },
                                    { field: 'error_message', type: 'string', desc: 'Error description if status is error' },
                                ].map((row, i) => (
                                    <div key={row.field} className={`flex min-w-0 flex-col gap-1 px-3 py-3 sm:flex-row sm:items-start sm:gap-4 sm:px-5 ${i < 6 ? 'border-b border-slate-100' : ''}`}>
                                        <code className="w-fit shrink-0 rounded bg-blue-50 px-2 py-0.5 text-xs font-mono text-blue-600">
                                            {row.field}
                                        </code>
                                        <code className="shrink-0 text-xs font-mono text-slate-400 sm:mt-0.5 sm:w-20">
                                            {row.type}
                                        </code>
                                        <span className="min-w-0 text-sm leading-relaxed text-slate-500">{row.desc}</span>
                                    </div>
                                ))}
                            </div>
                        </section>

                        <section id="events" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                Events
                            </h2>
                            <p className="mb-4 mt-3 text-sm leading-relaxed text-slate-500">
                                An <strong>Event</strong> is a single step inside a run. Events have
                                a type, a name, a timestamp, and a flexible JSON payload.
                            </p>
                            <div className="space-y-3">
                                {[
                                    { type: 'LLM_CALL', col: 'bg-blue-500', badge: 'bg-blue-100 text-blue-700', desc: 'A language model was called. Captured automatically for the supported model providers. Payload includes provider, model, tokens, latency, and response.' },
                                    { type: 'TOOL_CALL', col: 'bg-purple-500', badge: 'bg-purple-100 text-purple-700', desc: 'An external tool or function was invoked. Log input, output, and duration.' },
                                    { type: 'USER_INPUT', col: 'bg-slate-400', badge: 'bg-slate-100 text-slate-600', desc: 'Input received from a user or external trigger. Log the message or query.' },
                                    { type: 'OUTPUT', col: 'bg-emerald-500', badge: 'bg-emerald-100 text-emerald-700', desc: 'The agent produced a final response or result.' },
                                    { type: 'ERROR', col: 'bg-red-500', badge: 'bg-red-100 text-red-700', desc: 'Something went wrong. Log error_type, message, and traceback.' },
                                ].map((ev) => (
                                    <div key={ev.type} className="flex min-w-0 items-start gap-3 rounded-xl border border-slate-200 p-3 sm:gap-4 sm:p-4">
                                        <div className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${ev.col}`} />
                                        <div className="min-w-0">
                                            <span className={`inline-block rounded px-2 py-0.5 text-[10px] font-mono font-bold ${ev.badge}`}>
                                                {ev.type}
                                            </span>
                                            <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{ev.desc}</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </section>

                        <section id="api-key" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                API keys
                            </h2>
                            <p className="mb-4 mt-3 text-sm leading-relaxed text-slate-500">
                                API keys authenticate SDK requests and scope all data. Each key only
                                sees the runs it created. You can have multiple keys per account —
                                one per project or environment.
                            </p>
                            <Callout type="warning">
                                Treat API keys like passwords. Store them in environment variables,
                                never in source code or config files you commit.
                            </Callout>
                            <p className="mt-4 text-sm leading-relaxed text-slate-500">
                                Keys are managed from your dashboard settings. You can generate new keys
                                and revoke old ones at any time. Revoking a key is permanent.
                            </p>
                        </section>

                        <section id="sdk-client" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                Kivviq client
                            </h2>
                            <p className="mb-4 mt-3 text-sm text-slate-500">
                                Initialize the client once at the top level of your application.
                            </p>
                            <Code
                                filename="agent.py"
                                code={`from kivviq import Kivviq

# Explicit initialization — recommended
kivviq = Kivviq(
    api_key="kvq_your_key",
    backend_url="https://kivviq.ethiodeploy.app"
)

# Via environment variables — zero-code init
# Set KIVVIQ_API_KEY and KIVVIQ_BACKEND_URL
# Then import and use directly:
from kivviq import trace`}
                            />
                            <div className="mt-4 overflow-hidden rounded-xl border border-slate-200">
                                <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 sm:px-5">
                                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                                        Parameters
                                    </p>
                                </div>
                                {[
                                    { name: 'api_key', type: 'str', req: true, desc: 'Your Kivviq API key. Falls back to KIVVIQ_API_KEY env var.' },
                                    { name: 'backend_url', type: 'str', req: false, desc: 'Kivviq backend URL. Defaults to http://localhost:8000 or KIVVIQ_BACKEND_URL.' },
                                ].map((p, i) => (
                                    <div key={p.name} className={`px-4 py-3.5 sm:px-5 ${i === 0 ? 'border-b border-slate-100' : ''}`}>
                                        <div className="mb-1 flex flex-wrap items-center gap-2">
                                            <code className="text-sm font-mono text-blue-600">{p.name}</code>
                                            <code className="text-xs font-mono text-slate-400">{p.type}</code>
                                            {p.req && (
                                                <span className="rounded border border-red-100 bg-red-50 px-1.5 py-0.5 text-[10px] font-mono text-red-500">
                                                    required
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-sm leading-relaxed text-slate-500">{p.desc}</p>
                                    </div>
                                ))}
                            </div>
                        </section>

                        <section id="trace-dec" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                @trace decorator
                            </h2>
                            <p className="mb-4 mt-3 text-sm text-slate-500">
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
                                    'Calls to supported model providers inside the function are captured automatically.',
                                    'The run is ended with success when the function returns.',
                                    'The run is ended with error if the function raises an exception.',
                                    'Exceptions are always re-raised — the decorator never swallows them.',
                                    'If the backend is unreachable, your function still executes normally.',
                                ].map((item) => (
                                    <div key={item} className="flex items-start gap-2.5 text-sm text-slate-600">
                                        <span className="mt-0.5 shrink-0 text-blue-500">→</span>
                                        <span className="min-w-0">{item}</span>
                                    </div>
                                ))}
                            </div>
                        </section>

                        <section id="manual" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                Manual event logging
                            </h2>
                            <p className="mb-4 mt-3 text-sm text-slate-500">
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

                        <section id="openai-hook" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                OpenAI hook
                            </h2>
                            <p className="mb-4 mt-3 text-sm leading-relaxed text-slate-500">
                                When you use{' '}
                                <code className="rounded bg-slate-100 px-1 text-xs font-mono">@kivviq.trace</code>,
                                all calls to{' '}
                                <code className="rounded bg-slate-100 px-1 text-xs font-mono">client.chat.completions.create()</code>{' '}
                                inside your function are intercepted automatically.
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
                            <p className="mt-4 text-sm text-slate-500">
                                The following data is captured from each OpenAI call automatically:
                            </p>
                            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                                {['provider', 'model', 'tokens_in', 'tokens_out', 'duration_ms', 'response'].map((field) => (
                                    <div key={field} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
                                        <code className="break-all text-xs font-mono text-slate-600">{field}</code>
                                    </div>
                                ))}
                            </div>
                        </section>

                        <section id="providers" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                Supported models
                            </h2>
                            <p className="mb-4 mt-3 text-sm leading-relaxed text-slate-500">
                                In Python, Kivviq records calls to these providers automatically inside a
                                traced function. Install the matching extra, then use the provider&apos;s own
                                client exactly as you do today. Every provider is recorded in the same
                                format.
                            </p>
                            <div className="flex flex-wrap gap-2">
                                {PROVIDERS.map((name) => (
                                    <span key={name} className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700">
                                        {name}
                                    </span>
                                ))}
                            </div>
                            <Code
                                filename="agent.py"
                                code={`import anthropic
from kivviq import Kivviq

kivviq = Kivviq(api_key="kvq_...")
client = anthropic.Anthropic()

@kivviq.trace
def my_agent(question: str) -> str:
    # Captured automatically — no extra code
    message = client.messages.create(
        model="claude-sonnet-4-5",
        max_tokens=512,
        messages=[{"role": "user", "content": question}],
    )
    return message.content[0].text`}
                            />
                            <h3 className="mb-2 mt-8 text-sm font-semibold text-slate-900">
                                OpenAI-compatible services
                            </h3>
                            <p className="mb-2 text-sm leading-relaxed text-slate-500">
                                {OPENAI_COMPATIBLE.join(', ')} and others speak the OpenAI API. Point the OpenAI
                                client at them and Kivviq labels each call with the right provider name.
                            </p>
                            <Code
                                filename="agent.py"
                                code={`from openai import OpenAI

client = OpenAI(base_url="https://api.deepseek.com", api_key="...")
# Local models through Ollama work the same way:
# client = OpenAI(base_url="http://localhost:11434/v1", api_key="ollama")`}
                            />
                            <Callout type="info">
                                Streaming responses and async provider clients are not captured yet.
                                With Ollama, use <code className="rounded bg-slate-100 px-1 text-xs font-mono">ollama.Client().chat(...)</code>;
                                the module-level <code className="rounded bg-slate-100 px-1 text-xs font-mono">ollama.chat(...)</code> shortcut is not recorded.
                            </Callout>
                        </section>

                        <section id="langchain" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                LangChain
                            </h2>
                            <p className="mb-4 mt-3 text-sm leading-relaxed text-slate-500">
                                Model calls made through LangChain are already recorded by the provider
                                support above. The callback handler adds the tool calls your agent makes.
                            </p>
                            <Code
                                filename="agent.py"
                                code={`from kivviq.integrations.langchain import KivviqCallbackHandler

@kivviq.trace
def run_agent(question: str):
    return agent.invoke(
        {"input": question},
        config={"callbacks": [KivviqCallbackHandler()]},
    )`}
                            />
                            <Callout type="info">
                                CrewAI and PydanticAI have no dedicated Kivviq integration yet. Their model
                                calls are captured when they use one of the supported provider libraries;
                                their tool calls are not.
                            </Callout>
                        </section>

                        <section id="languages" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                TypeScript, Go, Java and C#
                            </h2>
                            <p className="mb-4 mt-3 text-sm leading-relaxed text-slate-500">
                                These SDKs live in the{' '}
                                <a href="https://github.com/DayveLite/Kivviq" className="text-blue-600 hover:text-blue-700">
                                    Kivviq repository
                                </a>{' '}
                                and send the same runs and events to the same dashboard. They are not on
                                npm, Maven or NuGet yet, so you use them from the source. Only TypeScript
                                captures model calls automatically; in Go, Java and C# you record a model
                                call with one line.
                            </p>

                            <h3 className="mb-1 mt-6 text-sm font-semibold text-slate-900">TypeScript / Node 18+</h3>
                            <Code
                                language="typescript"
                                filename="terminal"
                                code={`cd sdk-typescript && npm install && npm run build
# then, in your project:
npm install /path/to/Kivviq/sdk-typescript`}
                            />
                            <Code
                                language="typescript"
                                filename="agent.ts"
                                code={`import Anthropic from "@anthropic-ai/sdk";
import { Kivviq, wrapAnthropic } from "kivviq";

const kivviq = new Kivviq({ apiKey: process.env.KIVVIQ_API_KEY });
const claude = wrapAnthropic(new Anthropic());

const agent = kivviq.trace("support-agent", async (question: string) => {
  const reply = await claude.messages.create({
    model: "claude-sonnet-4-5",
    max_tokens: 512,
    messages: [{ role: "user", content: question }],
  });
  return reply;
});`}
                            />
                            <p className="mt-2 text-sm text-slate-500">
                                Also available: <code className="rounded bg-slate-100 px-1 text-xs font-mono">wrapOpenAI</code> and{' '}
                                <code className="rounded bg-slate-100 px-1 text-xs font-mono">wrapGemini</code>.
                            </p>

                            <h3 className="mb-1 mt-8 text-sm font-semibold text-slate-900">Go</h3>
                            <Code
                                language="go"
                                filename="main.go"
                                code={`// go get github.com/DayveLite/Kivviq/sdk-go@main
c, _ := kivviq.New(kivviq.Options{}) // reads KIVVIQ_API_KEY and KIVVIQ_BACKEND_URL

err := c.Trace(ctx, "support-agent", func(ctx context.Context, run *kivviq.Run) error {
    run.LLMCall(ctx, kivviq.LLMCall{
        Provider: "anthropic", Model: "claude-sonnet-4-5", Response: text,
    })
    return nil
})`}
                            />

                            <h3 className="mb-1 mt-8 text-sm font-semibold text-slate-900">Java 17+</h3>
                            <Code
                                language="java"
                                filename="Agent.java"
                                code={`Kivviq k = Kivviq.fromEnv(); // KIVVIQ_API_KEY, KIVVIQ_BACKEND_URL

String answer = k.trace("support-agent", () -> {
    Run run = Kivviq.currentRun();
    run.llmCall("anthropic", "claude-sonnet-4-5", text, tokensIn, tokensOut, ms, messages, null);
    return text;
});`}
                            />

                            <h3 className="mb-1 mt-8 text-sm font-semibold text-slate-900">C# / .NET 8</h3>
                            <Code
                                language="csharp"
                                filename="Agent.cs"
                                code={`var kivviq = new KivviqClient(); // reads KIVVIQ_API_KEY and KIVVIQ_BACKEND_URL

var answer = await kivviq.TraceAsync("support-agent", async run =>
{
    await run.LlmCallAsync("anthropic", "claude-sonnet-4-5", text, tokensIn, tokensOut, ms);
    return text;
});`}
                            />
                            <Callout type="info">
                                In every language, tracing never affects your program. If the Kivviq backend
                                is unreachable, your code runs as if Kivviq was not there.
                            </Callout>
                        </section>

                        <section id="event-types" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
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

                        <section id="env-vars" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                Environment variables
                            </h2>
                            <p className="mb-4 mt-3 text-sm leading-relaxed text-slate-500">
                                All SDK configuration can be set via environment variables.
                                This lets you use Kivviq with zero code changes by using
                                the standalone <code className="rounded bg-slate-100 px-1 text-xs font-mono">@trace</code> import.
                            </p>
                            <Code
                                filename=".env"
                                code={`# Required — your Kivviq API key
KIVVIQ_API_KEY=kvq_your_key_here

# Optional — backend URL (default: http://localhost:8000)
KIVVIQ_BACKEND_URL=https://kivviq.ethiodeploy.app`}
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

                        <section id="backend-url" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                Backend URL
                            </h2>
                            <div className="overflow-hidden rounded-xl border border-slate-200">
                                {[
                                    { env: 'Local development', url: 'http://localhost:8000' },
                                    { env: 'Production (EthioDeploy)', url: 'https://kivviq.ethiodeploy.app' },
                                ].map((row, i) => (
                                    <div key={row.env} className={`flex min-w-0 flex-col gap-1 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4 sm:px-5 ${i === 0 ? 'border-b border-slate-100' : ''}`}>
                                        <span className="text-sm text-slate-600 sm:w-48 sm:shrink-0">{row.env}</span>
                                        <code className="break-all text-xs font-mono text-slate-500 sm:text-sm">{row.url}</code>
                                    </div>
                                ))}
                            </div>
                        </section>

                        <section id="api-auth" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                API — Authentication
                            </h2>
                            <p className="mb-4 mt-3 text-sm text-slate-500">
                                All API requests require an Authorization header. Two token formats are accepted:
                            </p>
                            <div className="space-y-3">
                                <div className="rounded-xl border border-slate-200 p-3 sm:p-4">
                                    <p className="mb-1.5 text-sm font-semibold text-slate-900">API key (from SDK)</p>
                                    <code className="block break-all rounded-lg bg-slate-50 px-3 py-2 text-xs font-mono text-slate-500">
                                        Authorization: Bearer kvq_A3kP9mN2...
                                    </code>
                                </div>
                                <div className="rounded-xl border border-slate-200 p-3 sm:p-4">
                                    <p className="mb-1.5 text-sm font-semibold text-slate-900">JWT token (from dashboard login)</p>
                                    <code className="block break-all rounded-lg bg-slate-50 px-3 py-2 text-xs font-mono text-slate-500">
                                        Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
                                    </code>
                                </div>
                            </div>
                        </section>

                        <section id="api-runs" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                API — Runs
                            </h2>
                            <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 px-3 sm:px-5">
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

                        <section id="api-events" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
                                API — Events
                            </h2>
                            <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 px-3 sm:px-5">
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

                        <section id="faq" className="mb-14 scroll-mt-24 sm:mb-16">
                            <h2 className="mb-1 border-b border-slate-100 pb-3 text-xl font-bold text-slate-900">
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
                                        a: 'Yes. The @trace decorator works with any Python function regardless of what AI framework is inside it. Model calls are captured through the provider libraries, and the LangChain callback handler adds tool calls. CrewAI has no dedicated integration yet.',
                                    },
                                    {
                                        q: 'Can I log events from async code?',
                                        a: 'Yes. The @trace decorator supports both sync and async functions. Use @kivviq.trace on any async def function and it works identically.',
                                    },
                                    {
                                        q: 'My runs appear empty — no events showing.',
                                        a: 'This means your agent ran but no events were logged. Make sure you installed the extra for your model provider (for example kivviq[anthropic] or kivviq[openai]) and that you are calling that provider\u2019s own client inside the decorated function. Streaming responses are not captured yet.',
                                    },
                                    {
                                        q: 'How do I add context like environment or model name?',
                                        a: 'Pass a metadata dict to start_run(). It appears in the run detail view.',
                                    },
                                    {
                                        q: 'Is data shared between API keys?',
                                        a: 'No. Each API key only has access to the runs it created. Kivviq enforces key-level isolation on every API endpoint.',
                                    },
                                ].map((item) => (
                                    <div key={item.q} className="rounded-xl border border-slate-200 p-4 sm:p-5">
                                        <p className="mb-2 text-sm font-semibold text-slate-900">{item.q}</p>
                                        <p className="text-sm leading-relaxed text-slate-500">{item.a}</p>
                                    </div>
                                ))}
                            </div>
                        </section>

                        <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 sm:p-6">
                            <p className="mb-2 text-base font-semibold text-slate-900">
                                Ready to trace your first agent?
                            </p>
                            <p className="mb-4 text-sm leading-relaxed text-slate-500">
                                Create a free account and get your API key in under a minute.
                            </p>
                            <div className="flex flex-col gap-2 sm:flex-row sm:gap-3">
                                <Link
                                    href="/register"
                                    className="inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700"
                                >
                                    Create free account
                                </Link>
                                <Link
                                    href="/login"
                                    className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 transition-colors hover:border-slate-300"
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
