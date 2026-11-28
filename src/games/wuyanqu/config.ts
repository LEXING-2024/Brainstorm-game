/**
 * 《无烟区》全部数值。改地图 / 道具 / 手感只动这里。
 *
 * 坐标分两套：
 * - 逻辑画布：随地图变化，房间为正方形（320～1000）。
 * - 房间本地：0～ROOM，x 从自家背墙指向隔墙；AI 侧自动镜像。
 * - 物理网格：20 px 一格，房间两侧 + 3 格隔墙。
 */

export interface RuntimeMap {
  /** 逻辑画布宽（两张房 + 隔墙 + 左右边距） */
  w: number
  /** 逻辑画布高（顶部边距 + 房间） */
  h: number
  /** 舞台可视高度（不含底部 dock） */
  playH: number
  room: { x0: number; y0: number; size: number }
  wall: { x0: number; w: number }
  ai: { x0: number }
  cell: number
  cols: number
  rows: number
  playerCol: number
  aiCol: number
  wallCol: number
  doorRows: Array<[number, number]>
  /** 门洞全局 y（canvas 坐标） */
  doors: Array<{ y0: number; y1: number; label: string }>
  pillarR: number
  /** 玩家房间柱子（本地坐标），AI 侧镜像 */
  pillars: Array<[number, number]>
  /** 内隔墙（本地坐标），AI 侧镜像 */
  walls: Array<{ x: number; y: number; w: number; h: number }>
}

export const MAP: RuntimeMap = {
  w: 1280,
  h: 720,
  playH: 640,
  room: { x0: 50, y0: 80, size: 560 },
  wall: { x0: 610, w: 60 },
  ai: { x0: 670 },
  cell: 20,
  cols: 59,
  rows: 28,
  playerCol: 0,
  aiCol: 31,
  wallCol: 28,
  doorRows: [
    [8, 12],
    [18, 22],
  ],
  doors: [
    { y0: 240, y1: 340, label: '1' },
    { y0: 440, y1: 540, label: '2' },
  ],
  pillarR: 40,
  pillars: [
    [186.67, 186.67],
    [186.67, 373.33],
    [373.33, 373.33],
  ],
  walls: [],
}

/**
 * 无烟区：靠背墙的一列 3 个 3×3 格（默认 560 地图）。
 * 隔断位置、主入口和回风缝由 map.applyMap() 按当前地图重算。
 * 烟源不能放进无烟区；挡板可以堵主入口，但堵不住回风缝。
 */
export interface NoSmokeDef {
  x0: number
  x1: number
  wallX: number
  zoneCols: number
  entry: { y0: number; y1: number }
  vent: { y0: number; y1: number }
  cells: number[]
}

export const NO_SMOKE: NoSmokeDef = {
  x0: 0,
  x1: 560 / 3,
  wallX: 190,
  zoneCols: 9,
  entry: { y0: 226, y1: 334 },
  vent: { y0: 480, y1: 520 },
  cells: [0, 3, 6],
}

export const TIME = {
  /** 释放阶段固定模拟 15 秒；只用于烟场推进，不显示倒计时 */
  release: 15,
  /** 释放阶段第几秒开始慢动作（模拟时间） */
  slowmoAt: 12,
  slowmoScale: 0.35,
} as const

export const PHYS = {
  dt: 1 / 60,
  sourceRate: 30,
  decay: 0.14,
  diffusion: 4.2,
  doorBoost: 1.7,
  cap: 4,
  fanLen: 380,
  fanWidth: 85,
  fanSpeed: 280,
  fanReturn: 0.1,
  /** 吹出一个门后，从另一个门回来的进风比例 */
  fanBack: 0.32,
  exhaustR: 190,
  exhaustSpeed: 220,
  filterR: 44,
  filterRate: 4,
} as const

export type PropKind = 'source' | 'fan' | 'board' | 'exhaust'

export interface PropSpec {
  kind: PropKind
  name: string
  short: string
  count: number
  /** 圆形半径（挡板不用） */
  r: number
  /** 挡板长 / 厚 */
  len?: number
  thick?: number
  desc: string
}

export const PROPS: Record<PropKind, PropSpec> = {
  source: {
    kind: 'source',
    name: '双烟源',
    short: '烟×2',
    count: 1,
    r: 16,
    desc: '一件道具、两个喷口，烟量翻倍；放哪都先熏自己，不能放进无烟区。',
  },
  fan: {
    kind: 'fan',
    name: '风扇',
    short: '扇',
    count: 1,
    r: 20,
    desc: '朝一个方向猛吹；放无烟区里朝入口吹，就是一道风帘。',
  },
  board: {
    kind: 'board',
    name: '挡板',
    short: '板',
    count: 1,
    r: 0,
    len: 100,
    thick: 14,
    desc: '竖着贴门封门；竖着塞进无烟区主入口，护区。40 px 回风缝塞不住。',
  },
  exhaust: {
    kind: 'exhaust',
    name: '吸风机',
    short: '吸',
    count: 1,
    r: 20,
    desc: '把周围的烟往自己身上吸；放无烟区里过滤，放门口拦截。',
  },
}

/** 8 方向：0 = +x（朝隔墙），顺时针 45° */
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

export type Difficulty = 'easy' | 'normal' | 'hard'

export const DIFFICULTY: Record<
  Difficulty,
  { name: string; jitter: number; flip: number; personas: PersonaId[]; hint: string }
> = {
  easy: {
    name: '简单',
    jitter: 55,
    flip: 0.45,
    personas: ['balance', 'gambler'],
    hint: '手抖、方向也常翻错；先看烟怎么从门和回风缝钻进无烟区。',
  },
  normal: {
    name: '普通',
    jitter: 26,
    flip: 0.22,
    personas: ['rush', 'guard', 'balance', 'gambler'],
    hint: '四种护区 / 灌区思路随机，位置像那么回事。',
  },
  hard: {
    name: '困难',
    jitter: 8,
    flip: 0.06,
    personas: ['rush', 'guard'],
    hint: '会读你上一局的门，也会把挡板塞进自家无烟区入口。',
  },
}

export type PersonaId = 'rush' | 'guard' | 'balance' | 'gambler'

export const PERSONA: Record<PersonaId, { name: string; tag: string; mind: string }> = {
  rush: {
    name: '激进 · 双门灌烟',
    tag: '两个烟源怼门，猜你无烟区漏气',
    mind: '我把烟全往门里灌，自己的无烟区交给吸风机。你守不住入口，这局就是我的。',
  },
  guard: {
    name: '保守 · 封区',
    tag: '挡板堵无烟区入口，慢慢排烟',
    mind: '挡板就堵在无烟区主入口。回风缝还在漏，但大股烟进不来。',
  },
  balance: {
    name: '均衡 · 风帘',
    tag: '风扇守入口，挡板封一个门',
    mind: '风扇在无烟区里朝入口吹，做一道风帘。你从门口灌进来，也得先过这道风。',
  },
  gambler: {
    name: '冒险型 · 空区',
    tag: '两门都放，无烟区不设防',
    mind: '挡板和吸风机都放在门上。无烟区？看你打不打得进来。',
  },
}

/** 结算计分：无烟区 3 格平均为主分；全屋平均只做平局 */
export const SCORE = {
  /** 3×3 结算格的边长 */
  cell: 560 / 3,
  /** 平均浓度 ×100 */
  scale: 100,
} as const

/** 存档 */
export const STORAGE = {
  stats: 'bnd:wuyanqu:stats:v1',
  sound: 'bnd:wuyanqu:sound',
  diff: 'bnd:wuyanqu:diff',
  map: 'bnd:wuyanqu:map',
} as const
