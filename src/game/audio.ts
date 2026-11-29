export type Sfx =
  | 'gun'
  | 'step'
  | 'smooth'
  | 'stumble'
  | 'jump'
  | 'clip'
  | 'finish'
  | 'false'
  | 'land'

/**
 * Small synthesized set. No samples, so the game stays a static site
 * and the sounds are original.
 */
export class AudioBus {
  muted: boolean
  private ctx: AudioContext | null = null
  private master: GainNode | null = null

  constructor(muted: boolean) {
    this.muted = muted
  }

  unlock() {
    this.ensure()
  }

  toggle() {
    this.muted = !this.muted
    this.applyMute()
    return this.muted
  }

  play(name: Sfx) {
    const ctx = this.ensure()
    if (!ctx || this.muted) return
    const now = ctx.currentTime
    if (name === 'gun') this.gun(ctx, now)
    else if (name === 'step') this.noise(ctx, now, 0.045, 900, 0.08)
    else if (name === 'smooth') this.tone(ctx, now, 740, 0.04, 'sine', 0.04)
    else if (name === 'stumble') this.tone(ctx, now, 110, 0.16, 'triangle', 0.1)
    else if (name === 'jump') this.sweep(ctx, now, 220, 640, 0.12, 0.05)
    else if (name === 'clip') {
      this.tone(ctx, now, 180, 0.12, 'square', 0.05)
      this.noise(ctx, now, 0.1, 400, 0.1)
    } else if (name === 'finish') {
      this.tone(ctx, now, 523, 0.09, 'sine', 0.06)
      this.tone(ctx, now + 0.1, 659, 0.09, 'sine', 0.06)
      this.tone(ctx, now + 0.2, 784, 0.16, 'sine', 0.07)
    } else if (name === 'false') this.tone(ctx, now, 98, 0.32, 'square', 0.06)
    else if (name === 'land') this.noise(ctx, now, 0.12, 280, 0.1)
  }

  private ensure() {
    if (this.ctx) return this.ctx
    const Ctx = window.AudioContext
    if (!Ctx) return null
    const ctx = new Ctx()
    const master = ctx.createGain()
    master.gain.value = this.muted ? 0 : 0.35
    master.connect(ctx.destination)
    this.ctx = ctx
    this.master = master
    return ctx
  }

  private applyMute() {
    if (!this.master || !this.ctx) return
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.35, this.ctx.currentTime, 0.02)
  }

  private tone(
    ctx: AudioContext,
    when: number,
    freq: number,
    duration: number,
    type: OscillatorType,
    gain: number,
  ) {
    const osc = ctx.createOscillator()
    const amp = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, when)
    amp.gain.setValueAtTime(gain, when)
    amp.gain.exponentialRampToValueAtTime(0.001, when + duration)
    osc.connect(amp)
    amp.connect(this.master!)
    osc.start(when)
    osc.stop(when + duration + 0.02)
  }

  private noise(ctx: AudioContext, when: number, duration: number, freq: number, gain: number) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration))
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    const source = ctx.createBufferSource()
    source.buffer = buffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = freq
    const amp = ctx.createGain()
    amp.gain.setValueAtTime(gain, when)
    amp.gain.exponentialRampToValueAtTime(0.001, when + duration)
    source.connect(filter)
    filter.connect(amp)
    amp.connect(this.master!)
    source.start(when)
    source.stop(when + duration + 0.02)
  }

  private sweep(ctx: AudioContext, when: number, from: number, to: number, duration: number, gain: number) {
    const osc = ctx.createOscillator()
    const amp = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(from, when)
    osc.frequency.exponentialRampToValueAtTime(to, when + duration)
    amp.gain.setValueAtTime(gain, when)
    amp.gain.exponentialRampToValueAtTime(0.001, when + duration)
    osc.connect(amp)
    amp.connect(this.master!)
    osc.start(when)
    osc.stop(when + duration + 0.02)
  }

  private gun(ctx: AudioContext, when: number) {
    this.noise(ctx, when, 0.18, 1400, 0.18)
    this.tone(ctx, when, 140, 0.2, 'sine', 0.1)
  }
}
