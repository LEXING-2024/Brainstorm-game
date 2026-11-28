/**
 * 软体拓扑：2D 轮廓 → 平滑 → 三角化 → 细分 → 约束表。
 *
 * 为什么用「单层薄壳」：香蕉、面包、拖鞋这类东西现实中就是薄片，
 * 弯、皱、压扁都发生在中面上，厚度只影响外观和碰撞半径。
 * 所以物理质点放在中面上（碰撞半径 = 厚度一半），渲染时把中面沿法线两侧各偏移半个厚度，
 * 再在轮廓边上补一圈侧壁 —— 看起来是实体，算起来是薄壳。
 */
import { ItemDef, ItemId } from '../types'
import { ITEM_DEPTH, itemBounds } from '../three/item3d'

export interface Vec2 {
  x: number
  y: number
}

export interface SoftTopology {
  item: ItemId
  /** 质点总数 */
  n: number
  /** 静止姿态（物品局部坐标，中面 z = 0），3n */
  rest: Float32Array
  /** 网格边，2 个索引一条 */
  edges: Uint32Array
  /** 抗弯约束：内部边 (a,b) 的对顶点 (c,d)，4 个索引一条 */
  bends: Uint32Array
  /** 三角形，3 个索引一个 */
  tris: Uint32Array
  /** 轮廓边界环（按顺序） */
  boundary: Uint32Array
  /** 每个质点的质量占比（和为 1） */
  weight: Float32Array
  /** 每个质点的半厚度：边缘收薄，中间最厚，上下壳合起来是圆顶 */
  thick: Float32Array
  /** 碰撞半径（厚度一半） */
  radius: number
  /** 整块厚度 */
  depth: number
  /** 渲染索引：双层壳 + 侧壁，已按 2n 个顶点编好 */
  renderIndex: Uint32Array
  /** 轮廓在局部坐标里的包围（用于摆放贴台面） */
  halfX: number
  halfY: number
}

function catmull(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t
  const t3 = t2 * t
  return {
    x:
      0.5 *
      (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  }
}

export function smoothLoop(points: Vec2[], step = 0.032): Vec2[] {
  const n = points.length
  if (n < 3) return points.slice()
  const dense: Vec2[] = []
  const per = 10
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n]
    const p1 = points[i]
    const p2 = points[(i + 1) % n]
    const p3 = points[(i + 2) % n]
    for (let k = 0; k < per; k++) dense.push(catmull(p0, p1, p2, p3, k / per))
  }
  // 按弧长等距重采样
  const cum: number[] = [0]
  let total = 0
  for (let i = 0; i < dense.length; i++) {
    const a = dense[i]
    const b = dense[(i + 1) % dense.length]
    total += Math.hypot(b.x - a.x, b.y - a.y)
    cum.push(total)
  }
  const count = Math.max(20, Math.round(total / step))
  const out: Vec2[] = []
  let seg = 0
  for (let i = 0; i < count; i++) {
    const s = (total * i) / count
    while (seg + 1 < cum.length && cum[seg + 1] < s) seg += 1
    const a = dense[seg % dense.length]
    const b = dense[(seg + 1) % dense.length]
    const len = cum[seg + 1] - cum[seg] || 1e-6
    const t = (s - cum[seg]) / len
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  }
  return out
}

function signedArea(p: Vec2[]): number {
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length]
    a += p[i].x * q.y - q.x * p[i].y
  }
  return a / 2
}

interface Tri {
  a: number
  b: number
  c: number
}

function cross(ax: number, ay: number, bx: number, by: number): number {
  return ax * by - ay * bx
}

function pointInTri(p: Vec2, a: Vec2, b: Vec2, c: Vec2): boolean {
  const d1 = cross(b.x - a.x, b.y - a.y, p.x - a.x, p.y - a.y)
  const d2 = cross(c.x - b.x, c.y - b.y, p.x - b.x, p.y - b.y)
  const d3 = cross(a.x - c.x, a.y - c.y, p.x - c.x, p.y - c.y)
  const neg = d1 < 0 || d2 < 0 || d3 < 0
  const pos = d1 > 0 || d2 > 0 || d3 > 0
  return !(neg && pos)
}

/** 耳切三角化（输入需为逆时针、无自交） */
export function earClip(points: Vec2[]): Tri[] {
  const n = points.length
  if (n < 3) return []
  const idx: number[] = []
  for (let i = 0; i < n; i++) idx.push(i)
  const out: Tri[] = []
  let guard = 0
  while (idx.length > 3 && guard++ < n * 4) {
    let clipped = false
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i - 1 + idx.length) % idx.length]
      const ib = idx[i]
      const ic = idx[(i + 1) % idx.length]
      const a = points[ia]
      const b = points[ib]
      const c = points[ic]
      if (cross(b.x - a.x, b.y - a.y, c.x - b.x, c.y - b.y) <= 1e-12) continue
      let blocked = false
      for (let k = 0; k < idx.length; k++) {
        const ik = idx[k]
        if (ik === ia || ik === ib || ik === ic) continue
        if (pointInTri(points[ik], a, b, c)) {
          blocked = true
          break
        }
      }
      if (blocked) continue
      out.push({ a: ia, b: ib, c: ic })
      idx.splice(i, 1)
      clipped = true
      break
    }
    if (!clipped) break
  }
  if (idx.length >= 3) {
    for (let i = 1; i < idx.length - 1; i++) out.push({ a: idx[0], b: idx[i], c: idx[i + 1] })
  }
  return out
}

/** 线性 1→4 细分：中点插入，形状不变、边长减半 */
function subdivide(points: Vec2[], tris: Tri[]): { points: Vec2[]; tris: Tri[] } {
  const pts = points.slice()
  const mid = new Map<string, number>()
  const getMid = (a: number, b: number): number => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`
    const hit = mid.get(key)
    if (hit !== undefined) return hit
    const p = { x: (pts[a].x + pts[b].x) / 2, y: (pts[a].y + pts[b].y) / 2 }
    const id = pts.length
    pts.push(p)
    mid.set(key, id)
    return id
  }
  const out: Tri[] = []
  for (const t of tris) {
    const ab = getMid(t.a, t.b)
    const bc = getMid(t.b, t.c)
    const ca = getMid(t.c, t.a)
    out.push({ a: t.a, b: ab, c: ca })
    out.push({ a: ab, b: t.b, c: bc })
    out.push({ a: ca, b: bc, c: t.c })
    out.push({ a: ab, b: bc, c: ca })
  }
  return { points: pts, tris: out }
}

const cache = new Map<ItemId, SoftTopology>()

export function softTopology(item: ItemDef): SoftTopology {
  const hit = cache.get(item.id)
  if (hit) return hit

  const pts = itemBounds(item).points
  let loop = smoothLoop(pts, item.id === 'banana' || item.id === 'slipper' ? 0.028 : 0.034)
  if (signedArea(loop) < 0) loop = loop.slice().reverse()

  let tris = earClip(loop)
  if (tris.length < 4) {
    // 兜底：扇形三角化，至少让它有面
    tris = []
    for (let i = 1; i < loop.length - 1; i++) tris.push({ a: 0, b: i, c: i + 1 })
  }
  const sub = subdivide(loop, tris)
  const points = sub.points
  const finalTris = sub.tris
  const n = points.length

  // 边表 + 每个边两侧的三角形
  const edgeKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`)
  const edgeMap = new Map<string, { a: number; b: number; t: number[] }>()
  for (let t = 0; t < finalTris.length; t++) {
    const tri = finalTris[t]
    const pairs: Array<[number, number]> = [
      [tri.a, tri.b],
      [tri.b, tri.c],
      [tri.c, tri.a],
    ]
    for (const [a, b] of pairs) {
      const key = edgeKey(a, b)
      const e = edgeMap.get(key)
      if (e) e.t.push(t)
      else edgeMap.set(key, { a: Math.min(a, b), b: Math.max(a, b), t: [t] })
    }
  }

  const edges: number[] = []
  const bends: number[] = []
  for (const e of edgeMap.values()) {
    edges.push(e.a, e.b)
    if (e.t.length === 2) {
      const t0 = finalTris[e.t[0]]
      const t1 = finalTris[e.t[1]]
      const opposite = (tri: Tri): number => (tri.a !== e.a && tri.a !== e.b ? tri.a : tri.b !== e.a && tri.b !== e.b ? tri.b : tri.c)
      bends.push(opposite(t0), opposite(t1), e.a, e.b)
    }
  }

  // 轮廓：只属于一个三角形的边，串成环
  const bnd = new Map<number, number[]>()
  for (const e of edgeMap.values()) {
    if (e.t.length === 1) {
      if (!bnd.has(e.a)) bnd.set(e.a, [])
      if (!bnd.has(e.b)) bnd.set(e.b, [])
      bnd.get(e.a)!.push(e.b)
      bnd.get(e.b)!.push(e.a)
    }
  }
  const ring: number[] = []
  if (bnd.size) {
    let cur = bnd.keys().next().value as number
    const start = cur
    const visited = new Set<number>()
    while (!visited.has(cur)) {
      ring.push(cur)
      visited.add(cur)
      const nxt = bnd.get(cur)!.find((x) => !visited.has(x))
      if (nxt === undefined) break
      cur = nxt
    }
    cur = start
    void cur
  }

  // 质量占比：三角形面积的三分之一累到三个顶点
  const weight = new Float32Array(n)
  let area = 0
  for (const t of finalTris) {
    const a = points[t.a]
    const b = points[t.b]
    const c = points[t.c]
    const ar = Math.abs(cross(b.x - a.x, b.y - a.y, c.x - a.x, c.y - a.y)) / 2
    area += ar
    weight[t.a] += ar / 3
    weight[t.b] += ar / 3
    weight[t.c] += ar / 3
  }
  if (area < 1e-9) weight.fill(1)
  let sum = 0
  for (let i = 0; i < n; i++) sum += weight[i]
  for (let i = 0; i < n; i++) weight[i] /= sum || 1

  // 静止坐标（中面 z = 0）
  const rest = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    rest[i * 3] = points[i].x
    rest[i * 3 + 1] = points[i].y
    rest[i * 3 + 2] = 0
  }

  // 每个节点到轮廓的距离 → 半厚度。中间厚、边上薄，剖面按 sqrt 收，接近圆边（枕头/面包感）。
  const thick = new Float32Array(n)
  const bdist = new Float32Array(n)
  let maxB = 1e-6
  for (let i = 0; i < n; i++) {
    let best = Infinity
    for (const bi of ring) {
      const dx = points[i].x - points[bi].x
      const dy = points[i].y - points[bi].y
      const d2 = dx * dx + dy * dy
      if (d2 < best) best = d2
    }
    bdist[i] = ring.length ? Math.sqrt(best) : 0
    if (bdist[i] > maxB) maxB = bdist[i]
  }
  const depth = ITEM_DEPTH[item.id] || 0.1
  const halfT = depth / 2
  const edge = item.id === 'slipper' ? 0.28 : 0.45
  for (let i = 0; i < n; i++) {
    const r = Math.min(1, bdist[i] / maxB)
    // 边上留一点厚度：太薄的话折起来就成了一张纸，边缘像刀片
    thick[i] = halfT * (edge + (1 - edge) * Math.sqrt(r))
  }

  // 面包割口：五道斜切口，直接把壳压出沟，光一照就是割痕
  if (item.id === 'bread') {
    for (let i = 0; i < n; i++) {
      const x = points[i].x
      const y = points[i].y
      for (let k = 0; k < 5; k++) {
        const cx = -0.075 + k * 0.037
        const ax = cx - 0.014
        const ay = -0.064
        const bx = cx + 0.016
        const by = 0.064
        const dx = bx - ax
        const dy = by - ay
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
        const px = ax + dx * t
        const py = ay + dy * t
        const d = Math.hypot(x - px, y - py)
        if (d < 0.0055) thick[i] *= 0.68 + 0.32 * (d / 0.0055)
      }
    }
  }

  // 渲染索引：上下两层 + 侧壁
  const idxArr: number[] = []
  for (const t of finalTris) {
    idxArr.push(t.a, t.b, t.c)
    idxArr.push(t.a + n, t.c + n, t.b + n)
  }
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    idxArr.push(a, b, a + n)
    idxArr.push(b, b + n, a + n)
  }

  let halfX = 0
  let halfY = 0
  for (const p of points) {
    halfX = Math.max(halfX, Math.abs(p.x))
    halfY = Math.max(halfY, Math.abs(p.y))
  }

  const topo: SoftTopology = {
    item: item.id,
    n,
    rest,
    edges: new Uint32Array(edges),
    bends: new Uint32Array(bends),
    tris: new Uint32Array(finalTris.flatMap((t) => [t.a, t.b, t.c])),
    boundary: new Uint32Array(ring),
    weight,
    thick,
    radius: depth / 2,
    depth,
    renderIndex: new Uint32Array(idxArr),
    halfX,
    halfY,
  }
  cache.set(item.id, topo)
  return topo
}
