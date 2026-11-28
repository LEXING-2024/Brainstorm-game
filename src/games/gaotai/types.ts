/** 共享类型：物品、姿态、回合结果、渲染状态。 */
import type { Vec2 } from '../../core/math'
import type { Body3D, LaneWorld3D } from './physics3d'
import type { SoftBody3D } from './soft/body'
import type { ParticleField } from './effects'

/** 跑起来的那件东西：刚体或软体，对外接口一致 */
export type RunBody3D = Body3D | SoftBody3D

export type ItemId =
  | 'wheel'
  | 'box'
  | 'banana'
  | 'ball'
  | 'slipper'
  | 'bottle'
  | 'book'
  | 'boomerang'
  | 'can'
  | 'dice'
  | 'roll'
  | 'mug'
  | 'remote'
  | 'watermelon'
  | 'corn'
  | 'mouse'
  | 'thermos'
  | 'potato'
  | 'football'
  | 'bread'
  | 'spring'

export type MaterialId =
  | 'rubber'
  | 'cardboard'
  | 'wood'
  | 'plastic'
  | 'paper'
  | 'fabric'
  | 'metal'
  | 'fruit'
  | 'ceramic'

export type ShapeSpec =
  | { kind: 'circle'; radius: number }
  | { kind: 'polygon'; points: Vec2[] }

export interface ItemTraits {
  roll: number
  bounce: number
  grip: number
  stable: number
  drag: number
}

export type ColliderKind =
  | 'roundBox'
  | 'roundCylinder'
  | 'capsule'
  | 'sphere'
  | 'hull'

export interface ItemDef {
  id: ItemId
  name: string
  category: string
  categoryLabel: string
  material: MaterialId
  materialLabel: string
  /** 真实质量（kg），按 1:1 尺寸与材质密度给出 */
  mass: number
  /** 参考密度（kg/m³），用于审计体积/质量是否自洽 */
  density: number
  friction: number
  restitution: number
  dragCoef: number
  /** 滚动阻力系数 μrr（无量纲），配合地面材质取有效值 */
  rollingResistance: number
  angularDamping: number
  /** 重心相对几何中心的偏移 */
  com: Vec2
  shape: ShapeSpec
  collider: ColliderKind
  /** 软体：按薄壳求解（会弯、会皱、会塌），没写就是刚体 */
  soft?: 'shell'
  traits: ItemTraits
  blurb: string
  flavor: string
}

/** 放置姿态：台面上的落点（x 沿赛道、z 横向）+ 三轴朝向（朝向 / 俯仰 / 翻滚） */
export interface PlacePose {
  x: number
  z: number
  yawDeg: number
  pitchDeg: number
  rollDeg: number
}

export interface RunSummary {
  item: ItemDef
  distance: number
  bounces: number
  out: boolean
  time: number
  topSpeed: number
}

export type RoundResult = 'win' | 'loss' | 'tie'

export type Phase = 'select' | 'place' | 'arm' | 'race' | 'result'

export interface LaneGhost {
  item: ItemDef
  x: number
  z: number
  yawDeg: number
  pitchDeg: number
  rollDeg: number
}

export interface LaneRender {
  world: LaneWorld3D | null
  body: RunBody3D | null
  item: ItemDef | null
  distance: number
  speed: number
  bounces: number
  out: boolean
  trail: Array<{ x: number; y: number; z: number }>
  effects: ParticleField
  ghost: LaneGhost | null
  hidden: boolean
}

export interface RenderState {
  phase: Phase
  ai: LaneRender
  player: LaneRender
  time: number
  /** 台板打开进度 0→1 */
  door: number
}
