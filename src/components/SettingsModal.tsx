import React from 'react'
import {
  Heart,
  Infinity as InfinityIcon,
  Keyboard,
  Palette,
  ShieldAlert,
  Sliders,
  Volume2,
  X,
} from 'lucide-react'
import type { GameMode, GameSettings, ThemeId } from '../types/game'
import { THEME_LIST } from '../utils/themes'

interface SettingsModalProps {
  settings: GameSettings
  onChange: (next: GameSettings) => void
  onClose: () => void
}

const MODES: Array<{
  id: GameMode
  title: string
  desc: string
  icon: React.ReactNode
}> = [
  {
    id: 'hearts',
    title: '3 Hearts',
    desc: 'Forgiving arcade mode — survive up to 3 misses.',
    icon: <Heart className="h-4 w-4 text-rose-400 fill-rose-400" />,
  },
  {
    id: 'classic',
    title: 'Classic (1 Miss)',
    desc: 'Authentic Magic Tiles 3 sudden death. Zero mistakes!',
    icon: <ShieldAlert className="h-4 w-4 text-amber-400" />,
  },
  {
    id: 'chill',
    title: 'Chill / Free Play',
    desc: 'Never fail — enjoy your full uploaded MP3 track.',
    icon: <InfinityIcon className="h-4 w-4 text-emerald-400" />,
  },
]

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onClose,
}) => {
  const update = (patch: Partial<GameSettings>) =>
    onChange({ ...settings, ...patch })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl border border-white/15 bg-slate-900/95 p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-violet-500/20 text-violet-300 border border-violet-400/30">
              <Sliders className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                Game Settings
              </h2>
              <p className="text-xs text-slate-400">
                Customize stage visuals, rules &amp; audio sync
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

        {/* Gameplay Mode */}
        <div className="mt-6">
          <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Gameplay Mode
          </label>
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {MODES.map((m) => {
              const active = settings.mode === m.id
              return (
                <button
                  key={m.id}
                  onClick={() => update({ mode: m.id })}
                  className={`flex flex-col items-start rounded-2xl border p-3 text-left transition ${
                    active
                      ? 'border-sky-400/70 bg-sky-500/15 shadow-lg shadow-sky-500/10'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold text-sm text-white">
                    {m.icon}
                    {m.title}
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-slate-400">
                    {m.desc}
                  </p>
                </button>
              )
            })}
          </div>
        </div>

        {/* Stage Theme */}
        <div className="mt-6">
          <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Palette className="h-3.5 w-3.5" />
            Stage Theme
          </label>
          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            {THEME_LIST.map((theme) => {
              const active = settings.theme === theme.id
              return (
                <button
                  key={theme.id}
                  onClick={() => update({ theme: theme.id as ThemeId })}
                  className={`group flex items-center gap-3 rounded-2xl border p-3 text-left transition ${
                    active
                      ? 'border-violet-400/80 bg-violet-500/15'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                  }`}
                >
                  <div
                    className="h-10 w-10 shrink-0 rounded-xl border border-white/20 shadow-inner"
                    style={{
                      background: `linear-gradient(135deg, ${theme.bgTop}, ${theme.accentPrimary}, ${theme.bgBottom})`,
                    }}
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {theme.name}
                    </div>
                    <div className="text-[11px] text-slate-400 line-clamp-1">
                      {theme.tagline}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Volume & Audio Sync */}
        <div className="mt-6 space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-medium text-slate-200">
                <Volume2 className="h-3.5 w-3.5 text-sky-400" />
                Master Volume
              </span>
              <span className="font-mono-num text-slate-400">
                {Math.round(settings.masterVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.masterVolume * 100)}
              onChange={(e) =>
                update({ masterVolume: Number(e.target.value) / 100 })
              }
              className="mt-2 w-full accent-sky-400"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200">
                Audio Sync Offset (Bluetooth Calibration)
              </span>
              <span className="font-mono-num text-sky-300">
                {settings.audioOffsetMs > 0 ? '+' : ''}
                {settings.audioOffsetMs} ms
              </span>
            </div>
            <input
              type="range"
              min={-150}
              max={150}
              step={5}
              value={settings.audioOffsetMs}
              onChange={(e) => update({ audioOffsetMs: Number(e.target.value) })}
              className="mt-2 w-full accent-violet-400"
            />
            <div className="mt-1 flex justify-between text-[10px] text-slate-500">
              <span>Tiles Earlier (-150ms)</span>
              <span>0ms</span>
              <span>Tiles Later (+150ms)</span>
            </div>
          </div>
        </div>

        {/* Toggles */}
        <div className="mt-4 space-y-2.5">
          <label className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-white">
                MP3 Tap Sparkle SFX
              </div>
              <div className="text-xs text-slate-400">
                Subtle crisp chime when hitting tiles on uploaded songs
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.mp3HitSound}
              onChange={(e) => update({ mp3HitSound: e.target.checked })}
              className="h-5 w-5 accent-sky-400 rounded"
            />
          </label>

          <label className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 cursor-pointer">
            <div className="flex items-center gap-2.5">
              <Keyboard className="h-4 w-4 text-slate-400" />
              <div>
                <div className="text-sm font-medium text-white">
                  Show Key Hints (D F J K)
                </div>
                <div className="text-xs text-slate-400">
                  Display keyboard labels at the bottom of the 4 lanes
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.showKeyHints}
              onChange={(e) => update({ showKeyHints: e.target.checked })}
              className="h-5 w-5 accent-sky-400 rounded"
            />
          </label>
        </div>

        <button
          onClick={onClose}
          className="mt-6 w-full rounded-xl bg-gradient-to-r from-sky-500 to-violet-600 py-3 font-semibold text-white shadow-lg shadow-violet-500/20 transition hover:brightness-110"
        >
          Done
        </button>
      </div>
    </div>
  )
}
