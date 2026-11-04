
import type { Metadata } from 'next'
import './globals.css'
import { AuthProvider } from '@/context/AuthContext'

export const metadata: Metadata = {
  title: 'Kivviq — AI Agent Observability',
  description: 'See exactly what happened inside your AI agent.',
  verification: {
    google: '65GU7LkvzAUUHdieVqkEkGkgjFfLwDJhYiiwu0nxWCM',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body className="bg-white text-stone-900 antialiased">
        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  )
}
