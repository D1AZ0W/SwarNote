import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axios, { AxiosError, type AxiosAdapter } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, apiClient, apiFetch } from '@/lib/api'
import { getCurrentRole, RoleProvider, setCurrentRole, useRole } from '@/lib/role'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function RoleHarness() {
  const { role, setRole } = useRole()
  return createElement(
    'div',
    null,
    createElement('span', { 'data-testid': 'current-role' }, role),
    createElement(
      'button',
      { type: 'button', onClick: () => setRole('nurse') },
      'Switch to nurse',
    ),
  )
}

function createResponseAdapter(
  mockFn: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
): AxiosAdapter {
  return async (config) => {
    const url = axios.getUri({ url: config.url, params: config.params })
    const headers = new Headers()
    Object.entries(config.headers ?? {}).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== false && typeof value !== 'object') {
        headers.set(key, String(value))
      }
    })
    const res = await mockFn(url, {
      method: (config.method ?? 'GET').toUpperCase(),
      headers,
      body: config.data as BodyInit | undefined,
    })

    const resHeaders: Record<string, string> = {}
    res.headers.forEach((value, key) => {
      resHeaders[key] = value
    })

    let data: unknown = null
    if (res.status !== 204) {
      if (config.responseType === 'blob') {
        data = await res.blob()
      } else {
        const text = await res.text()
        try {
          data = text ? JSON.parse(text) : null
        } catch {
          data = text
        }
      }
    }

    const axiosResponse = {
      data,
      status: res.status,
      statusText: res.statusText,
      headers: resHeaders,
      config,
    }

    if (!res.ok) {
      throw new AxiosError(
        res.statusText || 'Request failed',
        undefined,
        config,
        undefined,
        axiosResponse,
      )
    }

    return axiosResponse
  }
}

describe('apiClient and apiFetch', () => {
  const fetchMock = vi.fn<typeof fetch>()
  let originalAdapter: typeof apiClient.defaults.adapter

  beforeEach(() => {
    window.localStorage.clear()
    fetchMock.mockReset()
    originalAdapter = apiClient.defaults.adapter
    apiClient.defaults.adapter = createResponseAdapter(fetchMock)
  })

  afterEach(() => {
    cleanup()
    apiClient.defaults.adapter = originalAdapter
    vi.restoreAllMocks()
  })

  it('sends role header from store', async () => {
    setCurrentRole('nurse')
    fetchMock.mockResolvedValueOnce(jsonResponse([]))

    const res = await apiClient.get('/api/patients/')
    expect(res.data).toEqual([])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/patients/')
    const headers = new Headers(init?.headers)
    expect(headers.get('X-SwarNote-Role')).toBe('nurse')
  })

  it('defaults role header to doctor when storage is empty or invalid', async () => {
    window.localStorage.setItem('swarnote.role', 'admin')
    expect(getCurrentRole()).toBe('doctor')

    fetchMock.mockResolvedValueOnce(jsonResponse({ status: 'ok' }))
    await apiFetch('/api/health/')

    const [, init] = fetchMock.mock.calls[0]
    const headers = new Headers(init?.headers)
    expect(headers.get('X-SwarNote-Role')).toBe('doctor')
  })

  it('throws ApiError with code and detail', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { code: 'VISIT_ALREADY_SIGNED', detail: 'Signed visits cannot be edited.' },
        409,
      ),
    )

    let caught: unknown
    try {
      await apiClient.patch('/api/visits/123/', { transcript_text: 'edited' })
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(ApiError)
    const apiErr = caught as ApiError
    expect(apiErr.status).toBe(409)
    expect(apiErr.code).toBe('VISIT_ALREADY_SIGNED')
    expect(apiErr.detail).toBe('Signed visits cannot be edited.')
    expect(apiErr.message).toBe('Signed visits cannot be edited.')
  })

  it('parses ApiError payloads from Blob responses', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ code: 'NOT_FOUND', detail: 'Visit not found.' }, 404),
    )

    let caught: unknown
    try {
      await apiClient.get('/api/visits/missing/export/', { responseType: 'blob' })
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(ApiError)
    expect((caught as ApiError).status).toBe(404)
    expect((caught as ApiError).code).toBe('NOT_FOUND')
    expect((caught as ApiError).detail).toBe('Visit not found.')
  })

  it('falls back to HTTP_ERROR when non-2xx response is not JSON', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('Bad Gateway', { status: 502, statusText: 'Bad Gateway' }),
    )

    await expect(apiClient.get('/api/consultations/process/')).rejects.toMatchObject({
      status: 502,
      code: 'HTTP_ERROR',
      detail: 'Bad Gateway',
    })
  })

  it('sets JSON content-type when sending a JSON body', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'p-1' }, 201))

    await apiClient.post('/api/patients/', { full_name: 'Sita Gurung', age: 34, sex: 'female' })

    const [, init] = fetchMock.mock.calls[0]
    const headers = new Headers(init?.headers)
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(headers.get('Accept')).toBe('application/json')
  })

  it('does not set JSON content-type for FormData', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ transcript: { raw_text: 'ok' } }))

    const formData = new FormData()
    formData.append('audio', new Blob(['webm'], { type: 'audio/webm' }), 'clip.webm')

    await apiClient.post('/api/consultations/process/', formData)

    const [, init] = fetchMock.mock.calls[0]
    const headers = new Headers(init?.headers)
    expect(headers.get('Content-Type')).toBeNull()
    expect(headers.get('X-SwarNote-Role')).toBe('doctor')
  })

  it('persists role switches through RoleProvider and useRole', async () => {
    const user = userEvent.setup()

    render(createElement(RoleProvider, null, createElement(RoleHarness)))

    expect(screen.getByTestId('current-role').textContent).toBe('doctor')
    await user.click(screen.getByRole('button', { name: 'Switch to nurse' }))

    expect(screen.getByTestId('current-role').textContent).toBe('nurse')
    expect(window.localStorage.getItem('swarnote.role')).toBe('nurse')
    expect(getCurrentRole()).toBe('nurse')
  })
})
