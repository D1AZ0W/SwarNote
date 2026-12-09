import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { AlertCircle, Mic, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { useDeletePatient, usePatient } from '@/api/queries'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ConsultationWorkspace } from '@/features/consultation/ConsultationWorkspace'
import { EditPatientDialog } from '@/features/patients/EditPatientDialog'
import { PrintableVisit } from '@/features/patients/PrintableVisit'
import { SummaryCard } from '@/features/patients/SummaryCard'
import { VisitTimeline } from '@/features/patients/VisitTimeline'
import { formatSexLabel, formatVisitCount } from '@/features/patients/format'
import { ApiError } from '@/lib/api'
import type { WorkspaceRoute } from '@/lib/navigation'
import { useRole } from '@/lib/role'
import type { Visit } from '@/types/api'

interface PatientViewProps {
  patientId: string
  workspace: WorkspaceRoute
  onWorkspaceChange: (next: WorkspaceRoute, mode?: 'push' | 'replace') => void
  onPatientDeleted?: (deletedId: string) => void
}

export function PatientView({
  patientId,
  workspace,
  onWorkspaceChange,
  onPatientDeleted,
}: PatientViewProps) {
  const { role } = useRole()
  const [visitOverride, setVisitOverride] = useState<Visit | null>(null)
  const [createdSessionVisitId, setCreatedSessionVisitId] = useState<string | null>(null)
  const [printingVisit, setPrintingVisit] = useState<Visit | null>(null)
  const [showEditPatient, setShowEditPatient] = useState(false)
  const [showDeletePatient, setShowDeletePatient] = useState(false)
  const patientQuery = usePatient(patientId)
  const deletePatient = useDeletePatient()

  const patient = patientQuery.data
  const activeVisit =
    workspace.kind === 'visit' && patient
      ? (visitOverride?.id === workspace.visitId
          ? visitOverride
          : patient.visits.find((item) => item.id === workspace.visitId))
      : undefined

  const isMissingVisitRoute =
    workspace.kind === 'visit' && Boolean(patient) && activeVisit === undefined
  const isWorkspaceOpen =
    workspace.kind === 'new' || (workspace.kind === 'visit' && activeVisit !== undefined)

  useEffect(() => {
    if (isMissingVisitRoute) {
      onWorkspaceChange({ kind: 'timeline' }, 'replace')
    }
  }, [isMissingVisitRoute, onWorkspaceChange])

  function handlePrintVisit(visit: Visit) {
    flushSync(() => {
      setPrintingVisit(visit)
    })
    window.print()
  }

  async function handleConfirmDeletePatient() {
    if (!patientQuery.data) return
    const target = patientQuery.data
    try {
      await deletePatient.mutateAsync(target.id)
      setShowDeletePatient(false)
      toast.success(`Deleted ${target.full_name}`)
      onPatientDeleted?.(target.id)
    } catch (err) {
      const detail =
        err instanceof ApiError
          ? err.detail
          : err instanceof Error
            ? err.message
            : 'Could not delete patient.'
      toast.error(detail)
    }
  }

  if (patientQuery.isLoading) {
    return (
      <div className="flex flex-col gap-5" aria-busy="true">
        <div className="flex items-center justify-between gap-4 border-b pb-4">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-32" />
          </div>
          <Skeleton className="h-11 w-44" />
        </div>
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    )
  }

  if (patientQuery.error) {
    const detail =
      patientQuery.error instanceof ApiError
        ? patientQuery.error.detail
        : patientQuery.error.message
    return (
      <Alert variant="destructive">
        <AlertCircle aria-hidden="true" />
        <AlertTitle>Could not load patient record</AlertTitle>
        <AlertDescription className="flex flex-col gap-3">
          <span>{detail}</span>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void patientQuery.refetch()
              }}
            >
              Try again
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    )
  }

  if (!patient) return null

  return (
    <>
      <div className="flex flex-col gap-6 print:hidden">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-semibold tracking-tight text-foreground">
              {patient.full_name}
            </h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
              <span>
                {patient.age} yrs · {formatSexLabel(patient.sex)}
              </span>
              {patient.phone ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-xs">{patient.phone}</span>
                </>
              ) : null}
              <span aria-hidden="true">·</span>
              <span className="font-mono text-xs">{formatVisitCount(patient.visits.length)}</span>
            </p>
          </div>

          {!isWorkspaceOpen ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="min-h-11 shrink-0"
                onClick={() => setShowEditPatient(true)}
              >
                <Pencil data-icon="inline-start" aria-hidden="true" />
                Edit patient
              </Button>
              {role === 'doctor' ? (
                <Button
                  type="button"
                  variant="destructive"
                  className="min-h-11 shrink-0"
                  onClick={() => setShowDeletePatient(true)}
                >
                  <Trash2 data-icon="inline-start" aria-hidden="true" />
                  Delete patient
                </Button>
              ) : null}
              <Button
                type="button"
                className="min-h-11 shrink-0"
                onClick={() => {
                  setVisitOverride(null)
                  setCreatedSessionVisitId(null)
                  onWorkspaceChange({ kind: 'new' }, 'push')
                }}
              >
                <Mic data-icon="inline-start" aria-hidden="true" />
                Record consultation
              </Button>
            </div>
          ) : null}
        </div>

        {isWorkspaceOpen ? (
          <ConsultationWorkspace
            key={
              workspace.kind === 'new' ||
              (workspace.kind === 'visit' && createdSessionVisitId === workspace.visitId)
                ? 'new'
                : workspace.visitId
            }
            patientId={patient.id}
            visit={activeVisit}
            onClose={() => {
              setVisitOverride(null)
              setCreatedSessionVisitId(null)
              onWorkspaceChange({ kind: 'timeline' }, 'push')
            }}
            onVisitCreated={(created) => {
              setVisitOverride(created)
              setCreatedSessionVisitId(created.id)
              onWorkspaceChange({ kind: 'visit', visitId: created.id }, 'replace')
            }}
            onVisitDeleted={() => {
              if (printingVisit?.id === activeVisit?.id) {
                setPrintingVisit(null)
              }
              setVisitOverride(null)
              setCreatedSessionVisitId(null)
              onWorkspaceChange({ kind: 'timeline' }, 'replace')
            }}
          />
        ) : (
          <>
            <SummaryCard patientId={patient.id} />
            <VisitTimeline
              visits={patient.visits}
              onOpenVisit={(visit) => {
                setVisitOverride(visit)
                setCreatedSessionVisitId(null)
                onWorkspaceChange({ kind: 'visit', visitId: visit.id }, 'push')
              }}
              onReopenAndOpenVisit={(reopenedVisit) => {
                setVisitOverride(reopenedVisit)
                setCreatedSessionVisitId(null)
                onWorkspaceChange({ kind: 'visit', visitId: reopenedVisit.id }, 'push')
              }}
              onDeleteVisit={(deletedVisitId) => {
                if (printingVisit?.id === deletedVisitId) {
                  setPrintingVisit(null)
                }
              }}
              onPrintVisit={handlePrintVisit}
            />
          </>
        )}
      </div>

      <EditPatientDialog
        open={showEditPatient}
        onOpenChange={setShowEditPatient}
        patient={patient}
      />

      <ConfirmDialog
        open={showDeletePatient}
        onOpenChange={setShowDeletePatient}
        title={`Delete ${patient.full_name}?`}
        description={`This permanently deletes ${patient.full_name} and ${formatVisitCount(patient.visits.length)}, including all SOAP notes, vitals, and medications. This action cannot be undone.`}
        confirmLabel={deletePatient.isPending ? 'Deleting patient...' : 'Delete patient'}
        variant="destructive"
        isPending={deletePatient.isPending}
        onConfirm={() => void handleConfirmDeletePatient()}
      />

      <PrintableVisit patient={patient} visit={printingVisit} />
    </>
  )
}
