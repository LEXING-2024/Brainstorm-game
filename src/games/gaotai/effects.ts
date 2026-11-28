/**
 * 纯视觉粒子：不参与物理，只做冲击尘土、材质碎屑、结算彩带。
 */
import { RNG } from '../../core/math'

export interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  size: number
  color: string
  gravity: number
  drag: number
  shape: 'dot' | 'chip' | 'ring'
  rot: number
  spin: number
}

const MATERIAL_COLORS: Record<string, string[]> = {
  rubber: ['#ef5b5b', '#ffb3a7', '#8c3b3b'],
  cardboard: ['#d8a86b', '#f0cd9a', '#8a6234'],
  paper: ['#ffe9b0', '#ffd447', '#b58a2c'],
  wood: ['#b58450', '#e0b078', '#7a5330'],
  plastic: ['#8fd3c7', '#4fb3a3', '#d7f5ef'],
  fabric: ['#5a8dee', '#9db9ff', '#2f4a8a'],
  earth: ['#b08a5a', '#d7b98a', '#6f5335'],
  stone: ['#a7a7a7', '#d6d6d6', '#6c6c6c'],
  foam: ['#ffd1dc', '#fff0f3', '#e59aae'],
  default: ['#ffd447', '#ff8a5c', '#f6f1e7'],
}

export class ParticleField {
  readonly particles: Particle[] = []
  private rng = new RNG(12345)
  max = 160

  private spawn(p: Particle): void {
    if (this.particles.length >= this.max) this.particles.shift()
    this.particles.push(p)
  }

  spawnImpact(x: number, y: number, strength: number, material: string): void {
    const colors = MATERIAL_COLORS[material] ?? MATERIAL_COLORS.default
    const count = Math.min(22, 5 + Math.round(strength * 2.2))
    const speed = Math.min(9, 1.4 + strength * 0.55)
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI * 0.9 + this.rng.next() * Math.PI * 1.2
      const v = speed * (0.35 + this.rng.next() * 0.9)
      this.spawn({
        x: x + this.rng.range(-0.04, 0.04),
        y: y + 0.01,
        vx: Math.cos(angle) * v,
        vy: Math.abs(Math.sin(angle)) * v,
        life: 0.5,
        maxLife: this.rng.range(0.35, 0.8),
        size: this.rng.range(0.012, 0.032),
        color: this.rng.pick(colors),
        gravity: 5.5,
        drag: 0.6,
        shape: this.rng.chance(0.25) ? 'chip' : 'dot',
        rot: this.rng.range(0, Math.PI * 2),
        spin: this.rng.range(-10, 10),
      })
    }
  }

  spawnDust(x: number, y: number, dir: number, material = 'earth'): void {
    const colors = MATERIAL_COLORS[material] ?? MATERIAL_COLORS.default
    for (let i = 0; i < 5; i++) {
      this.spawn({
        x,
        y,
        vx: dir * this.rng.range(0.2, 0.7),
        vy: this.rng.range(0.1, 0.5),
        life: 0.3,
        maxLife: this.rng.range(0.25, 0.5),
        size: this.rng.range(0.03, 0.06),
        color: colors[2] ?? colors[0],
        gravity: 0.6,
        drag: 1.4,
        shape: 'dot',
        rot: 0,
        spin: 0,
      })
    }
  }

  spawnConfetti(x: number, y: number): void {
    const colors = ['#ff5c39', '#ffc53d', '#2bb3a3', '#4b7bec', '#ff8fab']
    for (let i = 0; i < 26; i++) {
      this.spawn({
        x: x + this.rng.range(-0.2, 0.2),
        y,
        vx: this.rng.range(-3, 3),
        vy: this.rng.range(2, 6),
        life: 1.2,
        maxLife: this.rng.range(0.9, 1.6),
        size: this.rng.range(0.02, 0.045),
        color: this.rng.pick(colors),
        gravity: 3,
        drag: 0.4,
        shape: 'chip',
        rot: this.rng.range(0, 6.28),
        spin: this.rng.range(-8, 8),
      })
    }
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]
      p.life -= dt
      if (p.life <= 0) {
        this.particles.splice(i, 1)
        continue
      }
      p.vy -= p.gravity * dt
      const damp = Math.max(0, 1 - p.drag * dt)
      p.vx *= damp
      p.vy *= damp
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.rot += p.spin * dt
    }
  }

  clear(): void {
    this.particles.length = 0
  }

  draw(
    ctx: CanvasRenderingContext2D,
    project: (x: number, y: number) => [number, number],
    ppm: number,
  ): void {
    for (const p of this.particles) {
      const [sx, sy] = project(p.x, p.y)
      const a = Math.max(0, Math.min(1, p.life / p.maxLife))
      ctx.globalAlpha = a
      ctx.fillStyle = p.color
      if (p.shape === 'chip') {
        ctx.save()
        ctx.translate(sx, sy)
        ctx.rotate(p.rot)
        ctx.fillRect((-p.size * ppm) / 2, (-p.size * ppm) / 2, p.size * ppm, p.size * ppm * 0.45)
        ctx.restore()
      } else {
        ctx.beginPath()
        ctx.arc(sx, sy, Math.max(0.8, p.size * ppm * 0.5), 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1
  }
}
