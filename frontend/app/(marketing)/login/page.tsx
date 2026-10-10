'use client'

import { useState, FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { login } from '@/lib/auth'
import { useAuth } from '@/context/AuthContext'
import { KivviqDemo } from '@/components/KivviqDemo'

export default function LoginPage() {
  const router      = useRouter()
  const { signIn }  = useAuth()
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [error, setError]       = useState<string | null>(null)
  const [loading, setLoading]   = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const data = await login(email, password)
      signIn(data.token, data.user)
      router.push('/runs')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex">
      {/* Left — dark panel with animated demo */}
      <div className="hidden lg:flex flex-col w-[46%] bg-[#0F172A] grid-bg relative overflow-hidden">
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-80 h-80 bg-blue-600/8 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col h-full p-10">
          <Link href="/" className="flex items-center gap-2">
            <span className="text-white font-bold text-xl tracking-tight">Kivviq</span>
            <span className="text-[10px] font-mono text-white/30 border border-white/10 px-1.5 py-0.5 rounded">
              v0.1.0
            </span>
          </Link>

          <div className="flex-1 flex flex-col items-center justify-center">
            <div className="mb-10 text-center">
              <h2 className="text-xl font-bold text-white mb-2 tracking-tight">
                See inside your AI agents
              </h2>
              <p className="text-sm text-white/35">
                Every call. Every token. Every step.
              </p>
            </div>
            <KivviqDemo />
          </div>

          <p className="text-xs text-white/15 text-center font-mono">
            "I finally know what my agent is actually doing."
          </p>
        </div>
      </div>

      {/* Right — login form */}
      <div className="flex-1 flex flex-col bg-white">
        <div className="lg:hidden px-8 pt-8">
          <Link href="/" className="font-bold text-slate-900 text-xl">Kivviq</Link>
        </div>

        <div className="flex-1 flex items-center justify-center px-8 py-12">
          <div className="w-full max-w-sm animate-fade-up">
            <div className="mb-8">
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight mb-1">
                Welcome back
              </h1>
              <p className="text-sm text-slate-500">Sign in to your Kivviq account</p>
            </div>

            {error && (
              <div className="mb-5 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Email address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  required
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed mt-1"
              >
                {loading ? 'Signing in...' : 'Sign in'}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-slate-500">
              No account?{' '}
              <Link href="/register" className="text-blue-600 hover:text-blue-700 font-medium">
                Create one free
              </Link>
            </p>

            {/* Quick start hint */}
            <div className="mt-8 pt-6 border-t border-slate-100">
              <div className="code-block rounded-lg">
                <div className="px-4 py-2 border-b border-white/5 flex items-center gap-1.5">
                  <div className="w-2 h-2 rounded-full bg-[#FF5F57]" />
                  <div className="w-2 h-2 rounded-full bg-[#FFBD2E]" />
                  <div className="w-2 h-2 rounded-full bg-[#28C840]" />
                </div>
                <div className="px-4 py-3 text-[11px] font-mono">
                  <span className="text-white/25">$</span>
                  <span className="text-[#7DD3FC]"> pip install </span>
                  <span className="text-blue-400">kivviq</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}