# Magic Tiles — Web Rhythm Piano & BYO Song Studio

A fast, 60fps web rhythm game inspired by **Magic Tiles 3**, featuring curated piano & synth classics plus a 100% client-side **BYO Song Engine** that analyzes any uploaded MP3/WAV/OGG/M4A file and automatically adapts tile speed, density, hold notes, and double-tile chords to your music.

## Features
- **BYO Song Upload & Auto-Adaptive Level Generator**:
  - Drag & drop any MP3, WAV, OGG, M4A, or FLAC audio file directly in your browser (zero server upload — 100% local Web Audio DSP).
  - Radix-2 FFT spectral-flux onset detection, BPM estimation, pitch-centroid lane choreography, sustained-energy hold tiles, and chorus double-tile chords.
  - Automatically classifies tempo & energy into an adaptive difficulty (**Easy**, **Normal**, **Hard**, **Expert**) with live waveform/energy preview and instant manual override.
  - Uploaded songs persist locally in IndexedDB so your custom library survives page reloads.
- **6 Built-in Playable Classics**:
  - *Ode to Joy*, *Für Elise*, *Canon in D*, *Neon Rush (Synthwave Band)*, *Turkish March*, and *Moonlight Storm (3rd Mvt. Turbo)* with real-time Web Audio grand piano, electric piano, synth lead, and drum accompaniment.
- **Authentic Magic Tiles Mechanics**:
  - Single tap tiles, glowing liquid-fill long hold tiles, double-tile chords, `PERFECT / GREAT / GOOD / MISS` judgments, combo multipliers, Stars & Crowns, 4 visual stage themes, and 3 gameplay modes (**3 Hearts**, **Classic 1-Miss**, **Chill Free Play**).
- **Multi-Touch & Desktop Keyboard**:
  - Full multi-touch support for mobile/tablet + `D`, `F`, `J`, `K` keyboard controls and Bluetooth audio sync offset calibration.

## Local Development
```bash
npm install
npm run dev
```

## Production Build
```bash
npm run build
```
