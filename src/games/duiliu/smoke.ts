/**
 * 烟浓度场：半拉格朗日平流 + 扩散 + 衰减 + 顶部出口抽吸。
 *
 * 气流是静态的（布局不可逆），所以平流用的回溯采样表只算一次；
 * 每一步只是查表 + 双线性插值，80 × 40 的网格跑 60 帧毫无压力。
 */

import { PHYS, MAP } from './config'
import { cellCenterX, cellCenterY, idxOf, insideGrid } from './field'
import type { FlowField, LevelDef, RunResult, ZoneResult } from './types'

const { cols, rows, cell } = MAP
const N = cols * rows

interface EmissionCell {
  k: number
  w: number
  s: number
}

export class SmokeSim {
  readonly field: FlowField
  readonly level: LevelDef
  private c: Float32Array
  private next: Float32Array
  private sample: Int32Array
  private weight: Float32Array
  private stuck: Uint8Array
  private emitCells: EmissionCell[]
  private emitSum: number[] = []
  private rng: () => number
  private dt: number
  emitted = 0
  lost = 0
  peak = 0
  time = 0
  readonly duration: number

  constructor(level: LevelDef, field: FlowField, seed = 1, dt = PHYS.previewDt) {
    this.level = level
    this.field = field
    this.dt = dt
    this.duration = 15
    this.c = new Float32Array(N)
    this.next = new Float32Array(N)
    this.sample = new Int32Array(N * 4)
    this.weight = new Float32Array(N * 4)
    this.stuck = new Uint8Array(N)
    this.rng = mulberry32(seed)
    this.emitCells = []
    this.buildEmission()
    this.buildAdvection()
  }

  reset(): void {
    this.c.fill(0)
    this.next.fill(0)
    this.emitted = 0
    this.lost = 0
    this.peak = 0
    this.time = 0
  }

  private buildEmission(): void {
    const r = PHYS.emissionRadius
    const sigma = r * 0.55
    const sources = this.level.sources?.length ? this.level.sources : [this.level.source]
    this.emitSum = sources.map(() => 0)
    this.emitCells = []
    sources.forEach((src, s) => {
      const sx = src.x
      const sy = src.y
      for (let j = 0; j < rows; j++) {
        const y = cellCenterY(j)
        if (Math.abs(y - sy) > r * 2) continue
        for (let i = 1; i < cols - 1; i++) {
          const x = cellCenterX(i)
          if (Math.abs(x - sx) > r * 2) continue
          const d2 = (x - sx) * (x - sx) + (y - sy) * (y - sy)
          if (d2 > r * r) continue
          const k = idxOf(i, j)
          if (this.field.solid[k]) continue
          const w = Math.exp(-d2 / (2 * sigma * sigma))
          this.emitCells.push({ k, w, s })
          this.emitSum[s] += w
        }
      }
    })
    for (let s = 0; s < this.emitSum.length; s++) this.emitSum[s] = Math.max(1e-6, this.emitSum[s])
  }

  private buildAdvection(): void {
    const { vx, vy, solid } = this.field
    const dt = this.dt
    for (let j = 0; j <= rows - 3; j++) {
      for (let i = 1; i <= cols - 2; i++) {
        const k = idxOf(i, j)
        if (solid[k]) continue
        const cx = cellCenterX(i)
        const cy = cellCenterY(j)
        const sx = cx - vx[k] * dt
        const sy = cy - (vy[k] - PHYS.buoyancy) * dt

        // 不能穿过实心墙采样
        let blocked = false
        for (let s = 1; s <= 3; s++) {
          const t = s / 3
          const px = cx + (sx - cx) * t
          const py = cy + (sy - cy) * t
          const ii = Math.floor(px / cell)
          const jj = Math.floor(py / cell)
          if (!insideGrid(ii, jj) || solid[idxOf(ii, jj)]) {
            blocked = true
            break
          }
        }
        if (blocked) {
          this.stuck[k] = 1
          this.sample[k * 4] = k
          this.weight[k * 4] = 1
          this.weight[k * 4 + 1] = 0
          this.weight[k * 4 + 2] = 0
          this.weight[k * 4 + 3] = 0
          continue
        }

        const fx = sx / cell - 0.5
        const fy = sy / cell - 0.5
        let i0 = Math.floor(fx)
        let j0 = Math.floor(fy)
        i0 = Math.max(1, Math.min(cols - 2, i0))
        j0 = Math.max(0, Math.min(rows - 3, j0))
        const tx = Math.max(0, Math.min(1, fx - i0))
        const ty = Math.max(0, Math.min(1, fy - j0))

        const base = k * 4
        const corners: Array<[number, number, number]> = [
          [i0, j0, (1 - tx) * (1 - ty)],
          [i0 + 1, j0, tx * (1 - ty)],
          [i0, j0 + 1, (1 - tx) * ty],
          [i0 + 1, j0 + 1, tx * ty],
        ]
        let wsum = 0
        for (let q = 0; q < 4; q++) {
          const [ii, jj, w] = corners[q]
          const kk = idxOf(ii, jj)
          this.sample[base + q] = kk
          this.weight[base + q] = solid[kk] ? 0 : w
          wsum += this.weight[base + q]
        }
        if (wsum < 0.02) {
          this.sample[base] = k
          this.weight[base] = 1
          this.weight[base + 1] = 0
          this.weight[base + 2] = 0
          this.weight[base + 3] = 0
          this.stuck[k] = 1
        } else {
          for (let q = 0; q < 4; q++) this.weight[base + q] /= wsum
        }
      }
    }
  }

  /** 推进一个固定步长 */
  step(dt = this.dt): void {
    this.time += dt
    const { solid } = this.field
    const c = this.c
    const next = this.next

    // 1. 平流
    for (let j = 0; j <= rows - 3; j++) {
      for (let i = 1; i <= cols - 2; i++) {
        const k = idxOf(i, j)
        if (solid[k]) {
          next[k] = 0
          continue
        }
        if (this.stuck[k]) {
          next[k] = c[k]
          continue
        }
        const base = k * 4
        next[k] =
          c[this.sample[base]] * this.weight[base] +
          c[this.sample[base + 1]] * this.weight[base + 1] +
          c[this.sample[base + 2]] * this.weight[base + 2] +
          c[this.sample[base + 3]] * this.weight[base + 3]
      }
    }

    // 2. 扩散（四邻平均，实心邻居用自己补齐）
    const kDiff = 1 - Math.exp(-PHYS.diffusion * dt)
    for (let j = 1; j <= rows - 3; j++) {
      for (let i = 1; i <= cols - 2; i++) {
        const k = idxOf(i, j)
        if (solid[k]) {
          c[k] = 0
          continue
        }
        const self = next[k]
        let sum = self
        let count = 1
        const left = idxOf(i - 1, j)
        const right = idxOf(i + 1, j)
        const up = idxOf(i, j - 1)
        const down = idxOf(i, j + 1)
        if (!solid[left]) {
          sum += next[left]
          count++
        }
        if (!solid[right]) {
          sum += next[right]
          count++
        }
        if (!solid[up]) {
          sum += next[up]
          count++
        }
        if (!solid[down]) {
          sum += next[down]
          count++
        }
        c[k] = self + kDiff * (sum / count - self)
      }
    }

    // 3. 烟源（带 ±2 px 的抖动，避免每一局像素级复刻；多源关每个源都满发射）
    const sources = this.level.sources?.length ? this.level.sources : [this.level.source]
    const jitterX = sources.map(() => (this.rng() - 0.5) * 4)
    const jitterY = sources.map(() => (this.rng() - 0.5) * 4)
    const add = PHYS.emissionRate * dt
    this.emitted += add * sources.length
    for (const e of this.emitCells) {
      const src = sources[e.s]
      if (!src) continue
      const i = e.k % cols
      const j = Math.floor(e.k / cols)
      if (Math.abs(cellCenterX(i) - src.x - jitterX[e.s]) > PHYS.emissionRadius + 3) continue
      if (Math.abs(cellCenterY(j) - src.y - jitterY[e.s]) > PHYS.emissionRadius + 3) continue
      c[e.k] += (add * e.w) / this.emitSum[e.s]
    }

    // 4. 衰减 + 顶部出口抽吸（顶排是格栅，烟到第 1 行就被抽走；封顶关没有抽吸）
    const decay = Math.exp(-PHYS.decay * dt)
    if (!this.level.sealed) {
      const vent = 1 - Math.exp(-PHYS.ventLoss * dt)
      for (let i = 1; i <= cols - 2; i++) {
        const k = idxOf(i, 1)
        if (solid[k]) continue
        const gone = c[k] * vent
        this.lost += gone
        c[k] -= gone
      }
    }
    for (let j = 0; j <= rows - 3; j++) {
      for (let i = 1; i <= cols - 2; i++) {
        const k = idxOf(i, j)
        if (solid[k]) continue
        c[k] *= decay
        if (c[k] > PHYS.cap) c[k] = PHYS.cap
      }
    }

    // 5. 不再交换缓冲：下一步平流会重新覆盖 next，当前状态留在 c
    let mass = 0
    for (let k = 0; k < N; k++) if (!solid[k]) mass += this.c[k]
    if (mass > this.peak) this.peak = mass
  }

  run(seconds: number): void {
    const steps = Math.max(1, Math.round(seconds / this.dt))
    for (let s = 0; s < steps; s++) this.step()
  }

  /** 当前浓度（只读，渲染用） */
  data(): Float32Array {
    return this.c
  }

  concentrationAt(x: number, y: number): number {
    const i = Math.floor(x / cell)
    const j = Math.floor(y / cell)
    if (!insideGrid(i, j)) return 0
    return this.c[idxOf(i, j)]
  }

  zones(): ZoneResult[] {
    const out: ZoneResult[] = []
    for (const zone of this.level.zones) {
      let sum = 0
      let count = 0
      const i0 = Math.max(1, Math.floor(zone.x / cell))
      const i1 = Math.min(cols - 2, Math.floor((zone.x + zone.w - 1) / cell))
      const j0 = Math.max(0, Math.floor(zone.y / cell))
      const j1 = Math.min(rows - 3, Math.floor((zone.y + zone.h - 1) / cell))
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const k = idxOf(i, j)
          if (this.field.solid[k]) continue
          sum += this.c[k]
          count++
        }
      }
      const mean = count > 0 ? sum / count : 0
      out.push({ zone, mean, score: mean * zone.value * PHYS.scoreScale, cells: count })
    }
    return out
  }

  result(stars = 0): RunResult {
    const zones = this.zones()
    const net = zones.reduce((s, z) => s + z.score, 0)
    let captured = 0
    for (const zr of zones) {
      if (zr.zone.value > 0) captured += zr.mean * zr.cells
    }
    return {
      net: Math.round(net * 10) / 10,
      zones,
      emitted: this.emitted,
      captured,
      lost: this.lost,
      peak: this.peak,
      stars,
      capturedFraction: this.emitted > 0 ? captured / this.emitted : 0,
      lostFraction: this.emitted > 0 ? this.lost / this.emitted : 0,
    }
  }
}

/** mulberry32：同一布局 + 同一种子 = 同一段烟 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 布局哈希，作为每局的种子 */
export function layoutSeed(levelId: number, props: Array<{ kind: string; x: number; y: number; dir: string }>): number {
  let h = levelId * 7919 + 17
  for (const p of props) {
    h = (h * 31 + p.kind.charCodeAt(0)) >>> 0
    h = (h * 31 + Math.round(p.x)) >>> 0
    h = (h * 31 + Math.round(p.y)) >>> 0
    h = (h * 31 + (p.dir === 'v' ? 7 : 3)) >>> 0
  }
  return h
}

/** 只给预览用的快速估算：不抖动、30 Hz */
export function previewNet(level: LevelDef, field: FlowField, seconds = 15): number {
  const sim = new SmokeSim(level, field, 12345, PHYS.previewDt)
  sim.run(seconds)
  return sim.result().net
}
