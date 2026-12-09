import { AlertCircle, Copy } from 'lucide-react'
import { toast } from 'sonner'

import { usePatientSummary } from '@/api/queries'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { formatVisitCount } from '@/features/patients/format'
import { ApiError } from '@/lib/api'

interface SummaryCardProps {
  patientId: string
}

export function SummaryCard({ patientId }: SummaryCardProps) {
  const summaryQuery = usePatientSummary(patientId)
  const summary = summaryQuery.data

  const hasSummary = Boolean(summary && summary.visit_count > 0 && summary.bullets.length > 0)

  async function handleCopySummary() {
    if (!summary || summary.bullets.length === 0) return

    const text = summary.bullets.map((bullet) => `- ${bullet}`).join('\n')
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Summary copied to clipboard')
    } catch {
      toast.error('Could not copy summary')
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Clinical history summary</CardTitle>
        {hasSummary && summary ? (
          <CardDescription className="tabular-nums">
            Based on {formatVisitCount(summary.visit_count)}
          </CardDescription>
        ) : null}
        {hasSummary ? (
          <CardAction>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-9"
              onClick={handleCopySummary}
            >
              <Copy data-icon="inline-start" aria-hidden="true" />
              Copy summary
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>

      <CardContent>
        {summaryQuery.isLoading ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        ) : summaryQuery.error ? (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertTitle>Could not load history summary</AlertTitle>
            <AlertDescription className="flex flex-col gap-2">
              <span>
                {summaryQuery.error instanceof ApiError
                  ? summaryQuery.error.detail
                  : summaryQuery.error.message}
              </span>
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void summaryQuery.refetch()
                  }}
                >
                  Try again
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        ) : hasSummary && summary ? (
          <ul className="flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed text-foreground marker:text-primary/70">
            {summary.bullets.map((bullet, index) => (
              <li key={index}>{bullet}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            No visits yet. Record a consultation to build history.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
