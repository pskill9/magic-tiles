import type {
  AccompanimentNote,
  Difficulty,
  InstrumentVoice,
  SongItem,
  TileNote,
} from '../types/game'

const NOTE_MAP: Record<string, number> = {
  C: 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  F: 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
}

function n(name: string): number {
  const match = /^([A-G][#b]?)(-?\d)$/.exec(name)
  if (!match) return 60
  const pitch = NOTE_MAP[match[1]] ?? 0
  const octave = parseInt(match[2], 10)
  return (octave + 1) * 12 + pitch
}

interface RawBeatNote {
  beat: number
  note: string | string[]
  holdBeats?: number
  lane?: 0 | 1 | 2 | 3
  velocity?: number
}

interface RawAccomp {
  beat: number
  note: string
  durBeats: number
  voice: 'bass' | 'pad' | 'kick' | 'snare' | 'hat' | 'piano'
  velocity?: number
}

function buildChartFromBeats(
  bpm: number,
  rawNotes: RawBeatNote[],
  leadInSec = 0.8
): { notes: TileNote[]; duration: number } {
  const secPerBeat = 60 / bpm
  const tiles: TileNote[] = []
  let nextId = 1
  let chordGroup = 1
  let prevLane: 0 | 1 | 2 | 3 = 1
  let prevMidi = 64

  // Compute midi range for natural lane mapping
  const allMidis: number[] = []
  for (const r of rawNotes) {
    if (Array.isArray(r.note)) {
      r.note.forEach((s) => allMidis.push(n(s)))
    } else {
      allMidis.push(n(r.note))
    }
  }
  const minMidi = Math.min(...allMidis, 55)
  const maxMidi = Math.max(...allMidis, 78)
  const span = Math.max(12, maxMidi - minMidi)

  const pickLane = (midi: number, explicit?: 0 | 1 | 2 | 3): 0 | 1 | 2 | 3 => {
    if (explicit !== undefined) return explicit
    const norm = (midi - minMidi) / span
    let candidate = Math.max(0, Math.min(3, Math.floor(norm * 3.99))) as
      | 0
      | 1
      | 2
      | 3
    // Move lane when pitch changes so melody feels tactile and musical
    if (candidate === prevLane && midi !== prevMidi) {
      if (midi > prevMidi && prevLane < 3) {
        candidate = (prevLane + 1) as 0 | 1 | 2 | 3
      } else if (midi < prevMidi && prevLane > 0) {
        candidate = (prevLane - 1) as 0 | 1 | 2 | 3
      } else {
        candidate = ((prevLane + 1) % 4) as 0 | 1 | 2 | 3
      }
    } else if (candidate === prevLane && midi === prevMidi) {
      // Alternate adjacent lane on repeated pitch for brisk piano-tile flow
      candidate = (prevLane === 3 ? 2 : prevLane + 1) as 0 | 1 | 2 | 3
    }
    return candidate
  }

  for (const r of rawNotes) {
    const time = leadInSec + r.beat * secPerBeat
    const holdDur =
      r.holdBeats && r.holdBeats >= 0.75 ? r.holdBeats * secPerBeat : 0

    if (Array.isArray(r.note)) {
      const sorted = [...r.note].map(n).sort((a, b) => a - b)
      const lowMidi = sorted[0]
      const highMidi = sorted[sorted.length - 1]
      const laneA: 0 | 1 | 2 | 3 = lowMidi < (minMidi + maxMidi) / 2 ? 0 : 1
      const laneB: 0 | 1 | 2 | 3 = highMidi > (minMidi + maxMidi) / 2 ? 3 : 2
      const groupId = chordGroup++

      tiles.push({
        id: nextId++,
        lane: laneA,
        time,
        duration: holdDur,
        midi: lowMidi,
        velocity: r.velocity ?? 0.88,
        isChord: true,
        chordGroupId: groupId,
        energy: 0.9,
      })
      tiles.push({
        id: nextId++,
        lane: laneB,
        time,
        duration: holdDur,
        midi: highMidi,
        velocity: r.velocity ?? 0.9,
        isChord: true,
        chordGroupId: groupId,
        energy: 0.9,
      })
      prevLane = laneB
      prevMidi = highMidi
    } else {
      const midi = n(r.note)
      const lane = pickLane(midi, r.lane)
      tiles.push({
        id: nextId++,
        lane,
        time,
        duration: holdDur,
        midi,
        velocity: r.velocity ?? 0.85,
        energy: holdDur > 0 ? 0.75 : 0.6,
      })
      prevLane = lane
      prevMidi = midi
    }
  }

  tiles.sort((a, b) => a.time - b.time || a.lane - b.lane)
  const last = tiles[tiles.length - 1]
  const duration = last ? last.time + last.duration + 1.8 : 20
  return { notes: tiles, duration }
}

function buildAccomp(
  bpm: number,
  raw: RawAccomp[],
  leadInSec = 0.8
): AccompanimentNote[] {
  const secPerBeat = 60 / bpm
  return raw
    .map((r) => ({
      time: leadInSec + r.beat * secPerBeat,
      midi: n(r.note),
      duration: r.durBeats * secPerBeat,
      voice: r.voice,
      velocity: r.velocity ?? 0.45,
    }))
    .sort((a, b) => a.time - b.time)
}

/* ============================================================================
 * 1. ODE TO JOY — Beethoven (Easy, 108 BPM)
 * ============================================================================ */
function createOdeToJoy(): SongItem {
  const bpm = 108
  const raw: RawBeatNote[] = []
  const accomp: RawAccomp[] = []

  const melodyA: Array<[string, number, number?]> = [
    ['E5', 1], ['E5', 1], ['F5', 1], ['G5', 1],
    ['G5', 1], ['F5', 1], ['E5', 1], ['D5', 1],
    ['C5', 1], ['C5', 1], ['D5', 1], ['E5', 1],
    ['E5', 1.5, 1.1], ['D5', 0.5], ['D5', 2, 1.5],

    ['E5', 1], ['E5', 1], ['F5', 1], ['G5', 1],
    ['G5', 1], ['F5', 1], ['E5', 1], ['D5', 1],
    ['C5', 1], ['C5', 1], ['D5', 1], ['E5', 1],
    ['D5', 1.5, 1.1], ['C5', 0.5], ['C5', 2, 1.5],

    ['D5', 1], ['D5', 1], ['E5', 1], ['C5', 1],
    ['D5', 1], ['E5', 0.5], ['F5', 0.5], ['E5', 1], ['C5', 1],
    ['D5', 1], ['E5', 0.5], ['F5', 0.5], ['E5', 1], ['D5', 1],
    ['C5', 1], ['D5', 1], ['G4', 2, 1.4],

    ['E5', 1], ['E5', 1], ['F5', 1], ['G5', 1],
    ['G5', 1], ['F5', 1], ['E5', 1], ['D5', 1],
    ['C5', 1], ['C5', 1], ['D5', 1], ['E5', 1],
    ['D5', 1.5, 1.1], ['C5', 0.5], ['C5', 2, 1.8],
  ]

  let b = 0
  for (const [note, step, hold] of melodyA) {
    raw.push({ beat: b, note, holdBeats: hold })
    b += step
  }
  // Repeat finale with fuller chords
  const finale: Array<[string | string[], number, number?]> = [
    [['C5', 'E5'], 1], ['E5', 1], ['F5', 1], [['E5', 'G5'], 1],
    ['G5', 1], ['F5', 1], ['E5', 1], ['D5', 1],
    [['G4', 'C5'], 1], ['C5', 1], ['D5', 1], ['E5', 1],
    ['D5', 1.5, 1.1], ['C5', 0.5], [['C5', 'G5'], 2, 1.8],
  ]
  for (const [note, step, hold] of finale) {
    raw.push({ beat: b, note, holdBeats: hold })
    b += step
  }

  // Warm chordal accompaniment
  const chords = ['C3', 'G2', 'C3', 'G2', 'C3', 'G2', 'C3', 'G2', 'G2', 'C3', 'G2', 'D3', 'C3', 'G2', 'C3', 'C3', 'C3', 'G2', 'C3', 'C3']
  chords.forEach((root, idx) => {
    const start = idx * 4
    accomp.push({ beat: start, note: root, durBeats: 3.6, voice: 'pad', velocity: 0.42 })
    accomp.push({ beat: start, note: root, durBeats: 1.8, voice: 'piano', velocity: 0.45 })
    accomp.push({ beat: start + 2, note: root === 'C3' ? 'G3' : 'D3', durBeats: 1.8, voice: 'piano', velocity: 0.35 })
  })

  const { notes, duration } = buildChartFromBeats(bpm, raw)
  return {
    id: 'ode-to-joy',
    title: 'Ode to Joy',
    artist: 'Ludwig van Beethoven',
    genre: 'Classical Piano',
    source: 'builtin',
    bpm,
    duration,
    difficulty: 'easy',
    voice: 'piano',
    accentColor: '#38bdf8',
    gradient: 'from-sky-500 via-blue-600 to-indigo-700',
    description: 'Gentle beginner warm-up with singing melodies and smooth hold tiles.',
    builtinNotes: notes,
    accompaniment: buildAccomp(bpm, accomp),
    baseScrollSpeed: 390,
  }
}

/* ============================================================================
 * 2. FÜR ELISE — Beethoven (Easy / Normal, 118 BPM)
 * ============================================================================ */
function createFurElise(): SongItem {
  const bpm = 122
  const raw: RawBeatNote[] = []
  const accomp: RawAccomp[] = []

  const seq: Array<[string | string[], number, number?]> = [
    // Iconic opening
    ['E5', 0.5], ['D#5', 0.5],
    ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5], ['B4', 0.5], ['D5', 0.5], ['C5', 0.5],
    ['A4', 1.5, 1.0], ['C4', 0.5], ['E4', 0.5], ['A4', 0.5],
    ['B4', 1.5, 1.0], ['E4', 0.5], ['G#4', 0.5], ['B4', 0.5],
    ['C5', 1.5, 1.0], ['E4', 0.5], ['E5', 0.5], ['D#5', 0.5],

    ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5], ['B4', 0.5], ['D5', 0.5], ['C5', 0.5],
    ['A4', 1.5, 1.0], ['C4', 0.5], ['E4', 0.5], ['A4', 0.5],
    ['B4', 1.5, 1.0], ['E4', 0.5], ['C5', 0.5], ['B4', 0.5],
    ['A4', 2, 1.5],

    // B Section
    ['B4', 0.5], ['C5', 0.5], ['D5', 0.5],
    ['E5', 1.5, 1.0], ['G4', 0.5], ['F5', 0.5], ['E5', 0.5],
    ['D5', 1.5, 1.0], ['F4', 0.5], ['E5', 0.5], ['D5', 0.5],
    ['C5', 1.5, 1.0], ['E4', 0.5], ['D5', 0.5], ['C5', 0.5],
    ['B4', 1.5, 1.0], ['E4', 0.5], ['E5', 0.5], ['D#5', 0.5],

    // Return to A with extra flourish
    ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5], ['B4', 0.5], ['D5', 0.5], ['C5', 0.5],
    ['A4', 1.5, 1.0], ['C4', 0.5], ['E4', 0.5], ['A4', 0.5],
    ['B4', 1.5, 1.0], ['E4', 0.5], ['G#4', 0.5], ['B4', 0.5],
    ['C5', 1.5, 1.0], ['E4', 0.5], ['E5', 0.5], ['D#5', 0.5],

    ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5], ['B4', 0.5], ['D5', 0.5], ['C5', 0.5],
    [['A4', 'E5'], 1.5, 1.0], ['C4', 0.5], ['E4', 0.5], ['A4', 0.5],
    [['B4', 'E5'], 1.5, 1.0], ['E4', 0.5], ['C5', 0.5], ['B4', 0.5],
    [['A4', 'A5'], 2.5, 1.8],
  ]

  let b = 0
  for (const [note, step, hold] of seq) {
    raw.push({ beat: b, note, holdBeats: hold })
    b += step
  }

  // Left-hand arpeggio pulse on downbeats
  const leftPattern: Array<[number, string, string, string]> = [
    [4, 'A2', 'E3', 'A3'],
    [7, 'E2', 'E3', 'G#3'],
    [10, 'A2', 'E3', 'A3'],
    [16, 'A2', 'E3', 'A3'],
    [19, 'E2', 'E3', 'G#3'],
    [22, 'A2', 'E3', 'A3'],
    [25.5, 'C3', 'G3', 'C4'],
    [28.5, 'G2', 'G3', 'B3'],
    [31.5, 'A2', 'E3', 'A3'],
    [34.5, 'E2', 'E3', 'G#3'],
    [40.5, 'A2', 'E3', 'A3'],
    [43.5, 'E2', 'E3', 'G#3'],
    [46.5, 'A2', 'E3', 'A3'],
    [52.5, 'A2', 'E3', 'A3'],
    [55.5, 'E2', 'E3', 'G#3'],
    [58.5, 'A2', 'E3', 'A3'],
  ]
  for (const [beat, n1, n2, n3] of leftPattern) {
    accomp.push({ beat, note: n1, durBeats: 1.5, voice: 'piano', velocity: 0.45 })
    accomp.push({ beat: beat + 0.5, note: n2, durBeats: 1.0, voice: 'piano', velocity: 0.35 })
    accomp.push({ beat: beat + 1.0, note: n3, durBeats: 1.0, voice: 'piano', velocity: 0.35 })
  }

  const { notes, duration } = buildChartFromBeats(bpm, raw)
  return {
    id: 'fur-elise',
    title: 'Für Elise',
    artist: 'Ludwig van Beethoven',
    genre: 'Magic Classic',
    source: 'builtin',
    bpm,
    duration,
    difficulty: 'easy',
    voice: 'piano',
    accentColor: '#a855f7',
    gradient: 'from-violet-500 via-purple-600 to-fuchsia-700',
    description: 'The iconic Magic Tiles piano staple with graceful alternating runs.',
    builtinNotes: notes,
    accompaniment: buildAccomp(bpm, accomp),
    baseScrollSpeed: 430,
  }
}

/* ============================================================================
 * 3. CANON IN D — Pachelbel (Normal, 104 BPM)
 * ============================================================================ */
function createCanonInD(): SongItem {
  const bpm = 104
  const raw: RawBeatNote[] = []
  const accomp: RawAccomp[] = []

  const bassCycle = ['D3', 'A2', 'B2', 'F#2', 'G2', 'D2', 'G2', 'A2']

  let b = 0
  // Cycle 1: Flowing melody (half & quarter notes with holds)
  const c1: Array<[string, number, number?]> = [
    ['F#5', 2, 1.4], ['E5', 2, 1.4],
    ['D5', 2, 1.4], ['C#5', 2, 1.4],
    ['B4', 2, 1.4], ['A4', 2, 1.4],
    ['B4', 2, 1.4], ['C#5', 2, 1.4],
  ]
  for (const [note, step, hold] of c1) {
    raw.push({ beat: b, note, holdBeats: hold })
    b += step
  }

  // Cycle 2: Quarter-note phrasing
  const c2: Array<[string, number]> = [
    ['D5', 1], ['F#5', 1], ['A5', 1], ['G5', 1],
    ['F#5', 1], ['D5', 1], ['F#5', 1], ['E5', 1],
    ['D5', 1], ['B4', 1], ['D5', 1], ['A4', 1],
    ['G4', 1], ['B4', 1], ['A4', 1], ['G4', 1],
  ]
  for (const [note, step] of c2) {
    raw.push({ beat: b, note })
    b += step
  }

  // Cycle 3: Iconic cascading 8th notes!
  const c3: string[] = [
    'F#5', 'E5', 'F#5', 'D5', 'E5', 'C#5', 'D5', 'E5',
    'D5', 'B4', 'C#5', 'D5', 'A4', 'F#4', 'A4', 'C#5',
    'B4', 'G4', 'A4', 'B4', 'A4', 'F#4', 'D4', 'F#4',
    'G4', 'B4', 'D5', 'B4', 'C#5', 'E5', 'A5', 'G5',
  ]
  for (const note of c3) {
    raw.push({ beat: b, note })
    b += 0.5
  }

  // Cycle 4: Climax with chords & soaring runs
  const c4: Array<[string | string[], number, number?]> = [
    [['D5', 'F#5'], 0.5], ['E5', 0.5], ['F#5', 0.5], ['G5', 0.5],
    [['C#5', 'A5'], 0.5], ['G5', 0.5], ['F#5', 0.5], ['E5', 0.5],
    [['B4', 'D5'], 0.5], ['C#5', 0.5], ['D5', 0.5], ['E5', 0.5],
    [['A4', 'F#5'], 0.5], ['E5', 0.5], ['D5', 0.5], ['C#5', 0.5],
    [['G4', 'B4'], 0.5], ['D5', 0.5], ['G5', 0.5], ['F#5', 0.5],
    [['F#4', 'A4'], 0.5], ['D5', 0.5], ['F#5', 0.5], ['E5', 0.5],
    [['G4', 'B4'], 0.5], ['E5', 0.5], ['D5', 0.5], ['C#5', 0.5],
    [['A4', 'E5'], 1, 0.8], [['D5', 'F#5'], 2, 1.6],
  ]
  for (const [note, step, hold] of c4) {
    raw.push({ beat: b, note, holdBeats: hold })
    b += step
  }

  // 4 cycles of rich Pachelbel bass + warm pad
  for (let cyc = 0; cyc < 4; cyc++) {
    bassCycle.forEach((root, idx) => {
      const start = cyc * 16 + idx * 2
      accomp.push({ beat: start, note: root, durBeats: 1.9, voice: 'bass', velocity: 0.42 })
      accomp.push({ beat: start, note: root, durBeats: 1.9, voice: 'pad', velocity: 0.36 })
    })
  }

  const { notes, duration } = buildChartFromBeats(bpm, raw)
  return {
    id: 'canon-in-d',
    title: 'Canon in D',
    artist: 'Johann Pachelbel',
    genre: 'Neo-Classical',
    source: 'builtin',
    bpm,
    duration,
    difficulty: 'normal',
    voice: 'piano',
    accentColor: '#2dd4bf',
    gradient: 'from-emerald-400 via-teal-500 to-cyan-700',
    description: 'Starts serene with long hold tiles, then erupts into cascading arpeggios.',
    builtinNotes: notes,
    accompaniment: buildAccomp(bpm, accomp),
    baseScrollSpeed: 470,
  }
}

/* ============================================================================
 * 4. NEON RUSH — Original EDM / Synthwave (Hard, 128 BPM)
 * ============================================================================ */
function createNeonRush(): SongItem {
  const bpm = 128
  const raw: RawBeatNote[] = []
  const accomp: RawAccomp[] = []

  // Am - F - C - G modern EDM progression across 64 beats
  const progBass = ['A2', 'F2', 'C3', 'G2']
  for (let bar = 0; bar < 16; bar++) {
    const start = bar * 4
    const root = progBass[bar % 4]
    // Four-on-the-floor kick
    for (let k = 0; k < 4; k++) {
      accomp.push({ beat: start + k, note: 'C2', durBeats: 0.4, voice: 'kick', velocity: 0.72 })
      accomp.push({ beat: start + k + 0.5, note: 'C5', durBeats: 0.2, voice: 'hat', velocity: 0.48 })
    }
    // Snare on 2 and 4 from bar 4 onward
    if (bar >= 4) {
      accomp.push({ beat: start + 1, note: 'C4', durBeats: 0.3, voice: 'snare', velocity: 0.65 })
      accomp.push({ beat: start + 3, note: 'C4', durBeats: 0.3, voice: 'snare', velocity: 0.65 })
    }
    // Pumping eighth-note synth bass
    for (let e = 0; e < 8; e++) {
      accomp.push({ beat: start + e * 0.5, note: root, durBeats: 0.38, voice: 'bass', velocity: 0.5 })
    }
  }

  // Verse riff (bars 0..3)
  let b = 0
  const verseNotes = [
    ['A4', 0.5], ['C5', 0.5], ['E5', 1, 0.8], ['D5', 0.5], ['C5', 0.5], ['E5', 1],
    ['F4', 0.5], ['A4', 0.5], ['C5', 1, 0.8], ['B4', 0.5], ['A4', 0.5], ['C5', 1],
    ['C5', 0.5], ['E5', 0.5], ['G5', 1, 0.8], ['F5', 0.5], ['E5', 0.5], ['G5', 1],
    ['G4', 0.5], ['B4', 0.5], ['D5', 1, 0.8], ['C5', 0.5], ['B4', 0.5], ['D5', 1],
  ] as Array<[string, number, number?]>

  for (let rep = 0; rep < 2; rep++) {
    for (const [note, step, hold] of verseNotes) {
      raw.push({ beat: b, note, holdBeats: hold })
      b += step
    }
  }

  // Drop! High-energy syncopated synth lead + double chord hits (bars 8..15)
  const dropBars: Array<Array<[string | string[], number, number?]>> = [
    [['A4', 'A5'], 0.5], ['G5', 0.5], ['E5', 0.5], ['C5', 0.5], ['D5', 0.5], ['E5', 0.5], ['G5', 0.5], ['E5', 0.5],
    [['F4', 'F5'], 0.5], ['E5', 0.5], ['C5', 0.5], ['A4', 0.5], ['C5', 0.5], ['D5', 0.5], ['E5', 0.5], ['C5', 0.5],
    [['C5', 'G5'], 0.5], ['F5', 0.5], ['E5', 0.5], ['C5', 0.5], ['E5', 0.5], ['G5', 0.5], ['A5', 0.5], ['G5', 0.5],
    [['G4', 'D5'], 0.5], ['E5', 0.5], ['D5', 0.5], ['B4', 0.5], ['D5', 0.5], ['E5', 0.5], ['G5', 1, 0.8],
  ] as unknown as Array<Array<[string | string[], number, number?]>>

  const flatDrop: Array<[string | string[], number, number?]> = [
    [['A4', 'A5'], 0.5], ['G5', 0.5], ['E5', 0.5], ['C5', 0.5], ['D5', 0.5], ['E5', 0.5], ['G5', 0.5], ['E5', 0.5],
    [['F4', 'F5'], 0.5], ['E5', 0.5], ['C5', 0.5], ['A4', 0.5], ['C5', 0.5], ['D5', 0.5], ['E5', 0.5], ['C5', 0.5],
    [['C5', 'G5'], 0.5], ['F5', 0.5], ['E5', 0.5], ['C5', 0.5], ['E5', 0.5], ['G5', 0.5], ['A5', 0.5], ['G5', 0.5],
    [['G4', 'D5'], 0.5], ['E5', 0.5], ['D5', 0.5], ['B4', 0.5], ['D5', 0.5], ['E5', 0.5], [['G5', 'B5'], 1, 0.8],
  ]
  void dropBars

  for (let rep = 0; rep < 2; rep++) {
    for (const [note, step, hold] of flatDrop) {
      raw.push({ beat: b, note, holdBeats: hold })
      b += step
    }
  }
  raw.push({ beat: b, note: ['A4', 'A5'], holdBeats: 2 })

  const { notes, duration } = buildChartFromBeats(bpm, raw)
  return {
    id: 'neon-rush',
    title: 'Neon Rush',
    artist: 'Band Synthwave',
    genre: 'EDM / Band Mode',
    source: 'builtin',
    bpm,
    duration,
    difficulty: 'hard',
    voice: 'synth',
    accentColor: '#f43f5e',
    gradient: 'from-rose-500 via-fuchsia-600 to-indigo-700',
    description: 'Four-on-the-floor EDM synthwave drop with punchy drums and double-tile chords.',
    builtinNotes: notes,
    accompaniment: buildAccomp(bpm, accomp),
    baseScrollSpeed: 540,
  }
}

/* ============================================================================
 * 5. TURKISH MARCH (Rondo Alla Turca) — Mozart (Hard, 138 BPM)
 * ============================================================================ */
function createTurkishMarch(): SongItem {
  const bpm = 138
  const raw: RawBeatNote[] = []
  const accomp: RawAccomp[] = []

  const phrase1: Array<[string | string[], number, number?]> = [
    ['B4', 0.5], ['A4', 0.5], ['G#4', 0.5], ['A4', 0.5],
    ['C5', 1], ['D5', 0.5], ['C5', 0.5], ['B4', 0.5], ['C5', 0.5],
    ['E5', 1], ['F5', 0.5], ['E5', 0.5], ['D#5', 0.5], ['E5', 0.5],
    ['B5', 0.5], ['A5', 0.5], ['G#5', 0.5], ['A5', 0.5],
    ['B5', 0.5], ['A5', 0.5], ['G#5', 0.5], ['A5', 0.5],
    [['A5', 'C6'], 1.5, 1.0], ['A5', 0.5], ['C6', 0.5], ['G5', 0.5],
    ['A5', 0.5], ['B5', 0.5], ['A5', 0.5], ['G5', 0.5],
    ['A5', 0.5], ['B5', 0.5], ['A5', 0.5], ['G5', 0.5],
    ['F#5', 0.5], ['G5', 0.5], ['F#5', 0.5], ['E5', 0.5],
    [['E5', 'B5'], 2, 1.3],
  ]

  const phrase2: Array<[string | string[], number, number?]> = [
    ['C5', 0.5], ['D5', 0.5], ['E5', 0.5], ['E5', 0.5],
    ['F5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 0.5],
    ['B4', 1], ['C5', 0.5], ['D5', 0.5], ['E5', 0.5], ['E5', 0.5],
    ['F5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 0.5],
    ['B4', 1], ['A4', 0.5], ['B4', 0.5], ['C5', 0.5], ['C5', 0.5],
    ['D5', 0.5], ['C5', 0.5], ['B4', 0.5], ['A4', 0.5],
    ['G#4', 0.5], ['A4', 0.5], ['B4', 0.5], ['G#4', 0.5],
    [['A4', 'A5'], 2, 1.4],
  ]

  let b = 0
  for (const [note, step, hold] of [...phrase1, ...phrase2, ...phrase1]) {
    raw.push({ beat: b, note, holdBeats: hold })
    b += step
  }

  // Crisp classical march pulse in left hand
  const totalBeats = Math.floor(b)
  for (let i = 0; i < totalBeats; i += 2) {
    const root = i % 8 === 6 ? 'E2' : i % 8 === 4 ? 'C3' : 'A2'
    accomp.push({ beat: i, note: root, durBeats: 0.6, voice: 'piano', velocity: 0.45 })
    accomp.push({ beat: i + 1, note: root === 'E2' ? 'B2' : 'E3', durBeats: 0.5, voice: 'piano', velocity: 0.35 })
  }

  const { notes, duration } = buildChartFromBeats(bpm, raw)
  return {
    id: 'turkish-march',
    title: 'Turkish March',
    artist: 'Wolfgang Amadeus Mozart',
    genre: 'Virtuoso Piano',
    source: 'builtin',
    bpm,
    duration,
    difficulty: 'hard',
    voice: 'piano',
    accentColor: '#f59e0b',
    gradient: 'from-amber-400 via-orange-500 to-rose-600',
    description: 'Rapid Mozart fingerwork demanding sharp reflexes and rhythmic precision.',
    builtinNotes: notes,
    accompaniment: buildAccomp(bpm, accomp),
    baseScrollSpeed: 560,
  }
}

/* ============================================================================
 * 6. MOONLIGHT STORM (3rd Mvt. Turbo) — Beethoven (Expert, 158 BPM)
 * ============================================================================ */
function createMoonlightStorm(): SongItem {
  const bpm = 158
  const raw: RawBeatNote[] = []
  const accomp: RawAccomp[] = []

  const arps: Array<[string, string[], string]> = [
    ['C#2', ['G#4', 'C#5', 'E5', 'G#5', 'C#5', 'E5', 'G#5', 'C#6'], 'C#5'],
    ['D2', ['A4', 'D5', 'F#5', 'A5', 'D5', 'F#5', 'A5', 'D6'], 'D5'],
    ['G#2', ['G#4', 'C5', 'D#5', 'G#5', 'C5', 'D#5', 'G#5', 'C6'], 'G#5'],
    ['C#2', ['G#4', 'C#5', 'E5', 'G#5', 'E5', 'C#5', 'G#4', 'E4'], 'C#5'],
    ['F#2', ['A4', 'C#5', 'F#5', 'A5', 'C#5', 'F#5', 'A5', 'C#6'], 'F#5'],
    ['B2', ['F#4', 'B4', 'D#5', 'F#5', 'B4', 'D#5', 'F#5', 'B5'], 'B5'],
    ['E2', ['G#4', 'B4', 'E5', 'G#5', 'B4', 'E5', 'G#5', 'B5'], 'E5'],
    ['G#2', ['F#4', 'C5', 'D#5', 'G#5', 'C5', 'D#5', 'G#5', 'D#6'], 'G#5'],
  ]

  let b = 0
  for (let pass = 0; pass < 3; pass++) {
    for (const [bass, notesArr, accent] of arps) {
      accomp.push({ beat: b, note: bass, durBeats: 3.5, voice: 'bass', velocity: 0.55 })
      accomp.push({ beat: b, note: bass, durBeats: 3.5, voice: 'pad', velocity: 0.32 })
      notesArr.forEach((nt, idx) => {
        if (pass >= 1 && idx === 7) {
          raw.push({ beat: b, note: [accent, nt] })
        } else {
          raw.push({ beat: b, note: nt })
        }
        b += 0.5
      })
    }
  }
  raw.push({ beat: b, note: ['C#5', 'C#6'], holdBeats: 2.5 })

  const { notes, duration } = buildChartFromBeats(bpm, raw)
  return {
    id: 'moonlight-storm',
    title: 'Moonlight Storm',
    artist: 'Beethoven (3rd Mvt. Turbo)',
    genre: 'Expert Piano',
    source: 'builtin',
    bpm,
    duration,
    difficulty: 'expert',
    voice: 'epiano',
    accentColor: '#818cf8',
    gradient: 'from-indigo-500 via-violet-600 to-slate-900',
    description: 'Relentless high-speed arpeggio cascades and thunderous chord accents.',
    builtinNotes: notes,
    accompaniment: buildAccomp(bpm, accomp),
    baseScrollSpeed: 640,
  }
}

export const DEFAULT_SONGS: SongItem[] = [
  createOdeToJoy(),
  createFurElise(),
  createCanonInD(),
  createNeonRush(),
  createTurkishMarch(),
  createMoonlightStorm(),
]

export function getVoiceLabel(voice?: InstrumentVoice): string {
  switch (voice) {
    case 'epiano':
      return 'Electric Piano'
    case 'synth':
      return 'Synth Band'
    case 'musicbox':
      return 'Music Box'
    default:
      return 'Grand Piano'
  }
}

export function getDifficultyMeta(diff: Difficulty): {
  label: string
  badgeClass: string
  stars: number
} {
  switch (diff) {
    case 'easy':
      return {
        label: 'Easy',
        badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
        stars: 1,
      }
    case 'normal':
      return {
        label: 'Normal',
        badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
        stars: 2,
      }
    case 'hard':
      return {
        label: 'Hard',
        badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
        stars: 3,
      }
    case 'expert':
      return {
        label: 'Expert',
        badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
        stars: 4,
      }
  }
}
