'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'

export function LandingNav() {
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const fn = () => setScrolled(window.scrollY > 24)
    window.addEventListener('scroll', fn)
    return () => window.removeEventListener('scroll', fn)
  }, [])

  return (
    <nav
      className={`
        fixed top-0 left-0 right-0 z-50 transition-all duration-200
        ${scrolled
          ? 'bg-white/95 backdrop-blur-sm border-b border-slate-200 shadow-sm'
          : 'bg-transparent'
        }
      `}
    >
      <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2">
          <span className="font-bold text-xl tracking-tight text-white">
            Kivviq
          </span>
          <span
            className={`
              text-[10px] font-mono px-1.5 py-0.5 rounded border
              transition-colors duration-200
              ${scrolled
                ? 'bg-blue-50 text-blue-600 border-blue-100'
                : 'bg-white/10 text-white/60 border-white/10'
              }
            `}
          >
            v0.1.0
          </span>
        </Link>

        <div className="hidden md:flex items-center gap-8">
          {[
            { label: 'How it works', href: '/#how-it-works' },
            { label: 'Docs',         href: '/docs' },
            { label: 'Instructions', href: '/instructions' },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`
                text-sm transition-colors duration-150
                ${scrolled ? 'text-slate-500 hover:text-slate-900' : 'text-white/60 hover:text-white'}
              `}
            >
              {item.label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/login"
            className={`
              text-sm font-medium transition-colors
              ${scrolled ? 'text-slate-600 hover:text-slate-900' : 'text-white/70 hover:text-white'}
            `}
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="text-sm font-medium px-4 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
          >
            Get started
          </Link>
        </div>
      </div>
    </nav>
  )
}