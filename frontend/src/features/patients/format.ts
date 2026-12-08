import type { Medication, PatientSex } from '@/types/api'

const visitDateFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

export function formatSexLabel(sex: PatientSex): string {
  if (sex === 'female') return 'Female'
  if (sex === 'male') return 'Male'
  return 'Other'
}

export function formatVisitCount(count: number): string {
  return `${count} ${count === 1 ? 'visit' : 'visits'}`
}

export function formatVisitDateTime(iso: string): string {
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return visitDateFormatter.format(parsed)
}

export function isMedicationFlagged(medication: Medication): boolean {
  return medication.needs_verification && !medication.verified_by_clinician
}

export function formatMedicationDetail(medication: Medication): string {
  const parts = [medication.dose, medication.frequency, medication.duration]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
  return parts.join(' · ')
}
