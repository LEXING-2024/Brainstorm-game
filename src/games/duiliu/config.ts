/**
 * 《对流烟道》全部数值。改画面 / 物理 / 道具手感只动这里。
 *
 * 逻辑画布 1280 × 640，侧视剖面：
 * - 外框：左右各 16 px、地面 32 px 是实心；顶部是烟道出口（烟到这里就散失）。
 * - 物理网格 16 px 一格，80 × 40。
 */

import type { PropSpec, PropKind } from './types'

export const MAP = {
  w: 1280,
  h: 640,
  cell: 16,
  cols: 80,
  rows: 40,
  /** 地面顶面 y */
  ground: 608,
  /** 左右外框厚度 */
  frame: 16,
  /** 顶部出口高度 */
  vent: 16,
} as const

export const TIME = {
  countdown: 3,
  release: 15,
  /** 释放阶段第几秒开始慢动作（模拟时间） */
  slowmoAt: 12,
  slowmoScale: 0.35,
  /** 固定物理步长 */
  dt: 1 / 60,
} as const

export const PHYS = {
  /** 热源 / 冷源的竖向推力（px/s，源心处） */
  heatStrength: 112,
  coldStrength: 190,
  /** 羽流半径与高度衰减 */
  plumeRadius: 24,
  plumeRise: 250,
  /** 贴在源附近的横向卷吸 */
  entrain: 0.35,
  /** 羽流顶部向外铺开的横向强度 */
  fanOut: 0.95,
  /** 冷源远场横向抽吸，能把隔墙另一侧的烟从缝里拽过来 */
  coldPull: 0.9,
  /** 热源—冷源之间大环流的上层强度 */
  bridgeStrength: 0.8,
  /** 低处热源把烟递给高处热源的串联强度 */
  chainStrength: 0.85,
  /** 投影后的速度上限 */
  maxSpeed: 230,
  /** 压力投影迭代次数 */
  projectIterations: 90,
  /** 静止空气里烟自身的缓慢上升（只作用于烟，不进气流预览） */
  buoyancy: 2.5,
  /** 烟源释放速率（浓度 / 秒） */
  emissionRate: 30,
  emissionRadius: 27,
  /** 扩散系数（1/s） */
  diffusion: 1.4,
  /** 衰减（1/s） */
  decay: 0.03,
  /** 单格浓度上限 */
  cap: 3.2,
  /** 顶部出口的抽吸（1/s） */
  ventLoss: 0.9,
  /** 净得分的显示倍率：单格平均浓度 × 分值 × 10 */
  scoreScale: 200,
  /** 预览估算的步长 */
  previewDt: 1 / 30,
} as const

export const PROPS: Record<PropKind, PropSpec> = {
  heat: {
    kind: 'heat',
    name: '热源',
    short: '热',
    radius: 19,
    desc: '往上推。离烟太远只剩热，离顶太近烟就从出口跑了。',
    color: '#ff5c39',
    soft: '#ffe1d7',
  },
  cold: {
    kind: 'cold',
    name: '冷源',
    short: '冷',
    radius: 19,
    desc: '往下压。压在目标格上方，烟就被按进格子里。',
    color: '#4b7bec',
    soft: '#dde7ff',
  },
  board: {
    kind: 'board',
    name: '挡板',
    short: '板',
    radius: 0,
    len: 132,
    thick: 14,
    desc: '烟和气流都过不去。横竖两种朝向，改路线、堵漏风。',
    color: '#c99a63',
    soft: '#f3e2c8',
  },
}

export const PALETTE = {
  paper: '#f4eee2',
  paper2: '#fffaf0',
  ink: '#241f1a',
  smoke: '#3d3f48',
  hot: '#ff5c39',
  cold: '#4b7bec',
  good: '#1fa98c',
  bad: '#ff5c39',
  wall: '#2c2620',
  wallTop: '#4a4038',
  wood: '#d3a066',
} as const

export const STORAGE = {
  progress: 'bnd:duiliu:progress:v1',
  sound: 'bnd:duiliu:sound',
} as const

export const DOCK = {
  /** 布局阶段最多同时选中的圈 */
  ghostAlpha: 0.5,
} as const
