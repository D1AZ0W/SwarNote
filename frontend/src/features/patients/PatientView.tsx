import { useState } from 'react'
import { flushSync } from 'react-dom'
import { AlertCircle, Mic } from 'lucide-react'

import { usePatient } from '@/api/queries'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ConsultationWorkspace } from '@/features/consultation/ConsultationWorkspace'
import { PrintableVisit } from '@/features/patients/PrintableVisit'
import { SummaryCard } from '@/features/patients/SummaryCard'
import { VisitTimeline } from '@/features/patients/VisitTimeline'
import { formatSexLabel, formatVisitCount } from '@/features/patients/format'
import { ApiError } from '@/lib/api'
import type { Visit } from '@/types/api'

interface PatientViewProps {
  patientId: string
}

export function PatientView({ patientId }: PatientViewProps) {
  const [workspace, setWorkspace] = useState<{ visit?: Visit } | null>(null)
  const [printingVisit, setPrintingVisit] = useState<Visit | null>(null)
  const patientQuery = usePatient(patientId)

  function handlePrintVisit(visit: Visit) {
    flushSync(() => {
      setPrintingVisit(visit)
    })
    window.print()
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

  const patient = patientQuery.data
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

          {!workspace ? (
            <Button
              type="button"
              className="min-h-11 shrink-0"
              onClick={() => setWorkspace({})}
            >
              <Mic data-icon="inline-start" aria-hidden="true" />
              Record consultation
            </Button>
          ) : null}
        </div>

        {workspace ? (
          <ConsultationWorkspace
            patientId={patient.id}
            visit={workspace.visit}
            onClose={() => setWorkspace(null)}
          />
        ) : (
          <>
            <SummaryCard patientId={patient.id} />
            <VisitTimeline
              visits={patient.visits}
              onOpenVisit={(visit) => setWorkspace({ visit })}
              onPrintVisit={handlePrintVisit}
            />
          </>
        )}
      </div>

      <PrintableVisit patient={patient} visit={printingVisit} />
    </>
  )
}
