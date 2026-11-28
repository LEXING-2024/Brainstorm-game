/**
 * 八个关卡。坐标全部是 1280 × 640 逻辑画布。
 *
 * 约定：
 * - 烟源坐在 y≈530，离地 78，烟往上飘。
 * - 目标格不参与碰撞，但玩家道具不能压到格子上。
 * - 每关只加一个新概念：翻墙 → 窄缝 → 高处 → 取舍 → 失分格 → 综合。
 */

import { MAP, PROPS } from './config'
import type { BoardDir, LevelDef, PlacedProp, PropKind, Rect } from './types'

export const LEVELS: LevelDef[] = [
  {
    id: 1,
    name: '低处的格子',
    difficulty: '入门',
    tagline: '烟在左边，格子在右边，中间有堵墙。',
    brief: '热源把烟抬过墙，冷源在格子上面往下按。第一次玩，先看烟怎么走。',
    lesson: '热往上、冷往下；气流会被墙挡住。',
    hint: '热源放在墙左边、烟源附近；冷源压在目标格上方。',
    source: { x: 196, y: 526 },
    zones: [{ id: 'z1', value: 3, label: '目标', x: 820, y: 320, w: 140, h: 130 }],
    walls: [{ x: 432, y: 252, w: 26, h: 356, style: 'slab' }],
    grants: { heat: 1, cold: 1, board: 1 },
    thresholds: { one: 3, two: 5.5, three: 8 },
  },
  {
    id: 2,
    name: '窄缝',
    difficulty: '简单',
    tagline: '一整面墙，只剩一条 70 像素的缝。',
    brief: '烟要从左边挤到右边。热源把烟抬到缝口，冷源在缝后把它按下去。',
    lesson: '窄道里的气流会加速，挡板能把漏风堵住。',
    hint: '热源在缝口左下方，冷源在目标格上方，挡板封住缝口上沿。',
    source: { x: 150, y: 530 },
    zones: [{ id: 'z1', value: 3, label: '目标', x: 650, y: 505, w: 150, h: 95 }],
    walls: [
      { x: 566, y: 96, w: 28, h: 334, style: 'slab' },
      { x: 566, y: 500, w: 28, h: 108, style: 'slab' },
    ],
    grants: { heat: 1, cold: 1, board: 2 },
    thresholds: { one: 4, two: 8, three: 14.5 },
  },
  {
    id: 3,
    name: '高处不胜烟',
    difficulty: '进阶',
    tagline: '格子在架子上，烟得先上去再说。',
    brief: '两个热源，一块挡板。热源串联能把烟顶上去，但顶过头就从出口跑了。',
    lesson: '热源会叠加强度，也会叠加“漏走”的风险。',
    hint: '第一个热源抬烟过墙，第二个热源放在架子下沿，把烟推进高处的格子。',
    source: { x: 250, y: 534 },
    zones: [{ id: 'z1', value: 4, label: '高格', x: 740, y: 70, w: 140, h: 110 }],
    walls: [
      { x: 516, y: 214, w: 28, h: 394, style: 'slab' },
      { x: 544, y: 268, w: 486, h: 24, style: 'ledge' },
    ],
    grants: { heat: 2, cold: 0, board: 1 },
    thresholds: { one: 12, two: 45, three: 90 },
  },
  {
    id: 4,
    name: '两个出口',
    difficulty: '困难',
    tagline: '一个高格 +5，一个低格 +2，只有一套道具。',
    brief: '热源能把烟送高处，冷源能把它压进右下角的低格。两头都想吃，往往两头都吃不饱。',
    lesson: '资源有限时做取舍，别把烟摊成两半。',
    hint: '先保证一处：走高格更值钱；低格要用冷源跨墙吸过去，挡板可以帮你分一点。',
    source: { x: 168, y: 524 },
    zones: [
      { id: 'zHigh', value: 5, label: '高格', x: 480, y: 90, w: 140, h: 110 },
      { id: 'zLow', value: 2, label: '低格', x: 940, y: 430, w: 140, h: 120 },
    ],
    walls: [{ x: 776, y: 252, w: 28, h: 356, style: 'slab' }],
    grants: { heat: 1, cold: 1, board: 1 },
    thresholds: { one: 30, two: 120, three: 320 },
  },
  {
    id: 5,
    name: '红色陷阱',
    difficulty: '困难',
    tagline: '目标格下面就是失分格，冷源多按一下你就进去了。',
    brief: '一个热源、两个冷源、一块挡板。把烟抬进 +3，别让它掉进下面的 -2，也别飘到右边的 -1。',
    lesson: '冷源放错位置，比不放更糟。',
    hint: '热源在墙左边抬烟；两个冷源一个压目标格，一个在上方兜住溢出的烟；挡板挡住通往右侧的路。',
    source: { x: 160, y: 516 },
    zones: [
      { id: 'zPos', value: 3, label: '得分', x: 620, y: 140, w: 150, h: 120 },
      { id: 'zNegA', value: -2, label: '失分', x: 620, y: 340, w: 150, h: 120 },
      { id: 'zNegB', value: -1, label: '失分', x: 930, y: 140, w: 150, h: 120 },
    ],
    walls: [{ x: 388, y: 238, w: 26, h: 370, style: 'slab' }],
    grants: { heat: 1, cold: 2, board: 1 },
    thresholds: { one: 10, two: 30, three: 68 },
  },
  {
    id: 6,
    name: '烟道总复习',
    difficulty: '极难',
    tagline: '窄缝、高格、低格、失分格，一次给你配齐。',
    brief: '两个热源、一个冷源、两块挡板。烟道在这里收窄，往上是高格，往右是中格，往下就是 -3。',
    lesson: '综合布局：先让烟过缝，再决定它往上还是往右。',
    hint: '热源一前一后把烟顶过窄缝；挡板封住缝后的下行路线；冷源把烟按进右格。',
    source: { x: 138, y: 540 },
    zones: [
      { id: 'zHigh', value: 4, label: '高格', x: 770, y: 70, w: 140, h: 120 },
      { id: 'zMid', value: 2, label: '右格', x: 1000, y: 350, w: 140, h: 120 },
      { id: 'zNeg', value: -3, label: '失分', x: 750, y: 450, w: 150, h: 120 },
    ],
    walls: [
      { x: 468, y: 72, w: 28, h: 260, style: 'slab' },
      { x: 468, y: 398, w: 28, h: 210, style: 'slab' },
      { x: 700, y: 236, w: 380, h: 24, style: 'ledge' },
    ],
    grants: { heat: 2, cold: 1, board: 2 },
    thresholds: { one: 15, two: 70, three: 170 },
  },
  {
    id: 7,
    name: '地狱·逆流',
    difficulty: '地狱',
    tagline: '整条烟道在往左灌风，右侧只剩一道针眼。',
    brief: '两个热源、两个冷源、一块挡板。中段一道闸门只留底缝，烟要先贴地绕过，再顶着横风爬上右侧窄口；左上和左下都是失分网。',
    lesson: '背景风是持续力，热源要顺着风造出一条斜向上的通道，冷源把烟钉在针眼里。',
    hint: '低处热源先把烟送过闸门底缝，第二个热源在闸门右侧接力；两个冷源一上一下夹住针眼，挡板封住回流。',
    source: { x: 460, y: 540 },
    ambient: { vx: -8, vy: 0 },
    zones: [
      { id: 'zTarget', value: 5, label: '针眼', x: 1000, y: 260, w: 120, h: 110 },
      { id: 'zNegTop', value: -3, label: '左网', x: 120, y: 60, w: 160, h: 120 },
      { id: 'zNegLow', value: -2, label: '回流', x: 120, y: 430, w: 160, h: 110 },
    ],
    walls: [{ x: 620, y: 64, w: 28, h: 300, style: 'slab' }],
    grants: { heat: 2, cold: 2, board: 1 },
    thresholds: { one: 15, two: 55, three: 145 },
  },
  {
    id: 8,
    name: '地狱·终局',
    difficulty: '地狱',
    tagline: '两块目标格缩到只剩一线，还是只给一个冷源。',
    brief: '两个热源、一个冷源、一块挡板。窄缝、高格、中格、失分格全在，目标格比总复习关更窄。',
    lesson: '同一个冷源要同时照顾高格和中格，热源接力不能断。',
    hint: '热源一前一后把烟顶过窄缝；冷源放在高格与中格之间偏上，让环流把烟分成上下两股；挡板封住失分格。',
    source: { x: 138, y: 540 },
    zones: [
      { id: 'zHigh', value: 5, label: '高格', x: 790, y: 70, w: 100, h: 100 },
      { id: 'zMid', value: 3, label: '中格', x: 860, y: 380, w: 130, h: 110 },
      { id: 'zNeg', value: -3, label: '失分', x: 740, y: 460, w: 150, h: 100 },
    ],
    walls: [
      { x: 468, y: 72, w: 28, h: 260, style: 'slab' },
      { x: 468, y: 398, w: 28, h: 210, style: 'slab' },
      { x: 700, y: 236, w: 380, h: 24, style: 'ledge' },
    ],
    grants: { heat: 2, cold: 1, board: 1 },
    thresholds: { one: 10, two: 35, three: 72 },
  },
  {
    id: 9,
    name: '特殊·双生',
    difficulty: '特殊',
    tagline: '两条烟源同时点火，左右两座塔各守一边。',
    brief: '两条烟源分别守在左右塔底。把两边烟各顶进塔顶的格子，中间的混流格是 -3。冷源放不好，会把两股烟一起压散。',
    lesson: '多烟源不是两局叠加：两股烟各有各的上升路，先让它们各自到塔顶，再谈混合。',
    hint: '两个热源从烟源上方向塔的方向收一点，让羽流正对格子；冷源不是必需品，放偏了反而会把烟压散。挡板守住中间，别让烟跑去混流格。',
    source: { x: 180, y: 540 },
    sources: [
      { x: 180, y: 540 },
      { x: 1100, y: 540 },
    ],
    zones: [
      { id: 'zLeft', value: 4, label: '左塔', x: 110, y: 80, w: 150, h: 120 },
      { id: 'zRight', value: 5, label: '右塔', x: 1050, y: 80, w: 150, h: 120 },
      { id: 'zNeg', value: -3, label: '混流', x: 545, y: 380, w: 190, h: 100 },
    ],
    walls: [{ x: 620, y: 0, w: 28, h: 330, style: 'slab' }],
    grants: { heat: 2, cold: 2, board: 1 },
    thresholds: { one: 20, two: 200, three: 800 },
  },
  {
    id: 10,
    name: '特殊·风口',
    difficulty: '特殊',
    tagline: '整条烟道在刮横风，烟还没升起来就被往右推。',
    brief: '这一关有持续横风，烟会自动往右偏，而且只给一个热源。把烟抬进高格；右下回流格是 -3，挡板要挡住贴地被风吹过去的烟。',
    lesson: '横风是免费的推力，也是免费的麻烦：它把烟送向高格，也会把底下的烟吹进回流格。',
    hint: '热源放在烟源右上方，把烟抬到高格；挡板竖在回流格前面，挡住贴地被风吹过去的烟。冷源会把烟压散，别放。',
    source: { x: 180, y: 540 },
    ambient: { vx: 50, vy: 0 },
    zones: [
      { id: 'zHigh', value: 5, label: '高格', x: 650, y: 80, w: 200, h: 120 },
      { id: 'zNeg', value: -3, label: '回流', x: 1000, y: 470, w: 180, h: 90 },
    ],
    walls: [
      { x: 700, y: 310, w: 220, h: 24, style: 'ledge' },
    ],
    grants: { heat: 1, cold: 2, board: 1 },
    thresholds: { one: 5, two: 10, three: 16 },
  },
  {
    id: 11,
    name: '特殊·三塔',
    difficulty: '特殊',
    tagline: '三条烟源同时冒烟，三座塔各接一路。',
    brief: '三条烟源分别守在左、中、右三座塔底。手里只有两个热源，三条烟不可能都被顶满，得决定先保哪两座塔，剩下的那条用冷源和挡板补。',
    lesson: '烟源越多，越不能用一个热源管全部；先保住两股，再用冷源把第三股带进格子。',
    hint: '两个热源分别放在左、右烟源上方，但要往中间收一点，让羽流正对左右塔；冷源放在中塔下方偏右，把中间那股烟拉上来。挡板放在两条烟之间，别让三股烟在底层混在一起。',
    source: { x: 640, y: 540 },
    sources: [
      { x: 180, y: 540 },
      { x: 640, y: 540 },
      { x: 1100, y: 540 },
    ],
    zones: [
      { id: 'zLeft', value: 4, label: '左塔', x: 100, y: 80, w: 150, h: 110 },
      { id: 'zMid', value: 5, label: '中塔', x: 565, y: 80, w: 150, h: 110 },
      { id: 'zRight', value: 4, label: '右塔', x: 1030, y: 80, w: 150, h: 110 },
    ],
    walls: [
      { x: 400, y: 250, w: 28, h: 290, style: 'slab' },
      { x: 852, y: 250, w: 28, h: 290, style: 'slab' },
    ],
    grants: { heat: 2, cold: 2, board: 1 },
    thresholds: { one: 10, two: 200, three: 800 },
  },
]

export function levelById(id: number): LevelDef {
  return LEVELS.find((lv) => lv.id === id) ?? LEVELS[0]
}

export function nextLevelId(id: number): number | null {
  return LEVELS.some((lv) => lv.id === id + 1) ? id + 1 : null
}

/** 第 1 关永远开放，之后要上一关至少 1 星 */
export function isLevelUnlocked(id: number, stars: Record<number, number>): boolean {
  if (id <= 1) return true
  return (stars[id - 1] ?? 0) > 0
}

export function starsFor(thresholds: LevelDef['thresholds'], net: number): number {
  if (net >= thresholds.three) return 3
  if (net >= thresholds.two) return 2
  if (net >= thresholds.one) return 1
  return 0
}

export function boardRect(x: number, y: number, dir: BoardDir): Rect {
  const len = PROPS.board.len ?? 132
  const thick = PROPS.board.thick ?? 14
  return dir === 'h'
    ? { x: x - len / 2, y: y - thick / 2, w: len, h: thick }
    : { x: x - thick / 2, y: y - len / 2, w: thick, h: len }
}

export function propRect(p: PlacedProp): Rect {
  if (p.kind === 'board') return boardRect(p.x, p.y, p.dir)
  const r = PROPS[p.kind].radius
  return { x: p.x - r, y: p.y - r, w: r * 2, h: r * 2 }
}

export function propRadius(kind: PropKind): number {
  return kind === 'board' ? 10 : PROPS[kind].radius
}

export function rectsOverlap(a: Rect, b: Rect, pad = 0): boolean {
  return (
    a.x < b.x + b.w + pad &&
    a.x + a.w > b.x - pad &&
    a.y < b.y + b.h + pad &&
    a.y + a.h > b.y - pad
  )
}

export function pointInRect(x: number, y: number, r: Rect, pad = 0): boolean {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad
}

export function rectCenter(r: Rect): { x: number; y: number } {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}

/** 点到矩形的最短距离 */
export function pointRectDistance(px: number, py: number, r: Rect): number {
  const dx = Math.max(r.x - px, 0, px - (r.x + r.w))
  const dy = Math.max(r.y - py, 0, py - (r.y + r.h))
  return Math.hypot(dx, dy)
}

/** 画面上玩家能放东西的范围 */
export const PLACE_AREA = {
  x0: MAP.frame + 10,
  x1: MAP.w - MAP.frame - 10,
  y0: 24,
  y1: MAP.ground - 6,
} as const
