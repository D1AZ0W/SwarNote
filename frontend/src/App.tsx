import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AlertCircle, AudioLines, Users } from 'lucide-react'

import { qk, usePatients } from '@/api/queries'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { PatientSidebar } from '@/features/patients/PatientSidebar'
import { PatientView } from '@/features/patients/PatientView'
import { RoleSwitcher } from '@/features/patients/RoleSwitcher'
import { ApiError } from '@/lib/api'
import {
  navigateRoute,
  readRouteFromUrl,
  type AppRoute,
  type WorkspaceRoute,
} from '@/lib/navigation'
import type { Patient } from '@/types/api'

export function App() {
  const queryClient = useQueryClient()
  const patientsQuery = usePatients()
  const [route, setRoute] = useState<AppRoute>(() => readRouteFromUrl())

  useEffect(() => {
    const handlePopState = () => {
      setRoute(readRouteFromUrl())
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const patients = patientsQuery.data ?? []

  // Derive the effective selection during render so URL defaults to the first patient cleanly.
  const effectivePatientId =
    patients.length === 0
      ? null
      : route.patientId && patients.some((patient) => patient.id === route.patientId)
        ? route.patientId
        : patients[0].id

  const effectiveWorkspace = useMemo<WorkspaceRoute>(() => {
    if (effectivePatientId && route.patientId === effectivePatientId) {
      return route.workspace
    }
    return { kind: 'timeline' }
  }, [effectivePatientId, route.patientId, route.workspace])

  useEffect(() => {
    if (patientsQuery.isLoading || patientsQuery.error) return
    navigateRoute({ patientId: effectivePatientId, workspace: effectiveWorkspace }, 'replace')
  }, [effectivePatientId, effectiveWorkspace, patientsQuery.isLoading, patientsQuery.error])

  const go = useCallback((next: AppRoute, mode: 'push' | 'replace' = 'push') => {
    navigateRoute(next, mode)
    setRoute(next)
  }, [])

  function handleSelectPatient(patientId: string) {
    go({ patientId, workspace: { kind: 'timeline' } }, 'push')
  }

  function handlePatientCreated(patient: Patient) {
    queryClient.setQueryData<Patient[]>(qk.patients, (previous) =>
      previous ? [patient, ...previous.filter((item) => item.id !== patient.id)] : [patient],
    )
    go({ patientId: patient.id, workspace: { kind: 'timeline' } }, 'push')
  }

  function handlePatientDeleted(deletedId: string) {
    const remaining = patients.filter((item) => item.id !== deletedId)
    queryClient.setQueryData<Patient[]>(qk.patients, remaining)
    const nextId = remaining[0]?.id ?? null
    go({ patientId: nextId, workspace: { kind: 'timeline' } }, 'replace')
  }

  const handleWorkspaceChange = useCallback(
    (nextWorkspace: WorkspaceRoute, mode: 'push' | 'replace' = 'push') => {
      if (!effectivePatientId) return
      go({ patientId: effectivePatientId, workspace: nextWorkspace }, mode)
    },
    [effectivePatientId, go],
  )

  const patientsErrorDetail =
    patientsQuery.error instanceof ApiError
      ? patientsQuery.error.detail
      : patientsQuery.error?.message

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <header className="frosted-chrome sticky top-0 z-20 border-b border-border/75 bg-background/80 backdrop-blur-xl backdrop-saturate-150 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/20"
              aria-hidden="true"
            >
              <AudioLines className="size-4" />
            </span>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span className="text-base font-semibold tracking-[-0.02em] text-foreground">
                SwarNote
              </span>
              <span className="text-xs text-muted-foreground">
                Synthetic demo data — no real patients
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <RoleSwitcher />
          </div>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <PatientSidebar
          patients={patients}
          selectedPatientId={effectivePatientId}
          onSelectPatient={handleSelectPatient}
          onPatientCreated={handlePatientCreated}
          isLoading={patientsQuery.isLoading}
          hasError={Boolean(patientsQuery.error)}
        />

        <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 md:py-6">
          <div className="mx-auto w-full max-w-5xl">
            {patientsQuery.isLoading ? (
              <div className="flex flex-col gap-4" aria-busy="true">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-32 w-full" />
                <Skeleton className="h-44 w-full" />
              </div>
            ) : patientsQuery.error ? (
              <Alert variant="destructive">
                <AlertCircle aria-hidden="true" />
                <AlertTitle>Could not load patients</AlertTitle>
                <AlertDescription className="flex flex-col gap-3">
                  <span>{patientsErrorDetail ?? 'Unexpected error loading patient list.'}</span>
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void patientsQuery.refetch()
                      }}
                    >
                      Try again
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            ) : effectivePatientId ? (
              <PatientView
                key={effectivePatientId}
                patientId={effectivePatientId}
                workspace={effectiveWorkspace}
                onWorkspaceChange={handleWorkspaceChange}
                onPatientDeleted={handlePatientDeleted}
              />
            ) : (
              <section
                aria-label="No patients"
                className="flex flex-col items-start gap-3 rounded-xl border bg-card p-6 shadow-xs"
              >
                <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/20">
                  <Users className="size-5" aria-hidden="true" />
                </div>
                <div className="flex flex-col gap-1">
                  <h1 className="text-base font-semibold">No patients yet</h1>
                  <p className="text-sm text-muted-foreground">
                    Use Add patient to create a synthetic demo patient and start charting.
                  </p>
                </div>
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}

export default App
