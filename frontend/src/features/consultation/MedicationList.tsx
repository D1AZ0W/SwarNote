import { useState } from 'react'
import { AlertTriangleIcon, CheckCircle2Icon, QuoteIcon, Trash2Icon } from 'lucide-react'

import { ConfirmDialog } from '@/components/ConfirmDialog'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import type { EvidenceSpan, Medication, Role } from '@/types/api'

import { spansEqual } from './format'

export interface MedicationListProps {
  medications: Medication[]
  onChange: (next: Medication[]) => void
  activeSpan: EvidenceSpan | null
  onSelectSpan: (span: EvidenceSpan | null) => void
  role: Role
  isSigned: boolean
}

export function MedicationList({
  medications,
  onChange,
  activeSpan,
  onSelectSpan,
  role,
  isSigned,
}: MedicationListProps) {
  const medsReadOnly = isSigned || role === 'nurse'
  const [removeIndex, setRemoveIndex] = useState<number | null>(null)
  const pendingMedication = removeIndex !== null ? medications[removeIndex] ?? null : null

  const handleConfirmRemove = () => {
    if (removeIndex === null) return
    const removed = medications[removeIndex]
    if (removed && spansEqual(activeSpan, removed.evidence_span)) {
      onSelectSpan(null)
    }
    onChange(medications.filter((_, idx) => idx !== removeIndex))
    setRemoveIndex(null)
  }

  const handleFieldChange = (
    index: number,
    field: 'dose' | 'frequency' | 'duration',
    value: string,
  ) => {
    const next = medications.map((med, idx) =>
      idx === index ? { ...med, [field]: value === '' ? null : value } : med,
    )
    onChange(next)
  }

  const handleVerifiedToggle = (index: number, checked: boolean) => {
    const next = medications.map((med, idx) =>
      idx === index ? { ...med, verified_by_clinician: checked } : med,
    )
    onChange(next)
  }

  return (
    <Card>
      <CardHeader className="border-b">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>Medications</CardTitle>
          {isSigned ? (
            <CardDescription className="text-xs font-medium text-muted-foreground">
              Signed — read only
            </CardDescription>
          ) : role === 'nurse' ? (
            <CardDescription className="text-xs font-medium text-muted-foreground">
              Doctor reviews medications
            </CardDescription>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-3">
        {medications.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No medications extracted from this consultation.
          </p>
        ) : (
          medications.map((med, index) => {
            const hasSpan = med.evidence_span !== null
            const isActive = spansEqual(activeSpan, med.evidence_span)
            const showVerifyBadge = med.needs_verification && !med.verified_by_clinician
            const doseId = `med-dose-${index}`
            const frequencyId = `med-frequency-${index}`
            const durationId = `med-duration-${index}`
            const verifiedId = `med-verified-${index}`

            return (
              <article
                key={`${med.name}-${index}`}
                aria-label={med.name}
                onClick={() => {
                  if (hasSpan) onSelectSpan(med.evidence_span)
                }}
                className={cn(
                  'flex flex-col gap-3 rounded-lg border p-3.5 transition-colors duration-150',
                  hasSpan && 'cursor-pointer hover:bg-muted/40',
                  isActive && 'border-warning-border bg-warning-surface/40',
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold text-foreground">{med.name}</h4>
                    {showVerifyBadge ? (
                      <Badge
                        variant="outline"
                        className="border-warning-border bg-warning-surface text-warning-foreground"
                      >
                        <AlertTriangleIcon />
                        Verify dosage
                      </Badge>
                    ) : null}
                    {med.verified_by_clinician ? (
                      <Badge
                        variant="outline"
                        className="border-signed-border bg-signed-surface text-signed-foreground"
                      >
                        <CheckCircle2Icon />
                        Verified
                      </Badge>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      disabled={!hasSpan}
                      onClick={(event) => {
                        event.stopPropagation()
                        if (hasSpan) onSelectSpan(med.evidence_span)
                      }}
                    >
                      <QuoteIcon data-icon="inline-start" />
                      {hasSpan ? 'Show quote' : 'No quote'}
                    </Button>
                    {!medsReadOnly ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        aria-label={`Remove ${med.name}`}
                        className="text-muted-foreground hover:text-destructive"
                        onClick={(event) => {
                          event.stopPropagation()
                          setRemoveIndex(index)
                        }}
                      >
                        <Trash2Icon data-icon="inline-start" />
                        Remove
                      </Button>
                    ) : null}
                  </div>
                </div>

                <div
                  className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
                  onClick={(event) => event.stopPropagation()}
                >
                  <div className="flex flex-col gap-1">
                    <Label htmlFor={doseId} className="text-xs text-muted-foreground">
                      Dose
                    </Label>
                    <Input
                      id={doseId}
                      value={med.dose ?? ''}
                      readOnly={medsReadOnly}
                      aria-readonly={medsReadOnly}
                      onChange={(event) => handleFieldChange(index, 'dose', event.target.value)}
                      className={cn(medsReadOnly && 'cursor-not-allowed bg-muted/40 text-muted-foreground')}
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label htmlFor={frequencyId} className="text-xs text-muted-foreground">
                      Frequency
                    </Label>
                    <Input
                      id={frequencyId}
                      value={med.frequency ?? ''}
                      readOnly={medsReadOnly}
                      aria-readonly={medsReadOnly}
                      onChange={(event) =>
                        handleFieldChange(index, 'frequency', event.target.value)
                      }
                      className={cn(medsReadOnly && 'cursor-not-allowed bg-muted/40 text-muted-foreground')}
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label htmlFor={durationId} className="text-xs text-muted-foreground">
                      Duration
                    </Label>
                    <Input
                      id={durationId}
                      value={med.duration ?? ''}
                      readOnly={medsReadOnly}
                      aria-readonly={medsReadOnly}
                      onChange={(event) => handleFieldChange(index, 'duration', event.target.value)}
                      className={cn(medsReadOnly && 'cursor-not-allowed bg-muted/40 text-muted-foreground')}
                    />
                  </div>
                </div>

                {!medsReadOnly ? (
                  <div
                    className="flex items-center gap-2 pt-1"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Checkbox
                      id={verifiedId}
                      checked={med.verified_by_clinician}
                      onCheckedChange={(checked) => handleVerifiedToggle(index, checked === true)}
                    />
                    <Label htmlFor={verifiedId} className="text-xs font-medium text-foreground">
                      Mark verified
                    </Label>
                  </div>
                ) : null}
              </article>
            )
          })
        )}
      </CardContent>

      <ConfirmDialog
        open={pendingMedication !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setRemoveIndex(null)
        }}
        title={pendingMedication ? `Remove ${pendingMedication.name}?` : 'Remove medication?'}
        description={
          pendingMedication
            ? `Remove ${pendingMedication.name} from this draft consultation? Save draft to persist the change.`
            : 'Remove this medication from the draft consultation?'
        }
        confirmLabel="Remove medication"
        variant="destructive"
        onConfirm={handleConfirmRemove}
      />
    </Card>
  )
}
