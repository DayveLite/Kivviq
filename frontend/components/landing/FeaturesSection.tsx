function Feature({ icon, title, description }: {
  icon: string; title: string; description: string
}) {
  return (
    <div className="border border-slate-200 rounded-xl p-6 hover:border-blue-200 hover:bg-blue-50/30 transition-all duration-150 group">
      <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center mb-4 text-base group-hover:bg-blue-100 transition-colors">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-slate-900 mb-1.5">{title}</h3>
      <p className="text-sm text-slate-500 leading-relaxed">{description}</p>
    </div>
  )
}

export function FeaturesSection() {
  return (
    <div id="features" className="py-24 px-6 max-w-6xl mx-auto">
      <div className="text-center mb-16">
        <p className="text-xs font-mono text-blue-500 uppercase tracking-widest mb-3">
          Features
        </p>
        <h2 className="text-3xl font-bold text-slate-900 tracking-tight">
          Everything you need to debug AI agents
        </h2>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
        <Feature
          icon="↳"
          title="Full execution trace"
          description="Every LLM call, tool call, and response captured automatically with no manual logging."
        />
        <Feature
          icon="⏱"
          title="Latency and token tracking"
          description="See exactly how long each step took and how many tokens were consumed per call."
        />
        <Feature
          icon="⚡"
          title="Works with your model provider"
          description="OpenAI, Anthropic, Gemini, Mistral, Ollama and Bedrock are captured automatically in Python. Add @trace and you are done."
        />
        <Feature
          icon="🔍"
          title="Error tracing"
          description="When your agent fails, see the exact step that broke, the error type, and the full traceback."
        />
        <Feature
          icon="🔑"
          title="API key management"
          description="Generate, revoke, and manage multiple API keys from your dashboard settings."
        />
        <Feature
          icon="🛡"
          title="Scoped by API key"
          description="Each API key only sees its own runs. Data is never shared between keys or accounts."
        />
      </div>
    </div>
  )
}