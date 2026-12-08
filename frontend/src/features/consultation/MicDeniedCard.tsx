import { MicOffIcon, RefreshCwIcon } from 'lucide-react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'

import { SampleClipPicker, type SampleClipPickerProps } from './SampleClipPicker'

export interface MicDeniedCardProps extends SampleClipPickerProps {
  reason: string
  onRetryMic: () => void
}

export function MicDeniedCard({
  reason,
  onRetryMic,
  ...sampleProps
}: MicDeniedCardProps) {
  return (
    <div className="flex flex-col gap-5 rounded-xl border border-warning-border bg-card p-5">
      <Alert className="border-warning-border bg-warning-surface text-warning-foreground">
        <MicOffIcon />
        <AlertTitle>Microphone unavailable</AlertTitle>
        <AlertDescription className="flex flex-col gap-3 text-warning-foreground/90">
          <p>{reason}</p>
          <div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRetryMic}
              className="bg-background text-foreground transition-transform duration-150 ease-out active:scale-[0.97]"
            >
              <RefreshCwIcon data-icon="inline-start" />
              Try microphone again
            </Button>
          </div>
        </AlertDescription>
      </Alert>

      <Separator />

      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold text-foreground">
          Use a pre-loaded Nepali-English sample instead
        </h3>
        <SampleClipPicker {...sampleProps} />
      </div>
    </div>
  )
}
