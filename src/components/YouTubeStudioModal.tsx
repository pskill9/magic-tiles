import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Flame,
  Gauge,
  Hand,
  Link2,
  Music2,
  RotateCcw,
  Sparkles,
  X,
  PlaySquare,
} from 'lucide-react'
import { getDifficultyMeta } from '../audio/defaultSongs'
import {
  fetchYouTubeMetadata,
  generateYouTubeChart,
  loadYouTubeIframeApi,
  parseYouTubeVideoId,
  type YTPlayerInstance,
} from '../audio/youtubeEngine'
import type { Difficulty, SongItem } from '../types/game'

interface YouTubeStudioModalProps {
  initialUrl?: string
  existingSong?: SongItem | null
  onClose: () => void
  onSaveAndPlay: (song: SongItem, playImmediately: boolean) => void
}

const DIFFICULTIES: Array<{ id: Difficulty; label: string }> = [
  { id: 'easy', label: 'Easy' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' },
  { id: 'expert', label: 'Expert' },
]

const BPM_PRESETS = [
  { label: 'Chill', bpm: 92 },
  { label: 'Pop', bpm: 118 },
  { label: 'EDM', bpm: 128 },
  { label: 'Fast', bpm: 146 },
]

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

export const YouTubeStudioModal: React.FC<YouTubeStudioModalProps> = ({
  initialUrl = '',
  existingSong,
  onClose,
  onSaveAndPlay,
}) => {
  const [urlInput, setUrlInput] = useState(
    existingSong?.youtubeVideoId
      ? `https://music.youtube.com/watch?v=${existingSong.youtubeVideoId}`
      : initialUrl
  )
  const [videoId, setVideoId] = useState<string | null>(() =>
    existingSong?.youtubeVideoId ?? parseYouTubeVideoId(initialUrl)
  )
  const [urlError, setUrlError] = useState<string | null>(null)
  const [playerError, setPlayerError] = useState<string | null>(null)

  const [title, setTitle] = useState(existingSong?.title ?? 'Loading track...')
  const [artist, setArtist] = useState(existingSong?.artist ?? 'YouTube Music')
  const [thumbnailUrl, setThumbnailUrl] = useState(
    existingSong?.thumbnailUrl ??
      (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '')
  )
  const [duration, setDuration] = useState(existingSong?.duration ?? 180)
  const [bpm, setBpm] = useState(existingSong?.bpm ?? 120)
  const [beatOffset, setBeatOffset] = useState(
    existingSong?.youtubeBeatOffset ?? 0
  )
  const [difficulty, setDifficulty] = useState<Difficulty>(
    existingSong?.difficulty ?? 'normal'
  )

  const [tapCount, setTapCount] = useState(0)
  const [tapFlash, setTapFlash] = useState(false)
  const tapTimesRef = useRef<number[]>([])
  const tapVideoTimesRef = useRef<number[]>([])

  const playerMountRef = useRef<HTMLDivElement | null>(null)
  const playerRef = useRef<YTPlayerInstance | null>(null)

  // Fetch metadata when videoId changes
  useEffect(() => {
    if (!videoId) return
    let cancelled = false
    setPlayerError(null)

    if (!existingSong || existingSong.youtubeVideoId !== videoId) {
      void fetchYouTubeMetadata(videoId).then((meta) => {
        if (cancelled) return
        setTitle(meta.title)
        setArtist(meta.artist)
        setThumbnailUrl(meta.thumbnailUrl)
      })
    }

    // Mount preview YouTube player so user can listen & tap-sync BPM + auto-read exact duration!
    const mountPlayer = async () => {
      try {
        const YT = await loadYouTubeIframeApi()
        if (cancelled || !playerMountRef.current) return

        if (playerRef.current) {
          try {
            playerRef.current.destroy()
          } catch {
            // ignore
          }
          playerRef.current = null
        }

        const host = document.createElement('div')
        playerMountRef.current.innerHTML = ''
        playerMountRef.current.appendChild(host)

        playerRef.current = new YT.Player(host, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return
              const dur = ev.target.getDuration()
              if (dur && dur > 5) setDuration(Math.round(dur))
              const vd = ev.target.getVideoData()
              if (
                vd?.title &&
                (!existingSong || title.startsWith('YouTube Track') || title === 'Loading track...')
              ) {
                setTitle(vd.title)
              }
              if (vd?.author && artist === 'YouTube Music') {
                setArtist(vd.author)
              }
            },
            onStateChange: (ev) => {
              if (cancelled) return
              const dur = ev.target.getDuration()
              if (dur && dur > 5) setDuration(Math.round(dur))
            },
            onError: (ev) => {
              if (cancelled) return
              if (ev.data === 101 || ev.data === 150) {
                setPlayerError(
                  'This specific YouTube video has embedding disabled by its copyright owner. Try another upload, lyric video, or upload an MP3/phone video instead.'
                )
              } else {
                setPlayerError(
                  'Could not load this YouTube video. Check the link and try again.'
                )
              }
            },
          },
        })
      } catch {
        if (!cancelled) {
          setPlayerError('Failed to load YouTube IFrame Player API.')
        }
      }
    }

    void mountPlayer()

    return () => {
      cancelled = true
      if (playerRef.current) {
        try {
          playerRef.current.destroy()
        } catch {
          // ignore
        }
        playerRef.current = null
      }
    }
  }, [videoId])

  const handleLoadUrl = (e?: React.FormEvent) => {
    e?.preventDefault()
    const parsed = parseYouTubeVideoId(urlInput)
    if (!parsed) {
      setUrlError(
        'Please paste a valid YouTube or YouTube Music URL (e.g. music.youtube.com/watch?v=... or youtu.be/...).'
      )
      return
    }
    setUrlError(null)
    tapTimesRef.current = []
    tapVideoTimesRef.current = []
    setTapCount(0)
    setVideoId(parsed)
  }

  const handleTapTempo = useCallback(() => {
    const now = performance.now() / 1000
    const prev = tapTimesRef.current
    // Reset sequence if pause > 2.2s between taps
    if (prev.length > 0 && now - prev[prev.length - 1] > 2.2) {
      tapTimesRef.current = []
      tapVideoTimesRef.current = []
    }

    tapTimesRef.current.push(now)
    if (tapTimesRef.current.length > 10) {
      tapTimesRef.current.shift()
    }

    const ytTime = playerRef.current?.getCurrentTime?.() ?? 0
    if (ytTime > 0) {
      tapVideoTimesRef.current.push(ytTime)
      if (tapVideoTimesRef.current.length > 10) {
        tapVideoTimesRef.current.shift()
      }
    }

    setTapCount(tapTimesRef.current.length)
    setTapFlash(true)
    setTimeout(() => setTapFlash(false), 120)

    if (tapTimesRef.current.length >= 2) {
      const intervals: number[] = []
      for (let i = 1; i < tapTimesRef.current.length; i++) {
        const dt = tapTimesRef.current[i] - tapTimesRef.current[i - 1]
        if (dt >= 0.25 && dt <= 1.2) intervals.push(dt)
      }
      if (intervals.length > 0) {
        const avgInterval =
          intervals.reduce((a, b) => a + b, 0) / intervals.length
        const measuredBpm = Math.max(
          68,
          Math.min(185, Math.round(60 / avgInterval))
        )
        setBpm(measuredBpm)

        // Lock beat phase directly to the YouTube playback timestamp!
        const vt = tapVideoTimesRef.current
        if (vt.length > 0) {
          const beatSec = 60 / measuredBpm
          setBeatOffset(vt[vt.length - 1] % beatSec)
        }
      }
    }
  }, [])

  const chart = useMemo(() => {
    if (!videoId) return null
    return generateYouTubeChart(videoId, duration, bpm, beatOffset, difficulty)
  }, [videoId, duration, bpm, beatOffset, difficulty])

  const handleConfirm = (playNow: boolean) => {
    if (!videoId || !chart) return
    try {
      playerRef.current?.pauseVideo()
    } catch {
      // ignore
    }

    const songItem: SongItem = {
      id: existingSong?.id ?? `yt-${videoId}`,
      title: title.trim() || `YouTube Track (${videoId})`,
      artist: artist.trim() || 'YouTube Music',
      genre: 'YouTube Music',
      source: 'youtube',
      bpm,
      duration,
      difficulty,
      accentColor: '#f43f5e',
      gradient: 'from-rose-600 via-red-600 to-violet-700',
      description: `YouTube Music rhythm level synced at ${bpm} BPM (${chart.stats.totalNotes} tiles).`,
      chart,
      youtubeVideoId: videoId,
      youtubeBeatOffset: beatOffset,
      thumbnailUrl:
        thumbnailUrl || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      uploadedAt: existingSong?.uploadedAt ?? Date.now(),
    }

    onSaveAndPlay(songItem, playNow)
  }

  const diffMeta = getDifficultyMeta(difficulty)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4">
      <div className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl border border-white/15 bg-slate-900/95 p-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500/25 to-red-600/25 border border-rose-400/35 text-rose-400">
              <PlaySquare className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                YouTube Music Studio
              </h2>
              <p className="text-xs text-slate-400">
                Paste any YouTube or YouTube Music link &amp; sync the beat
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* URL Form */}
        <form onSubmit={handleLoadUrl} className="mt-5 flex gap-2">
          <div className="relative flex-1">
            <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://music.youtube.com/watch?v=... or youtu.be/..."
              className="w-full rounded-xl border border-white/15 bg-white/5 pl-10 pr-3 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-rose-400/70"
            />
          </div>
          <button
            type="submit"
            className="shrink-0 rounded-xl bg-rose-500 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-rose-500/20 transition hover:bg-rose-400 active:scale-95"
          >
            Load Link
          </button>
        </form>

        {urlError && (
          <p className="mt-2 text-xs font-medium text-rose-300">{urlError}</p>
        )}

        {videoId && chart && (
          <div className="mt-5 space-y-4">
            {/* Official YouTube Preview Player */}
            <div className="overflow-hidden rounded-2xl border border-white/10 bg-black aspect-video w-full relative">
              <div ref={playerMountRef} className="h-full w-full" />
            </div>

            {playerError && (
              <div className="rounded-xl border border-rose-500/35 bg-rose-500/15 p-3 text-xs text-rose-200">
                {playerError}
              </div>
            )}

            {/* Track Title */}
            <div className="flex items-center gap-2.5">
              <div className="relative flex-1">
                <Music2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-white/5 pl-10 pr-3 py-2 text-sm font-semibold text-white outline-none focus:border-rose-400/70"
                />
              </div>
              <span className="shrink-0 rounded-xl border border-white/10 bg-white/5 px-3 py-2 font-mono-num text-xs text-slate-300">
                {formatTime(duration)}
              </span>
            </div>

            {/* Interactive Tap-to-Beat BPM Sync */}
            <div className="rounded-2xl border border-rose-400/25 bg-gradient-to-br from-rose-500/10 to-violet-500/10 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                    <Sparkles className="h-3.5 w-3.5 text-rose-300" />
                    Beat Sync (Play preview above &amp; tap the beat!)
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-300/80">
                    Locks tile timing &amp; tempo directly to the YouTube track
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-display font-mono-num text-2xl font-extrabold text-rose-300">
                    {bpm} <span className="text-xs font-semibold text-slate-400">BPM</span>
                  </span>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleTapTempo}
                  className={`flex flex-1 min-w-[160px] items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-bold transition active:scale-95 ${
                    tapFlash
                      ? 'border-rose-300 bg-rose-500 text-white scale-[0.98]'
                      : 'border-rose-400/50 bg-rose-500/20 text-rose-100 hover:bg-rose-500/30'
                  }`}
                >
                  <Hand className="h-4 w-4" />
                  {tapCount >= 4
                    ? `Synced! (${tapCount} taps)`
                    : tapCount > 0
                      ? `Keep Tapping (${tapCount}/4)...`
                      : 'TAP BEAT TO SYNC'}
                </button>
                {tapCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      tapTimesRef.current = []
                      tapVideoTimesRef.current = []
                      setTapCount(0)
                      setBeatOffset(0)
                    }}
                    title="Reset tap tempo"
                    className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Quick Presets + Fine BPM Slider */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {BPM_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => setBpm(p.bpm)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      bpm === p.bpm
                        ? 'bg-white text-slate-950'
                        : 'bg-white/10 text-slate-300 hover:bg-white/15'
                    }`}
                  >
                    {p.label} ({p.bpm})
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={70}
                max={185}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="mt-2.5 w-full accent-rose-500"
              />
            </div>

            {/* Difficulty Selector */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Difficulty Level
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${diffMeta.badgeClass}`}
                >
                  {diffMeta.label}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDifficulty(d.id)}
                    className={`rounded-xl border py-2 text-xs font-semibold transition ${
                      difficulty === d.id
                        ? 'border-rose-400 bg-rose-500/25 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Chart Stats */}
            <div className="grid grid-cols-4 gap-2 text-center">
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2">
                <div className="font-mono-num text-base font-bold text-white">
                  {chart.stats.totalNotes}
                </div>
                <div className="text-[10px] uppercase text-slate-400">Tiles</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2">
                <div className="font-mono-num text-base font-bold text-sky-300">
                  {chart.stats.holdNotes}
                </div>
                <div className="text-[10px] uppercase text-slate-400">Holds</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2">
                <div className="font-mono-num text-base font-bold text-fuchsia-300">
                  {chart.stats.chordPairs}
                </div>
                <div className="text-[10px] uppercase text-slate-400">Chords</div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2">
                <div className="flex items-center justify-center gap-1 font-mono-num text-base font-bold text-amber-300">
                  <Gauge className="h-3.5 w-3.5" />
                  {chart.stats.notesPerSecond}
                </div>
                <div className="text-[10px] uppercase text-slate-400">Tiles/s</div>
              </div>
            </div>

            {/* Actions */}
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => handleConfirm(false)}
                disabled={Boolean(playerError)}
                className="flex-1 rounded-xl border border-white/15 bg-white/5 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-40"
              >
                Save to Library
              </button>
              <button
                type="button"
                onClick={() => handleConfirm(true)}
                disabled={Boolean(playerError)}
                className="flex flex-[1.6] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 via-fuchsia-600 to-violet-600 py-3 text-sm font-bold text-white shadow-xl shadow-rose-500/25 transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
              >
                <Flame className="h-4 w-4 fill-current" />
                Play YouTube Level
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
