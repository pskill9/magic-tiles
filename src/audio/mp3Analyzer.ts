import type {
  AudioAnalysisSummary,
  ChartDifficultyChoice,
  DetectedOnset,
  Difficulty,
  GeneratedChart,
  TileNote,
} from '../types/game'
import { soundEngine } from './pianoSynth'

/**
 * In-place Radix-2 Cooley-Tukey FFT
 */
function fftRadix2(re: Float32Array, im: Float32Array): void {
  const n = re.length
  // Bit reversal permutation
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) {
      j ^= bit
    }
    j ^= bit
    if (i < j) {
      const tr = re[i]
      re[i] = re[j]
      re[j] = tr
      const ti = im[i]
      im[i] = im[j]
      im[j] = ti
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len
    const wlenRe = Math.cos(ang)
    const wlenIm = Math.sin(ang)
    for (let i = 0; i < n; i += len) {
      let wRe = 1
      let wIm = 0
      const half = len >> 1
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j]
        const uIm = im[i + j]
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe
        re[i + j] = uRe + vRe
        im[i + j] = uIm + vIm
        re[i + j + half] = uRe - vRe
        im[i + j + half] = uIm - vIm
        const nextWRe = wRe * wlenRe - wIm * wlenIm
        wIm = wRe * wlenIm + wIm * wlenRe
        wRe = nextWRe
      }
    }
  }
}

export interface AnalyzeProgress {
  stage: 'decoding' | 'spectral' | 'beats' | 'charting'
  percent: number
  message: string
}

const VIDEO_EXT_RE = /\.(mp4|mov|m4v|webm|mkv|3gp|avi|ogv)$/i

export function isVideoFile(file: File): boolean {
  return file.type.startsWith('video/') || VIDEO_EXT_RE.test(file.name)
}

/**
 * Decodes an uploaded audio OR video file (MP3, WAV, OGG, M4A, FLAC, MP4, MOV, WebM)
 * by extracting its audio track in-browser and running spectral-flux onset detection,
 * BPM estimation, pitch centroid contour extraction, and adaptive difficulty classification.
 */
export async function analyzeAudioFile(
  file: File,
  onProgress?: (progress: AnalyzeProgress) => void
): Promise<{
  audioBuffer: AudioBuffer
  analysis: AudioAnalysisSummary
  mediaKind: 'audio' | 'video'
}> {
  const mediaKind: 'audio' | 'video' = isVideoFile(file) ? 'video' : 'audio'

  onProgress?.({
    stage: 'decoding',
    percent: 10,
    message:
      mediaKind === 'video'
        ? `Extracting audio track from video (${file.name})...`
        : `Decoding ${file.name}...`,
  })

  const arrayBuffer = await file.arrayBuffer()
  const ctx = soundEngine.getContext()

  let audioBuffer: AudioBuffer
  try {
    audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0))
  } catch (err) {
    if (mediaKind === 'video') {
      throw new Error(
        'Could not extract an audio track from this video format. Try an MP4/MOV/WebM video with sound, or an MP3/M4A audio file.'
      )
    }
    throw err
  }

  if (audioBuffer.numberOfChannels === 0 || audioBuffer.duration < 1.5) {
    throw new Error(
      mediaKind === 'video'
        ? 'This video has no usable audio track (or is under 1.5 seconds).'
        : 'This audio file is too short to generate a level.'
    )
  }

  // Verify the extracted audio isn't completely silent (e.g. muted phone screen recording)
  const ch0 = audioBuffer.getChannelData(0)
  let peak = 0
  const checkStep = Math.max(1, Math.floor(ch0.length / 25000))
  for (let i = 0; i < ch0.length; i += checkStep) {
    const abs = Math.abs(ch0[i])
    if (abs > peak) peak = abs
  }
  if (peak < 0.0008) {
    throw new Error(
      mediaKind === 'video'
        ? 'This video appears to be muted / silent — no music was detected in its audio track.'
        : 'This audio file appears to be silent.'
    )
  }

  onProgress?.({
    stage: 'spectral',
    percent: 30,
    message:
      mediaKind === 'video'
        ? 'Audio extracted! Analyzing video music beats & energy...'
        : 'Analyzing frequency spectrum & beats...',
  })

  const analysis = await analyzeAudioBuffer(audioBuffer, onProgress)
  return { audioBuffer, analysis, mediaKind }
}

export async function analyzeAudioBuffer(
  audioBuffer: AudioBuffer,
  onProgress?: (progress: AnalyzeProgress) => void
): Promise<AudioAnalysisSummary> {
  const sampleRate = audioBuffer.sampleRate
  const duration = audioBuffer.duration
  const length = audioBuffer.length

  // Downmix to mono
  const mono = new Float32Array(length)
  const channels = audioBuffer.numberOfChannels
  for (let ch = 0; ch < channels; ch++) {
    const chData = audioBuffer.getChannelData(ch)
    const scale = 1 / channels
    for (let i = 0; i < length; i++) {
      mono[i] += chData[i] * scale
    }
  }

  // Build 96-bin visual waveform
  const NUM_BARS = 96
  const waveformBars = new Array<number>(NUM_BARS).fill(0)
  const samplesPerBar = Math.max(1, Math.floor(length / NUM_BARS))
  let maxBar = 0.0001
  for (let b = 0; b < NUM_BARS; b++) {
    const start = b * samplesPerBar
    const end = Math.min(length, start + samplesPerBar)
    let sumSq = 0
    const step = Math.max(1, Math.floor((end - start) / 600))
    let count = 0
    for (let i = start; i < end; i += step) {
      const s = mono[i]
      sumSq += s * s
      count++
    }
    const rms = Math.sqrt(sumSq / Math.max(1, count))
    waveformBars[b] = rms
    if (rms > maxBar) maxBar = rms
  }
  for (let b = 0; b < NUM_BARS; b++) {
    waveformBars[b] = Math.min(1, waveformBars[b] / maxBar)
  }

  // Spectral flux parameters
  const fftSize = 1024
  const hopSize = 1024 // ~23.2ms @ 44.1kHz — fast and accurate for music onsets
  const numFrames = Math.max(1, Math.floor((length - fftSize) / hopSize))
  const frameTime = hopSize / sampleRate

  // Precompute Hann window
  const hann = new Float32Array(fftSize)
  for (let i = 0; i < fftSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)))
  }

  const halfBins = fftSize / 2
  const freqPerBin = sampleRate / fftSize
  const bassEnd = Math.min(halfBins - 1, Math.round(250 / freqPerBin))
  const midEnd = Math.min(halfBins - 1, Math.round(2400 / freqPerBin))
  const highEnd = Math.min(halfBins - 1, Math.round(8500 / freqPerBin))

  const re = new Float32Array(fftSize)
  const im = new Float32Array(fftSize)
  const prevMag = new Float32Array(halfBins)

  const flux = new Float32Array(numFrames)
  const bassFlux = new Float32Array(numFrames)
  const rmsArr = new Float32Array(numFrames)
  const centroidArr = new Float32Array(numFrames)

  const chunkSize = 1400
  for (let frame = 0; frame < numFrames; frame++) {
    const offset = frame * hopSize
    let sumSq = 0
    for (let i = 0; i < fftSize; i++) {
      const sample = mono[offset + i] ?? 0
      sumSq += sample * sample
      re[i] = sample * hann[i]
      im[i] = 0
    }
    rmsArr[frame] = Math.sqrt(sumSq / fftSize)

    fftRadix2(re, im)

    let weightedFlux = 0
    let bFlux = 0
    let magSum = 0
    let freqWeightedSum = 0

    for (let bin = 1; bin < highEnd; bin++) {
      const mag = Math.sqrt(re[bin] * re[bin] + im[bin] * im[bin])
      // Log-compressed magnitude makes soft melodies and loud drums both clear
      const logMag = Math.log1p(mag * 10)
      const diff = logMag - prevMag[bin]
      prevMag[bin] = logMag

      if (diff > 0) {
        if (bin <= bassEnd) {
          weightedFlux += diff * 1.4
          bFlux += diff
        } else if (bin <= midEnd) {
          weightedFlux += diff * 1.15
        } else {
          weightedFlux += diff * 0.65
        }
      }

      if (bin >= 2 && bin <= highEnd) {
        magSum += mag
        freqWeightedSum += mag * bin * freqPerBin
      }
    }

    flux[frame] = weightedFlux
    bassFlux[frame] = bFlux
    centroidArr[frame] = magSum > 1e-5 ? freqWeightedSum / magSum : 600

    if (frame > 0 && frame % chunkSize === 0) {
      const pct = 30 + Math.round((frame / numFrames) * 45)
      onProgress?.({
        stage: 'spectral',
        percent: pct,
        message: 'Extracting beats & pitch contour...',
      })
      await new Promise((r) => setTimeout(r, 0))
    }
  }

  onProgress?.({
    stage: 'beats',
    percent: 80,
    message: 'Detecting BPM, energy curve & adaptive difficulty...',
  })
  await new Promise((r) => setTimeout(r, 0))

  // Normalize RMS for local energy curve
  let maxRms = 0.0001
  let meanRms = 0
  for (let i = 0; i < numFrames; i++) {
    if (rmsArr[i] > maxRms) maxRms = rmsArr[i]
    meanRms += rmsArr[i]
  }
  meanRms /= numFrames

  // Compute smoothed local energy (1.5s window)
  const smoothWin = Math.max(3, Math.round(1.5 / frameTime))
  const localEnergy = new Float32Array(numFrames)
  let rolling = 0
  for (let i = 0; i < numFrames; i++) {
    rolling += rmsArr[i]
    if (i >= smoothWin) rolling -= rmsArr[i - smoothWin]
    const denom = Math.min(i + 1, smoothWin)
    localEnergy[i] = Math.min(1, rolling / denom / (maxRms * 0.72 + 1e-6))
  }

  // 96-bin energy curve + peak timestamp
  const energyCurve = new Array<number>(NUM_BARS).fill(0)
  let peakBar = 0
  let peakVal = 0
  for (let b = 0; b < NUM_BARS; b++) {
    const start = Math.floor((b / NUM_BARS) * numFrames)
    const end = Math.max(start + 1, Math.floor(((b + 1) / NUM_BARS) * numFrames))
    let sum = 0
    for (let i = start; i < end; i++) sum += localEnergy[i]
    const val = Math.min(1, sum / (end - start))
    energyCurve[b] = val
    if (val > peakVal) {
      peakVal = val
      peakBar = b
    }
  }
  const peakTimestamp = (peakBar / NUM_BARS) * duration

  // Estimate BPM via autocorrelation of flux envelope
  const bpm = estimateBpm(flux, frameTime)

  // Adaptive peak picking for onsets
  const halfWin = Math.max(4, Math.round(0.28 / frameTime))
  const rawOnsets: Array<{
    frame: number
    time: number
    fluxVal: number
    centroid: number
    energy: number
    isBass: boolean
  }> = []

  // Global noise floor to avoid picking silence/hiss
  const silenceFloor = maxRms * 0.045

  for (let i = 2; i < numFrames - 2; i++) {
    const val = flux[i]
    if (val <= 0 || rmsArr[i] < silenceFloor) continue

    // Local peak check
    if (val < flux[i - 1] || val < flux[i + 1]) continue

    const wStart = Math.max(0, i - halfWin)
    const wEnd = Math.min(numFrames - 1, i + halfWin)
    let sum = 0
    let count = 0
    for (let j = wStart; j <= wEnd; j++) {
      sum += flux[j]
      count++
    }
    const localMean = sum / Math.max(1, count)

    // Must clearly exceed local average
    if (val > localMean * 1.42 + 0.15) {
      rawOnsets.push({
        frame: i,
        time: i * frameTime,
        fluxVal: val,
        centroid: centroidArr[i],
        energy: localEnergy[i],
        isBass: bassFlux[i] > val * 0.38,
      })
    }
  }

  // Normalize onset strengths & spectral centroids (using 10th-90th percentile for clean 0..1 mapping)
  const fluxVals = rawOnsets.map((o) => o.fluxVal).sort((a, b) => a - b)
  const p92Flux = fluxVals[Math.floor(fluxVals.length * 0.92)] || 1

  const centroids = rawOnsets.map((o) => o.centroid).sort((a, b) => a - b)
  const cLow = centroids[Math.floor(centroids.length * 0.12)] ?? 350
  const cHigh = centroids[Math.floor(centroids.length * 0.88)] ?? 2800
  const cSpan = Math.max(250, cHigh - cLow)

  const onsets: DetectedOnset[] = []
  for (let idx = 0; idx < rawOnsets.length; idx++) {
    const o = rawOnsets[idx]
    const nextTime =
      idx + 1 < rawOnsets.length ? rawOnsets[idx + 1].time : duration
    const gapToNext = nextTime - o.time

    // Check if audio sustains after this onset for potential Hold Tile
    let sustainedDuration = 0
    if (gapToNext >= 0.42) {
      const startRms = rmsArr[o.frame]
      let sustainFrames = 0
      const maxCheckFrames = Math.min(
        numFrames - o.frame - 1,
        Math.floor(Math.min(1.6, gapToNext - 0.14) / frameTime)
      )
      for (let k = 1; k <= maxCheckFrames; k++) {
        if (rmsArr[o.frame + k] >= startRms * 0.52) {
          sustainFrames = k
        } else {
          break
        }
      }
      const durSec = sustainFrames * frameTime
      if (durSec >= 0.34) {
        sustainedDuration = Math.min(1.45, durSec)
      }
    }

    onsets.push({
      time: o.time,
      strength: Math.min(1, o.fluxVal / p92Flux),
      centroid: Math.max(0, Math.min(1, (o.centroid - cLow) / cSpan)),
      sustainedDuration,
      localEnergy: o.energy,
      isBassHeavy: o.isBass,
    })
  }

  // Filter out very weak trailing/intro duplicates when calculating active density
  const strongOnsets = onsets.filter((o) => o.strength >= 0.28)
  const activeDuration = Math.max(10, duration)
  const onsetDensity = strongOnsets.length / activeDuration

  // Overall energy score (0..1)
  const energyScore = Math.max(
    0.1,
    Math.min(1, (meanRms / (maxRms + 1e-6)) * 1.65)
  )

  // Compute recommended difficulty directly from the song's natural tempo, density & energy!
  const tempoFactor = Math.max(0, Math.min(1, (bpm - 72) / 96)) // 72..168 BPM -> 0..1
  const densityFactor = Math.max(0, Math.min(1, (onsetDensity - 0.8) / 4.2))
  const intensityIndex =
    tempoFactor * 0.42 + densityFactor * 0.38 + energyScore * 0.2

  let recommendedDifficulty: Difficulty
  let difficultyLabel: string
  if (intensityIndex < 0.33) {
    recommendedDifficulty = 'easy'
    difficultyLabel = 'Chill & Melodic'
  } else if (intensityIndex < 0.54) {
    recommendedDifficulty = 'normal'
    difficultyLabel = 'Groovy & Balanced'
  } else if (intensityIndex < 0.74) {
    recommendedDifficulty = 'hard'
    difficultyLabel = 'High Energy'
  } else {
    recommendedDifficulty = 'expert'
    difficultyLabel = 'Turbo Intensity'
  }

  onProgress?.({
    stage: 'charting',
    percent: 100,
    message: 'Level ready!',
  })

  return {
    bpm,
    duration,
    energyScore,
    onsetDensity,
    recommendedDifficulty,
    difficultyLabel,
    waveformBars,
    energyCurve,
    peakTimestamp,
    onsets,
  }
}

function estimateBpm(flux: Float32Array, frameTime: number): number {
  const n = flux.length
  // Analyze up to middle 60 seconds for stable tempo estimation
  const maxFrames = Math.min(n, Math.floor(60 / frameTime))
  const startFrame = n > maxFrames ? Math.floor((n - maxFrames) / 2) : 0
  const endFrame = startFrame + maxFrames

  // Normalize slice
  let mean = 0
  for (let i = startFrame; i < endFrame; i++) mean += flux[i]
  mean /= Math.max(1, maxFrames)

  const minBpm = 68
  const maxBpm = 180
  let bestBpm = 120
  let bestScore = -1

  for (let candidateBpm = minBpm; candidateBpm <= maxBpm; candidateBpm++) {
    const lag = Math.round(60 / candidateBpm / frameTime)
    if (lag < 2 || lag >= maxFrames / 2) continue

    let corr = 0
    const limit = endFrame - lag
    for (let i = startFrame; i < limit; i++) {
      corr += (flux[i] - mean) * (flux[i + lag] - mean)
    }
    // Check double-lag harmonic reinforcement
    const lag2 = lag * 2
    if (lag2 < maxFrames / 2) {
      let corr2 = 0
      const limit2 = endFrame - lag2
      for (let i = startFrame; i < limit2; i++) {
        corr2 += (flux[i] - mean) * (flux[i + lag2] - mean)
      }
      corr += corr2 * 0.45
    }

    // Gentle perceptual prior favoring 92–146 BPM
    const distFromCenter = Math.abs(candidateBpm - 120) / 55
    const prior = Math.exp(-0.5 * distFromCenter * distFromCenter * 0.7)
    const score = corr * prior

    if (score > bestScore) {
      bestScore = score
      bestBpm = candidateBpm
    }
  }

  return Math.round(bestBpm)
}

/**
 * Generates a playable, musically expressive 4-lane Magic Tiles chart from
 * the analyzed audio. Supports `'auto'` (scales dynamically to the song's
 * tempo & energy) as well as explicit difficulty presets.
 */
export function generateChartFromAnalysis(
  analysis: AudioAnalysisSummary,
  choice: ChartDifficultyChoice = 'auto'
): GeneratedChart {
  const targetDiff: Difficulty =
    choice === 'auto' ? analysis.recommendedDifficulty : choice

  const beatSec = 60 / Math.max(65, Math.min(185, analysis.bpm))

  // Tuning parameters per difficulty level
  const config: Record<
    Difficulty,
    {
      minGapFactor: number // fraction of beat
      minGapFloor: number // absolute seconds floor
      strengthThreshold: number
      chordThreshold: number // 0..1 strength+energy needed for double tiles
      chordCooldown: number
      holdChance: number
      baseSpeed: number
    }
  > = {
    easy: {
      minGapFactor: 0.72,
      minGapFloor: 0.32,
      strengthThreshold: 0.36,
      chordThreshold: 99, // no double tiles on Easy
      chordCooldown: 99,
      holdChance: 0.55,
      baseSpeed: 390,
    },
    normal: {
      minGapFactor: 0.48,
      minGapFloor: 0.21,
      strengthThreshold: 0.26,
      chordThreshold: 0.9, // occasional chorus drops
      chordCooldown: 2.2,
      holdChance: 0.45,
      baseSpeed: 475,
    },
    hard: {
      minGapFactor: 0.34,
      minGapFloor: 0.145,
      strengthThreshold: 0.18,
      chordThreshold: 0.78,
      chordCooldown: 1.35,
      holdChance: 0.35,
      baseSpeed: 565,
    },
    expert: {
      minGapFactor: 0.24,
      minGapFloor: 0.105,
      strengthThreshold: 0.12,
      chordThreshold: 0.68,
      chordCooldown: 0.85,
      holdChance: 0.28,
      baseSpeed: 650,
    },
  }

  const cfg = config[targetDiff]

  // Adapt scroll speed smoothly to the song's actual BPM too!
  const bpmScale = Math.max(0.84, Math.min(1.22, analysis.bpm / 120))
  const scrollSpeed = Math.round(cfg.baseSpeed * bpmScale)

  // Step 1: Select musically meaningful onsets with dynamic verse/chorus spacing
  const selected: DetectedOnset[] = []
  let lastTime = -10

  for (const onset of analysis.onsets) {
    // Skip tiny glitch ticks in first 0.25s or last 0.4s
    if (onset.time < 0.25 || onset.time > analysis.duration - 0.4) continue

    // Dynamic energy modulation: quiet verses breathe more, energetic choruses pack tighter!
    const energyMod = 1.24 - onset.localEnergy * 0.38 // 1.24 (quiet) -> 0.86 (chorus)
    const minGap = Math.max(
      cfg.minGapFloor,
      beatSec * cfg.minGapFactor * energyMod
    )

    const dynamicThresh = Math.max(
      0.08,
      cfg.strengthThreshold * (1.15 - onset.localEnergy * 0.32)
    )

    if (onset.strength < dynamicThresh) continue

    const dt = onset.time - lastTime
    if (dt < minGap) {
      // If this onset is significantly stronger and very close to the previous one, swap it in
      if (
        selected.length > 0 &&
        dt < 0.08 &&
        onset.strength > selected[selected.length - 1].strength * 1.25
      ) {
        selected[selected.length - 1] = onset
        lastTime = onset.time
      }
      continue
    }

    selected.push(onset)
    lastTime = onset.time
  }

  // Fallback if an ambient/quiet track produced too few notes: synthesize beat-grid tiles
  if (selected.length < Math.max(12, Math.floor(analysis.duration / 4))) {
    const step = targetDiff === 'easy' ? beatSec : beatSec * 0.5
    selected.length = 0
    for (let t = 0.8; t < analysis.duration - 1.0; t += step) {
      const idx = Math.min(
        analysis.energyCurve.length - 1,
        Math.floor((t / Math.max(1, analysis.duration)) * analysis.energyCurve.length)
      )
      const en = analysis.energyCurve[idx] ?? 0.5
      if (en < 0.08) continue
      selected.push({
        time: t,
        strength: 0.5 + en * 0.4,
        centroid: (Math.sin(t * 1.7) + 1) * 0.5,
        sustainedDuration: 0,
        localEnergy: en,
        isBassHeavy: Math.floor(t / beatSec) % 2 === 0,
      })
    }
  }

  // Step 2: Map selected onsets into expressive 4-lane choreography
  const notes: TileNote[] = []
  let nextId = 1
  let chordGroupId = 1
  let prevLane: 0 | 1 | 2 | 3 = 1
  let prevCentroid = 0.5
  let lastChordTime = -10
  let holdCount = 0
  let chordPairCount = 0
  let sameLaneStreak = 0

  for (let i = 0; i < selected.length; i++) {
    const o = selected[i]
    const nextOnset = selected[i + 1]
    const gapToNext = nextOnset ? nextOnset.time - o.time : 2.0

    // Pitch-contour lane selection
    let lane = Math.max(0, Math.min(3, Math.floor(o.centroid * 3.99))) as
      | 0
      | 1
      | 2
      | 3

    const centroidDelta = o.centroid - prevCentroid
    if (lane === prevLane) {
      if (Math.abs(centroidDelta) > 0.06) {
        // Pitch moved -> shift lane in pitch direction
        if (centroidDelta > 0 && prevLane < 3) {
          lane = (prevLane + 1) as 0 | 1 | 2 | 3
        } else if (centroidDelta < 0 && prevLane > 0) {
          lane = (prevLane - 1) as 0 | 1 | 2 | 3
        } else {
          lane = (prevLane === 3 ? 2 : 1) as 0 | 1 | 2 | 3
        }
        sameLaneStreak = 0
      } else {
        // Avoid tedious same-lane hammering
        sameLaneStreak++
        if (sameLaneStreak >= 1) {
          const candidates = ([0, 1, 2, 3] as const).filter((l) => l !== prevLane)
          // Pick an ergonomic neighboring lane
          candidates.sort(
            (a, b) => Math.abs(a - prevLane) - Math.abs(b - prevLane)
          )
          lane = candidates[i % Math.min(2, candidates.length)]
          sameLaneStreak = 0
        }
      }
    } else {
      sameLaneStreak = 0
    }

    // Decide if this becomes a Hold Tile (clamp cleanly so it ends before next note!)
    let holdDuration = 0
    if (
      o.sustainedDuration >= 0.34 &&
      gapToNext >= 0.48 &&
      ((i * 37) % 100) / 100 < cfg.holdChance
    ) {
      holdDuration = Math.min(o.sustainedDuration, gapToNext - 0.14, 1.35)
      if (holdDuration < 0.3) holdDuration = 0
    }

    // Decide if high-energy chorus peak spawns a clean 2-lane chord tile!
    const combinedIntensity = o.strength * 0.55 + o.localEnergy * 0.45
    const canChord =
      holdDuration === 0 &&
      gapToNext >= 0.22 &&
      combinedIntensity >= cfg.chordThreshold &&
      o.time - lastChordTime >= cfg.chordCooldown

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
        time: o.time,
        duration: 0,
        isChord: true,
        chordGroupId: gId,
        energy: o.localEnergy,
      })
      notes.push({
        id: nextId++,
        lane: lB,
        time: o.time,
        duration: 0,
        isChord: true,
        chordGroupId: gId,
        energy: o.localEnergy,
      })
      chordPairCount++
      lastChordTime = o.time
      prevLane = lB
    } else {
      notes.push({
        id: nextId++,
        lane,
        time: o.time,
        duration: holdDuration,
        energy: o.localEnergy,
      })
      if (holdDuration > 0) holdCount++
      prevLane = lane
    }

    prevCentroid = o.centroid
  }

  notes.sort((a, b) => a.time - b.time || a.lane - b.lane)

  return {
    notes,
    scrollSpeed,
    difficulty: targetDiff,
    bpm: analysis.bpm,
    duration: analysis.duration,
    stats: {
      totalNotes: notes.length,
      holdNotes: holdCount,
      chordPairs: chordPairCount,
      notesPerSecond: Number(
        (notes.length / Math.max(1, analysis.duration)).toFixed(2)
      ),
    },
  }
}
