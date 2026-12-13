import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  AudioWaveform,
  Flame,
  Gauge,
  Music2,
  Play,
  Sparkles,
  Square,
  Wand2,
  X,
} from 'lucide-react'
import { getDifficultyMeta } from '../audio/defaultSongs'
import {
  analyzeAudioFile,
  generateChartFromAnalysis,
  type AnalyzeProgress,
} from '../audio/mp3Analyzer'
import { soundEngine } from '../audio/pianoSynth'
import type {
  AudioAnalysisSummary,
  ChartDifficultyChoice,
  SongItem,
} from '../types/game'

interface UploadAnalyzerModalProps {
  file?: File | null
  existingSong?: SongItem | null
  onClose: () => void
  onSaveAndPlay: (
    song: SongItem,
    rawArrayBuffer: ArrayBuffer | null,
    playImmediately: boolean
  ) => void
}

function cleanTitleFromFilename(name: string): string {
  return name
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

const CHOICES: Array<{ id: ChartDifficultyChoice; label: string }> = [
  { id: 'auto', label: 'Auto-Adapt' },
  { id: 'easy', label: 'Easy' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' },
  { id: 'expert', label: 'Expert' },
]

export const UploadAnalyzerModal: React.FC<UploadAnalyzerModalProps> = ({
  file,
  existingSong,
  onClose,
  onSaveAndPlay,
}) => {
  const [progress, setProgress] = useState<AnalyzeProgress>({
    stage: 'decoding',
    percent: 5,
    message: 'Preparing audio engine...',
  })
  const [error, setError] = useState<string | null>(null)
  const [audioBuffer, setAudioBuffer] = useState<AudioBuffer | null>(
    existingSong?.audioBuffer ?? null
  )
  const [rawArrayBuffer, setRawArrayBuffer] = useState<ArrayBuffer | null>(null)
  const [analysis, setAnalysis] = useState<AudioAnalysisSummary | null>(
    existingSong?.analysis ?? null
  )
  const [mediaKind, setMediaKind] = useState<'audio' | 'video'>(
    existingSong?.mediaKind ?? 'audio'
  )
  const [title, setTitle] = useState<string>(
    existingSong?.title ?? (file ? cleanTitleFromFilename(file.name) : 'My Song')
  )
  const [choice, setChoice] = useState<ChartDifficultyChoice>(
    existingSong?.selectedDifficulty ?? 'auto'
  )
  const [isPreviewing, setIsPreviewing] = useState(false)
  const previewSourceRef = useRef<AudioBufferSourceNode | null>(null)

  const stopPreview = () => {
    if (previewSourceRef.current) {
      try {
        previewSourceRef.current.stop()
        previewSourceRef.current.disconnect()
      } catch {
        // ignore
      }
      previewSourceRef.current = null
    }
    setIsPreviewing(false)
  }

  useEffect(() => {
    return () => stopPreview()
  }, [])

  // Analyze uploaded file on mount
  useEffect(() => {
    if (!file || existingSong) return
    let cancelled = false

    const run = async () => {
      try {
        setError(null)
        const raw = await file.arrayBuffer()
        if (cancelled) return
        setRawArrayBuffer(raw)

        const {
          audioBuffer: decoded,
          analysis: result,
          mediaKind: kind,
        } = await analyzeAudioFile(file, (p) => {
          if (!cancelled) setProgress(p)
        })
        if (cancelled) return
        setAudioBuffer(decoded)
        setAnalysis(result)
        setMediaKind(kind)
      } catch (err) {
        if (cancelled) return
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to extract audio from file. Please try an MP3, M4A, WAV, MP4, or MOV file.'
        )
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [file, existingSong])

  const generatedChart = useMemo(() => {
    if (!analysis) return null
    return generateChartFromAnalysis(analysis, choice)
  }, [analysis, choice])

  const togglePreview = () => {
    if (isPreviewing) {
      stopPreview()
      return
    }
    if (!audioBuffer || !analysis) return
    const ctx = soundEngine.getContext()
    const src = ctx.createBufferSource()
    src.buffer = audioBuffer
    src.connect(soundEngine.getMasterDestination())

    const startOffset = Math.max(
      0,
      Math.min(audioBuffer.duration - 6, analysis.peakTimestamp - 2)
    )
    src.start(0, startOffset, 12)
    src.onended = () => {
      previewSourceRef.current = null
      setIsPreviewing(false)
    }
    previewSourceRef.current = src
    setIsPreviewing(true)
  }

  const handleConfirm = (playNow: boolean) => {
    if (!analysis || !audioBuffer || !generatedChart) return
    stopPreview()

    const songItem: SongItem = {
      id: existingSong?.id ?? `byo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: title.trim() || 'Custom Track',
      artist:
        existingSong?.artist ??
        (mediaKind === 'video' ? 'Extracted from Video' : 'Your Upload (BYO)'),
      genre: `Auto ${analysis.difficultyLabel}`,
      source: 'uploaded',
      bpm: analysis.bpm,
      duration: analysis.duration,
      difficulty: generatedChart.difficulty,
      accentColor: '#38bdf8',
      gradient:
        mediaKind === 'video'
          ? 'from-fuchsia-500 via-purple-600 to-sky-600'
          : 'from-cyan-500 via-violet-600 to-fuchsia-700',
      description: `Beat-synced chart (${generatedChart.stats.totalNotes} tiles) dynamically generated from your ${mediaKind === 'video' ? 'video audio' : 'audio'}.`,
      audioBuffer,
      analysis,
      selectedDifficulty: choice,
      chart: generatedChart,
      fileName: existingSong?.fileName ?? file?.name,
      fileSize: existingSong?.fileSize ?? file?.size,
      mediaKind,
      uploadedAt: existingSong?.uploadedAt ?? Date.now(),
    }

    onSaveAndPlay(songItem, rawArrayBuffer, playNow)
  }

  const recMeta = analysis
    ? getDifficultyMeta(analysis.recommendedDifficulty)
    : null
  const activeMeta = generatedChart
    ? getDifficultyMeta(generatedChart.difficulty)
    : null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4">
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl border border-white/15 bg-slate-900/95 p-6 shadow-2xl">
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500/25 to-fuchsia-500/25 border border-sky-400/30 text-sky-300">
              <Wand2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                BYO Song Level Studio
              </h2>
              <p className="text-xs text-slate-400">
                Real-time beat detection &amp; adaptive tile mapping
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              stopPreview()
              onClose()
            }}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Loading / Decoding State */}
        {!analysis && !error && (
          <div className="my-10 flex flex-col items-center text-center">
            <div className="relative flex h-20 w-20 items-center justify-center">
              <div className="absolute inset-0 animate-ping rounded-full bg-sky-500/20" />
              <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 to-violet-600 shadow-lg shadow-sky-500/30">
                <AudioWaveform className="h-8 w-8 text-white animate-pulse" />
              </div>
            </div>
            <p className="mt-5 font-display text-lg font-bold text-white">
              {progress.message}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              100% local in your browser — your MP3 never leaves your device
            </p>
            <div className="mt-5 h-2.5 w-full max-w-sm overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-400 via-violet-400 to-fuchsia-500 transition-all duration-200"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
            <div className="mt-2 font-mono-num text-xs text-sky-300">
              {progress.percent}%
            </div>
          </div>
        )}

        {/* Error State */}
        {error && (
          <div className="my-6 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-5 text-center">
            <p className="text-sm font-medium text-rose-200">{error}</p>
            <button
              onClick={onClose}
              className="mt-4 rounded-xl bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15"
            >
              Close &amp; Try Another File
            </button>
          </div>
        )}

        {/* Analysis Complete View */}
        {analysis && generatedChart && recMeta && activeMeta && (
          <div className="mt-5 space-y-5">
            {/* Title Input + Preview Button */}
            <div className="flex items-center gap-2.5">
              <div className="relative flex-1">
                <Music2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Track Title"
                  className="w-full rounded-xl border border-white/15 bg-white/5 pl-10 pr-3.5 py-2.5 text-sm font-semibold text-white outline-none focus:border-sky-400/70 focus:bg-white/[0.08]"
                />
              </div>
              <button
                onClick={togglePreview}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition ${
                  isPreviewing
                    ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                    : 'border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                }`}
              >
                {isPreviewing ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current" />
                    Stop
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5 fill-current" />
                    Preview Drop
                  </>
                )}
              </button>
            </div>

            {/* Waveform & Energy Heatmap */}
            <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
              <div className="flex items-center justify-between text-[11px] text-slate-400 mb-2.5">
                <span className="flex items-center gap-1.5 font-medium text-slate-300">
                  <Activity className="h-3.5 w-3.5 text-sky-400" />
                  Waveform &amp; Energy Intensity Map
                </span>
                <span className="font-mono-num">
                  {formatTime(analysis.duration)} • Peak @{' '}
                  {formatTime(analysis.peakTimestamp)}
                </span>
              </div>

              <div className="flex h-20 items-end gap-[2px] overflow-hidden rounded-xl bg-slate-900/60 px-2 py-2">
                {analysis.waveformBars.map((bar, idx) => {
                  const energy = analysis.energyCurve[idx] ?? 0.4
                  const heightPct = Math.max(10, Math.round(bar * 100))
                  const barColor =
                    energy > 0.72
                      ? 'from-fuchsia-400 to-rose-500'
                      : energy > 0.45
                        ? 'from-sky-400 to-violet-500'
                        : 'from-teal-400/80 to-sky-500/80'
                  return (
                    <div
                      key={idx}
                      className={`flex-1 rounded-full bg-gradient-to-t ${barColor}`}
                      style={{ height: `${heightPct}%` }}
                    />
                  )
                })}
              </div>

              {/* Auto-Detection Callout */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/20 bg-sky-500/10 px-3 py-2 text-xs">
                <div className="flex items-center gap-2 text-sky-100">
                  <Sparkles className="h-4 w-4 shrink-0 text-sky-300" />
                  <span>
                    Auto-detected{' '}
                    <strong className="text-white">{analysis.bpm} BPM</strong> (
                    {analysis.difficultyLabel}) → Level scaled to{' '}
                    <strong className="uppercase text-sky-300">
                      {recMeta.label}
                    </strong>
                  </span>
                </div>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${recMeta.badgeClass}`}
                >
                  Auto: {recMeta.label}
                </span>
              </div>
            </div>

            {/* Level Adjustment Controls */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Level Intensity
                </span>
                <span className="text-xs text-slate-400">
                  Active:{' '}
                  <strong className="text-white">{activeMeta.label}</strong>
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {CHOICES.map((c) => {
                  const isActive = choice === c.id
                  return (
                    <button
                      key={c.id}
                      onClick={() => setChoice(c.id)}
                      className={`rounded-xl border py-2 text-xs font-semibold transition ${
                        isActive
                          ? 'border-sky-400 bg-sky-500/25 text-white shadow-md shadow-sky-500/15'
                          : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      {c.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Live Chart Breakdown */}
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                <div className="font-mono-num text-lg font-bold text-white">
                  {generatedChart.stats.totalNotes}
                </div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Total Tiles
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                <div className="font-mono-num text-lg font-bold text-sky-300">
                  {generatedChart.stats.holdNotes}
                </div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Hold Tiles
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                <div className="font-mono-num text-lg font-bold text-fuchsia-300">
                  {generatedChart.stats.chordPairs}
                </div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Double Chords
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                <div className="flex items-center justify-center gap-1 font-mono-num text-lg font-bold text-amber-300">
                  <Gauge className="h-4 w-4" />
                  {generatedChart.stats.notesPerSecond}
                </div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Tiles / Sec
                </div>
              </div>
            </div>

            {/* CTA Buttons */}
            <div className="flex gap-2.5 pt-1">
              <button
                onClick={() => handleConfirm(false)}
                className="flex-1 rounded-xl border border-white/15 bg-white/5 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/10"
              >
                Save to Library
              </button>
              <button
                onClick={() => handleConfirm(true)}
                className="flex flex-[1.6] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 via-violet-600 to-fuchsia-600 py-3 text-sm font-bold text-white shadow-xl shadow-violet-500/25 transition hover:brightness-110 active:scale-[0.98]"
              >
                <Flame className="h-4 w-4 fill-current" />
                Play Level Now
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
