/**
 * 《对流烟道》类型。玩法是单机关卡：布局 → 释放 → 用烟浓度 × 格子分值算净得分。
 */

export type PropKind = 'heat' | 'cold' | 'board'
export type BoardDir = 'h' | 'v'
export type Phase = 'select' | 'place' | 'countdown' | 'release' | 'result'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export type WallStyle = 'slab' | 'ledge' | 'pillar' | 'stack'

export interface WallRect extends Rect {
  style?: WallStyle
}

export interface Zone extends Rect {
  id: string
  /** 正分是得分格，负分是失分格 */
  value: number
  label: string
}

export interface LevelDef {
  id: number
  name: string
  /** 一句话，出现在关卡卡与结算 */
  tagline: string
  /** 难易程度标签 */
  difficulty?: string
  /** 关卡说明 */
  brief: string
  /** 这一关教什么 */
  lesson: string
  /** 三星思路，不直接给坐标 */
  hint: string
  source: { x: number; y: number }
  /** 多烟源关卡；为空时只使用 source */
  sources?: Array<{ x: number; y: number }>
  /** 关卡自带的背景风，叠加在所有开放格上；用于「逆流」这类硬关 */
  ambient?: { vx: number; vy: number }
  /** 封顶：关闭顶部抽风口，烟只能留在烟道里 */
  sealed?: boolean
  zones: Zone[]
  walls: WallRect[]
  grants: Record<PropKind, number>
  thresholds: { one: number; two: number; three: number }
}

export interface PlacedProp {
  id: number
  kind: PropKind
  x: number
  y: number
  /** 只有挡板用得上 */
  dir: BoardDir
}

export interface PropSpec {
  kind: PropKind
  name: string
  short: string
  radius: number
  len?: number
  thick?: number
  desc: string
  color: string
  soft: string
}

export interface FlowField {
  cols: number
  rows: number
  cell: number
  solid: Uint8Array
  vx: Float32Array
  vy: Float32Array
  speed: Float32Array
  /** -1 冷、+1 热，用于预览流线着色 */
  warm: Float32Array
}

export interface ZoneResult {
  zone: Zone
  mean: number
  score: number
  cells: number
}

export interface RunResult {
  net: number
  zones: ZoneResult[]
  emitted: number
  captured: number
  lost: number
  peak: number
  stars: number
  capturedFraction: number
  lostFraction: number
}

export interface LevelProgress {
  stars: number
  best: number
  plays: number
}

export interface DuiliuSave {
  levels: Record<number, LevelProgress>
  achievements: string[]
  plays: number
}
