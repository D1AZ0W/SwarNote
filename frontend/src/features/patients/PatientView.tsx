import { useState } from 'react'
import { AlertCircle, Mic } from 'lucide-react'

import { usePatient } from '@/api/queries'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { ConsultationWorkspace } from '@/features/consultation/ConsultationWorkspace'
import { ApiError } from '@/lib/api'
import type { Visit } from '@/types/api'

interface PatientViewProps {
  patientId: string
}

export function PatientView({ patientId }: PatientViewProps) {
  const [workspace, setWorkspace] = useState<{ visit?: Visit } | null>(null)
  const patientQuery = usePatient(patientId)

  if (patientQuery.isLoading) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-32 w-full" />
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
        <AlertDescription className="flex flex-col gap-2">
          <span>{detail}</span>
          <div>
            <Button type="button" variant="outline" size="sm" onClick={() => patientQuery.refetch()}>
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
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold tracking-tight">{patient.full_name}</h1>
          <p className="text-sm text-muted-foreground">
            {patient.age} yrs · {patient.sex}
          </p>
        </div>
        {!workspace ? (
          <Button type="button" className="min-h-11" onClick={() => setWorkspace({})}>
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
      ) : null}
    </div>
  )
}
