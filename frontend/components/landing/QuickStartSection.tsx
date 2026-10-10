export function QuickStartSection() {
  return (
    <div id="quickstart" className="py-24 px-6 bg-slate-50 border-y border-slate-200">
      <div className="max-w-3xl mx-auto text-center">
        <p className="text-xs font-mono text-blue-500 uppercase tracking-widest mb-3">
          Quick start
        </p>
        <h2 className="text-3xl font-bold text-slate-900 tracking-tight mb-4">
          From zero to traces in 60 seconds
        </h2>
        <p className="text-slate-500 mb-12 text-sm">
          No config files. No YAML. No wrapper around your LLM client.
        </p>

        <div className="code-block text-left">
          <div className="px-4 py-3 border-b border-white/5 flex items-center gap-2">
            <div className="flex gap-1.5">
              <div className="w-2.5 h-2.5 rounded-full bg-[#FF5F57]" />
              <div className="w-2.5 h-2.5 rounded-full bg-[#FFBD2E]" />
              <div className="w-2.5 h-2.5 rounded-full bg-[#28C840]" />
            </div>
            <span className="ml-1 text-[10px] text-white/25 font-mono">terminal</span>
          </div>
          <div className="p-6 font-mono text-[13px] leading-[2.1]">
            <div>
              <span className="text-white/25">$</span>
              <span className="text-[#7DD3FC]"> pip install </span>
              <span className="text-[#FCD34D]">kivviq</span>
            </div>
            <div>
              <span className="text-white/25">$</span>
              <span className="text-[#7DD3FC]"> python </span>
              <span className="text-[#FCD34D]">my_agent.py</span>
            </div>
            <div className="text-[#34D399]">
              ✓ Run complete · 2.4s · 4 events captured
            </div>
            <div className="text-white/20 text-[11px]">
              → Open http://localhost:3000 to see the trace
            </div>
          </div>
        </div>

        <div className="mt-8">
          <a
            href="/instructions"
            className="inline-flex items-center gap-2 text-sm text-blue-600 hover:text-blue-700 font-medium transition-colors"
          >
            Read the full getting started guide →
          </a>
        </div>
      </div>
    </div>
  )
}