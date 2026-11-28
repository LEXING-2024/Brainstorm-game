/**
 * 碰撞检测：
 *  - 凸多边形 vs 凸多边形（SAT + 参考面裁剪，可产生两个接触点）
 *  - 圆 vs 凸多边形
 *  - 圆 vs 圆
 * 法线约定：manifold.normal 由 bodyA 指向 bodyB。
 */
import { Vec2, clamp, vadd, vdot, vlen, vnorm, vrotate, vrotateInv, vscale, vsub } from '../math'
import { Body } from './body'
import { Polygon } from './shape'

export interface ManifoldPoint {
  point: Vec2
  penetration: number
}

export interface Manifold {
  normal: Vec2
  points: ManifoldPoint[]
}

export function collide(a: Body, b: Body): Manifold | null {
  if (a.shape.kind === 'circle' && b.shape.kind === 'circle') {
    return collideCircles(a, b)
  }
  if (a.shape.kind === 'polygon' && b.shape.kind === 'polygon') {
    return collidePolygons(a, b)
  }
  if (a.shape.kind === 'circle') {
    return collideCirclePolygon(a, b, true)
  }
  return collideCirclePolygon(b, a, false)
}

function collideCircles(a: Body, b: Body): Manifold | null {
  const ra = (a.shape as { radius: number }).radius
  const rb = (b.shape as { radius: number }).radius
  const delta = vsub(b.position, a.position)
  const dist = vlen(delta)
  const sum = ra + rb
  if (dist > sum) return null
  const normal = dist > 1e-6 ? vscale(delta, 1 / dist) : { x: 1, y: 0 }
  const point = vadd(a.position, vscale(normal, ra))
  return {
    normal,
    points: [{ point, penetration: sum - dist }],
  }
}

function collideCirclePolygon(circle: Body, poly: Body, circleIsA: boolean): Manifold | null {
  const radius = (circle.shape as { radius: number }).radius
  const shape = poly.shape as Polygon
  const localC = vrotateInv(vsub(circle.position, poly.position), poly.angle)
  const verts = shape.vertices
  const normals = shape.normals
  const n = verts.length

  let bestSep = -Infinity
  let bestIndex = 0
  for (let i = 0; i < n; i++) {
    const sep = vdot(vsub(localC, verts[i]), normals[i])
    if (sep > bestSep) {
      bestSep = sep
      bestIndex = i
    }
  }
  if (bestSep > radius) return null

  let localNormal: Vec2
  let pointLocal: Vec2
  let penetration: number

  if (bestSep < 0) {
    // 圆心落在多边形内部：沿最深的面向外推出
    localNormal = normals[bestIndex]
    penetration = radius - bestSep
    pointLocal = vscale(localNormal, -bestSep)
    pointLocal = vadd(localC, pointLocal)
  } else {
    // 圆心在多边形外部：求圆到最近线段的最近点
    const a = verts[bestIndex]
    const b = verts[(bestIndex + 1) % n]
    const ab = vsub(b, a)
    const denom = Math.max(vdot(ab, ab), 1e-9)
    const t = clamp(vdot(vsub(localC, a), ab) / denom, 0, 1)
    const closest = vadd(a, vscale(ab, t))
    const delta = vsub(localC, closest)
    const dist = vlen(delta)
    if (dist > radius) return null
    localNormal = dist > 1e-6 ? vnorm(delta) : normals[bestIndex]
    penetration = radius - dist
    pointLocal = closest
  }

  const worldNormal = vrotate(localNormal, poly.angle) // 多边形 → 圆
  const normal = circleIsA ? vscale(worldNormal, -1) : worldNormal
  const point = vadd(poly.position, vrotate(pointLocal, poly.angle))
  return { normal, points: [{ point, penetration }] }
}

interface FaceQuery {
  sep: number
  index: number
}

function findMaxSeparation(normals: Vec2[], verts: Vec2[], otherVerts: Vec2[]): FaceQuery {
  let bestSep = -Infinity
  let bestIndex = 0
  for (let i = 0; i < normals.length; i++) {
    const normal = normals[i]
    const origin = verts[i]
    let minD = Infinity
    for (let j = 0; j < otherVerts.length; j++) {
      const d = vdot(vsub(otherVerts[j], origin), normal)
      if (d < minD) minD = d
    }
    if (minD > bestSep) {
      bestSep = minD
      bestIndex = i
    }
  }
  return { sep: bestSep, index: bestIndex }
}

/** 保留满足 dot(p, n) <= offset 的点，必要时补交点 */
function clipSegment(a: Vec2, b: Vec2, normal: Vec2, offset: number): Vec2[] {
  const out: Vec2[] = []
  const da = vdot(normal, a) - offset
  const db = vdot(normal, b) - offset
  if (da <= 0) out.push(a)
  if (db <= 0) out.push(b)
  if (da * db < 0) {
    const t = da / (da - db)
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  }
  return out
}

function dedupePoints(points: Vec2[]): Vec2[] {
  const out: Vec2[] = []
  for (const p of points) {
    if (!out.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.0015)) out.push(p)
  }
  return out
}

function collidePolygons(a: Body, b: Body): Manifold | null {
  const sepA = findMaxSeparation(a.worldNormals, a.worldVertices, b.worldVertices)
  const sepB = findMaxSeparation(b.worldNormals, b.worldVertices, a.worldVertices)
  if (sepA.sep > 0 || sepB.sep > 0) return null

  const refIsA = sepA.sep >= sepB.sep
  const ref = refIsA ? a : b
  const inc = refIsA ? b : a
  const refIndex = refIsA ? sepA.index : sepB.index
  const refNormal = ref.worldNormals[refIndex]
  const refV1 = ref.worldVertices[refIndex]
  const refV2 = ref.worldVertices[(refIndex + 1) % ref.worldVertices.length]

  // 入射边：法线与参考面法线最反平行的那条边
  let incIndex = 0
  let minDot = Infinity
  for (let i = 0; i < inc.worldNormals.length; i++) {
    const d = vdot(refNormal, inc.worldNormals[i])
    if (d < minDot) {
      minDot = d
      incIndex = i
    }
  }
  const incV1 = inc.worldVertices[incIndex]
  const incV2 = inc.worldVertices[(incIndex + 1) % inc.worldVertices.length]

  const tangent = vnorm(vsub(refV2, refV1))
  // 依次用参考面两侧的平面裁剪入射边，得到最多两个接触点
  let pts = clipSegment(incV1, incV2, vscale(tangent, -1), -vdot(refV1, tangent))
  if (pts.length === 2) {
    pts = clipSegment(pts[0], pts[1], tangent, vdot(refV2, tangent))
  } else if (pts.length === 1) {
    pts = clipSegment(pts[0], pts[0], tangent, vdot(refV2, tangent))
  }
  const unique = dedupePoints(pts)

  const points: ManifoldPoint[] = []
  for (const p of unique) {
    const penetration = -vdot(vsub(p, refV1), refNormal)
    if (penetration >= -0.01) {
      points.push({ point: p, penetration: Math.max(penetration, 0) })
    }
  }
  if (!points.length) return null

  const normal = refIsA ? refNormal : vscale(refNormal, -1)
  return { normal, points }
}
