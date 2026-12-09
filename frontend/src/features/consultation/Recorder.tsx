import { useCallback, useEffect, useRef, useState } from 'react'
import { MicIcon, SquareIcon } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

import { formatClock } from './format'

const MAX_RECORDING_BYTES = 10 * 1024 * 1024
const MAX_RECORDING_SECONDS = 5 * 60

const PREFERRED_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mp4',
] as const

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return ''
  }
  for (const mime of PREFERRED_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime
    }
  }
  return ''
}

function filenameForMimeType(mimeType: string): string {
  const base = mimeType.split(';')[0]?.trim().toLowerCase() ?? ''
  if (base === 'audio/ogg') return 'consultation.ogg'
  if (base === 'audio/mp4') return 'consultation.m4a'
  if (base === 'audio/wav' || base === 'audio/x-wav') return 'consultation.wav'
  return 'consultation.webm'
}

function readErrorProperty(error: unknown, key: 'name' | 'message'): string {
  if (typeof error === 'object' && error !== null && key in error) {
    const value = (error as Record<string, unknown>)[key]
    if (typeof value === 'string') return value
  }
  return ''
}

function describeMicError(error: unknown): { isPermissionOrDevice: boolean; message: string } {
  // DOMException does not always inherit from Error across realms/runtimes.
  const name = readErrorProperty(error, 'name')
  if (name === 'SecurityError') {
    return {
      isPermissionOrDevice: true,
      message:
        'Live microphone recording requires HTTPS or http://localhost. Open SwarNote over HTTPS or localhost, or choose a sample consultation below.',
    }
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      isPermissionOrDevice: true,
      message:
        'Microphone access was blocked in your browser. Allow microphone permission in site settings, or choose a sample consultation below.',
    }
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      isPermissionOrDevice: true,
      message:
        'No microphone was found on this device. Connect a microphone, or choose a sample consultation below.',
    }
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      isPermissionOrDevice: true,
      message:
        'Microphone is busy or could not be read. Close other apps using the mic, or choose a sample consultation below.',
    }
  }
  const message = readErrorProperty(error, 'message')
  return {
    isPermissionOrDevice: false,
    message: message || 'Could not start microphone recording.',
  }
}

export interface RecorderProps {
  onAudioReady: (audio: Blob, filename: string) => void
  onMicDenied: (reason: string) => void
  disabled?: boolean
}

export function Recorder({ onAudioReady, onMicDenied, disabled = false }: RecorderProps) {
  const [isRecording, setIsRecording] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [inputLevel, setInputLevel] = useState(0)
  const [recordedBytes, setRecordedBytes] = useState(0)

  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const rafRef = useRef<number | null>(null)
  const timerRef = useRef<number | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const bytesRef = useRef(0)
  const discardedRef = useRef(false)
  const stopReasonRef = useRef<'manual' | 'size' | 'duration'>('manual')

  const cleanupResources = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    if (audioContextRef.current) {
      void audioContextRef.current.close().catch(() => {})
      audioContextRef.current = null
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop()
      }
      streamRef.current = null
    }
    recorderRef.current = null
    setInputLevel(0)
  }, [])

  useEffect(() => {
    return () => {
      discardedRef.current = true
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop()
      }
      cleanupResources()
    }
  }, [cleanupResources])

  const stopRecording = useCallback((reason: 'manual' | 'size' | 'duration' = 'manual') => {
    stopReasonRef.current = reason
    const recorder = recorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop()
    }
  }, [])

  const startLevelMeter = useCallback((stream: MediaStream) => {
    if (typeof AudioContext === 'undefined') return
    try {
      const ctx = new AudioContext()
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      source.connect(analyser)
      audioContextRef.current = ctx

      const samples = new Uint8Array(analyser.fftSize)
      const sampleLoop = () => {
        analyser.getByteTimeDomainData(samples)
        let sumSquares = 0
        for (let i = 0; i < samples.length; i += 1) {
          const normalized = (samples[i] - 128) / 128
          sumSquares += normalized * normalized
        }
        const rms = Math.sqrt(sumSquares / samples.length)
        const pct = Math.min(100, Math.round(rms * 240))
        setInputLevel(pct)
        rafRef.current = window.requestAnimationFrame(sampleLoop)
      }
      rafRef.current = window.requestAnimationFrame(sampleLoop)
    } catch {
      // AudioContext unavailable in restricted environments; recording continues without meter.
    }
  }, [])

  const handleStartRecording = useCallback(async () => {
    if (disabled || isRecording) return

    if (!navigator.mediaDevices?.getUserMedia) {
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        onMicDenied(
          'Live microphone recording requires HTTPS or http://localhost. Open SwarNote over HTTPS or localhost, or choose a sample consultation below.',
        )
        return
      }
      onMicDenied(
        'This browser does not support live microphone recording. Choose a sample consultation below.',
      )
      return
    }

    if (typeof MediaRecorder === 'undefined') {
      onMicDenied(
        'MediaRecorder is unavailable in this browser. Choose a sample consultation below.',
      )
      return
    }

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (error) {
      const described = describeMicError(error)
      if (described.isPermissionOrDevice) {
        onMicDenied(described.message)
      } else {
        toast.error(described.message)
      }
      return
    }

    const mimeType = pickSupportedMimeType()
    let recorder: MediaRecorder
    try {
      recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream)
    } catch {
      for (const track of stream.getTracks()) {
        track.stop()
      }
      toast.error('Could not initialize audio recorder.')
      return
    }

    discardedRef.current = false
    stopReasonRef.current = 'manual'
    chunksRef.current = []
    bytesRef.current = 0
    streamRef.current = stream
    recorderRef.current = recorder
    setElapsedSec(0)
    setRecordedBytes(0)
    setIsRecording(true)

    recorder.ondataavailable = (event: BlobEvent) => {
      if (!event.data || event.data.size === 0) return
      chunksRef.current.push(event.data)
      bytesRef.current += event.data.size
      setRecordedBytes(bytesRef.current)
      if (bytesRef.current >= MAX_RECORDING_BYTES) {
        stopRecording('size')
      }
    }

    recorder.onstop = () => {
      const shouldDiscard = discardedRef.current
      const stopReason = stopReasonRef.current
      const finalMime = recorder.mimeType || mimeType || 'audio/webm'
      const chunks = chunksRef.current
      chunksRef.current = []

      cleanupResources()
      setIsRecording(false)

      if (shouldDiscard) return

      if (stopReason === 'size') {
        toast.info('Recording reached the 10 MB limit and was sent for processing.')
      } else if (stopReason === 'duration') {
        toast.info('Recording reached the 5-minute limit and was sent for processing.')
      }

      const blob = new Blob(chunks, { type: finalMime })
      if (blob.size === 0) {
        toast.error('Recorded audio was empty. Try recording again or use a sample clip.')
        return
      }
      onAudioReady(blob, filenameForMimeType(finalMime))
    }

    recorder.onerror = () => {
      cleanupResources()
      setIsRecording(false)
      toast.error('Recording interrupted. Try again or use a sample consultation.')
    }

    startLevelMeter(stream)
    recorder.start(1000)

    const startedAt = Date.now()
    timerRef.current = window.setInterval(() => {
      const nextSeconds = Math.floor((Date.now() - startedAt) / 1000)
      setElapsedSec(nextSeconds)
      if (nextSeconds >= MAX_RECORDING_SECONDS) {
        stopRecording('duration')
      }
    }, 500)
  }, [cleanupResources, disabled, isRecording, onAudioReady, onMicDenied, startLevelMeter, stopRecording])

  const megabytes = (recordedBytes / (1024 * 1024)).toFixed(2)

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle>Record live consultation</CardTitle>
            <CardDescription>
              Speak naturally in Nepali, English, or mixed Nepali-English. Stops automatically at 5:00 or 10 MB.
            </CardDescription>
          </div>
          <div className="flex items-center gap-3 font-mono text-sm tabular-nums text-foreground">
            {isRecording ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-destructive/30 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                <span className="size-1.5 rounded-full bg-destructive" aria-hidden="true" />
                Recording
              </span>
            ) : null}
            <span aria-live="off" data-testid="recorder-timer">
              {formatClock(elapsedSec)} / {formatClock(MAX_RECORDING_SECONDS)}
            </span>
            {isRecording ? (
              <span className="text-xs text-muted-foreground">{megabytes} MB</span>
            ) : null}
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Input level</span>
            <span className="font-mono tabular-nums">{isRecording ? `${inputLevel}%` : 'Idle'}</span>
          </div>
          <div
            role="meter"
            aria-label="Microphone input level"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={isRecording ? inputLevel : 0}
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <div
              className={
                isRecording
                  ? 'h-full w-full origin-left rounded-full bg-primary transition-transform duration-100 ease-out'
                  : 'h-full w-full origin-left rounded-full bg-muted-foreground/30 transition-transform duration-100 ease-out'
              }
              style={{ transform: `scaleX(${(isRecording ? inputLevel : 0) / 100})` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isRecording ? (
            <Button
              type="button"
              variant="destructive"
              size="lg"
              onClick={() => stopRecording('manual')}
              className="min-h-11"
            >
              <SquareIcon data-icon="inline-start" />
              Stop and process
            </Button>
          ) : (
            <Button
              type="button"
              size="lg"
              disabled={disabled}
              onClick={() => void handleStartRecording()}
              className="min-h-11"
            >
              <MicIcon data-icon="inline-start" />
              Start recording
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
