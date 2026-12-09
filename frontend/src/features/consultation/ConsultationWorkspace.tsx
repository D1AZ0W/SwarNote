import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  FilePenLineIcon,
  SaveIcon,
  ShieldCheckIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react'
import { toast } from 'sonner'

import {
  qk,
  useCreateVisit,
  useDeleteVisit,
  useDemoSamples,
  useProcessConsultation,
  useReopenVisit,
  useSignVisit,
  useUpdateVisit,
} from '@/api/queries'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { ApiError, apiFetch } from '@/lib/api'
import { useRole } from '@/lib/role'
import type {
  ConsultationExtraction,
  EvidenceSpan,
  ExtractionMeta,
  Medication,
  ProcessConsultationInput,
  Soap,
  TranscriptSegment,
  Visit,
  VisitCreate,
  VisitUpdate,
  Vital,
  Warning,
} from '@/types/api'

import { AcknowledgeWarningsDialog } from './AcknowledgeWarningsDialog'
import { formatSignedTimestamp, getErrorDetail } from './format'
import { MedicationList } from './MedicationList'
import { MicDeniedCard } from './MicDeniedCard'
import { ProcessingSkeleton } from './ProcessingSkeleton'
import { Recorder } from './Recorder'
import { SampleClipPicker } from './SampleClipPicker'
import { SoapEditor } from './SoapEditor'
import { TranscriptPane } from './TranscriptPane'
import { VitalsList } from './VitalsList'

export interface ConsultationWorkspaceProps {
  patientId: string
  visit?: Visit
  onClose: () => void
  onVisitCreated?: (visit: Visit) => void
  onVisitDeleted?: () => void
}

interface ReviewDraftState {
  rawText: string
  segments: TranscriptSegment[]
  detectedLanguages: string[]
  soap: Soap
  vitals: Vital[]
  medications: Medication[]
  originalExtractedMedications: Medication[]
  warnings: Warning[]
  meta: ExtractionMeta | null
}

function stripVital(vital: Vital): Vital {
  return {
    type: vital.type,
    label: vital.label,
    value: vital.value,
    unit: vital.unit,
    confidence: vital.confidence,
    evidence_span: vital.evidence_span,
  }
}

function stripMedication(med: Medication): Medication {
  const dose = med.dose?.trim() || null
  const frequency = med.frequency?.trim() || null
  const duration = med.duration?.trim() || null
  return {
    name: med.name,
    dose,
    frequency,
    duration,
    confidence: med.confidence,
    needs_verification: med.needs_verification,
    verified_by_clinician: med.verified_by_clinician,
    evidence_span: med.evidence_span,
  }
}

function draftFromVisit(visit: Visit): ReviewDraftState {
  const meds = visit.medications.map(stripMedication)
  return {
    rawText: visit.transcript_text,
    segments: visit.transcript_segments,
    detectedLanguages: visit.detected_languages,
    soap: { ...visit.soap_note },
    vitals: visit.vitals.map(stripVital),
    medications: meds,
    originalExtractedMedications: meds,
    warnings: visit.warnings,
    meta: null,
  }
}

function draftFromExtraction(extraction: ConsultationExtraction): ReviewDraftState {
  const meds = extraction.medications.map(stripMedication)
  return {
    rawText: extraction.transcript.raw_text,
    segments: extraction.transcript.segments,
    detectedLanguages: extraction.transcript.detected_languages,
    soap: { ...extraction.soap },
    vitals: extraction.vitals.map(stripVital),
    medications: meds,
    originalExtractedMedications: meds,
    warnings: extraction.warnings,
    meta: extraction.meta ?? null,
  }
}

interface ConsultationInputStageProps {
  isProcessing: boolean
  isBusy: boolean
  micDeniedReason: string | null
  onMicDenied: (reason: string) => void
  onRetryMic: () => void
  onProcessInput: (input: ProcessConsultationInput) => void
}

function ConsultationInputStage({
  isProcessing,
  isBusy,
  micDeniedReason,
  onMicDenied,
  onRetryMic,
  onProcessInput,
}: ConsultationInputStageProps) {
  const samplesQuery = useDemoSamples()

  if (isProcessing) {
    return <ProcessingSkeleton />
  }

  const samplePickerProps = {
    samples: samplesQuery.data,
    isLoading: samplesQuery.isLoading,
    isError: samplesQuery.isError,
    errorDetail: samplesQuery.error ? getErrorDetail(samplesQuery.error) : undefined,
    onRetry: () => void samplesQuery.refetch(),
    onSelectSample: (sampleId: string) => onProcessInput({ sampleId }),
    disabled: isBusy,
  }

  if (micDeniedReason) {
    return (
      <MicDeniedCard
        reason={micDeniedReason}
        onRetryMic={onRetryMic}
        {...samplePickerProps}
      />
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <Recorder
        disabled={isBusy}
        onAudioReady={(audio, filename) => onProcessInput({ audio, filename })}
        onMicDenied={onMicDenied}
      />

      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-semibold text-foreground">
            Pre-loaded Nepali-English samples
          </h3>
          <p className="text-xs text-muted-foreground">
            Run a clinic sample to test transcription, SOAP extraction, and dosage verification.
          </p>
        </div>
        <SampleClipPicker {...samplePickerProps} />
      </div>
    </div>
  )
}

export function ConsultationWorkspace({
  patientId,
  visit,
  onClose,
  onVisitCreated,
  onVisitDeleted,
}: ConsultationWorkspaceProps) {
  const { role } = useRole()
  const queryClient = useQueryClient()

  const [savedVisit, setSavedVisit] = useState<Visit | null>(() => visit ?? null)
  const [draft, setDraft] = useState<ReviewDraftState | null>(() =>
    visit ? draftFromVisit(visit) : null,
  )
  const [isDirty, setIsDirty] = useState(false)
  const [activeSpan, setActiveSpan] = useState<EvidenceSpan | null>(null)
  const [micDeniedReason, setMicDeniedReason] = useState<string | null>(null)
  const [showAcknowledgeDialog, setShowAcknowledgeDialog] = useState(false)
  const [showReopenDialog, setShowReopenDialog] = useState(false)
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)
  const [isSigningFlow, setIsSigningFlow] = useState(false)

  const processConsultation = useProcessConsultation()
  const createVisit = useCreateVisit(patientId)
  const updateVisit = useUpdateVisit(savedVisit?.id ?? '', patientId)
  const signVisit = useSignVisit(savedVisit?.id ?? '', patientId)
  const reopenVisit = useReopenVisit(savedVisit?.id ?? '', patientId)
  const deleteVisit = useDeleteVisit(patientId)

  const isSigned = savedVisit?.status === 'signed'
  const isBusy =
    processConsultation.isPending ||
    createVisit.isPending ||
    updateVisit.isPending ||
    signVisit.isPending ||
    reopenVisit.isPending ||
    deleteVisit.isPending ||
    isSigningFlow

  const syncFromVisit = useCallback((nextVisit: Visit) => {
    setSavedVisit(nextVisit)
    setDraft(draftFromVisit(nextVisit))
    setIsDirty(false)
  }, [])

  const runProcess = useCallback(
    async (input: ProcessConsultationInput) => {
      try {
        const extraction = await processConsultation.mutateAsync(input)
        setSavedVisit(null)
        setDraft(draftFromExtraction(extraction))
        setIsDirty(true)
        setActiveSpan(null)
        setMicDeniedReason(null)
      } catch (error) {
        toast.error(getErrorDetail(error, 'Failed to process consultation audio.'))
      }
    },
    [processConsultation],
  )

  const buildCreatePayload = useCallback(
    (currentDraft: ReviewDraftState): VisitCreate => ({
      transcript: {
        raw_text: currentDraft.rawText,
        detected_languages: currentDraft.detectedLanguages,
        segments: currentDraft.segments,
      },
      soap: currentDraft.soap,
      vitals: currentDraft.vitals.map(stripVital),
      medications:
        role === 'nurse'
          ? currentDraft.originalExtractedMedications.map((med) => ({
              ...stripMedication(med),
              verified_by_clinician: false,
            }))
          : currentDraft.medications.map(stripMedication),
      warnings: currentDraft.warnings,
      meta: currentDraft.meta,
    }),
    [role],
  )

  const buildUpdatePayload = useCallback(
    (currentDraft: ReviewDraftState): VisitUpdate => {
      const payload: VisitUpdate = {
        transcript_text: currentDraft.rawText,
        soap_note: currentDraft.soap,
        vitals: currentDraft.vitals.map(stripVital),
      }
      if (role === 'doctor') {
        payload.medications = currentDraft.medications.map(stripMedication)
      }
      return payload
    },
    [role],
  )

  const handleSaveDraft = useCallback(async () => {
    if (!draft || isSigned || isBusy) return
    try {
      if (!savedVisit) {
        const created = await createVisit.mutateAsync(buildCreatePayload(draft))
        syncFromVisit(created)
        onVisitCreated?.(created)
      } else {
        const updated = await updateVisit.mutateAsync(buildUpdatePayload(draft))
        syncFromVisit(updated)
      }
      toast.success('Draft saved.')
    } catch (error) {
      toast.error(getErrorDetail(error, 'Could not save draft.'))
    }
  }, [
    buildCreatePayload,
    buildUpdatePayload,
    createVisit,
    draft,
    isBusy,
    isSigned,
    onVisitCreated,
    savedVisit,
    syncFromVisit,
    updateVisit,
  ])

  const handleSignNote = useCallback(async () => {
    if (!draft || role !== 'doctor' || isSigned || isBusy) return

    setIsSigningFlow(true)
    try {
      let createdVisitId: string | null = null

      if (!savedVisit) {
        const created = await createVisit.mutateAsync(buildCreatePayload(draft))
        syncFromVisit(created)
        onVisitCreated?.(created)
        createdVisitId = created.id
      } else if (isDirty) {
        const updated = await updateVisit.mutateAsync(buildUpdatePayload(draft))
        syncFromVisit(updated)
      }

      let signed: Visit
      if (createdVisitId) {
        // useSignVisit still holds the empty id from before this render, so post directly and invalidate.
        signed = await apiFetch<Visit>(`/api/visits/${createdVisitId}/sign/`, {
          method: 'POST',
          body: JSON.stringify({ acknowledge_warnings: false }),
        })
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: qk.patients }),
          queryClient.invalidateQueries({ queryKey: qk.patient(patientId) }),
          queryClient.invalidateQueries({ queryKey: qk.summary(patientId) }),
        ])
      } else {
        signed = await signVisit.mutateAsync({ acknowledge_warnings: false })
      }

      syncFromVisit(signed)
      toast.success('Clinical note signed.')
    } catch (error) {
      if (error instanceof ApiError && error.status === 400 && error.code === 'UNVERIFIED_MEDICATIONS') {
        setShowAcknowledgeDialog(true)
      } else {
        toast.error(getErrorDetail(error, 'Could not sign clinical note.'))
      }
    } finally {
      setIsSigningFlow(false)
    }
  }, [
    buildCreatePayload,
    buildUpdatePayload,
    createVisit,
    draft,
    isBusy,
    isDirty,
    isSigned,
    onVisitCreated,
    patientId,
    queryClient,
    role,
    savedVisit,
    signVisit,
    syncFromVisit,
    updateVisit,
  ])

  const handleAcknowledgeSign = useCallback(async () => {
    if (!savedVisit || role !== 'doctor' || isSigned || isBusy) return
    setIsSigningFlow(true)
    try {
      const signed = await signVisit.mutateAsync({ acknowledge_warnings: true })
      syncFromVisit(signed)
      setShowAcknowledgeDialog(false)
      toast.success('Clinical note signed.')
    } catch (error) {
      toast.error(getErrorDetail(error, 'Could not sign clinical note.'))
    } finally {
      setIsSigningFlow(false)
    }
  }, [isBusy, isSigned, role, savedVisit, signVisit, syncFromVisit])

  const handleConfirmReopen = useCallback(async () => {
    if (!savedVisit || !isSigned || role !== 'doctor' || isBusy) return
    try {
      const reopened = await reopenVisit.mutateAsync()
      syncFromVisit(reopened)
      setShowReopenDialog(false)
      toast.success('Signed note reopened as draft.')
    } catch (error) {
      toast.error(getErrorDetail(error, 'Could not reopen signed note.'))
    }
  }, [isBusy, isSigned, reopenVisit, role, savedVisit, syncFromVisit])

  const handleConfirmDelete = useCallback(async () => {
    if (!savedVisit || (isSigned && role !== 'doctor') || isBusy) return
    try {
      await deleteVisit.mutateAsync(savedVisit.id)
      setShowDeleteDialog(false)
      toast.success('Visit deleted.')
      if (onVisitDeleted) {
        onVisitDeleted()
      } else {
        onClose()
      }
    } catch (error) {
      toast.error(getErrorDetail(error, 'Could not delete visit.'))
    }
  }, [deleteVisit, isBusy, isSigned, onClose, onVisitDeleted, role, savedVisit])

  const flaggedMedications = draft
    ? draft.medications.filter((med) => med.needs_verification && !med.verified_by_clinician)
    : []

  return (
    <section
      aria-label="Consultation workspace"
      data-patient-id={patientId}
      data-visit-id={savedVisit?.id}
      className="flex flex-col gap-5 rounded-xl border bg-card p-4 shadow-xs sm:p-6"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-foreground">
              {draft ? 'Consultation review' : 'New consultation'}
            </h2>
            {draft ? (
              isSigned ? (
                <Badge
                  variant="outline"
                  className="border-signed-border bg-signed-surface text-signed-foreground"
                >
                  <CheckCircle2Icon />
                  Signed
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="border-draft-border bg-draft-surface text-draft-foreground"
                >
                  Draft
                </Badge>
              )
            ) : null}
          </div>

          {isSigned && savedVisit ? (
            <p className="text-xs text-signed-foreground">
              Signed by {savedVisit.signed_by_role ?? 'doctor'} at{' '}
              {formatSignedTimestamp(savedVisit.signed_at)}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {draft && !isSigned ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={isBusy}
                onClick={() => void handleSaveDraft()}
                className="min-h-11 transition-transform duration-150 ease-out active:scale-[0.97]"
              >
                <SaveIcon data-icon="inline-start" />
                Save draft
              </Button>

              {role === 'doctor' ? (
                <Button
                  type="button"
                  size="lg"
                  disabled={isBusy}
                  onClick={() => void handleSignNote()}
                  className="min-h-11 transition-transform duration-150 ease-out active:scale-[0.97]"
                >
                  <ShieldCheckIcon data-icon="inline-start" />
                  Verify &amp; sign note
                </Button>
              ) : null}
            </>
          ) : null}

          {isSigned && role === 'doctor' ? (
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={isBusy}
              onClick={() => setShowReopenDialog(true)}
              className="min-h-11 transition-transform duration-150 ease-out active:scale-[0.97]"
            >
              <FilePenLineIcon data-icon="inline-start" />
              Reopen to edit
            </Button>
          ) : null}

          {savedVisit && (!isSigned || role === 'doctor') ? (
            <Button
              type="button"
              variant="destructive"
              size="lg"
              disabled={isBusy}
              onClick={() => setShowDeleteDialog(true)}
              className="min-h-11 transition-transform duration-150 ease-out active:scale-[0.97]"
            >
              <Trash2Icon data-icon="inline-start" />
              Delete visit
            </Button>
          ) : null}

          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={onClose}
            className="min-h-11"
          >
            <XIcon data-icon="inline-start" />
            Close workspace
          </Button>
        </div>
      </header>

      <Separator />

      {!draft ? (
        <ConsultationInputStage
          isProcessing={processConsultation.isPending}
          isBusy={isBusy}
          micDeniedReason={micDeniedReason}
          onMicDenied={(reason) => setMicDeniedReason(reason)}
          onRetryMic={() => setMicDeniedReason(null)}
          onProcessInput={(input) => void runProcess(input)}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
          <TranscriptPane
            rawText={draft.rawText}
            segments={draft.segments}
            detectedLanguages={draft.detectedLanguages}
            activeSpan={activeSpan}
            onClearSpan={() => setActiveSpan(null)}
          />

          <div className="flex flex-col gap-5">
            {draft.warnings.length > 0 ? (
              <Alert className="border-warning-border bg-warning-surface text-warning-foreground">
                <AlertTriangleIcon />
                <AlertTitle>Clinical review warnings</AlertTitle>
                <AlertDescription className="text-warning-foreground/90">
                  <ul className="mt-1 flex list-disc flex-col gap-1 pl-4">
                    {draft.warnings.map((warning, index) => (
                      <li key={`${warning.code}-${warning.field_path}-${index}`}>
                        {warning.message}
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            ) : null}

            <SoapEditor
              soap={draft.soap}
              readOnly={isSigned}
              onChange={(nextSoap) => {
                setDraft((prev) => (prev ? { ...prev, soap: nextSoap } : prev))
                setIsDirty(true)
              }}
            />

            <VitalsList
              vitals={draft.vitals}
              readOnly={isSigned}
              activeSpan={activeSpan}
              onSelectSpan={setActiveSpan}
              onChange={(nextVitals) => {
                setDraft((prev) => (prev ? { ...prev, vitals: nextVitals } : prev))
                setIsDirty(true)
              }}
            />

            <MedicationList
              medications={draft.medications}
              role={role}
              isSigned={isSigned}
              activeSpan={activeSpan}
              onSelectSpan={setActiveSpan}
              onChange={(nextMedications) => {
                setDraft((prev) => (prev ? { ...prev, medications: nextMedications } : prev))
                setIsDirty(true)
              }}
            />
          </div>
        </div>
      )}

      <AcknowledgeWarningsDialog
        open={showAcknowledgeDialog}
        onOpenChange={setShowAcknowledgeDialog}
        flaggedMedications={flaggedMedications}
        isSubmitting={isBusy}
        onConfirmAcknowledge={() => void handleAcknowledgeSign()}
      />

      <ConfirmDialog
        open={showReopenDialog}
        onOpenChange={setShowReopenDialog}
        title="Reopen signed note for editing?"
        description="This returns the signed note to draft status and clears its signature record so you can edit and re-sign it."
        confirmLabel={reopenVisit.isPending ? 'Reopening...' : 'Reopen note'}
        isPending={reopenVisit.isPending}
        onConfirm={() => void handleConfirmReopen()}
      />

      <ConfirmDialog
        open={showDeleteDialog}
        onOpenChange={setShowDeleteDialog}
        title={isSigned ? 'Delete signed visit?' : 'Delete draft visit?'}
        description={
          isSigned
            ? 'This permanently deletes this signed clinical note, including its SOAP note, vitals, and medications. This action cannot be undone.'
            : 'This permanently deletes this draft visit, including its SOAP note, vitals, and medications. This action cannot be undone.'
        }
        confirmLabel={deleteVisit.isPending ? 'Deleting...' : 'Delete visit'}
        variant="destructive"
        isPending={deleteVisit.isPending}
        onConfirm={() => void handleConfirmDelete()}
      />
    </section>
  )
}
