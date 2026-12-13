import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_SONGS } from './audio/defaultSongs'
import { generateChartFromAnalysis } from './audio/mp3Analyzer'
import { soundEngine } from './audio/pianoSynth'
import { generateYouTubeChart } from './audio/youtubeEngine'
import { GameHUD } from './components/GameHUD'
import { ResultsModal } from './components/ResultsModal'
import { SettingsModal } from './components/SettingsModal'
import { SongLibrary } from './components/SongLibrary'
import { UploadAnalyzerModal } from './components/UploadAnalyzerModal'
import { YouTubeStudioModal } from './components/YouTubeStudioModal'
import {
  MagicTilesCanvas,
  type LiveHudState,
} from './game/MagicTilesCanvas'
import type {
  ChartDifficultyChoice,
  Difficulty,
  GameMode,
  GameSettings,
  GameStats,
  SongBestRecord,
  SongItem,
} from './types/game'
import {
  deleteUploadedSongFromDb,
  loadRecords,
  loadSettings,
  loadUploadedSongsFromDb,
  loadYouTubeSongs,
  saveSettings,
  saveSongResult,
  saveUploadedSongToDb,
  saveYouTubeSongs,
  updateUploadedSongDifficultyInDb,
  type StoredYouTubeSong,
} from './utils/storage'
import { THEMES } from './utils/themes'

const INITIAL_HUD: LiveHudState = {
  score: 0,
  combo: 0,
  maxCombo: 0,
  lives: 3,
  maxLives: 3,
  stars: 0,
  crowns: 0,
  progress: 0,
  accuracy: 100,
  started: false,
  speedMultiplier: 1,
  currentBpm: 120,
}

export function App() {
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings())
  const [records, setRecords] = useState<Record<string, SongBestRecord>>(() =>
    loadRecords()
  )
  const [uploadedSongs, setUploadedSongs] = useState<SongItem[]>([])
  const rawBuffersRef = useRef<Map<string, ArrayBuffer>>(new Map())

  const [activeSong, setActiveSong] = useState<SongItem | null>(null)
  const [runKey, setRunKey] = useState(0)
  const [paused, setPaused] = useState(false)
  const [hud, setHud] = useState<LiveHudState>(INITIAL_HUD)
  const [result, setResult] = useState<{
    stats: GameStats
    isNewBest: boolean
  } | null>(null)

  const [pendingUploadFile, setPendingUploadFile] = useState<File | null>(null)
  const [editingSong, setEditingSong] = useState<SongItem | null>(null)
  const [pendingYouTubeUrl, setPendingYouTubeUrl] = useState<string | null>(null)
  const [editingYouTubeSong, setEditingYouTubeSong] = useState<SongItem | null>(
    null
  )
  const [showSettings, setShowSettings] = useState(false)
  const [isDecodingSaved, setIsDecodingSaved] = useState(false)

  // Keep master volume synced with AudioContext
  useEffect(() => {
    soundEngine.setMasterVolume(settings.masterVolume)
    saveSettings(settings)
  }, [settings])

  // Load persisted BYO audio songs (IndexedDB) + YouTube songs (localStorage) on startup
  useEffect(() => {
    let cancelled = false
    const hydrate = async () => {
      const storedFiles = await loadUploadedSongsFromDb()
      const storedYt = loadYouTubeSongs()
      if (cancelled) return

      const hydratedFiles: SongItem[] = storedFiles.map((entry) => {
        rawBuffersRef.current.set(entry.id, entry.audioData)
        const chart = generateChartFromAnalysis(
          entry.analysis,
          entry.selectedDifficulty
        )
        return {
          id: entry.id,
          title: entry.title,
          artist: entry.artist,
          genre: `Auto ${entry.analysis.difficultyLabel}`,
          source: 'uploaded',
          bpm: entry.analysis.bpm,
          duration: entry.analysis.duration,
          difficulty: chart.difficulty,
          accentColor: '#38bdf8',
          gradient: 'from-cyan-500 via-violet-600 to-fuchsia-700',
          description: `Beat-synced chart (${chart.stats.totalNotes} tiles) dynamically generated from your audio.`,
          analysis: entry.analysis,
          selectedDifficulty: entry.selectedDifficulty,
          chart,
          fileName: entry.fileName,
          fileSize: entry.fileSize,
          uploadedAt: entry.uploadedAt,
        }
      })

      const hydratedYt: SongItem[] = storedYt.map((entry) => {
        const chart = generateYouTubeChart(
          entry.videoId,
          entry.duration,
          entry.bpm,
          entry.beatOffset,
          entry.difficulty
        )
        return {
          id: entry.id,
          title: entry.title,
          artist: entry.artist,
          genre: 'YouTube Music',
          source: 'youtube',
          bpm: entry.bpm,
          duration: entry.duration,
          difficulty: entry.difficulty,
          accentColor: '#f43f5e',
          gradient: 'from-rose-600 via-red-600 to-violet-700',
          description: `YouTube Music rhythm level synced at ${entry.bpm} BPM (${chart.stats.totalNotes} tiles).`,
          chart,
          youtubeVideoId: entry.videoId,
          youtubeBeatOffset: entry.beatOffset,
          thumbnailUrl: entry.thumbnailUrl,
          uploadedAt: entry.addedAt,
        }
      })

      const combined = [...hydratedYt, ...hydratedFiles].sort(
        (a, b) => (b.uploadedAt ?? 0) - (a.uploadedAt ?? 0)
      )
      setUploadedSongs(combined)
    }

    void hydrate()
    return () => {
      cancelled = true
    }
  }, [])

  const ensureDecodedAudio = useCallback(
    async (song: SongItem): Promise<SongItem> => {
      if (song.source !== 'uploaded' || song.audioBuffer) return song
      const raw = rawBuffersRef.current.get(song.id)
      if (!raw) return song

      setIsDecodingSaved(true)
      try {
        const ctx = await soundEngine.unlock()
        const decoded = await ctx.decodeAudioData(raw.slice(0))
        const updated: SongItem = { ...song, audioBuffer: decoded }
        setUploadedSongs((prev) =>
          prev.map((s) => (s.id === song.id ? updated : s))
        )
        return updated
      } finally {
        setIsDecodingSaved(false)
      }
    },
    []
  )

  const startSong = useCallback(
    async (song: SongItem) => {
      await soundEngine.unlock()
      const ready = await ensureDecodedAudio(song)
      setActiveSong(ready)
      setResult(null)
      setPaused(false)
      setRunKey((k) => k + 1)
    },
    [ensureDecodedAudio]
  )

  const handleSaveUploadedSong = useCallback(
    (
      song: SongItem,
      rawArrayBuffer: ArrayBuffer | null,
      playImmediately: boolean
    ) => {
      if (rawArrayBuffer) {
        rawBuffersRef.current.set(song.id, rawArrayBuffer)
        // Persist reasonably sized audio/video files (<= 20MB) in IndexedDB; larger phone videos stay smoothly in session memory
        if (song.analysis && rawArrayBuffer.byteLength <= 20 * 1024 * 1024) {
          void saveUploadedSongToDb({
            id: song.id,
            title: song.title,
            artist: song.artist,
            fileName: song.fileName ?? song.title,
            fileSize: song.fileSize ?? rawArrayBuffer.byteLength,
            uploadedAt: song.uploadedAt ?? Date.now(),
            selectedDifficulty: song.selectedDifficulty ?? 'auto',
            analysis: song.analysis,
            audioData: rawArrayBuffer,
          })
        }
      } else {
        void updateUploadedSongDifficultyInDb(
          song.id,
          song.selectedDifficulty ?? 'auto'
        )
      }

      setUploadedSongs((prev) => {
        const exists = prev.some((s) => s.id === song.id)
        if (exists) {
          return prev.map((s) => (s.id === song.id ? song : s))
        }
        return [song, ...prev]
      })

      setPendingUploadFile(null)
      setEditingSong(null)

      if (playImmediately) {
        void startSong(song)
      }
    },
    [startSong]
  )

  const persistYouTubeList = useCallback((songs: SongItem[]) => {
    const ytOnly: StoredYouTubeSong[] = songs
      .filter((s) => s.source === 'youtube' && s.youtubeVideoId)
      .map((s) => ({
        id: s.id,
        videoId: s.youtubeVideoId!,
        title: s.title,
        artist: s.artist,
        thumbnailUrl: s.thumbnailUrl ?? '',
        duration: s.duration,
        bpm: s.bpm,
        beatOffset: s.youtubeBeatOffset ?? 0,
        difficulty: s.difficulty,
        addedAt: s.uploadedAt ?? Date.now(),
      }))
    saveYouTubeSongs(ytOnly)
  }, [])

  const handleSaveYouTubeSong = useCallback(
    (song: SongItem, playImmediately: boolean) => {
      setUploadedSongs((prev) => {
        const exists = prev.some((s) => s.id === song.id)
        const next = exists
          ? prev.map((s) => (s.id === song.id ? song : s))
          : [song, ...prev]
        persistYouTubeList(next)
        return next
      })
      setPendingYouTubeUrl(null)
      setEditingYouTubeSong(null)

      if (playImmediately) {
        void startSong(song)
      }
    },
    [persistYouTubeList, startSong]
  )

  const handleEditUploadedSong = useCallback(
    async (song: SongItem) => {
      if (song.source === 'youtube') {
        setEditingYouTubeSong(song)
        return
      }
      const ready = await ensureDecodedAudio(song)
      setEditingSong(ready)
    },
    [ensureDecodedAudio]
  )

  const handleDeleteUploadedSong = useCallback(
    (songId: string) => {
      setUploadedSongs((prev) => {
        const next = prev.filter((s) => s.id !== songId)
        persistYouTubeList(next)
        return next
      })
      rawBuffersRef.current.delete(songId)
      void deleteUploadedSongFromDb(songId)
    },
    [persistYouTubeList]
  )

  const handleGameEnd = useCallback(
    (stats: GameStats) => {
      if (!activeSong) return
      const { records: nextRecords, isNewBest } = saveSongResult(
        activeSong.id,
        stats
      )
      setRecords(nextRecords)
      setResult({ stats, isNewBest })
    },
    [activeSong]
  )

  const handleChangeByoDifficulty = useCallback(
    (choice: ChartDifficultyChoice) => {
      if (!activeSong) return

      if (activeSong.source === 'youtube' && activeSong.youtubeVideoId) {
        const diff: Difficulty = choice === 'auto' ? 'normal' : choice
        const newChart = generateYouTubeChart(
          activeSong.youtubeVideoId,
          activeSong.duration,
          activeSong.bpm,
          activeSong.youtubeBeatOffset ?? 0,
          diff
        )
        const updated: SongItem = {
          ...activeSong,
          difficulty: diff,
          chart: newChart,
        }
        setUploadedSongs((prev) => {
          const next = prev.map((s) => (s.id === updated.id ? updated : s))
          persistYouTubeList(next)
          return next
        })
        setActiveSong(updated)
        setResult(null)
        setPaused(false)
        setRunKey((k) => k + 1)
        return
      }

      if (activeSong.source !== 'uploaded' || !activeSong.analysis) return
      const newChart = generateChartFromAnalysis(activeSong.analysis, choice)
      const updated: SongItem = {
        ...activeSong,
        selectedDifficulty: choice,
        difficulty: newChart.difficulty,
        chart: newChart,
      }
      setUploadedSongs((prev) =>
        prev.map((s) => (s.id === updated.id ? updated : s))
      )
      void updateUploadedSongDifficultyInDb(updated.id, choice)
      setActiveSong(updated)
      setResult(null)
      setPaused(false)
      setRunKey((k) => k + 1)
    },
    [activeSong, persistYouTubeList]
  )

  const handleQuickModeCycle = useCallback(() => {
    const order: GameMode[] = ['hearts', 'classic', 'chill']
    setSettings((prev) => {
      const next = order[(order.indexOf(prev.mode) + 1) % order.length]
      return { ...prev, mode: next }
    })
  }, [])

  const activeTheme = THEMES[settings.theme]

  return (
    <div className="h-full w-full">
      {!activeSong ? (
        <SongLibrary
          builtinSongs={DEFAULT_SONGS}
          uploadedSongs={uploadedSongs}
          records={records}
          settings={settings}
          onPlaySong={(song) => void startSong(song)}
          onUploadFile={(file) => setPendingUploadFile(file)}
          onOpenYouTubeUrl={(url) => setPendingYouTubeUrl(url)}
          onEditUploadedSong={(song) => void handleEditUploadedSong(song)}
          onDeleteUploadedSong={handleDeleteUploadedSong}
          onOpenSettings={() => setShowSettings(true)}
          onQuickModeCycle={handleQuickModeCycle}
        />
      ) : (
        <div
          className="relative h-screen w-screen overflow-hidden"
          style={{
            background: `radial-gradient(circle at 50% 0%, ${activeTheme.bgBottom}, #04060d 80%)`,
          }}
        >
          <GameHUD
            song={activeSong}
            hud={hud}
            mode={settings.mode}
            paused={paused}
            isLightTheme={activeTheme.isLight}
            onTogglePause={() => {
              if (!result) setPaused((p) => !p)
            }}
            onRestart={() => {
              setResult(null)
              setPaused(false)
              setRunKey((k) => k + 1)
            }}
            onExit={() => {
              setActiveSong(null)
              setResult(null)
              setPaused(false)
            }}
          />

          <MagicTilesCanvas
            key={`${activeSong.id}-${runKey}`}
            song={activeSong}
            settings={settings}
            paused={paused || Boolean(result)}
            onHudUpdate={setHud}
            onGameEnd={handleGameEnd}
            onTogglePause={() => {
              if (!result) setPaused((p) => !p)
            }}
          />

          {result && (
            <ResultsModal
              song={activeSong}
              stats={result.stats}
              isNewBest={result.isNewBest}
              onReplay={() => {
                setResult(null)
                setPaused(false)
                setRunKey((k) => k + 1)
              }}
              onChangeByoDifficulty={
                activeSong.source === 'uploaded' ||
                activeSong.source === 'youtube'
                  ? handleChangeByoDifficulty
                  : undefined
              }
              onBackToLibrary={() => {
                setActiveSong(null)
                setResult(null)
                setPaused(false)
              }}
            />
          )}
        </div>
      )}

      {/* BYO Upload / Level Adjuster Modal */}
      {(pendingUploadFile || editingSong) && (
        <UploadAnalyzerModal
          file={pendingUploadFile}
          existingSong={editingSong}
          onClose={() => {
            setPendingUploadFile(null)
            setEditingSong(null)
          }}
          onSaveAndPlay={handleSaveUploadedSong}
        />
      )}

      {/* YouTube / YouTube Music Studio Modal */}
      {(pendingYouTubeUrl !== null || editingYouTubeSong) && (
        <YouTubeStudioModal
          initialUrl={pendingYouTubeUrl ?? ''}
          existingSong={editingYouTubeSong}
          onClose={() => {
            setPendingYouTubeUrl(null)
            setEditingYouTubeSong(null)
          }}
          onSaveAndPlay={handleSaveYouTubeSong}
        />
      )}

      {/* Settings Modal */}
      {showSettings && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Brief overlay while decoding cached IndexedDB audio */}
      {isDecodingSaved && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm">
          <div className="rounded-2xl border border-white/15 bg-slate-900 px-6 py-4 text-sm font-semibold text-white shadow-xl">
            Loading your audio track...
          </div>
        </div>
      )}
    </div>
  )
}

export default App
