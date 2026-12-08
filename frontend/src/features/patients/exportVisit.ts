import { ApiError } from '@/lib/api'
import { getCurrentRole } from '@/lib/role'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

function isErrorPayload(value: unknown): value is { code: string; detail: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof value.code === 'string' &&
    'detail' in value &&
    typeof value.detail === 'string'
  )
}

function parseFilename(contentDisposition: string | null, fallback: string): string {
  if (!contentDisposition) return fallback
  const match = /filename="?([^";]+)"?/i.exec(contentDisposition)
  return match?.[1]?.trim() || fallback
}

export async function exportVisitJson(visitId: string): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/api/visits/${visitId}/export/?format=json`, {
    method: 'GET',
    headers: {
      'X-SwarNote-Role': getCurrentRole(),
      Accept: 'application/json',
    },
  })

  if (!response.ok) {
    let code = 'HTTP_ERROR'
    let detail = response.statusText || 'Could not export visit.'
    try {
      const payload: unknown = await response.json()
      if (isErrorPayload(payload)) {
        code = payload.code
        detail = payload.detail
      }
    } catch {
      // Non-JSON error body; keep status fallback.
    }
    throw new ApiError(response.status, code, detail)
  }

  const filename = parseFilename(
    response.headers.get('Content-Disposition'),
    `swarnote-visit-${visitId}.json`,
  )
  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)

  try {
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = filename
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    URL.revokeObjectURL(objectUrl)
  }

  return filename
}
