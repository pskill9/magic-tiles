import type { Difficulty, GeneratedChart, TileNote } from '../types/game'

export interface YTPlayerInstance {
  playVideo: () => void
  pauseVideo: () => void
  stopVideo: () => void
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void
  getCurrentTime: () => number
  getDuration: () => number
  getPlayerState: () => number
  setVolume: (vol: number) => void
  mute: () => void
  unMute: () => void
  getVideoData: () => { video_id: string; title: string; author: string }
  destroy: () => void
}

interface YTGlobal {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId: string
      width?: number | string
      height?: number | string
      playerVars?: Record<string, string | number>
      events?: {
        onReady?: (ev: { target: YTPlayerInstance }) => void
        onStateChange?: (ev: { data: number; target: YTPlayerInstance }) => void
        onError?: (ev: { data: number }) => void
      }
    }
  ) => YTPlayerInstance
  PlayerState: {
    UNSTARTED: number
    ENDED: number
    PLAYING: number
    PAUSED: number
    BUFFERING: number
    CUED: number
  }
}

declare global {
  interface Window {
    YT?: YTGlobal
    onYouTubeIframeAPIReady?: () => void
  }
}

let ytApiPromise: Promise<YTGlobal> | null = null

export function loadYouTubeIframeApi(): Promise<YTGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('YouTube API requires a browser'))
  }
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT)
  }
  if (ytApiPromise) return ytApiPromise

  ytApiPromise = new Promise<YTGlobal>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      prevReady?.()
      if (window.YT && window.YT.Player) {
        resolve(window.YT)
      } else {
        reject(new Error('YouTube IFrame API loaded without YT.Player'))
      }
    }

    const existing = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    )
    if (!existing) {
      const tag = document.createElement('script')
      tag.src = 'https://www.youtube.com/iframe_api'
      tag.async = true
      tag.onerror = () => {
        ytApiPromise = null
        reject(new Error('Failed to load YouTube IFrame API'))
      }
      document.head.appendChild(tag)
    }

    // Timeout safety
    setTimeout(() => {
      if (window.YT && window.YT.Player) {
        resolve(window.YT)
      }
    }, 8000)
  })

  return ytApiPromise
}

/**
 * Extracts the 11-character YouTube video ID from YouTube Music, YouTube,
 * Shorts, Embed, or youtu.be URLs (or a raw 11-char ID).
 */
export function parseYouTubeVideoId(raw: string): string | null {
  const input = raw.trim()
  if (!input) return null

  // Direct 11-char video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(input)) {
    return input
  }

  try {
    const normalized = /^https?:\/\//i.test(input) ? input : `https://${input}`
    const url = new URL(normalized)
    const host = url.hostname.replace(/^www\./, '').toLowerCase()

    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0]
      return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null
    }

    if (
      host === 'youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'music.youtube.com' ||
      host === 'youtube-nocookie.com'
    ) {
      const v = url.searchParams.get('v')
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v

      const parts = url.pathname.split('/').filter(Boolean)
      if (
        (parts[0] === 'embed' ||
          parts[0] === 'shorts' ||
          parts[0] === 'live' ||
          parts[0] === 'v') &&
        parts[1] &&
        /^[a-zA-Z0-9_-]{11}$/.test(parts[1])
      ) {
        return parts[1]
      }
    }
  } catch {
    // Fall back to regex extraction
  }

  const fallback = /(?:v=|youtu\.be\/|shorts\/|embed\/)([a-zA-Z0-9_-]{11})/.exec(
    input
  )
  return fallback ? fallback[1] : null
}

export interface YouTubeMetadata {
  videoId: string
  title: string
  artist: string
  thumbnailUrl: string
}

export async function fetchYouTubeMetadata(
  videoId: string
): Promise<YouTubeMetadata> {
  const thumbnailUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
  try {
    const res = await fetch(
      `https://noembed.com/embed?url=https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
    )
    if (res.ok) {
      const data = (await res.json()) as {
        title?: string
        author_name?: string
        thumbnail_url?: string
      }
      if (data.title) {
        return {
          videoId,
          title: data.title,
          artist: data.author_name || 'YouTube Music',
          thumbnailUrl: data.thumbnail_url || thumbnailUrl,
        }
      }
    }
  } catch {
    // Graceful fallback
  }

  return {
    videoId,
    title: `YouTube Track (${videoId})`,
    artist: 'YouTube Music',
    thumbnailUrl,
  }
}

function hashSeed(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function createRng(seed: number): () => number {
  let s = seed || 1337
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Generates an expressive, musically structured 4-lane Magic Tiles chart
 * locked to the YouTube track's BPM & beat phase offset, featuring intro/verse/
 * chorus intensity phrasing, hold tiles, and chorus double-tile chords.
 */
export function generateYouTubeChart(
  videoId: string,
  duration: number,
  bpm: number,
  beatOffsetSec: number,
  difficulty: Difficulty
): GeneratedChart {
  const clampedBpm = Math.max(68, Math.min(185, bpm))
  const safeDuration = Math.max(20, Math.min(600, duration || 180))
  const beatSec = 60 / clampedBpm
  const rng = createRng(hashSeed(`${videoId}-${difficulty}-${clampedBpm}`))

  const cfg: Record<
    Difficulty,
    {
      subdivVerse: number // beats per note in verse
      subdivChorus: number // beats per note in chorus
      chordChance: number
      holdChance: number
      baseSpeed: number
    }
  > = {
    easy: {
      subdivVerse: 1.0,
      subdivChorus: 1.0,
      chordChance: 0,
      holdChance: 0.24,
      baseSpeed: 390,
    },
    normal: {
      subdivVerse: 1.0,
      subdivChorus: 0.5,
      chordChance: 0.08,
      holdChance: 0.2,
      baseSpeed: 475,
    },
    hard: {
      subdivVerse: 0.5,
      subdivChorus: 0.5,
      chordChance: 0.16,
      holdChance: 0.15,
      baseSpeed: 560,
    },
    expert: {
      subdivVerse: 0.5,
      subdivChorus: 0.25,
      chordChance: 0.22,
      holdChance: 0.12,
      baseSpeed: 645,
    },
  }

  const c = cfg[difficulty]
  const bpmScale = Math.max(0.85, Math.min(1.22, clampedBpm / 120))
  const scrollSpeed = Math.round(c.baseSpeed * bpmScale)

  const notes: TileNote[] = []
  let nextId = 1
  let chordGroupId = 1
  let holdCount = 0
  let chordPairCount = 0

  // Start cleanly after first beat offset (at least 1.0s so first tile visibly drops!)
  let phase = beatOffsetSec % beatSec
  if (phase < 0) phase += beatSec
  let t = phase
  while (t < 1.1) t += beatSec

  // Musical motif patterns (ergonomic 4-lane hand flows)
  const motifs: Array<Array<0 | 1 | 2 | 3>> = [
    [0, 1, 2, 3, 2, 1, 2, 0],
    [1, 2, 3, 2, 1, 0, 1, 2],
    [0, 2, 1, 3, 2, 0, 3, 1],
    [3, 2, 1, 0, 1, 2, 3, 2],
    [1, 3, 2, 0, 2, 3, 1, 0],
  ]

  let prevLane: 0 | 1 | 2 | 3 = 1
  let stepIdx = 0
  let currentMotif = motifs[Math.floor(rng() * motifs.length)]

  while (t < safeDuration - 1.6) {
    const progress = t / safeDuration
    // Realistic song section energy curve: Intro -> Verse -> Chorus -> Verse 2 -> Final Chorus -> Outro
    const isIntro = progress < 0.08
    const isOutro = progress > 0.92
    const isChorus =
      (progress >= 0.25 && progress <= 0.45) ||
      (progress >= 0.62 && progress <= 0.88)

    if (stepIdx % 16 === 0) {
      currentMotif = motifs[Math.floor(rng() * motifs.length)]
    }

    const baseStepBeats = isIntro || isOutro
      ? Math.max(1.0, c.subdivVerse)
      : isChorus
        ? c.subdivChorus
        : c.subdivVerse

    // Add natural musical phrasing rest on some bar transitions
    const barPos = stepIdx % 8
    let stepBeats = baseStepBeats
    if (!isChorus && barPos === 7 && rng() < 0.4) {
      stepBeats = baseStepBeats * 2
    }

    let lane = currentMotif[stepIdx % currentMotif.length]
    if (lane === prevLane) {
      lane = ((prevLane + (rng() < 0.5 ? 1 : 3)) % 4) as 0 | 1 | 2 | 3
    }

    const stepSec = stepBeats * beatSec
    const isDownbeat = barPos === 0 || barPos === 4

    // Decide hold tile on phrase endings or longer gaps
    let holdDur = 0
    if (
      (stepBeats >= 1.0 || (barPos === 6 && rng() < c.holdChance)) &&
      rng() < c.holdChance + (isIntro || isOutro ? 0.25 : 0)
    ) {
      const holdBeats = Math.min(2, Math.max(0.75, stepBeats * 0.85))
      holdDur = Math.min(1.3, holdBeats * beatSec)
      // Ensure next tile starts cleanly after hold ends
      if (t + holdDur + 0.15 > t + stepSec) {
        stepBeats = Math.ceil((holdDur + 0.2) / beatSec)
      }
    }

    const canChord =
      holdDur === 0 &&
      isChorus &&
      isDownbeat &&
      rng() < c.chordChance

    if (canChord) {
      const partnerLane = (
        lane <= 1 ? (lane === 0 ? 2 : 3) : lane === 2 ? 0 : 1
      ) as 0 | 1 | 2 | 3
      const lA: 0 | 1 | 2 | 3 = lane < partnerLane ? lane : partnerLane
      const lB: 0 | 1 | 2 | 3 = lane < partnerLane ? partnerLane : lane
      const gId = chordGroupId++

      notes.push({
        id: nextId++,
        lane: lA,
        time: t,
        duration: 0,
        isChord: true,
        chordGroupId: gId,
        energy: 0.9,
      })
      notes.push({
        id: nextId++,
        lane: lB,
        time: t,
        duration: 0,
        isChord: true,
        chordGroupId: gId,
        energy: 0.9,
      })
      chordPairCount++
      prevLane = lB
    } else {
      notes.push({
        id: nextId++,
        lane,
        time: t,
        duration: holdDur,
        energy: isChorus ? 0.85 : 0.55,
      })
      if (holdDur > 0) holdCount++
      prevLane = lane
    }

    t += stepBeats * beatSec
    stepIdx++
  }

  return {
    notes,
    scrollSpeed,
    difficulty,
    bpm: clampedBpm,
    duration: safeDuration,
    stats: {
      totalNotes: notes.length,
      holdNotes: holdCount,
      chordPairs: chordPairCount,
      notesPerSecond: Number(
        (notes.length / Math.max(1, safeDuration)).toFixed(2)
      ),
    },
  }
}
