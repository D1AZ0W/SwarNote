export type Role = 'doctor' | 'nurse'
export type PatientSex = 'male' | 'female' | 'other'
export type VisitStatus = 'draft' | 'signed'
export type WarningSeverity = 'info' | 'warning' | 'error'

export interface EvidenceSpan {
  start_char: number
  end_char: number
  quote: string
}

export interface TranscriptSegment {
  start_sec: number
  end_sec: number
  speaker: string
  text: string
}

export interface Transcript {
  raw_text: string
  detected_languages: string[]
  segments: TranscriptSegment[]
}

export interface Soap {
  subjective: string
  objective: string
  assessment: string
  plan: string
}

export interface Vital {
  type: string
  label: string
  value: string
  unit: string
  confidence: number | null
  evidence_span: EvidenceSpan | null
}

export interface Medication {
  name: string
  dose: string | null
  frequency: string | null
  duration: string | null
  confidence: number | null
  needs_verification: boolean
  verified_by_clinician: boolean
  evidence_span: EvidenceSpan | null
}

export interface Warning {
  code: string
  severity: WarningSeverity
  field_path: string
  message: string
}

export interface ExtractionMeta {
  provider: string
  latency_ms: number
  schema_retries: number
}

export interface AIExtraction {
  transcript: Transcript
  soap: Soap
  vitals: Vital[]
  medications: Medication[]
  warnings: Warning[]
}

export interface ConsultationExtraction extends AIExtraction {
  meta?: ExtractionMeta | null
}

export interface Patient {
  id: string
  full_name: string
  age: number
  sex: PatientSex
  phone: string
  is_demo: boolean
  created_at: string
  updated_at: string
  visit_count: number
}

export interface PatientCreate {
  full_name: string
  age: number
  sex: PatientSex
  phone?: string
}

export type PatientUpdate = Partial<PatientCreate>

export type VisitVital = Vital & { id: string }
export type VisitMedication = Medication & { id: string }

export interface Visit {
  id: string
  patient: string
  status: VisitStatus
  transcript_text: string
  transcript_segments: TranscriptSegment[]
  detected_languages: string[]
  warnings: Warning[]
  ai_provider: string
  created_by_role: Role
  signed_by_role: Role | null
  signed_at: string | null
  created_at: string
  updated_at: string
  soap_note: Soap
  vitals: VisitVital[]
  medications: VisitMedication[]
}

export type PatientDetail = Patient & { visits: Visit[] }

export type VisitCreate = ConsultationExtraction

export interface VisitUpdate {
  transcript_text?: string
  soap_note?: Partial<Soap>
  vitals?: Vital[]
  medications?: Medication[]
}

export interface SignVisitRequest {
  acknowledge_warnings: boolean
}

export interface PatientSummary {
  patient_id: string
  bullets: string[]
  visit_count: number
  cached: boolean
}

export interface DemoSample {
  id: string
  title: string
  description: string
  duration_sec: number
  audio_url: string | null
}

export interface ApiErrorPayload {
  code: string
  detail: string
}

export type ProcessConsultationInput =
  | { sampleId: string }
  | { audio: Blob; filename: string }
