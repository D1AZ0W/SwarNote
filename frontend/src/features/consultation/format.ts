import { ApiError } from '@/lib/api'

export function formatClock(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds))
  const minutes = Math.floor(safeSeconds / 60)
  const seconds = safeSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function formatSignedTimestamp(iso: string | null): string {
  if (!iso) return ''
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed)
}

export function getErrorDetail(error: unknown, fallback = 'Request failed.'): string {
  if (error instanceof ApiError) {
    return error.detail
  }
  if (error instanceof Error && error.message) {
    return error.message
  }
  return fallback
}
