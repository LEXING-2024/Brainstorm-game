/**
 * 基础数学库：二维向量、随机数、常用插值。
 * 物理引擎与游戏逻辑共用，不依赖 DOM。
 */

export interface Vec2 {
  x: number
  y: number
}

export const vec2 = (x = 0, y = 0): Vec2 => ({ x, y })
export const vclone = (a: Vec2): Vec2 => ({ x: a.x, y: a.y })
export const vadd = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y })
export const vsub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y })
export const vscale = (a: Vec2, s: number): Vec2 => ({ x: a.x * s, y: a.y * s })
export const vdot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y
export const vcross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x
export const vlen2 = (a: Vec2): number => a.x * a.x + a.y * a.y
export const vlen = (a: Vec2): number => Math.hypot(a.x, a.y)
export const vperp = (a: Vec2): Vec2 => ({ x: -a.y, y: a.x })
export const vneg = (a: Vec2): Vec2 => ({ x: -a.x, y: -a.y })

export function vnorm(a: Vec2): Vec2 {
  const l = Math.hypot(a.x, a.y)
  if (l < 1e-9) return { x: 1, y: 0 }
  return { x: a.x / l, y: a.y / l }
}

export function vrotate(a: Vec2, angle: number): Vec2 {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return { x: a.x * c - a.y * s, y: a.x * s + a.y * c }
}

export function vrotateInv(a: Vec2, angle: number): Vec2 {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return { x: a.x * c + a.y * s, y: -a.x * s + a.y * c }
}

/** 标量角速度 × 半径向量（ω × r） */
export const crossSV = (s: number, v: Vec2): Vec2 => ({ x: -s * v.y, y: s * v.x })

export const TAU = Math.PI * 2
export const DEG = Math.PI / 180

export const clamp = (v: number, min: number, max: number): number =>
  v < min ? min : v > max ? max : v

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t

export const smoothstep = (t: number): number => {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

export const sign = (v: number): number => (v < 0 ? -1 : v > 0 ? 1 : 0)

/** 将数值按指数速率逼近目标（每帧调用） */
export const approach = (current: number, target: number, rate: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-rate * dt))

export const wrapAngle = (a: number): number => {
  const t = TAU
  return ((a % t) + t) % t
}

/** 确定性随机数（mulberry32），同一 seed 结果完全可复现 */
export class RNG {
  private state: number

  constructor(seed = 1) {
    this.state = seed >>> 0
    if (this.state === 0) this.state = 0x9e3779b9
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0
    let t = this.state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next()
  }

  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1))
  }

  pick<T>(list: T[]): T {
    return list[Math.min(list.length - 1, Math.floor(this.next() * list.length))]
  }

  /** 近似正态分布（12 次均匀分布叠加） */
  gauss(mean = 0, std = 1): number {
    let sum = 0
    for (let i = 0; i < 4; i++) sum += this.next()
    return mean + std * (sum - 2) / 0.577
  }

  chance(p: number): boolean {
    return this.next() < p
  }
}
