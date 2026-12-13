import React from 'react'
import {
  Crown,
  Flame,
  Home,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trophy,
} from 'lucide-react'
import type {
  ChartDifficultyChoice,
  GameStats,
  SongItem,
} from '../types/game'

interface ResultsModalProps {
  song: SongItem
  stats: GameStats
  isNewBest: boolean
  onReplay: () => void
  onChangeByoDifficulty?: (choice: ChartDifficultyChoice) => void
  onBackToLibrary: () => void
}

const BYO_DIFFS: Array<{ id: ChartDifficultyChoice; label: string }> = [
  { id: 'auto', label: 'Auto' },
  { id: 'easy', label: 'Easy' },
  { id: 'normal', label: 'Normal' },
  { id: 'hard', label: 'Hard' },
  { id: 'expert', label: 'Expert' },
]

export const ResultsModal: React.FC<ResultsModalProps> = ({
  song,
  stats,
  isNewBest,
  onReplay,
  onChangeByoDifficulty,
  onBackToLibrary,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4">
      <div className="w-full max-w-md rounded-3xl border border-white/15 bg-slate-900/95 p-6 text-center shadow-2xl">
        {/* Header Status */}
        <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-slate-300">
          {stats.completed ? (
            <>
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              Stage Complete!
            </>
          ) : (
            <>
              <Flame className="h-3.5 w-3.5 text-rose-400" />
              {stats.failReason || 'Run Ended'}
            </>
          )}
        </div>

        <h2 className="mt-3 font-display text-2xl font-extrabold text-white truncate">
          {song.title}
        </h2>
        <p className="text-xs text-slate-400">
          {song.artist} • {song.bpm} BPM •{' '}
          <span className="capitalize">{song.difficulty}</span>
        </p>

        {/* Stars & Crowns */}
        <div className="mt-5 flex items-center justify-center gap-3">
          {[1, 2, 3].map((s) => (
            <Star
              key={s}
              className={`h-10 w-10 transition-all ${
                stats.stars >= s
                  ? 'fill-amber-400 text-amber-400 drop-shadow-[0_0_16px_rgba(251,191,36,0.75)] scale-110'
                  : 'text-slate-700'
              }`}
            />
          ))}
        </div>

        {stats.crowns > 0 && (
          <div className="mt-2 flex items-center justify-center gap-1.5">
            {[1, 2, 3].map((c) => (
              <Crown
                key={c}
                className={`h-5 w-5 ${
                  stats.crowns >= c
                    ? 'fill-amber-300 text-amber-300 drop-shadow-[0_0_8px_rgba(253,224,71,0.65)]'
                    : 'text-slate-700'
                }`}
              />
            ))}
          </div>
        )}

        {/* Score Block */}
        <div className="mt-5 rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-4">
          <div className="flex items-center justify-center gap-2">
            <span className="font-display font-mono-num text-4xl font-extrabold tracking-tight text-white">
              {stats.score.toLocaleString()}
            </span>
            {isNewBest && stats.score > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                <Sparkles className="h-3 w-3" />
                NEW BEST
              </span>
            )}
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3">
            <div>
              <div className="text-[11px] text-slate-400">Accuracy</div>
              <div className="font-mono-num text-lg font-bold text-sky-300">
                {stats.accuracy.toFixed(1)}%
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Max Combo</div>
              <div className="font-mono-num text-lg font-bold text-violet-300">
                {stats.maxCombo}x
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Notes Hit</div>
              <div className="font-mono-num text-lg font-bold text-emerald-300">
                {stats.hitNotes}/{stats.totalNotes}
              </div>
            </div>
          </div>
        </div>

        {/* Judgment Breakdown */}
        <div className="mt-3 grid grid-cols-4 gap-2 text-xs">
          <div className="rounded-xl bg-sky-500/10 border border-sky-400/20 py-2">
            <div className="font-bold text-sky-300 font-mono-num">
              {stats.perfect}
            </div>
            <div className="text-[10px] text-slate-400">PERFECT</div>
          </div>
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/20 py-2">
            <div className="font-bold text-emerald-300 font-mono-num">
              {stats.great}
            </div>
            <div className="text-[10px] text-slate-400">GREAT</div>
          </div>
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/20 py-2">
            <div className="font-bold text-amber-300 font-mono-num">
              {stats.good}
            </div>
            <div className="text-[10px] text-slate-400">GOOD</div>
          </div>
          <div className="rounded-xl bg-rose-500/10 border border-rose-400/20 py-2">
            <div className="font-bold text-rose-300 font-mono-num">
              {stats.miss}
            </div>
            <div className="text-[10px] text-slate-400">MISS</div>
          </div>
        </div>

        {/* Quick Level Adjuster for Uploaded BYO & YouTube Songs */}
        {(song.source === 'uploaded' || song.source === 'youtube') &&
          onChangeByoDifficulty && (
            <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-left">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                <SlidersHorizontal className="h-3 w-3 text-sky-400" />
                Adjust Level Intensity &amp; Retry
              </div>
              <div
                className={`grid gap-1.5 ${
                  song.source === 'youtube' ? 'grid-cols-4' : 'grid-cols-5'
                }`}
              >
                {BYO_DIFFS.filter((d) =>
                  song.source === 'youtube' ? d.id !== 'auto' : true
                ).map((d) => {
                  const active =
                    song.source === 'youtube'
                      ? song.difficulty === d.id
                      : (song.selectedDifficulty ?? 'auto') === d.id
                  return (
                    <button
                      key={d.id}
                      onClick={() => onChangeByoDifficulty(d.id)}
                      className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-sky-500 text-white shadow'
                          : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {d.label}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

        {/* Action Buttons */}
        <div className="mt-5 flex gap-2.5">
          <button
            onClick={onBackToLibrary}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/10"
          >
            <Home className="h-4 w-4" />
            Library
          </button>
          <button
            onClick={onReplay}
            className="flex flex-[1.5] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-violet-600 py-3 text-sm font-bold text-white shadow-lg shadow-violet-500/25 transition hover:brightness-110 active:scale-[0.98]"
          >
            <RotateCcw className="h-4 w-4" />
            Play Again
          </button>
        </div>
      </div>
    </div>
  )
}
