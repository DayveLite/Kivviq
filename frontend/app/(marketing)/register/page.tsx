'use client'

import { useState, FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { register } from '@/lib/auth'
import { useAuth } from '@/context/AuthContext'
import { KivviqDemo } from '@/components/KivviqDemo'

export default function RegisterPage() {
  const router     = useRouter()
  const { signIn } = useAuth()
  const [email, setEmail]       = useState('')
  const [password, setPassword] = useState('')
  const [error, setError]       = useState<string | null>(null)
  const [loading, setLoading]   = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const data = await register(email, password)
      signIn(data.token, data.user)
      router.push('/runs')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex">
      {/* Left — dark panel */}
      <div className="hidden lg:flex flex-col w-[46%] bg-[#0F172A] grid-bg relative overflow-hidden">
        <div className="absolute top-1/3 right-1/4 w-72 h-72 bg-purple-600/8 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-1/3 left-1/4 w-64 h-64 bg-blue-600/6 rounded-full blur-3xl pointer-events-none" />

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
                Debug faster. Ship better.
              </h2>
              <p className="text-sm text-white/35">
                Join developers who trace their AI agents with Kivviq.
              </p>
            </div>
            <KivviqDemo />
          </div>

          <div className="space-y-2.5">
            {[
              'Automatic OpenAI instrumentation',
              'Full execution timeline in seconds',
              'Token and latency tracking per step',
            ].map((item) => (
              <div key={item} className="flex items-center gap-2.5">
                <div className="w-4 h-4 rounded-full bg-blue-500/20 flex items-center justify-center shrink-0">
                  <span className="text-blue-400 text-[10px]">✓</span>
                </div>
                <span className="text-xs text-white/35">{item}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right — register form */}
      <div className="flex-1 flex flex-col bg-white">
        <div className="lg:hidden px-8 pt-8">
          <Link href="/" className="font-bold text-slate-900 text-xl">Kivviq</Link>
        </div>

        <div className="flex-1 flex items-center justify-center px-8 py-12">
          <div className="w-full max-w-sm animate-fade-up">
            <div className="mb-8">
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight mb-1">
                Create your account
              </h1>
              <p className="text-sm text-slate-500">
                Free. No credit card required.
              </p>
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
                  placeholder="Minimum 8 characters"
                  required
                  minLength={8}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-colors bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed mt-1"
              >
                {loading ? 'Creating account...' : 'Create free account'}
              </button>
            </form>

            <p className="mt-3 text-center text-xs text-slate-400">
              {/* A default API key is created automatically. */}
            </p>

            <p className="mt-5 text-center text-sm text-slate-500">
              Already have an account?{' '}
              <Link href="/login" className="text-blue-600 hover:text-blue-700 font-medium">
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}