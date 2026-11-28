/**
 * 第 04 期《洋流推演》类型。
 *
 * 玩法是单机关卡：布置暖流 / 寒流 / 风机 / 地形微调器，
 * 释放后海水蒸发、云随风走、迎风坡降雨、背风坡焚风，
 * 最后按目标区的水汽与温度算气候分。
 */

export type PropKind = 'warm' | 'cold' | 'wind' | 'terra'
export type Phase = 'select' | 'place' | 'countdown' | 'release' | 'result'
export type Want = 'wet' | 'dry' | 'warm' | 'cold'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** 地形控制点：x 是横坐标，h 是海拔（px，0 = 海平面） */
export interface TerrainPoint {
  x: number
  h: number
}

export interface ClimateZone {
  id: string
  label: string
  /** 区带横向范围（沿地表铺开） */
  x: number
  w: number
  want: Want
  /** 分值：正分是目标气候，负分是禁止气候 */
  value: number
  /** 满分区间 */
  band: [number, number]
}

export interface LevelDef {
  id: number
  name: string
  difficulty?: string
  tagline: string
  brief: string
  lesson: string
  hint: string
  /** 西侧海岸线 x */
  coast: number
  /** 东侧海岸线 x；有值时是岛屿剖面 */
  rightSea?: number
  terrain: TerrainPoint[]
  baseWind: { vx: number; vy: number }
  /** 基础海温 0～1 */
  seaTemp: number
  /** 初始陆地湿度 / 地表温度 */
  initial: { moisture: number; warmth: number }
  zones: ClimateZone[]
  grants: Record<PropKind, number>
  thresholds: { one: number; two: number; three: number }
  /** 每关的土壤吸水系数，用来控制目标区最终湿度 */
  moistureGain?: number
}

export interface PlacedProp {
  id: number
  kind: PropKind
  x: number
  y: number
  /** 风机朝向 0～7；地形微调器 0 = 拔高 / 1 = 压低 */
  dir: number
  /** 风机风力 0～2 */
  power: number
  mode: number
}

export interface PropSpec {
  kind: PropKind
  name: string
  short: string
  radius: number
  color: string
  soft: string
  desc: string
}

/** 气候场：给渲染与结算读的切片 */
export interface ClimateView {
  cols: number
  rows: number
  cell: number
  vapor: Float32Array
  cloud: Float32Array
  airT: Float32Array
  sst: Float32Array
  cap: Float32Array
  moisture: Float32Array
  warmth: Float32Array
  rainNow: Float32Array
  rainTotal: Float32Array
  surfaceY: Float32Array
}

export interface ZoneResult {
  zone: ClimateZone
  moisture: number
  warmth: number
  score: number
  /** 区内主导气候 */
  state: string
}

export interface RunResult {
  net: number
  zones: ZoneResult[]
  stars: number
  /** 总降雨（抽象单位） */
  rainTotal: number
  /** 落在正分区的雨 */
  targetRain: number
  efficiency: number
  flood: number
}

export interface LevelProgress {
  stars: number
  best: number
  plays: number
}

export interface YangliuSave {
  levels: Record<number, LevelProgress>
  achievements: string[]
  plays: number
}

export interface GhostState {
  kind: PropKind
  x: number
  y: number
  dir: number
  power: number
  mode: number
  valid: boolean
}
