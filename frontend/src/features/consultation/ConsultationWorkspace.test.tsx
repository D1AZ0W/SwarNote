import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import axios, { AxiosError, type AxiosAdapter } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Toaster } from '@/components/ui/sonner'
import { apiClient } from '@/lib/api'
import { RoleProvider, setCurrentRole } from '@/lib/role'
import type { ConsultationExtraction, DemoSample, Role, Visit } from '@/types/api'

import { ConsultationWorkspace } from './ConsultationWorkspace'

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

const RAW_TEXT =
  'Patient lai 3 din dekhi fever ra dry cough cha. Temperature 101.4 F, BP 130/85 mmHg cha. Azithromycin 500mg OD for 3 days ra Paracetamol dine.'

const DEMO_SAMPLES: DemoSample[] = [
  {
    id: 'acute-febrile',
    title: 'Acute Febrile Illness',
    description: 'Fever and dry cough with Azithromycin and unverified Paracetamol.',
    duration_sec: 14,
    audio_url: null,
  },
  {
    id: 'gastritis-followup',
    title: 'Gastritis Follow-up',
    description: 'Epigastric pain and acidity with Pantoprazole 40mg OD for 14 days.',
    duration_sec: 16,
    audio_url: null,
  },
  {
    id: 'incomplete-prescription',
    title: 'Incomplete Prescription',
    description: 'Pediatric cough and fever with two medications missing dosage fields.',
    duration_sec: 12,
    audio_url: null,
  },
]

function makeExtraction(): ConsultationExtraction {
  return {
    transcript: {
      raw_text: RAW_TEXT,
      detected_languages: ['ne', 'en'],
      segments: [
        {
          start_sec: 0,
          end_sec: 4.2,
          speaker: 'clinician',
          text: 'Patient lai 3 din dekhi fever ra dry cough cha.',
        },
        {
          start_sec: 4.2,
          end_sec: 8.6,
          speaker: 'clinician',
          text: 'Temperature 101.4 F, BP 130/85 mmHg cha.',
        },
        {
          start_sec: 8.6,
          end_sec: 13.5,
          speaker: 'clinician',
          text: 'Azithromycin 500mg OD for 3 days ra Paracetamol dine.',
        },
      ],
    },
    soap: {
      subjective: 'Patient reports fever and dry cough for 3 days.',
      objective: 'Temperature 101.4 F, Blood Pressure 130/85 mmHg.',
      assessment: 'Acute febrile respiratory illness.',
      plan: 'Start Azithromycin 500mg OD for 3 days; verify Paracetamol dose.',
    },
    vitals: [
      {
        type: 'temperature',
        label: 'Temperature',
        value: '101.4',
        unit: 'F',
        confidence: 0.96,
        evidence_span: {
          start_char: 48,
          end_char: 67,
          quote: 'Temperature 101.4 F',
        },
      },
      {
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
        name: 'Azithromycin',
        dose: '500mg',
        frequency: 'OD',
        duration: '3 days',
        confidence: 0.94,
        needs_verification: false,
        verified_by_clinician: false,
        evidence_span: {
          start_char: 89,
          end_char: 121,
          quote: 'Azithromycin 500mg OD for 3 days',
        },
      },
      {
        name: 'Paracetamol',
        dose: null,
        frequency: null,
        duration: null,
        confidence: 0.72,
        needs_verification: true,
        verified_by_clinician: false,
        evidence_span: {
          start_char: 125,
          end_char: 141,
          quote: 'Paracetamol dine',
        },
      },
    ],
    warnings: [
      {
        code: 'MISSING_DOSAGE',
        severity: 'warning',
        field_path: 'medications[1]',
        message: 'Paracetamol is missing dose, frequency, and duration. Verify before signing.',
      },
    ],
    meta: {
      provider: 'mock',
      latency_ms: 12,
      schema_retries: 0,
    },
  }
}

function makeVisit(overrides?: Partial<Visit>): Visit {
  const extraction = makeExtraction()
  return {
    id: 'visit-1',
    patient: 'patient-1',
    status: 'draft',
    transcript_text: extraction.transcript.raw_text,
    transcript_segments: extraction.transcript.segments,
    detected_languages: extraction.transcript.detected_languages,
    warnings: extraction.warnings,
    ai_provider: 'mock',
    created_by_role: 'doctor',
    signed_by_role: null,
    signed_at: null,
    created_at: '2026-12-08T10:00:00Z',
    updated_at: '2026-12-08T10:00:00Z',
    soap_note: extraction.soap,
    vitals: extraction.vitals.map((vital, idx) => ({ ...vital, id: `vital-${idx + 1}` })),
    medications: extraction.medications.map((med, idx) => ({ ...med, id: `med-${idx + 1}` })),
    ...overrides,
  }
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderWorkspace(options?: { role?: Role; visit?: Visit; onClose?: () => void }) {
  setCurrentRole(options?.role ?? 'doctor')
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <RoleProvider>
        <ConsultationWorkspace
          patientId="patient-1"
          visit={options?.visit}
          onClose={options?.onClose ?? vi.fn()}
        />
        <Toaster />
      </RoleProvider>
    </QueryClientProvider>,
  )
}

describe('ConsultationWorkspace', () => {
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
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('shows Verify dosage badge for flagged med', () => {
    renderWorkspace({ visit: makeVisit() })

    const paracetamolCard = screen.getByRole('article', { name: 'Paracetamol' })
    expect(within(paracetamolCard).getByText('Verify dosage')).toBeTruthy()

    const azithromycinCard = screen.getByRole('article', { name: 'Azithromycin' })
    expect(within(azithromycinCard).queryByText('Verify dosage')).toBeNull()
  })

  it('nurse sees read-only medications and no sign button', () => {
    renderWorkspace({ role: 'nurse', visit: makeVisit() })

    expect(screen.getByText('Doctor reviews medications')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /verify & sign note/i })).toBeNull()

    const azithromycinCard = screen.getByRole('article', { name: 'Azithromycin' })
    const doseInput = within(azithromycinCard).getByLabelText('Dose') as HTMLInputElement
    const frequencyInput = within(azithromycinCard).getByLabelText('Frequency') as HTMLInputElement
    const durationInput = within(azithromycinCard).getByLabelText('Duration') as HTMLInputElement

    expect(doseInput.readOnly).toBe(true)
    expect(frequencyInput.readOnly).toBe(true)
    expect(durationInput.readOnly).toBe(true)
    expect(within(azithromycinCard).queryByLabelText('Mark verified')).toBeNull()
  })

  it('nurse save omits medications on update', async () => {
    const user = userEvent.setup()
    const visit = makeVisit()
    const updatedVisit = makeVisit({
      soap_note: {
        ...visit.soap_note,
        subjective: 'Patient reports fever and dry cough for 3 days. Updated by nurse.',
      },
    })
    fetchMock.mockResolvedValueOnce(jsonResponse(updatedVisit))

    renderWorkspace({ role: 'nurse', visit })

    const subjective = screen.getByLabelText('Subjective')
    await user.type(subjective, ' Updated by nurse.')
    await user.click(screen.getByRole('button', { name: /save draft/i }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/visits/visit-1/')
    expect(init?.method).toBe('PATCH')

    const headers = new Headers(init?.headers)
    expect(headers.get('X-SwarNote-Role')).toBe('nurse')

    const payload = JSON.parse(String(init?.body)) as Record<string, unknown>
    expect('medications' in payload).toBe(false)
    expect((payload.soap_note as { subjective: string }).subjective).toContain('Updated by nurse.')
  })

  it('mic denied shows sample clips', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValueOnce(jsonResponse(DEMO_SAMPLES))

    const deniedError = new DOMException('Permission denied', 'NotAllowedError')
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(deniedError),
      },
    })
    vi.stubGlobal('MediaRecorder', class {})

    renderWorkspace()

    await waitFor(() => {
      expect(screen.getByText('Acute Febrile Illness')).toBeTruthy()
    })

    await user.click(screen.getByRole('button', { name: /start recording/i }))

    await waitFor(() => {
      expect(screen.getByText('Microphone unavailable')).toBeTruthy()
    })
    expect(screen.getByText(/microphone access was blocked/i)).toBeTruthy()
    expect(screen.getByText('Acute Febrile Illness')).toBeTruthy()
    expect(screen.getByText('Gastritis Follow-up')).toBeTruthy()
    expect(screen.getByText('Incomplete Prescription')).toBeTruthy()
  })

  it('clicking a medication highlights its quote', async () => {
    const user = userEvent.setup()
    const scrollIntoViewMock = vi.fn()
    HTMLElement.prototype.scrollIntoView = scrollIntoViewMock

    renderWorkspace({ visit: makeVisit() })

    const paracetamolCard = screen.getByRole('article', { name: 'Paracetamol' })
    await user.click(paracetamolCard)

    const mark = screen.getByTestId('active-transcript-quote')
    expect(mark.tagName).toBe('MARK')
    expect(mark.textContent).toBe('Paracetamol dine')
    expect(scrollIntoViewMock).toHaveBeenCalledWith({ block: 'center' })
  })

  it('signs after saving pending edits', async () => {
    const user = userEvent.setup()
    const baseVisit = makeVisit({
      medications: [makeVisit().medications[0]],
      warnings: [],
    })
    const patchedVisit = {
      ...baseVisit,
      soap_note: {
        ...baseVisit.soap_note,
        assessment: 'Acute febrile respiratory illness. Confirmed.',
      },
    }
    const signedVisit: Visit = {
      ...patchedVisit,
      status: 'signed',
      signed_by_role: 'doctor',
      signed_at: '2026-12-08T12:30:00Z',
    }

    fetchMock
      .mockResolvedValueOnce(jsonResponse(patchedVisit))
      .mockResolvedValueOnce(jsonResponse(signedVisit))

    renderWorkspace({ role: 'doctor', visit: baseVisit })

    const assessment = screen.getByLabelText('Assessment')
    await user.type(assessment, ' Confirmed.')
    await user.click(screen.getByRole('button', { name: /verify & sign note/i }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    const [firstUrl, firstInit] = fetchMock.mock.calls[0]
    const [secondUrl, secondInit] = fetchMock.mock.calls[1]

    expect(firstUrl).toBe('/api/visits/visit-1/')
    expect(firstInit?.method).toBe('PATCH')
    expect(secondUrl).toBe('/api/visits/visit-1/sign/')
    expect(secondInit?.method).toBe('POST')
    expect(JSON.parse(String(secondInit?.body))).toEqual({ acknowledge_warnings: false })

    await waitFor(() => {
      expect(screen.getByText(/signed by doctor at/i)).toBeTruthy()
    })
    expect((screen.getByLabelText('Assessment') as HTMLTextAreaElement).readOnly).toBe(true)
    expect(screen.queryByRole('button', { name: /save draft/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /verify & sign note/i })).toBeNull()
  })

  it('unverified 400 opens acknowledge dialog', async () => {
    const user = userEvent.setup()
    const visit = makeVisit()
    const signedVisit: Visit = {
      ...visit,
      status: 'signed',
      signed_by_role: 'doctor',
      signed_at: '2026-12-08T12:45:00Z',
    }

    fetchMock
      .mockResolvedValueOnce(
        jsonResponse(
          {
            code: 'UNVERIFIED_MEDICATIONS',
            detail: 'Verify or acknowledge flagged medications before signing.',
          },
          400,
        ),
      )
      .mockResolvedValueOnce(jsonResponse(signedVisit))

    renderWorkspace({ role: 'doctor', visit })

    await user.click(screen.getByRole('button', { name: /verify & sign note/i }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Unverified medication warnings')).toBeTruthy()
    expect(within(dialog).getByText('Paracetamol')).toBeTruthy()

    await user.click(within(dialog).getByRole('button', { name: /sign with acknowledged warnings/i }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    const [ackUrl, ackInit] = fetchMock.mock.calls[1]
    expect(ackUrl).toBe('/api/visits/visit-1/sign/')
    expect(ackInit?.method).toBe('POST')
    expect(JSON.parse(String(ackInit?.body))).toEqual({ acknowledge_warnings: true })

    await waitFor(() => {
      expect(screen.getByText(/signed by doctor at/i)).toBeTruthy()
    })
  })

  it('creates visit then signs when signing an unsaved sample extraction', async () => {
    const user = userEvent.setup()
    const extraction = makeExtraction()
    const createdVisit = makeVisit({ id: 'visit-created-99' })
    const signedVisit: Visit = {
      ...createdVisit,
      status: 'signed',
      signed_by_role: 'doctor',
      signed_at: '2026-12-08T13:00:00Z',
    }

    fetchMock
      .mockResolvedValueOnce(jsonResponse(DEMO_SAMPLES))
      .mockResolvedValueOnce(jsonResponse(extraction))
      .mockResolvedValueOnce(jsonResponse(createdVisit, 201))
      .mockResolvedValueOnce(jsonResponse(signedVisit))

    renderWorkspace({ role: 'doctor' })

    await waitFor(() => {
      expect(screen.getByText('Acute Febrile Illness')).toBeTruthy()
    })

    const sampleButtons = screen.getAllByRole('button', { name: /use this sample/i })
    await user.click(sampleButtons[0])

    await waitFor(() => {
      expect(screen.getByText('Consultation review')).toBeTruthy()
    })

    await user.click(screen.getByRole('button', { name: /verify & sign note/i }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(4)
    })

    const [createUrl, createInit] = fetchMock.mock.calls[2]
    const [signUrl, signInit] = fetchMock.mock.calls[3]

    expect(createUrl).toBe('/api/patients/patient-1/visits/')
    expect(createInit?.method).toBe('POST')
    expect(signUrl).toBe('/api/visits/visit-created-99/sign/')
    expect(signInit?.method).toBe('POST')

    await waitFor(() => {
      expect(screen.getByText(/signed by doctor at/i)).toBeTruthy()
    })
  })

  it('nurse creates draft with unverified extracted medications then patches without medications', async () => {
    const user = userEvent.setup()
    const extraction = makeExtraction()
    const createdVisit = makeVisit({ id: 'visit-nurse-1', created_by_role: 'nurse' })

    fetchMock
      .mockResolvedValueOnce(jsonResponse(DEMO_SAMPLES))
      .mockResolvedValueOnce(jsonResponse(extraction))
      .mockResolvedValueOnce(jsonResponse(createdVisit, 201))
      .mockResolvedValueOnce(jsonResponse(createdVisit))

    renderWorkspace({ role: 'nurse' })

    await waitFor(() => {
      expect(screen.getByText('Acute Febrile Illness')).toBeTruthy()
    })

    await user.click(screen.getAllByRole('button', { name: /use this sample/i })[0])

    await waitFor(() => {
      expect(screen.getByText('Consultation review')).toBeTruthy()
    })

    await user.click(screen.getByRole('button', { name: /save draft/i }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3)
    })

    const [createUrl, createInit] = fetchMock.mock.calls[2]
    expect(createUrl).toBe('/api/patients/patient-1/visits/')
    expect(createInit?.method).toBe('POST')
    const createBody = JSON.parse(String(createInit?.body)) as ConsultationExtraction
    expect(createBody.medications.every((med) => med.verified_by_clinician === false)).toBe(true)

    await user.type(screen.getByLabelText('Plan'), ' Follow up in 3 days.')
    await user.click(screen.getByRole('button', { name: /save draft/i }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(4)
    })

    const [patchUrl, patchInit] = fetchMock.mock.calls[3]
    expect(patchUrl).toBe('/api/visits/visit-nurse-1/')
    expect(patchInit?.method).toBe('PATCH')
    const patchBody = JSON.parse(String(patchInit?.body)) as Record<string, unknown>
    expect('medications' in patchBody).toBe(false)
  })

  it('disables quote link when evidence_span is null', () => {
    renderWorkspace({ visit: makeVisit() })

    const bpCard = screen.getByRole('article', { name: 'BP' })
    const noQuoteButton = within(bpCard).getByRole('button', { name: /no quote/i })
    expect((noQuoteButton as HTMLButtonElement).disabled).toBe(true)
  })

  it('shows error toast with ApiError detail on failure', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        {
          code: 'VISIT_ALREADY_SIGNED',
          detail: 'Signed visits cannot be edited.',
        },
        409,
      ),
    )

    renderWorkspace({ role: 'doctor', visit: makeVisit() })

    await user.click(screen.getByRole('button', { name: /save draft/i }))

    await waitFor(() => {
      expect(screen.getByText('Signed visits cannot be edited.')).toBeTruthy()
    })
  })

  it('insecure HTTP context explains HTTPS or localhost requirement', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValueOnce(jsonResponse(DEMO_SAMPLES))

    const originalMediaDevices = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices')
    const originalIsSecureContext = Object.getOwnPropertyDescriptor(window, 'isSecureContext')

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: undefined,
    })
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: false,
    })

    try {
      renderWorkspace()

      await waitFor(() => {
        expect(screen.getByText('Acute Febrile Illness')).toBeTruthy()
      })

      await user.click(screen.getByRole('button', { name: /start recording/i }))

      await waitFor(() => {
        expect(screen.getByText('Microphone unavailable')).toBeTruthy()
      })
      expect(screen.getByText(/requires https or http:\/\/localhost/i)).toBeTruthy()
      expect(screen.getByText('Acute Febrile Illness')).toBeTruthy()
    } finally {
      if (originalMediaDevices) {
        Object.defineProperty(navigator, 'mediaDevices', originalMediaDevices)
      } else {
        Reflect.deleteProperty(navigator, 'mediaDevices')
      }
      if (originalIsSecureContext) {
        Object.defineProperty(window, 'isSecureContext', originalIsSecureContext)
      } else {
        Reflect.deleteProperty(window, 'isSecureContext')
      }
    }
  })

  it('clicking a medication input does not trigger transcript highlight', async () => {
    const user = userEvent.setup()
    const scrollIntoViewMock = vi.fn()
    HTMLElement.prototype.scrollIntoView = scrollIntoViewMock

    renderWorkspace({ visit: makeVisit() })

    const paracetamolCard = screen.getByRole('article', { name: 'Paracetamol' })
    const doseInput = within(paracetamolCard).getByLabelText('Dose')
    await user.click(doseInput)

    expect(screen.queryByTestId('active-transcript-quote')).toBeNull()
    expect(scrollIntoViewMock).not.toHaveBeenCalled()
  })

  it('signed visit labels medications read-only', () => {
    renderWorkspace({
      visit: makeVisit({
        status: 'signed',
        signed_by_role: 'doctor',
        signed_at: '2026-12-08T12:30:00Z',
      }),
    })

    expect(screen.getByText('Signed — read only')).toBeTruthy()
    const paracetamolCard = screen.getByRole('article', { name: 'Paracetamol' })
    const doseInput = within(paracetamolCard).getByLabelText('Dose') as HTMLInputElement
    expect(doseInput.readOnly).toBe(true)
  })

  it('reopens signed visit inside workspace for doctor after confirmation and hides for nurse', async () => {
    const user = userEvent.setup()
    const signedVisit = makeVisit({
      status: 'signed',
      signed_by_role: 'doctor',
      signed_at: '2026-12-08T12:30:00Z',
    })
    const reopenedVisit = makeVisit({
      status: 'draft',
      signed_by_role: null,
      signed_at: null,
    })

    // Nurse does not see Reopen to edit or Delete visit on signed visit.
    const { unmount } = renderWorkspace({ role: 'nurse', visit: signedVisit })
    expect(screen.queryByRole('button', { name: /reopen to edit/i })).toBeNull()
    expect(screen.queryByRole('button', { name: /delete visit/i })).toBeNull()
    unmount()

    fetchMock.mockResolvedValueOnce(jsonResponse(reopenedVisit))
    renderWorkspace({ role: 'doctor', visit: signedVisit })

    await user.click(screen.getByRole('button', { name: /reopen to edit/i }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Reopen signed note for editing?')).toBeTruthy()

    await user.click(within(dialog).getByRole('button', { name: 'Reopen note' }))

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /save draft/i })).toBeTruthy()
    })
    expect((screen.getByLabelText('Subjective') as HTMLTextAreaElement).readOnly).toBe(false)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/visits/visit-1/reopen/',
      expect.objectContaining({ method: 'POST' }),
    )
  })

  it('deletes visit from workspace with confirmation', async () => {
    const user = userEvent.setup()
    const onVisitDeleted = vi.fn()
    const onClose = vi.fn()
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))

    setCurrentRole('doctor')
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <RoleProvider>
          <ConsultationWorkspace
            patientId="patient-1"
            visit={makeVisit()}
            onClose={onClose}
            onVisitDeleted={onVisitDeleted}
          />
          <Toaster />
        </RoleProvider>
      </QueryClientProvider>,
    )

    await user.click(screen.getByRole('button', { name: /delete visit/i }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Delete draft visit?')).toBeTruthy()

    await user.click(within(dialog).getByRole('button', { name: 'Delete visit' }))

    await waitFor(() => {
      expect(onVisitDeleted).toHaveBeenCalledTimes(1)
    })
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/visits/visit-1/',
      expect.objectContaining({ method: 'DELETE' }),
    )
  })

  it('removes medication and vital items with confirmation before saving draft', async () => {
    const user = userEvent.setup()
    const scrollIntoViewMock = vi.fn()
    HTMLElement.prototype.scrollIntoView = scrollIntoViewMock

    const visit = makeVisit()
    const savedVisit = makeVisit({
      vitals: [visit.vitals[0]],
      medications: [visit.medications[0]],
      warnings: [],
    })
    fetchMock.mockResolvedValueOnce(jsonResponse(savedVisit))

    renderWorkspace({ role: 'doctor', visit })

    // Remove BP vital with confirmation.
    await user.click(screen.getByRole('button', { name: 'Remove BP' }))
    const vitalDialog = await screen.findByRole('dialog')
    expect(within(vitalDialog).getByText('Remove BP?')).toBeTruthy()
    await user.click(within(vitalDialog).getByRole('button', { name: 'Remove vital' }))
    expect(screen.queryByRole('article', { name: 'BP' })).toBeNull()

    // Remove Paracetamol medication with confirmation (and stopPropagation prevents highlight).
    await user.click(screen.getByRole('button', { name: 'Remove Paracetamol' }))
    const medDialog = await screen.findByRole('dialog')
    expect(within(medDialog).getByText('Remove Paracetamol?')).toBeTruthy()
    await user.click(within(medDialog).getByRole('button', { name: 'Remove medication' }))
    expect(screen.queryByRole('article', { name: 'Paracetamol' })).toBeNull()
    expect(scrollIntoViewMock).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: /save draft/i }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
    const [, patchInit] = fetchMock.mock.calls[0]
    const body = JSON.parse(String(patchInit?.body)) as {
      vitals: Array<{ label: string }>
      medications: Array<{ name: string }>
    }
    expect(body.vitals.map((v) => v.label)).toEqual(['Temperature'])
    expect(body.medications.map((m) => m.name)).toEqual(['Azithromycin'])
  })
})
