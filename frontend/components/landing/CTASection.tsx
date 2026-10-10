import Link from 'next/link'

export function CTASection() {
  return (
    <div>
      {/* CTA */}
      <div className="py-24 px-6 bg-[#0F172A] grid-bg relative overflow-hidden">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-40 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative max-w-2xl mx-auto text-center">
          <h2 className="text-4xl font-bold tracking-tight text-white mb-4 leading-tight">
            Start tracing your agents today.
          </h2>
          <p className="text-white/40 mb-10 text-sm leading-relaxed">
            Free. Open source. Works with any Python AI agent.
            No credit card required.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              href="/register"
              className="px-6 py-3 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 transition-colors text-sm"
            >
              Create free account
            </Link>
            <Link
              href="/instructions"
              className="px-6 py-3 border border-white/10 text-white/70 font-medium rounded-lg hover:border-white/20 hover:text-white transition-colors text-sm"
            >
              Read the docs
            </Link>
          </div>
        </div>
      </div>

      {/* Footer */}
      <footer className="border-t border-slate-200 py-8 px-6 bg-white">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="font-bold text-slate-900">Kivviq</span>
            <span className="text-xs text-slate-400">AI Agent Observability</span>
          </div>
          <div className="flex items-center gap-6 text-xs text-slate-400">
            <Link href="/docs" className="hover:text-slate-700 transition-colors">Docs</Link>
            <Link href="/instructions" className="hover:text-slate-700 transition-colors">Instructions</Link>
            <Link href="/login"  className="hover:text-slate-700 transition-colors">Sign in</Link>
            <span className="font-mono">v0.1.0</span>
          </div>
        </div>
      </footer>
    </div>
  )
}