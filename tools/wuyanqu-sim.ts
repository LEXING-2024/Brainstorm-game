/**
 * 《无烟区》无头数值模拟（2D 俯视烟雾网格）。
 *
 * ⚠️ 这是 v1.1 的“全屋 9 格平均”旧模型，保留作参数对照。
 * v1.2 的胜负口径是“无烟区 3 格平均”，请以 `tools/wuyanqu-selftest.ts`
 * 和设计文档第 17 章为准；不要用本文件的最终比分直接验收 v1.2。
 *
 * 用途：在正式写游戏之前，先验证「烟源 / 风扇 / 挡板 / 吸风机」四件道具的强度关系，
 * 标定产烟、扩散、气流参数，检查四种 AI 性格是否互有胜负。
 * 结论会写进《无烟区设计文档》。
 *
 * 用法：
 *   npx tsx tools/wuyanqu-sim.ts trace            四种性格各跑一局，打印烟量
 *   npx tsx tools/wuyanqu-sim.ts stats [局数]     四种性格两两对战，输出胜率矩阵
 *   npx tsx tools/wuyanqu-sim.ts ablation         逐件道具拆掉，看它对自家烟量的影响
 *
 * 坐标：道具一律用「房间本地像素」，x 从自家背墙指向中间隔墙（0～560），
 * AI 侧自动镜像。房间逻辑尺寸 560×560，格 20px。
 */

/* ------------------------------------------------------------------ 网格 */

const CELL = 20
const NX = 59 // 28 + 3 + 28
const NY = 28
const ROOM_W = 28
const WALL_X = 28 // 隔墙 3 列：28、29、30
const COL_PLAYER = 0
const COL_AI = 31
const ROOM_PX = 560
/** 隔墙两侧的屏幕 x（逻辑画布） */
const PX_PLAYER = 50
const PX_AI = 670

type Side = 'player' | 'ai'

/** 门洞行（含首尾）：y=240～340、y=440～540 */
const DOOR_ROWS: Array<[number, number]> = [
  [8, 12],
  [18, 22],
]

/** 风扇轴线落在哪个门（房间本地 y，px），-1 = 没对准 */
function doorAtY(yPx: number): number {
  return DOOR_ROWS.findIndex(([a, b]) => yPx >= a * CELL && yPx <= (b + 1) * CELL)
}

/** 柱子，两边同一套本地坐标（AI 镜像后一致） */
const PILLARS: Array<[number, number]> = [
  [186.67, 186.67],
  [186.67, 373.33],
  [373.33, 373.33],
]
const PILLAR_R = 40

/* ------------------------------------------------------------------ 道具 */

export type PropKind = 'source' | 'fan' | 'board' | 'exhaust'

export interface Prop {
  kind: PropKind
  /** 房间本地像素，x 指向隔墙 */
  x: number
  y: number
  /** 8 方向：0=+x（朝隔墙），顺时针 45° */
  dir?: number
  /** 挡板：true=竖直（长边沿 y，挡横向气流） */
  vertical?: boolean
}

const DIRS: Array<[number, number]> = [
  [1, 0],
  [Math.SQRT1_2, Math.SQRT1_2],
  [0, 1],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [-1, 0],
  [-Math.SQRT1_2, -Math.SQRT1_2],
  [0, -1],
  [Math.SQRT1_2, -Math.SQRT1_2],
]

const PROP_R: Record<PropKind, number> = {
  source: 16,
  fan: 20,
  board: 0,
  exhaust: 20,
}
const BOARD_LEN = 100
const BOARD_THICK = 14

/** 本地 x → 全局像素 x */
function toGlobal(side: Side, localX: number): number {
  return side === 'player' ? PX_PLAYER + localX : PX_AI + (ROOM_PX - localX)
}

/** 本地方向 → 全局方向（AI 镜像 x 分量） */
function toGlobalDir(side: Side, dir: number): [number, number] {
  const [dx, dy] = DIRS[dir]
  return side === 'player' ? [dx, dy] : [-dx, dy]
}

/* ------------------------------------------------------------------ 参数 */

export const P = {
  /** 单个烟源产烟：浓度/秒 */
  sourceRate: 30,
  /** 自然衰减：1/秒 */
  decay: 0.14,
  /** 邻格交换系数：1/秒 */
  diffusion: 4.2,
  /** 门洞喉部交换倍率（烟囱效应） */
  doorBoost: 1.7,
  /** 风扇：射流长度 / 半宽 / 中心风速(px/s) / 全场回流比例 */
  fanLen: 380,
  fanWidth: 85,
  fanSpeed: 280,
  fanReturn: 0.1,
  /** 吹出一个门后，从另一个门回来的进风比例 */
  fanBack: 0.32,
  /** 吸风机：作用半径 / 吸力(px/s) / 滤芯半径 / 过滤速率(1/秒) */
  exhaustR: 190,
  exhaustSpeed: 220,
  filterR: 44,
  filterRate: 4,
  /** 浓度上限 */
  cap: 4,
  dt: 1 / 60,
  seconds: 15,
} as const

/* ------------------------------------------------------------------ 场 */

interface Field {
  c: Float32Array
  u: Float32Array
  v: Float32Array
  solid: Uint8Array
}

function newField(): Field {
  return {
    c: new Float32Array(NX * NY),
    u: new Float32Array(NX * NY),
    v: new Float32Array(NX * NY),
    solid: new Uint8Array(NX * NY),
  }
}

/** 标注格子：本地矩形/圆 → 全局格子 */
function markLocal(
  solid: Uint8Array,
  side: Side,
  shape: { kind: 'circle'; x: number; y: number; r: number } | { kind: 'rect'; x: number; y: number; w: number; h: number },
): void {
  for (let y = 0; y < NY; y++) {
    for (let x = 0; x < ROOM_W; x++) {
      // 本格中心换算回「房间本地坐标」（x 指向隔墙；AI 侧左右镜像）
      const localX = side === 'player' ? (x + 0.5) * CELL : ROOM_PX - (x + 0.5) * CELL
      const localY = (y + 0.5) * CELL
      const inside =
        shape.kind === 'circle'
          ? Math.hypot(localX - shape.x, localY - shape.y) <= shape.r
          : Math.abs(localX - shape.x) <= shape.w / 2 && Math.abs(localY - shape.y) <= shape.h / 2
      if (inside) solid[y * NX + (side === 'player' ? COL_PLAYER : COL_AI) + x] = 1
    }
  }
}

function buildField(pros: Record<Side, Prop[]>): Field {
  const f = newField()
  // 隔墙
  for (let y = 0; y < NY; y++) {
    const inDoor = DOOR_ROWS.some(([a, b]) => y >= a && y <= b)
    if (inDoor) continue
    for (let x = WALL_X; x <= WALL_X + 2; x++) f.solid[y * NX + x] = 1
  }
  for (const side of ['player', 'ai'] as Side[]) {
    for (const [px, py] of PILLARS) markLocal(f.solid, side, { kind: 'circle', x: px, y: py, r: PILLAR_R })
    for (const p of pros[side]) {
      if (p.kind === 'board') {
        markLocal(f.solid, side, {
          kind: 'rect',
          x: p.x,
          y: p.y,
          w: p.vertical ? BOARD_THICK : BOARD_LEN,
          h: p.vertical ? BOARD_LEN : BOARD_THICK,
        })
      } else if (p.kind !== 'source') {
        // 烟源不占格：烟从机器周围冒出来，不然烟会被自己的机器困死
        markLocal(f.solid, side, { kind: 'circle', x: p.x, y: p.y, r: PROP_R[p.kind] })
      }
    }
  }
  return f
}

/* ------------------------------------------------------------------ 气流 */

function fillVelocity(f: Field, pros: Record<Side, Prop[]>): void {
  f.u.fill(0)
  f.v.fill(0)
  for (const side of ['player', 'ai'] as Side[]) {
    const ownFrom = side === 'player' ? COL_PLAYER : COL_AI
    const ownTo = ownFrom + ROOM_W - 1
    for (const p of pros[side]) {
      if (p.kind !== 'fan' && p.kind !== 'exhaust') continue
      const gx = toGlobal(side, p.x)
      const gy = p.y
      const [dx, dy] = toGlobalDir(side, p.dir ?? 0)
      // 风扇射流 / 吸风机吸力允许越过门洞作用到隔墙和对面房间（这就是「把烟吹进去 / 吸进来」）
      for (let y = 0; y < NY; y++) {
        for (let x = 0; x < NX; x++) {
          const i = y * NX + x
          if (f.solid[i]) continue
          const px = PX_PLAYER + (x + 0.5) * CELL
          const py = (y + 0.5) * CELL
          const rx = px - gx
          const ry = py - gy
          if (p.kind === 'fan') {
            const along = rx * dx + ry * dy
            const perp = Math.abs(-rx * dy + ry * dx)
            let speed = 0
            if (along > 0 && along < P.fanLen && perp < P.fanWidth) {
              speed = P.fanSpeed * (1 - along / P.fanLen) * Math.exp(-((perp / P.fanWidth) ** 2))
            }
            f.u[i] += speed * dx
            f.v[i] += speed * dy
            // 回流只在自己房间里产生（否则就是凭空吹别人的烟）
            if (x >= ownFrom && x <= ownTo) {
              f.u[i] -= P.fanSpeed * P.fanReturn * dx
              f.v[i] -= P.fanSpeed * P.fanReturn * dy
            }
          } else {
            const r = Math.hypot(rx, ry)
            if (r > P.exhaustR || r < 1) continue
            const cos = (rx * dx + ry * dy) / r
            if (cos < -0.35) continue
            const wgt = (1 - r / P.exhaustR) ** 1.4 * (0.45 + 0.55 * Math.max(0, cos))
            f.u[i] += (-rx / r) * P.exhaustSpeed * wgt
            f.v[i] += (-ry / r) * P.exhaustSpeed * wgt
          }
        }
      }
      if (p.kind === 'fan' && Math.abs(dx) > 0.7) {
        // 风扇把烟吹出一个门 → 房间要进风，风从另一个门回来，顺手把对面的烟捎进来
        const blownDoor = doorAtY(gy)
        const inflow = P.fanSpeed * P.fanBack
        const dirIn = side === 'player' ? -1 : 1 // 从隔墙吹进自己房间
        if (blownDoor >= 0) {
          // 玩家：靠墙 3 格 + 门洞；AI：门洞 + 靠墙 3 格
          const x0 = side === 'player' ? COL_PLAYER + ROOM_W - 3 : WALL_X
          const x1 = side === 'player' ? WALL_X + 2 : COL_AI + 2
          for (let d = 0; d < DOOR_ROWS.length; d++) {
            if (d === blownDoor) continue
            const [a, b] = DOOR_ROWS[d]
            for (let y = a; y <= b; y++) {
              for (let x = x0; x <= x1; x++) {
                const i = y * NX + x
                if (f.solid[i]) continue
                f.u[i] += dirIn * inflow
              }
            }
          }
        }
      }
    }
  }
  for (let i = 0; i < f.u.length; i++) {
    const x = i % NX
    const y = Math.floor(i / NX)
    // 门洞喉部：烟囱效应，气流加速
    const throat = x >= WALL_X && x <= WALL_X + 2 && DOOR_ROWS.some(([a, b]) => y >= a && y <= b)
    const mult = throat ? P.doorBoost : 1
    let u = f.u[i] * mult
    let v = f.v[i] * mult
    const sp = Math.hypot(u, v)
    if (sp > 900) {
      u *= 900 / sp
      v *= 900 / sp
    }
    f.u[i] = u
    f.v[i] = v
  }
}

/* ------------------------------------------------------------------ 步进 */

function advect1(f: Field, axis: 'x' | 'y'): void {
  const src = f.c
  const out = new Float32Array(src.length)
  const dt = P.dt
  for (let y = 0; y < NY; y++) {
    for (let x = 0; x < NX; x++) {
      const i = y * NX + x
      if (f.solid[i]) continue
      const vel = axis === 'x' ? f.u[i] : f.v[i]
      const a = Math.min(1, Math.abs(vel) * dt / CELL)
      const nbx = axis === 'x' ? x - Math.sign(vel) : x
      const nby = axis === 'y' ? y - Math.sign(vel) : y
      if (nbx < 0 || nbx >= NX || nby < 0 || nby >= NY) {
        out[i] = src[i]
        continue
      }
      const ni = nby * NX + nbx
      out[i] = f.solid[ni] ? src[i] : (1 - a) * src[i] + a * src[ni]
    }
  }
  f.c = out
}

function diffuse(f: Field): void {
  const src = f.c
  const out = new Float32Array(src.length)
  out.set(src)
  const k = P.diffusion * P.dt
  for (let y = 0; y < NY; y++) {
    const doorRow = DOOR_ROWS.some(([a, b]) => y >= a && y <= b)
    for (let x = 0; x < NX; x++) {
      const i = y * NX + x
      if (f.solid[i]) continue
      // 隔墙门洞喉部：交换系数加倍（烟囱效应）
      const throat = doorRow && x >= WALL_X && x <= WALL_X + 2
      const kk = throat ? k * P.doorBoost : k
      let sum = 0
      let n = 0
      for (const ni of [i - 1, i + 1, i - NX, i + NX]) {
        if (ni < 0 || ni >= src.length || f.solid[ni]) continue
        sum += src[ni]
        n++
      }
      out[i] = src[i] + kk * (sum - n * src[i])
    }
  }
  f.c = out
}

function clampField(f: Field): void {
  for (let i = 0; i < f.c.length; i++) {
    if (f.c[i] < 0) f.c[i] = 0
    else if (f.c[i] > P.cap) f.c[i] = P.cap
  }
}

/* ------------------------------------------------------------------ 一局 */

export interface RoundResult {
  /** 房间平均浓度 ×100，0～240 */
  score: Record<Side, number>
  /** 门洞区平均浓度 ×100，平局用 */
  doorScore: Record<Side, number>
  /** 全程峰值 */
  peak: Record<Side, number>
  /** 烟离开自家房间的比例 */
  escaped: Record<Side, number>
}

function runField(plans: Record<Side, Prop[]>): { f: Field; peak: Record<Side, number> } {
  const f = buildField(plans)
  const steps = Math.round(P.seconds / P.dt)
  const tail = Math.round(steps * 0.85)
  let peak = { player: 0, ai: 0 }
  for (let s = 0; s < steps; s++) {
    fillVelocity(f, plans)
    for (const side of ['player', 'ai'] as Side[]) {
      for (const p of plans[side]) {
        if (p.kind !== 'source') continue
        const gx = Math.floor((toGlobal(side, p.x) - PX_PLAYER) / CELL)
        const gy = Math.floor(p.y / CELL)
        f.c[gy * NX + gx] += P.sourceRate * P.dt
      }
    }
    advect1(f, 'x')
    advect1(f, 'y')
    diffuse(f)
    const decay = Math.exp(-P.decay * P.dt)
    for (let i = 0; i < f.c.length; i++) f.c[i] *= decay
    for (const side of ['player', 'ai'] as Side[]) {
      for (const p of plans[side]) {
        if (p.kind !== 'exhaust') continue
        const gx = toGlobal(side, p.x)
        const gy = p.y
        const x0 = side === 'player' ? COL_PLAYER : COL_AI
        for (let y = 0; y < NY; y++) {
          for (let x = x0; x < x0 + ROOM_W; x++) {
            const i = y * NX + x
            if (f.solid[i]) continue
            const px = PX_PLAYER + (x + 0.5) * CELL
            const py = (y + 0.5) * CELL
            if (Math.hypot(px - gx, py - gy) <= P.filterR) {
              f.c[i] -= P.filterRate * f.c[i] * P.dt
            }
          }
        }
      }
    }
    clampField(f)
    if (s >= tail && s % 10 === 0) {
      peak = { player: Math.max(peak.player, avg(f, 'player')), ai: Math.max(peak.ai, avg(f, 'ai')) }
    }
  }
  return { f, peak }
}

export function simulate(plans: Record<Side, Prop[]>): RoundResult {
  const { f, peak } = runField(plans)
  const score = { player: avg(f, 'player') * 100, ai: avg(f, 'ai') * 100 }
  const doorScore = { player: doorAvg(f, 'player') * 100, ai: doorAvg(f, 'ai') * 100 }
  const total = roomTotal(f, 'player') + roomTotal(f, 'ai')
  const escaped = {
    player: total > 0 ? roomTotal(f, 'ai') / total : 0,
    ai: total > 0 ? roomTotal(f, 'player') / total : 0,
  }
  return { score, doorScore, peak: { player: peak.player * 100, ai: peak.ai * 100 }, escaped }
}

function roomCells(side: Side): number[] {
  const out: number[] = []
  const x0 = side === 'player' ? COL_PLAYER : COL_AI
  for (let y = 0; y < NY; y++) for (let x = x0; x < x0 + ROOM_W; x++) out.push(y * NX + x)
  return out
}

function avg(f: Field, side: Side): number {
  let sum = 0
  let n = 0
  for (const i of roomCells(side)) {
    if (f.solid[i]) continue
    sum += f.c[i]
    n++
  }
  return n ? sum / n : 0
}

function roomTotal(f: Field, side: Side): number {
  let sum = 0
  for (const i of roomCells(side)) if (!f.solid[i]) sum += f.c[i]
  return sum
}

/** 门洞区：贴隔墙的 4 列 × 两个门洞高度带 */
function doorAvg(f: Field, side: Side): number {
  let sum = 0
  let n = 0
  const x0 = side === 'player' ? COL_PLAYER : COL_AI
  for (const [a, b] of DOOR_ROWS) {
    for (let y = a; y <= b; y++) {
      for (let k = 0; k < 4; k++) {
        const x = side === 'player' ? x0 + ROOM_W - 1 - k : x0 + k
        const i = y * NX + x
        if (f.solid[i]) continue
        sum += f.c[i]
        n++
      }
    }
  }
  return n ? sum / n : 0
}

/* ------------------------------------------------------------------ 合法摆放 */

export function canPlace(props: Prop[], p: Prop): boolean {
  const w = p.kind === 'board' ? (p.vertical ? BOARD_THICK : BOARD_LEN) : PROP_R[p.kind] * 2
  const h = p.kind === 'board' ? (p.vertical ? BOARD_LEN : BOARD_THICK) : PROP_R[p.kind] * 2
  if (p.x - w / 2 < 2 || p.x + w / 2 > 558 || p.y - h / 2 < 2 || p.y + h / 2 > 558) return false
  for (const [px, py] of PILLARS) {
    if (p.kind === 'board') {
      const nx = Math.min(Math.max(px, p.x - w / 2), p.x + w / 2)
      const ny = Math.min(Math.max(py, p.y - h / 2), p.y + h / 2)
      if (Math.hypot(px - nx, py - ny) < PILLAR_R + 2) return false
    } else if (Math.hypot(px - p.x, py - p.y) < PILLAR_R + PROP_R[p.kind] + 4) {
      return false
    }
  }
  for (const q of props) {
    if (q === p) continue
    if (p.kind === 'board' || q.kind === 'board') {
      const b = p.kind === 'board' ? p : q
      const o = p.kind === 'board' ? q : p
      const bw = b.vertical ? BOARD_THICK / 2 : BOARD_LEN / 2
      const bh = b.vertical ? BOARD_LEN / 2 : BOARD_THICK / 2
      const or = PROP_R[o.kind] + 4
      const nx = Math.min(Math.max(o.x, b.x - bw), b.x + bw)
      const ny = Math.min(Math.max(o.y, b.y - bh), b.y + bh)
      if (Math.hypot(o.x - nx, o.y - ny) < or) return false
    } else if (Math.hypot(p.x - q.x, p.y - q.y) < PROP_R[p.kind] + PROP_R[q.kind] + 4) {
      return false
    }
  }
  return true
}

/* ------------------------------------------------------------------ 性格 */

export type Persona = 'rush' | 'guard' | 'balance' | 'gambler'

const PERSONAS: Record<Persona, string> = {
  rush: '激进 · 单门烟囱',
  guard: '保守 · 封门守家',
  balance: '均衡 · 双门对冲',
  gambler: '冒险型 · 吸门口',
}

interface Plan {
  sources: Array<[number, number]>
  fan: [number, number, number]
  board: [number, number, boolean]
  exhaust: [number, number, number]
}

const PLANS: Record<Persona, Plan> = {
  // 两个烟源贴 1 号门，风扇朝门吹，挡板封死 2 号门：所有烟只走一个烟囱
  rush: {
    sources: [
      [470, 175],
      [470, 245],
    ],
    fan: [390, 210, 0],
    board: [548, 410, true],
    exhaust: [500, 410, 0],
  },
  // 挡板封 1 号门，两个烟源贴 2 号门，风扇把烟全推 2 号门，吸风机守屋中央
  guard: {
    sources: [
      [470, 380],
      [470, 450],
    ],
    fan: [390, 410, 0],
    board: [548, 210, true],
    exhaust: [280, 280, 4],
  },
  // 1 号门猛推，2 号门用挡板半封，吸风机守屋中央
  balance: {
    sources: [
      [470, 175],
      [300, 400],
    ],
    fan: [390, 210, 0],
    board: [548, 410, true],
    exhaust: [280, 280, 4],
  },
  // 两门都开，吸风机贴着 1 号门把来烟吃掉，风扇把自家烟推出 2 号门
  gambler: {
    sources: [
      [450, 300],
      [450, 450],
    ],
    fan: [380, 430, 0],
    board: [250, 250, false],
    exhaust: [548, 210, 0],
  },
}

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v))

function mulberry32(seed: number): () => number {
  let t = seed >>> 0
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

function makeBuild(persona: Persona, difficulty: 0 | 1 | 2, rnd: () => number): Prop[] {
  const plan = PLANS[persona]
  const amp = [55, 26, 8][difficulty]
  const dirFlip = [0.45, 0.22, 0.06][difficulty]
  const props: Prop[] = []
  for (const [x, y] of plan.sources) {
    props.push({ kind: 'source', x: clamp(x + noise(amp, rnd), 30, 530), y: clamp(y + noise(amp, rnd), 30, 530) })
  }
  const fanDir = rnd() < dirFlip ? (plan.fan[2] + 1 + Math.floor(rnd() * 7)) % 8 : plan.fan[2]
  const exDir = rnd() < dirFlip ? (plan.exhaust[2] + 1 + Math.floor(rnd() * 7)) % 8 : plan.exhaust[2]
  props.push({ kind: 'fan', x: clamp(plan.fan[0] + noise(amp, rnd), 30, 530), y: clamp(plan.fan[1] + noise(amp, rnd), 30, 530), dir: fanDir })
  props.push({
    kind: 'board',
    x: clamp(plan.board[0] + noise(amp, rnd), 55, 505),
    y: clamp(plan.board[1] + noise(amp, rnd), 55, 505),
    vertical: rnd() < dirFlip ? !plan.board[2] : plan.board[2],
  })
  props.push({ kind: 'exhaust', x: clamp(plan.exhaust[0] + noise(amp, rnd), 30, 530), y: clamp(plan.exhaust[1] + noise(amp, rnd), 30, 530), dir: exDir })
  return repair(props)
}

function noise(amp: number, rnd: () => number): number {
  return (rnd() * 2 - 1) * amp
}

/** 重叠就往背墙方向挪，直到合法 */
function repair(props: Prop[]): Prop[] {
  const out: Prop[] = []
  for (const p of props) {
    const q = { ...p }
    for (let k = 0; k < 80; k++) {
      if (canPlace(out, q)) break
      q.x -= 10
      if (q.x < 30) {
        q.x = 300
        q.y -= 10
        if (q.y < 30) q.y = 300
      }
    }
    out.push(q)
  }
  return out
}

/* ------------------------------------------------------------------ 对战 */

export function playGame(a: Persona, b: Persona, difficulty: 0 | 1 | 2, seed: number): RoundResult {
  const rnd = mulberry32(seed)
  return simulate({ player: makeBuild(a, difficulty, rnd), ai: makeBuild(b, difficulty, rnd) })
}

/* ------------------------------------------------------------------ CLI */

const fmt = (n: number, d = 1): string => n.toFixed(d).padStart(5)
const pct = (x: number): string => `${(x * 100).toFixed(0).padStart(3)}%`

const cmd = process.argv[2] ?? 'trace'

if (cmd === 'trace') {
  console.log('每种性格自己打自己（中难度，各 1 局）：')
  for (const p of Object.keys(PERSONAS) as Persona[]) {
    const r = playGame(p, p, 1, 12345)
    console.log(
      `  ${PERSONAS[p].padEnd(15)} 烟量 ${fmt(r.score.player)}  峰值 ${fmt(r.peak.player)}  门口 ${fmt(r.doorScore.player)}  外流 ${pct(r.escaped.player)}`,
    )
  }
  console.log('\n性格对撞（中难度，同种子）：')
  for (const [a, b] of [
    ['rush', 'guard'],
    ['rush', 'balance'],
    ['guard', 'gambler'],
    ['balance', 'gambler'],
  ] as Array<[Persona, Persona]>) {
    const r = playGame(a, b, 1, 9001)
    console.log(
      `  ${PERSONAS[a].slice(0, 4)} vs ${PERSONAS[b].slice(0, 4)}  ${fmt(r.score.player)} : ${fmt(r.score.ai)}  门口 ${fmt(r.doorScore.player)} : ${fmt(r.doorScore.ai)}`,
    )
  }
}

if (cmd === 'stats') {
  const n = Number(process.argv[3] ?? 40)
  const diff = Number(process.argv[4] ?? 1) as 0 | 1 | 2
  const list = Object.keys(PERSONAS) as Persona[]
  const table: Record<string, { win: number; bo: number }> = {}
  for (const a of list) {
    for (const b of list) {
      if (a === b) continue
      let win = 0
      let bo = 0
      for (let i = 0; i < n; i++) {
        const r = playGame(a, b, diff, 1000 + i * 37)
        if (r.score.player < r.score.ai) win++
        bo += r.score.player - r.score.ai
      }
      table[`${a}>${b}`] = { win: win / n, bo: bo / n }
    }
  }
  console.log(`每种性格 vs 其他三种，各 ${n} 局（低烟量者胜）`)
  console.log('            ' + list.map((p) => PERSONAS[p].slice(0, 4).padEnd(10)).join(''))
  for (const a of list) {
    const row = list.map((b) => (a === b ? '     -    ' : `${pct(table[`${a}>${b}`].win)}(${fmt(table[`${a}>${b}`].bo)})`)).join(' ')
    console.log(PERSONAS[a].padEnd(12) + row)
  }
  console.log('\n括号内为平均烟量差（负=先手更干净）')
}

if (cmd === 'map') {
  const rush = makeBuild('rush', 2, mulberry32(9))
  const { f } = runField({ player: [], ai: rush })
  const chars = (v: number): string =>
    v < 0.02 ? ' ' : v < 0.08 ? '·' : v < 0.2 ? '░' : v < 0.45 ? '▒' : v < 1 ? '▓' : '█'
  console.log('烟量热图（只打印 AI 房间，左边界=隔墙；每格 20px）')
  for (let y = 0; y < NY; y++) {
    let line = ''
    for (let x = COL_AI; x < COL_AI + ROOM_W; x++) {
      const i = y * NX + x
      line += f.solid[i] ? '#' : chars(f.c[i])
    }
    console.log(String(y).padStart(2) + ' ' + line)
  }
  console.log('\n第 10 行（风扇轴线，y=210）从隔墙往房间深处：浓度 / 风速')
  for (let x = COL_AI; x < COL_AI + 18; x++) {
    const i = 10 * NX + x
    const c = f.c[i]
    const sp = Math.hypot(f.u[i], f.v[i])
    console.log(`  x=${x} c=${c.toFixed(3)} v=${sp.toFixed(0)}`)
  }
}

if (cmd === 'cross') {
  const rush = makeBuild('rush', 2, mulberry32(9))
  const empty: Prop[] = []
  const caseA: Prop[] = [{ kind: 'board', x: 548, y: 210, vertical: true }]
  const caseB: Prop[] = [{ kind: 'board', x: 548, y: 410, vertical: true }]
  console.log('单侧空房（无道具、无烟源）迎接激进烟囱：看烟从哪个门进来')
  for (const [name, props] of [
    ['空房', empty],
    ['封 1 号门', caseA],
    ['封 2 号门', caseB],
  ] as Array<[string, Prop[]]>) {
    const r = simulate({ player: props, ai: rush })
    console.log(`  ${name.padEnd(10)} 空房烟量 ${fmt(r.score.player)}`)
  }
}

if (cmd === 'board') {
  const build = (p: Persona, withoutBoard = false): Prop[] => {
    const b = makeBuild(p, 2, mulberry32(5))
    return withoutBoard ? b.filter((x) => x.kind !== 'board') : b
  }
  console.log('挡板价值：只拆挡板，其他三件不动（困难档误差）')
  const cases: Array<[string, Prop[], Prop[]]> = [
    ['保守封门 vs 激进烟囱', build('guard'), build('rush')],
    ['保守不封门 vs 激进烟囱', build('guard', true), build('rush')],
    ['激进封门 vs 保守烟囱', build('rush'), build('guard')],
    ['激进不封门 vs 保守烟囱', build('rush', true), build('guard')],
  ]
  const rush = build('rush')
  const selfSeal = rush.map((p) => (p.kind === 'board' ? { ...p, x: 548, y: 210, vertical: true } : p))
  const extra: Array<[string, Prop[], Prop[]]> = [
    ['激进把挡板封自己烟囱', selfSeal, build('guard')],
    ['激进挡板封对面门（正常）', rush, build('guard')],
    ['激进不带挡板', build('rush', true), build('guard')],
  ]
  for (const [name, p, a] of cases.concat(extra)) {
    const r = simulate({ player: p, ai: a })
    console.log(`  ${name.padEnd(20)} 自家 ${fmt(r.score.player)}  对手 ${fmt(r.score.ai)}`)
  }
}

if (cmd === 'ablation') {
  const base = makeBuild('balance', 2, mulberry32(7))
  const opponent = makeBuild('balance', 2, mulberry32(11))
  const variants: Array<[string, Prop[]]> = [
    ['完整', base],
    ['拆掉风扇', base.filter((p) => p.kind !== 'fan')],
    ['拆掉挡板', base.filter((p) => p.kind !== 'board')],
    ['拆掉吸风机', base.filter((p) => p.kind !== 'exhaust')],
    ['只剩烟源', base.filter((p) => p.kind === 'source')],
  ]
  console.log('拆件对照（左侧用不同配置，右侧固定为完整均衡）')
  for (const [name, props] of variants) {
    const r = simulate({ player: props, ai: opponent })
    console.log(`  ${name.padEnd(6)} 自家烟量 ${fmt(r.score.player)}  对手 ${fmt(r.score.ai)}  门口 ${fmt(r.doorScore.player)}`)
  }
}
