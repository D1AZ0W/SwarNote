import { AlertCircleIcon, ClockIcon, PlayIcon } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import type { DemoSample } from '@/types/api'

import { formatClock } from './format'

export interface SampleClipPickerProps {
  samples: DemoSample[] | undefined
  isLoading: boolean
  isError: boolean
  errorDetail?: string
  onRetry?: () => void
  onSelectSample: (sampleId: string) => void
  disabled?: boolean
}

export function SampleClipPicker({
  samples,
  isLoading,
  isError,
  errorDetail,
  onRetry,
  onSelectSample,
  disabled = false,
}: SampleClipPickerProps) {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3" aria-label="Loading sample consultations">
        {[0, 1, 2].map((index) => (
          <Card key={index} size="sm">
            <CardHeader>
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-16" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-10 w-full" />
            </CardContent>
            <CardFooter>
              <Skeleton className="h-9 w-full" />
            </CardFooter>
          </Card>
        ))}
      </div>
    )
  }

  if (isError) {
    return (
      <Alert variant="destructive">
        <AlertCircleIcon />
        <AlertTitle>Could not load sample consultations</AlertTitle>
        <AlertDescription className="flex flex-col gap-3">
          <p>{errorDetail || 'Check that the backend server is reachable and try again.'}</p>
          {onRetry ? (
            <div>
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                Retry loading samples
              </Button>
            </div>
          ) : null}
        </AlertDescription>
      </Alert>
    )
  }

  if (!samples || samples.length === 0) {
    return (
      <p className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
        No sample consultations are available right now.
      </p>
    )
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {samples.map((sample) => (
        <Card
          key={sample.id}
          size="sm"
          className="justify-between transition-colors hover:border-primary/35"
        >
          <CardHeader>
            <div className="flex items-start justify-between gap-2">
              <CardTitle className="text-sm font-semibold text-foreground">
                {sample.title}
              </CardTitle>
              <span className="inline-flex shrink-0 items-center gap-1 font-mono text-xs text-muted-foreground tabular-nums">
                <ClockIcon className="size-3.5" aria-hidden="true" />
                {formatClock(sample.duration_sec)}
              </span>
            </div>
            <CardDescription className="text-xs leading-relaxed">
              {sample.description}
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={disabled}
              onClick={() => onSelectSample(sample.id)}
              className="w-full min-h-11"
            >
              <PlayIcon data-icon="inline-start" />
              Use this sample
            </Button>
          </CardFooter>
        </Card>
      ))}
    </div>
  )
}
