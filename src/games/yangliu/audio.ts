/** 轻量环境声：海浪底噪、风机、雨声和摆件反馈。没有素材，全部用 WebAudio 合成。 */

import { STORAGE } from './config'

function noiseBuffer(ctx: AudioContext, seconds = 2): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1
    last = (last + 0.02 * white) / 1.02
    data[i] = last * 3.5
  }
  return buf
}

export class OceanAudio {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private seaGain: GainNode | null = null
  private windGain: GainNode | null = null
  private rainGain: GainNode | null = null
  private started = false
  enabled = true

  constructor() {
    try {
      this.enabled = localStorage.getItem(STORAGE.sound) !== 'off'
    } catch {
      this.enabled = true
    }
  }

  unlock(): void {
    if (!this.enabled) return
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext()
      } catch {
        return
      }
      const ctx = this.ctx
      this.master = ctx.createGain()
      this.master.gain.value = 0.55
      this.master.connect(ctx.destination)
      const buf = noiseBuffer(ctx, 3)

      // 海浪
      const sea = ctx.createBufferSource()
      sea.buffer = buf
      sea.loop = true
      const seaFilter = ctx.createBiquadFilter()
      seaFilter.type = 'lowpass'
      seaFilter.frequency.value = 420
      const seaGain = ctx.createGain()
      seaGain.gain.value = 0.06
      sea.connect(seaFilter).connect(seaGain).connect(this.master)
      sea.start()
      this.seaGain = seaGain
      const lfo = ctx.createOscillator()
      lfo.frequency.value = 0.14
      const lfoGain = ctx.createGain()
      lfoGain.gain.value = 0.025
      lfo.connect(lfoGain).connect(seaGain.gain)
      lfo.start()

      // 风
      const wind = ctx.createBufferSource()
      wind.buffer = buf
      wind.loop = true
      const windFilter = ctx.createBiquadFilter()
      windFilter.type = 'bandpass'
      windFilter.frequency.value = 780
      windFilter.Q.value = 0.7
      const windGain = ctx.createGain()
      windGain.gain.value = 0.024
      wind.connect(windFilter).connect(windGain).connect(this.master)
      wind.start()
      this.windGain = windGain

      // 雨
      const rain = ctx.createBufferSource()
      rain.buffer = buf
      rain.loop = true
      const rainFilter = ctx.createBiquadFilter()
      rainFilter.type = 'highpass'
      rainFilter.frequency.value = 2600
      const rainGain = ctx.createGain()
      rainGain.gain.value = 0
      rain.connect(rainFilter).connect(rainGain).connect(this.master)
      rain.start()
      this.rainGain = rainGain
    }
    if (this.ctx?.state === 'suspended') void this.ctx.resume()
    this.started = true
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    try {
      localStorage.setItem(STORAGE.sound, on ? 'on' : 'off')
    } catch {
      /* ignore */
    }
    if (this.master) this.master.gain.value = on ? 0.55 : 0
    if (on) this.unlock()
  }

  place(kind: string): void {
    if (!this.ctx || !this.master || !this.enabled) return
    const ctx = this.ctx
    const t = ctx.currentTime
    if (kind === 'wind') {
      const src = ctx.createBufferSource()
      src.buffer = noiseBuffer(ctx, 0.4)
      const f = ctx.createBiquadFilter()
      f.type = 'bandpass'
      f.frequency.value = 640
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.16, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3)
      src.connect(f).connect(g).connect(this.master)
      src.start(t)
      src.stop(t + 0.35)
      return
    }
    if (kind === 'terra') {
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(110, t)
      osc.frequency.exponentialRampToValueAtTime(58, t + 0.25)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.2, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.3)
      osc.connect(g).connect(this.master)
      osc.start(t)
      osc.stop(t + 0.32)
      return
    }
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    const base = kind === 'warm' ? 460 : 330
    osc.frequency.setValueAtTime(base, t)
    osc.frequency.exponentialRampToValueAtTime(kind === 'warm' ? base * 1.6 : base * 0.72, t + 0.22)
    g.gain.setValueAtTime(0.16, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3)
    osc.connect(g).connect(this.master)
    osc.start(t)
    osc.stop(t + 0.32)
  }

  tick(): void {
    if (!this.ctx || !this.master || !this.enabled) return
    const t = this.ctx.currentTime
    const osc = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    osc.type = 'square'
    osc.frequency.value = 880
    g.gain.setValueAtTime(0.06, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08)
    osc.connect(g).connect(this.master)
    osc.start(t)
    osc.stop(t + 0.1)
  }

  startRelease(): void {
    if (!this.ctx || !this.enabled) return
    if (this.windGain) this.windGain.gain.value = 0.04
  }

  setRain(intensity: number): void {
    if (!this.ctx || !this.rainGain) return
    const target = Math.max(0, Math.min(0.12, intensity * 0.12))
    this.rainGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.4)
  }

  stopAmbience(): void {
    if (this.windGain) this.windGain.gain.value = 0.024
    this.setRain(0)
  }

  result(stars: number): void {
    if (!this.ctx || !this.master || !this.enabled) return
    const ctx = this.ctx
    const master = this.master
    const t0 = ctx.currentTime + 0.05
    const notes = stars >= 3 ? [523, 659, 784, 1046] : stars === 2 ? [523, 659, 784] : stars === 1 ? [440, 554] : [330, 294]
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = f
      const t = t0 + i * 0.09
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(0.15, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5)
      osc.connect(g).connect(master)
      osc.start(t)
      osc.stop(t + 0.55)
    })
  }

  get running(): boolean {
    return this.started
  }
}
