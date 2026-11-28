/**
 * 合成音效：不依赖任何音频素材，全部由 WebAudio 现场合成。
 * 材质碰撞音、弹跳音、滚动噪声、界面点击、胜负提示音。
 */
type MaterialName = string

const MATERIAL_TONE: Record<string, number> = {
  rubber: 130,
  cardboard: 210,
  paper: 470,
  wood: 180,
  plastic: 660,
  fabric: 80,
  earth: 95,
  foam: 60,
  stone: 880,
  generic: 200,
}

export class GameAudio {
  enabled = true
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noise: AudioBuffer | null = null
  private rolling: { gain: GainNode; filter: BiquadFilterNode } | null = null
  private rollingSource: AudioBufferSourceNode | null = null

  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return
    }
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    this.ctx = new Ctor()
    this.master = this.ctx.createGain()
    this.master.gain.value = 0.55
    this.master.connect(this.ctx.destination)

    const length = Math.floor(this.ctx.sampleRate * 0.4)
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
    this.noise = buffer
  }

  setEnabled(on: boolean): void {
    this.enabled = on
    if (this.master) this.master.gain.value = on ? 0.55 : 0
    if (!on) this.stopRolling()
  }

  private ready(): AudioContext | null {
    if (!this.enabled) return null
    this.init()
    if (!this.ctx) return null
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    return this.ctx
  }

  click(): void {
    const ctx = this.ready()
    if (!ctx || !this.master) return
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(520, ctx.currentTime)
    osc.frequency.exponentialRampToValueAtTime(720, ctx.currentTime + 0.06)
    gain.gain.setValueAtTime(0.12, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08)
    osc.connect(gain).connect(this.master)
    osc.start()
    osc.stop(ctx.currentTime + 0.09)
  }

  tick(high = false): void {
    const ctx = this.ready()
    if (!ctx || !this.master) return
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    const f = high ? 880 : 620
    osc.frequency.setValueAtTime(f, ctx.currentTime)
    gain.gain.setValueAtTime(0.1, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12)
    osc.connect(gain).connect(this.master)
    osc.start()
    osc.stop(ctx.currentTime + 0.14)
  }

  /** 碰撞：材质决定音色，冲击力决定音量与低频抖动 */
  impact(material: MaterialName, strength: number): void {
    const ctx = this.ready()
    if (!ctx || !this.master || !this.noise) return
    const tone = MATERIAL_TONE[material] ?? MATERIAL_TONE.generic
    const power = Math.min(1, Math.max(0.15, strength / 9))
    const now = ctx.currentTime

    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.playbackRate.value = 1
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = tone * 1.6
    filter.Q.value = 0.7
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.55 * power, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18)
    src.connect(filter).connect(gain).connect(this.master)
    src.start(now)
    src.stop(now + 0.2)

    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(tone * 0.55, now)
    osc.frequency.exponentialRampToValueAtTime(tone * 0.3, now + 0.12)
    const ogain = ctx.createGain()
    ogain.gain.setValueAtTime(0.35 * power, now)
    ogain.gain.exponentialRampToValueAtTime(0.001, now + 0.14)
    osc.connect(ogain).connect(this.master)
    osc.start(now)
    osc.stop(now + 0.15)
  }

  /** 弹跳：随冲击力提高音高，带一点“噗” */
  bounce(strength: number): void {
    const ctx = this.ready()
    if (!ctx || !this.master) return
    const now = ctx.currentTime
    const base = 260 + Math.min(500, strength * 70)
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(base, now)
    osc.frequency.exponentialRampToValueAtTime(base * 1.4, now + 0.1)
    gain.gain.setValueAtTime(0.18, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16)
    osc.connect(gain).connect(this.master)
    osc.start(now)
    osc.stop(now + 0.18)
  }

  win(): void {
    const ctx = this.ready()
    if (!ctx || !this.master) return
    const now = ctx.currentTime
    ;[523, 659, 784, 1046].forEach((f, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = f
      const at = now + i * 0.09
      gain.gain.setValueAtTime(0.001, at)
      gain.gain.linearRampToValueAtTime(0.2, at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.22)
      osc.connect(gain).connect(this.master!)
      osc.start(at)
      osc.stop(at + 0.24)
    })
  }

  lose(): void {
    const ctx = this.ready()
    if (!ctx || !this.master) return
    const now = ctx.currentTime
    ;[392, 330, 262].forEach((f, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = f
      const at = now + i * 0.12
      gain.gain.setValueAtTime(0.001, at)
      gain.gain.linearRampToValueAtTime(0.16, at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.3)
      osc.connect(gain).connect(this.master!)
      osc.start(at)
      osc.stop(at + 0.32)
    })
  }

  tie(): void {
    const ctx = this.ready()
    if (!ctx || !this.master) return
    const now = ctx.currentTime
    ;[440, 440].forEach((f, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = f
      const at = now + i * 0.16
      gain.gain.setValueAtTime(0.001, at)
      gain.gain.linearRampToValueAtTime(0.15, at + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.3)
      osc.connect(gain).connect(this.master!)
      osc.start(at)
      osc.stop(at + 0.32)
    })
  }

  /** 滚动噪声：按速度调节音量，慢下来就安静 */
  startRolling(): void {
    const ctx = this.ready()
    if (!ctx || !this.master || !this.noise || this.rollingSource) return
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 420
    const gain = ctx.createGain()
    gain.gain.value = 0
    src.connect(filter).connect(gain).connect(this.master)
    src.start()
    this.rollingSource = src
    this.rolling = { gain, filter }
  }

  updateRolling(speed: number): void {
    if (!this.rolling || !this.ctx) return
    const g = Math.min(1, Math.max(0, speed / 7)) * 0.1
    this.rolling.gain.gain.setTargetAtTime(g, this.ctx.currentTime, 0.08)
    this.rolling.filter.frequency.setTargetAtTime(340 + speed * 30, this.ctx.currentTime, 0.1)
  }

  stopRolling(): void {
    if (this.rollingSource) {
      try {
        this.rollingSource.stop()
      } catch {
        /* already stopped */
      }
      this.rollingSource.disconnect()
      this.rollingSource = null
    }
    this.rolling = null
  }
}
