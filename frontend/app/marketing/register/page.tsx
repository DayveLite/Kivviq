'use client'

import { useState, FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { register } from '@/lib/auth'
import { useAuth } from '@/context/AuthContext'
import { KivviqDemo } from '@/components/KivviqDemo'

export default function RegisterPage() {
  const router = useRouter()
  const { signIn } = useAuth()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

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
      {/* ── Left panel: Demo animation ─────────── */}
      <div className="hidden lg:flex flex-col w-[48%] bg-[#0D0D0D] relative overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage: `
              linear-gradient(#ffffff 1px, transparent 1px),
              linear-gradient(90deg, #ffffff 1px, transparent 1px)
            `,
            backgroundSize: '48px 48px',
          }}
        />

        <div className="relative z-10 flex flex-col h-full p-10">
          <Link href="/" className="flex items-center gap-2">
            <span className="text-orange-500 font-bold text-xl">Kivviq</span>
            <span className="text-[10px] font-mono text-orange-500/50 border border-orange-500/20 px-1.5 py-0.5 rounded">
              v0.1.0
            </span>
          </Link>

          <div className="flex-1 flex flex-col items-center justify-center">
            <div className="mb-10 text-center">
              <h2 className="text-2xl font-bold text-white mb-2">
                Debug faster. Ship better agents.
              </h2>
              <p className="text-sm text-white/40">
                Join developers who trace their AI agents with Kivviq.
              </p>
            </div>

            <KivviqDemo />
          </div>

          <div className="space-y-3">
            {[
              'Automatic OpenAI instrumentation',
              'Full execution timeline',
              'Token + latency tracking',
            ].map((item) => (
              <div key={item} className="flex items-center gap-3">
                <div className="w-4 h-4 rounded-full bg-orange-500/20 flex items-center justify-center shrink-0">
                  <span className="text-orange-400 text-[10px]">✓</span>
                </div>
                <span className="text-xs text-white/40">{item}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Right panel: Register form ─────────── */}
      <div className="flex-1 flex flex-col">
        <div className="lg:hidden px-8 pt-8">
          <Link href="/" className="text-orange-600 font-bold text-xl">
            Kivviq
          </Link>
        </div>

        <div className="flex-1 flex items-center justify-center px-8 py-12">
          <div className="w-full max-w-sm animate-fade-in-up">
            <div className="mb-8">
              <h1 className="text-2xl font-bold text-stone-900 mb-1">
                Create your account
              </h1>
              <p className="text-sm text-stone-500">
                Free forever. No credit card required.
              </p>
            </div>

            {error && (
              <div className="mb-6 px-4 py-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Email address
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  required
                  className="
                    w-full px-4 py-2.5 rounded-lg border border-stone-200
                    text-sm text-stone-900 placeholder-stone-400
                    focus:outline-none focus:ring-2 focus:ring-orange-500/20
                    focus:border-orange-500 transition-colors bg-white
                  "
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  required
                  minLength={8}
                  className="
                    w-full px-4 py-2.5 rounded-lg border border-stone-200
                    text-sm text-stone-900 placeholder-stone-400
                    focus:outline-none focus:ring-2 focus:ring-orange-500/20
                    focus:border-orange-500 transition-colors bg-white
                  "
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="
                  w-full py-2.5 px-4 rounded-lg mt-2
                  bg-orange-600 hover:bg-orange-700
                  text-white text-sm font-medium
                  transition-colors disabled:opacity-50
                  disabled:cursor-not-allowed
                "
              >
                {loading ? 'Creating account...' : 'Create free account'}
              </button>
            </form>

            <p className="mt-6 text-center text-xs text-stone-400">
              By registering, you get a free API key instantly.
            </p>

            <p className="mt-4 text-center text-sm text-stone-500">
              Already have an account?{' '}
              <Link
                href="/login"
                className="text-orange-600 hover:text-orange-700 font-medium"
              >
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}