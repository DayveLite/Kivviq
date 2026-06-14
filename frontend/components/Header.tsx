import Link from 'next/link';

export function Header() {
  return (
    <header className="h-14 border-b border-stone-200 bg-white flex items-center px-6 shrink-0">
      <Link
        href="/runs"
        className="flex items-center gap-2.5 select-none"
      >
        <span className="text-orange-600 font-bold text-xl tracking-tight">
          Kivviq
        </span>
      </Link>

      <span className="ml-3 text-xs text-stone-400 font-mono bg-stone-100 px-2 py-0.5 rounded">
        v0.1.0
      </span>

      <div className="ml-auto flex items-center gap-2">
        <span className="text-xs text-stone-400">
          AI Agent Observability
        </span>
      </div>
    </header>
  );
}