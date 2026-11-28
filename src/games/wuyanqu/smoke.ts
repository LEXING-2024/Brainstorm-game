/**
 * 烟雾场：网格随地图重建，20 px/格。
 * 顺序：气流 → 烟源 → 迎风平流 → 邻格扩散 → 衰减 → 滤芯 → 封顶。
 * 和 tools/wuyanqu-sim.ts 同一套参数，分数就是 9 格平均浓度 ×100。
 */
import { MAP, NO_SMOKE, PHYS, SCORE, TIME } from './config'
import { fillVelocity } from './flow'
import type { Prop, Side } from './types'

let NX = MAP.cols
let NY = MAP.rows
let CELL = MAP.cell
let ROOM_W = Math.round(MAP.room.size / CELL)
let ROOM_H = MAP.rows
let N = NX * NY

function syncSmokeGeometry(): void {
  NX = MAP.cols
  NY = MAP.rows
  CELL = MAP.cell
  ROOM_W = Math.round(MAP.room.size / CELL)
  ROOM_H = MAP.rows
  N = NX * NY
}

export class Smoke {
  c: Float32Array
  u: Float32Array
  v: Float32Array
  solid: Uint8Array
  /** 被滤芯吃掉的烟（浓度·格·秒） */
  filtered: Record<Side, number> = { player: 0, ai: 0 }
  peak: Record<Side, number> = { player: 0, ai: 0 }

  private scratch: Float32Array
  private plans: Record<Side, Prop[]>
  private stepCount = 0
  private readonly peakFrom = Math.round((TIME.release / PHYS.dt) * 0.85)

  constructor(player: Prop[], ai: Prop[], solid: Uint8Array) {
    syncSmokeGeometry()
    this.plans = { player, ai }
    this.solid = solid
    this.c = new Float32Array(N)
    this.scratch = new Float32Array(N)
    this.u = new Float32Array(N)
    this.v = new Float32Array(N)
  }

  step(): void {
    fillVelocity(this, this.plans)
    this.emitSources()
    this.advect('x')
    this.advect('y')
    this.diffuse()
    this.decay()
    this.filter()
    this.clampAll()
    this.stepCount++
    if (this.stepCount >= this.peakFrom && this.stepCount % 10 === 0) {
      this.peak.player = Math.max(this.peak.player, this.zoneAvg('player'))
      this.peak.ai = Math.max(this.peak.ai, this.zoneAvg('ai'))
    }
  }

  private emitSources(): void {
    for (const side of ['player', 'ai'] as Side[]) {
      for (const p of this.plans[side]) {
        if (p.kind !== 'source' || !p.placed) continue
        const gx = Math.floor((side === 'player' ? p.x : NX * CELL - p.x) / CELL)
        const gy = Math.floor(p.y / CELL)
        if (gx < 0 || gx >= NX || gy < 0 || gy >= NY) continue
        this.c[gy * NX + gx] += PHYS.sourceRate * (p.power ?? 1) * PHYS.dt
      }
    }
  }

  private advect(axis: 'x' | 'y'): void {
    const src = this.c
    const out = this.scratch
    const dt = PHYS.dt
    for (let y = 0; y < NY; y++) {
      for (let x = 0; x < NX; x++) {
        const i = y * NX + x
        if (this.solid[i]) {
          out[i] = 0
          continue
        }
        const vel = axis === 'x' ? this.u[i] : this.v[i]
        const a = Math.min(1, Math.abs(vel) * dt / CELL)
        const nbx = axis === 'x' ? x - Math.sign(vel) : x
        const nby = axis === 'y' ? y - Math.sign(vel) : y
        if (nbx < 0 || nbx >= NX || nby < 0 || nby >= NY) {
          out[i] = src[i]
          continue
        }
        const ni = nby * NX + nbx
        out[i] = this.solid[ni] ? src[i] : (1 - a) * src[i] + a * src[ni]
      }
    }
    this.c = out
    this.scratch = src
  }

  private diffuse(): void {
    const src = this.c
    const out = this.scratch
    out.set(src)
    const k = PHYS.diffusion * PHYS.dt
    for (let y = 0; y < NY; y++) {
      const doorRow = MAP.doorRows.some(([a, b]) => y >= a && y <= b)
      for (let x = 0; x < NX; x++) {
        const i = y * NX + x
        if (this.solid[i]) continue
        const throat = doorRow && x >= MAP.wallCol && x <= MAP.wallCol + 2
        const kk = throat ? k * PHYS.doorBoost : k
        let sum = 0
        let n = 0
        for (const ni of [i - 1, i + 1, i - NX, i + NX]) {
          if (ni < 0 || ni >= src.length || this.solid[ni]) continue
          sum += src[ni]
          n++
        }
        out[i] = src[i] + kk * (sum - n * src[i])
      }
    }
    this.c = out
    this.scratch = src
  }

  private decay(): void {
    const factor = Math.exp(-PHYS.decay * PHYS.dt)
    for (let i = 0; i < this.c.length; i++) this.c[i] *= factor
  }

  private filter(): void {
    for (const side of ['player', 'ai'] as Side[]) {
      const from = side === 'player' ? 0 : MAP.aiCol
      for (const p of this.plans[side]) {
        if (p.kind !== 'exhaust' || !p.placed) continue
        const gx = side === 'player' ? p.x : NX * CELL - p.x
        const gy = p.y
        const filterR = PHYS.filterR * (MAP.room.size / 560)
        for (let y = 0; y < NY; y++) {
          for (let x = from; x < from + ROOM_W; x++) {
            const i = y * NX + x
            if (this.solid[i]) continue
            const px = (x + 0.5) * CELL
            const py = (y + 0.5) * CELL
            if (Math.hypot(px - gx, py - gy) <= filterR) {
              const removed = PHYS.filterRate * this.c[i] * PHYS.dt
              this.c[i] -= removed
              this.filtered[side] += removed
            }
          }
        }
      }
    }
  }

  private clampAll(): void {
    for (let i = 0; i < this.c.length; i++) {
      if (this.c[i] < 0) this.c[i] = 0
      else if (this.c[i] > PHYS.cap) this.c[i] = PHYS.cap
    }
  }

  /** 房间平均浓度（0～4） */
  avg(side: Side): number {
    let sum = 0
    let n = 0
    const x0 = side === 'player' ? 0 : MAP.aiCol
    for (let y = 0; y < NY; y++) {
      for (let x = x0; x < x0 + ROOM_W; x++) {
        const i = y * NX + x
        if (this.solid[i]) continue
        sum += this.c[i]
        n++
      }
    }
    return n ? sum / n : 0
  }

  /** 无烟区平均浓度（0～4）：背墙一列 3 个 3×3 格 */
  zoneAvg(side: Side): number {
    let sum = 0
    let n = 0
    const x0 = side === 'player' ? 0 : MAP.aiCol
    const zoneCols = NO_SMOKE.zoneCols
    for (let y = 0; y < NY; y++) {
      for (let lx = 0; lx < zoneCols; lx++) {
        const x = side === 'player' ? lx : x0 + (ROOM_W - 1 - lx)
        const i = y * NX + x
        if (this.solid[i]) continue
        sum += this.c[i]
        n++
      }
    }
    return n ? sum / n : 0
  }

  /** 无烟区平均浓度 ×100，也就是主比分 */
  score(side: Side): number {
    return this.zoneAvg(side) * SCORE.scale
  }

  /** 全屋平均浓度 ×100，平局用 */
  roomScore(side: Side): number {
    return this.avg(side) * SCORE.scale
  }

  /** 门洞区平均浓度 ×100，平局用 */
  doorScore(side: Side): number {
    let sum = 0
    let n = 0
    const x0 = side === 'player' ? ROOM_W - 4 : MAP.aiCol
    for (const [a, b] of MAP.doorRows) {
      for (let y = a; y <= b; y++) {
        for (let k = 0; k < 4; k++) {
          const x = x0 + k
          const i = y * NX + x
          if (this.solid[i]) continue
          sum += this.c[i]
          n++
        }
      }
    }
    return n ? (sum / n) * SCORE.scale : 0
  }

  /** 9 格热力图（0～4） */
  nineCells(side: Side): number[] {
    const out: number[] = []
    const cellX = ROOM_W / 3
    const cellY = ROOM_H / 3
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        let sum = 0
        let n = 0
        for (let y = Math.floor(row * cellY); y < Math.floor((row + 1) * cellY); y++) {
          for (let x = Math.floor(col * cellX); x < Math.floor((col + 1) * cellX); x++) {
            const colX = side === 'player' ? x : MAP.aiCol + (ROOM_W - 1 - x)
            const i = y * NX + colX
            if (this.solid[i]) continue
            sum += this.c[i]
            n++
          }
        }
        out.push(n ? sum / n : 0)
      }
    }
    return out
  }

  /** 按房间本地坐标取一格浓度，给粒子和结算小图用 */
  at(side: Side, localX: number, localY: number): number {
    const y = Math.max(0, Math.min(ROOM_H - 1, Math.floor(localY / CELL)))
    const xLocal = Math.max(0, Math.min(ROOM_W - 1, Math.floor(localX / CELL)))
    const x = side === 'player' ? xLocal : MAP.aiCol + (ROOM_W - 1 - xLocal)
    return this.c[y * NX + x]
  }

  total(side: Side): number {
    let sum = 0
    const x0 = side === 'player' ? 0 : MAP.aiCol
    for (let y = 0; y < NY; y++) {
      for (let x = x0; x < x0 + ROOM_W; x++) {
        if (!this.solid[y * NX + x]) sum += this.c[y * NX + x]
      }
    }
    return sum
  }
}
