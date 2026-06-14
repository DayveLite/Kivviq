import type { RunStatus } from '@/lib/types';

interface StatusBadgeProps {
  status: RunStatus;
  size?: 'sm' | 'md';
}

type StyleConfig = {
  label: string;
  className: string;
  dotClassName: string;
};

const config: { [key in RunStatus]: StyleConfig } = {
  running: {
    label: 'Running',
    className: 'bg-purple-50 text-purple-700 border-purple-200',
    dotClassName: 'bg-purple-500 animate-pulse',
  },
  success: {
    label: 'Success',
    className: 'bg-green-50 text-green-700 border-green-200',
    dotClassName: 'bg-green-500',
  },
  error: {
    label: 'Error',
    className: 'bg-red-50 text-red-700 border-red-200',
    dotClassName: 'bg-red-500',
  },
};

export function StatusBadge({ status, size = 'md' }: StatusBadgeProps) {
  const { label, className, dotClassName } =
    config[status] ?? config.error;

  const sizeClass =
    size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-3 py-1 text-sm';

  return (
    <span
      className={`
        inline-flex items-center gap-1.5 rounded-full border font-medium
        ${sizeClass} ${className}
      `}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClassName}`}
      />
      {label}
    </span>
  );
}