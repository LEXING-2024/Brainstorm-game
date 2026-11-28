/** 第 03 期音效：WebAudio 现场合成，没有音频素材。 */

export class FlueAudio {
  enabled = true
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noise: AudioBuffer | null = null
  private bed: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null

  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return
    }
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    this.ctx = new Ctor()
    this.master = this.ctx.createGain()
    this.master.gain.value = this.enabled ? 0.55 : 0
    this.master.connect(this.ctx.destination)
    const len = Math.floor(this.ctx.sampleRate * 1.2)
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1
      last = last * 0.92 + white * 0.08
      data[i] = last * 3.2
    }
    this.noise = buffer
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    if (this.master) this.master.gain.value = on ? 0.55 : 0
    if (!on) this.stopBed()
  }

  private ready(): AudioContext | null {
    if (!this.enabled) return null
    this.init()
    if (!this.ctx) return null
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    return this.ctx
  }

  private tone(freq: number, type: OscillatorType, dur: number, gain: number, endFreq?: number, delay = 0): void {
    const ctx = this.ready()
    if (!ctx || !this.master) return
    const at = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, at)
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, at + dur)
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(gain, at + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
    osc.connect(g).connect(this.master)
    osc.start(at)
    osc.stop(at + dur + 0.05)
  }

  click(): void {
    this.tone(560, 'square', 0.06, 0.09, 720)
  }

  place(): void {
    this.tone(260, 'triangle', 0.12, 0.13, 380)
    this.tone(520, 'sine', 0.1, 0.06, 700, 0.02)
  }

  rotate(): void {
    this.tone(420, 'square', 0.05, 0.08, 340)
  }

  undo(): void {
    this.tone(340, 'triangle', 0.1, 0.08, 240)
  }

  tick(high = false): void {
    this.tone(high ? 880 : 620, 'triangle', 0.11, 0.08)
  }

  release(): void {
    const ctx = this.ready()
    if (!ctx || !this.master || !this.noise) return
    const now = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(240, now)
    filter.frequency.exponentialRampToValueAtTime(680, now + 1.2)
    filter.Q.value = 0.8
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(0.16, now + 0.25)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 1.8)
    src.connect(filter).connect(g).connect(this.master)
    src.start(now)
    src.stop(now + 1.9)
  }

  star(count: number): void {
    const notes = [523, 659, 784, 1046]
    for (let i = 0; i < Math.min(count, 3); i++) this.tone(notes[i], 'triangle', 0.22, 0.12, undefined, i * 0.1)
    if (count >= 3) this.tone(1318, 'sine', 0.3, 0.1, undefined, 0.3)
  }

  fail(): void {
    this.tone(392, 'sine', 0.2, 0.1, 330, 0)
    this.tone(262, 'sine', 0.32, 0.1, 220, 0.14)
  }

  /** 释放阶段的低频风床 */
  startBed(): void {
    const ctx = this.ready()
    if (!ctx || !this.master || !this.noise || this.bed) return
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 320
    const gain = ctx.createGain()
    gain.gain.value = 0
    src.connect(filter).connect(gain).connect(this.master)
    src.start()
    gain.gain.setTargetAtTime(0.05, ctx.currentTime, 0.4)
    this.bed = { src, gain, filter }
  }

  setBed(intensity: number): void {
    if (!this.bed || !this.ctx) return
    const g = Math.min(0.09, Math.max(0.015, intensity))
    this.bed.gain.gain.setTargetAtTime(g, this.ctx.currentTime, 0.2)
    this.bed.filter.frequency.setTargetAtTime(220 + intensity * 2600, this.ctx.currentTime, 0.3)
  }

  stopBed(): void {
    if (!this.bed) return
    try {
      this.bed.src.stop()
    } catch {
      /* 已停 */
    }
    this.bed.src.disconnect()
    this.bed = null
  }
}
