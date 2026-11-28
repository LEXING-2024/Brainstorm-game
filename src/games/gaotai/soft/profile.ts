/**
 * 软体用的赛道剖面：把「竖直段 → 弯道 → 直道」那条折线变成可以查询的表面。
 *
 * 为什么是 2D：整条赛道在 z 方向是平移不变的（恒定截面 + 两侧挡墙），
 * 物品与赛道的碰撞就退化成「(x, y) 平面里到折线的有符号距离」，挡墙只在 z 方向夹一下。
 * 这样软体每帧上千次查询也不用碰任何三角面。
 *
 * 法线约定：沿折线从顶端往下走，**左法线**就是物体应该在的那一侧
 * （竖直段朝 +x、弯道朝上、直道朝上）。有符号距离为负 = 已经陷进赛道实体里。
 */
import { CURVE, TRACK } from '../config'
import { curvePolyline, type P2 } from '../level3d'

interface Seg {
  ax: number
  ay: number
  bx: number
  by: number
  ux: number
  uy: number
  nx: number
  ny: number
  len: number
}

interface Bucket {
  segs: int[]
  /** 这一段 x 带里表面高度范围（粗筛用：离得太远的点直接判没接触） */
  ymin: number
  ymax: number
}

type int = number

export interface SurfaceQuery {
  hit: boolean
  nx: number
  ny: number
  /** 有符号距离（负 = 陷进赛道；0 = 正好贴着） */
  sd: number
  /** 折线上离得最近的点 */
  px: number
  py: number
  /** 最近点落在段端点（而不是段内部）——拐角处的有符号距离不可信 */
  clamped: boolean
}

const BUCKET_W = 0.25
/** 段会被塞进左右各这么宽的桶里 */
const PAD = 0.03

export class TrackProfile {
  readonly pts: P2[] = []
  private readonly seg: Seg[] = []
  private readonly buckets: Bucket[] = []
  private readonly bx0: number
  private readonly stamps: Int32Array
  private stamp = 0

  constructor() {
    const pts = curvePolyline()
    const last = pts[pts.length - 1]
    if (last.x < TRACK.end) pts.push({ x: TRACK.end, y: last.y })
    this.pts = pts

    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]
      const b = pts[i]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const len = Math.hypot(dx, dy) || 1e-6
      this.seg.push({
        ax: a.x,
        ay: a.y,
        bx: b.x,
        by: b.y,
        ux: dx / len,
        uy: dy / len,
        nx: -dy / len,
        ny: dx / len,
        len,
      })
    }

    this.bx0 = CURVE.x0 - 0.6
    const count = Math.max(1, Math.ceil((TRACK.end + 1.2 - this.bx0) / BUCKET_W))
    for (let i = 0; i < count; i++) this.buckets.push({ segs: [], ymin: Infinity, ymax: -Infinity })

    for (let s = 0; s < this.seg.length; s++) {
      const g = this.seg[s]
      const i0 = Math.max(0, Math.floor((Math.min(g.ax, g.bx) - PAD - this.bx0) / BUCKET_W))
      const i1 = Math.min(count - 1, Math.floor((Math.max(g.ax, g.bx) + PAD - this.bx0) / BUCKET_W))
      for (let i = i0; i <= i1; i++) {
        const b = this.buckets[i]
        b.segs.push(s)
        const lo = Math.min(g.ay, g.by)
        const hi = Math.max(g.ay, g.by)
        if (lo < b.ymin) b.ymin = lo
        if (hi > b.ymax) b.ymax = hi
      }
    }
    this.stamps = new Int32Array(this.seg.length)
  }

  private bucketOf(x: number): number {
    const i = Math.floor((x - this.bx0) / BUCKET_W)
    if (i < 0) return 0
    if (i >= this.buckets.length) return this.buckets.length - 1
    return i
  }

  /**
   * 查询点 (x, y) 到赛道表面的最近距离。
   * `limit`：只在「距离可能小于 limit」时才做精确计算 —— 悬在半空的质点几乎都会在这一步被筛掉。
   */
  query(x: number, y: number, out: SurfaceQuery, limit = Infinity): SurfaceQuery {
    const bc = this.bucketOf(x)
    const from = Math.max(0, bc - 1)
    const to = Math.min(this.buckets.length - 1, bc + 1)
    // 粗筛：这个 x 带里表面高度的一个范围，离得太远就不可能有接触
    let minGap = Infinity
    for (let b = from; b <= to; b++) {
      const bk = this.buckets[b]
      const gap = y < bk.ymin ? bk.ymin - y : y > bk.ymax ? y - bk.ymax : 0
      if (gap < minGap) minGap = gap
    }
    if (minGap > limit) {
      out.hit = false
      out.nx = 0
      out.ny = 1
      out.sd = minGap
      out.px = x
      out.py = y
      out.clamped = false
      return out
    }

    let bestD2 = Infinity
    let bs = -1
    let bx = 0
    let by = 0
    let clamped = false
    this.stamp += 1
    for (let b = from; b <= to; b++) {
      const list = this.buckets[b].segs
      for (let k = 0; k < list.length; k++) {
        const s = list[k]
        if (this.stamps[s] === this.stamp) continue
        this.stamps[s] = this.stamp
        const g = this.seg[s]
        let t = ((x - g.ax) * g.ux + (y - g.ay) * g.uy) / g.len
        t = t < 0 ? 0 : t > 1 ? 1 : t
        const px = g.ax + (g.bx - g.ax) * t
        const py = g.ay + (g.by - g.ay) * t
        const dx = x - px
        const dy = y - py
        const d2 = dx * dx + dy * dy
        if (d2 < bestD2) {
          bestD2 = d2
          bs = s
          bx = px
          by = py
          clamped = t <= 0 || t >= 1
        }
      }
    }
    if (bs < 0) {
      out.hit = false
      out.nx = 0
      out.ny = 1
      out.sd = Infinity
      out.px = x
      out.py = y
      out.clamped = false
      return out
    }
    const g = this.seg[bs]
    out.hit = true
    out.px = bx
    out.py = by
    out.clamped = clamped
    if (clamped) {
      // 最近点落在折线拐角上：这时「沿法线的距离」会把上下方向的距离吞掉（墙顶正上方会被误判成贴着墙），
      // 所以改用点到点的欧氏距离 —— 相当于把拐角当成一颗圆球。
      const d = Math.sqrt(bestD2) || 1e-6
      out.sd = d
      out.nx = (x - bx) / d
      out.ny = (y - by) / d
    } else {
      out.nx = g.nx
      out.ny = g.ny
      out.sd = (x - bx) * g.nx + (y - by) * g.ny
    }
    return out
  }
}

/** 全局只建一份：折线 150 多段，构建一次就够 */
let shared: TrackProfile | null = null
export function trackProfile(): TrackProfile {
  if (!shared) shared = new TrackProfile()
  return shared
}
