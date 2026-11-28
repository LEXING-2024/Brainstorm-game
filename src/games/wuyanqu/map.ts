/**
 * 地图、摆位合法性与物理实心格。
 * 所有摆位都用「房间本地坐标」：x 从自家背墙指向隔墙，y 从上到下。
 */
import { MAP, NO_SMOKE, PROPS, type PropKind } from './config'
import { MAPS, type GameMapDef } from './maps'
import type { Prop, Side } from './types'

export let ROOM = MAP.room.size
let currentMapId = MAPS.find((m) => m.room === 560)?.id ?? MAPS[0].id

export function currentMap(): GameMapDef {
  return MAPS.find((m) => m.id === currentMapId) ?? MAPS[0]
}

/**
 * 切换地图：重建房间、隔墙、无烟区、门洞和烟场网格。
 * 必须在 new Smoke / new Stage 之前调用；之后所有模块都读同一份 MAP / NO_SMOKE。
 */
export function applyMap(id: string): void {
  const def = MAPS.find((m) => m.id === id) ?? MAPS[0]
  currentMapId = def.id
  const size = def.room
  const cell = MAP.cell
  const roomY0 = 40
  const roomCols = Math.round(size / cell)
  const wallCols = 3
  const zoneCols = Math.max(1, Math.floor(size / 3 / cell))
  const zoneX1 = zoneCols * cell
  const wallX = zoneX1 + 10
  const entryMid = Math.round(size / 2)
  const entryY0 = entryMid - 50
  const ventY1 = size - 40
  const ventY0 = size - 80
  const doorH = 100
  const doors: Array<{ y0: number; y1: number; label: string }> = []
  const doorRows: Array<[number, number]> = []
  for (let i = 0; i < 2; i++) {
    const localY0 = clamp(Math.round(size * def.doorYs[i]), 0, size - doorH)
    const localY1 = localY0 + doorH
    doors.push({ y0: roomY0 + localY0, y1: roomY0 + localY1, label: String(i + 1) })
    doorRows.push([Math.floor(localY0 / cell), Math.floor((localY1 - 1) / cell)])
  }

  ROOM = size
  MAP.w = size * 2 + 60 + 100
  MAP.playH = size + 80
  MAP.h = MAP.playH + 80
  MAP.room.size = size
  MAP.room.x0 = 50
  MAP.room.y0 = roomY0
  MAP.wall.x0 = 50 + size
  MAP.wall.w = 60
  MAP.ai.x0 = 50 + size + 60
  MAP.cols = roomCols * 2 + wallCols
  MAP.rows = roomCols
  MAP.wallCol = roomCols
  MAP.aiCol = roomCols + wallCols
  MAP.doorRows = doorRows
  MAP.doors = doors
  MAP.pillarR = def.pillarR
  MAP.pillars = def.pillars
  MAP.walls = def.walls.map((w) => ({ ...w }))

  NO_SMOKE.x0 = 0
  NO_SMOKE.x1 = zoneX1
  NO_SMOKE.wallX = wallX
  NO_SMOKE.zoneCols = zoneCols
  NO_SMOKE.entry.y0 = entryY0
  NO_SMOKE.entry.y1 = entryY0 + 100
  NO_SMOKE.vent.y0 = ventY0
  NO_SMOKE.vent.y1 = ventY1
  NO_SMOKE.cells = [0, 3, 6]
}

applyMap(currentMapId)

/** 无烟区隔断：主入口和回风缝之外是实心玻璃墙 */
function partitionSegments(): Array<{ x0: number; x1: number; y0: number; y1: number }> {
  const segments: Array<[number, number]> = [
    [0, NO_SMOKE.entry.y0],
    [NO_SMOKE.entry.y1, NO_SMOKE.vent.y0],
    [NO_SMOKE.vent.y1, ROOM],
  ]
  return segments.map(([y0, y1]) => ({
    x0: NO_SMOKE.wallX - 7,
    x1: NO_SMOKE.wallX + 7,
    y0,
    y1,
  }))
}

/** 本地坐标是否在无烟区内 */
export function inNoSmoke(x: number, y: number): boolean {
  return x >= NO_SMOKE.x0 && x <= NO_SMOKE.x1 && y >= 0 && y <= ROOM
}

export function inNoSmokeEntry(y: number): boolean {
  return y >= NO_SMOKE.entry.y0 && y <= NO_SMOKE.entry.y1
}

export function inNoSmokeVent(y: number): boolean {
  return y >= NO_SMOKE.vent.y0 && y <= NO_SMOKE.vent.y1
}

/**
 * 无烟区隔断的本地矩形，给绘制和摆位共用
 */

export function snap(v: number, step = 2): number {
  return Math.round(v / step) * step
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

export function localToGlobalX(side: Side, x: number): number {
  return side === 'player' ? MAP.room.x0 + x : MAP.ai.x0 + (ROOM - x)
}

export function globalToLocalX(side: Side, gx: number): number {
  return side === 'player' ? gx - MAP.room.x0 : ROOM - (gx - MAP.ai.x0)
}

export function localToGlobalY(y: number): number {
  return MAP.room.y0 + y
}

export function globalToLocalY(gy: number): number {
  return gy - MAP.room.y0
}

export function propSize(p: Pick<Prop, 'kind' | 'vertical'>): { w: number; h: number; r: number } {
  const spec = PROPS[p.kind]
  if (p.kind === 'board') {
    const len = spec.len ?? 100
    const thick = spec.thick ?? 14
    return p.vertical ? { w: thick, h: len, r: 0 } : { w: len, h: thick, r: 0 }
  }
  return { w: spec.r * 2, h: spec.r * 2, r: spec.r }
}

export function propRect(p: Prop): { x0: number; y0: number; x1: number; y1: number } {
  const s = propSize(p)
  return { x0: p.x - s.w / 2, y0: p.y - s.h / 2, x1: p.x + s.w / 2, y1: p.y + s.h / 2 }
}

function rectOverlap(
  a: { x0: number; y0: number; x1: number; y1: number },
  b: { x0: number; y0: number; x1: number; y1: number },
  pad: number,
): boolean {
  return a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad
}

function circleRect(
  cx: number,
  cy: number,
  r: number,
  rect: { x0: number; y0: number; x1: number; y1: number },
  pad: number,
): boolean {
  const nx = clamp(cx, rect.x0, rect.x1)
  const ny = clamp(cy, rect.y0, rect.y1)
  return Math.hypot(cx - nx, cy - ny) < r + pad
}

/** 两件道具是否打架（本地坐标） */
export function propsCollide(a: Prop, b: Prop, pad = 4): boolean {
  const ra = propSize(a)
  const rb = propSize(b)
  if (ra.r > 0 && rb.r > 0) {
    return Math.hypot(a.x - b.x, a.y - b.y) < ra.r + rb.r + pad
  }
  if (ra.r > 0 && rb.r === 0) {
    return circleRect(a.x, a.y, ra.r, propRect(b), pad)
  }
  if (ra.r === 0 && rb.r > 0) {
    return circleRect(b.x, b.y, rb.r, propRect(a), pad)
  }
  return rectOverlap(propRect(a), propRect(b), pad)
}

/** 和柱子是否打架 */
export function pillarCollide(p: Prop): boolean {
  const s = propSize(p)
  // 挡板竖着塞在无烟区主入口时，本来就要卡在两根柱子之间；
  // 这里不额外加 4 px 安全垫，否则 100 长的挡板永远塞不进 106.7 的净宽。
  const pad =
    p.kind === 'board' && p.vertical && inNoSmokeEntry(p.y) && Math.abs(p.x - NO_SMOKE.wallX) <= 8
      ? 0
      : 4
  for (const [px, py] of MAP.pillars) {
    if (s.r > 0) {
      if (Math.hypot(p.x - px, p.y - py) < s.r + MAP.pillarR + pad) return true
    } else if (circleRect(px, py, MAP.pillarR, propRect(p), pad)) {
      return true
    }
  }
  return false
}

/** 和内隔墙是否打架 */
export function wallCollide(p: Prop): boolean {
  const rect = propRect(p)
  for (const w of MAP.walls) {
    if (rectOverlap(rect, { x0: w.x, y0: w.y, x1: w.x + w.w, y1: w.y + w.h }, 4)) return true
  }
  return false
}

/** 和玻璃隔断是否打架；挡板塞在主入口里不算打架 */
export function partitionCollide(p: Prop): boolean {
  const rect = propRect(p)
  for (const seg of partitionSegments()) {
    if (rectOverlap(rect, seg, 2)) return true
  }
  return false
}

/**
 * 摆位是否合法。
 * - 完整待在房间内（留 2～4 px）
 * - 不压柱子、不压无烟区隔断、不压别的道具
 * - 烟源不能放进无烟区
 * - 挡板贴门允许，贴墙允许；竖着塞进无烟区主入口也允许
 */
export function canPlace(props: Prop[], candidate: Prop, ignoreId?: string): boolean {
  const s = propSize(candidate)
  if (s.r > 0) {
    if (candidate.x - s.r < 2 || candidate.x + s.r > ROOM - 2) return false
    if (candidate.y - s.r < 2 || candidate.y + s.r > ROOM - 2) return false
  } else {
    const rect = propRect(candidate)
    if (rect.x0 < 2 || rect.x1 > ROOM - 2 || rect.y0 < 2 || rect.y1 > ROOM - 2) return false
  }
  if (candidate.kind === 'source' && inNoSmoke(candidate.x, candidate.y)) return false
  if (pillarCollide(candidate)) return false
  if (wallCollide(candidate)) return false
  if (partitionCollide(candidate)) return false
  for (const p of props) {
    if (!p.placed || p.id === candidate.id || p.id === ignoreId) continue
    if (propsCollide(candidate, p)) return false
  }
  return true
}

/** 找一块最近的合法空位（用于 AI 模板修复） */
export function repairPlacement(props: Prop[], candidate: Prop): Prop {
  if (canPlace(props, candidate, candidate.id)) return candidate

  // 地图有内隔墙后，沿 x 退 + 上下试探已经不够用了：
  // 直接在所有 10 px 网格上找离候选点最近的合法位置，保留方向和摆放姿态。
  let best: Prop | null = null
  let bestDist = Number.POSITIVE_INFINITY
  const edge = 30
  for (let y = edge; y <= ROOM - edge; y += 10) {
    for (let x = edge; x <= ROOM - edge; x += 10) {
      const test = { ...candidate, x: snap(x), y: snap(y) }
      if (!canPlace(props, test, candidate.id)) continue
      const dist = Math.hypot(test.x - candidate.x, test.y - candidate.y)
      if (dist < bestDist) {
        best = test
        bestDist = dist
      }
    }
  }
  return best ?? candidate
}

export function doorRowsGlobal(index: number): [number, number] {
  return MAP.doorRows[index]
}

/** 本地 y 落在哪个门里（留 30 px 容差）；不在门附近返回 -1 */
export function doorAtLocalY(y: number, tolerance = 24): number {
  for (let i = 0; i < MAP.doors.length; i++) {
    const d = MAP.doors[i]
    const lo = d.y0 - MAP.room.y0
    const hi = d.y1 - MAP.room.y0
    if (y >= lo - tolerance && y <= hi + tolerance) return i
  }
  return -1
}

/** 挡板是否竖着堵在无烟区主入口 */
export function boardZone(p: Prop): boolean {
  if (p.kind !== 'board' || !p.placed || !p.vertical) return false
  if (Math.abs(p.x - NO_SMOKE.wallX) > 8) return false
  return inNoSmokeEntry(p.y)
}

/** 挡板贴不贴门：必须靠近隔墙，且 y 在门洞范围 */
export function boardDoor(p: Prop): number {
  if (p.kind !== 'board' || !p.placed) return -1
  /** 只有竖着贴门才算封门：门洞 100 高，挡板 100 长 */
  if (!p.vertical) return -1
  if (p.x < ROOM - 70) return -1
  return doorAtLocalY(p.y, 6)
}

/** 道具大致挡在哪个门（含吸风机贴门） */
export function propDoor(p: Prop): number {
  if (!p.placed) return -1
  if (p.kind === 'board') return boardDoor(p)
  if (p.x < ROOM - 80) return -1
  return doorAtLocalY(p.y, 10)
}

/** 道具中心到门中心的距离 */
export function distToDoor(p: Prop, door: number): number {
  const d = MAP.doors[door]
  const cy = (d.y0 + d.y1) / 2 - MAP.room.y0
  return Math.abs(p.y - cy)
}

/** 玩家主烟囱：风扇指向的门优先，否则烟源最近的门 */
export function chimneyDoor(props: Prop[]): { door: number; pushing: boolean } {
  const fan = props.find((p) => p.placed && p.kind === 'fan')
  const sources = props.filter((p) => p.placed && p.kind === 'source')
  if (fan) {
    const dx = fan.dir === 0 ? 1 : fan.dir === 4 ? -1 : fan.dir === 1 || fan.dir === 7 ? Math.SQRT1_2 : fan.dir === 3 || fan.dir === 5 ? -Math.SQRT1_2 : 0
    if (dx > 0.4) {
      const reachY = fan.y
      const door = doorAtLocalY(reachY, 30)
      if (door >= 0) return { door, pushing: true }
    }
  }
  if (sources.length) {
    let best = -1
    let bestD = Infinity
    for (let i = 0; i < MAP.doors.length; i++) {
      for (const s of sources) {
        const d = distToDoor(s, i)
        if (d < bestD) {
          bestD = d
          best = i
        }
      }
    }
    if (bestD < 70) return { door: best, pushing: true }
  }
  return { door: -1, pushing: false }
}

/** 生成物理实心格：隔墙 + 柱子 + 挡板 / 风扇 / 吸风机（烟源不占格） */
export function buildSolid(player: Prop[], ai: Prop[]): Uint8Array {
  const solid = new Uint8Array(MAP.cols * MAP.rows)
  const idx = (x: number, y: number): number => y * MAP.cols + x

  // 隔墙，门洞留空
  for (let x = MAP.wallCol; x < MAP.wallCol + 3; x++) {
    for (let y = 0; y < MAP.rows; y++) {
      const inDoor = MAP.doorRows.some(([a, b]) => y >= a && y <= b)
      if (!inDoor) solid[idx(x, y)] = 1
    }
  }

  // 无烟区玻璃隔断：只留主入口和回风缝
  const playerPartitionX = Math.floor(NO_SMOKE.wallX / MAP.cell)
  const aiPartitionX = Math.floor((MAP.cols * MAP.cell - NO_SMOKE.wallX) / MAP.cell)
  for (let y = 0; y < MAP.rows; y++) {
    const localY = (y + 0.5) * MAP.cell
    const blocked = !inNoSmokeEntry(localY) && !inNoSmokeVent(localY)
    if (blocked) {
      solid[idx(playerPartitionX, y)] = 1
      solid[idx(aiPartitionX, y)] = 1
    }
  }

  // 柱子与内隔墙：两侧本地坐标相同
  for (let y = 0; y < MAP.rows; y++) {
    for (let x = 0; x < MAP.cols; x++) {
      if (x >= MAP.wallCol && x < MAP.aiCol) continue
      const localX = x < MAP.wallCol ? (x - MAP.playerCol + 0.5) * MAP.cell : ROOM - (x - MAP.aiCol + 0.5) * MAP.cell
      const localY = (y + 0.5) * MAP.cell
      let hit = false
      for (const [px, py] of MAP.pillars) {
        if (Math.hypot(localX - px, localY - py) < MAP.pillarR) {
          hit = true
          break
        }
      }
      if (!hit) {
        for (const w of MAP.walls) {
          if (localX >= w.x && localX <= w.x + w.w && localY >= w.y && localY <= w.y + w.h) {
            hit = true
            break
          }
        }
      }
      if (hit) solid[idx(x, y)] = 1
    }
  }

  const mark = (side: Side, p: Prop): void => {
    if (!p.placed || p.kind === 'source') return
    const s = propSize(p)
    const colBase = side === 'player' ? MAP.playerCol : MAP.aiCol
    for (let ly = 0; ly < MAP.rows; ly++) {
      for (let lx = 0; lx < MAP.cols / 2 + 1; lx++) {
        const gx = colBase + lx
        if (gx >= MAP.wallCol && side === 'player') break
        if (gx >= MAP.cols) break
        const localX = side === 'player' ? (lx + 0.5) * MAP.cell : ROOM - (lx + 0.5) * MAP.cell
        const localY = (ly + 0.5) * MAP.cell
        let hit = false
        if (s.r > 0) {
          hit = Math.hypot(localX - p.x, localY - p.y) < s.r
        } else {
          const rect = propRect(p)
          hit = localX >= rect.x0 && localX <= rect.x1 && localY >= rect.y0 && localY <= rect.y1
        }
        if (hit) solid[idx(gx, ly)] = 1
      }
    }
  }

  for (const p of player) mark('player', p)
  for (const p of ai) mark('ai', p)
  return solid
}

/** 玩家开局：4 件道具，两个烟源合并成一件「双烟源」 */
export function emptyPlayerProps(): Prop[] {
  const scale = ROOM / 560
  const d0 = MAP.doors[0]
  const d1 = MAP.doors[1]
  const door1Mid = ((d0.y0 + d0.y1) / 2 - MAP.room.y0)
  const door2Mid = ((d1.y0 + d1.y1) / 2 - MAP.room.y0)
  const props: Prop[] = [
    {
      id: 'source',
      kind: 'source',
      x: snap(470 * scale),
      y: snap(door1Mid),
      dir: 0,
      vertical: false,
      placed: false,
      power: 2,
    },
    { id: 'fan', kind: 'fan', x: snap(390 * scale), y: snap(door1Mid - 24 * scale), dir: 0, vertical: false, placed: false },
    { id: 'board', kind: 'board', x: snap(ROOM - 12), y: snap(door2Mid), dir: 0, vertical: true, placed: false },
    { id: 'exhaust', kind: 'exhaust', x: snap(100 * scale), y: snap(ROOM / 2), dir: 0, vertical: false, placed: false },
  ]
  // 新地图有内隔墙，模板起点可能正好压在墙上；开局先把 4 件都修到最近的合法位置。
  // 修复时临时标记已占位，避免两件道具被修到同一个空位。
  for (const p of props) {
    p.placed = true
    Object.assign(p, repairPlacement(props, p))
  }
  for (const p of props) p.placed = false
  return props
}

/** 某件道具在 9 格结算图里的位置（用于结果页标注） */
export function cellOf(p: Prop): { row: number; col: number } {
  const col = clamp(Math.floor(p.x / (ROOM / 3)), 0, 2)
  const row = clamp(Math.floor(p.y / (ROOM / 3)), 0, 2)
  return { row, col }
}

/** 9 格平均浓度（0～4） */
export function nineCells(density: (x: number, y: number) => number): number[] {
  const out: number[] = []
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      let sum = 0
      let n = 0
      const x0 = col * (ROOM / 3)
      const x1 = (col + 1) * (ROOM / 3)
      const y0 = row * (ROOM / 3)
      const y1 = (row + 1) * (ROOM / 3)
      for (let y = y0 + 5; y < y1; y += 10) {
        for (let x = x0 + 5; x < x1; x += 10) {
          sum += density(x, y)
          n++
        }
      }
      out.push(n ? sum / n : 0)
    }
  }
  return out
}

export function kindName(kind: PropKind): string {
  return PROPS[kind].name
}
