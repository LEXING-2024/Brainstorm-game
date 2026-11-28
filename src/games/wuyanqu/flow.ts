/**
 * 气流场：风扇射流、吸风机吸力、门洞加速、回风。
 * 与 tools/wuyanqu-sim.ts 同一套公式：一次速度场只依赖布置，整局算一次即可。
 */
import { MAP, PHYS, PROPS } from './config'
import type { Prop, Side } from './types'

export interface FlowInput {
  u: Float32Array
  v: Float32Array
  solid: Uint8Array
}

/** 房间尺寸变了，风扇/吸风机的有效半径也跟着缩放 */
function mapScale(): number {
  return MAP.room.size / 560
}

/**
 * 风/吸力不能穿墙。
 * 从道具中心向目标格做一条粗采样线；起点附近的实心格属于道具自身，跳过。
 */
function lineClear(
  solid: Uint8Array,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  ignoreR: number,
): boolean {
  const nx = MAP.cols
  const cell = MAP.cell
  const dist = Math.hypot(x1 - x0, y1 - y0)
  const steps = Math.max(2, Math.ceil(dist / 8))
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    const px = x0 + (x1 - x0) * t
    const py = y0 + (y1 - y0) * t
    if (Math.hypot(px - x0, py - y0) <= ignoreR) continue
    const cx = Math.floor(px / cell)
    const cy = Math.floor(py / cell)
    if (cx < 0 || cx >= nx || cy < 0 || cy >= MAP.rows) return false
    if (solid[cy * nx + cx]) return false
  }
  return true
}

/** 房间本地 x → 场坐标 x（0 = 物理 x=50） */
export function localToFieldX(side: Side, x: number): number {
  return side === 'player' ? x : MAP.cols * MAP.cell - x
}

/** 房间本地方向 → 全局方向（AI 的 x 分量镜像） */
export function globalDir(side: Side, dir: number): [number, number] {
  const dx = dir === 0 || dir === 1 || dir === 7 ? 1 : dir === 3 || dir === 4 || dir === 5 ? -1 : 0
  const dy = dir === 1 || dir === 2 || dir === 3 ? 1 : dir === 5 || dir === 6 || dir === 7 ? -1 : 0
  return side === 'player' ? [dx, dy] : [-dx, dy]
}

/** 风扇轴线落在哪个门（本地 y，px） */
export function doorAtY(yPx: number): number {
  return MAP.doorRows.findIndex(([a, b]) => yPx >= a * MAP.cell && yPx <= (b + 1) * MAP.cell)
}

export function fillVelocity(f: FlowInput, plans: Record<Side, Prop[]>): void {
  f.u.fill(0)
  f.v.fill(0)
  const NX = MAP.cols
  const NY = MAP.rows
  const CELL = MAP.cell
  const roomCells = Math.round(MAP.room.size / CELL)
  const scale = mapScale()
  const fanLen = PHYS.fanLen * scale
  const fanWidth = PHYS.fanWidth * scale
  const exhaustR = PHYS.exhaustR * scale

  for (const side of ['player', 'ai'] as Side[]) {
    const ownFrom = side === 'player' ? 0 : MAP.aiCol
    const ownTo = ownFrom + roomCells - 1
    for (const p of plans[side]) {
      if (p.kind !== 'fan' && p.kind !== 'exhaust') continue
      if (!p.placed) continue
      const gx = localToFieldX(side, p.x)
      const gy = p.y
      const [dx, dy] = globalDir(side, p.dir)
      const ignoreR = (p.kind === 'fan' ? PROPS.fan.r : PROPS.exhaust.r) + CELL * 1.5

      for (let y = 0; y < NY; y++) {
        for (let x = 0; x < NX; x++) {
          const i = y * NX + x
          if (f.solid[i]) continue
          const px = (x + 0.5) * CELL
          const py = (y + 0.5) * CELL
          const rx = px - gx
          const ry = py - gy

          if (p.kind === 'fan') {
            const along = rx * dx + ry * dy
            const perp = Math.abs(-rx * dy + ry * dx)
            let speed = 0
            if (along > 0 && along < fanLen && perp < fanWidth) {
              speed = PHYS.fanSpeed * (1 - along / fanLen) * Math.exp(-((perp / fanWidth) ** 2))
            }
            if (speed > 0 && !lineClear(f.solid, gx, gy, px, py, ignoreR)) speed = 0
            f.u[i] += speed * dx
            f.v[i] += speed * dy
            // 回流只在自己房间：风扇后面不能凭空吸别人的烟
            if (x >= ownFrom && x <= ownTo) {
              f.u[i] -= PHYS.fanSpeed * PHYS.fanReturn * dx
              f.v[i] -= PHYS.fanSpeed * PHYS.fanReturn * dy
            }
          } else {
            const r = Math.hypot(rx, ry)
            if (r > exhaustR || r < 1) continue
            const cos = (rx * dx + ry * dy) / r
            if (cos < -0.35) continue
            const wgt = (1 - r / exhaustR) ** 1.4 * (0.45 + 0.55 * Math.max(0, cos))
            if (wgt <= 0) continue
            if (!lineClear(f.solid, gx, gy, px, py, ignoreR)) continue
            f.u[i] += (-rx / r) * PHYS.exhaustSpeed * wgt
            f.v[i] += (-ry / r) * PHYS.exhaustSpeed * wgt
          }
        }
      }

      if (p.kind === 'fan' && Math.abs(dx) > 0.7) {
        // 风扇把一个门当出口 → 从另一个门进风，顺手把对面的烟捎回来
        const blownDoor = doorAtY(gy)
        const inflow = PHYS.fanSpeed * PHYS.fanBack
        const dirIn = side === 'player' ? -1 : 1
        if (blownDoor >= 0) {
          const x0 = side === 'player' ? MAP.wallCol - 3 : MAP.wallCol
          const x1 = side === 'player' ? MAP.wallCol + 2 : MAP.aiCol + 2
          for (let d = 0; d < MAP.doorRows.length; d++) {
            if (d === blownDoor) continue
            const [a, b] = MAP.doorRows[d]
            for (let y = a; y <= b; y++) {
              for (let x = x0; x <= x1; x++) {
                const i = y * NX + x
                if (i < 0 || i >= f.u.length || f.solid[i]) continue
                f.u[i] += dirIn * inflow
              }
            }
          }
        }
      }
    }
  }

  // 门洞喉部加速
  for (let i = 0; i < f.u.length; i++) {
    const x = i % NX
    const y = Math.floor(i / NX)
    const throat = x >= MAP.wallCol && x <= MAP.wallCol + 2 && MAP.doorRows.some(([a, b]) => y >= a && y <= b)
    const mult = throat ? PHYS.doorBoost : 1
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
