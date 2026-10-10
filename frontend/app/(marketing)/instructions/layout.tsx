import type { Metadata } from 'next'

export const metadata: Metadata = {
    title: 'Instructions — Kivviq Developer Guide',
    description: 'Learn how to install Kivviq, trace your first AI agent, and use the full SDK.',
}

export default function InstructionsLayout({
    children,
}: {
    children: React.ReactNode
}) {
    return <>{children}</>
}