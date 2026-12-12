import type { InstrumentVoice } from '../types/game'

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12)
}

class SoundEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private dryGain: GainNode | null = null
  private wetGain: GainNode | null = null
  private convolver: ConvolverNode | null = null
  private compressor: DynamicsCompressorNode | null = null
  private noiseBuffer: AudioBuffer | null = null
  private masterVolume = 0.85

  public getContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext
      this.ctx = new AudioCtx({ latencyHint: 'interactive' })
      this.setupGraph(this.ctx)
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume()
    }
    return this.ctx
  }

  public async unlock(): Promise<AudioContext> {
    const ctx = this.getContext()
    if (ctx.state === 'suspended') {
      await ctx.resume()
    }
    return ctx
  }

  public setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol))
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.masterVolume,
        this.ctx.currentTime,
        0.02
      )
    }
  }

  public getMasterDestination(): AudioNode {
    this.getContext()
    return this.compressor ?? this.masterGain ?? this.ctx!.destination
  }

  private setupGraph(ctx: AudioContext): void {
    this.compressor = ctx.createDynamicsCompressor()
    this.compressor.threshold.value = -14
    this.compressor.knee.value = 18
    this.compressor.ratio.value = 4
    this.compressor.attack.value = 0.004
    this.compressor.release.value = 0.18

    this.masterGain = ctx.createGain()
    this.masterGain.gain.value = this.masterVolume

    this.dryGain = ctx.createGain()
    this.dryGain.gain.value = 0.82

    this.wetGain = ctx.createGain()
    this.wetGain.gain.value = 0.28

    this.convolver = ctx.createConvolver()
    this.convolver.buffer = this.createReverbImpulse(ctx, 1.5, 2.6)

    this.dryGain.connect(this.compressor)
    this.convolver.connect(this.wetGain)
    this.wetGain.connect(this.compressor)
    this.compressor.connect(this.masterGain)
    this.masterGain.connect(ctx.destination)

    this.noiseBuffer = this.createNoiseBuffer(ctx)
  }

  private createReverbImpulse(
    ctx: AudioContext,
    duration: number,
    decay: number
  ): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * duration)
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch)
      for (let i = 0; i < length; i++) {
        const t = i / length
        const env = Math.pow(1 - t, decay)
        data[i] = (Math.random() * 2 - 1) * env * 0.45
      }
    }
    return impulse
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * 0.5)
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1
    }
    return buffer
  }

  public playMelodyNote(
    midi: number,
    voice: InstrumentVoice = 'piano',
    duration = 0.65,
    velocity = 0.85,
    startTime?: number
  ): void {
    const ctx = this.getContext()
    if (!this.dryGain || !this.convolver) return

    const now = startTime ?? ctx.currentTime
    const freq = midiToFreq(midi)
    const dur = Math.max(0.18, Math.min(3.5, duration))
    const vel = Math.max(0.1, Math.min(1, velocity))

    if (voice === 'piano') {
      this.playGrandPiano(ctx, freq, now, dur, vel)
    } else if (voice === 'epiano') {
      this.playElectricPiano(ctx, freq, now, dur, vel)
    } else if (voice === 'synth') {
      this.playSynthLead(ctx, freq, now, dur, vel)
    } else {
      this.playMusicBox(ctx, freq, now, dur, vel)
    }
  }

  private playGrandPiano(
    ctx: AudioContext,
    freq: number,
    now: number,
    dur: number,
    vel: number
  ): void {
    const out = ctx.createGain()
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    const startCutoff = Math.min(11000, freq * (5 + vel * 6))
    filter.frequency.setValueAtTime(startCutoff, now)
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(420, freq * 1.9),
      now + Math.min(dur, 1.2)
    )
    filter.Q.value = 0.7

    // Fundamental (triangle) + warm octave (sine) + 3rd harmonic sheen
    const osc1 = ctx.createOscillator()
    osc1.type = 'triangle'
    osc1.frequency.setValueAtTime(freq, now)

    const osc2 = ctx.createOscillator()
    osc2.type = 'sine'
    osc2.frequency.setValueAtTime(freq * 2, now)
    osc2.detune.setValueAtTime(1.5, now)

    const osc3 = ctx.createOscillator()
    osc3.type = 'sawtooth'
    osc3.frequency.setValueAtTime(freq, now)
    osc3.detune.setValueAtTime(-2.0, now)

    const g1 = ctx.createGain()
    g1.gain.value = 0.65
    const g2 = ctx.createGain()
    g2.gain.value = 0.24
    const g3 = ctx.createGain()
    g3.gain.value = 0.14

    osc1.connect(g1).connect(filter)
    osc2.connect(g2).connect(filter)
    osc3.connect(g3).connect(filter)
    filter.connect(out)

    const peak = 0.34 * vel
    out.gain.setValueAtTime(0.0001, now)
    out.gain.linearRampToValueAtTime(peak, now + 0.008)
    out.gain.exponentialRampToValueAtTime(peak * 0.42, now + 0.16)
    out.gain.exponentialRampToValueAtTime(0.0008, now + dur + 0.55)

    out.connect(this.dryGain!)
    out.connect(this.convolver!)

    const stopAt = now + dur + 0.6
    osc1.start(now)
    osc2.start(now)
    osc3.start(now)
    osc1.stop(stopAt)
    osc2.stop(stopAt)
    osc3.stop(stopAt)
  }

  private playElectricPiano(
    ctx: AudioContext,
    freq: number,
    now: number,
    dur: number,
    vel: number
  ): void {
    const out = ctx.createGain()
    const osc1 = ctx.createOscillator()
    osc1.type = 'sine'
    osc1.frequency.setValueAtTime(freq, now)

    const tine = ctx.createOscillator()
    tine.type = 'sine'
    tine.frequency.setValueAtTime(freq * 4, now)

    const tineGain = ctx.createGain()
    tineGain.gain.setValueAtTime(0.18 * vel, now)
    tineGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12)

    osc1.connect(out)
    tine.connect(tineGain).connect(out)

    const peak = 0.32 * vel
    out.gain.setValueAtTime(0.0001, now)
    out.gain.linearRampToValueAtTime(peak, now + 0.007)
    out.gain.exponentialRampToValueAtTime(peak * 0.55, now + 0.2)
    out.gain.exponentialRampToValueAtTime(0.0008, now + dur + 0.5)

    out.connect(this.dryGain!)
    out.connect(this.convolver!)

    const stopAt = now + dur + 0.55
    osc1.start(now)
    tine.start(now)
    osc1.stop(stopAt)
    tine.stop(stopAt)
  }

  private playSynthLead(
    ctx: AudioContext,
    freq: number,
    now: number,
    dur: number,
    vel: number
  ): void {
    const out = ctx.createGain()
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(Math.min(12000, freq * 8), now)
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(600, freq * 2.2),
      now + Math.min(0.45, dur)
    )
    filter.Q.value = 3.0

    const osc1 = ctx.createOscillator()
    osc1.type = 'sawtooth'
    osc1.frequency.setValueAtTime(freq, now)
    osc1.detune.setValueAtTime(-7, now)

    const osc2 = ctx.createOscillator()
    osc2.type = 'sawtooth'
    osc2.frequency.setValueAtTime(freq, now)
    osc2.detune.setValueAtTime(7, now)

    const sub = ctx.createOscillator()
    sub.type = 'triangle'
    sub.frequency.setValueAtTime(freq * 0.5, now)
    const subGain = ctx.createGain()
    subGain.gain.value = 0.35

    osc1.connect(filter)
    osc2.connect(filter)
    sub.connect(subGain).connect(filter)
    filter.connect(out)

    const peak = 0.24 * vel
    out.gain.setValueAtTime(0.0001, now)
    out.gain.linearRampToValueAtTime(peak, now + 0.01)
    out.gain.exponentialRampToValueAtTime(peak * 0.55, now + 0.14)
    out.gain.exponentialRampToValueAtTime(0.0008, now + dur + 0.35)

    out.connect(this.dryGain!)
    out.connect(this.convolver!)

    const stopAt = now + dur + 0.4
    osc1.start(now)
    osc2.start(now)
    sub.start(now)
    osc1.stop(stopAt)
    osc2.stop(stopAt)
    sub.stop(stopAt)
  }

  private playMusicBox(
    ctx: AudioContext,
    freq: number,
    now: number,
    dur: number,
    vel: number
  ): void {
    const out = ctx.createGain()
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, now)

    const harmonic = ctx.createOscillator()
    harmonic.type = 'triangle'
    harmonic.frequency.setValueAtTime(freq * 3, now)
    const hGain = ctx.createGain()
    hGain.gain.setValueAtTime(0.14 * vel, now)
    hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16)

    osc.connect(out)
    harmonic.connect(hGain).connect(out)

    out.gain.setValueAtTime(0.0001, now)
    out.gain.linearRampToValueAtTime(0.28 * vel, now + 0.004)
    out.gain.exponentialRampToValueAtTime(0.0008, now + dur + 0.7)

    out.connect(this.dryGain!)
    out.connect(this.convolver!)

    const stopAt = now + dur + 0.75
    osc.start(now)
    harmonic.start(now)
    osc.stop(stopAt)
    harmonic.stop(stopAt)
  }

  public playAccompaniment(
    voice: 'bass' | 'pad' | 'kick' | 'snare' | 'hat' | 'piano',
    midi: number,
    duration: number,
    velocity = 0.5,
    startTime?: number
  ): void {
    const ctx = this.getContext()
    if (!this.dryGain || !this.convolver) return
    const now = startTime ?? ctx.currentTime

    if (voice === 'kick') {
      this.playKick(ctx, now, velocity)
      return
    }
    if (voice === 'snare') {
      this.playSnare(ctx, now, velocity)
      return
    }
    if (voice === 'hat') {
      this.playHat(ctx, now, velocity)
      return
    }
    if (voice === 'piano') {
      this.playGrandPiano(ctx, midiToFreq(midi), now, duration, velocity * 0.65)
      return
    }

    const freq = midiToFreq(midi)
    const out = ctx.createGain()
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'

    if (voice === 'bass') {
      filter.frequency.setValueAtTime(520, now)
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(freq, now)
      const sub = ctx.createOscillator()
      sub.type = 'sine'
      sub.frequency.setValueAtTime(freq, now)

      osc.connect(filter)
      sub.connect(filter)
      filter.connect(out)

      out.gain.setValueAtTime(0.0001, now)
      out.gain.linearRampToValueAtTime(0.22 * velocity, now + 0.012)
      out.gain.exponentialRampToValueAtTime(0.0008, now + duration + 0.15)
      out.connect(this.dryGain)
      osc.start(now)
      sub.start(now)
      osc.stop(now + duration + 0.2)
      sub.stop(now + duration + 0.2)
    } else {
      // warm pad
      filter.frequency.setValueAtTime(1400, now)
      const osc1 = ctx.createOscillator()
      osc1.type = 'triangle'
      osc1.frequency.setValueAtTime(freq, now)
      osc1.detune.setValueAtTime(-5, now)

      const osc2 = ctx.createOscillator()
      osc2.type = 'triangle'
      osc2.frequency.setValueAtTime(freq, now)
      osc2.detune.setValueAtTime(5, now)

      osc1.connect(filter)
      osc2.connect(filter)
      filter.connect(out)

      out.gain.setValueAtTime(0.0001, now)
      out.gain.linearRampToValueAtTime(0.11 * velocity, now + 0.08)
      out.gain.exponentialRampToValueAtTime(0.0008, now + duration + 0.45)

      out.connect(this.dryGain)
      out.connect(this.convolver)
      osc1.start(now)
      osc2.start(now)
      osc1.stop(now + duration + 0.5)
      osc2.stop(now + duration + 0.5)
    }
  }

  private playKick(ctx: AudioContext, now: number, velocity: number): void {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(145, now)
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.12)

    gain.gain.setValueAtTime(0.45 * velocity, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28)

    osc.connect(gain).connect(this.dryGain!)
    osc.start(now)
    osc.stop(now + 0.3)
  }

  private playSnare(ctx: AudioContext, now: number, velocity: number): void {
    if (!this.noiseBuffer) return
    const noise = ctx.createBufferSource()
    noise.buffer = this.noiseBuffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.value = 1100

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.24 * velocity, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15)

    noise.connect(filter).connect(gain).connect(this.dryGain!)
    noise.start(now)
    noise.stop(now + 0.16)

    const body = ctx.createOscillator()
    const bGain = ctx.createGain()
    body.type = 'triangle'
    body.frequency.setValueAtTime(190, now)
    body.frequency.exponentialRampToValueAtTime(110, now + 0.08)
    bGain.gain.setValueAtTime(0.18 * velocity, now)
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1)
    body.connect(bGain).connect(this.dryGain!)
    body.start(now)
    body.stop(now + 0.11)
  }

  private playHat(ctx: AudioContext, now: number, velocity: number): void {
    if (!this.noiseBuffer) return
    const noise = ctx.createBufferSource()
    noise.buffer = this.noiseBuffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.value = 6500

    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.1 * velocity, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045)

    noise.connect(filter).connect(gain).connect(this.dryGain!)
    noise.start(now)
    noise.stop(now + 0.05)
  }

  public playMp3TapFeedback(lane: number, isPerfect: boolean): void {
    const ctx = this.getContext()
    if (!this.dryGain) return
    const now = ctx.currentTime
    // Crisp gentle crystalline tick that complements any MP3 without clashing harmonically
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    const baseFreqs = [880, 1046.5, 1174.6, 1318.5]
    osc.type = 'sine'
    osc.frequency.setValueAtTime(baseFreqs[lane % 4], now)
    osc.frequency.exponentialRampToValueAtTime(baseFreqs[lane % 4] * 1.35, now + 0.035)

    gain.gain.setValueAtTime(isPerfect ? 0.075 : 0.045, now)
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.045)

    osc.connect(gain).connect(this.dryGain)
    osc.start(now)
    osc.stop(now + 0.05)
  }

  public playMissSound(): void {
    const ctx = this.getContext()
    if (!this.dryGain) return
    const now = ctx.currentTime

    const osc1 = ctx.createOscillator()
    const osc2 = ctx.createOscillator()
    const gain = ctx.createGain()

    osc1.type = 'sawtooth'
    osc2.type = 'sawtooth'
    osc1.frequency.setValueAtTime(115, now)
    osc2.frequency.setValueAtTime(123, now) // dissonant minor second buzz
    osc1.frequency.exponentialRampToValueAtTime(68, now + 0.22)
    osc2.frequency.exponentialRampToValueAtTime(72, now + 0.22)

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 500

    gain.gain.setValueAtTime(0.24, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25)

    osc1.connect(filter)
    osc2.connect(filter)
    filter.connect(gain).connect(this.dryGain)

    osc1.start(now)
    osc2.start(now)
    osc1.stop(now + 0.26)
    osc2.stop(now + 0.26)
  }

  public playStarChime(starNumber: number): void {
    const ctx = this.getContext()
    if (!this.dryGain || !this.convolver) return
    const now = ctx.currentTime
    const notes =
      starNumber === 1
        ? [72, 76]
        : starNumber === 2
          ? [72, 76, 79]
          : [72, 76, 79, 84]

    notes.forEach((midi, idx) => {
      const t = now + idx * 0.06
      this.playMusicBox(ctx, midiToFreq(midi), t, 0.35, 0.5)
    })
  }
}

export const soundEngine = new SoundEngine()
