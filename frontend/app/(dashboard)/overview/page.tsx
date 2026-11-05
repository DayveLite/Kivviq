
'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { getRuns, getRun } from '@/lib/api'
import type { Run, RunDetail } from '@/lib/types'

function formatDuration(ms: number) {
    if (ms < 1000) return `${Math.round(ms)} ms`
    return `${(ms / 1000).toFixed(2)} s`
}

function formatDate(value: string) {
    return new Date(value).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    })
}

function MetricCard({
    label,
    value,
    description,
    icon,
}: {
    label: string
    value: string
    description: string
    icon: string
}) {
    return (
        <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 text-xs font-medium text-slate-500 sm:text-sm">
                    {label}
                </p>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-lg font-bold text-blue-600 sm:h-10 sm:w-10">
                    {icon}
                </span>
            </div>
            <p className="mt-3 break-words text-2xl font-bold tracking-tight text-slate-900 sm:mt-4 sm:text-3xl">
                {value}
            </p>
            <p className="mt-1 text-[11px] text-slate-400 sm:text-xs">
                {description}
            </p>
        </div>
    )
}

function ActivityChart({ runs }: { runs: Run[] }) {
    const points = useMemo(() => {
        const now = new Date()

        const buckets = Array.from({ length: 7 }, (_, index) => {
            const date = new Date(now)
            date.setDate(now.getDate() - (6 - index))

            return {
                label: date.toLocaleDateString(undefined, { weekday: 'short' }),
                date: date.toDateString(),
                count: 0,
            }
        })

        runs.forEach((run) => {
            const date = new Date(run.created_at).toDateString()
            const bucket = buckets.find((item) => item.date === date)
            if (bucket) bucket.count += 1
        })

        return buckets
    }, [runs])

    const max = Math.max(...points.map((point) => point.count), 1)

    const coordinates = points.map((point, index) => ({
        x: 30 + index * 85,
        y: 145 - (point.count / max) * 110,
    }))

    const path = coordinates
        .map((point, index) =>
            `${index === 0 ? 'M' : 'L'} ${point.x} ${point.y}`
        )
        .join(' ')

    return (
        <div className="w-full min-w-0">
            <svg
                viewBox="0 0 570 190"
                role="img"
                aria-label="Daily run activity over the last seven days"
                className="block h-auto w-full"
            >
                {[35, 75, 115, 155].map((y) => (
                    <line
                        key={y}
                        x1="20"
                        y1={y}
                        x2="550"
                        y2={y}
                        stroke="#E2E8F0"
                        strokeDasharray="4 5"
                    />
                ))}

                <path
                    d={`${path} L 540 155 L 30 155 Z`}
                    fill="url(#activityGradient)"
                    opacity="0.15"
                />

                <path
                    d={path}
                    fill="none"
                    stroke="#6366F1"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />

                {coordinates.map((point, index) => (
                    <circle
                        key={index}
                        cx={point.x}
                        cy={point.y}
                        r="4"
                        fill="#6366F1"
                        stroke="white"
                        strokeWidth="2"
                    />
                ))}

                <defs>
                    <linearGradient id="activityGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#6366F1" />
                        <stop offset="100%" stopColor="#6366F1" stopOpacity="0" />
                    </linearGradient>
                </defs>

                {points.map((point, index) => (
                    <text
                        key={point.date}
                        x={coordinates[index].x}
                        y="180"
                        textAnchor="middle"
                        fontSize="11"
                        fill="#94A3B8"
                    >
                        {point.label}
                    </text>
                ))}
            </svg>
        </div>
    )
}

export default function OverviewPage() {
    const [runs, setRuns] = useState<Run[]>([])
    const [details, setDetails] = useState<RunDetail[]>([])
    const [total, setTotal] = useState(0)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    async function loadDashboard() {
        setLoading(true)
        setError('')

        try {
            const response = await getRuns(0, 50)

            setRuns(response.runs)
            setTotal(response.total)

            const detailResults = await Promise.allSettled(
                response.runs.slice(0, 10).map((run) => getRun(run.id))
            )

            setDetails(
                detailResults
                    .filter(
                        (result): result is PromiseFulfilledResult<RunDetail> =>
                            result.status === 'fulfilled'
                    )
                    .map((result) => result.value)
            )
        } catch (err) {
            setError(
                err instanceof Error ? err.message : 'Unable to load dashboard data.'
            )
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadDashboard()
    }, [])

    const successfulRuns = runs.filter(
        (run) => run.status === 'success'
    ).length

    const completedRuns = runs.filter(
        (run) => run.status === 'success' || run.status === 'error'
    ).length

    const successRate = completedRuns
        ? `${Math.round((successfulRuns / completedRuns) * 100)}%`
        : '...'

    const durations = runs
        .filter((run) => run.ended_at)
        .map(
            (run) =>
                new Date(run.ended_at!).getTime() -
                new Date(run.started_at).getTime()
        )
        .filter((duration) => duration >= 0)

    const averageDuration = durations.length
        ? formatDuration(
            durations.reduce((sum, duration) => sum + duration, 0) /
            durations.length
        )
        : '...'

    const totalEvents = details.reduce(
        (sum, detail) => sum + detail.summary.total_events,
        0
    )

    return (
        <div className="mx-auto w-full max-w-[1600px] min-w-0 space-y-5 overflow-x-hidden p-3 pb-6 sm:space-y-7 sm:p-6 lg:p-8">
            {/* Hero */}
            <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 p-5 text-white shadow-lg sm:rounded-3xl sm:p-8">
                <div className="relative z-10 max-w-2xl">
                    <p className="text-xs font-medium tracking-wide text-blue-100 sm:text-sm">
                        KIVVIQ OBSERVABILITY
                    </p>

                    <h1 className="mt-3 text-2xl font-bold leading-tight tracking-tight sm:text-4xl">
                        Your AI agents, in full view.
                    </h1>

                    <p className="mt-3 max-w-xl text-sm leading-6 text-blue-100 sm:text-base sm:leading-7">
                        Trace every run, inspect execution events, and understand exactly
                        what happened inside your AI agents.
                    </p>

                    <Link
                        href="/runs"
                        className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-white px-5 py-3 text-sm font-semibold text-blue-700 shadow-sm transition hover:bg-blue-50 sm:mt-6"
                    >
                        Explore runs -&gt;
                    </Link>
                </div>

                <div className="pointer-events-none absolute -right-16 -top-28 h-80 w-80 rounded-full border-[45px] border-white/10" />
                <div className="pointer-events-none absolute -bottom-40 right-32 h-80 w-80 rounded-full border-[35px] border-white/10" />
            </section>

            {/* Error */}
            {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                    {error}
                    <button
                        onClick={loadDashboard}
                        className="ml-3 font-semibold underline"
                    >
                        Retry
                    </button>
                </div>
            )}

            {/* Metrics */}
            <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                <MetricCard
                    label="Total Runs"
                    value={loading ? '...' : total.toLocaleString()}
                    description="All recorded runs"
                    icon="R"
                />

                <MetricCard
                    label="Success Rate"
                    value={loading ? '...' : successRate}
                    description="Based on loaded runs"
                    icon="%"
                />

                <MetricCard
                    label="Avg. Duration"
                    value={loading ? '...' : averageDuration}
                    description="Completed loaded runs"
                    icon="ms"
                />

                <MetricCard
                    label="Events Inspected"
                    value={loading ? '...' : totalEvents.toLocaleString()}
                    description={`Across ${details.length} inspected runs`}
                    icon="#"
                />
            </section>

            {/* Activity and actions */}
            <section className="grid min-w-0 grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px] xl:gap-6">
                <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
                    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 sm:mb-6">
                        <div>
                            <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                                Run Activity
                            </h2>
                            <p className="mt-1 text-xs text-slate-400 sm:text-sm">
                                Recorded runs over the last seven days
                            </p>
                        </div>

                        <span className="shrink-0 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-600">
                            Last 7 days
                        </span>
                    </div>

                    {loading ? (
                        <div className="flex h-48 items-center justify-center text-sm text-slate-400">
                            Loading activity...
                        </div>
                    ) : (
                        <ActivityChart runs={runs} />
                    )}
                </div>

                <div className="min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6">
                    <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                        Quick Actions
                    </h2>

                    <p className="mt-1 text-xs text-slate-400 sm:text-sm">
                        Get more from Kivviq
                    </p>

                    <div className="mt-4 space-y-3 sm:mt-5">
                        <Link
                            href="/keys"
                            className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 p-3 transition hover:border-blue-300 hover:bg-blue-50/50 sm:p-4"
                        >
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-lg font-bold text-blue-600">
                                K
                            </span>

                            <span className="min-w-0">
                                <span className="block text-sm font-semibold text-slate-800">
                                    Manage API Keys
                                </span>
                                <span className="mt-1 block text-xs text-slate-400">
                                    Create and manage SDK keys
                                </span>
                            </span>
                        </Link>

                        <Link
                            href="/instructions"
                            className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 p-3 transition hover:border-purple-300 hover:bg-purple-50/50 sm:p-4"
                        >
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-purple-50 text-lg font-bold text-purple-600">
                                D
                            </span>

                            <span className="min-w-0">
                                <span className="block text-sm font-semibold text-slate-800">
                                    Documentation
                                </span>
                                <span className="mt-1 block text-xs text-slate-400">
                                    Integrate Kivviq into your agent
                                </span>
                            </span>
                        </Link>
                    </div>

                    <div className="mt-4 rounded-xl bg-gradient-to-br from-slate-900 to-indigo-950 p-4 text-white sm:mt-5 sm:p-5">
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-300 sm:text-xs">
                            Developer infrastructure
                        </p>

                        <p className="mt-2 text-base font-bold sm:text-lg">
                            Trace the run, not just the final answer.
                        </p>

                        <p className="mt-2 text-xs leading-5 text-slate-300 sm:leading-6">
                            Understand the execution path behind your AI agents.
                        </p>
                    </div>
                </div>
            </section>

            {/* Recent runs */}
            <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 sm:px-6 sm:py-5">
                    <div>
                        <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                            Recent Runs
                        </h2>

                        <p className="mt-1 text-xs text-slate-400 sm:text-sm">
                            Your latest agent executions
                        </p>
                    </div>

                    <Link
                        href="/runs"
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700 sm:text-sm"
                    >
                        View all -&gt;
                    </Link>
                </div>

                {loading ? (
                    <p className="p-8 text-center text-sm text-slate-400">
                        Loading recent runs...
                    </p>
                ) : runs.length === 0 ? (
                    <div className="p-6 text-center sm:p-10">
                        <p className="font-semibold text-slate-700">
                            No runs recorded yet
                        </p>

                        <p className="mt-2 text-sm text-slate-400">
                            Connect your first AI agent to start seeing execution data.
                        </p>

                        <Link
                            href="/instructions"
                            className="mt-4 inline-block text-sm font-semibold text-blue-600"
                        >
                            Read the integration guide -&gt;
                        </Link>
                    </div>
                ) : (
                    <div className="w-full overflow-x-auto">
                        <table className="w-full min-w-[600px] text-left text-sm">
                            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                                <tr>
                                    <th className="px-4 py-4 font-semibold sm:px-6">Run</th>
                                    <th className="px-4 py-4 font-semibold sm:px-6">Status</th>
                                    <th className="px-4 py-4 font-semibold sm:px-6">Started</th>
                                    <th className="px-4 py-4 font-semibold sm:px-6">Duration</th>
                                </tr>
                            </thead>

                            <tbody className="divide-y divide-slate-100">
                                {runs.slice(0, 5).map((run) => {
                                    const duration = run.ended_at
                                        ? new Date(run.ended_at).getTime() -
                                        new Date(run.started_at).getTime()
                                        : null

                                    return (
                                        <tr key={run.id} className="transition hover:bg-slate-50">
                                            <td className="px-4 py-4 sm:px-6">
                                                <Link
                                                    href={`/runs/${run.id}`}
                                                    className="font-semibold text-slate-800 hover:text-blue-600"
                                                >
                                                    {run.name || 'Untitled run'}
                                                </Link>

                                                <p className="mt-1 font-mono text-xs text-slate-400">
                                                    {run.id.slice(0, 8)}
                                                </p>
                                            </td>

                                            <td className="px-4 py-4 sm:px-6">
                                                <span
                                                    className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${run.status === 'success'
                                                        ? 'bg-emerald-50 text-emerald-700'
                                                        : run.status === 'error'
                                                            ? 'bg-red-50 text-red-700'
                                                            : 'bg-blue-50 text-blue-700'
                                                        }`}
                                                >
                                                    {run.status}
                                                </span>
                                            </td>

                                            <td className="whitespace-nowrap px-4 py-4 text-slate-500 sm:px-6">
                                                {formatDate(run.started_at)}
                                            </td>

                                            <td className="whitespace-nowrap px-4 py-4 text-slate-500 sm:px-6">
                                                {duration === null
                                                    ? 'In progress'
                                                    : formatDuration(duration)}
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    )
}
