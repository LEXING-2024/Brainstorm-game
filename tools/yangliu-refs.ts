/** 各关参考布局，自检与探测共用。 */
import { levelById } from '../src/games/yangliu/levels'
import { buildTerrain } from '../src/games/yangliu/terrain'
import type { PlacedProp, PropKind } from '../src/games/yangliu/types'

export interface RefProp {
  kind: PropKind
  x: number
  y: number
  dir?: number
  power?: number
  mode?: number
}

export const REF: Record<number, RefProp[]> = {
  1: [
    { kind: 'warm', x: 300, y: 420 },
    { kind: 'wind', x: 620, y: 330, dir: 0, power: 1 },
  ],
  2: [
    { kind: 'warm', x: 250, y: 420 },
    { kind: 'warm', x: 330, y: 420 },
  ],
  3: [
    { kind: 'warm', x: 300, y: 420 },
    { kind: 'terra', x: 640, y: 214, mode: 0 },
  ],
  4: [
    { kind: 'warm', x: 170, y: 420 },
    { kind: 'wind', x: 560, y: 320, dir: 0, power: 1 },
    { kind: 'cold', x: 1160, y: 420 },
  ],
  5: [
    { kind: 'warm', x: 230, y: 420 },
    { kind: 'wind', x: 450, y: 330, dir: 6, power: 2 },
    { kind: 'wind', x: 720, y: 300, dir: 7, power: 2 },
  ],
  6: [{ kind: 'warm', x: 290, y: 420 }],
  7: [
    { kind: 'warm', x: 260, y: 420 },
    { kind: 'wind', x: 810, y: 330, dir: 7, power: 2 },
    { kind: 'wind', x: 900, y: 320, dir: 7, power: 2 },
  ],
  8: [
    { kind: 'warm', x: 270, y: 420 },
    { kind: 'wind', x: 340, y: 370, dir: 0, power: 2 },
    { kind: 'wind', x: 620, y: 330, dir: 0, power: 2 },
  ],
  9: [
    { kind: 'warm', x: 180, y: 420 },
    { kind: 'wind', x: 500, y: 300, dir: 0, power: 2 },
    { kind: 'cold', x: 1180, y: 420 },
    { kind: 'terra', x: 700, y: 176, mode: 0 },
  ],
}

export function propsOf(levelId: number): PlacedProp[] {
  const level = levelById(levelId)
  const terrain = buildTerrain(level, [])
  return (REF[levelId] ?? []).map((p, i) => {
    const prop: PlacedProp = {
      id: i + 1,
      kind: p.kind,
      x: p.x,
      y: p.kind === 'terra' ? terrain.surfaceYAt(p.x) : p.y,
      dir: p.dir ?? 0,
      power: p.power ?? 1,
      mode: p.mode ?? 0,
    }
    if (p.kind === 'terra') prop.y = terrain.surfaceYAt(p.x)
    return prop
  })
}
