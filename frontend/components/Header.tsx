
'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useAuth } from '@/context/AuthContext'

export function Header() {
  const { user, signOut } = useAuth()

  return (
    <header className="relative z-30 flex h-14 w-full shrink-0 items-center border-b border-slate-200/80 bg-white/95 px-3 sm:h-16 sm:px-6 lg:px-8">
      <Link
        href="/overview"
        aria-label="Kivviq overview"
        className="flex min-w-0 shrink-0 items-center"
      >
        <Image
          src="/kivviq-logo.svg"
          alt="Kivviq"
          width={144}
          height={40}
          priority
          className="h-8 w-auto object-contain sm:h-9"
        />
      </Link>

      <span className="ml-3 shrink-0 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-600 sm:px-2.5 sm:py-1 sm:text-[11px]">
        v0.1.0
      </span>

      <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-5">
        {user && (
          <span
            title={user.email}
            className="hidden max-w-[220px] truncate text-sm text-slate-500 md:block lg:max-w-xs"
          >
            {user.email}
          </span>
        )}

        <button
          onClick={signOut}
          className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg px-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-blue-600 sm:px-3 sm:text-sm"
        >
          Sign out
        </button>
      </div>
    </header>
  )
}
