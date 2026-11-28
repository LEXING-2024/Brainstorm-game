/**
 * 《洋流推演》全部数值。改画面 / 物理 / 道具手感只动这里。
 *
 * 逻辑画布 1280 × 640，侧视剖面：
 * - 海平面 y = 420；西侧是海，东侧是大陆，也可以是两边都是海的岛屿。
 * - 物理网格 20 px 一格，64 × 32；舞台 2:1。
 */

import type { PropKind, PropSpec } from './types'

export const MAP = {
  w: 1280,
  h: 640,
  cell: 20,
  cols: 64,
  rows: 32,
  /** 海平面 */
  seaY: 420,
  /** 海底 */
  seabed: 622,
  /** 左右留白，避免道具贴边 */
  margin: 18,
} as const

export const TIME = {
  countdown: 3,
  /** 一场气候推演固定 20 秒 */
  release: 20,
  /** 第几秒进入慢动作（模拟时间） */
  slowmoAt: 17,
  slowmoScale: 0.35,
  dt: 1 / 60,
} as const

export const PHYS = {
  /** 海水蒸发（0～1 海温，每列每秒） */
  evapRate: 2.8,
  evapMinSst: 0.2,
  evapSpan: 0.62,
  /** 逆温盖对蒸发的封锁比例 */
  capBlock: 0.86,
  /** 抬升成云：lift 到 liftRef 时按 condense 速率转化 */
  condense: 1.15,
  liftRef: 42,
  /** 云水超过阈值开始下雨（整列合计） */
  cloudRain: 0.2,
  rainRate: 0.28,
  /** 1 单位雨水落在一列上，土壤湿度涨多少 */
  soilGain: 0.18,
  /** 水汽 / 云的自然损耗（1/s） */
  vaporDecay: 0.012,
  cloudDecay: 0.022,
  /** 陆地自然失水（1/s） */
  dryRate: 0.0035,
  /** 焚风额外失水（1/s，按下沉速度放大） */
  foehnDry: 0.011,
  /** 地表温度向近地气温松弛（1/s） */
  warmRelax: 0.11,
  /** 下雨降温 */
  rainCool: 0.0035,
  /** 暖流抬升 */
  warmLift: 5,
  /** 寒流下沉 */
  coldSink: 13,
  /** 风场限速 */
  maxSpeed: 230,
  /** 风机射程 / 半宽 / 三档风力（px/s） */
  windRange: 310,
  windWidth: 96,
  windPower: [58, 88, 124] as const,
  /** 暖 / 寒流对海温的加减幅度 */
  warmSst: 0.38,
  coldSst: 0.46,
  /** 逆温盖强度 */
  capStrength: 0.74,
  /** 暖流 / 寒流作用半径 */
  warmSigma: 78,
  coldSigma: 96,
  /** 地形微调器：拔高 / 压低多少 px，作用半径 */
  terraAmp: 82,
  terraSigma: 56,
  /** 地形对近地风的抬升衰减高度 */
  slopeDepth: 110,
  /** 预览 */
  previewDt: 1 / 12,
  /** 相邻列海温横向混合（模拟洋流循环，1/s） */
  seaMix: 0.9,
} as const

export const PROPS: Record<PropKind, PropSpec> = {
  warm: {
    kind: 'warm',
    name: '暖流发生器',
    short: '暖',
    radius: 22,
    color: '#ff6a45',
    soft: '#ffe1d7',
    desc: '海面升温、水汽蒸发。放得太远，云到不了岸；放得太近，雨会淹了目标。',
  },
  cold: {
    kind: 'cold',
    name: '寒流发生器',
    short: '寒',
    radius: 22,
    color: '#3f7ee8',
    soft: '#dde7ff',
    desc: '海面降温，压出一层逆温盖：水汽升不起来，云也生不出来。',
  },
  wind: {
    kind: 'wind',
    name: '引导风机',
    short: '风',
    radius: 20,
    color: '#e2a23c',
    soft: '#ffefcc',
    desc: '朝 8 个方向吹，三档风力。放山腰朝上吹，能把云硬抬过山脊。',
  },
  terra: {
    kind: 'terra',
    name: '地形微调器',
    short: '山',
    radius: 18,
    color: '#9b8570',
    soft: '#efe2d2',
    desc: '把一座山拔高或压低 82 px。拔高拦水汽，压低放云过去。',
  },
}

export const DIRS: Array<[number, number]> = [
  [1, 0],
  [Math.SQRT1_2, Math.SQRT1_2],
  [0, 1],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [-1, 0],
  [-Math.SQRT1_2, -Math.SQRT1_2],
  [0, -1],
  [Math.SQRT1_2, -Math.SQRT1_2],
]

export const DIR_NAMES = ['东', '东南', '南', '西南', '西', '西北', '北', '东北'] as const
export const POWER_NAMES = ['弱', '中', '强'] as const

export const PALETTE = {
  paper: '#f6f1e7',
  paper2: '#fffaf0',
  ink: '#241f1a',
  inkSoft: 'rgba(36,31,26,0.6)',
  skyTop: '#f8efd7',
  skyLow: '#e4efe9',
  sun: '#ffd166',
  seaDeep: '#114c5c',
  seaMid: '#1d7180',
  seaSurface: '#38a7ac',
  foam: '#e9faf6',
  sand: '#e6cf9b',
  soil: '#7d6748',
  rock: '#958a7c',
  rockDark: '#6d6458',
  grass: '#78b662',
  forest: '#2f8b64',
  swamp: '#4a7a5a',
  dry: '#d9b878',
  snow: '#eef4f4',
  coral: '#ff5c39',
  warm: '#ff7048',
  cold: '#3f7ee8',
  teal: '#1fa98c',
  yellow: '#ffc53d',
  line: 'rgba(36,31,26,0.18)',
} as const

/** 目标气候的显示色 */
export const WANT_COLORS: Record<string, { main: string; soft: string; name: string; icon: string }> = {
  wet: { main: '#1fa98c', soft: 'rgba(31,169,140,0.14)', name: '雨林', icon: '☂' },
  dry: { main: '#c98b2e', soft: 'rgba(201,139,46,0.14)', name: '干旱', icon: '☀' },
  warm: { main: '#ff5c39', soft: 'rgba(255,92,57,0.14)', name: '不冻', icon: '♨' },
  cold: { main: '#3f7ee8', soft: 'rgba(63,126,232,0.14)', name: '冰雪', icon: '❄' },
}

export const STORAGE = {
  progress: 'bnd:yangliu:progress:v1',
  sound: 'bnd:yangliu:sound',
  preview: 'bnd:yangliu:preview',
} as const

/** 气候状态的色板（画地表与图例用） */
export const CLIMATE_STATES = {
  snow: { name: '冰雪', color: '#e8f1f2' },
  desert: { name: '沙漠', color: '#d9b878' },
  steppe: { name: '草原', color: '#c9bf76' },
  savanna: { name: '稀树草原', color: '#9fb85e' },
  forest: { name: '雨林', color: '#2f8b64' },
  swamp: { name: '沼泽', color: '#4f7d70' },
} as const
