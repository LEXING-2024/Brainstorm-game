/**
 * 洋流 / 大气耦合的简化剖面模型。
 *
 * 每个 20 px 格子里存四样东西：水汽、云水、气温、风。
 * 物理顺序固定：平流 → 海面蒸发 → 抬升成云 → 成雨 → 落地（土壤湿度 / 温度）。
 * 没有随机数，同样的布局每次推演结果一样；粒子只做视觉。
 */

import { CLIMATE_STATES, MAP, PHYS, TIME } from './config'
import { buildTerrain, climateState, type TerrainModel } from './terrain'
import { zoneColumns } from './terrain'
import { zoneScore } from './levels'
import type { ClimateView, LevelDef, PlacedProp, RunResult, ZoneResult } from './types'

const { cols, rows, cell, w: W, seaY: SEA } = MAP
export const idx = (i: number, j: number): number => j * cols + i
export const cx = (i: number): number => i * cell + cell / 2
export const cy = (j: number): number => j * cell + cell / 2
export const inside = (i: number, j: number): boolean => i >= 0 && i < cols && j >= 0 && j < rows

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

interface Bilinear {
  i0: number
  j0: number
  tx: number
  ty: number
}

function bilinearAt(field: Float32Array, solid: Uint8Array, x: number, y: number, fallback: number): number {
  const fx = x / cell - 0.5
  const fy = y / cell - 0.5
  const i0 = Math.floor(fx)
  const j0 = Math.floor(fy)
  const tx = fx - i0
  const ty = fy - j0
  let sum = 0
  let wsum = 0
  for (let dj = 0; dj <= 1; dj++) {
    for (let di = 0; di <= 1; di++) {
      const i = i0 + di
      const j = j0 + dj
      if (i < 0 || i >= cols || j < 0 || j >= rows) continue
      const k = idx(i, j)
      if (solid[k]) continue
      const w = (di ? tx : 1 - tx) * (dj ? ty : 1 - ty)
      sum += field[k] * w
      wsum += w
    }
  }
  if (wsum <= 0.0001) return fallback
  return sum / wsum
}

export class ClimateSim {
  readonly level: LevelDef
  readonly props: PlacedProp[]
  readonly terrain: TerrainModel
  readonly solid: Uint8Array
  readonly windU: Float32Array
  readonly windV: Float32Array
  readonly vapor: Float32Array
  readonly cloud: Float32Array
  readonly airT: Float32Array
  readonly sst: Float32Array
  readonly cap: Float32Array
  readonly moisture: Float32Array
  readonly warmth: Float32Array
  readonly rainNow: Float32Array
  readonly rainTotal: Float32Array
  readonly surfaceY: Float32Array

  time = 0
  private totalRain = 0
  private targetRain = 0

  constructor(level: LevelDef, props: PlacedProp[]) {
    this.level = level
    this.props = props
    this.terrain = buildTerrain(level, props)
    const n = cols * rows
    this.solid = new Uint8Array(n)
    this.windU = new Float32Array(n)
    this.windV = new Float32Array(n)
    this.vapor = new Float32Array(n)
    this.cloud = new Float32Array(n)
    this.airT = new Float32Array(n)
    this.surfaceY = new Float32Array(cols)
    this.sst = new Float32Array(cols)
    this.cap = new Float32Array(cols)
    this.moisture = new Float32Array(cols)
    this.warmth = new Float32Array(cols)
    this.rainNow = new Float32Array(cols)
    this.rainTotal = new Float32Array(cols)

    this.buildSurface()
    this.buildSea()
    this.buildWind()
    this.initClimate()
  }

  // ---------------------------------------------------------------- 构建

  private buildSurface(): void {
    for (let i = 0; i < cols; i++) {
      const x = cx(i)
      const surf = this.terrain.surfaceYAt(x)
      this.surfaceY[i] = surf
      for (let j = 0; j < rows; j++) {
        const y = cy(j)
        if (y >= surf - 1) this.solid[idx(i, j)] = 1
      }
    }
    // 外框：画面外侧、海底
    for (let j = 0; j < rows; j++) {
      this.solid[idx(0, j)] = 1
      this.solid[idx(cols - 1, j)] = 1
    }
    for (let i = 0; i < cols; i++) {
      this.solid[idx(i, rows - 1)] = 1
      if (this.surfaceY[i] >= MAP.seabed - 2) this.solid[idx(i, rows - 2)] = 1
    }
  }

  private seaColumn(i: number): boolean {
    const x = cx(i)
    return x < this.level.coast - 4 || (this.level.rightSea !== undefined && x > this.level.rightSea + 4)
  }

  private buildSea(): void {
    const level = this.level
    for (let i = 0; i < cols; i++) {
      if (!this.seaColumn(i)) continue
      const x = cx(i)
      let sst = level.seaTemp
      let cap = 0
      for (const p of this.props) {
        if (p.kind === 'warm') {
          const d = (x - p.x) / PHYS.warmSigma
          const core = Math.exp(-0.5 * d * d)
          const wing = Math.exp(-0.5 * (d / 2.35) ** 2)
          sst += PHYS.warmSst * (0.72 * core + 0.16 * wing)
        } else if (p.kind === 'cold') {
          const d = (x - p.x) / PHYS.coldSigma
          const core = Math.exp(-0.5 * d * d)
          const wing = Math.exp(-0.5 * (d / 2.35) ** 2)
          sst -= PHYS.coldSst * (0.74 * core + 0.2 * wing)
          cap += PHYS.capStrength * (0.82 * core + 0.18 * wing)
        }
      }
      this.sst[i] = clamp(sst, 0.02, 1)
      this.cap[i] = clamp(cap, 0, 1)
    }
    // 相邻海区横向混合：洋流是连通的，寒流放在暖流旁边会把暖流也拖冷
    for (let pass = 0; pass < 2; pass++) {
      const mix = this.sst.slice()
      for (let i = 1; i < cols - 1; i++) {
        if (!this.seaColumn(i)) continue
        const left = this.seaColumn(i - 1) ? mix[i - 1] : mix[i]
        const right = this.seaColumn(i + 1) ? mix[i + 1] : mix[i]
        this.sst[i] = mix[i] * (1 - 0.14) + (left + right) * 0.07
      }
      for (let i = 0; i < cols; i++) this.sst[i] = clamp(this.sst[i], 0.02, 1)
    }
  }

  private buildWind(): void {
    const { windU, windV, solid } = this
    const base = this.level.baseWind
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const k = idx(i, j)
        if (solid[k]) continue
        windU[k] = base.vx
        windV[k] = base.vy
      }
    }

    // 暖流抬升 / 寒流下沉
    for (const p of this.props) {
      if (p.kind !== 'warm' && p.kind !== 'cold') continue
      const warm = p.kind === 'warm'
      const sigma = warm ? 118 : 132
      for (let i = 1; i < cols - 1; i++) {
        const x = cx(i)
        const dx = x - p.x
        const g = Math.exp(-0.5 * (dx / sigma) ** 2)
        if (g < 0.02) continue
        for (let j = 0; j < rows; j++) {
          const k = idx(i, j)
          if (solid[k]) continue
          const y = cy(j)
          const aboveSea = SEA - y
          if (aboveSea < -10 || aboveSea > 190) continue
          const prof = Math.exp(-Math.max(0, aboveSea) / (warm ? 92 : 70))
          if (warm) windV[k] -= PHYS.warmLift * g * prof
          else windV[k] += PHYS.coldSink * g * prof
        }
      }
    }

    // 风机射流
    for (const p of this.props) {
      if (p.kind !== 'wind') continue
      const ang = (p.dir % 8) * (Math.PI / 4)
      const dx0 = Math.cos(ang)
      const dy0 = Math.sin(ang)
      const power = PHYS.windPower[clamp(p.power, 0, 2)]
      for (let j = 1; j < rows - 1; j++) {
        for (let i = 1; i < cols - 1; i++) {
          const k = idx(i, j)
          if (solid[k]) continue
          const x = cx(i) - p.x
          const y = cy(j) - p.y
          const proj = x * dx0 + y * dy0
          const perp = Math.abs(-x * dy0 + y * dx0)
          if (proj < -10 || proj > PHYS.windRange) continue
          if (perp > PHYS.windWidth) continue
          const along = clamp(proj / PHYS.windRange, 0, 1)
          const across = clamp(perp / PHYS.windWidth, 0, 1)
          const fall = (1 - along) ** 1.15 * (1 - across) ** 1.6
          windU[k] += dx0 * power * fall
          windV[k] += dy0 * power * fall
        }
      }
    }

    // 地形跟随：近地风被山坡抬起 / 压下
    const depth = PHYS.slopeDepth
    for (let i = 1; i < cols - 1; i++) {
      const x = cx(i)
      const surf = this.surfaceY[i]
      const slope = (this.terrain.elevationAt(x + 10) - this.terrain.elevationAt(x - 10)) / 20
      const land = this.terrain.isLand(x)
      const thermal = land ? 18 * Math.max(0, Math.min(1, (this.level.initial.warmth - 0.38) / 0.32)) : 0
      for (let j = 0; j < rows; j++) {
        const k = idx(i, j)
        if (solid[k]) continue
        const y = cy(j)
        const h = surf - y
        if (h < 0 || h > depth) continue
        const decay = Math.exp(-h / 72)
        windV[k] -= windU[k] * slope * decay
        windV[k] -= thermal * Math.exp(-h / 46)
        // 陡坡上横向风速会掉一点
        if (Math.abs(slope) > 0.4) windU[k] *= 1 - 0.25 * decay * Math.min(1, Math.abs(slope))
      }
    }

    // 不能顶着山体吹
    for (let j = 1; j < rows - 1; j++) {
      for (let i = 1; i < cols - 2; i++) {
        const k = idx(i, j)
        if (solid[k]) continue
        if (windU[k] > 0 && solid[k + 1]) windU[k] = 0
        if (windU[k] < 0 && solid[k - 1]) windU[k] = 0
        if (windV[k] > 0 && solid[k + cols]) windV[k] = 0
        if (windV[k] < 0 && solid[k - cols]) windV[k] = 0
      }
    }

    let max = 0
    for (let k = 0; k < cols * rows; k++) {
      if (solid[k]) continue
      max = Math.max(max, Math.hypot(windU[k], windV[k]))
    }
    if (max > PHYS.maxSpeed) {
      const s = PHYS.maxSpeed / max
      for (let k = 0; k < cols * rows; k++) {
        if (solid[k]) continue
        windU[k] *= s
        windV[k] *= s
      }
    }
  }

  private initClimate(): void {
    const level = this.level
    for (let i = 0; i < cols; i++) {
      const x = cx(i)
      const elev = this.terrain.elevationAt(x)
      const land = this.terrain.isLand(x)
      this.moisture[i] = land ? level.initial.moisture : 0
      this.warmth[i] = land ? clamp(level.initial.warmth - elev / 720, 0, 1) : 0
      const surf = this.surfaceY[i]
      for (let j = 0; j < rows; j++) {
        const k = idx(i, j)
        if (this.solid[k]) continue
        const y = cy(j)
        // 基础气温：越高越冷
        this.airT[k] = 0.56 - Math.max(0, SEA - y) / 900
        if (land && y > surf - 30) this.airT[k] = clamp(this.airT[k], 0, 1)
      }
    }
  }

  // ---------------------------------------------------------------- 推进

  step(dt: number): void {
    this.rainNow.fill(0)
    this.advect(dt)
    this.evaporate(dt)
    this.condense(dt)
    this.precipitate(dt)
    this.updateLand(dt)
    this.time += dt
  }

  private advect(dt: number): void {
    const { windU, windV, solid } = this
    const vapor = this.vapor.slice()
    const cloud = this.cloud.slice()
    const airT = this.airT.slice()
    for (let j = 1; j < rows - 1; j++) {
      for (let i = 1; i < cols - 1; i++) {
        const k = idx(i, j)
        if (solid[k]) continue
        const x = cx(i)
        const y = cy(j)
        const bx = x - windU[k] * dt
        const by = y - windV[k] * dt
        if (bx < 0 || bx > W || by < 0 || by > MAP.seabed) {
          this.vapor[k] = 0
          this.cloud[k] = 0
          continue
        }
        this.vapor[k] = bilinearAt(vapor, solid, bx, by, vapor[k]) * (1 - PHYS.vaporDecay * dt)
        this.cloud[k] = bilinearAt(cloud, solid, bx, by, cloud[k]) * (1 - PHYS.cloudDecay * dt)
        this.airT[k] = bilinearAt(airT, solid, bx, by, airT[k])
      }
    }
  }

  private evaporate(dt: number): void {
    const { vapor, airT, sst, cap, windU, windV } = this
    for (let i = 1; i < cols - 1; i++) {
      if (!this.seaColumn(i)) continue
      const surf = this.surfaceY[i]
      const j = Math.max(0, Math.floor((surf - 2) / cell) - 1)
      const k = idx(i, j)
      if (this.solid[k]) continue
      const x = cx(i)
      const speed = Math.hypot(windU[k], windV[k])
      const surplus = clamp((sst[i] - PHYS.evapMinSst) / PHYS.evapSpan, 0, 1)
      const capFac = 1 - cap[i] * PHYS.capBlock
      const evap = PHYS.evapRate * surplus * capFac * (0.55 + speed / 110)
      vapor[k] += evap * dt
      airT[k] += (sst[i] - airT[k]) * 0.45 * dt
      void x
    }
  }

  private condense(dt: number): void {
    const { vapor, cloud, windV, solid, cap } = this
    for (let j = 1; j < rows - 1; j++) {
      for (let i = 1; i < cols - 1; i++) {
        const k = idx(i, j)
        if (solid[k]) continue
        const v = vapor[k]
        if (v <= 0.0005) continue
        const lift = Math.max(0, -windV[k])
        if (lift < 3) continue
        const y = cy(j)
        const seaProx = clamp(1 - Math.max(0, SEA - y) / 170, 0, 1)
        const capFac = 1 - cap[i] * 0.72 * seaProx
        const rate = PHYS.condense * Math.min(1, lift / PHYS.liftRef) * capFac
        const cond = v * Math.min(0.5, rate * dt)
        vapor[k] -= cond
        cloud[k] += cond
      }
    }
  }

  private precipitate(dt: number): void {
    const { cloud, solid, windV } = this
    // 按整列判断“这朵云够不够厚”，但只让正在抬升的那几层下雨：
    // 山脊上低层的云会被榨干，高层的云还能翻过去，背风坡才有机会。
    for (let i = 1; i < cols - 1; i++) {
      let total = 0
      for (let j = 1; j < rows - 1; j++) {
        const k = idx(i, j)
        if (solid[k]) continue
        total += cloud[k]
      }
      if (total <= PHYS.cloudRain) continue
      const excess = total - PHYS.cloudRain
      const share = excess / total
      for (let j = 1; j < rows - 1; j++) {
        const k = idx(i, j)
        if (solid[k]) continue
        const lift = Math.max(0, -windV[k])
        const f = PHYS.rainRate * share * (0.16 + 0.84 * Math.min(1, lift / 46))
        const rain = Math.min(cloud[k], cloud[k] * f * dt)
        cloud[k] -= rain
        this.rainNow[i] += rain / dt
        this.totalRain += rain
      }
    }
    // 下沉气流把云烤干：背风坡的焚风
    for (let j = 1; j < rows - 1; j++) {
      for (let i = 1; i < cols - 1; i++) {
        const k = idx(i, j)
        if (solid[k]) continue
        const sink = Math.max(0, windV[k] - 10)
        if (sink <= 0) continue
        this.cloud[k] *= Math.exp(-0.55 * Math.min(1, sink / 70) * dt)
      }
    }
  }

  private updateLand(dt: number): void {
    const { moisture, warmth, rainNow, windV, solid, airT } = this
    for (let i = 1; i < cols - 1; i++) {
      const x = cx(i)
      if (!this.terrain.isLand(x)) continue
      const surf = this.surfaceY[i]
      const j = Math.max(0, Math.floor(surf / cell) - 1)
      const k = idx(i, j)
      const rain = rainNow[i]
      moisture[i] += rain * PHYS.soilGain * (this.level.moistureGain ?? 1) * dt
      this.rainTotal[i] += rain * dt

      const nearT = solid[k] ? 0.5 : airT[k]
      warmth[i] += (nearT - warmth[i]) * PHYS.warmRelax * dt
      warmth[i] -= rain * PHYS.rainCool * dt

      let dry = PHYS.dryRate * (0.7 + 0.6 * (1 - warmth[i]))
      const vy = solid[k] ? 0 : windV[k]
      if (vy > 6) dry += PHYS.foehnDry * clamp(vy / 80, 0, 1)
      moisture[i] -= dry * dt

      moisture[i] = clamp(moisture[i], 0, 1.05)
      warmth[i] = clamp(warmth[i], 0, 1)
    }

    // 目标区的雨也算“落在正分区”
    for (const zone of this.level.zones) {
      if (zone.value <= 0) continue
      for (const i of zoneColumns(this.level, this.terrain, zone)) {
        this.targetRain += rainNow[i] * dt * 0.9
      }
    }
  }

  // ---------------------------------------------------------------- 结算

  zoneResults(): ZoneResult[] {
    return this.level.zones.map((zone) => {
      const ids = zoneColumns(this.level, this.terrain, zone)
      let m = 0
      let w = 0
      let e = 0
      for (const i of ids) {
        m += this.moisture[i]
        w += this.warmth[i]
        e += this.terrain.elevationAt(cx(i))
      }
      const n = Math.max(1, ids.length)
      const moisture = m / n
      const warmth = w / n
      const state = climateState(moisture, warmth, e / n)
      return {
        zone,
        moisture,
        warmth,
        score: zoneScore(zone, moisture, warmth),
        state: CLIMATE_STATES[state].name,
      }
    })
  }

  result(stars = 0): RunResult {
    const zones = this.zoneResults()
    const net = zones.reduce((s, z) => s + (z.zone.value * z.score) / 100, 0)
    const flood = Math.max(0, ...zones.map((z) => z.moisture))
    return {
      net,
      zones,
      stars,
      rainTotal: this.totalRain,
      targetRain: this.targetRain,
      efficiency: this.totalRain > 0.1 ? this.targetRain / this.totalRain : 0,
      flood,
    }
  }

  view(): ClimateView {
    return {
      cols,
      rows,
      cell,
      vapor: this.vapor,
      cloud: this.cloud,
      airT: this.airT,
      sst: this.sst,
      cap: this.cap,
      moisture: this.moisture,
      warmth: this.warmth,
      rainNow: this.rainNow,
      rainTotal: this.rainTotal,
      surfaceY: this.surfaceY,
    }
  }

  /** 无头工具用：跑完整一局 */
  run(seconds: number): void {
    const steps = Math.round(seconds / TIME.dt)
    for (let i = 0; i < steps; i++) this.step(TIME.dt)
  }

  windAt(x: number, y: number): { vx: number; vy: number } {
    const fx = x / cell - 0.5
    const fy = y / cell - 0.5
    const i0 = Math.floor(fx)
    const j0 = Math.floor(fy)
    const tx = fx - i0
    const ty = fy - j0
    let vx = 0
    let vy = 0
    let wsum = 0
    for (let dj = 0; dj <= 1; dj++) {
      for (let di = 0; di <= 1; di++) {
        const i = i0 + di
        const j = j0 + dj
        if (!inside(i, j)) continue
        const k = idx(i, j)
        if (this.solid[k]) continue
        const w = (di ? tx : 1 - tx) * (dj ? ty : 1 - ty)
        vx += this.windU[k] * w
        vy += this.windV[k] * w
        wsum += w
      }
    }
    if (wsum <= 0.0001) return { vx: 0, vy: 0 }
    return { vx: vx / wsum, vy: vy / wsum }
  }
}
