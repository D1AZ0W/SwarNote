import { useEffect, useRef } from 'react'
import { XIcon } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import type { EvidenceSpan, TranscriptSegment } from '@/types/api'

import { formatClock } from './format'

export interface TranscriptPaneProps {
  rawText: string
  segments: TranscriptSegment[]
  detectedLanguages: string[]
  activeSpan: EvidenceSpan | null
  onClearSpan?: () => void
}

function isValidSpan(rawText: string, span: EvidenceSpan | null): span is EvidenceSpan {
  if (!span) return false
  return (
    Number.isInteger(span.start_char) &&
    Number.isInteger(span.end_char) &&
    span.start_char >= 0 &&
    span.start_char < span.end_char &&
    span.end_char <= rawText.length
  )
}

export function TranscriptPane({
  rawText,
  segments,
  detectedLanguages,
  activeSpan,
  onClearSpan,
}: TranscriptPaneProps) {
  const markRef = useRef<HTMLElement | null>(null)
  const validSpan = isValidSpan(rawText, activeSpan) ? activeSpan : null
  const activeStart = validSpan?.start_char ?? -1
  const activeEnd = validSpan?.end_char ?? -1

  useEffect(() => {
    const el = markRef.current
    if (activeStart < 0 || !el) return
    if (typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'center' })
    }
  }, [activeStart, activeEnd])

  const before = validSpan ? rawText.slice(0, validSpan.start_char) : rawText
  const highlighted = validSpan ? rawText.slice(validSpan.start_char, validSpan.end_char) : ''
  const after = validSpan ? rawText.slice(validSpan.end_char) : ''

  return (
    <Card className="lg:sticky lg:top-16 lg:max-h-[calc(100dvh-5.5rem)]">
      <CardHeader className="border-b">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle>Transcript</CardTitle>
            {detectedLanguages.length > 0 ? (
              <div className="flex items-center gap-1">
                {detectedLanguages.map((lang) => (
                  <Badge
                    key={lang}
                    variant="outline"
                    className="font-mono text-[11px] uppercase"
                  >
                    {lang}
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>

          {validSpan && onClearSpan ? (
            <Button type="button" variant="ghost" size="xs" onClick={onClearSpan}>
              <XIcon data-icon="inline-start" />
              Clear highlight
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5 overflow-y-auto">
        <div className="flex flex-col gap-2">
          <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Full transcript
          </h3>
          <p
            data-testid="transcript-raw-text"
            className="rounded-lg border bg-muted/35 p-3.5 text-sm leading-relaxed text-foreground whitespace-pre-wrap dark:bg-muted/25"
          >
            {before}
            {validSpan ? (
              <mark
                ref={markRef}
                data-testid="active-transcript-quote"
                className="rounded-xs bg-warning-surface px-1 py-0.5 text-warning-foreground ring-1 ring-warning-border"
              >
                {highlighted}
              </mark>
            ) : null}
            {after}
          </p>
        </div>

        {segments.length > 0 ? (
          <>
            <Separator />
            <div className="flex flex-col gap-2.5">
              <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Timestamped segments
              </h3>
              <ol className="flex flex-col gap-2.5">
                {segments.map((segment, index) => (
                  <li
                    key={`${segment.start_sec}-${segment.end_sec}-${index}`}
                    className="flex flex-col gap-1 rounded-lg border bg-card/80 p-3 transition-colors hover:border-border/90"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="font-medium capitalize text-foreground">
                        {segment.speaker || 'Clinician'}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatClock(segment.start_sec)} - {formatClock(segment.end_sec)}
                      </span>
                    </div>
                    <p className="text-sm leading-relaxed text-foreground">{segment.text}</p>
                  </li>
                ))}
              </ol>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  )
}
