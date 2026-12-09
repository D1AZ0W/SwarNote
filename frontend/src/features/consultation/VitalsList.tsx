import { useState } from 'react'
import { QuoteIcon, Trash2Icon } from 'lucide-react'

import { ConfirmDialog } from '@/components/ConfirmDialog'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import type { EvidenceSpan, Vital } from '@/types/api'

import { spansEqual } from './format'

export interface VitalsListProps {
  vitals: Vital[]
  onChange: (next: Vital[]) => void
  activeSpan: EvidenceSpan | null
  onSelectSpan: (span: EvidenceSpan | null) => void
  readOnly: boolean
}

export function VitalsList({
  vitals,
  onChange,
  activeSpan,
  onSelectSpan,
  readOnly,
}: VitalsListProps) {
  const [removeIndex, setRemoveIndex] = useState<number | null>(null)
  const pendingVital = removeIndex !== null ? vitals[removeIndex] ?? null : null

  const handleConfirmRemove = () => {
    if (removeIndex === null) return
    const removed = vitals[removeIndex]
    if (removed && spansEqual(activeSpan, removed.evidence_span)) {
      onSelectSpan(null)
    }
    onChange(vitals.filter((_, idx) => idx !== removeIndex))
    setRemoveIndex(null)
  }
  const handleVitalFieldChange = (index: number, field: 'value' | 'unit', value: string) => {
    const next = vitals.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    onChange(next)
  }

  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>Vitals</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {vitals.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No vitals extracted from this consultation.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {vitals.map((vital, index) => {
              const hasSpan = vital.evidence_span !== null
              const isActive = spansEqual(activeSpan, vital.evidence_span)
              const valueId = `vital-value-${index}`
              const unitId = `vital-unit-${index}`

              return (
                <article
                  key={`${vital.type}-${vital.label}-${index}`}
                  aria-label={vital.label}
                  onClick={() => {
                    if (hasSpan) onSelectSpan(vital.evidence_span)
                  }}
                  className={cn(
                    'flex flex-col gap-3 rounded-lg border p-3.5 transition-colors duration-150',
                    hasSpan && 'cursor-pointer hover:bg-muted/40',
                    isActive && 'border-warning-border bg-warning-surface/40',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-foreground">{vital.label}</span>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        disabled={!hasSpan}
                        onClick={(event) => {
                          event.stopPropagation()
                          if (hasSpan) onSelectSpan(vital.evidence_span)
                        }}
                      >
                        <QuoteIcon data-icon="inline-start" />
                        {hasSpan ? 'Show quote' : 'No quote'}
                      </Button>
                      {!readOnly ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          aria-label={`Remove ${vital.label}`}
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
                    className="grid grid-cols-2 gap-2.5"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={valueId} className="text-xs text-muted-foreground">
                        Value
                      </Label>
                      <Input
                        id={valueId}
                        value={vital.value}
                        readOnly={readOnly}
                        aria-readonly={readOnly}
                        onChange={(event) => handleVitalFieldChange(index, 'value', event.target.value)}
                        className={cn(
                          'font-mono',
                          readOnly && 'cursor-not-allowed bg-muted/40 text-muted-foreground',
                        )}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <Label htmlFor={unitId} className="text-xs text-muted-foreground">
                        Unit
                      </Label>
                      <Input
                        id={unitId}
                        value={vital.unit}
                        readOnly={readOnly}
                        aria-readonly={readOnly}
                        onChange={(event) => handleVitalFieldChange(index, 'unit', event.target.value)}
                        className={cn(
                          'font-mono',
                          readOnly && 'cursor-not-allowed bg-muted/40 text-muted-foreground',
                        )}
                      />
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </CardContent>

      <ConfirmDialog
        open={pendingVital !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setRemoveIndex(null)
        }}
        title={pendingVital ? `Remove ${pendingVital.label}?` : 'Remove vital?'}
        description={
          pendingVital
            ? `Remove ${pendingVital.label} (${pendingVital.value}${pendingVital.unit ? ` ${pendingVital.unit}` : ''}) from this draft consultation? Save draft to persist the change.`
            : 'Remove this vital from the draft consultation?'
        }
        confirmLabel="Remove vital"
        variant="destructive"
        onConfirm={handleConfirmRemove}
      />
    </Card>
  )
}
