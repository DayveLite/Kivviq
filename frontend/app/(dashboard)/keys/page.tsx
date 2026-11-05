
'use client'

import { useEffect, useState } from 'react'
import {
    getAPIKeys,
    createAPIKey,
    revokeAPIKey,
    type APIKey,
    type CreatedAPIKey,
} from '@/lib/api'

function dateLabel(value: string | null) {
    if (!value) return 'Never'

    return new Date(value).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
    })
}

export default function APIKeysPage() {
    const [keys, setKeys] = useState<APIKey[]>([])
    const [name, setName] = useState('')
    const [createdKey, setCreatedKey] = useState<CreatedAPIKey | null>(null)
    const [loading, setLoading] = useState(true)
    const [creating, setCreating] = useState(false)
    const [copied, setCopied] = useState(false)
    const [error, setError] = useState('')
    const [message, setMessage] = useState('')

    async function loadKeys() {
        setLoading(true)
        setError('')

        try {
            const response = await getAPIKeys()
            setKeys(response.keys)
        } catch (err) {
            setError(
                err instanceof Error ? err.message : 'Unable to load API keys.'
            )
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadKeys()
    }, [])

    async function handleCreate(event: React.FormEvent) {
        event.preventDefault()

        if (!name.trim()) {
            setError('Enter a name for your API key.')
            return
        }

        setCreating(true)
        setError('')
        setMessage('')
        setCreatedKey(null)
        setCopied(false)

        try {
            const result = await createAPIKey(name.trim())

            // The raw secret exists only in component memory.
            setCreatedKey(result)
            setName('')
            await loadKeys()
        } catch (err) {
            setError(
                err instanceof Error ? err.message : 'Unable to create API key.'
            )
        } finally {
            setCreating(false)
        }
    }

    async function handleCopy() {
        if (!createdKey) return

        try {
            await navigator.clipboard.writeText(createdKey.key)
            setCopied(true)
        } catch {
            setError('Clipboard access failed. Select and copy the key manually.')
        }
    }

    async function handleRevoke(key: APIKey) {
        if (!key.is_active) return

        const confirmed = window.confirm(
            `Revoke "${key.name}"? Applications using this key will lose access.`
        )

        if (!confirmed) return

        setError('')
        setMessage('')

        try {
            await revokeAPIKey(key.id)
            setMessage(`${key.name} has been revoked.`)
            await loadKeys()
        } catch (err) {
            setError(
                err instanceof Error ? err.message : 'Unable to revoke API key.'
            )
        }
    }

    const activeCount = keys.filter((key) => key.is_active).length

    return (
        <div className="mx-auto w-full min-w-0 max-w-[1400px] space-y-5 overflow-x-hidden p-3 sm:space-y-7 sm:p-6 lg:p-8">
            <div className="min-w-0">
                <p className="text-xs font-semibold tracking-wide text-blue-600 sm:text-sm">
                    DEVELOPER SETTINGS
                </p>

                <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                    API Keys
                </h1>

                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                    Create and manage the keys your AI agents use to send execution
                    data to Kivviq.
                </p>
            </div>

            {error && (
                <div
                    role="alert"
                    className="break-words rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 sm:p-4"
                >
                    {error}
                </div>
            )}

            {message && (
                <div
                    role="status"
                    className="break-words rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700 sm:p-4"
                >
                    {message}
                </div>
            )}

            <div className="grid min-w-0 grid-cols-2 gap-3 sm:gap-4">
                <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
                    <p className="text-xs text-slate-500 sm:text-sm">
                        Total API Keys
                    </p>

                    <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900 sm:mt-3 sm:text-3xl">
                        {loading ? '...' : keys.length}
                    </p>
                </div>

                <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm sm:p-5">
                    <p className="text-xs text-slate-500 sm:text-sm">
                        Active API Keys
                    </p>

                    <p className="mt-2 text-2xl font-bold tabular-nums text-emerald-600 sm:mt-3 sm:text-3xl">
                        {loading ? '...' : activeCount}
                    </p>
                </div>
            </div>

            <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                    Generate a new API key
                </h2>

                <p className="mt-1 text-sm leading-6 text-slate-500">
                    Give each application or environment its own key.
                </p>

                <form
                    onSubmit={handleCreate}
                    className="mt-5 flex min-w-0 flex-col gap-3 sm:flex-row"
                >
                    <input
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        placeholder="e.g. Production Agent, Development..."
                        maxLength={100}
                        aria-label="API key name"
                        className="min-h-12 w-full min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-blue-400 focus:bg-white focus:ring-2 focus:ring-blue-100"
                    />

                    <button
                        type="submit"
                        disabled={creating || !name.trim()}
                        className="min-h-12 w-full shrink-0 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:px-6"
                    >
                        {creating ? 'Generating...' : '+ Generate API Key'}
                    </button>
                </form>

                {createdKey && (
                    <div className="mt-5 min-w-0 rounded-xl border border-emerald-200 bg-emerald-50 p-3 sm:p-4">
                        <p className="font-semibold text-emerald-800">
                            API key generated successfully
                        </p>

                        <p className="mt-1 text-sm leading-5 text-emerald-700">
                            Copy this secret now. It will not be shown again.
                        </p>

                        <div className="mt-4 flex min-w-0 flex-col gap-2 sm:flex-row">
                            <input
                                readOnly
                                value={createdKey.key}
                                aria-label="Generated API key"
                                className="min-h-12 w-full min-w-0 flex-1 rounded-lg border border-emerald-200 bg-white px-3 py-3 font-mono text-xs text-slate-800"
                            />

                            <button
                                onClick={handleCopy}
                                type="button"
                                className="min-h-12 w-full shrink-0 rounded-lg bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 sm:w-auto"
                            >
                                {copied ? 'Copied!' : 'Copy key'}
                            </button>
                        </div>

                        <button
                            onClick={() => {
                                setCreatedKey(null)
                                setCopied(false)
                            }}
                            type="button"
                            className="mt-4 min-h-10 text-xs font-semibold text-emerald-800 underline"
                        >
                            Close secret display
                        </button>
                    </div>
                )}

                <p className="mt-4 text-xs leading-5 text-slate-400">
                    Keep your API keys private. Never commit them to source control
                    or expose them in browser-side application code.
                </p>
            </section>

            <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="border-b border-slate-100 p-4 sm:px-6 sm:py-5">
                    <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                        Your API Keys
                    </h2>

                    <p className="mt-1 text-sm text-slate-500">
                        Manage keys associated with your account.
                    </p>
                </div>

                {loading ? (
                    <p className="p-8 text-center text-sm text-slate-400">
                        Loading API keys...
                    </p>
                ) : keys.length === 0 ? (
                    <div className="p-8 text-center sm:p-10">
                        <p className="font-semibold text-slate-700">
                            No API keys yet
                        </p>

                        <p className="mt-2 text-sm leading-6 text-slate-400">
                            Generate your first key to connect an AI agent.
                        </p>
                    </div>
                ) : (
                    <div className="w-full overflow-x-auto overscroll-x-contain">
                        <table className="w-full min-w-[650px] text-left text-sm">
                            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-400">
                                <tr>
                                    <th className="whitespace-nowrap px-6 py-4">Name</th>
                                    <th className="whitespace-nowrap px-6 py-4">Key Prefix</th>
                                    <th className="whitespace-nowrap px-6 py-4">Status</th>
                                    <th className="whitespace-nowrap px-6 py-4">Created</th>
                                    <th className="whitespace-nowrap px-6 py-4">Last Used</th>
                                    <th className="whitespace-nowrap px-6 py-4">Action</th>
                                </tr>
                            </thead>

                            <tbody className="divide-y divide-slate-100">
                                {keys.map((key) => (
                                    <tr key={key.id} className="transition hover:bg-slate-50">
                                        <td className="whitespace-nowrap px-6 py-4 font-semibold text-slate-800">
                                            {key.name}
                                        </td>

                                        <td className="whitespace-nowrap px-6 py-4 font-mono text-xs text-slate-500">
                                            {key.key_prefix}...
                                        </td>

                                        <td className="whitespace-nowrap px-6 py-4">
                                            <span
                                                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                                                    key.is_active
                                                        ? 'bg-emerald-50 text-emerald-700'
                                                        : 'bg-slate-100 text-slate-500'
                                                }`}
                                            >
                                                {key.is_active ? 'Active' : 'Revoked'}
                                            </span>
                                        </td>

                                        <td className="whitespace-nowrap px-6 py-4 text-slate-500">
                                            {dateLabel(key.created_at)}
                                        </td>

                                        <td className="whitespace-nowrap px-6 py-4 text-slate-500">
                                            {dateLabel(key.last_used_at)}
                                        </td>

                                        <td className="whitespace-nowrap px-6 py-4">
                                            {key.is_active ? (
                                                <button
                                                    onClick={() => handleRevoke(key)}
                                                    className="min-h-10 font-semibold text-red-600 hover:text-red-800"
                                                >
                                                    Revoke
                                                </button>
                                            ) : (
                                                <span className="text-xs text-slate-400">
                                                    Revoked
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    )
}
