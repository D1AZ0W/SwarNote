import { useState, type FormEvent } from 'react'
import { AlertCircle, Plus } from 'lucide-react'
import { toast } from 'sonner'

import { useCreatePatient } from '@/api/queries'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ApiError } from '@/lib/api'
import type { Patient, PatientSex } from '@/types/api'

interface NewPatientDialogProps {
  onCreated: (patient: Patient) => void
  triggerVariant?: 'default' | 'outline'
  triggerSize?: 'default' | 'sm'
}

export function NewPatientDialog({
  onCreated,
  triggerVariant = 'outline',
  triggerSize = 'sm',
}: NewPatientDialogProps) {
  const [open, setOpen] = useState(false)
  const [fullName, setFullName] = useState('')
  const [age, setAge] = useState('')
  const [sex, setSex] = useState<PatientSex>('female')
  const [phone, setPhone] = useState('')
  const [formError, setFormError] = useState<string | null>(null)

  const createPatient = useCreatePatient()

  function resetForm() {
    setFullName('')
    setAge('')
    setSex('female')
    setPhone('')
    setFormError(null)
  }

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen)
    if (!nextOpen) {
      resetForm()
      createPatient.reset()
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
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

    try {
      const created = await createPatient.mutateAsync({
        full_name: trimmedName,
        age: parsedAge,
        sex,
        phone: phone.trim() || undefined,
      })
      toast.success(`Added ${created.full_name}`)
      resetForm()
      setOpen(false)
      onCreated(created)
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.detail)
      } else if (err instanceof Error) {
        setFormError(err.message)
      } else {
        setFormError('Could not create patient. Please try again.')
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant={triggerVariant} size={triggerSize} className="min-h-9">
          <Plus data-icon="inline-start" aria-hidden="true" />
          Add patient
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add synthetic patient</DialogTitle>
          <DialogDescription>
            Create a demo patient record. Do not enter real patient information.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {formError ? (
            <Alert variant="destructive">
              <AlertCircle aria-hidden="true" />
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          ) : null}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-patient-full-name">Full name</Label>
            <Input
              id="new-patient-full-name"
              name="full_name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Hari Prasad Sharma"
              autoComplete="off"
              required
              disabled={createPatient.isPending}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-patient-age">Age</Label>
              <Input
                id="new-patient-age"
                name="age"
                type="number"
                min={0}
                max={120}
                inputMode="numeric"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                placeholder="34"
                required
                disabled={createPatient.isPending}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-patient-sex">Sex</Label>
              <select
                id="new-patient-sex"
                name="sex"
                value={sex}
                onChange={(e) => setSex(e.target.value as PatientSex)}
                disabled={createPatient.isPending}
                className="h-8 w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-1 text-base text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
              >
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="new-patient-phone">Phone (optional)</Label>
            <Input
              id="new-patient-phone"
              name="phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="9800000000"
              autoComplete="off"
              disabled={createPatient.isPending}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={createPatient.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={createPatient.isPending}>
              {createPatient.isPending ? 'Creating patient...' : 'Create patient'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
