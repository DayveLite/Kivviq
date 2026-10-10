import type { RunStatus } from '@/lib/types'

interface StatusBadgeProps {
  status: RunStatus
  size?: 'sm' | 'md'
}

const config: Record<RunStatus, { label: string; className: string; dotClassName: string }> = {
  running: {
    label: 'Running',
    className: 'bg-purple-50 text-purple-700 border-purple-200',
    dotClassName: 'bg-purple-500 animate-pulse-soft',
  },
  success: {
    label: 'Success',
    className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotClassName: 'bg-emerald-500',
  },
  error: {
    label: 'Error',
    className: 'bg-red-50 text-red-600 border-red-200',
    dotClassName: 'bg-red-500',
  },
}

export function StatusBadge({ status, size = 'md' }: StatusBadgeProps) {
  const { label, className, dotClassName } = config[status] ?? config.error
  const sizeClass = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs'

  return (
    <span
      className={`
        inline-flex items-center gap-1.5 rounded-full border font-medium
        tracking-wide ${sizeClass} ${className}
      `}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClassName}`} />
      {label}
    </span>
  )
}