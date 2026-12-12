import React from 'react'
import {
  Crown,
  Heart,
  Infinity as InfinityIcon,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Star,
  X,
} from 'lucide-react'
import type { LiveHudState } from '../game/MagicTilesCanvas'
import type { GameMode, SongItem } from '../types/game'

interface GameHUDProps {
  song: SongItem
  hud: LiveHudState
  mode: GameMode
  paused: boolean
  isLightTheme: boolean
  onTogglePause: () => void
  onRestart: () => void
  onExit: () => void
}

export const GameHUD: React.FC<GameHUDProps> = ({
  song,
  hud,
  mode,
  paused,
  isLightTheme,
  onTogglePause,
  onRestart,
  onExit,
}) => {
  const glassClass = isLightTheme
    ? 'bg-white/80 text-slate-900 border-slate-300/70'
    : 'bg-slate-950/65 text-white border-white/12'

  return (
    <>
      {/* Top Floating HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 mx-auto max-w-[520px] px-3 pt-3">
        <div
          className={`pointer-events-auto rounded-2xl border backdrop-blur-md px-3.5 py-2.5 shadow-xl ${glassClass}`}
        >
          <div className="flex items-center justify-between gap-2">
            {/* Left: Pause & Song Info */}
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                onClick={onTogglePause}
                title="Pause (Esc)"
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition active:scale-95 ${
                  isLightTheme
                    ? 'border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-800'
                    : 'border-white/15 bg-white/10 hover:bg-white/20 text-white'
                }`}
              >
                {paused ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
              </button>
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold leading-tight opacity-95">
                  {song.title}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] opacity-65">
                  <span>{hud.currentBpm} BPM</span>
                  <span>•</span>
                  <span className="capitalize">{song.difficulty}</span>
                </div>
              </div>
            </div>

            {/* Center: Live Score */}
            <div className="text-center shrink-0">
              <div className="font-display font-mono-num text-2xl font-extrabold tracking-tight leading-none">
                {hud.score.toLocaleString()}
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wider opacity-60 mt-0.5">
                {hud.accuracy.toFixed(0)}% ACC
              </div>
            </div>

            {/* Right: Lives / Mode */}
            <div className="flex items-center justify-end gap-1.5 shrink-0 min-w-[74px]">
              {mode === 'hearts' && (
                <div className="flex items-center gap-0.5">
                  {[0, 1, 2].map((idx) => (
                    <Heart
                      key={idx}
                      className={`h-4 w-4 transition-transform ${
                        idx < hud.lives
                          ? 'fill-rose-500 text-rose-500 scale-100'
                          : 'text-slate-500/40 scale-90'
                      }`}
                    />
                  ))}
                </div>
              )}
              {mode === 'classic' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-400/40 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                  <ShieldAlert className="h-3 w-3" />
                  1-MISS
                </span>
              )}
              {mode === 'chill' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  <InfinityIcon className="h-3 w-3" />
                  CHILL
                </span>
              )}
            </div>
          </div>

          {/* Progress & Star Bar */}
          <div className="mt-2.5 flex items-center gap-2.5">
            <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-slate-500/25">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-400 via-violet-400 to-fuchsia-400 transition-all duration-100"
                style={{ width: `${Math.round(hud.progress * 100)}%` }}
              />
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {[1, 2, 3].map((s) => (
                <Star
                  key={s}
                  className={`h-3.5 w-3.5 transition-all duration-300 ${
                    hud.stars >= s
                      ? 'fill-amber-400 text-amber-400 scale-110 drop-shadow-[0_0_6px_rgba(251,191,36,0.8)]'
                      : 'text-slate-500/40'
                  }`}
                />
              ))}
              {hud.crowns > 0 && (
                <Crown className="h-3.5 w-3.5 fill-amber-300 text-amber-300 ml-0.5" />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Pause Overlay */}
      {paused && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-4">
          <div className="w-full max-w-xs rounded-3xl border border-white/15 bg-slate-900/95 p-6 text-center shadow-2xl">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/20 text-violet-300 border border-violet-400/30">
              <Pause className="h-6 w-6" />
            </div>
            <h2 className="font-display text-2xl font-bold text-white">Paused</h2>
            <p className="mt-1 text-sm text-slate-400 truncate">{song.title}</p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={onTogglePause}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-violet-600 px-4 py-3 font-semibold text-white shadow-lg shadow-violet-500/25 transition hover:brightness-110 active:scale-[0.98]"
              >
                <Play className="h-4 w-4 fill-current" />
                Resume
              </button>
              <button
                onClick={onRestart}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 font-medium text-slate-200 transition hover:bg-white/10"
              >
                <RotateCcw className="h-4 w-4" />
                Restart Song
              </button>
              <button
                onClick={onExit}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-transparent px-4 py-2.5 font-medium text-slate-400 transition hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
                Back to Library
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
