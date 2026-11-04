/**
 * Utility functions for the Kivviq dashboard.
 * Pure functions — no React, no Next.js.
 */

/**
 * Format milliseconds to a human-readable duration.
 * Examples: "250ms", "1.2s", "2m 30s"
 */
export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—'

  if (ms < 1000) return `${ms}ms`

  const seconds = ms / 1000
  if (seconds < 60) return `${seconds.toFixed(1)}s`

  const minutes = Math.floor(seconds / 60)
  const remainingSeconds = Math.floor(seconds % 60)
  return `${minutes}m ${remainingSeconds}s`
}

/**
 * Format an ISO datetime string to HH:MM:SS.
 * Example: "14:25:43"
 */
export function formatTime(isoString: string | null | undefined): string {
  if (!isoString) return '—'
  const date = new Date(isoString)
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
}

/**
 * Format an ISO datetime string to "Jan 15, 14:25".
 */
export function formatDateTime(
  isoString: string | null | undefined
): string {
  if (!isoString) return '—'
  const date = new Date(isoString)
  const dateStr = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
  const timeStr = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
  return `${dateStr}, ${timeStr}`
}

/**
 * Calculate duration between two ISO timestamps in milliseconds.
 */
export function calcDurationMs(
  start: string | null | undefined,
  end: string | null | undefined
): number | null {
  if (!start || !end) return null
  return new Date(end).getTime() - new Date(start).getTime()
}

/**
 * Format a value as pretty-printed JSON string.
 */
export function formatJSON(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2)
  } catch {
    return String(value)
  }
}

/**
 * Return a human-readable label for an event type.
 */
export function getEventTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    LLM_CALL: 'LLM Call',
    TOOL_CALL: 'Tool Call',
    USER_INPUT: 'User Input',
    OUTPUT: 'Output',
    ERROR: 'Error',
  }
  return labels[type] ?? type
}

/**
 * Return a relative time string.
 * Examples: "just now", "5m ago", "2h ago", "3d ago"
 */
export function getRelativeTime(isoString: string): string {
  const diffMs = Date.now() - new Date(isoString).getTime()
  const diffSeconds = Math.floor(diffMs / 1000)
  const diffMinutes = Math.floor(diffSeconds / 60)
  const diffHours = Math.floor(diffMinutes / 60)
  const diffDays = Math.floor(diffHours / 24)

  if (diffSeconds < 60) return 'just now'
  if (diffMinutes < 60) return `${diffMinutes}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  return `${diffDays}d ago`
}

/**
 * Truncate a string to maxLength characters.
 * Appends "..." if truncated.
 *
 * Examples:
 *   truncate("hello world", 5)  → "hello..."
 *   truncate("hello", 10)       → "hello"
 */
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text
  return text.slice(0, maxLength) + '...'
}