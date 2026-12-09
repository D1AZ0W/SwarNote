import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import type { Soap } from '@/types/api'

const SOAP_FIELDS: ReadonlyArray<{ key: keyof Soap; label: string }> = [
  { key: 'subjective', label: 'Subjective' },
  { key: 'objective', label: 'Objective' },
  { key: 'assessment', label: 'Assessment' },
  { key: 'plan', label: 'Plan' },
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
        {SOAP_FIELDS.map(({ key, label }) => {
          const fieldId = `soap-${key}`
          return (
            <div key={key} className="flex flex-col gap-1.5">
              <Label htmlFor={fieldId}>{label}</Label>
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
                className={cn(readOnly && 'cursor-not-allowed bg-muted/40 text-muted-foreground')}
              />
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
