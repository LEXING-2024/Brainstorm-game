/**
 * 地形与摆位：把关卡里的控制点插值成一条连续地表，
 * 地形微调器会在局部叠加一个高斯凸起 / 凹陷。
 */

import { CLIMATE_STATES, MAP, PHYS, PROPS } from './config'
import type { ClimateZone, LevelDef, PlacedProp, PropKind, TerrainPoint } from './types'

type ClimateStateKey = keyof typeof CLIMATE_STATES

const STEP = 2
const SAMPLES = MAP.w / STEP + 1

export interface TerrainModel {
  level: LevelDef
  /** 每 2 px 一个地表 y */
  heights: Float32Array
  elevationAt(x: number): number
  surfaceYAt(x: number): number
  /** 这一段是不是陆地（高于海面 3 px 以上） */
  isLand(x: number): boolean
}

function smooth01(t: number): number {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}

function baseElevation(points: TerrainPoint[], x: number): number {
  if (points.length === 0) return 0
  if (x <= points[0].x) return points[0].h
  const last = points[points.length - 1]
  if (x >= last.x) return last.h
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    if (x >= a.x && x <= b.x) {
      const t = (x - a.x) / Math.max(1, b.x - a.x)
      return a.h + (b.h - a.h) * smooth01(t)
    }
  }
  return last.h
}

export function buildTerrain(level: LevelDef, props: PlacedProp[]): TerrainModel {
  const heights = new Float32Array(SAMPLES)
  const terra = props.filter((p) => p.kind === 'terra')
  for (let s = 0; s < SAMPLES; s++) {
    const x = s * STEP
    let h: number
    if (x < level.coast || (level.rightSea !== undefined && x > level.rightSea)) {
      h = 0
    } else {
      h = Math.max(0, baseElevation(level.terrain, x))
      for (const p of terra) {
        const amp = p.mode === 0 ? PHYS.terraAmp : -PHYS.terraAmp
        const g = Math.exp(-((x - p.x) ** 2) / (2 * PHYS.terraSigma * PHYS.terraSigma))
        h += amp * g
      }
      h = Math.max(0, h)
    }
    heights[s] = MAP.seaY - h
  }

  const elevationAt = (x: number): number => {
    const s = Math.max(0, Math.min(SAMPLES - 1, x / STEP))
    const i0 = Math.floor(s)
    const i1 = Math.min(SAMPLES - 1, i0 + 1)
    const t = s - i0
    return MAP.seaY - (heights[i0] + (heights[i1] - heights[i0]) * t)
  }

  const surfaceYAt = (x: number): number => MAP.seaY - elevationAt(x)

  return {
    level,
    heights,
    elevationAt,
    surfaceYAt,
    isLand: (x: number) => elevationAt(x) > 3,
  }
}

export function zoneColumns(level: LevelDef, terrain: TerrainModel, zone: ClimateZone): number[] {
  const out: number[] = []
  const cols = MAP.cols
  const cell = MAP.cell
  for (let i = 0; i < cols; i++) {
    const x = i * cell + cell / 2
    if (x < zone.x || x > zone.x + zone.w) continue
    if (!terrain.isLand(x)) continue
    out.push(i)
  }
  return out
}

/** 单列气候状态（给渲染和文案用） */
export function climateState(moisture: number, warmth: number, elevation: number): ClimateStateKey {
  if (warmth < 0.24 && (elevation > 60 || moisture > 0.15)) return 'snow'
  if (moisture >= 0.94) return 'swamp'
  if (moisture >= 0.62) return 'forest'
  if (moisture >= 0.46) return 'savanna'
  if (moisture >= 0.29) return 'steppe'
  return 'desert'
}

export function canPlace(
  level: LevelDef,
  terrain: TerrainModel,
  props: PlacedProp[],
  kind: PropKind,
  x: number,
  y: number,
  dir: number,
  power: number,
  mode: number,
  ignoreId?: number,
): boolean {
  const m = MAP.margin
  if (x < m || x > MAP.w - m) return false
  const rightSea = level.rightSea ?? MAP.w
  const isOcean = x < level.coast - 22 || x > rightSea + 22
  const spec = PROPS[kind]

  if (kind === 'warm' || kind === 'cold') {
    if (!isOcean) return false
    if (Math.abs(y - MAP.seaY) > 34) return false
  } else if (kind === 'wind') {
    if (x < level.coast - 40 && !isOcean) return false
    const surf = terrain.surfaceYAt(x)
    if (y > surf - 24 || y < 46) return false
  } else if (kind === 'terra') {
    if (!terrain.isLand(x)) return false
    if (x < level.coast + 18) return false
    if (level.rightSea !== undefined && x > level.rightSea - 18) return false
    const surf = terrain.surfaceYAt(x)
    if (Math.abs(y - surf) > 46) return false
    for (const zone of level.zones) {
      if (zone.want === 'wet' || zone.want === 'dry') {
        if (x > zone.x - 16 && x < zone.x + zone.w + 16) return false
      }
    }
  }

  for (const p of props) {
    if (p.id === ignoreId) continue
    if (p.kind === kind && kind !== 'wind' && Math.hypot(p.x - x, p.y - y) < (spec.radius + PROPS[p.kind].radius) * 0.9) {
      return false
    }
    if (Math.hypot(p.x - x, p.y - y) < 30) return false
  }

  // 风机不能插在山体里（上面已按地表检查），暖寒流不能压在岸线上
  if (isOcean) {
    const surf = terrain.surfaceYAt(x)
    if (surf < MAP.seaY - 2) return false
  }
  // 参数合法性，避免 UI 传进 NaN
  if (!Number.isFinite(dir) || !Number.isFinite(power) || !Number.isFinite(mode)) return false
  return true
}

export function nearestLegal(
  level: LevelDef,
  terrain: TerrainModel,
  props: PlacedProp[],
  kind: PropKind,
  x: number,
  y: number,
  dir: number,
  power: number,
  mode: number,
  ignoreId?: number,
): { x: number; y: number } | null {
  if (canPlace(level, terrain, props, kind, x, y, dir, power, mode, ignoreId)) return { x, y }
  for (let ring = 10; ring <= 110; ring += 10) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2
      const nx = x + Math.cos(ang) * ring
      const ny = y + Math.sin(ang) * ring
      if (canPlace(level, terrain, props, kind, nx, ny, dir, power, mode, ignoreId)) return { x: nx, y: ny }
    }
  }
  return null
}

export function pickProp(props: PlacedProp[], x: number, y: number, pad = 10): PlacedProp | null {
  for (let i = props.length - 1; i >= 0; i--) {
    const p = props[i]
    const r = PROPS[p.kind].radius + pad
    if (Math.hypot(p.x - x, p.y - y) <= r) return p
  }
  return null
}
