import { Button } from '@/components/ui/button'
import type { Visit } from '@/types/api'

export interface ConsultationWorkspaceProps {
  patientId: string
  visit?: Visit
  onClose: () => void
}

export function ConsultationWorkspace({
  patientId,
  visit,
  onClose,
}: ConsultationWorkspaceProps) {
  return (
    <section
      aria-label="Consultation workspace"
      data-patient-id={patientId}
      data-visit-id={visit?.id}
      className="flex items-center justify-between rounded-lg border bg-card p-6"
    >
      <h2 className="text-base font-semibold">Consultation workspace</h2>
      <Button type="button" variant="outline" onClick={onClose}>
        Close
      </Button>
    </section>
  )
}
