import { useState, type FormEvent } from 'react'
import { AlertCircle } from 'lucide-react'
import { toast } from 'sonner'

import { useUpdatePatient } from '@/api/queries'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatSexLabel } from '@/features/patients/format'
import { ApiError } from '@/lib/api'
import type { Patient, PatientSex, PatientUpdate } from '@/types/api'

interface EditPatientDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  patient: Patient
  onUpdated?: (patient: Patient) => void
}

interface EditPatientFormProps {
  patient: Patient
  onClose: () => void
  onUpdated?: (patient: Patient) => void
}

function EditPatientForm({ patient, onClose, onUpdated }: EditPatientFormProps) {
  const [fullName, setFullName] = useState(patient.full_name)
  const [age, setAge] = useState(String(patient.age))
  const [sex, setSex] = useState<PatientSex>(patient.sex)
  const [phone, setPhone] = useState(patient.phone)
  const [pendingUpdate, setPendingUpdate] = useState<PatientUpdate | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const updatePatient = useUpdatePatient(patient.id)

  function handleReviewSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const trimmedName = fullName.trim()
    if (!trimmedName) {
      setFormError('Enter the patient full name.')
      return
    }

    const parsedAge = Number(age)
    if (!age.trim() || !Number.isInteger(parsedAge) || parsedAge < 0 || parsedAge > 120) {
      setFormError('Age must be a whole number between 0 and 120.')
      return
    }

    setPendingUpdate({
      full_name: trimmedName,
      age: parsedAge,
      sex,
      phone: phone.trim(),
    })
  }

  async function handleConfirmUpdate() {
    if (!pendingUpdate) return
    setFormError(null)

    try {
      const updated = await updatePatient.mutateAsync(pendingUpdate)
      toast.success(`Updated ${updated.full_name}`)
      onUpdated?.(updated)
      onClose()
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.detail)
      } else if (err instanceof Error) {
        setFormError(err.message)
      } else {
        setFormError('Could not update patient. Please try again.')
      }
    }
  }

  if (pendingUpdate) {
    return (
      <div className="flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>Confirm patient changes?</DialogTitle>
          <DialogDescription>
            Verify the updated patient details before saving to the record.
          </DialogDescription>
        </DialogHeader>

        {formError ? (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        ) : null}

        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
          <dt className="text-muted-foreground">Full name</dt>
          <dd className="font-medium text-foreground">{pendingUpdate.full_name}</dd>
          <dt className="text-muted-foreground">Age</dt>
          <dd className="font-mono text-foreground">{pendingUpdate.age} yrs</dd>
          <dt className="text-muted-foreground">Sex</dt>
          <dd className="text-foreground">
            {formatSexLabel(pendingUpdate.sex ?? patient.sex)}
          </dd>
          <dt className="text-muted-foreground">Phone</dt>
          <dd className="font-mono text-foreground">{pendingUpdate.phone || 'None'}</dd>
        </dl>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={updatePatient.isPending}
            onClick={() => {
              setFormError(null)
              setPendingUpdate(null)
            }}
          >
            Back
          </Button>
          <Button
            type="button"
            disabled={updatePatient.isPending}
            onClick={() => void handleConfirmUpdate()}
          >
            {updatePatient.isPending ? 'Saving changes...' : 'Confirm changes'}
          </Button>
        </DialogFooter>
      </div>
    )
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Edit patient details</DialogTitle>
        <DialogDescription>
          Update synthetic patient demographics. Changes are reviewed before saving.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleReviewSubmit} className="flex flex-col gap-4" noValidate>
        {formError ? (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="edit-patient-full-name">Full name</Label>
          <Input
            id="edit-patient-full-name"
            name="full_name"
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            autoComplete="off"
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit-patient-age">Age</Label>
            <Input
              id="edit-patient-age"
              name="age"
              type="number"
              min={0}
              max={120}
              inputMode="numeric"
              value={age}
              onChange={(e) => setAge(e.target.value)}
              required
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="edit-patient-sex">Sex</Label>
            <select
              id="edit-patient-sex"
              name="sex"
              value={sex}
              onChange={(e) => setSex(e.target.value as PatientSex)}
              className="h-8 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-1 text-base text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
            >
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="edit-patient-phone">Phone (optional)</Label>
          <Input
            id="edit-patient-phone"
            name="phone"
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="off"
          />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Review changes</Button>
        </DialogFooter>
      </form>
    </>
  )
}

export function EditPatientDialog({
  open,
  onOpenChange,
  patient,
  onUpdated,
}: EditPatientDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open ? (
          <EditPatientForm
            key={patient.id}
            patient={patient}
            onClose={() => onOpenChange(false)}
            onUpdated={onUpdated}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
