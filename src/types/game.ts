export type Difficulty = 'easy' | 'normal' | 'hard' | 'expert'
export type ChartDifficultyChoice = 'auto' | Difficulty

export type GameMode = 'classic' | 'hearts' | 'chill'

export type ThemeId = 'midnight' | 'aurora' | 'ivory' | 'sunset'

export type InstrumentVoice = 'piano' | 'epiano' | 'synth' | 'musicbox'

export type JudgmentType = 'PERFECT' | 'GREAT' | 'GOOD' | 'MISS'

export interface AccompanimentNote {
  time: number // seconds from song start
  midi: number
  duration: number
  velocity?: number
  voice?: 'bass' | 'pad' | 'kick' | 'snare' | 'hat' | 'piano'
}

export interface TileNote {
  id: number
  lane: 0 | 1 | 2 | 3
  time: number // target hit time in seconds
  duration: number // 0 = tap tile, > 0 = hold tile in seconds
  midi?: number // for built-in synth songs (played on hit)
  velocity?: number
  isChord?: boolean // true if simultaneous with another tile
  chordGroupId?: number
  energy?: number // 0..1 normalized musical intensity at this tile
}

export interface AudioAnalysisSummary {
  bpm: number
  duration: number
  energyScore: number // 0..1 overall energy
  onsetDensity: number // raw detected onsets per second
  recommendedDifficulty: Difficulty
  difficultyLabel: string
  waveformBars: number[] // 96 normalized amplitude bars (0..1)
  energyCurve: number[] // 96 normalized intensity bars (0..1)
  peakTimestamp: number // seconds of highest energy drop
  onsets: DetectedOnset[]
}

export interface DetectedOnset {
  time: number
  strength: number // 0..1
  centroid: number // normalized 0..1 (low pitch -> high pitch)
  sustainedDuration: number // 0 or seconds of sustained energy
  localEnergy: number // 0..1
  isBassHeavy: boolean
}

export interface GeneratedChart {
  notes: TileNote[]
  scrollSpeed: number // pixels per second at reference height (800px)
  difficulty: Difficulty
  bpm: number
  duration: number
  stats: {
    totalNotes: number
    holdNotes: number
    chordPairs: number
    notesPerSecond: number
  }
}

export interface SongItem {
  id: string
  title: string
  artist: string
  genre: string
  source: 'builtin' | 'uploaded' | 'youtube'
  bpm: number
  duration: number
  difficulty: Difficulty
  voice?: InstrumentVoice
  accentColor: string
  gradient: string
  description: string
  // For built-in songs:
  builtinNotes?: TileNote[]
  accompaniment?: AccompanimentNote[]
  baseScrollSpeed?: number
  // For uploaded MP3 / Video songs:
  audioBuffer?: AudioBuffer
  analysis?: AudioAnalysisSummary
  selectedDifficulty?: ChartDifficultyChoice
  chart?: GeneratedChart
  fileName?: string
  fileSize?: number
  mediaKind?: 'audio' | 'video'
  uploadedAt?: number
  // For YouTube / YouTube Music songs:
  youtubeVideoId?: string
  youtubeBeatOffset?: number
  thumbnailUrl?: string
}

export interface GameStats {
  score: number
  combo: number
  maxCombo: number
  perfect: number
  great: number
  good: number
  miss: number
  totalNotes: number
  hitNotes: number
  accuracy: number // 0..100
  stars: number // 0..3
  crowns: number // 0..3
  completed: boolean
  failed: boolean
  failReason?: string
  peakSpeedMultiplier: number
}

export interface SongBestRecord {
  bestScore: number
  bestStars: number
  bestCrowns: number
  bestAccuracy: number
  maxCombo: number
  plays: number
  lastPlayedAt: number
}

export interface GameSettings {
  theme: ThemeId
  mode: GameMode
  audioOffsetMs: number // -150 to +150
  mp3HitSound: boolean
  showKeyHints: boolean
  masterVolume: number // 0..1
}

export interface ThemeConfig {
  id: ThemeId
  name: string
  tagline: string
  bgTop: string
  bgBottom: string
  laneEven: string
  laneOdd: string
  laneDivider: string
  hitLineGlow: string
  hitLineColor: string
  tileBodyTop: string
  tileBodyBottom: string
  tileBorder: string
  tileSheen: string
  holdFillTop: string
  holdFillBottom: string
  accentPrimary: string
  accentSecondary: string
  keycapBg: string
  keycapText: string
  isLight: boolean
}
