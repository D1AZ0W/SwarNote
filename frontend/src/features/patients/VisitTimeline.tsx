import { useState } from 'react'
import { AlertTriangle, Download, FilePenLine, FileText, Printer } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card'
import { exportVisitJson } from '@/features/patients/exportVisit'
import {
  formatMedicationDetail,
  formatVisitCount,
  formatVisitDateTime,
  isMedicationFlagged,
} from '@/features/patients/format'
import { ApiError } from '@/lib/api'
import type { Visit } from '@/types/api'

interface VisitTimelineProps {
  visits: Visit[]
  onOpenVisit: (visit: Visit) => void
  onPrintVisit: (visit: Visit) => void
}

export function VisitTimeline({ visits, onOpenVisit, onPrintVisit }: VisitTimelineProps) {
  const [exportingVisitId, setExportingVisitId] = useState<string | null>(null)

  async function handleExportJson(visit: Visit) {
    setExportingVisitId(visit.id)
    try {
      const filename = await exportVisitJson(visit.id)
      toast.success(`Downloaded ${filename}`)
    } catch (err) {
      if (err instanceof ApiError) {
        toast.error(err.detail)
      } else if (err instanceof Error) {
        toast.error(err.message)
      } else {
        toast.error('Could not export visit JSON.')
      }
    } finally {
      setExportingVisitId(null)
    }
  }

  return (
    <section aria-label="Visit timeline" className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold tracking-tight">Visit timeline</h2>
        <span className="font-mono text-xs text-muted-foreground">
          {formatVisitCount(visits.length)}
        </span>
      </div>

      {visits.length === 0 ? (
        <Card>
          <CardContent className="py-6">
            <p className="text-sm text-muted-foreground">
              No visits recorded yet. Select Record consultation to capture audio or run a sample
              clip.
            </p>
          </CardContent>
        </Card>
      ) : (
        <ol className="flex flex-col gap-3">
          {visits.map((visit) => {
            const flaggedCount = visit.medications.filter(isMedicationFlagged).length
            const isExporting = exportingVisitId === visit.id
            const summaryLine =
              visit.soap_note.assessment.trim() ||
              visit.soap_note.subjective.trim() ||
              visit.transcript_text.trim()
            const planLine = visit.soap_note.plan.trim()

            return (
              <li key={visit.id}>
                <Card>
                  <CardHeader className="gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <time
                          dateTime={visit.created_at}
                          className="font-mono text-xs font-medium text-foreground"
                        >
                          {formatVisitDateTime(visit.created_at)}
                        </time>
                        {visit.status === 'signed' ? (
                          <Badge
                            variant="outline"
                            className="border-signed-border bg-signed-surface text-signed-foreground"
                          >
                            Signed
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="border-draft-border bg-draft-surface text-draft-foreground"
                          >
                            Draft
                          </Badge>
                        )}
                        {flaggedCount > 0 ? (
                          <Badge
                            variant="outline"
                            className="border-warning-border bg-warning-surface text-warning-foreground"
                          >
                            <AlertTriangle data-icon="inline-start" aria-hidden="true" />
                            {flaggedCount} {flaggedCount === 1 ? 'med' : 'meds'} to verify
                          </Badge>
                        ) : null}
                      </div>

                      <span className="text-xs text-muted-foreground">
                        {visit.status === 'signed' && visit.signed_at
                          ? `Signed by ${visit.signed_by_role ?? 'doctor'} · ${formatVisitDateTime(visit.signed_at)}`
                          : `Created by ${visit.created_by_role}`}
                      </span>
                    </div>
                  </CardHeader>

                  <CardContent className="flex flex-col gap-3">
                    {summaryLine || planLine ? (
                      <dl className="flex flex-col gap-1.5 text-sm">
                        {summaryLine ? (
                          <div className="flex flex-col gap-0.5">
                            <dt className="text-xs font-medium text-muted-foreground">
                              {visit.soap_note.assessment.trim()
                                ? 'Assessment'
                                : visit.soap_note.subjective.trim()
                                  ? 'Subjective'
                                  : 'Transcript'}
                            </dt>
                            <dd className="break-words text-foreground">{summaryLine}</dd>
                          </div>
                        ) : null}
                        {planLine ? (
                          <div className="flex flex-col gap-0.5">
                            <dt className="text-xs font-medium text-muted-foreground">Plan</dt>
                            <dd className="break-words text-muted-foreground">{planLine}</dd>
                          </div>
                        ) : null}
                      </dl>
                    ) : null}

                    {visit.vitals.length > 0 ? (
                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-muted-foreground">Vitals</span>
                        <div className="flex flex-wrap gap-1.5">
                          {visit.vitals.map((vital) => (
                            <Badge key={vital.id} variant="outline" className="gap-1.5">
                              <span>{vital.label}</span>
                              <span className="font-mono">
                                {vital.value}
                                {vital.unit ? ` ${vital.unit}` : ''}
                              </span>
                            </Badge>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {visit.medications.length > 0 ? (
                      <div className="flex flex-col gap-1.5">
                        <span className="text-xs font-medium text-muted-foreground">
                          Medications
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {visit.medications.map((med) => {
                            const flagged = isMedicationFlagged(med)
                            const detail = formatMedicationDetail(med)

                            return flagged ? (
                              <Badge
                                key={med.id}
                                variant="outline"
                                className="border-warning-border bg-warning-surface text-warning-foreground"
                              >
                                <AlertTriangle data-icon="inline-start" aria-hidden="true" />
                                {med.name}
                                {detail ? ` · ${detail}` : ''} · Verify dosage
                              </Badge>
                            ) : (
                              <Badge key={med.id} variant="secondary">
                                {med.name}
                                {detail ? ` · ${detail}` : ''}
                              </Badge>
                            )
                          })}
                        </div>
                      </div>
                    ) : null}
                  </CardContent>

                  <CardFooter className="flex flex-wrap items-center gap-2">
                    {visit.status === 'draft' ? (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        className="min-h-9"
                        onClick={() => onOpenVisit(visit)}
                      >
                        <FilePenLine data-icon="inline-start" aria-hidden="true" />
                        Open draft
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-9"
                        onClick={() => onOpenVisit(visit)}
                      >
                        <FileText data-icon="inline-start" aria-hidden="true" />
                        View note
                      </Button>
                    )}

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-9"
                      disabled={isExporting}
                      onClick={() => {
                        void handleExportJson(visit)
                      }}
                    >
                      <Download data-icon="inline-start" aria-hidden="true" />
                      {isExporting ? 'Exporting...' : 'Export JSON'}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="min-h-9"
                      onClick={() => onPrintVisit(visit)}
                    >
                      <Printer data-icon="inline-start" aria-hidden="true" />
                      Print visit
                    </Button>
                  </CardFooter>
                </Card>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
