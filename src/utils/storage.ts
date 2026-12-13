import type {
  AudioAnalysisSummary,
  ChartDifficultyChoice,
  Difficulty,
  GameSettings,
  GameStats,
  SongBestRecord,
} from '../types/game'

const SETTINGS_KEY = 'magic_tiles_settings_v1'
const RECORDS_KEY = 'magic_tiles_records_v1'
const YOUTUBE_SONGS_KEY = 'magic_tiles_youtube_v1'

export interface StoredYouTubeSong {
  id: string
  videoId: string
  title: string
  artist: string
  thumbnailUrl: string
  duration: number
  bpm: number
  beatOffset: number
  difficulty: Difficulty
  addedAt: number
}

export function loadYouTubeSongs(): StoredYouTubeSong[] {
  try {
    const raw = localStorage.getItem(YOUTUBE_SONGS_KEY)
    if (!raw) return []
    return JSON.parse(raw) as StoredYouTubeSong[]
  } catch {
    return []
  }
}

export function saveYouTubeSongs(songs: StoredYouTubeSong[]): void {
  try {
    localStorage.setItem(YOUTUBE_SONGS_KEY, JSON.stringify(songs))
  } catch {
    // ignore storage errors
  }
}

export const DEFAULT_SETTINGS: GameSettings = {
  theme: 'aurora',
  mode: 'hearts', // 3 Hearts by default so players enjoy songs, with instant toggle to Classic (1 Miss) or Chill
  audioOffsetMs: 0,
  mp3HitSound: true,
  showKeyHints: true,
  masterVolume: 0.85,
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY)
    if (!raw) return DEFAULT_SETTINGS
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // Ignore storage quota errors
  }
}

export function loadRecords(): Record<string, SongBestRecord> {
  try {
    const raw = localStorage.getItem(RECORDS_KEY)
    if (!raw) return {}
    return JSON.parse(raw) as Record<string, SongBestRecord>
  } catch {
    return {}
  }
}

export function saveSongResult(
  songId: string,
  stats: GameStats
): { records: Record<string, SongBestRecord>; isNewBest: boolean } {
  const records = loadRecords()
  const prev = records[songId]
  const isNewBest = !prev || stats.score > prev.bestScore

  records[songId] = {
    bestScore: Math.max(prev?.bestScore ?? 0, stats.score),
    bestStars: Math.max(prev?.bestStars ?? 0, stats.stars),
    bestCrowns: Math.max(prev?.bestCrowns ?? 0, stats.crowns),
    bestAccuracy: Math.max(prev?.bestAccuracy ?? 0, stats.accuracy),
    maxCombo: Math.max(prev?.maxCombo ?? 0, stats.maxCombo),
    plays: (prev?.plays ?? 0) + 1,
    lastPlayedAt: Date.now(),
  }

  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records))
  } catch {
    // ignore
  }

  return { records, isNewBest }
}

/* ============================================================================
 * IndexedDB Storage for BYO Uploaded MP3 Songs (persists across reloads!)
 * ============================================================================ */
const DB_NAME = 'magic_tiles_byo_db'
const STORE_NAME = 'songs'
const DB_VERSION = 1

export interface StoredUploadedSong {
  id: string
  title: string
  artist: string
  fileName: string
  fileSize: number
  uploadedAt: number
  selectedDifficulty: ChartDifficultyChoice
  analysis: AudioAnalysisSummary
  audioData: ArrayBuffer
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function saveUploadedSongToDb(
  entry: StoredUploadedSong
): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(entry)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Gracefully skip persistence in private mode / quota limits
  }
}

export async function loadUploadedSongsFromDb(): Promise<StoredUploadedSong[]> {
  try {
    const db = await openDb()
    return await new Promise<StoredUploadedSong[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).getAll()
      req.onsuccess = () => resolve((req.result as StoredUploadedSong[]) ?? [])
      req.onerror = () => reject(req.error)
    })
  } catch {
    return []
  }
}

export async function updateUploadedSongDifficultyInDb(
  id: string,
  selectedDifficulty: ChartDifficultyChoice
): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      const getReq = store.get(id)
      getReq.onsuccess = () => {
        const record = getReq.result as StoredUploadedSong | undefined
        if (record) {
          record.selectedDifficulty = selectedDifficulty
          store.put(record)
        }
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // ignore
  }
}

export async function deleteUploadedSongFromDb(id: string): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // ignore
  }
}
