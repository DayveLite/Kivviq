'use client'

import Link from 'next/link'
import { useAuth } from '@/context/AuthContext'

export function Header() {
  const { user, signOut } = useAuth()

  return (
    <header className="h-14 border-b border-slate-200 bg-white flex items-center px-6 shrink-0">
      <Link href="/runs" className="flex items-center gap-2">
        <span className="font-bold text-xl tracking-tight text-slate-900">
          Kivviq
        </span>
      </Link>

      <span className="ml-2.5 text-[10px] font-mono bg-blue-50 text-blue-600 border border-blue-100 px-1.5 py-0.5 rounded">
        v0.1.0
      </span>

      <div className="ml-auto flex items-center gap-5">
        {user && (
          <span className="text-xs text-slate-400 hidden md:block font-mono">
            {user.email}
          </span>
        )}
        <button
          onClick={signOut}
          className="text-xs text-slate-500 hover:text-slate-900 transition-colors font-medium"
        >
          Sign out
        </button>
      </div>
    </header>
  )
}