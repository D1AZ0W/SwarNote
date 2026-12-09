import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { NewPatientDialog } from '@/features/patients/NewPatientDialog'
import { formatSexLabel, formatVisitCount } from '@/features/patients/format'
import { cn } from '@/lib/utils'
import type { Patient } from '@/types/api'

interface PatientSidebarProps {
  patients: Patient[]
  selectedPatientId: string | null
  onSelectPatient: (patientId: string) => void
  onPatientCreated: (patient: Patient) => void
  isLoading: boolean
  hasError: boolean
}

export function PatientSidebar({
  patients,
  selectedPatientId,
  onSelectPatient,
  onPatientCreated,
  isLoading,
  hasError,
}: PatientSidebarProps) {
  return (
    <aside
      aria-label="Patient directory"
      className="w-full shrink-0 border-b border-sidebar-border bg-sidebar print:hidden md:flex md:w-72 md:flex-col md:border-r md:border-b-0"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3 md:border-b md:border-sidebar-border">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold tracking-[-0.015em] text-sidebar-foreground">
            Patients
          </h2>
          {!isLoading && !hasError ? (
            <span className="rounded-full bg-sidebar-accent px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-muted-foreground">
              {patients.length}
            </span>
          ) : null}
        </div>
        <NewPatientDialog onCreated={onPatientCreated} />
      </div>

      {isLoading ? (
        <div className="flex flex-col gap-2 px-4 pb-3 md:p-3" aria-busy="true">
          <Skeleton className="h-11 w-full md:h-14" />
          <Skeleton className="hidden h-14 w-full md:block" />
          <Skeleton className="hidden h-14 w-full md:block" />
        </div>
      ) : hasError ? (
        <p className="px-4 pb-3 text-xs text-muted-foreground md:p-4">
          Patient list unavailable.
        </p>
      ) : patients.length === 0 ? (
        <p className="px-4 pb-3 text-xs text-muted-foreground md:p-4">No patients recorded.</p>
      ) : (
        <>
          <div className="flex flex-col gap-1.5 px-4 pb-3 md:hidden">
            <Label htmlFor="mobile-patient-select" className="text-xs text-muted-foreground">
              Select patient
            </Label>
            <select
              id="mobile-patient-select"
              value={selectedPatientId ?? ''}
              onChange={(e) => {
                if (e.target.value) onSelectPatient(e.target.value)
              }}
              className="h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-sm text-foreground shadow-2xs outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/45"
            >
              {patients.map((patient) => (
                <option key={patient.id} value={patient.id}>
                  {patient.full_name} ({patient.age}, {formatSexLabel(patient.sex)} ·{' '}
                  {formatVisitCount(patient.visit_count)})
                </option>
              ))}
            </select>
          </div>

          <nav aria-label="Patients" className="hidden min-h-0 flex-1 overflow-y-auto p-2 md:block">
            <ul className="flex flex-col gap-1">
              {patients.map((patient) => {
                const isSelected = patient.id === selectedPatientId
                return (
                  <li key={patient.id}>
                    <button
                      type="button"
                      onClick={() => onSelectPatient(patient.id)}
                      aria-current={isSelected ? 'true' : undefined}
                      className={cn(
                        'relative flex min-h-14 w-full flex-col gap-1 overflow-hidden rounded-lg border px-3 py-2.5 text-left transition-[transform,background-color,border-color,box-shadow] duration-100 ease-out outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/45 active:scale-[0.985]',
                        isSelected
                          ? 'border-primary/35 bg-card pl-3.5 text-foreground shadow-xs ring-1 ring-primary/15'
                          : 'border-transparent text-sidebar-foreground hover:border-sidebar-border/80 hover:bg-sidebar-accent/80',
                      )}
                    >
                      {isSelected ? (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-2 left-1 w-0.5 rounded-full bg-primary"
                        />
                      ) : null}
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">{patient.full_name}</span>
                        <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                          {formatVisitCount(patient.visit_count)}
                        </span>
                      </div>
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {patient.age} yrs · {formatSexLabel(patient.sex)}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>
        </>
      )}
    </aside>
  )
}
