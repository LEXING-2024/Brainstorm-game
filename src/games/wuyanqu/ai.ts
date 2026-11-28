/**
 * AI 的四种打法与三档手抖。
 * 关键不是「聪明」，而是「有立场」：每种性格都能被另一种布置针对。
 */
import { DIFFICULTY, MAP, NO_SMOKE, type Difficulty, type PersonaId } from './config'
import { RNG } from '../../core/math'
import { repairPlacement, snap } from './map'
import type { AiPlan, Prop } from './types'

interface Template {
  sources: Array<[number, number]>
  fan: [number, number, number]
  board: [number, number, boolean]
  exhaust: [number, number, number]
  /** 挡板固定塞在无烟区主入口（不参与门翻转/手抖） */
  boardZone?: boolean
  /** 挡板固定贴某个门（0/1），保证 AI 真的封得住 */
  boardDoor?: 0 | 1
}

const TEMPLATES: Record<PersonaId, Template> = {
  // 两个烟源贴 1 号门，风扇朝门吹，挡板封 2 号门；无烟区只靠吸风机
  rush: {
    sources: [
      [470, 175],
      [470, 245],
    ],
    fan: [390, 210, 0],
    board: [548, 410, true],
    boardDoor: 1,
    exhaust: [100, 280, 0],
  },
  // 挡板堵无烟区主入口，两个烟源贴 2 号门，吸风机守区内
  guard: {
    sources: [
      [470, 380],
      [470, 450],
    ],
    fan: [390, 410, 0],
    board: [190, 280, true],
    exhaust: [100, 410, 0],
    boardZone: true,
  },
  // 风扇在无烟区里做风帘，挡板封 2 号门，吸风机守回风缝
  balance: {
    sources: [
      [470, 175],
      [300, 400],
    ],
    fan: [100, 280, 0],
    board: [548, 410, true],
    boardDoor: 1,
    exhaust: [100, 500, 0],
  },
  // 两门都放，无烟区不设防
  gambler: {
    sources: [
      [450, 300],
      [450, 450],
    ],
    fan: [380, 430, 0],
    board: [548, 210, true],
    boardDoor: 0,
    exhaust: [548, 410, 0],
  },
}

/** 模板坐标以 560 标准房为基准，换地图时按房间边长缩放 */
function templateScale(): number {
  return MAP.room.size / 560
}

export interface AiHistory {
  /** 玩家上一局的主烟囱（0/1，-1 无） */
  lastDoor: number
  /** 最近 4 局的门，越新越靠后 */
  doors: number[]
  /** 玩家上一局挡板封的门 */
  lastBoardDoor: number
  rounds: number
}

export function emptyHistory(): AiHistory {
  return { lastDoor: -1, doors: [], lastBoardDoor: -1, rounds: 0 }
}

/** 上下翻转：1 号门 ↔ 2 号门，围绕两门中心的和翻转 */
function flipY(y: number): number {
  return doorLocalCenter(0) + doorLocalCenter(1) - y
}

function doorLocalCenter(index: 0 | 1): number {
  const d = MAP.doors[index]
  return (d.y0 + d.y1) / 2 - MAP.room.y0
}

function flipDirY(dir: number): number {
  if (dir === 0 || dir === 4) return dir
  return (8 - dir) % 8
}

function jitter(amp: number, rng: RNG): number {
  return (rng.next() * 2 - 1) * amp
}

function withId(p: Prop, id: string): Prop {
  return { ...p, id }
}

export interface AiOptions {
  difficulty: Difficulty
  history: AiHistory
  rng: RNG
}

export function planAi({ difficulty, history, rng }: AiOptions): AiPlan {
  const cfg = DIFFICULTY[difficulty]
  let persona = rng.pick(cfg.personas)
  let flip = rng.chance(0.5)

  // 困难档会读上一局的门：你走哪，我封哪
  if (difficulty === 'hard' && history.lastDoor >= 0) {
    persona = rng.chance(0.72) ? 'guard' : 'rush'
    // guard 默认封 1 号门：你上局走 2 号门才需要翻
    flip = persona === 'guard' ? history.lastDoor === 1 : rng.chance(0.5)
  } else if (persona === 'guard' && history.lastDoor >= 0 && rng.chance(0.7)) {
    flip = history.lastDoor === 1
  } else if (persona === 'rush' && history.doors.length >= 2) {
    // 冒险式记性：最近两局都走一个门，就猜另一个
    const a = history.doors[history.doors.length - 1]
    const b = history.doors[history.doors.length - 2]
    if (a === b) flip = a === 0
  }

  /** flip = 1 时，整套模板上下翻，烟囱换到另一个门 */
  const doorBet: 0 | 1 = flip ? 1 : 0
  const tp = TEMPLATES[persona]
  const scale = templateScale()
  const amp = cfg.jitter * scale
  const dirFlip = cfg.flip
  const margin = Math.max(18, 30 * scale)
  const max = MAP.room.size - margin

  const raw: Prop[] = []
  for (let i = 0; i < tp.sources.length; i++) {
    let y = tp.sources[i][1] * scale
    if (flip) y = flipY(y)
    raw.push({
      id: `ai-source-${i + 1}`,
      kind: 'source',
      x: snap(clampLocal(tp.sources[i][0] * scale + jitter(amp, rng), margin, max)),
      y: snap(clampLocal(y + jitter(amp, rng), margin, max)),
      dir: 0,
      vertical: false,
      placed: true,
    })
  }

  let fanY = tp.fan[1] * scale
  if (flip) fanY = flipY(fanY)
  raw.push({
    id: 'ai-fan',
    kind: 'fan',
    x: snap(clampLocal(tp.fan[0] * scale + jitter(amp, rng), margin, max)),
    y: snap(clampLocal(fanY + jitter(amp, rng), margin, max)),
    dir: rng.chance(dirFlip) ? (tp.fan[2] + 1 + rng.int(0, 6)) % 8 : flip ? flipDirY(tp.fan[2]) : tp.fan[2],
    vertical: false,
    placed: true,
  })

  let boardX = tp.board[0] * scale
  let boardY = tp.board[1] * scale
  let boardVertical = tp.board[2]
  if (tp.boardZone) {
    boardX = NO_SMOKE.wallX
    boardY = (NO_SMOKE.entry.y0 + NO_SMOKE.entry.y1) / 2
    boardVertical = true
  } else if (tp.boardDoor != null) {
    const door = (flip ? 1 - tp.boardDoor : tp.boardDoor) as 0 | 1
    boardX = MAP.room.size - 12
    boardY = doorLocalCenter(door)
    boardVertical = true
  } else {
    if (flip) boardY = flipY(boardY)
    boardX = snap(clampLocal(boardX + jitter(amp, rng), margin, max))
    boardY = snap(clampLocal(boardY + jitter(amp, rng), margin, max))
    boardVertical = rng.chance(dirFlip) ? !boardVertical : boardVertical
  }
  raw.push({
    id: 'ai-board',
    kind: 'board',
    x: boardX,
    y: boardY,
    dir: 0,
    vertical: boardVertical,
    placed: true,
  })

  let exY = tp.exhaust[1] * scale
  if (flip) exY = flipY(exY)
  raw.push({
    id: 'ai-exhaust',
    kind: 'exhaust',
    x: snap(clampLocal(tp.exhaust[0] * scale + jitter(amp, rng), margin, max)),
    y: snap(clampLocal(exY + jitter(amp, rng), margin, max)),
    dir: rng.chance(dirFlip) ? (tp.exhaust[2] + 1 + rng.int(0, 6)) % 8 : flip ? flipDirY(tp.exhaust[2]) : tp.exhaust[2],
    vertical: false,
    placed: true,
  })

  const props: Prop[] = []
  for (const p of raw) {
    const fixed = repairPlacement(props, p)
    props.push({ ...fixed, placed: true })
  }

  return {
    persona,
    doorBet,
    props,
    mind: mindText(persona, flip, history, difficulty),
  }
}

function clampLocal(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function mindText(persona: PersonaId, flip: boolean, history: AiHistory, difficulty: Difficulty): string {
  const last = history.lastDoor >= 0 ? history.lastDoor + 1 : 0
  if (persona === 'guard') {
    if (last) {
      return difficulty === 'hard'
        ? `你上一局从 ${last} 号门走。烟源和风扇还是朝那边，挡板我堵无烟区入口。`
        : `我猜你还会走 ${last} 号门；挡板先堵无烟区主入口，回风缝留一口。`
    }
    return `挡板堵无烟区主入口，回风缝留一口；你从门里灌进来，也得先过吸风机。`
  }
  if (persona === 'rush') {
    const push = flip ? 2 : 1
    return `两个烟源全怼 ${push} 号门，挡板封另一个门。无烟区只留吸风机，猜你灌不进来。`
  }
  if (persona === 'balance') {
    const seal = flip ? 1 : 2
    return `风扇在无烟区里朝入口吹风帘，挡板封 ${seal} 号门。你封哪边，我都还有另一边。`
  }
  // 冒险型：挡板和吸风机都放在门口，无烟区不设防
  const suck = flip ? 1 : 2
  return `吸风机贴 ${suck} 号门，挡板封 ${3 - suck} 号门。无烟区空着，看你打不打得进来。`
}
