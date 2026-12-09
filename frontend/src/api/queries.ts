import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { apiClient } from '@/lib/api'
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
    queryFn: async () => (await apiClient.get<Patient[]>('/api/patients/')).data,
  })
}

export function usePatient(id: string | null | undefined) {
  return useQuery({
    queryKey: qk.patient(id ?? ''),
    queryFn: async () => (await apiClient.get<PatientDetail>(`/api/patients/${id}/`)).data,
    enabled: Boolean(id),
  })
}

export function usePatientSummary(id: string | null | undefined) {
  return useQuery({
    queryKey: qk.summary(id ?? ''),
    queryFn: async () => (await apiClient.get<PatientSummary>(`/api/patients/${id}/summary/`)).data,
    enabled: Boolean(id),
  })
}

export function useDemoSamples() {
  return useQuery({
    queryKey: qk.samples,
    queryFn: async () => (await apiClient.get<DemoSample[]>('/api/demo/samples/')).data,
  })
}

export function useCreatePatient() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (payload: PatientCreate) =>
      (await apiClient.post<Patient>('/api/patients/', payload)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.patients }),
  })
}

export function useUpdatePatient(patientId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (payload: PatientUpdate) =>
      (await apiClient.patch<Patient>(`/api/patients/${patientId}/`, payload)).data,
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
    mutationFn: async (patientId: string) => {
      await apiClient.delete(`/api/patients/${patientId}/`)
    },
    onSuccess: (_data, deletedPatientId) => {
      queryClient.removeQueries({ queryKey: qk.patient(deletedPatientId) })
      queryClient.removeQueries({ queryKey: qk.summary(deletedPatientId) })
      return queryClient.invalidateQueries({ queryKey: qk.patients })
    },
  })
}

export function useProcessConsultation() {
  return useMutation({
    mutationFn: async (input: ProcessConsultationInput) => {
      if ('sampleId' in input) {
        return (
          await apiClient.post<ConsultationExtraction>('/api/consultations/process/', {
            sample_id: input.sampleId,
          })
        ).data
      }

      const formData = new FormData()
      formData.append('audio', input.audio, input.filename)
      return (await apiClient.post<ConsultationExtraction>('/api/consultations/process/', formData))
        .data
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
    mutationFn: async (payload: VisitCreate) =>
      (await apiClient.post<Visit>(`/api/patients/${patientId}/visits/`, payload)).data,
    onSuccess: () => invalidatePatientQueries(queryClient, patientId),
  })
}

export function useUpdateVisit(visitId: string, patientId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (payload: VisitUpdate) =>
      (await apiClient.patch<Visit>(`/api/visits/${visitId}/`, payload)).data,
    onSuccess: () => invalidatePatientQueries(queryClient, patientId),
  })
}

export function useSignVisit(visitId: string, patientId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (payload: SignVisitRequest) =>
      (await apiClient.post<Visit>(`/api/visits/${visitId}/sign/`, payload)).data,
    onSuccess: () => invalidatePatientQueries(queryClient, patientId),
  })
}

export function useReopenVisit(visitId: string, patientId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async () => (await apiClient.post<Visit>(`/api/visits/${visitId}/reopen/`, {})).data,
    onSuccess: () => invalidatePatientQueries(queryClient, patientId),
  })
}

export function useDeleteVisit(patientId: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (visitId: string) => {
      await apiClient.delete(`/api/visits/${visitId}/`)
    },
    onSuccess: () => invalidatePatientQueries(queryClient, patientId),
  })
}
