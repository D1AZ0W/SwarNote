import { useState } from 'react'
import { AlertTriangle, Download, FilePenLine, FileText, Printer, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import { useDeleteVisit, useReopenVisit } from '@/api/queries'
import { ConfirmDialog } from '@/components/ConfirmDialog'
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
import { useRole } from '@/lib/role'
import type { Visit } from '@/types/api'

interface VisitTimelineProps {
  visits: Visit[]
  onOpenVisit: (visit: Visit) => void
  onReopenAndOpenVisit?: (reopenedVisit: Visit) => void
  onDeleteVisit?: (deletedVisitId: string) => void
  onPrintVisit: (visit: Visit) => void
}

export function VisitTimeline({
  visits,
  onOpenVisit,
  onReopenAndOpenVisit,
  onDeleteVisit,
  onPrintVisit,
}: VisitTimelineProps) {
  const { role } = useRole()
  const [exportingVisitId, setExportingVisitId] = useState<string | null>(null)
  const [reopenTarget, setReopenTarget] = useState<Visit | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Visit | null>(null)

  const reopenVisit = useReopenVisit(reopenTarget?.id ?? '', reopenTarget?.patient ?? '')
  const deleteVisit = useDeleteVisit(deleteTarget?.patient ?? visits[0]?.patient ?? '')

  async function handleConfirmReopen() {
    if (!reopenTarget) return
    try {
      const reopened = await reopenVisit.mutateAsync()
      setReopenTarget(null)
      toast.success('Signed note reopened as draft.')
      onReopenAndOpenVisit?.(reopened)
    } catch (err) {
      if (err instanceof ApiError) {
        toast.error(err.detail)
      } else if (err instanceof Error) {
        toast.error(err.message)
      } else {
        toast.error('Could not reopen signed note.')
      }
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return
    const deletedId = deleteTarget.id
    try {
      await deleteVisit.mutateAsync(deletedId)
      setDeleteTarget(null)
      toast.success('Visit deleted.')
      onDeleteVisit?.(deletedId)
    } catch (err) {
      if (err instanceof ApiError) {
        toast.error(err.detail)
      } else if (err instanceof Error) {
        toast.error(err.message)
      } else {
        toast.error('Could not delete visit.')
      }
    }
  }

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
                      <>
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
                        {role === 'doctor' ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="min-h-9"
                            onClick={() => setReopenTarget(visit)}
                          >
                            <FilePenLine data-icon="inline-start" aria-hidden="true" />
                            Edit signed note
                          </Button>
                        ) : null}
                      </>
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

                    {role === 'doctor' || visit.status === 'draft' ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        className="min-h-9"
                        onClick={() => setDeleteTarget(visit)}
                      >
                        <Trash2 data-icon="inline-start" aria-hidden="true" />
                        Delete visit
                      </Button>
                    ) : null}
                  </CardFooter>
                </Card>
              </li>
            )
          })}
        </ol>
      )}

      <ConfirmDialog
        open={reopenTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setReopenTarget(null)
        }}
        title="Reopen signed note for editing?"
        description="This returns the signed note to draft status and clears its signature record so you can edit and re-sign it."
        confirmLabel={reopenVisit.isPending ? 'Reopening...' : 'Reopen note'}
        isPending={reopenVisit.isPending}
        onConfirm={() => void handleConfirmReopen()}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setDeleteTarget(null)
        }}
        title={deleteTarget?.status === 'signed' ? 'Delete signed visit?' : 'Delete draft visit?'}
        description={
          deleteTarget?.status === 'signed'
            ? `This permanently deletes the signed clinical note from ${formatVisitDateTime(deleteTarget.created_at)}, including its SOAP note, vitals, and medications. This action cannot be undone.`
            : `This permanently deletes the draft visit from ${deleteTarget ? formatVisitDateTime(deleteTarget.created_at) : ''}. This action cannot be undone.`
        }
        confirmLabel={deleteVisit.isPending ? 'Deleting...' : 'Delete visit'}
        variant="destructive"
        isPending={deleteVisit.isPending}
        onConfirm={() => void handleConfirmDelete()}
      />
    </section>
  )
}
