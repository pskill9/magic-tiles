import React, { useCallback, useEffect, useRef, useState } from 'react'
import { soundEngine } from '../audio/pianoSynth'
import {
  loadYouTubeIframeApi,
  type YTPlayerInstance,
} from '../audio/youtubeEngine'
import type {
  GameSettings,
  GameStats,
  JudgmentType,
  SongItem,
  TileNote,
} from '../types/game'
import { THEMES } from '../utils/themes'

export interface LiveHudState {
  score: number
  combo: number
  maxCombo: number
  lives: number
  maxLives: number
  stars: number
  crowns: number
  progress: number // 0..1
  accuracy: number
  started: boolean
  speedMultiplier: number
  currentBpm: number
}

interface RuntimeTile extends TileNote {
  state: 'pending' | 'holding' | 'hit' | 'missed'
  holdProgress: number // 0..1
  holdCompleted: boolean
  hitAtTime?: number
  judgment?: JudgmentType
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  alpha: number
  color: string
  life: number
  maxLife: number
}

interface FloatingText {
  text: string
  subtext?: string
  x: number
  y: number
  color: string
  alpha: number
  scale: number
  age: number
  maxAge: number
}

interface MagicTilesCanvasProps {
  song: SongItem
  settings: GameSettings
  paused: boolean
  onHudUpdate: (hud: LiveHudState) => void
  onGameEnd: (stats: GameStats) => void
  onTogglePause: () => void
}

const LANE_KEYS: Record<string, 0 | 1 | 2 | 3> = {
  KeyD: 0,
  KeyF: 1,
  KeyJ: 2,
  KeyK: 3,
  // Convenient alternate bindings
  KeyA: 0,
  KeyS: 1,
  KeyL: 2,
  Semicolon: 3,
  Digit1: 0,
  Digit2: 1,
  Digit3: 2,
  Digit4: 3,
}

const LANE_LABELS = ['D', 'F', 'J', 'K']

function getTapTileHeight(H: number): number {
  return Math.max(118, Math.min(188, H * 0.215))
}

function getTileBounds(
  tile: { time: number; duration: number },
  effectiveTime: number,
  hitY: number,
  H: number,
  pxPerSec: number
): { topY: number; bottomY: number; tileH: number; isHold: boolean } {
  const tapHeight = getTapTileHeight(H)
  const isHold = tile.duration > 0.12
  const tileH = isHold
    ? Math.max(tapHeight * 1.25, tile.duration * pxPerSec + tapHeight * 0.55)
    : tapHeight
  const timeDiff = tile.time - effectiveTime
  const bottomY = hitY - timeDiff * pxPerSec + tapHeight * 0.25
  const topY = bottomY - tileH
  return { topY, bottomY, tileH, isHold }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

export const MagicTilesCanvas: React.FC<MagicTilesCanvasProps> = ({
  song,
  settings,
  paused,
  onHudUpdate,
  onGameEnd,
  onTogglePause,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const ytHostRef = useRef<HTMLDivElement | null>(null)
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null)
  const [ytStatus, setYtStatus] = useState<'loading' | 'ready' | 'error'>(
    song.source === 'youtube' ? 'loading' : 'ready'
  )

  const settingsRef = useRef(settings)
  const pausedRef = useRef(paused)
  const onHudUpdateRef = useRef(onHudUpdate)
  const onGameEndRef = useRef(onGameEnd)
  const onTogglePauseRef = useRef(onTogglePause)

  useEffect(() => {
    settingsRef.current = settings
    pausedRef.current = paused
    onHudUpdateRef.current = onHudUpdate
    onGameEndRef.current = onGameEnd
    onTogglePauseRef.current = onTogglePause
  }, [settings, paused, onHudUpdate, onGameEnd, onTogglePause])

  // All mutable game-loop state lives in a single ref to guarantee zero React re-render jitter
  const stateRef = useRef<{
    tiles: RuntimeTile[]
    duration: number
    baseScrollSpeed: number
    started: boolean
    ended: boolean
    songTime: number
    startPerfTime: number
    audioStartCtxTime: number
    audioOffsetSec: number
    mp3Source: AudioBufferSourceNode | null
    analyser: AnalyserNode | null
    freqData: Uint8Array<ArrayBuffer> | null
    nextAccompIndex: number
    score: number
    combo: number
    maxCombo: number
    perfect: number
    great: number
    good: number
    miss: number
    hitNotes: number
    lives: number
    maxLives: number
    lastDamageTime: number
    stars: number
    crowns: number
    lanePressed: [boolean, boolean, boolean, boolean]
    laneFlash: [number, number, number, number] // positive = cyan hit, negative = red miss
    activePointers: Map<number, 0 | 1 | 2 | 3>
    activeKeys: Map<string, 0 | 1 | 2 | 3>
    particles: Particle[]
    popups: FloatingText[]
    shakeAmount: number
    bgPulse: number
    lastHudPush: number
    lastHoldTick: number
    pauseStartedAt: number | null
    isTouchDevice: boolean
    width: number
    height: number
    starThresholds: [number, number, number]
  } | null>(null)

  const stopExternalAudio = useCallback(() => {
    const st = stateRef.current
    if (st?.mp3Source) {
      try {
        st.mp3Source.onended = null
        st.mp3Source.stop()
        st.mp3Source.disconnect()
      } catch {
        // already stopped
      }
      st.mp3Source = null
    }
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.pauseVideo()
      } catch {
        // ignore
      }
    }
  }, [])

  const startMp3From = useCallback(
    (offsetSec: number) => {
      const st = stateRef.current
      if (!st || song.source !== 'uploaded' || !song.audioBuffer) return
      stopExternalAudio()

      const ctx = soundEngine.getContext()
      const src = ctx.createBufferSource()
      src.buffer = song.audioBuffer

      const analyser = ctx.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.78

      src.connect(analyser)
      analyser.connect(soundEngine.getMasterDestination())

      const clampedOffset = Math.max(0, Math.min(song.audioBuffer.duration - 0.05, offsetSec))
      src.start(0, clampedOffset)

      st.mp3Source = src
      st.analyser = analyser
      st.freqData = new Uint8Array(analyser.frequencyBinCount)
      st.audioStartCtxTime = ctx.currentTime - clampedOffset
    },
    [song, stopExternalAudio]
  )

  const spawnBurst = useCallback(
    (lane: number, color: string, count = 14, yOverride?: number) => {
      const st = stateRef.current
      if (!st) return
      const laneW = st.width / 4
      const cx = lane * laneW + laneW / 2
      const cy = yOverride ?? st.height * 0.8
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5
        const speed = 75 + Math.random() * 210
        st.particles.push({
          x: cx + (Math.random() - 0.5) * (laneW * 0.45),
          y: cy + (Math.random() - 0.5) * 14,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 60,
          size: 2.5 + Math.random() * 4.5,
          alpha: 1,
          color,
          life: 0,
          maxLife: 0.36 + Math.random() * 0.25,
        })
      }
    },
    []
  )

  const spawnPopup = useCallback(
    (text: string, color: string, lane?: number, subtext?: string) => {
      const st = stateRef.current
      if (!st) return
      const x =
        lane !== undefined
          ? (lane + 0.5) * (st.width / 4)
          : st.width / 2
      const y = st.height * 0.63
      st.popups.push({
        text,
        subtext,
        x,
        y,
        color,
        alpha: 1,
        scale: 0.72,
        age: 0,
        maxAge: 0.58,
      })
    },
    []
  )

  const finalizeGame = useCallback(
    (failed: boolean, failReason?: string) => {
      const st = stateRef.current
      if (!st || st.ended) return
      st.ended = true
      stopExternalAudio()

      const totalNotes = st.tiles.length
      const judged = st.perfect + st.great + st.good + st.miss
      const weighted = st.perfect * 1 + st.great * 0.78 + st.good * 0.5
      const accuracy =
        judged > 0 ? Math.round((weighted / Math.max(judged, totalNotes)) * 1000) / 10 : 0

      // Calculate crowns on completion
      let crowns = 0
      if (!failed) {
        if (st.stars >= 3 && accuracy >= 88) crowns = 1
        if (st.stars >= 3 && accuracy >= 94) crowns = 2
        if (st.stars >= 3 && (accuracy >= 98 || st.miss === 0)) crowns = 3
      }
      st.crowns = crowns

      const stats: GameStats = {
        score: Math.round(st.score),
        combo: st.combo,
        maxCombo: st.maxCombo,
        perfect: st.perfect,
        great: st.great,
        good: st.good,
        miss: st.miss,
        totalNotes,
        hitNotes: st.hitNotes,
        accuracy,
        stars: st.stars,
        crowns,
        completed: !failed,
        failed,
        failReason,
        peakSpeedMultiplier:
          song.source === 'builtin' ? 1.12 : 1.0,
      }

      onGameEndRef.current(stats)
    },
    [song.source, stopExternalAudio]
  )

  const applyMistake = useCallback(
    (lane: number, reason: string, isMissedTile: boolean) => {
      const st = stateRef.current
      if (!st || st.ended) return

      const nowSec = performance.now() / 1000
      st.laneFlash[lane] = -1
      st.shakeAmount = 10
      st.combo = 0
      if (isMissedTile) {
        st.miss++
      }
      soundEngine.playMissSound()
      spawnPopup(isMissedTile ? 'MISS' : 'WRONG', '#fb7185', lane)

      const mode = settingsRef.current.mode
      if (mode === 'classic') {
        st.lives = 0
        finalizeGame(true, reason)
        return
      }
      if (mode === 'hearts') {
        if (nowSec - st.lastDamageTime > 0.42 || isMissedTile) {
          st.lives = Math.max(0, st.lives - 1)
          st.lastDamageTime = nowSec
          if (st.lives <= 0) {
            finalizeGame(true, reason)
          }
        }
      }
    },
    [finalizeGame, spawnPopup]
  )

  const updateStars = useCallback(() => {
    const st = stateRef.current
    if (!st) return
    const [s1, s2, s3] = st.starThresholds
    let newStars = 0
    if (st.score >= s3) newStars = 3
    else if (st.score >= s2) newStars = 2
    else if (st.score >= s1) newStars = 1

    if (newStars > st.stars) {
      st.stars = newStars
      soundEngine.playStarChime(newStars)
      spawnPopup(`★ ${newStars} STAR${newStars > 1 ? 'S' : ''}!`, '#fbbf24')
    }
  }, [spawnPopup])

  const handleLaneDown = useCallback(
    (lane: 0 | 1 | 2 | 3, clickY?: number) => {
      const st = stateRef.current
      if (!st || st.ended || pausedRef.current) return

      st.lanePressed[lane] = true
      void soundEngine.unlock()

      // First tap starts the song!
      if (!st.started) {
        const firstTile = st.tiles[0]
        if (song.source === 'builtin' && firstTile && lane !== firstTile.lane) {
          // Gently guide player to tap the glowing START tile lane
          st.laneFlash[lane] = 0.35
          return
        }

        st.started = true
        st.startPerfTime = performance.now() / 1000

        if (song.source === 'uploaded' && song.audioBuffer) {
          st.songTime = 0
          startMp3From(0)
          st.laneFlash[lane] = 1
          spawnBurst(lane, '#38bdf8', 18)
          spawnPopup('GO!', '#38bdf8', lane)
          return
        } else if (song.source === 'youtube') {
          st.songTime = 0
          if (ytPlayerRef.current) {
            try {
              ytPlayerRef.current.setVolume(
                Math.round(settingsRef.current.masterVolume * 100)
              )
              ytPlayerRef.current.seekTo(0, true)
              ytPlayerRef.current.playVideo()
            } catch {
              // ignore
            }
          }
          st.laneFlash[lane] = 1
          spawnBurst(lane, '#fb7185', 18)
          spawnPopup('GO!', '#fb7185', lane)
          return
        } else {
          // Built-in song: jump clock straight to first note and play it immediately!
          const t0 = firstTile ? firstTile.time : 0
          st.songTime = t0
          st.startPerfTime = performance.now() / 1000 - t0
          // Advance accompaniment pointer right up to t0
          if (song.accompaniment) {
            while (
              st.nextAccompIndex < song.accompaniment.length &&
              song.accompaniment[st.nextAccompIndex].time < t0 - 0.05
            ) {
              st.nextAccompIndex++
            }
          }
          // Fall through so tile 0 gets hit cleanly on this exact tap!
        }
      }

      const effectiveTime = st.songTime - settingsRef.current.audioOffsetMs / 1000
      const H = st.height
      const hitY = H * 0.81
      const progress = Math.max(0, Math.min(1, st.songTime / Math.max(1, st.duration)))
      const speedMult = song.source === 'builtin' ? 1 + progress * 0.12 : 1.0
      const pxPerSec = st.baseScrollSpeed * (H / 800) * speedMult

      // 1. Direct visual hit detection when clicking/tapping directly on a falling tile!
      let target: RuntimeTile | null = null
      let bestAbsDt = Infinity

      if (clickY !== undefined) {
        const verticalPad = 36 // generous forgiving hitbox around moving tile
        for (const tile of st.tiles) {
          if (tile.state !== 'pending' || tile.lane !== lane) continue
          const { topY, bottomY } = getTileBounds(
            tile,
            effectiveTime,
            hitY,
            H,
            pxPerSec
          )
          // Tiles are sorted ascending by time (lowest on screen first)
          if (bottomY < -40) break
          if (clickY >= topY - verticalPad && clickY <= bottomY + verticalPad) {
            target = tile
            bestAbsDt = Math.abs(tile.time - effectiveTime)
            break
          }
        }
      }

      // 2. Fallback / Keyboard hit detection around the judgment line
      if (!target) {
        for (const tile of st.tiles) {
          if (tile.state !== 'pending' || tile.lane !== lane) continue
          const dt = tile.time - effectiveTime // positive = early, negative = late
          if (dt > 0.36) break // sorted by time, no need to scan further
          if (dt >= -0.34 && dt <= 0.36) {
            const absDt = Math.abs(dt)
            if (absDt < bestAbsDt) {
              bestAbsDt = absDt
              target = tile
            }
          }
        }
      }

      if (!target) {
        // Check if we're tapping right after a hit or during an active hold in this lane
        const hasNearbyHit = st.tiles.some(
          (t) =>
            t.lane === lane &&
            (t.state === 'hit' || t.state === 'holding') &&
            (t.state === 'holding' ||
              (t.hitAtTime !== undefined &&
                Math.abs(effectiveTime - t.hitAtTime) < 0.2))
        )
        if (!hasNearbyHit) {
          applyMistake(lane, 'Tapped an empty lane!', false)
        }
        return
      }

      // Score judgment!
      let judgment: JudgmentType
      let basePoints: number
      let color: string
      if (bestAbsDt <= 0.115) {
        judgment = 'PERFECT'
        basePoints = 100
        color = '#38bdf8'
        st.perfect++
      } else if (bestAbsDt <= 0.23) {
        judgment = 'GREAT'
        basePoints = 75
        color = '#34d399'
        st.great++
      } else {
        judgment = 'GOOD'
        basePoints = 50
        color = '#fbbf24'
        st.good++
      }

      st.combo++
      if (st.combo > st.maxCombo) st.maxCombo = st.combo
      st.hitNotes++

      const multiplier =
        st.combo >= 60 ? 3 : st.combo >= 30 ? 2 : st.combo >= 12 ? 1.5 : 1
      st.score += Math.round(basePoints * multiplier)

      target.judgment = judgment
      target.hitAtTime = effectiveTime
      if (target.duration > 0.12) {
        target.state = 'holding'
        target.holdProgress = 0
      } else {
        target.state = 'hit'
      }

      st.laneFlash[lane] = 1
      st.bgPulse = Math.min(1, st.bgPulse + 0.35)

      // Trigger audio feedback
      if (song.source === 'builtin' && target.midi !== undefined) {
        soundEngine.playMelodyNote(
          target.midi,
          song.voice ?? 'piano',
          Math.max(0.45, target.duration + 0.35),
          target.velocity ?? 0.85
        )
      } else if (
        (song.source === 'uploaded' || song.source === 'youtube') &&
        settingsRef.current.mp3HitSound
      ) {
        soundEngine.playMp3TapFeedback(lane, judgment === 'PERFECT')
      }

      const burstY =
        clickY !== undefined ? Math.max(hitY - 220, Math.min(H - 40, clickY)) : hitY
      spawnBurst(lane, color, judgment === 'PERFECT' ? 16 : 10, burstY)
      spawnPopup(
        judgment,
        color,
        lane,
        st.combo >= 5 ? `${st.combo}x` : undefined
      )
      updateStars()
    },
    [
      applyMistake,
      song,
      spawnBurst,
      spawnPopup,
      startMp3From,
      updateStars,
    ]
  )

  const handleLaneUp = useCallback((lane: 0 | 1 | 2 | 3) => {
    const st = stateRef.current
    if (!st) return
    st.lanePressed[lane] = false

    // Release any actively held tile in this lane
    for (const tile of st.tiles) {
      if (tile.state === 'holding' && tile.lane === lane) {
        tile.state = 'hit'
        if (tile.holdProgress >= 0.72) {
          tile.holdCompleted = true
        }
      }
    }
  }, [])

  // Mount YouTube IFrame Player when playing a YouTube Music song
  useEffect(() => {
    if (song.source !== 'youtube' || !song.youtubeVideoId) return
    let cancelled = false
    setYtStatus('loading')

    const mount = async () => {
      try {
        const YT = await loadYouTubeIframeApi()
        if (cancelled || !ytHostRef.current) return

        const host = document.createElement('div')
        ytHostRef.current.innerHTML = ''
        ytHostRef.current.appendChild(host)

        ytPlayerRef.current = new YT.Player(host, {
          videoId: song.youtubeVideoId!,
          width: '100%',
          height: '100%',
          playerVars: {
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            controls: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return
              ev.target.setVolume(
                Math.round(settingsRef.current.masterVolume * 100)
              )
              const dur = ev.target.getDuration()
              if (dur && dur > 5 && stateRef.current) {
                stateRef.current.duration = dur
              }
              setYtStatus('ready')
            },
            onStateChange: (ev) => {
              if (cancelled) return
              if (ev.data === 0) {
                // Video ended
                finalizeGame(false)
              }
            },
            onError: () => {
              if (!cancelled) setYtStatus('error')
            },
          },
        })
      } catch {
        if (!cancelled) setYtStatus('error')
      }
    }

    void mount()

    return () => {
      cancelled = true
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy()
        } catch {
          // ignore
        }
        ytPlayerRef.current = null
      }
    }
  }, [song.source, song.youtubeVideoId, finalizeGame])

  // Keep YouTube player volume synced with masterVolume
  useEffect(() => {
    if (song.source === 'youtube' && ytPlayerRef.current) {
      try {
        ytPlayerRef.current.setVolume(Math.round(settings.masterVolume * 100))
      } catch {
        // ignore
      }
    }
  }, [song.source, settings.masterVolume])

  // Handle pause/resume for MP3, YouTube & synth timing cleanly
  useEffect(() => {
    const st = stateRef.current
    if (!st || !st.started || st.ended) return

    if (paused) {
      st.pauseStartedAt = performance.now() / 1000
      if (song.source === 'uploaded') {
        stopExternalAudio()
      } else if (song.source === 'youtube' && ytPlayerRef.current) {
        try {
          ytPlayerRef.current.pauseVideo()
        } catch {
          // ignore
        }
      }
    } else if (st.pauseStartedAt !== null) {
      const pauseDur = performance.now() / 1000 - st.pauseStartedAt
      st.startPerfTime += pauseDur
      st.pauseStartedAt = null
      if (song.source === 'uploaded' && song.audioBuffer) {
        startMp3From(st.songTime)
      } else if (song.source === 'youtube' && ytPlayerRef.current) {
        try {
          ytPlayerRef.current.playVideo()
        } catch {
          // ignore
        }
      }
    }
  }, [paused, song, startMp3From, stopExternalAudio])

  // Initialize song runtime state & main 60fps requestAnimationFrame loop
  useEffect(() => {
    const sourceNotes: TileNote[] =
      song.source === 'uploaded' || song.source === 'youtube'
        ? song.chart?.notes ?? []
        : song.builtinNotes ?? []

    const tiles: RuntimeTile[] = sourceNotes.map((n) => ({
      ...n,
      state: 'pending',
      holdProgress: 0,
      holdCompleted: false,
    }))

    const duration =
      song.source === 'uploaded'
        ? song.audioBuffer?.duration ?? song.duration
        : song.duration

    const baseScrollSpeed =
      song.source === 'uploaded' || song.source === 'youtube'
        ? song.chart?.scrollSpeed ?? 480
        : song.baseScrollSpeed ?? 460

    const maxLives =
      settingsRef.current.mode === 'classic'
        ? 1
        : settingsRef.current.mode === 'hearts'
          ? 3
          : 99

    // Estimate realistic star thresholds based on note count
    const baseMaxScore = Math.max(1200, tiles.length * 145)
    const starThresholds: [number, number, number] = [
      Math.round(baseMaxScore * 0.28),
      Math.round(baseMaxScore * 0.56),
      Math.round(baseMaxScore * 0.84),
    ]

    stateRef.current = {
      tiles,
      duration,
      baseScrollSpeed,
      started: false,
      ended: false,
      songTime: song.source === 'builtin' && tiles[0] ? tiles[0].time : 0,
      startPerfTime: 0,
      audioStartCtxTime: 0,
      audioOffsetSec: 0,
      mp3Source: null,
      analyser: null,
      freqData: null,
      nextAccompIndex: 0,
      score: 0,
      combo: 0,
      maxCombo: 0,
      perfect: 0,
      great: 0,
      good: 0,
      miss: 0,
      hitNotes: 0,
      lives: maxLives,
      maxLives,
      lastDamageTime: -10,
      stars: 0,
      crowns: 0,
      lanePressed: [false, false, false, false],
      laneFlash: [0, 0, 0, 0],
      activePointers: new Map(),
      activeKeys: new Map(),
      particles: [],
      popups: [],
      shakeAmount: 0,
      bgPulse: 0,
      lastHudPush: 0,
      lastHoldTick: 0,
      pauseStartedAt: null,
      isTouchDevice:
        typeof window !== 'undefined' &&
        ('ontouchstart' in window || navigator.maxTouchPoints > 0),
      width: 440,
      height: 760,
      starThresholds,
    }

    onHudUpdateRef.current({
      score: 0,
      combo: 0,
      maxCombo: 0,
      lives: maxLives,
      maxLives,
      stars: 0,
      crowns: 0,
      progress: 0,
      accuracy: 100,
      started: false,
      speedMultiplier: 1,
      currentBpm: song.bpm,
    })

    // Resize observer for crisp HiDPI rendering
    const container = containerRef.current
    const canvas = canvasRef.current
    if (!container || !canvas) return

    const resize = () => {
      const rect = container.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.max(1, Math.floor(rect.width * dpr))
      canvas.height = Math.max(1, Math.floor(rect.height * dpr))
      const ctx2d = canvas.getContext('2d')
      if (ctx2d) ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (stateRef.current) {
        stateRef.current.width = rect.width
        stateRef.current.height = rect.height
      }
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(container)

    // Keyboard bindings
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault()
        onTogglePauseRef.current()
        return
      }
      if (e.code === 'Space') {
        const st = stateRef.current
        if (st && !st.started && !st.ended) {
          e.preventDefault()
          const targetLane =
            song.source === 'builtin' && st.tiles[0] ? st.tiles[0].lane : 1
          handleLaneDown(targetLane)
          setTimeout(() => handleLaneUp(targetLane), 80)
          return
        }
      }
      if (e.repeat) return
      const lane = LANE_KEYS[e.code]
      if (lane !== undefined) {
        e.preventDefault()
        stateRef.current?.activeKeys.set(e.code, lane)
        handleLaneDown(lane)
      }
    }

    const onKeyUp = (e: KeyboardEvent) => {
      const lane = stateRef.current?.activeKeys.get(e.code)
      if (lane !== undefined) {
        stateRef.current?.activeKeys.delete(e.code)
        // Only release lane if no other key or pointer holds the same lane
        const stillHeld =
          Array.from(stateRef.current?.activeKeys.values() ?? []).includes(
            lane
          ) ||
          Array.from(stateRef.current?.activePointers.values() ?? []).includes(
            lane
          )
        if (!stillHeld) {
          handleLaneUp(lane)
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)

    // Main animation frame loop
    let rafId = 0
    let lastFrameTime = performance.now() / 1000

    const loop = () => {
      rafId = requestAnimationFrame(loop)
      const nowPerf = performance.now() / 1000
      const dt = Math.min(0.05, Math.max(0.001, nowPerf - lastFrameTime))
      lastFrameTime = nowPerf

      const st = stateRef.current
      const ctx = canvas.getContext('2d')
      if (!st || !ctx) return

      const theme = THEMES[settingsRef.current.theme]
      const W = st.width
      const H = st.height
      const laneW = W / 4
      const hitY = H * 0.81
      const heightScale = H / 800

      // Dynamic speed multiplier (built-in songs gently ramp intensity; MP3 stays synced)
      const progress = Math.max(0, Math.min(1, st.songTime / Math.max(1, st.duration)))
      const speedMult = song.source === 'builtin' ? 1 + progress * 0.12 : 1.0
      const pxPerSec = st.baseScrollSpeed * heightScale * speedMult

      // Advance simulation when running & unpaused
      if (st.started && !st.ended && !pausedRef.current) {
        if (song.source === 'uploaded' && st.mp3Source) {
          // Sample-accurate Web Audio clock!
          st.songTime = soundEngine.getContext().currentTime - st.audioStartCtxTime
        } else if (song.source === 'youtube' && ytPlayerRef.current) {
          // Smooth 60fps interpolation locked to YouTube player clock
          const ytState = ytPlayerRef.current.getPlayerState?.() ?? -1
          if (ytState === 1) {
            const ytTime = ytPlayerRef.current.getCurrentTime?.() ?? st.songTime
            st.songTime += dt
            const drift = ytTime - st.songTime
            if (Math.abs(drift) > 0.35) {
              st.songTime = ytTime
            } else {
              st.songTime += drift * Math.min(1, dt * 6)
            }
          }
          // If buffering (3) or unstarted (-1), hold songTime gently so tiles wait for audio!
        } else {
          st.songTime = nowPerf - st.startPerfTime
        }

        // Schedule built-in accompaniment notes
        if (song.source === 'builtin' && song.accompaniment) {
          while (st.nextAccompIndex < song.accompaniment.length) {
            const acc = song.accompaniment[st.nextAccompIndex]
            if (acc.time <= st.songTime + 0.03) {
              soundEngine.playAccompaniment(
                acc.voice ?? 'piano',
                acc.midi,
                acc.duration,
                acc.velocity ?? 0.45
              )
              st.nextAccompIndex++
            } else {
              break
            }
          }
        }

        const effectiveTime = st.songTime - settingsRef.current.audioOffsetMs / 1000

        // Update active hold tiles & check for missed tiles
        for (const tile of st.tiles) {
          if (tile.state === 'holding') {
            const elapsed = effectiveTime - tile.time
            tile.holdProgress = Math.max(0, Math.min(1, elapsed / Math.max(0.05, tile.duration)))

            // Continuous sparkle & bonus ticks while holding!
            if (nowPerf - st.lastHoldTick > 0.075) {
              st.lastHoldTick = nowPerf
              st.score += 18
              spawnBurst(tile.lane, theme.holdFillTop, 3, hitY)
              updateStars()
            }

            if (tile.holdProgress >= 0.96) {
              tile.state = 'hit'
              tile.holdCompleted = true
              st.score += 45
              spawnBurst(tile.lane, '#fbbf24', 10, hitY)
              updateStars()
            }
          } else if (tile.state === 'pending') {
            const { topY } = getTileBounds(
              tile,
              effectiveTime,
              hitY,
              H,
              pxPerSec
            )
            // Only count as missed once tile has scrolled cleanly past the bottom hit area
            if (effectiveTime > tile.time + 0.36 && topY > H - 24) {
              tile.state = 'missed'
              applyMistake(tile.lane, 'Missed a tile!', true)
              if (st.ended) break
            }
          }
        }

        // Check song completion
        if (!st.ended && st.songTime >= st.duration) {
          finalizeGame(false)
        }
      }

      // Decay visual animations
      for (let i = 0; i < 4; i++) {
        if (st.laneFlash[i] > 0) {
          st.laneFlash[i] = Math.max(0, st.laneFlash[i] - dt * 3.8)
        } else if (st.laneFlash[i] < 0) {
          st.laneFlash[i] = Math.min(0, st.laneFlash[i] + dt * 2.8)
        }
      }
      st.shakeAmount = Math.max(0, st.shakeAmount - dt * 38)
      st.bgPulse = Math.max(0, st.bgPulse - dt * 2.5)

      // Update particles
      for (let i = st.particles.length - 1; i >= 0; i--) {
        const p = st.particles[i]
        p.life += dt
        if (p.life >= p.maxLife) {
          st.particles.splice(i, 1)
          continue
        }
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.vy += 320 * dt
        p.alpha = 1 - p.life / p.maxLife
      }

      // Update floating popups
      for (let i = st.popups.length - 1; i >= 0; i--) {
        const pop = st.popups[i]
        pop.age += dt
        if (pop.age >= pop.maxAge) {
          st.popups.splice(i, 1)
          continue
        }
        const t = pop.age / pop.maxAge
        pop.y -= 36 * dt
        pop.scale = t < 0.2 ? 0.72 + (t / 0.2) * 0.38 : 1.1 - ((t - 0.2) / 0.8) * 0.1
        pop.alpha = t > 0.55 ? 1 - (t - 0.55) / 0.45 : 1
      }

      // Push throttled HUD updates (~18fps is plenty for React HUD)
      if (nowPerf - st.lastHudPush > 0.055) {
        st.lastHudPush = nowPerf
        const judged = st.perfect + st.great + st.good + st.miss
        const weighted = st.perfect + st.great * 0.78 + st.good * 0.5
        const acc = judged > 0 ? Math.round((weighted / judged) * 1000) / 10 : 100
        onHudUpdateRef.current({
          score: Math.round(st.score),
          combo: st.combo,
          maxCombo: st.maxCombo,
          lives: st.lives,
          maxLives: st.maxLives,
          stars: st.stars,
          crowns: st.crowns,
          progress,
          accuracy: acc,
          started: st.started,
          speedMultiplier: speedMult,
          currentBpm: Math.round(song.bpm * speedMult),
        })
      }

      /* =====================================================================
       * RENDER FRAME
       * ===================================================================== */
      ctx.save()
      if (st.shakeAmount > 0.2) {
        const sx = (Math.random() - 0.5) * st.shakeAmount
        const sy = (Math.random() - 0.5) * st.shakeAmount * 0.5
        ctx.translate(sx, sy)
      }

      // 1. Rich stage gradient backdrop
      const bgGrad = ctx.createLinearGradient(0, 0, 0, H)
      bgGrad.addColorStop(0, theme.bgTop)
      bgGrad.addColorStop(1, theme.bgBottom)
      ctx.fillStyle = bgGrad
      ctx.fillRect(0, 0, W, H)

      // 2. Reactive music aura & live MP3 frequency bars!
      let bassEnergy = st.bgPulse
      if (st.analyser && st.freqData && st.started && !pausedRef.current) {
        st.analyser.getByteFrequencyData(st.freqData)
        let bassSum = 0
        for (let b = 0; b < 10; b++) bassSum += st.freqData[b]
        bassEnergy = Math.max(bassEnergy, bassSum / (10 * 255))

        // Subtle spectrum visualizer behind lanes
        const barCount = 32
        const barW = W / barCount
        ctx.save()
        ctx.globalAlpha = theme.isLight ? 0.12 : 0.22
        for (let b = 0; b < barCount; b++) {
          const val = (st.freqData[b * 2] ?? 0) / 255
          const bh = val * H * 0.28
          const barGrad = ctx.createLinearGradient(0, hitY - bh, 0, hitY)
          barGrad.addColorStop(0, theme.accentPrimary)
          barGrad.addColorStop(1, theme.accentSecondary)
          ctx.fillStyle = barGrad
          ctx.fillRect(b * barW + 2, hitY - bh, barW - 4, bh)
        }
        ctx.restore()
      }

      // Soft ambient pulse glow from hit zone
      if (bassEnergy > 0.04) {
        const aura = ctx.createRadialGradient(
          W / 2,
          hitY,
          20,
          W / 2,
          hitY,
          W * 0.85
        )
        aura.addColorStop(
          0,
          theme.isLight
            ? `rgba(79, 70, 229, ${bassEnergy * 0.14})`
            : `rgba(56, 189, 248, ${bassEnergy * 0.22})`
        )
        aura.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = aura
        ctx.fillRect(0, 0, W, H)
      }

      // 3. Four Lanes & Press Beams
      for (let i = 0; i < 4; i++) {
        const lx = i * laneW
        ctx.fillStyle = i % 2 === 0 ? theme.laneEven : theme.laneOdd
        ctx.fillRect(lx, 0, laneW, H)

        // Active press / hit beam
        const flash = st.laneFlash[i]
        if (st.lanePressed[i] || flash > 0.02) {
          const strength = Math.max(st.lanePressed[i] ? 0.45 : 0, flash)
          const beam = ctx.createLinearGradient(0, hitY - H * 0.48, 0, H)
          beam.addColorStop(0, 'rgba(56, 189, 248, 0)')
          beam.addColorStop(
            0.75,
            theme.isLight
              ? `rgba(79, 70, 229, ${strength * 0.22})`
              : `rgba(56, 189, 248, ${strength * 0.28})`
          )
          beam.addColorStop(
            1,
            theme.isLight
              ? `rgba(79, 70, 229, ${strength * 0.34})`
              : `rgba(192, 132, 252, ${strength * 0.32})`
          )
          ctx.fillStyle = beam
          ctx.fillRect(lx, 0, laneW, H)
        } else if (flash < -0.02) {
          const errStrength = Math.abs(flash)
          ctx.fillStyle = `rgba(244, 63, 94, ${errStrength * 0.42})`
          ctx.fillRect(lx, 0, laneW, H)
        }

        // Lane divider line
        if (i > 0) {
          ctx.strokeStyle = theme.laneDivider
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(lx, 0)
          ctx.lineTo(lx, H)
          ctx.stroke()
        }
      }

      // 4. Hit Line (Judgment Zone)
      const hitLineGrad = ctx.createLinearGradient(0, 0, W, 0)
      hitLineGrad.addColorStop(0, theme.accentSecondary)
      hitLineGrad.addColorStop(0.5, theme.hitLineColor)
      hitLineGrad.addColorStop(1, theme.accentSecondary)

      ctx.save()
      ctx.shadowColor = theme.hitLineGlow
      ctx.shadowBlur = 18
      ctx.strokeStyle = hitLineGrad
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(0, hitY)
      ctx.lineTo(W, hitY)
      ctx.stroke()
      ctx.restore()

      // Subtle glowing receptors on each lane along hit line
      for (let i = 0; i < 4; i++) {
        const cx = i * laneW + laneW / 2
        ctx.fillStyle = st.lanePressed[i]
          ? theme.hitLineColor
          : theme.isLight
            ? 'rgba(79, 70, 229, 0.25)'
            : 'rgba(255, 255, 255, 0.22)'
        ctx.beginPath()
        ctx.arc(cx, hitY, st.lanePressed[i] ? 6 : 4, 0, Math.PI * 2)
        ctx.fill()
      }

      // 5. Render Chord Connector Lines first (behind tiles)
      const effectiveTime = st.songTime - settingsRef.current.audioOffsetMs / 1000
      const tapHeight = getTapTileHeight(H)

      const visibleChordMap = new Map<number, RuntimeTile[]>()
      for (const tile of st.tiles) {
        if (!tile.chordGroupId || tile.state === 'hit') continue
        const { topY, bottomY } = getTileBounds(
          tile,
          effectiveTime,
          hitY,
          H,
          pxPerSec
        )
        if (bottomY < -200 || topY > H + 120) continue
        const arr = visibleChordMap.get(tile.chordGroupId) ?? []
        arr.push(tile)
        visibleChordMap.set(tile.chordGroupId, arr)
      }

      visibleChordMap.forEach((group) => {
        if (group.length < 2) return
        const [a, b] = group
        const { topY, bottomY } = getTileBounds(
          a,
          effectiveTime,
          hitY,
          H,
          pxPerSec
        )
        const y = (topY + bottomY) / 2
        const x1 = a.lane * laneW + laneW / 2
        const x2 = b.lane * laneW + laneW / 2
        ctx.save()
        ctx.strokeStyle = theme.accentSecondary
        ctx.lineWidth = 3
        ctx.globalAlpha = 0.6
        ctx.setLineDash([6, 5])
        ctx.beginPath()
        ctx.moveTo(x1, y)
        ctx.lineTo(x2, y)
        ctx.stroke()
        ctx.restore()
      })

      // 6. Render Tiles!
      const tilePad = Math.max(2.5, laneW * 0.028)
      const tileW = laneW - tilePad * 2

      // If uploaded MP3/video or YouTube hasn't started yet, render a dedicated glowing START tile right on the hit line
      if (!st.started && (song.source === 'uploaded' || song.source === 'youtube')) {
        const startLane = 1
        const sx = startLane * laneW + tilePad
        const sy = hitY - tapHeight * 0.85
        const pulse = 0.78 + 0.22 * Math.sin(nowPerf * 5)

        ctx.save()
        ctx.shadowColor = theme.accentPrimary
        ctx.shadowBlur = 24 * pulse
        const sGrad = ctx.createLinearGradient(sx, sy, sx, sy + tapHeight)
        sGrad.addColorStop(0, theme.accentPrimary)
        sGrad.addColorStop(1, theme.accentSecondary)
        ctx.fillStyle = sGrad
        drawRoundedRect(ctx, sx, sy, tileW, tapHeight, 12)
        ctx.fill()

        ctx.fillStyle = '#ffffff'
        ctx.font = '800 18px "Space Grotesk", sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('START', sx + tileW / 2, sy + tapHeight * 0.44)
        ctx.font = '600 11px Inter, sans-serif'
        ctx.globalAlpha = 0.9
        ctx.fillText('TAP OR SPACE', sx + tileW / 2, sy + tapHeight * 0.68)
        ctx.restore()
      }

      for (let idx = 0; idx < st.tiles.length; idx++) {
        const tile = st.tiles[idx]
        if (tile.state === 'hit' && tile.duration === 0) {
          // Quick fade-out burst right where the tile was hit
          const hitTime = tile.hitAtTime ?? tile.time
          const sinceHit = effectiveTime - hitTime
          if (sinceHit > 0.16) continue
          const fade = Math.max(0, 1 - sinceHit / 0.16)
          const tx = tile.lane * laneW + tilePad
          const { topY: hitTopY, tileH: hitTileH } = getTileBounds(
            tile,
            hitTime,
            hitY,
            H,
            pxPerSec
          )
          ctx.save()
          ctx.globalAlpha = fade * 0.65
          ctx.fillStyle = theme.accentPrimary
          drawRoundedRect(ctx, tx - 3, hitTopY - 3, tileW + 6, hitTileH + 6, 14)
          ctx.fill()
          ctx.restore()
          continue
        }

        const { topY, bottomY, tileH, isHold } = getTileBounds(
          tile,
          effectiveTime,
          hitY,
          H,
          pxPerSec
        )

        // Cull offscreen tiles
        if (bottomY < -40 || topY > H + 60) continue

        const tx = tile.lane * laneW + tilePad
        const isStartTile = !st.started && song.source === 'builtin' && idx === 0

        ctx.save()

        if (tile.state === 'missed') {
          ctx.globalAlpha = 0.48
        } else if (tile.state === 'hit' && isHold) {
          ctx.globalAlpha = 0.35
        }

        // Tile body gradient
        const bodyGrad = ctx.createLinearGradient(tx, topY, tx, bottomY)
        if (isStartTile) {
          bodyGrad.addColorStop(0, theme.accentPrimary)
          bodyGrad.addColorStop(1, theme.accentSecondary)
        } else if (tile.state === 'missed') {
          bodyGrad.addColorStop(0, '#9f1239')
          bodyGrad.addColorStop(1, '#4c0519')
        } else {
          bodyGrad.addColorStop(0, theme.tileBodyTop)
          bodyGrad.addColorStop(1, theme.tileBodyBottom)
        }

        if (isStartTile || tile.state === 'holding' || tile.isChord) {
          ctx.shadowColor = isStartTile
            ? theme.accentPrimary
            : tile.state === 'holding'
              ? theme.holdFillTop
              : theme.accentSecondary
          ctx.shadowBlur = isStartTile ? 22 : tile.state === 'holding' ? 18 : 10
        }

        ctx.fillStyle = bodyGrad
        drawRoundedRect(ctx, tx, topY, tileW, tileH, 11)
        ctx.fill()

        // Hold tile progress fill & guide spine
        if (isHold) {
          // Center guide rail
          const railX = tx + tileW / 2
          ctx.strokeStyle = 'rgba(255,255,255,0.22)'
          ctx.lineWidth = 4
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(railX, topY + 20)
          ctx.lineTo(railX, bottomY - 26)
          ctx.stroke()

          // Top cap circle
          ctx.fillStyle = 'rgba(255,255,255,0.55)'
          ctx.beginPath()
          ctx.arc(railX, topY + 18, 5, 0, Math.PI * 2)
          ctx.fill()

          // Glowing liquid fill when held!
          if (tile.holdProgress > 0) {
            const fillH = tileH * tile.holdProgress
            const fillGrad = ctx.createLinearGradient(
              tx,
              bottomY - fillH,
              tx,
              bottomY
            )
            fillGrad.addColorStop(0, theme.holdFillTop)
            fillGrad.addColorStop(1, theme.holdFillBottom)
            ctx.fillStyle = fillGrad
            ctx.globalAlpha = tile.state === 'holding' ? 0.92 : 0.45
            drawRoundedRect(ctx, tx + 2, bottomY - fillH, tileW - 4, fillH, 9)
            ctx.fill()
            ctx.globalAlpha = 1
          }

          // Bottom hold anchor circle
          ctx.fillStyle =
            tile.state === 'holding' ? '#ffffff' : theme.accentPrimary
          ctx.beginPath()
          ctx.arc(railX, bottomY - 22, 9, 0, Math.PI * 2)
          ctx.fill()
        } else {
          // Crisp glossy piano-tile top sheen
          ctx.fillStyle = theme.tileSheen
          drawRoundedRect(ctx, tx + 4, topY + 4, tileW - 8, Math.min(20, tileH * 0.22), 7)
          ctx.fill()

          // Subtle center accent dot on chord tiles
          if (tile.isChord && !isStartTile) {
            ctx.fillStyle = theme.accentSecondary
            ctx.beginPath()
            ctx.arc(tx + tileW / 2, topY + tileH * 0.56, 4.5, 0, Math.PI * 2)
            ctx.fill()
          }
        }

        // Crisp rim border
        ctx.lineWidth = tile.isChord ? 2 : 1.5
        ctx.strokeStyle =
          tile.state === 'missed'
            ? '#fb7185'
            : tile.isChord
              ? theme.accentSecondary
              : theme.tileBorder
        drawRoundedRect(ctx, tx, topY, tileW, tileH, 11)
        ctx.stroke()

        // START label on very first tile of built-in song
        if (isStartTile) {
          ctx.shadowBlur = 0
          ctx.fillStyle = '#ffffff'
          ctx.font = '800 18px "Space Grotesk", sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText('START', tx + tileW / 2, topY + tileH * 0.45)
          ctx.font = '600 11px Inter, sans-serif'
          ctx.globalAlpha = 0.9
          ctx.fillText(
            st.isTouchDevice ? 'TAP TILE' : `PRESS ${LANE_LABELS[tile.lane]}`,
            tx + tileW / 2,
            topY + tileH * 0.69
          )
        }

        ctx.restore()
      }

      // 7. Particles
      for (const p of st.particles) {
        ctx.save()
        ctx.globalAlpha = Math.max(0, p.alpha)
        ctx.fillStyle = p.color
        ctx.shadowColor = p.color
        ctx.shadowBlur = 8
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
        ctx.fill()
        ctx.restore()
      }

      // 8. Floating Judgment Popups
      for (const pop of st.popups) {
        ctx.save()
        ctx.globalAlpha = Math.max(0, pop.alpha)
        ctx.translate(pop.x, pop.y)
        ctx.scale(pop.scale, pop.scale)
        ctx.font = '800 20px "Space Grotesk", sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.shadowColor = pop.color
        ctx.shadowBlur = 14
        ctx.fillStyle = pop.color
        ctx.fillText(pop.text, 0, 0)
        if (pop.subtext) {
          ctx.font = '700 13px "JetBrains Mono", monospace'
          ctx.fillStyle = theme.isLight ? '#0f172a' : '#f8fafc'
          ctx.fillText(pop.subtext, 0, 21)
        }
        ctx.restore()
      }

      // 9. Center Combo Counter watermark (when streak >= 5)
      if (st.combo >= 5 && st.started && !st.ended) {
        ctx.save()
        const comboY = H * 0.24
        const isFire = st.combo >= 25
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = `800 ${isFire ? 48 : 40}px "Space Grotesk", sans-serif`
        ctx.fillStyle = isFire
          ? '#fbbf24'
          : theme.isLight
            ? 'rgba(79, 70, 229, 0.82)'
            : 'rgba(255, 255, 255, 0.88)'
        ctx.shadowColor = isFire ? 'rgba(251, 191, 36, 0.55)' : theme.hitLineGlow
        ctx.shadowBlur = 18
        ctx.fillText(`${st.combo}`, W / 2, comboY)

        ctx.font = '700 11px "Space Grotesk", sans-serif'
        ctx.shadowBlur = 0
        ctx.fillStyle = theme.isLight
          ? 'rgba(15, 23, 42, 0.55)'
          : 'rgba(226, 232, 240, 0.65)'
        const multLabel =
          st.combo >= 60 ? '3x COMBO' : st.combo >= 30 ? '2x COMBO' : st.combo >= 12 ? '1.5x COMBO' : 'COMBO'
        ctx.fillText(multLabel, W / 2, comboY + 29)
        ctx.restore()
      }

      // 10. Bottom Keycap Hints (D F J K)
      if (settingsRef.current.showKeyHints) {
        const capY = hitY + Math.min(54, (H - hitY) * 0.48)
        for (let i = 0; i < 4; i++) {
          const cx = i * laneW + laneW / 2
          const pressed = st.lanePressed[i]
          ctx.save()
          ctx.fillStyle = pressed ? theme.accentPrimary : theme.keycapBg
          ctx.strokeStyle = pressed ? '#ffffff' : theme.laneDivider
          ctx.lineWidth = 1.5
          drawRoundedRect(ctx, cx - 19, capY - 17, 38, 34, 9)
          ctx.fill()
          ctx.stroke()

          ctx.fillStyle = pressed ? '#ffffff' : theme.keycapText
          ctx.font = '700 14px "JetBrains Mono", monospace'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(LANE_LABELS[i], cx, capY + 1)
          ctx.restore()
        }
      }

      ctx.restore()
    }

    rafId = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(rafId)
      ro.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      stopExternalAudio()
    }
  }, [
    applyMistake,
    finalizeGame,
    handleLaneDown,
    handleLaneUp,
    song,
    spawnBurst,
    spawnPopup,
    stopExternalAudio,
    updateStars,
  ])

  // Pointer (Multi-Touch + Mouse) Handlers
  const getPointerPosition = (
    clientX: number,
    clientY: number
  ): { lane: 0 | 1 | 2 | 3; y: number } => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect || rect.width <= 0) return { lane: 0, y: 0 }
    const relX = (clientX - rect.left) / rect.width
    const lane = Math.max(0, Math.min(3, Math.floor(relX * 4))) as 0 | 1 | 2 | 3
    const y = clientY - rect.top
    return { lane, y }
  }

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Ignore capture errors on synthetic/edge pointer events
    }
    const { lane, y } = getPointerPosition(e.clientX, e.clientY)
    stateRef.current?.activePointers.set(e.pointerId, lane)
    handleLaneDown(lane, y)
  }

  const onPointerUpOrCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = stateRef.current
    if (!st) return
    const lane = st.activePointers.get(e.pointerId)
    if (lane !== undefined) {
      st.activePointers.delete(e.pointerId)
      const stillHeld =
        Array.from(st.activePointers.values()).includes(lane) ||
        Array.from(st.activeKeys.values()).includes(lane)
      if (!stillHeld) {
        handleLaneUp(lane)
      }
    }
  }

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full max-w-[600px] mx-auto overflow-hidden shadow-[0_0_80px_rgba(56,189,248,0.16)] border-x border-white/10"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUpOrCancel}
        onPointerCancel={onPointerUpOrCancel}
        className="block h-full w-full game-touch-area no-select cursor-pointer"
      />

      {/* Sleek mini floating YouTube Player (keeps playback synced & compliant with YouTube embed rules) */}
      {song.source === 'youtube' && (
        <div className="fixed bottom-3 right-3 z-30 w-[148px] sm:w-[192px] overflow-hidden rounded-2xl border border-white/20 bg-slate-950/90 shadow-2xl">
          <div className="aspect-video w-full relative">
            <div ref={ytHostRef} className="h-full w-full" />
            {ytStatus === 'loading' && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/85 text-[11px] font-semibold text-slate-300">
                Loading YT...
              </div>
            )}
            {ytStatus === 'error' && (
              <div className="absolute inset-0 flex items-center justify-center bg-rose-950/90 p-2 text-center text-[10px] font-semibold text-rose-200">
                Embed blocked by owner
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
