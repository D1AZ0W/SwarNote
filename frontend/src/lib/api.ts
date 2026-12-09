import axios, { AxiosHeaders, type RawAxiosRequestHeaders } from 'axios'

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

async function parseErrorPayload(data: unknown): Promise<{ code: string; detail: string } | null> {
  if (isErrorPayload(data)) return data

  let text: string | null = null
  if (typeof Blob !== 'undefined' && data instanceof Blob) {
    try {
      text = await data.text()
    } catch {
      return null
    }
  } else if (typeof data === 'string') {
    text = data
  }

  if (!text) return null
  try {
    const parsed: unknown = JSON.parse(text)
    return isErrorPayload(parsed) ? parsed : null
  } catch {
    return null
  }
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    Accept: 'application/json',
  },
})

apiClient.interceptors.request.use((config) => {
  const headers = AxiosHeaders.from(config.headers)
  if (!headers.has('X-SwarNote-Role')) {
    headers.set('X-SwarNote-Role', getCurrentRole())
  }

  const isFormData = typeof FormData !== 'undefined' && config.data instanceof FormData
  if (isFormData) {
    headers.setContentType(false)
  } else if (config.data !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  config.headers = headers
  return config
})

apiClient.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (error instanceof ApiError) {
      return Promise.reject(error)
    }

    if (axios.isAxiosError(error)) {
      const status = error.response?.status ?? 0
      const statusText = error.response?.statusText ?? ''
      const payload = await parseErrorPayload(error.response?.data)
      if (payload) {
        return Promise.reject(new ApiError(status, payload.code, payload.detail))
      }
      return Promise.reject(
        new ApiError(status, 'HTTP_ERROR', statusText || error.message || 'Request failed.'),
      )
    }

    return Promise.reject(error)
  },
)

function toRequestHeaders(headersInit: HeadersInit | undefined): RawAxiosRequestHeaders | undefined {
  if (!headersInit) return undefined
  const out: RawAxiosRequestHeaders = {}
  new Headers(headersInit).forEach((value, key) => {
    out[key] = value
  })
  return out
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await apiClient.request<T>({
    url: path,
    method: init?.method ?? 'GET',
    headers: toRequestHeaders(init?.headers),
    data: init?.body,
  })

  if (response.status === 204) {
    return undefined as T
  }

  return response.data
}
