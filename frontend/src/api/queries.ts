import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { apiFetch } from '@/lib/api'
import type {
  ConsultationExtraction,
  DemoSample,
  Patient,
  PatientCreate,
  PatientDetail,
  PatientSummary,
  PatientUpdate,
  ProcessConsultationInput,
  SignVisitRequest,
  Visit,
  VisitCreate,
  VisitUpdate,
} from '@/types/api'

export const qk = {
  patients: ['patients'] as const,
  patient: (id: string) => ['patients', id] as const,
  summary: (id: string) => ['patients', id, 'summary'] as const,
  samples: ['samples'] as const,
}

export function usePatients() {
  return useQuery({
    queryKey: qk.patients,
    queryFn: () => apiFetch<Patient[]>('/api/patients/'),
  })
}

export function usePatient(id: string | null | undefined) {
  return useQuery({
    queryKey: qk.patient(id ?? ''),
    queryFn: () => apiFetch<PatientDetail>(`/api/patients/${id}/`),
    enabled: Boolean(id),
  })
}

export function usePatientSummary(id: string | null | undefined) {
  return useQuery({
    queryKey: qk.summary(id ?? ''),
    queryFn: () => apiFetch<PatientSummary>(`/api/patients/${id}/summary/`),
    enabled: Boolean(id),
  })
}

export function useDemoSamples() {
  return useQuery({
    queryKey: qk.samples,
    queryFn: () => apiFetch<DemoSample[]>('/api/demo/samples/'),
  })
}

export function useCreatePatient() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: PatientCreate) =>
      apiFetch<Patient>('/api/patients/', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.patients }),
  })
}

export function useUpdatePatient(patientId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: PatientUpdate) =>
      apiFetch<Patient>(`/api/patients/${patientId}/`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.patients }),
        queryClient.invalidateQueries({ queryKey: qk.patient(patientId) }),
      ]),
  })
}

export function useDeletePatient() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (patientId: string) =>
      apiFetch<void>(`/api/patients/${patientId}/`, {
        method: 'DELETE',
      }),
    onSuccess: (_data, deletedPatientId) => {
      queryClient.removeQueries({ queryKey: qk.patient(deletedPatientId) })
      queryClient.removeQueries({ queryKey: qk.summary(deletedPatientId) })
      return queryClient.invalidateQueries({ queryKey: qk.patients })
    },
  })
}

export function useProcessConsultation() {
  return useMutation({
    mutationFn: (input: ProcessConsultationInput) => {
      if ('sampleId' in input) {
        return apiFetch<ConsultationExtraction>('/api/consultations/process/', {
          method: 'POST',
          body: JSON.stringify({ sample_id: input.sampleId }),
        })
      }

      const formData = new FormData()
      formData.append('audio', input.audio, input.filename)
      return apiFetch<ConsultationExtraction>('/api/consultations/process/', {
        method: 'POST',
        body: formData,
      })
    },
  })
}

function invalidatePatientQueries(
  queryClient: ReturnType<typeof useQueryClient>,
  patientId: string,
) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: qk.patients }),
    queryClient.invalidateQueries({ queryKey: qk.patient(patientId) }),
    queryClient.invalidateQueries({ queryKey: qk.summary(patientId) }),
  ])
}

export function useCreateVisit(patientId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: VisitCreate) =>
      apiFetch<Visit>(`/api/patients/${patientId}/visits/`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => invalidatePatientQueries(queryClient, patientId),
  })
}

export function useUpdateVisit(visitId: string, patientId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: VisitUpdate) =>
      apiFetch<Visit>(`/api/visits/${visitId}/`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => invalidatePatientQueries(queryClient, patientId),
  })
}

export function useSignVisit(visitId: string, patientId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: SignVisitRequest) =>
      apiFetch<Visit>(`/api/visits/${visitId}/sign/`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => invalidatePatientQueries(queryClient, patientId),
  })
}

export function useReopenVisit(visitId: string, patientId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: () =>
      apiFetch<Visit>(`/api/visits/${visitId}/reopen/`, {
        method: 'POST',
        body: JSON.stringify({}),
      }),
    onSuccess: () => invalidatePatientQueries(queryClient, patientId),
  })
}

export function useDeleteVisit(patientId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (visitId: string) =>
      apiFetch<void>(`/api/visits/${visitId}/`, {
        method: 'DELETE',
      }),
    onSuccess: () => invalidatePatientQueries(queryClient, patientId),
  })
}
