/**
 * 软体求解器：位置约束（PBD / XPBD 的简化版）＋ 子步 + 赛道碰撞。
 *
 * 约束只有两种，够用且稳：
 *   1. 边长约束 —— 三角形的三条边都在约束里，等于把每个三角形锁成刚性三角形（剪切、面积自然保住）；
 *   2. 抗弯约束 —— 每条内部边两侧的对顶点距离，管住「折起来」。刚度低，所以会弯、会皱。
 * 碰撞每子步做一次位置投影（陷进去就直接推出来），速度由位置变化反推，摩擦按库仑模型削切向速度。
 */
import { SoftTopology } from './mesh'

export interface ContactNormal {
  nx: number
  ny: number
  nz: number
  /** 这一子步是否发生接触 */
  hit: boolean
}

export interface SoftParams {
  /** 边长刚度（每次迭代消掉的比例） */
  edgeStiff: number
  /** 抗弯刚度 */
  bendStiff: number
  /** 每秒速度衰减（空气 + 材料内耗） */
  damping: number
  /** 库仑摩擦系数 */
  friction: number
  /** 子步数 */
  substeps: number
  /** 约束迭代次数 */
  iterations: number
}

export const DEFAULT_PARAMS: SoftParams = {
  edgeStiff: 0.82,
  bendStiff: 0.26,
  damping: 0.9,
  friction: 0.5,
  substeps: 6,
  iterations: 2,
}

/** 赛道碰撞回调：给质点位置和半径，返回需要沿法线推出的距离（≤0 表示没接触） */
export type CollideFn = (px: number, py: number, pz: number, radius: number, out: ContactNormal) => number

export class SoftSolver {
  readonly topo: SoftTopology
  readonly pos: Float32Array
  readonly vel: Float32Array
  private readonly prev: Float32Array
  private readonly invMass: Float32Array
  private readonly contact: Float32Array
  private readonly restEdge: Float32Array
  private readonly restBend: Float32Array
  params: SoftParams
  /** 这一子步接触点数 */
  contacts = 0
  /** 本帧最猛的一次撞击（接触法线上的接近速度），给粒子/音效用；没有撞击时 speed = 0 */
  readonly impact = { speed: 0, x: 0, y: 0, ny: 1 }

  constructor(topo: SoftTopology, mass: number, params: Partial<SoftParams> = {}) {
    this.topo = topo
    this.params = { ...DEFAULT_PARAMS, ...params }
    const n = topo.n
    this.pos = new Float32Array(n * 3)
    this.vel = new Float32Array(n * 3)
    this.prev = new Float32Array(n * 3)
    this.contact = new Float32Array(n * 3)
    this.invMass = new Float32Array(n)
    // 质量下限：细长条尖端的分块面积很小，不设下限的话尖端几乎没有质量，
    // 一碰就被推飞、整片像纸一样翻卷。取平均质量的 60% 兜底，手感更接近实体。
    const mAvg = mass / n
    for (let i = 0; i < n; i++) this.invMass[i] = 1 / Math.max(mass * topo.weight[i], mAvg * 0.6)

    const rest = topo.rest
    const edges = topo.edges
    this.restEdge = new Float32Array(edges.length / 2)
    for (let e = 0, k = 0; e < edges.length; e += 2, k++) {
      const a = edges[e]
      const b = edges[e + 1]
      this.restEdge[k] = Math.hypot(
        rest[b * 3] - rest[a * 3],
        rest[b * 3 + 1] - rest[a * 3 + 1],
        rest[b * 3 + 2] - rest[a * 3 + 2],
      )
    }
    const bends = topo.bends
    this.restBend = new Float32Array(bends.length / 4)
    for (let e = 0, k = 0; e < bends.length; e += 4, k++) {
      const a = bends[e]
      const b = bends[e + 1]
      this.restBend[k] = Math.hypot(
        rest[b * 3] - rest[a * 3],
        rest[b * 3 + 1] - rest[a * 3 + 1],
        rest[b * 3 + 2] - rest[a * 3 + 2],
      )
    }
  }

  /** 用局部静止坐标 + 旋转 + 平移初始化 */
  reset(q: { x: number; y: number; z: number; w: number }, ox: number, oy: number, oz: number): void {
    const qx = q.x
    const qy = q.y
    const qz = q.z
    const qw = q.w
    const m0 = 1 - 2 * (qy * qy + qz * qz)
    const m1 = 2 * (qx * qy - qz * qw)
    const m2 = 2 * (qx * qz + qy * qw)
    const m3 = 2 * (qx * qy + qz * qw)
    const m4 = 1 - 2 * (qx * qx + qz * qz)
    const m5 = 2 * (qy * qz - qx * qw)
    const m6 = 2 * (qx * qz - qy * qw)
    const m7 = 2 * (qy * qz + qx * qw)
    const m8 = 1 - 2 * (qx * qx + qy * qy)
    const r = this.topo.rest
    for (let i = 0; i < this.topo.n; i++) {
      const lx = r[i * 3]
      const ly = r[i * 3 + 1]
      const lz = r[i * 3 + 2]
      this.pos[i * 3] = ox + m0 * lx + m1 * ly + m2 * lz
      this.pos[i * 3 + 1] = oy + m3 * lx + m4 * ly + m5 * lz
      this.pos[i * 3 + 2] = oz + m6 * lx + m7 * ly + m8 * lz
    }
    this.vel.fill(0)
    this.contact.fill(0)
    this.contacts = 0
  }

  /** 推进一个子步组：积分 → 约束 → 碰撞 → 速度反推 → 摩擦 */
  step(dt: number, collide: CollideFn, gravity = 9.8): void {
    const sub = this.params.substeps
    const h = dt / sub
    const p = this.params
    const n = this.topo.n
    this.impact.speed = 0
    for (let s = 0; s < sub; s++) {
      this.prev.set(this.pos)
      for (let i = 0; i < n; i++) {
        this.vel[i * 3 + 1] -= gravity * h
        this.pos[i * 3] += this.vel[i * 3] * h
        this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * h
        this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * h
      }
      for (let it = 0; it < p.iterations; it++) {
        this.solveEdges(p.edgeStiff)
        this.solveBends(p.bendStiff)
      }
      this.collideAll(collide)
      const inv = 1 / h
      for (let i = 0; i < n * 3; i++) this.vel[i] = (this.pos[i] - this.prev[i]) * inv
      this.applyFriction(gravity, h)
      const damp = Math.exp(-p.damping * h)
      for (let i = 0; i < n * 3; i++) this.vel[i] *= damp
      this.contact.fill(0)
    }
  }

  private solveEdges(stiff: number): void {
    const edges = this.topo.edges
    const pos = this.pos
    const im = this.invMass
    const rest = this.restEdge
    for (let e = 0, k = 0; e < edges.length; e += 2, k++) {
      const a = edges[e]
      const b = edges[e + 1]
      const ax = pos[a * 3]
      const ay = pos[a * 3 + 1]
      const az = pos[a * 3 + 2]
      const dx = pos[b * 3] - ax
      const dy = pos[b * 3 + 1] - ay
      const dz = pos[b * 3 + 2] - az
      const len = Math.hypot(dx, dy, dz) || 1e-9
      const c = (len - rest[k]) * stiff
      const wa = im[a]
      const wb = im[b]
      const q = c / ((wa + wb) * len)
      pos[a * 3] += dx * q * wa
      pos[a * 3 + 1] += dy * q * wa
      pos[a * 3 + 2] += dz * q * wa
      pos[b * 3] -= dx * q * wb
      pos[b * 3 + 1] -= dy * q * wb
      pos[b * 3 + 2] -= dz * q * wb
    }
  }

  private solveBends(stiff: number): void {
    const bends = this.topo.bends
    const pos = this.pos
    const im = this.invMass
    const rest = this.restBend
    for (let e = 0, k = 0; e < bends.length; e += 4, k++) {
      const a = bends[e]
      const b = bends[e + 1]
      const dx = pos[b * 3] - pos[a * 3]
      const dy = pos[b * 3 + 1] - pos[a * 3 + 1]
      const dz = pos[b * 3 + 2] - pos[a * 3 + 2]
      const len = Math.hypot(dx, dy, dz) || 1e-9
      const c = (len - rest[k]) * stiff
      const wa = im[a]
      const wb = im[b]
      const q = c / ((wa + wb) * len)
      pos[a * 3] += dx * q * wa
      pos[a * 3 + 1] += dy * q * wa
      pos[a * 3 + 2] += dz * q * wa
      pos[b * 3] -= dx * q * wb
      pos[b * 3 + 1] -= dy * q * wb
      pos[b * 3 + 2] -= dz * q * wb
    }
  }

  private collideAll(collide: CollideFn): void {
    const n = this.topo.n
    const thick = this.topo.thick
    const out: ContactNormal = { nx: 0, ny: 0, nz: 0, hit: false }
    let hits = 0
    for (let i = 0; i < n; i++) {
      const depth = collide(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2], thick[i], out)
      if (!out.hit || depth <= 0) continue
      // 撞击强度：撞上来那一瞬间沿法线向里的速度（软体要拿它出粒子、出声）
      const vn = -(this.vel[i * 3] * out.nx + this.vel[i * 3 + 1] * out.ny + this.vel[i * 3 + 2] * out.nz)
      if (vn > this.impact.speed) {
        this.impact.speed = vn
        this.impact.x = this.pos[i * 3]
        this.impact.y = this.pos[i * 3 + 1]
        this.impact.ny = out.ny
      }
      // 深穿时不要一帧推太多，靠子步慢慢挤出来
      const push = depth > 0.025 ? 0.025 : depth
      this.pos[i * 3] += out.nx * push
      this.pos[i * 3 + 1] += out.ny * push
      this.pos[i * 3 + 2] += out.nz * push
      this.contact[i * 3] = out.nx
      this.contact[i * 3 + 1] = out.ny
      this.contact[i * 3 + 2] = out.nz
      hits += 1
    }
    this.contacts = hits
  }

  private applyFriction(gravity: number, h: number): void {
    const n = this.topo.n
    const drop = this.params.friction * gravity * h
    for (let i = 0; i < n; i++) {
      const cx = this.contact[i * 3]
      const cy = this.contact[i * 3 + 1]
      const cz = this.contact[i * 3 + 2]
      if (cx === 0 && cy === 0 && cz === 0) continue
      let vx = this.vel[i * 3]
      let vy = this.vel[i * 3 + 1]
      let vz = this.vel[i * 3 + 2]
      const vn = vx * cx + vy * cy + vz * cz
      if (vn < 0) {
        vx -= cx * vn
        vy -= cy * vn
        vz -= cz * vn
      }
      const vn2 = vx * cx + vy * cy + vz * cz
      let tx = vx - cx * vn2
      let ty = vy - cy * vn2
      let tz = vz - cz * vn2
      const tl = Math.hypot(tx, ty, tz)
      if (tl > 1e-6) {
        const k = tl <= drop ? 0 : (tl - drop) / tl
        const still = tl < 0.035 ? 0.5 : 1
        tx *= k * still
        ty *= k * still
        tz *= k * still
      }
      this.vel[i * 3] = tx + cx * Math.max(0, vn2)
      this.vel[i * 3 + 1] = ty + cy * Math.max(0, vn2)
      this.vel[i * 3 + 2] = tz + cz * Math.max(0, vn2)
    }
  }

  center(out: { x: number; y: number; z: number }): void {
    let x = 0
    let y = 0
    let z = 0
    const n = this.topo.n
    for (let i = 0; i < n; i++) {
      x += this.pos[i * 3]
      y += this.pos[i * 3 + 1]
      z += this.pos[i * 3 + 2]
    }
    out.x = x / n
    out.y = y / n
    out.z = z / n
  }

  centerSpeed(): number {
    let vx = 0
    let vy = 0
    let vz = 0
    const n = this.topo.n
    for (let i = 0; i < n; i++) {
      vx += this.vel[i * 3]
      vy += this.vel[i * 3 + 1]
      vz += this.vel[i * 3 + 2]
    }
    return Math.hypot(vx / n, vy / n, vz / n)
  }

  /** 各质点相对质心的乱动量：判断「还在自己扭」用 */
  jitter(): number {
    let vx = 0
    let vy = 0
    let vz = 0
    const n = this.topo.n
    for (let i = 0; i < n; i++) {
      vx += this.vel[i * 3]
      vy += this.vel[i * 3 + 1]
      vz += this.vel[i * 3 + 2]
    }
    vx /= n
    vy /= n
    vz /= n
    let s = 0
    for (let i = 0; i < n; i++) {
      s += Math.hypot(this.vel[i * 3] - vx, this.vel[i * 3 + 1] - vy, this.vel[i * 3 + 2] - vz)
    }
    return s / n
  }

  maxSpeed(): number {
    let m = 0
    const n = this.topo.n
    for (let i = 0; i < n; i++) {
      const s = Math.hypot(this.vel[i * 3], this.vel[i * 3 + 1], this.vel[i * 3 + 2])
      if (s > m) m = s
    }
    return m
  }

  minY(): number {
    let m = Infinity
    const n = this.topo.n
    for (let i = 0; i < n; i++) m = Math.min(m, this.pos[i * 3 + 1])
    return m
  }

  resetVelocity(): void {
    this.vel.fill(0)
  }
}
