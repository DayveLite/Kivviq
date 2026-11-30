import {
  LANGUAGES,
  OPENAI_COMPATIBLE,
  PROVIDERS,
  STATUS_LABEL,
} from '@/lib/integrations'

function Chip({ children }: { children: string }) {
  return (
    <span className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700">
      {children}
    </span>
  )
}

export function SupportSection() {
  return (
    <div id="integrations" className="py-24 px-6 max-w-6xl mx-auto">
      <div className="text-center mb-16">
        <p className="text-xs font-mono text-blue-500 uppercase tracking-widest mb-3">
          Integrations
        </p>
        <h2 className="text-3xl font-bold text-slate-900 tracking-tight">
          Your language. Your model provider.
        </h2>
        <p className="mt-3 text-sm text-slate-500 max-w-xl mx-auto leading-relaxed">
          Every provider is recorded in the same format, so a trace looks the
          same whichever model your agent called.
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">Languages</h3>
          <ul className="divide-y divide-slate-100">
            {LANGUAGES.map((lang) => (
              <li key={lang.name} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{lang.name}</p>
                  <p className="text-xs text-slate-500">{lang.how}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    lang.status === 'available'
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-50 text-slate-600 border border-slate-200'
                  }`}
                >
                  {STATUS_LABEL[lang.status]}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="border border-slate-200 rounded-xl p-6">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">AI models</h3>
          <div className="flex flex-wrap gap-2 mb-6">
            {PROVIDERS.map((name) => (
              <Chip key={name}>{name}</Chip>
            ))}
          </div>
          <p className="text-xs text-slate-500 mb-3">
            Also recorded through the OpenAI client by changing its base URL:
          </p>
          <div className="flex flex-wrap gap-2">
            {OPENAI_COMPATIBLE.map((name) => (
              <Chip key={name}>{name}</Chip>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
