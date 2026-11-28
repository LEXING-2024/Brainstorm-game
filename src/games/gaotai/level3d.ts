/**
 * 3D 关卡几何：水平台板 → 竖直连接段 → **曲率连续**的弯 → 直道。
 * 物理（一串长方体 / trimesh）与渲染（ExtrudeGeometry）共用同一组采样点，保证画面与碰撞一致。
 */
import { clamp } from '../../core/math'
import { CURVE, PLACEMENT, PLATE, SCENE } from './config'
import type { ItemDef } from './types'
import { itemBounds } from './three/item3d'

export interface P2 {
  x: number
  y: number
}

/** smootherstep：两端一阶、二阶导都为 0 —— 弯道的起止曲率因此都是 0，接直线不生折点 */
function smoother(u: number): number {
  const t = clamp(u, 0, 1)
  return t * t * t * (t * (t * 6 - 15) + 10)
}

/**
 * 剖面折线：竖直连接段（台板底面 → shaftY，纯垂直、零坡度）+ 曲率连续的弯。
 * 弯的走向用「航向角 θ 从 −90° 平滑走到 0°」积分出来：
 *   dx = cos θ · ds, dy = sin θ · ds
 * θ 用 smootherstep 插值，所以两端的 dθ/ds = 0（曲率 0），
 * 竖直段末尾接上去是平滑相切的直线，出口接直道也是平滑相切的水平线，中间没有任何折点。
 * 积分结果再按 x/y 归一化到 (x0, shaftY) → (x1, 0)，两端切线（竖直 / 水平）保持不变。
 */
export function curvePolyline(): P2[] {
  const pts: P2[] = []
  // 1) 竖直连接段
  const drop = CURVE.y0 - CURVE.shaftY
  const shaftSegs = Math.max(8, Math.round(drop / 0.08))
  for (let i = 0; i <= shaftSegs; i++) {
    pts.push({ x: CURVE.x0, y: CURVE.y0 - drop * (i / shaftSegs) })
  }

  // 2) 弯：航向角积分（中点法），再归一化到目标跨度
  const N = CURVE.samples
  const heading = (u: number) => -Math.PI / 2 + (Math.PI / 2) * smoother(u)
  const rawX = [0]
  const rawY = [0]
  let ax = 0
  let ay = 0
  for (let i = 1; i <= N; i++) {
    const um = (i - 0.5) / N
    const th = heading(um)
    ax += Math.cos(th) / N
    ay += Math.sin(th) / N
    rawX.push(ax)
    rawY.push(ay)
  }
  const spanX = Math.max(1e-6, rawX[N])
  const spanY = Math.min(-1e-6, rawY[N])
  for (let i = 1; i <= N; i++) {
    pts.push({
      x: CURVE.x0 + (CURVE.x1 - CURVE.x0) * (rawX[i] / spanX),
      y: CURVE.shaftY + (0 - CURVE.shaftY) * (rawY[i] / spanY),
    })
  }
  return pts
}

/** 弯道在某个 x 处的表面高度（超出范围返回 -Infinity） */
export function curveYAt(x: number): number {
  const pts = curvePolyline()
  if (x < pts[0].x - 1e-6 || x > pts[pts.length - 1].x + 1e-6) return -Infinity
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    if (x >= Math.min(a.x, b.x) && x <= Math.max(a.x, b.x)) {
      const k = Math.abs(b.x - a.x) < 1e-9 ? 0 : (x - a.x) / (b.x - a.x)
      return a.y + (b.y - a.y) * k
    }
  }
  return pts[pts.length - 1].y
}

/** 任意 x 处最高的支撑面（阴影、粒子落点用） */
export function surfaceYAt(x: number): number {
  if (x <= CURVE.x1) {
    const y = curveYAt(x)
    if (y > -Infinity) return y
    return 0
  }
  return 0
}

/** 台面上的可摆放范围（世界 x / 相对赛道的 z） */
export function plateBounds(): { x0: number; x1: number; z0: number; z1: number } {
  return {
    x0: PLATE.x0 + PLACEMENT.inset,
    x1: PLATE.x1 - PLACEMENT.inset,
    z0: -PLATE.width / 2 + PLACEMENT.inset,
    z1: PLATE.width / 2 - PLACEMENT.inset,
  }
}

export function clampPlace(x: number, z: number): { x: number; z: number } {
  const b = plateBounds()
  return { x: clamp(x, b.x0, b.x1), z: clamp(z, b.z0, b.z1) }
}

export interface Quat {
  x: number
  y: number
  z: number
  w: number
}

export function qMul(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  }
}

/** 绕竖轴旋转（朝向，0–720° 归一化到 0–360） */
export function yawQuat(deg: number): Quat {
  const a = (deg * Math.PI) / 180 / 2
  return { x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }
}

/** 绕 X 轴（沿赛道）旋转 —— 俯仰：前低后高 / 前高后低 */
export function pitchQuat(deg: number): Quat {
  const a = (deg * Math.PI) / 180 / 2
  return { x: Math.sin(a), y: 0, z: 0, w: Math.cos(a) }
}

/** 绕 Z 轴（横向）旋转 —— 翻滚：左右侧倾 */
export function rollQuat(deg: number): Quat {
  const a = (deg * Math.PI) / 180 / 2
  return { x: 0, y: 0, z: Math.sin(a), w: Math.cos(a) }
}

/** 把物品画的那张「正面」翻到朝天：绕 X 轴 −90° */
export const FLAT_QUAT: Quat = { x: Math.sin(-Math.PI / 4), y: 0, z: 0, w: Math.cos(Math.PI / 4) }

/** 完整放置姿态：先躺平，再翻滚 / 俯仰（在自己身上转），最后绕竖轴摆朝向 */
export function placeQuat(yawDeg: number, pitchDeg = 0, rollDeg = 0): Quat {
  return qMul(
    yawQuat(yawDeg),
    qMul(pitchQuat(pitchDeg), qMul(rollQuat(rollDeg), FLAT_QUAT)),
  )
}

/** 四元数 → 3×3 旋转矩阵（行主序 m00..m22） */
function quatMatrix(q: Quat): number[] {
  const { x, y, z, w } = q
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ]
}

/** 转起来之后，物品「最低点」到中心的高度（AABB 的一半，圆心/球直接给半径） */
export function supportHalfY(item: ItemDef, q: Quat): number {
  const b = itemBounds(item)
  const m = quatMatrix(q)
  return Math.abs(m[3]) * b.hx + Math.abs(m[4]) * b.hy + Math.abs(m[5]) * (b.depth / 2)
}

/** 任意朝向下，物品中心离台面的高度（正好让最低点贴住台面） */
export function placeRestY(item: ItemDef, q: Quat): number {
  return PLATE.y + supportHalfY(item, q) + PLACEMENT.clearance
}

/** 平躺时的半高（厚度方向朝向天空） */
export function flatHalfHeight(item: ItemDef): number {
  return supportHalfY(item, placeQuat(0))
}

/** 平放时物品中心离台面的高度 */
export function plateRestY(item: ItemDef): number {
  return placeRestY(item, placeQuat(0))
}

/** 某姿态下物品沿世界 x / z 的半宽（旋转后 AABB 的投影） */
export function footprintHalf(item: ItemDef, q: Quat): { hx: number; hz: number } {
  if (item.shape.kind === 'circle') return { hx: item.shape.radius, hz: item.shape.radius }
  const b = itemBounds(item)
  const m = quatMatrix(q)
  return {
    hx: Math.abs(m[0]) * b.hx + Math.abs(m[1]) * b.hy + Math.abs(m[2]) * (b.depth / 2),
    hz: Math.abs(m[6]) * b.hx + Math.abs(m[7]) * b.hy + Math.abs(m[8]) * (b.depth / 2),
  }
}

/**
 * 落点收口：物品整体必须还在滑道内宽里面。
 * 否则贴边摆的宽件一出生就嵌进挡墙，边穿模边被弹飞；
 * 收进墙内侧之后，它就是擦着挡墙滑出去，符合直觉。
 */
export function clampPlaceFor(item: ItemDef, pose: PlacePose): { x: number; z: number } {
  const b = plateBounds()
  const half = footprintHalf(item, placeQuat(pose.yawDeg, pose.pitchDeg, pose.rollDeg))
  const zLimit = Math.min(b.z1, Math.max(0.1, SCENE.laneWidth / 2 - half.hz - 0.01))
  return { x: clamp(pose.x, b.x0, b.x1), z: clamp(pose.z, -zLimit, zLimit) }
}

export interface PlacePose {
  x: number
  z: number
  /** 绕竖轴朝向（度） */
  yawDeg: number
  /** 俯仰（度，绕 X 轴） */
  pitchDeg: number
  /** 翻滚（度，绕 Z 轴） */
  rollDeg: number
}

export function defaultPlace(): PlacePose {
  return { x: PLACEMENT.defaultX, z: PLACEMENT.defaultZ, yawDeg: 0, pitchDeg: 0, rollDeg: 0 }
}
