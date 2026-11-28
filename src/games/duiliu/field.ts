/**
 * 气流场：解析羽流 + 绕墙 + 不可压投影。
 *
 * 1. 热源往上是上升羽流，冷源往下是下沉羽流，强度随高度衰减、横向高斯展开；
 *    墙体会挡住视线，被挡住的贡献只剩一点漏风。
 * 2. 把速度投影成无散场（压力泊松，顶部出口 p=0，其余边界滑移）。
 *    这一下会把「竖直冲出去」的羽流卷成循环：热源上升、冷源下沉、顶部横向回流，
 *    窄缝为了通过同样的流量会自动加速。
 */

import { MAP, PHYS } from './config'
import { PLACE_AREA, pointRectDistance, propRect, rectsOverlap } from './levels'
import type { BoardDir, FlowField, LevelDef, PlacedProp, PropKind } from './types'

const { cols, rows, cell } = MAP

export const cellCenterX = (i: number): number => i * cell + cell / 2
export const cellCenterY = (j: number): number => j * cell + cell / 2
export const idxOf = (i: number, j: number): number => j * cols + i

export function insideGrid(i: number, j: number): boolean {
  return i >= 0 && i < cols && j >= 0 && j < rows
}

export function solidAt(field: FlowField, x: number, y: number): boolean {
  const i = Math.floor(x / cell)
  const j = Math.floor(y / cell)
  if (!insideGrid(i, j)) return true
  return field.solid[idxOf(i, j)] === 1
}

function markRect(solid: Uint8Array, x: number, y: number, w: number, h: number, pad: number): void {
  const i0 = Math.max(1, Math.floor((x - pad) / cell))
  const i1 = Math.min(cols - 2, Math.ceil((x + w + pad) / cell) - 1)
  const j0 = Math.max(1, Math.floor((y - pad) / cell))
  const j1 = Math.min(rows - 3, Math.ceil((y + h + pad) / cell) - 1)
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) solid[idxOf(i, j)] = 1
  }
}

export function buildSolid(level: LevelDef, props: PlacedProp[]): Uint8Array {
  const solid = new Uint8Array(cols * rows)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (i === 0 || i === cols - 1 || j >= rows - 2 || j === 0) solid[idxOf(i, j)] = 1
    }
  }
  // 顶部一排是带格栅的出口：气流到这儿被抽走，烟也在这一带散失
  for (const wall of level.walls) markRect(solid, wall.x, wall.y, wall.w, wall.h, 4)
  for (const p of props) {
    if (p.kind !== 'board') continue
    const r = propRect(p)
    markRect(solid, r.x, r.y, r.w, r.h, 4)
  }
  return solid
}

/** 两个格心之间有没有实心挡着（步长 10 px 的粗采样） */
export function lineBlocked(solid: Uint8Array, x0: number, y0: number, x1: number, y1: number): boolean {
  const dist = Math.hypot(x1 - x0, y1 - y0)
  const steps = Math.max(2, Math.ceil(dist / 10))
  for (let s = 1; s < steps; s++) {
    const t = s / steps
    const i = Math.floor((x0 + (x1 - x0) * t) / cell)
    const j = Math.floor((y0 + (y1 - y0) * t) / cell)
    if (!insideGrid(i, j) || solid[idxOf(i, j)] === 1) return true
  }
  return false
}

/** 压力投影：把速度场变成无散场，四壁滑移；顶部出口按格栅当作弱开口 */
function project(field: FlowField): void {
  const { vx, vy, solid } = field
  const n = cols * rows
  const p = new Float32Array(n)
  const div = new Float32Array(n)
  const u = new Float32Array(n)
  const v = new Float32Array(n)

  for (let k = 0; k < n; k++) {
    u[k] = vx[k] / cell
    v[k] = vy[k] / cell
  }

  const velU = (i: number, j: number): number => {
    if (!insideGrid(i, j)) return 0
    const k = idxOf(i, j)
    return solid[k] ? 0 : u[k]
  }
  const velV = (i: number, j: number): number => {
    if (!insideGrid(i, j)) return 0
    const k = idxOf(i, j)
    return solid[k] ? 0 : v[k]
  }

  for (let j = 0; j <= rows - 3; j++) {
    for (let i = 1; i <= cols - 2; i++) {
      const k = idxOf(i, j)
      if (solid[k]) continue
      const left = solid[idxOf(i - 1, j)] ? u[k] : velU(i - 1, j)
      const right = solid[idxOf(i + 1, j)] ? u[k] : velU(i + 1, j)
      const up = j === 0 ? 0 : solid[idxOf(i, j - 1)] ? v[k] : velV(i, j - 1)
      const down = solid[idxOf(i, j + 1)] ? v[k] : velV(i, j + 1)
      div[k] = (right - left) / 2 + (down - up) / 2
    }
  }

  const pAt = (i: number, j: number, self: number): number => {
    if (j < 0) return 0
    if (!insideGrid(i, j)) return p[self]
    const k = idxOf(i, j)
    return solid[k] ? p[self] : p[k]
  }

  const omega = 1.35
  for (let it = 0; it < PHYS.projectIterations; it++) {
    for (let j = 0; j <= rows - 3; j++) {
      for (let i = 1; i <= cols - 2; i++) {
        const k = idxOf(i, j)
        if (solid[k]) continue
        const sum = pAt(i - 1, j, k) + pAt(i + 1, j, k) + pAt(i, j - 1, k) + pAt(i, j + 1, k)
        const next = (sum - div[k]) / 4
        p[k] += omega * (next - p[k])
      }
    }
  }

  for (let j = 0; j <= rows - 3; j++) {
    for (let i = 1; i <= cols - 2; i++) {
      const k = idxOf(i, j)
      if (solid[k]) continue
      const du = (pAt(i + 1, j, k) - pAt(i - 1, j, k)) / 2
      const dv = (pAt(i, j + 1, k) - pAt(i, j - 1, k)) / 2
      u[k] -= du
      v[k] -= dv
    }
  }

  let maxSpeed = 0
  for (let j = 0; j <= rows - 3; j++) {
    for (let i = 1; i <= cols - 2; i++) {
      const k = idxOf(i, j)
      if (solid[k]) {
        vx[k] = 0
        vy[k] = 0
        continue
      }
      vx[k] = u[k] * cell
      vy[k] = v[k] * cell
      const sp = Math.hypot(vx[k], vy[k])
      if (sp > maxSpeed) maxSpeed = sp
    }
  }
  if (maxSpeed > PHYS.maxSpeed) {
    const s = PHYS.maxSpeed / maxSpeed
    for (let k = 0; k < n; k++) {
      if (solid[k]) continue
      vx[k] *= s
      vy[k] *= s
    }
  }
}

export interface FlowBuildOptions {
  /** 打开压力投影（会让羽流边缘出现明显回流，默认关闭） */
  project?: boolean
  iterations?: number
}

export function buildFlow(level: LevelDef, props: PlacedProp[], opts: FlowBuildOptions = {}): FlowField {
  const solid = buildSolid(level, props)
  const n = cols * rows
  const vx = new Float32Array(n)
  const vy = new Float32Array(n)
  const warm = new Float32Array(n)
  const sources = props.filter((p) => p.kind === 'heat' || p.kind === 'cold')

  for (const src of sources) {
    const heat = src.kind === 'heat'
    const A = heat ? PHYS.heatStrength : PHYS.coldStrength
    const sx = src.x
    const sy = src.y
    for (let j = 0; j <= rows - 3; j++) {
      const cy = cellCenterY(j)
      for (let i = 1; i <= cols - 2; i++) {
        const k = idxOf(i, j)
        if (solid[k]) continue
        const cx = cellCenterX(i)
        const dx = cx - sx
        const dy = cy - sy
        const occ = lineBlocked(solid, cx, cy, sx, sy) ? 0.12 : 1

        // 竖直羽流：热源只往上长；冷源上下都是同一根下沉柱
        const hgt = heat ? Math.max(0, -dy) : Math.abs(dy)
        const sigma = PHYS.plumeRadius + hgt * 0.34
        const reach = 1 / (1 + Math.max(0, hgt - PHYS.plumeRise) / 120)
        const vert = Math.exp(-(dx * dx) / (2 * sigma * sigma)) * Math.exp(-hgt / PHYS.plumeRise) * reach
        if (heat) vy[k] -= A * vert * occ
        else vy[k] += A * vert * occ

        // 羽流顶部向两侧铺开：热羽流爬到顶会横着走，冷羽流顶部则向柱心收。
        // 铺开强度随高度先增后减，源口附近不能横着吹，否则烟刚冒头就被推走。
        const fanProfile = (hgt / PHYS.plumeRise) * Math.exp(1 - hgt / PHYS.plumeRise)
        if (heat && dy < 0) {
          const lat = Math.exp(-(dx * dx) / (2 * sigma * sigma)) * fanProfile
          vx[k] += Math.sign(dx) * A * PHYS.fanOut * (Math.abs(dx) / (sigma + 8)) * lat * occ
        } else if (!heat) {
          const lat = Math.exp(-(dx * dx) / (2 * sigma * sigma)) * fanProfile
          const dir = dy < 0 ? -1 : 1
          vx[k] += dir * Math.sign(dx) * A * PHYS.fanOut * (Math.abs(dx) / (sigma + 8)) * lat * occ
        }

        // 卷吸：羽流从底部到顶部都在把周围空气往柱心拉。
        // 只贴在源口拉不够——烟刚离地就会被回流带偏，永远进不了羽流。
        if (heat && dy < 0) {
          const pull = Math.exp(-hgt / (PHYS.plumeRise * 0.9)) * Math.exp(-Math.abs(dx) / (sigma + 30))
          vx[k] -= Math.sign(dx) * A * PHYS.entrain * pull * occ
        } else if (heat) {
          const near = Math.exp(-Math.abs(dy) / 95) * Math.exp(-Math.abs(dx) / 150)
          vx[k] -= Math.sign(dx) * A * PHYS.entrain * near * occ
        } else {
          const pull = Math.exp(-Math.abs(dy) / (PHYS.plumeRise * 0.9)) * Math.exp(-Math.abs(dx) / (sigma + 30))
          vx[k] -= Math.sign(dx) * A * PHYS.entrain * pull * occ
          // 远场抽吸：冷源在整条高度上都有缓慢的横向吸入，烟才会被拽进窄缝
          const far = Math.exp(-Math.abs(dx) / 420) * Math.exp(-Math.abs(dy) / 170)
          vx[k] -= Math.sign(dx) * A * PHYS.coldPull * far * occ
        }

        // 预览着色：谁的地盘偏谁的颜色
        const fall = Math.exp(-(dx * dx + dy * dy) / (2 * 300 * 300))
        warm[k] += (heat ? 1 : -1) * fall * occ
      }
    }
  }

  let warmMax = 0.0001
  for (let k = 0; k < n; k++) warmMax = Math.max(warmMax, Math.abs(warm[k]))
  for (let k = 0; k < n; k++) warm[k] /= warmMax

  const field: FlowField = { cols, rows, cell, solid, vx, vy, speed: new Float32Array(n), warm }
  if (opts.project) project(field)
  applyCirculation(field, sources, level)
  if (level.ambient) {
    for (let k = 0; k < n; k++) {
      if (field.solid[k]) continue
      field.vx[k] += level.ambient.vx
      field.vy[k] += level.ambient.vy
    }
    clampWalls(field)
    capSpeed(field)
  }

  for (let k = 0; k < n; k++) {
    field.speed[k] = solid[k] ? 0 : Math.hypot(field.vx[k], field.vy[k])
  }
  return field
}

function smooth01(t: number): number {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}

/**
 * 热源上升 + 冷源下沉，会在两者之间拉出一个大环流：
 * 上层从热源吹向冷源，下层从冷源回到热源。
 * 这一层是「大尺度输送」，让烟能跨过半个烟道；墙或挡板把上层路线截断时就不生效。
 */
function applyCirculation(field: FlowField, sources: PlacedProp[], level: LevelDef): void {
  const { vx, vy, solid } = field
  const heats = sources.filter((s) => s.kind === 'heat')
  const colds = sources.filter((s) => s.kind === 'cold')

  for (const h of heats) {
    for (const c of colds) {
      const span = Math.abs(c.x - h.x)
      if (span < 140) continue
      // 上层环流要越过中间最高的那道墙；若墙顶已经顶到烟道口，就别硬从顶上绕。
      let wallTop = Number.POSITIVE_INFINITY
      const loX = Math.min(h.x, c.x)
      const hiX = Math.max(h.x, c.x)
      for (const wall of (level.walls ?? [])) {
        if (wall.x + wall.w < loX || wall.x > hiX) continue
        wallTop = Math.min(wallTop, wall.y)
      }
      const topY =
        wallTop > 110 && wallTop < 420 ? wallTop - 16 : Math.max(90, Math.min(h.y, c.y) - 70)
      if (lineBlocked(solid, h.x, topY, c.x, topY)) continue
      const dir = Math.sign(c.x - h.x)
      const strength = Math.min(PHYS.heatStrength, PHYS.coldStrength) * PHYS.bridgeStrength * Math.exp(-span / 1800)
      const minX = Math.min(h.x, c.x) - 50
      const maxX = Math.max(h.x, c.x) + 50
      const bottomY = Math.min(MAP.ground - 24, Math.max(h.y, c.y) + 26)

      for (let j = 1; j <= rows - 3; j++) {
        const cy = cellCenterY(j)
        for (let i = 1; i <= cols - 2; i++) {
          const k = idxOf(i, j)
          if (solid[k]) continue
          const cx = cellCenterX(i)
          if (cx < minX || cx > maxX) continue
          const tx = smooth01((cx - minX) / 140) * smooth01((maxX - cx) / 140)

          // 上层：热 → 冷
          const top = Math.exp(-((cy - topY) ** 2) / (2 * 120 * 120))
          if (top > 0.02) vx[k] += dir * strength * tx * top

          // 下层回流：冷 → 热
          const bottom = Math.exp(-((cy - bottomY) ** 2) / (2 * 30 * 30))
          if (bottom > 0.02) vx[k] -= dir * strength * 0.55 * tx * bottom
        }
      }
    }
  }

  // 热源串联：低处的热源把烟顶到高处热源的进气高度，两股羽流接成一条
  for (let a = 0; a < heats.length; a++) {
    for (let b = a + 1; b < heats.length; b++) {
      const h1 = heats[a]
      const h2 = heats[b]
      const lower = h1.y >= h2.y ? h1 : h2
      const upper = h1.y >= h2.y ? h2 : h1
      const span = Math.abs(upper.x - lower.x)
      if (span < 120) continue
      const topY = Math.max(80, upper.y - 40)
      if (lineBlocked(solid, lower.x, topY, upper.x, topY)) continue
      const dir = Math.sign(upper.x - lower.x)
      const strength = PHYS.heatStrength * PHYS.chainStrength * Math.exp(-span / 1000)
      const minX = Math.min(lower.x, upper.x) - 50
      const maxX = Math.max(lower.x, upper.x) + 50
      for (let j = 1; j <= rows - 3; j++) {
        const cy = cellCenterY(j)
        for (let i = 1; i <= cols - 2; i++) {
          const k = idxOf(i, j)
          if (solid[k]) continue
          const cx = cellCenterX(i)
          if (cx < minX || cx > maxX) continue
          const tx = smooth01((cx - minX) / 120) * smooth01((maxX - cx) / 120)
          const band = Math.exp(-((cy - topY) ** 2) / (2 * 80 * 80))
          if (band > 0.02) vx[k] += dir * strength * tx * band
        }
      }
    }
  }

  clampWalls(field)
  capSpeed(field)
}

function clampWalls(field: FlowField): void {
  const { vx, vy, solid } = field
  for (let j = 1; j <= rows - 3; j++) {
    for (let i = 1; i <= cols - 2; i++) {
      const k = idxOf(i, j)
      if (solid[k]) continue
      if (vx[k] > 0 && solid[k + 1]) vx[k] = 0
      if (vx[k] < 0 && solid[k - 1]) vx[k] = 0
      if (vy[k] > 0 && solid[k + cols]) vy[k] = 0
      if (vy[k] < 0 && solid[k - cols]) vy[k] = 0
    }
  }
}

function capSpeed(field: FlowField): void {
  const { vx, vy, solid } = field
  let max = 0
  for (let k = 0; k < cols * rows; k++) {
    if (solid[k]) continue
    max = Math.max(max, Math.hypot(vx[k], vy[k]))
  }
  if (max <= PHYS.maxSpeed) return
  const s = PHYS.maxSpeed / max
  for (let k = 0; k < cols * rows; k++) {
    if (solid[k]) continue
    vx[k] *= s
    vy[k] *= s
  }
}

/** 双线性采样气流；贴着墙时会把实心格的权重剔掉 */
export function sampleFlow(field: FlowField, x: number, y: number): { vx: number; vy: number } {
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
      if (!insideGrid(i, j)) continue
      const k = idxOf(i, j)
      if (field.solid[k]) continue
      const w = (di ? tx : 1 - tx) * (dj ? ty : 1 - ty)
      vx += field.vx[k] * w
      vy += field.vy[k] * w
      wsum += w
    }
  }
  if (wsum <= 0.0001) return { vx: 0, vy: 0 }
  return { vx: vx / wsum, vy: vy / wsum }
}

export function legalPlacement(
  level: LevelDef,
  props: PlacedProp[],
  kind: PropKind,
  x: number,
  y: number,
  dir: BoardDir,
  ignoreId?: number,
): boolean {
  const probe = propRect({ id: -1, kind, x, y, dir })
  if (probe.x < PLACE_AREA.x0 || probe.x + probe.w > PLACE_AREA.x1) return false
  if (probe.y < PLACE_AREA.y0 || probe.y + probe.h > PLACE_AREA.y1) return false

  const sources = level.sources?.length ? level.sources : [level.source]
  if (kind === 'board') {
    if (sources.some((s) => pointRectDistance(s.x, s.y, probe) < 28)) return false
  } else {
    const gap = Math.min(...sources.map((s) => Math.hypot(x - s.x, y - s.y)))
    if (gap < (PROPS_RADIUS[kind] ?? 20) + 34) return false
  }

  for (const wall of level.walls) {
    if (rectsOverlap(probe, wall, 4)) return false
  }
  for (const zone of level.zones) {
    if (rectsOverlap(probe, zone, 4)) return false
  }
  for (const other of props) {
    if (other.id === ignoreId) continue
    if (rectsOverlap(probe, propRect(other), 8)) return false
  }
  return true
}

const PROPS_RADIUS: Record<string, number> = { heat: 19, cold: 19, board: 10 }

/** 供调试与 UI 用：找到离目标合法位最近的可放点 */
export function nearestLegal(
  level: LevelDef,
  props: PlacedProp[],
  kind: PropKind,
  x: number,
  y: number,
  dir: BoardDir,
  ignoreId?: number,
): { x: number; y: number } | null {
  if (legalPlacement(level, props, kind, x, y, dir, ignoreId)) return { x, y }
  for (let ring = 12; ring <= 120; ring += 12) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2
      const nx = x + Math.cos(ang) * ring
      const ny = y + Math.sin(ang) * ring
      if (legalPlacement(level, props, kind, nx, ny, dir, ignoreId)) return { x: nx, y: ny }
    }
  }
  return null
}
