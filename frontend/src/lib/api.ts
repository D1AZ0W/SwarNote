import { getCurrentRole } from '@/lib/role'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly detail: string

  constructor(status: number, code: string, detail: string) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.detail = detail
  }
}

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

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)

  if (!headers.has('X-SwarNote-Role')) {
    headers.set('X-SwarNote-Role', getCurrentRole())
  }

  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData

  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json')
  }

  if (!isFormData && init?.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  })

  if (!response.ok) {
    let code = 'HTTP_ERROR'
    let detail = response.statusText || 'Request failed.'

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

  if (response.status === 204) {
    return undefined as T
  }

  return (await response.json()) as T
}
