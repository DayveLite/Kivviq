function Step({ number, title, code, description }: {
  number: string; title: string; code: string; description: string
}) {
  return (
    <div className="bg-white rounded-xl p-6 border border-slate-200">
      <div className="flex items-center gap-3 mb-4">
        <span className="text-xs font-mono font-bold text-blue-500">{number}</span>
        <div className="h-px flex-1 bg-slate-100" />
      </div>
      <h3 className="text-base font-semibold text-slate-900 mb-2">{title}</h3>
      <div className="bg-slate-900 rounded-lg px-3 py-2 mb-3 inline-block">
        <code className="text-blue-400 text-sm font-mono">{code}</code>
      </div>
      <p className="text-sm text-slate-500 leading-relaxed">{description}</p>
    </div>
  )
}

export function HowItWorksSection() {
  return (
    <div id="how-it-works" className="py-24 px-6 bg-slate-50 border-y border-slate-200">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-16">
          <p className="text-xs font-mono text-blue-500 uppercase tracking-widest mb-3">
            How it works
          </p>
          <h2 className="text-3xl font-bold text-slate-900 tracking-tight">
            Three steps to full observability
          </h2>
        </div>

        <div className="grid md:grid-cols-3 gap-6">
          <Step
            number="01"
            title="Install"
            code="pip install kivviq"
            description="One package. No config files. No changes to your existing code. TypeScript, Go, Java and C# SDKs are available from GitHub."
          />
          <Step
            number="02"
            title="Trace"
            code="@kivviq.trace"
            description="One decorator wraps your agent function. Every call inside is captured automatically."
          />
          <Step
            number="03"
            title="See"
            code="open /runs"
            description="Open the dashboard. See a complete timeline of every step your agent took."
          />
        </div>
      </div>
    </div>
  )
}