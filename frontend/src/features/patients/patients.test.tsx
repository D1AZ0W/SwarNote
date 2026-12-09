import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axios, { AxiosError, type AxiosAdapter } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '@/App'
import { apiClient } from '@/lib/api'
import { RoleProvider } from '@/lib/role'
import type { Patient, PatientDetail, PatientSummary, Visit } from '@/types/api'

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

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

const SITA_PATIENT: Patient = {
  id: 'pat-sita',
  full_name: 'Sita Gurung',
  age: 34,
  sex: 'female',
  phone: '9841000001',
  is_demo: true,
  created_at: '2026-12-01T08:00:00Z',
  updated_at: '2026-12-08T10:00:00Z',
  visit_count: 2,
}

const RAM_PATIENT: Patient = {
  id: 'pat-ram',
  full_name: 'Ram Bahadur Thapa',
  age: 58,
  sex: 'male',
  phone: '',
  is_demo: true,
  created_at: '2026-12-02T08:00:00Z',
  updated_at: '2026-12-07T09:00:00Z',
  visit_count: 0,
}

const SIGNED_VISIT: Visit = {
  id: 'visit-signed-1',
  patient: 'pat-sita',
  status: 'signed',
  transcript_text: 'Patient lai 3 din dekhi fever ra dry cough cha. Temperature 101.4 F.',
  transcript_segments: [],
  detected_languages: ['ne', 'en'],
  warnings: [],
  ai_provider: 'mock',
  created_by_role: 'doctor',
  signed_by_role: 'doctor',
  signed_at: '2026-12-05T11:30:00Z',
  created_at: '2026-12-05T11:00:00Z',
  updated_at: '2026-12-05T11:30:00Z',
  soap_note: {
    subjective: 'Fever and dry cough for 3 days.',
    objective: 'Temperature 101.4 F.',
    assessment: 'Acute febrile respiratory illness.',
    plan: 'Azithromycin 500mg OD for 3 days.',
  },
  vitals: [
    {
      id: 'vit-1',
      type: 'temperature',
      label: 'Temperature',
      value: '101.4',
      unit: 'F',
      confidence: 0.96,
      evidence_span: null,
    },
  ],
  medications: [
    {
      id: 'med-1',
      name: 'Azithromycin',
      dose: '500mg',
      frequency: 'OD',
      duration: '3 days',
      confidence: 0.94,
      needs_verification: false,
      verified_by_clinician: true,
      evidence_span: null,
    },
  ],
}

const DRAFT_VISIT: Visit = {
  id: 'visit-draft-2',
  patient: 'pat-sita',
  status: 'draft',
  transcript_text: 'BP 130/85 mmHg cha. Paracetamol dine.',
  transcript_segments: [],
  detected_languages: ['ne', 'en'],
  warnings: [
    {
      code: 'MISSING_DOSAGE',
      severity: 'warning',
      field_path: 'medications[0]',
      message: 'Paracetamol is missing dose, frequency, and duration. Verify before signing.',
    },
  ],
  ai_provider: 'mock',
  created_by_role: 'nurse',
  signed_by_role: null,
  signed_at: null,
  created_at: '2026-12-08T09:15:00Z',
  updated_at: '2026-12-08T09:15:00Z',
  soap_note: {
    subjective: 'Follow-up visit for persistent fever.',
    objective: 'BP 130/85 mmHg.',
    assessment: 'Ongoing febrile illness.',
    plan: 'Confirm Paracetamol dosage.',
  },
  vitals: [
    {
      id: 'vit-2',
      type: 'blood_pressure',
      label: 'BP',
      value: '130/85',
      unit: 'mmHg',
      confidence: 0.95,
      evidence_span: null,
    },
  ],
  medications: [
    {
      id: 'med-2',
      name: 'Paracetamol',
      dose: null,
      frequency: null,
      duration: null,
      confidence: 0.72,
      needs_verification: true,
      verified_by_clinician: false,
      evidence_span: null,
    },
  ],
}

const SITA_DETAIL: PatientDetail = {
  ...SITA_PATIENT,
  visits: [SIGNED_VISIT, DRAFT_VISIT],
}

const RAM_DETAIL: PatientDetail = {
  ...RAM_PATIENT,
  visits: [],
}

const SITA_SUMMARY: PatientSummary = {
  patient_id: 'pat-sita',
  bullets: [
    'Presented with 3-day fever and dry cough; initial temperature 101.4 F.',
    'Completed Azithromycin 500mg OD for 3 days on signed visit.',
    'Follow-up draft notes BP 130/85 mmHg with Paracetamol dosage pending verification.',
  ],
  visit_count: 2,
  cached: true,
}

const RAM_SUMMARY: PatientSummary = {
  patient_id: 'pat-ram',
  bullets: [],
  visit_count: 0,
  cached: false,
}

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <RoleProvider>
        <App />
      </RoleProvider>
    </QueryClientProvider>,
  )
}

function defaultMockRoutes(
  overrides?: Partial<Record<string, (init?: RequestInit) => Response | Promise<Response>>>,
) {
  return (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const method = (init?.method ?? 'GET').toUpperCase()
    const key = `${method} ${url}`

    if (overrides && key in overrides && overrides[key]) {
      return Promise.resolve(overrides[key](init))
    }

    if (key === 'GET /api/patients/') {
      return Promise.resolve(jsonResponse([SITA_PATIENT, RAM_PATIENT]))
    }
    if (key === 'GET /api/patients/pat-sita/') {
      return Promise.resolve(jsonResponse(SITA_DETAIL))
    }
    if (key === 'GET /api/patients/pat-sita/summary/') {
      return Promise.resolve(jsonResponse(SITA_SUMMARY))
    }
    if (key === 'GET /api/patients/pat-ram/') {
      return Promise.resolve(jsonResponse(RAM_DETAIL))
    }
    if (key === 'GET /api/patients/pat-ram/summary/') {
      return Promise.resolve(jsonResponse(RAM_SUMMARY))
    }
    if (key === 'GET /api/demo/samples/') {
      return Promise.resolve(jsonResponse([]))
    }
    if (key === 'GET /api/visits/visit-draft-2/export/?format=json') {
      return Promise.resolve(
        jsonResponse(
          { visit_id: 'visit-draft-2', status: 'draft' },
          200,
          { 'Content-Disposition': 'attachment; filename="swarnote-visit-visit-draft-2.json"' },
        ),
      )
    }

    return Promise.resolve(jsonResponse({ code: 'NOT_FOUND', detail: `Unhandled route ${key}` }, 404))
  }
}

describe('SwarNote patient shell and timeline', () => {
  const fetchMock = vi.fn<typeof fetch>()
  let originalAdapter: typeof apiClient.defaults.adapter

  beforeEach(() => {
    window.localStorage.clear()
    window.history.replaceState(null, '', '/')
    fetchMock.mockReset()
    fetchMock.mockImplementation(defaultMockRoutes())
    originalAdapter = apiClient.defaults.adapter
    apiClient.defaults.adapter = createResponseAdapter(fetchMock)
  })

  afterEach(() => {
    cleanup()
    apiClient.defaults.adapter = originalAdapter
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('summary empty state when visit_count is 0', async () => {
    window.history.replaceState(null, '', '/?patient=pat-ram')
    renderApp()

    expect(
      await screen.findByText('No visits yet. Record a consultation to build history.'),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Copy summary' })).toBeNull()
  })

  it('role switch persists and changes header', async () => {
    const user = userEvent.setup()
    const { unmount } = renderApp()

    await screen.findByRole('heading', { name: 'Sita Gurung' })
    expect(window.location.search).toBe('?patient=pat-sita')

    const nurseToggle = screen.getByRole('radio', { name: 'Nurse role' })
    await user.click(nurseToggle)

    expect(window.localStorage.getItem('swarnote.role')).toBe('nurse')
    expect(nurseToggle.getAttribute('data-state')).toBe('on')

    fetchMock.mockClear()

    // Select another patient so new API calls go out under the switched role.
    const sidebarNav = screen.getByRole('navigation', { name: 'Patients' })
    await user.click(within(sidebarNav).getByRole('button', { name: /Ram Bahadur Thapa/i }))

    await screen.findByRole('heading', { name: 'Ram Bahadur Thapa' })
    expect(window.location.search).toBe('?patient=pat-ram')

    expect(fetchMock).toHaveBeenCalled()
    for (const [, init] of fetchMock.mock.calls) {
      const headers = new Headers(init?.headers)
      expect(headers.get('X-SwarNote-Role')).toBe('nurse')
    }

    // Remount to confirm persisted role survives reload.
    unmount()
    renderApp()

    const reloadedNurseToggle = await screen.findByRole('radio', { name: 'Nurse role' })
    expect(reloadedNurseToggle.getAttribute('data-state')).toBe('on')
  })

  it('timeline shows Draft and Signed badges', async () => {
    renderApp()

    const timeline = await screen.findByRole('region', { name: 'Visit timeline' })
    const items = within(timeline).getAllByRole('listitem')
    expect(items).toHaveLength(2)

    expect(within(items[0]).getByText('Signed')).toBeTruthy()
    expect(within(items[0]).getByText('Temperature')).toBeTruthy()
    expect(within(items[0]).getByText('101.4 F')).toBeTruthy()
    expect(within(items[0]).getByText('Azithromycin · 500mg · OD · 3 days')).toBeTruthy()

    expect(within(items[1]).getByText('Draft')).toBeTruthy()
    expect(within(items[1]).getByText('1 med to verify')).toBeTruthy()
    expect(within(items[1]).getByText(/Paracetamol · Verify dosage/)).toBeTruthy()
    expect(within(items[1]).getByRole('button', { name: 'Open draft' })).toBeTruthy()
  })

  it('export downloads with visit filename', async () => {
    const user = userEvent.setup()
    const createObjectURL = vi.fn(() => 'blob:swarnote-export')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }))

    let downloadedFilename: string | null = null
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedFilename = this.download
    })

    renderApp()

    const timeline = await screen.findByRole('region', { name: 'Visit timeline' })
    const items = within(timeline).getAllByRole('listitem')
    const exportButton = within(items[1]).getByRole('button', { name: 'Export JSON' })

    await user.click(exportButton)

    await waitFor(() => {
      expect(clickSpy).toHaveBeenCalledTimes(1)
    })

    expect(downloadedFilename).toBe('swarnote-visit-visit-draft-2.json')
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:swarnote-export')

    const exportCall = fetchMock.mock.calls.find(
      ([url]) => url === '/api/visits/visit-draft-2/export/?format=json',
    )
    expect(exportCall).toBeDefined()
    const headers = new Headers(exportCall?.[1]?.headers)
    expect(headers.get('X-SwarNote-Role')).toBe('doctor')
  })

  it('opens workspace for new consultation and existing draft, and prints visit', async () => {
    const user = userEvent.setup()
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {})

    renderApp()

    await screen.findByRole('heading', { name: 'Sita Gurung' })

    // Print visit mounts PrintableVisit and triggers window.print().
    const timeline = screen.getByRole('region', { name: 'Visit timeline' })
    const items = within(timeline).getAllByRole('listitem')
    await user.click(within(items[1]).getByRole('button', { name: 'Print visit' }))
    expect(printSpy).toHaveBeenCalledTimes(1)
    const printable = screen.getByRole('article', { name: 'Printable clinical note' })
    expect(printable.className).toContain('hidden')
    expect(printable.className).toContain('print:block')
    expect(within(printable).getByText(/visit-draft-2/)).toBeTruthy()

    // Open draft mounts ConsultationWorkspace with visit prop.
    await user.click(within(items[1]).getByRole('button', { name: 'Open draft' }))
    const draftWorkspace = screen.getByRole('region', { name: 'Consultation workspace' })
    expect(draftWorkspace.getAttribute('data-patient-id')).toBe('pat-sita')
    expect(draftWorkspace.getAttribute('data-visit-id')).toBe('visit-draft-2')

    await user.click(within(draftWorkspace).getByRole('button', { name: 'Close workspace' }))

    // Record consultation mounts ConsultationWorkspace without visit prop.
    await user.click(screen.getByRole('button', { name: 'Record consultation' }))
    const newWorkspace = screen.getByRole('region', { name: 'Consultation workspace' })
    expect(newWorkspace.getAttribute('data-patient-id')).toBe('pat-sita')
    expect(newWorkspace.getAttribute('data-visit-id')).toBeNull()
  })

  it('copies summary bullets to clipboard', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    renderApp()

    const copyButton = await screen.findByRole('button', { name: 'Copy summary' })
    await user.click(copyButton)

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledTimes(1)
    })
    expect(writeText).toHaveBeenCalledWith(SITA_SUMMARY.bullets.map((b) => `- ${b}`).join('\n'))
  })

  it('shows inline ApiError detail in NewPatientDialog and creates patient on retry', async () => {
    const user = userEvent.setup()
    let attempts = 0
    const createdPatient: Patient = {
      id: 'pat-new',
      full_name: 'Kamala Adhikari',
      age: 46,
      sex: 'female',
      phone: '9841000099',
      is_demo: false,
      created_at: '2026-12-08T12:00:00Z',
      updated_at: '2026-12-08T12:00:00Z',
      visit_count: 0,
    }
    const storedPatients: Patient[] = [SITA_PATIENT, RAM_PATIENT]

    fetchMock.mockImplementation(
      defaultMockRoutes({
        'GET /api/patients/': () => jsonResponse(storedPatients),
        'POST /api/patients/': () => {
          attempts += 1
          if (attempts === 1) {
            return jsonResponse(
              { code: 'VALIDATION_ERROR', detail: 'age: Ensure this value is less than or equal to 120.' },
              400,
            )
          }
          storedPatients.unshift(createdPatient)
          return jsonResponse(createdPatient, 201)
        },
        'GET /api/patients/pat-new/': () => jsonResponse({ ...createdPatient, visits: [] }),
        'GET /api/patients/pat-new/summary/': () =>
          jsonResponse({ patient_id: 'pat-new', bullets: [], visit_count: 0, cached: false }),
      }),
    )

    renderApp()
    await screen.findByRole('heading', { name: 'Sita Gurung' })

    await user.click(screen.getByRole('button', { name: 'Add patient' }))

    await user.type(screen.getByLabelText('Full name'), 'Kamala Adhikari')
    await user.type(screen.getByLabelText('Age'), '46')
    await user.selectOptions(screen.getByLabelText('Sex'), 'female')
    await user.type(screen.getByLabelText('Phone (optional)'), '9841000099')

    await user.click(screen.getByRole('button', { name: 'Create patient' }))
    expect(
      await screen.findByText('age: Ensure this value is less than or equal to 120.'),
    ).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Create patient' }))
    expect(await screen.findByRole('heading', { name: 'Kamala Adhikari' })).toBeTruthy()
    expect(window.location.search).toBe('?patient=pat-new')
  })

  it('shows error banner with detail and retries on Try again', async () => {
    const user = userEvent.setup()
    let failFirst = true

    fetchMock.mockImplementation((input, init) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url === '/api/patients/' && failFirst) {
        failFirst = false
        return Promise.resolve(
          jsonResponse({ code: 'INTERNAL_ERROR', detail: 'Database connection temporarily unavailable.' }, 500),
        )
      }
      return defaultMockRoutes()(input, init)
    })

    renderApp()

    expect(
      await screen.findByText('Database connection temporarily unavailable.'),
    ).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'Sita Gurung' })).toBeTruthy()
  })

  it('shows clean empty state when no patients exist', async () => {
    fetchMock.mockImplementation(
      defaultMockRoutes({
        'GET /api/patients/': () => jsonResponse([]),
      }),
    )

    renderApp()

    expect(await screen.findByRole('heading', { name: 'No patients yet' })).toBeTruthy()
    expect(window.location.search).toBe('')
  })

  it('edits patient details with inline review confirmation', async () => {
    const user = userEvent.setup()
    let currentPatient: Patient = { ...SITA_PATIENT }

    fetchMock.mockImplementation(
      defaultMockRoutes({
        'GET /api/patients/': () => jsonResponse([currentPatient, RAM_PATIENT]),
        'GET /api/patients/pat-sita/': () =>
          jsonResponse({ ...currentPatient, visits: [SIGNED_VISIT, DRAFT_VISIT] }),
        'PATCH /api/patients/pat-sita/': (init) => {
          const patch = JSON.parse(String(init?.body)) as Partial<Patient>
          currentPatient = {
            ...currentPatient,
            ...patch,
          }
          return jsonResponse(currentPatient)
        },
      }),
    )

    renderApp()
    await screen.findByRole('heading', { name: 'Sita Gurung' })

    await user.click(screen.getByRole('button', { name: 'Edit patient' }))
    const dialog = await screen.findByRole('dialog')

    const nameInput = within(dialog).getByLabelText('Full name')
    await user.clear(nameInput)
    await user.type(nameInput, 'Sita Gurung Lama')

    const ageInput = within(dialog).getByLabelText('Age')
    await user.clear(ageInput)
    await user.type(ageInput, '35')

    await user.click(within(dialog).getByRole('button', { name: 'Review changes' }))

    expect(await within(dialog).findByText('Confirm patient changes?')).toBeTruthy()
    expect(within(dialog).getByText('Sita Gurung Lama')).toBeTruthy()
    expect(within(dialog).getByText('35 yrs')).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Back' })).toBeTruthy()

    await user.click(within(dialog).getByRole('button', { name: 'Confirm changes' }))

    expect(await screen.findByRole('heading', { name: 'Sita Gurung Lama' })).toBeTruthy()
    const patchCall = fetchMock.mock.calls.find(
      ([url, init]) => url === '/api/patients/pat-sita/' && init?.method === 'PATCH',
    )
    expect(patchCall).toBeDefined()
    expect(JSON.parse(String(patchCall?.[1]?.body))).toEqual({
      full_name: 'Sita Gurung Lama',
      age: 35,
      sex: 'female',
      phone: '9841000001',
    })
  })

  it('deletes patient as doctor with confirmation and hides delete for nurse', async () => {
    const user = userEvent.setup()
    let storedPatients: Patient[] = [SITA_PATIENT, RAM_PATIENT]

    fetchMock.mockImplementation(
      defaultMockRoutes({
        'GET /api/patients/': () => jsonResponse(storedPatients),
        'DELETE /api/patients/pat-sita/': () => {
          storedPatients = storedPatients.filter((p) => p.id !== 'pat-sita')
          return new Response(null, { status: 204 })
        },
      }),
    )

    renderApp()
    await screen.findByRole('heading', { name: 'Sita Gurung' })

    // Nurse cannot delete patient or signed visits.
    await user.click(screen.getByRole('radio', { name: 'Nurse role' }))
    expect(screen.queryByRole('button', { name: 'Delete patient' })).toBeNull()

    const timeline = screen.getByRole('region', { name: 'Visit timeline' })
    const items = within(timeline).getAllByRole('listitem')
    expect(within(items[0]).queryByRole('button', { name: 'Edit signed note' })).toBeNull()
    expect(within(items[0]).queryByRole('button', { name: 'Delete visit' })).toBeNull()
    expect(within(items[1]).getByRole('button', { name: 'Delete visit' })).toBeTruthy()

    // Switch back to doctor to delete patient.
    await user.click(screen.getByRole('radio', { name: 'Doctor role' }))
    await user.click(screen.getByRole('button', { name: 'Delete patient' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Delete Sita Gurung?')).toBeTruthy()
    expect(within(dialog).getByText(/2 visits/)).toBeTruthy()

    await user.click(within(dialog).getByRole('button', { name: 'Delete patient' }))

    expect(await screen.findByRole('heading', { name: 'Ram Bahadur Thapa' })).toBeTruthy()
    expect(window.location.search).toBe('?patient=pat-ram')
  })

  it('reopens signed visit and deletes visit from timeline with confirmation', async () => {
    const user = userEvent.setup()
    const reopenedVisit: Visit = {
      ...SIGNED_VISIT,
      status: 'draft',
      signed_by_role: null,
      signed_at: null,
    }
    let currentVisits: Visit[] = [SIGNED_VISIT, DRAFT_VISIT]

    fetchMock.mockImplementation(
      defaultMockRoutes({
        'GET /api/patients/pat-sita/': () =>
          jsonResponse({ ...SITA_PATIENT, visits: currentVisits, visit_count: currentVisits.length }),
        'POST /api/visits/visit-signed-1/reopen/': () => {
          currentVisits = [reopenedVisit, DRAFT_VISIT]
          return jsonResponse(reopenedVisit)
        },
        'DELETE /api/visits/visit-draft-2/': () => {
          currentVisits = currentVisits.filter((v) => v.id !== 'visit-draft-2')
          return new Response(null, { status: 204 })
        },
      }),
    )

    renderApp()
    const timeline = await screen.findByRole('region', { name: 'Visit timeline' })
    const items = within(timeline).getAllByRole('listitem')

    // Delete draft visit with confirmation.
    await user.click(within(items[1]).getByRole('button', { name: 'Delete visit' }))
    const deleteDialog = await screen.findByRole('dialog')
    expect(within(deleteDialog).getByText('Delete draft visit?')).toBeTruthy()
    await user.click(within(deleteDialog).getByRole('button', { name: 'Delete visit' }))

    await waitFor(() => {
      const updatedTimeline = screen.getByRole('region', { name: 'Visit timeline' })
      expect(within(updatedTimeline).getAllByRole('listitem')).toHaveLength(1)
    })

    // Reopen signed visit with confirmation -> opens unlocked draft in workspace.
    const remainingItems = within(screen.getByRole('region', { name: 'Visit timeline' })).getAllByRole(
      'listitem',
    )
    await user.click(within(remainingItems[0]).getByRole('button', { name: 'Edit signed note' }))
    const reopenDialog = await screen.findByRole('dialog')
    expect(within(reopenDialog).getByText('Reopen signed note for editing?')).toBeTruthy()
    await user.click(within(reopenDialog).getByRole('button', { name: 'Reopen note' }))

    const workspace = await screen.findByRole('region', { name: 'Consultation workspace' })
    expect(workspace.getAttribute('data-visit-id')).toBe('visit-signed-1')
    expect(within(workspace).getByText('Draft')).toBeTruthy()
    expect(within(workspace).getByRole('button', { name: /save draft/i })).toBeTruthy()
  })

  it('pushes browser history entries across pages and restores view on popstate', async () => {
    const user = userEvent.setup()
    const pushStateSpy = vi.spyOn(window.history, 'pushState')

    renderApp()
    await screen.findByRole('heading', { name: 'Sita Gurung' })
    expect(window.location.search).toBe('?patient=pat-sita')

    // Switch patient -> pushes ?patient=pat-ram
    await user.click(screen.getByRole('button', { name: /Ram Bahadur Thapa/ }))
    await screen.findByRole('heading', { name: 'Ram Bahadur Thapa' })
    expect(window.location.search).toBe('?patient=pat-ram')
    expect(pushStateSpy).toHaveBeenCalledWith(
      { patientId: 'pat-ram', workspace: { kind: 'timeline' } },
      '',
      '/?patient=pat-ram',
    )

    // Switch back to Sita, open a visit, then open Record consultation -> pushes each view
    await user.click(screen.getByRole('button', { name: /Sita Gurung/ }))
    await screen.findByRole('heading', { name: 'Sita Gurung' })

    await user.click(screen.getByRole('button', { name: 'View note' }))
    await screen.findByRole('heading', { name: 'Consultation review' })
    expect(window.location.search).toBe('?patient=pat-sita&visit=visit-signed-1')

    await user.click(screen.getByRole('button', { name: 'Close workspace' }))
    await screen.findByRole('region', { name: 'Visit timeline' })
    expect(window.location.search).toBe('?patient=pat-sita')

    await user.click(screen.getByRole('button', { name: 'Record consultation' }))
    await screen.findByRole('heading', { name: 'New consultation' })
    expect(window.location.search).toBe('?patient=pat-sita&view=new')

    // Simulate browser Back to timeline, then Back to patient-ram
    window.history.replaceState(null, '', '/?patient=pat-sita')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(await screen.findByRole('region', { name: 'Visit timeline' })).toBeTruthy()

    window.history.replaceState(null, '', '/?patient=pat-ram')
    window.dispatchEvent(new PopStateEvent('popstate'))
    expect(await screen.findByRole('heading', { name: 'Ram Bahadur Thapa' })).toBeTruthy()
  })
})
