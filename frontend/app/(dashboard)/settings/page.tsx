
'use client'

import Link from 'next/link'
import { useAuth } from '@/context/AuthContext'

export default function SettingsPage() {
    const { user } = useAuth()

    return (
        <div className="mx-auto w-full min-w-0 max-w-5xl space-y-5 overflow-x-hidden p-3 sm:space-y-7 sm:p-6 lg:p-8">

            {/* Page heading */}
            <div>
                <p className="text-xs font-semibold tracking-wide text-blue-600 sm:text-sm">
                    ACCOUNT
                </p>

                <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                    Settings
                </h1>

                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                    Manage your Kivviq account and review your security information.
                </p>
            </div>

            {/* Account information */}
            <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-lg font-bold text-blue-700 sm:h-11 sm:w-11">
                        {user?.email?.charAt(0).toUpperCase() || 'U'}
                    </div>

                    <div className="min-w-0">
                        <h2 className="font-semibold text-slate-900">
                            Account information
                        </h2>

                        <p className="text-sm text-slate-500">
                            Your signed-in Kivviq account
                        </p>
                    </div>
                </div>

                <div className="mt-5 border-t border-slate-100 pt-5 sm:mt-6">
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                        Email address
                    </p>

                    <p className="mt-2 break-all text-sm font-medium text-slate-800">
                        {user?.email || 'Not available'}
                    </p>
                </div>
            </section>

            {/* API key security */}
            <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                <h2 className="font-semibold text-slate-900">
                    API key security
                </h2>

                <p className="mt-2 text-sm leading-6 text-slate-500">
                    Kivviq API keys are displayed only once when generated. Store your
                    secret keys securely. You can manage, create, and revoke keys from
                    your API Keys dashboard.
                </p>

                <Link
                    href="/keys"
                    className="mt-4 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-blue-600 transition hover:text-blue-700"
                >
                    Manage API keys
                    <span aria-hidden="true">-&gt;</span>
                </Link>
            </section>

            {/* Product information */}
            <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
                <h2 className="font-semibold text-slate-900">
                    Product information
                </h2>

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                    <span className="text-sm text-slate-500">
                        Product
                    </span>

                    <span className="text-sm font-medium text-slate-800">
                        Kivviq
                    </span>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3">
                    <span className="text-sm text-slate-500">
                        Version
                    </span>

                    <span className="shrink-0 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
                        v0.1.0
                    </span>
                </div>
            </section>

        </div>
    )
}
