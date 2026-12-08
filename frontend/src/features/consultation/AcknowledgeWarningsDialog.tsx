import { AlertTriangleIcon } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { Medication } from '@/types/api'

export interface AcknowledgeWarningsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  flaggedMedications: Medication[]
  isSubmitting: boolean
  onConfirmAcknowledge: () => void
}

function describeMissingFields(med: Medication): string {
  const missing: string[] = []
  if (!med.dose || !med.dose.trim()) missing.push('dose')
  if (!med.frequency || !med.frequency.trim()) missing.push('frequency')
  if (!med.duration || !med.duration.trim()) missing.push('duration')

  if (missing.length === 0) return 'flagged for clinician verification'
  if (missing.length === 1) return `missing ${missing[0]}`
  if (missing.length === 2) return `missing ${missing[0]} and ${missing[1]}`
  return `missing ${missing[0]}, ${missing[1]}, and ${missing[2]}`
}

export function AcknowledgeWarningsDialog({
  open,
  onOpenChange,
  flaggedMedications,
  isSubmitting,
  onConfirmAcknowledge,
}: AcknowledgeWarningsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2 text-warning-foreground">
            <AlertTriangleIcon className="size-4 shrink-0" aria-hidden="true" />
            <DialogTitle>Unverified medication warnings</DialogTitle>
          </div>
          <DialogDescription>
            The following medications still need dosage verification. Review and mark them verified,
            or acknowledge the warnings to finalize this note.
          </DialogDescription>
        </DialogHeader>

        {flaggedMedications.length > 0 ? (
          <ul className="flex flex-col gap-2 rounded-lg border border-warning-border bg-warning-surface p-3 text-sm text-warning-foreground">
            {flaggedMedications.map((med, index) => (
              <li key={`${med.name}-${index}`} className="flex flex-col gap-0.5">
                <span className="font-semibold">{med.name}</span>
                <span className="text-xs text-warning-foreground/90">
                  {describeMissingFields(med)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-lg border border-warning-border bg-warning-surface p-3 text-sm text-warning-foreground">
            One or more medications require clinician verification before signing.
          </p>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            Keep editing
          </Button>
          <Button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirmAcknowledge}
            className="transition-transform duration-150 ease-out active:scale-[0.97]"
          >
            Sign with acknowledged warnings
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
