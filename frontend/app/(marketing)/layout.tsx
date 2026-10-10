import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Kivviq — AI Agent Observability',
  description: 'See exactly what happened inside your AI agent.',
}

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return <>{children}</>
}