import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import type { Soap } from '@/types/api'

const SOAP_FIELDS: ReadonlyArray<{
  key: keyof Soap
  code: 'S' | 'O' | 'A' | 'P'
  label: string
  badgeClass: string
}> = [
  {
    key: 'subjective',
    code: 'S',
    label: 'Subjective',
    badgeClass: 'border-soap-s/25 bg-soap-s-surface text-soap-s',
  },
  {
    key: 'objective',
    code: 'O',
    label: 'Objective',
    badgeClass: 'border-soap-o/25 bg-soap-o-surface text-soap-o',
  },
  {
    key: 'assessment',
    code: 'A',
    label: 'Assessment',
    badgeClass: 'border-soap-a/30 bg-soap-a-surface text-soap-a',
  },
  {
    key: 'plan',
    code: 'P',
    label: 'Plan',
    badgeClass: 'border-soap-p/25 bg-soap-p-surface text-soap-p',
  },
]

export interface SoapEditorProps {
  soap: Soap
  onChange: (next: Soap) => void
  readOnly: boolean
}

export function SoapEditor({ soap, onChange, readOnly }: SoapEditorProps) {
  return (
    <Card>
      <CardHeader className="border-b">
        <CardTitle>SOAP note</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {SOAP_FIELDS.map(({ key, code, label, badgeClass }) => {
          const fieldId = `soap-${key}`
          return (
            <div key={key} className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    'inline-flex size-5 shrink-0 items-center justify-center rounded-md border font-mono text-[11px] font-semibold',
                    badgeClass,
                  )}
                >
                  {code}
                </span>
                <Label htmlFor={fieldId}>{label}</Label>
              </div>
              <Textarea
                id={fieldId}
                value={soap[key]}
                readOnly={readOnly}
                aria-readonly={readOnly}
                onChange={(event) =>
                  onChange({
                    ...soap,
                    [key]: event.target.value,
                  })
                }
                rows={3}
                className={cn(
                  readOnly &&
                    'cursor-not-allowed bg-muted/40 text-muted-foreground dark:bg-muted/25',
                )}
              />
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
