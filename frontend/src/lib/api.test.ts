import { createElement } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError, apiFetch } from '@/lib/api'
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

describe('apiFetch', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    window.localStorage.clear()
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('sends role header from store', async () => {
    setCurrentRole('nurse')
    fetchMock.mockResolvedValueOnce(jsonResponse([]))

    await apiFetch('/api/patients/')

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
      await apiFetch('/api/visits/123/', {
        method: 'PATCH',
        body: JSON.stringify({ transcript_text: 'edited' }),
      })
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

  it('falls back to HTTP_ERROR when non-2xx response is not JSON', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response('Bad Gateway', { status: 502, statusText: 'Bad Gateway' }),
    )

    await expect(apiFetch('/api/consultations/process/')).rejects.toMatchObject({
      status: 502,
      code: 'HTTP_ERROR',
      detail: 'Bad Gateway',
    })
  })

  it('sets JSON content-type when sending a JSON body', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'p-1' }, 201))

    await apiFetch('/api/patients/', {
      method: 'POST',
      body: JSON.stringify({ full_name: 'Sita Gurung', age: 34, sex: 'female' }),
    })

    const [, init] = fetchMock.mock.calls[0]
    const headers = new Headers(init?.headers)
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(headers.get('Accept')).toBe('application/json')
  })

  it('does not set JSON content-type for FormData', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ transcript: { raw_text: 'ok' } }))

    const formData = new FormData()
    formData.append('audio', new Blob(['webm'], { type: 'audio/webm' }), 'clip.webm')

    await apiFetch('/api/consultations/process/', {
      method: 'POST',
      body: formData,
    })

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
