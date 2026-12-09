import { Separator } from '@/components/ui/separator'
import {
  formatSexLabel,
  formatVisitDateTime,
  isMedicationFlagged,
} from '@/features/patients/format'
import type { PatientDetail, Visit } from '@/types/api'

interface PrintableVisitProps {
  patient: PatientDetail
  visit: Visit | null
}

const SOAP_SECTIONS = [
  { key: 'subjective', label: 'Subjective' },
  { key: 'objective', label: 'Objective' },
  { key: 'assessment', label: 'Assessment' },
  { key: 'plan', label: 'Plan' },
] as const

export function PrintableVisit({ patient, visit }: PrintableVisitProps) {
  if (!visit) return null

  return (
    <article
      aria-label="Printable clinical note"
      className="hidden bg-white text-black print:block"
    >
      <header className="flex items-start justify-between gap-4 pb-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-[-0.025em] text-black">
            SwarNote — Clinical Visit Note
          </h1>
          <p className="text-xs text-neutral-600">Synthetic demo data — no real patients</p>
        </div>
        <div className="text-right font-mono text-xs tabular-nums text-neutral-600">
          <div>Status: {visit.status === 'signed' ? 'Signed' : 'Draft'}</div>
          <div>Visit ID: {visit.id}</div>
        </div>
      </header>

      <Separator />

      <section className="grid grid-cols-2 gap-4 py-4 text-sm">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">Patient</span>
          <span className="font-semibold">{patient.full_name}</span>
          <span>
            {patient.age} yrs · {formatSexLabel(patient.sex)}
            {patient.phone ? ` · ${patient.phone}` : ''}
          </span>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">Encounter</span>
          <span>Recorded: {formatVisitDateTime(visit.created_at)}</span>
          <span>Created by: {visit.created_by_role}</span>
          {visit.status === 'signed' && visit.signed_at ? (
            <span>
              Signed by {visit.signed_by_role ?? 'doctor'} on {formatVisitDateTime(visit.signed_at)}
            </span>
          ) : null}
        </div>
      </section>

      <Separator />

      <section className="flex flex-col gap-3 py-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide">SOAP Note</h2>
        <dl className="flex flex-col gap-2.5 text-sm">
          {SOAP_SECTIONS.map(({ key, label }) => (
            <div key={key} className="flex flex-col gap-0.5">
              <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
              <dd className="whitespace-pre-wrap">{visit.soap_note[key].trim() || '—'}</dd>
            </div>
          ))}
        </dl>
      </section>

      {visit.vitals.length > 0 ? (
        <>
          <Separator />
          <section className="flex flex-col gap-2 py-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide">Vitals</h2>
            <ul className="grid grid-cols-2 gap-2 text-sm">
              {visit.vitals.map((vital) => (
                <li key={vital.id} className="flex justify-between gap-2 border-b pb-1">
                  <span>{vital.label}</span>
                  <span className="font-mono tabular-nums">
                    {vital.value}
                    {vital.unit ? ` ${vital.unit}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}

      {visit.medications.length > 0 ? (
        <>
          <Separator />
          <section className="flex flex-col gap-2 py-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide">Medications</h2>
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-1.5 pr-3 font-medium">Medication</th>
                  <th className="py-1.5 pr-3 font-medium">Dose</th>
                  <th className="py-1.5 pr-3 font-medium">Frequency</th>
                  <th className="py-1.5 pr-3 font-medium">Duration</th>
                  <th className="py-1.5 font-medium">Verification</th>
                </tr>
              </thead>
              <tbody>
                {visit.medications.map((med) => {
                  const statusLabel = med.verified_by_clinician
                    ? 'Verified'
                    : isMedicationFlagged(med)
                      ? 'Verify dosage'
                      : 'Extracted'
                  return (
                    <tr key={med.id} className="border-b">
                      <td className="py-1.5 pr-3 font-medium">{med.name}</td>
                      <td className="py-1.5 pr-3 font-mono">{med.dose ?? '—'}</td>
                      <td className="py-1.5 pr-3 font-mono">{med.frequency ?? '—'}</td>
                      <td className="py-1.5 pr-3 font-mono">{med.duration ?? '—'}</td>
                      <td className="py-1.5">{statusLabel}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>
        </>
      ) : null}

      {visit.transcript_text.trim() ? (
        <>
          <Separator />
          <section className="flex flex-col gap-2 py-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide">Transcript</h2>
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{visit.transcript_text}</p>
          </section>
        </>
      ) : null}
    </article>
  )
}
