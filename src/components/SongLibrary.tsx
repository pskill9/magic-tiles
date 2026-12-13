import React, { useRef, useState } from 'react'
import {
  AudioWaveform,
  Crown,
  Film,
  Heart,
  Infinity as InfinityIcon,
  Keyboard,
  Link2,
  Music,
  Play,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Upload,
  PlaySquare,
} from 'lucide-react'
import { getDifficultyMeta, getVoiceLabel } from '../audio/defaultSongs'
import type {
  Difficulty,
  GameSettings,
  SongBestRecord,
  SongItem,
} from '../types/game'

interface SongLibraryProps {
  builtinSongs: SongItem[]
  uploadedSongs: SongItem[]
  records: Record<string, SongBestRecord>
  settings: GameSettings
  onPlaySong: (song: SongItem) => void
  onUploadFile: (file: File) => void
  onOpenYouTubeUrl: (url: string) => void
  onEditUploadedSong: (song: SongItem) => void
  onDeleteUploadedSong: (songId: string) => void
  onOpenSettings: () => void
  onQuickModeCycle: () => void
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export const SongLibrary: React.FC<SongLibraryProps> = ({
  builtinSongs,
  uploadedSongs,
  records,
  settings,
  onPlaySong,
  onUploadFile,
  onOpenYouTubeUrl,
  onEditUploadedSong,
  onDeleteUploadedSong,
  onOpenSettings,
  onQuickModeCycle,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [ytLinkInput, setYtLinkInput] = useState('')
  const [diffFilter, setDiffFilter] = useState<'all' | Difficulty>('all')

  const totalStars = Object.values(records).reduce(
    (sum, r) => sum + (r.bestStars ?? 0),
    0
  )
  const totalCrowns = Object.values(records).reduce(
    (sum, r) => sum + (r.bestCrowns ?? 0),
    0
  )

  const filteredBuiltin =
    diffFilter === 'all'
      ? builtinSongs
      : builtinSongs.filter((s) => s.difficulty === diffFilter)

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return
    const file = files[0]
    if (file) onUploadFile(file)
  }

  return (
    <div className="min-h-screen w-full bg-[#070911] text-white relative overflow-x-hidden">
      {/* Ambient Background Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 left-1/2 h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-violet-600/18 blur-[120px]" />
        <div className="absolute top-1/3 -left-32 h-[320px] w-[320px] rounded-full bg-sky-500/12 blur-[110px]" />
        <div className="absolute bottom-0 right-0 h-[360px] w-[360px] rounded-full bg-fuchsia-600/12 blur-[120px]" />
      </div>

      <div className="relative mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
        {/* Top Navigation Header */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 via-violet-600 to-fuchsia-600 shadow-lg shadow-violet-500/30">
              <div className="grid grid-cols-3 gap-0.5">
                <div className="h-3.5 w-1.5 rounded-sm bg-white/90 translate-y-1" />
                <div className="h-5 w-1.5 rounded-sm bg-slate-950" />
                <div className="h-3.5 w-1.5 rounded-sm bg-white/90 -translate-y-0.5" />
              </div>
            </div>
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight bg-gradient-to-r from-white via-sky-100 to-violet-200 bg-clip-text text-transparent">
                Magic Tiles
              </h1>
              <p className="text-xs text-slate-400">
                Rhythm Piano &amp; BYO Song Studio
              </p>
            </div>
          </div>

          {/* Stats & Controls */}
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold backdrop-blur-sm">
              <span className="flex items-center gap-1 text-amber-300 font-mono-num">
                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                {totalStars}
              </span>
              <span className="h-3.5 w-px bg-white/15" />
              <span className="flex items-center gap-1 text-amber-200 font-mono-num">
                <Crown className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
                {totalCrowns}
              </span>
            </div>

            <button
              onClick={onQuickModeCycle}
              title="Click to switch gameplay mode"
              className="flex items-center gap-1.5 rounded-2xl border border-white/12 bg-white/[0.05] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10"
            >
              {settings.mode === 'hearts' && (
                <>
                  <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" />
                  3 Hearts
                </>
              )}
              {settings.mode === 'classic' && (
                <>
                  <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                  Classic
                </>
              )}
              {settings.mode === 'chill' && (
                <>
                  <InfinityIcon className="h-3.5 w-3.5 text-emerald-400" />
                  Chill
                </>
              )}
            </button>

            <button
              onClick={onOpenSettings}
              aria-label="Settings"
              className="flex h-9 w-9 items-center justify-center rounded-2xl border border-white/12 bg-white/[0.05] text-slate-200 transition hover:bg-white/10 hover:text-white"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* BYO Music Hub: MP3 / Phone Video + YouTube Music Link */}
        <section className="mt-7 grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Card 1: Upload MP3 or Phone Video */}
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setIsDragging(false)
              handleFiles(e.dataTransfer.files)
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`lg:col-span-7 group relative cursor-pointer overflow-hidden rounded-3xl border-2 border-dashed p-5 sm:p-6 transition-all ${
              isDragging
                ? 'border-sky-400 bg-sky-500/15 scale-[1.01] shadow-2xl shadow-sky-500/20'
                : 'border-violet-400/35 bg-gradient-to-br from-violet-950/55 via-slate-900/75 to-sky-950/50 hover:border-sky-400/70 hover:shadow-xl hover:shadow-violet-500/10'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,video/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.mp4,.mov,.webm,.m4v,.3gp"
              onChange={(e) => {
                handleFiles(e.target.files)
                e.target.value = ''
              }}
              className="hidden"
            />

            <div className="flex flex-col justify-between h-full gap-4">
              <div className="flex items-start gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 via-violet-500 to-fuchsia-500 text-white shadow-lg shadow-sky-500/25 transition-transform group-hover:scale-105">
                  <Upload className="h-5 w-5" />
                </div>
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-400/15 border border-sky-300/30 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200 mb-1.5">
                    <Sparkles className="h-3 w-3" />
                    Auto-Adaptive Beats • Audio &amp; Phone Videos
                  </div>
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                    Upload MP3 or Phone Video
                  </h2>
                  <p className="mt-1 text-xs text-slate-300/85">
                    Pick any song or video from your phone (MP3, M4A, WAV, MP4, MOV) — extracts the music locally and auto-adjusts tile speed, holds &amp; chords.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    fileInputRef.current?.click()
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 shadow-lg transition hover:bg-sky-100 active:scale-95"
                >
                  <AudioWaveform className="h-4 w-4 text-violet-600" />
                  Choose Audio / Video
                </button>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Film className="h-3.5 w-3.5 text-fuchsia-400" />
                  Extracts sound from videos automatically
                </span>
              </div>
            </div>
          </div>

          {/* Card 2: YouTube / YouTube Music Link */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              onOpenYouTubeUrl(ytLinkInput)
            }}
            className="lg:col-span-5 flex flex-col justify-between rounded-3xl border border-rose-400/30 bg-gradient-to-br from-rose-950/45 via-slate-900/80 to-violet-950/45 p-5 sm:p-6"
          >
            <div>
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-lg shadow-rose-500/25">
                  <PlaySquare className="h-6 w-6" />
                </div>
                <div>
                  <div className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-400/30 px-2.5 py-0.5 text-[11px] font-semibold text-rose-200 mb-1">
                    YouTube &amp; YouTube Music
                  </div>
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                    Play from a YouTube Link
                  </h2>
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-300/85">
                Paste any YouTube Music or YouTube URL to play along with Tap-to-Sync BPM beat mapping.
              </p>
            </div>

            <div className="mt-4 flex gap-2">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={ytLinkInput}
                  onChange={(e) => setYtLinkInput(e.target.value)}
                  placeholder="Paste YouTube Music link..."
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 pl-9 pr-3 py-2.5 text-xs text-white placeholder-slate-500 outline-none focus:border-rose-400/70"
                />
              </div>
              <button
                type="submit"
                className="shrink-0 rounded-xl bg-gradient-to-r from-rose-500 to-fuchsia-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-rose-500/20 transition hover:brightness-110 active:scale-95"
              >
                Create
              </button>
            </div>
          </form>
        </section>

        {/* Your Custom Songs (Uploaded Audio / Videos + YouTube Music) */}
        {uploadedSongs.length > 0 && (
          <section className="mt-8">
            <div className="flex items-center justify-between mb-3.5">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <AudioWaveform className="h-5 w-5 text-sky-400" />
                Your Custom Songs
                <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-xs font-mono-num text-sky-300">
                  {uploadedSongs.length}
                </span>
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {uploadedSongs.map((song) => {
                const meta = getDifficultyMeta(song.difficulty)
                const rec = records[song.id]
                const isYt = song.source === 'youtube'
                const isVid = song.mediaKind === 'video'
                return (
                  <div
                    key={song.id}
                    className={`group relative overflow-hidden rounded-2xl border bg-gradient-to-br from-slate-900/90 to-slate-950/90 p-4 transition ${
                      isYt
                        ? 'border-rose-400/25 hover:border-rose-400/60'
                        : 'border-sky-400/25 hover:border-sky-400/55'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      {isYt && song.thumbnailUrl && (
                        <img
                          src={song.thumbnailUrl}
                          alt=""
                          className="h-14 w-20 shrink-0 rounded-xl object-cover border border-white/10"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {isYt && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-400/35 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-200">
                              <PlaySquare className="h-3 w-3" />
                              YouTube
                            </span>
                          )}
                          {isVid && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/35 px-2 py-0.5 text-[10px] font-bold uppercase text-fuchsia-200">
                              <Film className="h-3 w-3" />
                              Video Audio
                            </span>
                          )}
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${meta.badgeClass}`}
                          >
                            {song.selectedDifficulty === 'auto'
                              ? `Auto • ${meta.label}`
                              : meta.label}
                          </span>
                          <span className="text-[11px] font-mono-num text-slate-400">
                            {song.bpm} BPM • {formatDuration(song.duration)}
                          </span>
                        </div>
                        <h3 className="mt-1.5 font-display text-lg font-bold text-white truncate">
                          {song.title}
                        </h3>
                        <p className="text-xs text-slate-400">
                          {song.chart?.stats.totalNotes ?? 0} tiles •{' '}
                          {song.chart?.stats.holdNotes ?? 0} holds •{' '}
                          {song.chart?.stats.chordPairs ?? 0} chords
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => onEditUploadedSong(song)}
                          title={isYt ? 'Adjust BPM & Difficulty' : 'Adjust Level Difficulty'}
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/15 hover:text-white"
                        >
                          <SlidersHorizontal className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => onDeleteUploadedSong(song.id)}
                          title="Remove song"
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-400 hover:border-rose-400/40 hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Mini Waveform Strip for analyzed Audio/Video files */}
                    {song.analysis && (
                      <div className="mt-3 flex h-8 items-end gap-[2px] rounded-lg bg-slate-950/70 px-1.5 py-1">
                        {song.analysis.waveformBars
                          .filter((_, i) => i % 2 === 0)
                          .map((bar, idx) => (
                            <div
                              key={idx}
                              className="flex-1 rounded-full bg-gradient-to-t from-sky-500/70 to-fuchsia-400/80"
                              style={{
                                height: `${Math.max(14, Math.round(bar * 100))}%`,
                              }}
                            />
                          ))}
                      </div>
                    )}

                    <div className="mt-3.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3].map((s) => (
                            <Star
                              key={s}
                              className={`h-3.5 w-3.5 ${
                                (rec?.bestStars ?? 0) >= s
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                        {rec && (
                          <span className="font-mono-num text-xs text-slate-400">
                            Best {rec.bestScore.toLocaleString()}
                          </span>
                        )}
                      </div>

                      <button
                        onClick={() => onPlaySong(song)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-md transition hover:brightness-110 active:scale-95 ${
                          isYt
                            ? 'bg-gradient-to-r from-rose-500 to-fuchsia-600 shadow-rose-500/20'
                            : 'bg-gradient-to-r from-sky-500 to-violet-600 shadow-sky-500/20'
                        }`}
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        Play
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </section>
        )}

        {/* Curated Default Songs */}
        <section className="mt-9">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Music className="h-5 w-5 text-violet-400" />
              Featured Piano &amp; Band Classics
            </h2>

            {/* Difficulty Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {(['all', 'easy', 'normal', 'hard', 'expert'] as const).map(
                (f) => (
                  <button
                    key={f}
                    onClick={() => setDiffFilter(f)}
                    className={`rounded-full px-3 py-1 text-xs font-semibold capitalize transition ${
                      diffFilter === f
                        ? 'bg-white text-slate-950 shadow'
                        : 'bg-white/5 text-slate-400 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {f}
                  </button>
                )
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredBuiltin.map((song) => {
              const meta = getDifficultyMeta(song.difficulty)
              const rec = records[song.id]
              return (
                <div
                  key={song.id}
                  onClick={() => onPlaySong(song)}
                  className="group relative cursor-pointer overflow-hidden rounded-3xl border border-white/10 bg-slate-900/75 p-4 transition-all hover:-translate-y-0.5 hover:border-white/25 hover:bg-slate-900/95 hover:shadow-2xl hover:shadow-violet-500/10"
                >
                  {/* Top Gradient Accent Bar */}
                  <div
                    className={`h-24 w-full rounded-2xl bg-gradient-to-br ${song.gradient} p-3.5 flex flex-col justify-between relative overflow-hidden`}
                  >
                    <div className="absolute -right-4 -bottom-4 h-24 w-24 rounded-full bg-white/15 blur-xl" />
                    <div className="flex items-center justify-between relative z-10">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase backdrop-blur-md bg-slate-950/45 ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="rounded-full bg-slate-950/45 backdrop-blur-md px-2 py-0.5 font-mono-num text-[11px] font-semibold text-white/90">
                        {song.bpm} BPM
                      </span>
                    </div>

                    <div className="relative z-10 flex items-end justify-between">
                      <span className="text-[11px] font-semibold text-white/85">
                        {getVoiceLabel(song.voice)} •{' '}
                        {formatDuration(song.duration)}
                      </span>
                      <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-950 shadow-lg transition-transform group-hover:scale-110">
                        <Play className="h-4 w-4 fill-current translate-x-[1px]" />
                      </div>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="mt-3.5">
                    <h3 className="font-display text-lg font-bold text-white truncate">
                      {song.title}
                    </h3>
                    <p className="text-xs text-slate-400 truncate">
                      {song.artist}
                    </p>
                    <p className="mt-2 text-xs leading-relaxed text-slate-400/90 line-clamp-2 min-h-[32px]">
                      {song.description}
                    </p>
                  </div>

                  {/* Footer Stars & High Score */}
                  <div className="mt-3.5 flex items-center justify-between border-t border-white/10 pt-3">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3].map((s) => (
                        <Star
                          key={s}
                          className={`h-3.5 w-3.5 ${
                            (rec?.bestStars ?? 0) >= s
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-700'
                          }`}
                        />
                      ))}
                      {(rec?.bestCrowns ?? 0) > 0 && (
                        <Crown className="ml-1 h-3.5 w-3.5 fill-amber-300 text-amber-300" />
                      )}
                    </div>
                    <span className="font-mono-num text-xs font-semibold text-slate-300">
                      {rec ? `${rec.bestScore.toLocaleString()} pts` : `${song.builtinNotes?.length ?? 0} tiles`}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        {/* Bottom Controls Tip Bar */}
        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-3 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-sky-400 shrink-0" />
            <span>
              Desktop: Press{' '}
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-white">
                D
              </kbd>{' '}
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-white">
                F
              </kbd>{' '}
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-white">
                J
              </kbd>{' '}
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono-num text-white">
                K
              </kbd>{' '}
              or click lanes • Mobile &amp; Tablet: Multi-touch directly on tiles
            </span>
          </div>
          <span className="text-slate-500">100% Client-Side Web Audio</span>
        </footer>
      </div>
    </div>
  )
}
