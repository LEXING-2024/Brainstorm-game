/**
 * 碰撞形状：圆形与凸多边形。
 * 多边形统一按逆时针（y 轴向上）存储，法线朝外。
 */
import { Vec2, vcross, vdot, vlen, vnorm, vscale, vrotate } from '../math'

export interface MassData {
  /** 面积（用于按目标质量反推密度） */
  area: number
  /** 单位密度下的转动惯量（关于局部原点，即质心） */
  inertia1: number
}

export class Circle {
  readonly kind = 'circle' as const
  constructor(public readonly radius: number) {}

  massData(): MassData {
    const area = Math.PI * this.radius * this.radius
    return { area, inertia1: 0.5 * area * this.radius * this.radius }
  }

  aabb(pos: Vec2) {
    const r = this.radius
    return { minX: pos.x - r, minY: pos.y - r, maxX: pos.x + r, maxY: pos.y + r }
  }
}

export class Polygon {
  readonly kind = 'polygon' as const
  readonly vertices: Vec2[]
  readonly normals: Vec2[]

  constructor(points: Vec2[]) {
    this.vertices = ensureCCW(convexHull(points))
    this.normals = []
    const n = this.vertices.length
    for (let i = 0; i < n; i++) {
      const a = this.vertices[i]
      const b = this.vertices[(i + 1) % n]
      // 逆时针多边形的外法线：边方向 (dx, dy) 的外法线是 (dy, -dx)
      this.normals.push(vnorm({ x: b.y - a.y, y: -(b.x - a.x) }))
    }
  }

  massData(): MassData {
    const n = this.vertices.length
    let area2 = 0
    let inertia = 0
    for (let i = 0; i < n; i++) {
      const p = this.vertices[i]
      const q = this.vertices[(i + 1) % n]
      const cross = vcross(p, q)
      area2 += cross
      inertia += cross * (vdot(p, p) + vdot(p, q) + vdot(q, q))
    }
    const area = Math.abs(area2) / 2
    return { area, inertia1: Math.abs(inertia) / 12 }
  }

  aabb(pos: Vec2, angle: number) {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (const v of this.vertices) {
      const w = vrotate(v, angle)
      const x = w.x + pos.x
      const y = w.y + pos.y
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
    return { minX, minY, maxX, maxY }
  }
}

export type Shape = Circle | Polygon

/** 有符号面积（逆时针为正） */
export function signedArea(points: Vec2[]): number {
  let s = 0
  for (let i = 0; i < points.length; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    s += vcross(a, b)
  }
  return s / 2
}

function ensureCCW(points: Vec2[]): Vec2[] {
  if (signedArea(points) < 0) return points.slice().reverse()
  return points
}

/** 凸包（Andrew monotone chain），用于把视觉轮廓简化成合法碰撞体 */
export function convexHull(points: Vec2[]): Vec2[] {
  const pts = dedupe(points)
  if (pts.length < 3) return pts
  pts.sort((a, b) => (a.x === b.x ? a.y - b.y : a.x - b.x))
  const cross = (o: Vec2, a: Vec2, b: Vec2) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const lower: Vec2[] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop()
    }
    lower.push(p)
  }
  const upper: Vec2[] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop()
    }
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  const hull = lower.concat(upper)
  return hull.length >= 3 ? hull : pts
}

function dedupe(points: Vec2[]): Vec2[] {
  const out: Vec2[] = []
  for (const p of points) {
    if (!out.some((q) => Math.abs(q.x - p.x) < 1e-6 && Math.abs(q.y - p.y) < 1e-6)) out.push(p)
  }
  return out
}

/** 圆角矩形轮廓 */
export function roundedRect(halfW: number, halfH: number, radius: number): Vec2[] {
  const r = Math.min(radius, Math.min(halfW, halfH))
  const pts: Vec2[] = []
  const corners: Array<[number, number, number]> = [
    [halfW - r, -halfH + r, -Math.PI / 2],
    [halfW - r, halfH - r, 0],
    [-halfW + r, halfH - r, Math.PI / 2],
    [-halfW + r, -halfH + r, Math.PI],
  ]
  for (const [cx, cy, start] of corners) {
    for (let i = 0; i <= 3; i++) {
      const a = start + (Math.PI / 2) * (i / 3)
      pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r })
    }
  }
  return pts
}

/** 半椭圆凸起（地面小丘） */
export function halfEllipse(cx: number, halfWidth: number, height: number, segments = 18): Vec2[] {
  const pts: Vec2[] = []
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const a = Math.PI - Math.PI * t
    pts.push({ x: cx + Math.cos(a) * halfWidth, y: Math.sin(a) * height })
  }
  return pts
}

/** 余弦缓坡凸起：两端切线水平，不会像半椭圆那样形成“墙” */
export function cosineBump(cx: number, halfWidth: number, height: number, segments = 26): Vec2[] {
  const pts: Vec2[] = []
  for (let i = 0; i <= segments; i++) {
    const t = -1 + (2 * i) / segments
    const y = height * Math.cos((Math.PI * t) / 2) ** 2
    pts.push({ x: cx + t * halfWidth, y })
  }
  return pts
}

/** 把轮廓按质心偏移平移（COM 不在几何中心时使用） */
export function shiftPoints(points: Vec2[], dx: number, dy: number): Vec2[] {
  return points.map((p) => ({ x: p.x - dx, y: p.y - dy }))
}

export { vscale }
