/**
 * Canvas 舞台：两间房、烟、风、道具与摆位交互。
 * 逻辑画布随地图变化（两张正方形房间 + 隔墙 + 边距），等比缩放、黑边居中。
 */
import { MAP, NO_SMOKE, PROPS } from '../config'
import type { FrameState, Prop, Side, SmokeView } from '../types'
import type { Smoke } from '../smoke'
import { drawProp, drawPropMini, roundRect } from './icons'

let W = 1280
let H = 640
const INK = '#241f1a'
const PAPER = '#f6f1e7'
const PAPER2 = '#fffaf0'
const CORAL = '#ff5c39'
const TEAL = '#1fa98c'
const YELLOW = '#ffc53d'
const CELL = 20
let ZONE_W = NO_SMOKE.x1 - NO_SMOKE.x0
let PARTITION_SEGS: Array<[number, number]> = [
  [0, NO_SMOKE.entry.y0],
  [NO_SMOKE.entry.y1, NO_SMOKE.vent.y0],
  [NO_SMOKE.vent.y1, MAP.room.size],
]

/** 地图切换后，舞台逻辑尺寸和隔断段都跟着 MAP / NO_SMOKE 重建 */
function syncGeometry(): void {
  W = MAP.w
  H = MAP.playH
  ZONE_W = NO_SMOKE.x1 - NO_SMOKE.x0
  PARTITION_SEGS = [
    [0, NO_SMOKE.entry.y0],
    [NO_SMOKE.entry.y1, NO_SMOKE.vent.y0],
    [NO_SMOKE.vent.y1, MAP.room.size],
  ]
}

interface Particle {
  side: Side
  x: number
  y: number
  vx: number
  vy: number
  life: number
  size: number
  tint: number
}

export class Stage {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private smokeLayer: HTMLCanvasElement
  private smokeCtx: CanvasRenderingContext2D
  private image: ImageData
  private particles: Particle[] = []
  private t = 0
  private dpr = 1
  private scale = 1
  private ox = 0
  private oy = 0
  private pattern: CanvasPattern | null = null

  constructor(canvas: HTMLCanvasElement) {
    syncGeometry()
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法获取 2D 画布')
    this.canvas = canvas
    this.ctx = ctx
    this.smokeLayer = document.createElement('canvas')
    this.smokeCtx = this.createSmokeLayer()
    this.image = this.smokeCtx.createImageData(MAP.cols, MAP.rows)
    this.pattern = this.makePattern()
    this.resize()
  }

  private createSmokeLayer(): CanvasRenderingContext2D {
    this.smokeLayer.width = MAP.cols
    this.smokeLayer.height = MAP.rows
    const sctx = this.smokeLayer.getContext('2d')
    if (!sctx) throw new Error('无法创建烟层画布')
    return sctx
  }

  /** 地图变了就重建烟层位图，尺寸不变就不动 */
  private syncSmokeLayer(): void {
    if (this.smokeLayer.width === MAP.cols && this.smokeLayer.height === MAP.rows) return
    syncGeometry()
    this.smokeCtx = this.createSmokeLayer()
    this.image = this.smokeCtx.createImageData(MAP.cols, MAP.rows)
  }

  resize(): void {
    syncGeometry()
    this.syncSmokeLayer()
    const rect = this.canvas.getBoundingClientRect()
    const cssW = Math.max(1, rect.width)
    const cssH = Math.max(1, rect.height)
    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    this.canvas.width = Math.round(cssW * this.dpr)
    this.canvas.height = Math.round(cssH * this.dpr)
    this.scale = Math.min(cssW / W, cssH / H)
    this.ox = (cssW - W * this.scale) / 2
    this.oy = (cssH - H * this.scale) / 2
  }

  private makePattern(): CanvasPattern | null {
    const c = document.createElement('canvas')
    c.width = 48
    c.height = 48
    const p = c.getContext('2d')
    if (!p) return null
    p.fillStyle = 'rgba(36,31,26,0.055)'
    p.beginPath()
    p.arc(6, 6, 1.2, 0, Math.PI * 2)
    p.fill()
    p.beginPath()
    p.arc(30, 26, 1, 0, Math.PI * 2)
    p.fill()
    return this.ctx.createPattern(c, 'repeat')
  }

  /** CSS 客户端坐标 → 逻辑画布坐标 */
  toCanvas(clientX: number, clientY: number): { x: number; y: number } | null {
    syncGeometry()
    const rect = this.canvas.getBoundingClientRect()
    const x = (clientX - rect.left - this.ox) / this.scale
    const y = (clientY - rect.top - this.oy) / this.scale
    if (x < 0 || x > W || y < 0 || y > H) return null
    return { x, y }
  }

  /** → 玩家房间本地坐标，不在房间里返回 null */
  toPlayerLocal(clientX: number, clientY: number): { x: number; y: number } | null {
    const p = this.toCanvas(clientX, clientY)
    if (!p) return null
    if (p.x < MAP.room.x0 || p.x > MAP.room.x0 + MAP.room.size) return null
    if (p.y < MAP.room.y0 || p.y > MAP.room.y0 + MAP.room.size) return null
    return { x: p.x - MAP.room.x0, y: p.y - MAP.room.y0 }
  }

  pickProp(props: Prop[], localX: number, localY: number): Prop | null {
    for (let i = props.length - 1; i >= 0; i--) {
      const p = props[i]
      if (!p.placed) continue
      const spec = PROPS[p.kind]
      if (p.kind === 'board') {
        const w = p.vertical ? spec.thick ?? 14 : spec.len ?? 100
        const h = p.vertical ? spec.len ?? 100 : spec.thick ?? 14
        if (Math.abs(localX - p.x) <= w / 2 + 10 && Math.abs(localY - p.y) <= h / 2 + 10) return p
      } else if (Math.hypot(localX - p.x, localY - p.y) <= spec.r + 12) {
        return p
      }
    }
    return null
  }

  hitDirection(prop: Prop, localX: number, localY: number): number {
    const dx = localX - prop.x
    const dy = localY - prop.y
    const d = Math.hypot(dx, dy)
    if (d < 30 || d > 58) return -1
    const angle = Math.atan2(dy, dx)
    const idx = Math.round(angle / (Math.PI / 4))
    return ((idx % 8) + 8) % 8
  }

  hitBoardToggle(prop: Prop, localX: number, localY: number): boolean {
    return Math.abs(localX - prop.x) <= 34 && Math.abs(localY - (prop.y - 44)) <= 13
  }

  render(state: FrameState, dt: number): void {
    syncGeometry()
    this.syncSmokeLayer()
    // WebView / 分栏布局里 ResizeObserver 可能晚一拍；首帧前按 CSS 盒再校一次，避免非等比拉伸
    const cssW = Math.max(1, this.canvas.clientWidth)
    const cssH = Math.max(1, this.canvas.clientHeight)
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    if (
      this.canvas.width !== Math.round(cssW * dpr) ||
      this.canvas.height !== Math.round(cssH * dpr) ||
      this.dpr !== dpr
    ) {
      this.resize()
    }
    this.t += dt
    const ctx = this.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.fillStyle = '#efe8dc'
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, this.dpr * this.ox, this.dpr * this.oy)

    // 纸面 + 点阵
    ctx.fillStyle = PAPER
    ctx.fillRect(0, 0, W, H)
    if (this.pattern) {
      ctx.fillStyle = this.pattern
      ctx.fillRect(0, 0, W, H)
    }
    this.drawBackdrop()
    this.drawRooms(state)
    if (state.smoke) {
      this.drawSmoke(state.smoke)
      this.updateParticles(state, state.smoke, dt, state.reduced)
      this.drawParticles()
    } else {
      this.particles.length = 0
    }
    this.drawWall()
    this.drawPartitions()
    this.drawPillars()
    this.drawFlow(state)
    this.drawInnerWalls()
    this.drawProps(state)
    this.drawGhost(state)
    this.drawZoneSigns()
    this.drawDoorLabels(state)
    this.drawFooter(state)
  }

  private drawBackdrop(): void {
    const ctx = this.ctx
    ctx.strokeStyle = 'rgba(36,31,26,0.10)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(36, 40, 18, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = 'rgba(255,197,61,0.55)'
    ctx.beginPath()
    ctx.arc(36, 40, 7, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(31,169,140,0.4)'
    ctx.beginPath()
    ctx.arc(W - 36, H - 40, 10, 0, Math.PI * 2)
    ctx.fill()
  }

  private drawRooms(state: FrameState): void {
    const ctx = this.ctx
    for (const side of ['player', 'ai'] as Side[]) {
      const x0 = side === 'player' ? MAP.room.x0 : MAP.ai.x0
      const accent = side === 'player' ? CORAL : TEAL
      const grad = ctx.createLinearGradient(x0, MAP.room.y0, x0, MAP.room.y0 + MAP.room.size)
      grad.addColorStop(0, side === 'player' ? '#fffaf2' : '#f4fbf8')
      grad.addColorStop(1, side === 'player' ? '#f8f1e4' : '#edf7f2')
      ctx.fillStyle = grad
      ctx.strokeStyle = 'rgba(36,31,26,0.75)'
      ctx.lineWidth = 2
      roundRect(ctx, x0, MAP.room.y0, MAP.room.size, MAP.room.size, 8)
      ctx.fill()
      ctx.stroke()

      this.drawZoneFloor(side, x0)

      // 9 格参考线
      ctx.strokeStyle = 'rgba(36,31,26,0.10)'
      ctx.lineWidth = 1
      for (let i = 1; i < 3; i++) {
        const gx = x0 + (MAP.room.size / 3) * i
        const gy = MAP.room.y0 + (MAP.room.size / 3) * i
        ctx.beginPath()
        ctx.moveTo(gx, MAP.room.y0 + 8)
        ctx.lineTo(gx, MAP.room.y0 + MAP.room.size - 8)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(x0 + 8, gy)
        ctx.lineTo(x0 + MAP.room.size - 8, gy)
        ctx.stroke()
      }

      // 房间标签
      const label = side === 'player' ? '你' : 'AI'
      ctx.fillStyle = accent
      roundRect(ctx, x0 + 14, MAP.room.y0 + 12, 44, 24, 12)
      ctx.fill()
      ctx.fillStyle = PAPER2
      ctx.font = '800 13px "PingFang SC", "Microsoft YaHei", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, x0 + 36, MAP.room.y0 + 24)

      if (side === 'ai' && !state.showAi) {
        ctx.strokeStyle = 'rgba(31,169,140,0.28)'
        ctx.setLineDash([8, 8])
        ctx.lineWidth = 2
        roundRect(ctx, x0 + 22, MAP.room.y0 + 22, MAP.room.size - 44, MAP.room.size - 44, 10)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = 'rgba(31,169,140,0.16)'
        ctx.font = `900 ${Math.max(28, Math.round(MAP.room.size * 0.13))}px "PingFang SC", "Microsoft YaHei", sans-serif`
        ctx.textAlign = 'center'
        ctx.fillText('?', x0 + MAP.room.size / 2, MAP.room.y0 + MAP.room.size / 2 + 10)
        ctx.fillStyle = 'rgba(36,31,26,0.45)'
        ctx.font = '600 12px "PingFang SC", "Microsoft YaHei", sans-serif'
        const hint = MAP.room.size < 480 ? '释放时揭晓' : '对手布置中，释放时揭晓'
        ctx.fillText(hint, x0 + MAP.room.size / 2, MAP.room.y0 + MAP.room.size / 2 + 56)
      }
    }
  }

  /** 无烟区在全局画布里的左边界 */
  private zoneGlobalX(side: Side, roomX0: number): number {
    return side === 'player' ? roomX0 : roomX0 + MAP.room.size - ZONE_W
  }

  private drawZoneFloor(side: Side, roomX0: number): void {
    const ctx = this.ctx
    const zx = this.zoneGlobalX(side, roomX0)
    const y0 = MAP.room.y0
    ctx.save()
    ctx.fillStyle = 'rgba(31,169,140,0.16)'
    ctx.fillRect(zx, y0, ZONE_W, MAP.room.size)
    ctx.beginPath()
    ctx.rect(zx, y0, ZONE_W, MAP.room.size)
    ctx.clip()
    ctx.strokeStyle = 'rgba(31,169,140,0.17)'
    ctx.lineWidth = 1
    for (let i = -MAP.room.size; i < ZONE_W + MAP.room.size; i += 26) {
      ctx.beginPath()
      ctx.moveTo(zx + i, y0)
      ctx.lineTo(zx + i + MAP.room.size, y0 + MAP.room.size)
      ctx.stroke()
    }
    // 靠隔断一侧的虚线边界
    ctx.strokeStyle = 'rgba(31,169,140,0.55)'
    ctx.lineWidth = 1.5
    ctx.setLineDash([6, 6])
    ctx.beginPath()
    const bx = side === 'player' ? zx + ZONE_W : zx
    ctx.moveTo(bx, y0 + 6)
    ctx.lineTo(bx, y0 + MAP.room.size - 6)
    ctx.stroke()
    ctx.restore()
  }

  private drawPartitions(): void {
    const ctx = this.ctx
    for (const side of ['player', 'ai'] as Side[]) {
      const roomX0 = side === 'player' ? MAP.room.x0 : MAP.ai.x0
      const x = side === 'player' ? roomX0 + NO_SMOKE.wallX : roomX0 + (MAP.room.size - NO_SMOKE.wallX)
      for (const [ly0, ly1] of PARTITION_SEGS) {
        const y0 = MAP.room.y0 + ly0
        const h = ly1 - ly0
        if (h <= 0) continue
        ctx.save()
        const grad = ctx.createLinearGradient(x - 8, 0, x + 8, 0)
        grad.addColorStop(0, 'rgba(255,250,240,0.86)')
        grad.addColorStop(0.45, 'rgba(31,169,140,0.34)')
        grad.addColorStop(1, 'rgba(255,250,240,0.8)')
        ctx.fillStyle = grad
        ctx.fillRect(x - 7, y0, 14, h)
        ctx.strokeStyle = 'rgba(36,31,26,0.58)'
        ctx.lineWidth = 2
        ctx.strokeRect(x - 7, y0, 14, h)
        ctx.strokeStyle = 'rgba(255,255,255,0.75)'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.moveTo(x - 3, y0 + 4)
        ctx.lineTo(x - 3, y0 + h - 4)
        ctx.stroke()
        // 每隔一段画一条玻璃分格线
        ctx.strokeStyle = 'rgba(36,31,26,0.2)'
        ctx.lineWidth = 1
        for (let yy = y0 + 26; yy < y0 + h - 10; yy += 42) {
          ctx.beginPath()
          ctx.moveTo(x - 6, yy)
          ctx.lineTo(x + 6, yy)
          ctx.stroke()
        }
        ctx.restore()
      }
      // 入口 / 回风缝的两端小柱头
      ctx.save()
      ctx.fillStyle = 'rgba(31,169,140,0.82)'
      for (const yy of [NO_SMOKE.entry.y0, NO_SMOKE.entry.y1, NO_SMOKE.vent.y0, NO_SMOKE.vent.y1]) {
        const cy = MAP.room.y0 + yy
        ctx.beginPath()
        ctx.arc(x, cy, 4, 0, Math.PI * 2)
        ctx.fill()
      }
      // 入口 / 回风缝小字，提示这两个地方是活的
      ctx.fillStyle = 'rgba(22,125,104,0.85)'
      ctx.font = '800 8px "PingFang SC", "Microsoft YaHei", sans-serif'
      ctx.textAlign = side === 'player' ? 'left' : 'right'
      ctx.textBaseline = 'middle'
      const tx = side === 'player' ? x + 12 : x - 12
      ctx.fillText('入口', tx, MAP.room.y0 + (NO_SMOKE.entry.y0 + NO_SMOKE.entry.y1) / 2)
      ctx.fillText('回风缝', tx, MAP.room.y0 + (NO_SMOKE.vent.y0 + NO_SMOKE.vent.y1) / 2)
      ctx.restore()
    }
  }

  private drawZoneSigns(): void {
    const ctx = this.ctx
    for (const side of ['player', 'ai'] as Side[]) {
      const roomX0 = side === 'player' ? MAP.room.x0 : MAP.ai.x0
      const zx = this.zoneGlobalX(side, roomX0) + 10
      const sy = MAP.room.y0 + 44
      ctx.save()
      ctx.fillStyle = 'rgba(255,250,240,0.92)'
      ctx.strokeStyle = 'rgba(31,169,140,0.85)'
      ctx.lineWidth = 1.5
      roundRect(ctx, zx, sy, 86, 23, 11)
      ctx.fill()
      ctx.stroke()
      // 禁烟小图标
      ctx.strokeStyle = '#1fa98c'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.arc(zx + 13, sy + 11.5, 6.5, 0, Math.PI * 2)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(zx + 8.5, sy + 16)
      ctx.lineTo(zx + 17.5, sy + 7)
      ctx.stroke()
      ctx.fillStyle = 'rgba(36,31,26,0.78)'
      ctx.font = '800 10px "PingFang SC", "Microsoft YaHei", sans-serif'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText('无烟区', zx + 24, sy + 11.5)
      ctx.restore()
    }
  }

  private drawWall(): void {
    const ctx = this.ctx
    const x = MAP.wall.x0
    const w = MAP.wall.w
    const segs: Array<[number, number]> = []
    let cursor = MAP.room.y0
    for (const d of MAP.doors) {
      if (d.y0 > cursor) segs.push([cursor, d.y0])
      cursor = Math.max(cursor, d.y1)
    }
    const bottom = MAP.room.y0 + MAP.room.size
    if (bottom > cursor) segs.push([cursor, bottom])
    for (const [y0, y1] of segs) {
      ctx.fillStyle = '#2d2721'
      ctx.fillRect(x, y0, w, y1 - y0)
      ctx.fillStyle = 'rgba(255,255,255,0.06)'
      ctx.fillRect(x + 4, y0, 2, y1 - y0)
      ctx.fillStyle = 'rgba(0,0,0,0.18)'
      ctx.fillRect(x + w - 4, y0, 4, y1 - y0)
      // 砌墙横缝
      ctx.strokeStyle = 'rgba(255,255,255,0.055)'
      ctx.lineWidth = 1
      for (let yy = y0 + 18; yy < y1; yy += 24) {
        ctx.beginPath()
        ctx.moveTo(x + 2, yy)
        ctx.lineTo(x + w - 2, yy)
        ctx.stroke()
      }
    }
    // 门洞阴影
    for (const d of MAP.doors) {
      const gradL = ctx.createLinearGradient(x, 0, x - 36, 0)
      gradL.addColorStop(0, 'rgba(36,31,26,0.20)')
      gradL.addColorStop(1, 'rgba(36,31,26,0)')
      ctx.fillStyle = gradL
      ctx.fillRect(x - 36, d.y0, 36, d.y1 - d.y0)
      const gradR = ctx.createLinearGradient(x + w, 0, x + w + 36, 0)
      gradR.addColorStop(0, 'rgba(36,31,26,0.20)')
      gradR.addColorStop(1, 'rgba(36,31,26,0)')
      ctx.fillStyle = gradR
      ctx.fillRect(x + w, d.y0, 36, d.y1 - d.y0)
    }
  }

  private drawDoorLabels(state: FrameState): void {
    const ctx = this.ctx
    for (let i = 0; i < MAP.doors.length; i++) {
      const d = MAP.doors[i]
      const cy = (d.y0 + d.y1) / 2
      ctx.fillStyle = 'rgba(255,250,240,0.92)'
      ctx.strokeStyle = 'rgba(36,31,26,0.45)'
      ctx.lineWidth = 1.5
      roundRect(ctx, MAP.wall.x0 + MAP.wall.w / 2 - 13, cy - 11, 26, 22, 11)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = INK
      ctx.font = '800 11px "PingFang SC", "Microsoft YaHei", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(i + 1), MAP.wall.x0 + MAP.wall.w / 2, cy + 0.5)
      // 释放时门洞热流提示
      if (state.phase === 'release' && state.smoke) {
        const avg = doorFlux(state.smoke, i)
        if (avg > 0.6) {
          ctx.fillStyle = `rgba(255,92,57,${Math.min(0.18, avg * 0.02)})`
          ctx.fillRect(MAP.wall.x0, d.y0, MAP.wall.w, d.y1 - d.y0)
        }
      }
    }
  }

  private drawPillars(): void {
    const ctx = this.ctx
    for (const side of ['player', 'ai'] as Side[]) {
      for (const [px, py] of MAP.pillars) {
        const cx = side === 'player' ? MAP.room.x0 + px : MAP.ai.x0 + (MAP.room.size - px)
        const cy = MAP.room.y0 + py
        ctx.save()
        ctx.fillStyle = '#e3dacb'
        ctx.strokeStyle = INK
        ctx.lineWidth = 2.5
        ctx.beginPath()
        ctx.arc(cx, cy, MAP.pillarR, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = 'rgba(36,31,26,0.10)'
        ctx.beginPath()
        ctx.arc(cx + 2, cy + 2, MAP.pillarR - 3, 0, Math.PI * 2)
        ctx.fill()
        // 斜线阴影
        ctx.strokeStyle = 'rgba(36,31,26,0.12)'
        ctx.lineWidth = 1
        for (let i = -3; i <= 3; i++) {
          ctx.beginPath()
          ctx.moveTo(cx - 34 + i * 10, cy - 34)
          ctx.lineTo(cx - 14 + i * 10, cy + 34)
          ctx.stroke()
        }
        ctx.fillStyle = 'rgba(36,31,26,0.55)'
        ctx.font = '700 9px "PingFang SC", sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('柱', cx, cy - MAP.pillarR - 6)
        ctx.restore()
      }
    }
  }

  /**
   * 地图内隔墙。
   * 画在烟和风之后，天然遮住被墙挡住的部分；两侧房间做 x 镜像。
   */
  private drawInnerWalls(): void {
    if (!MAP.walls.length) return
    const ctx = this.ctx
    for (const side of ['player', 'ai'] as Side[]) {
      const roomX = side === 'player' ? MAP.room.x0 : MAP.ai.x0
      ctx.save()
      ctx.beginPath()
      ctx.rect(roomX, MAP.room.y0, MAP.room.size, MAP.room.size)
      ctx.clip()
      for (const wall of MAP.walls) {
        const x = side === 'player' ? roomX + wall.x : roomX + (MAP.room.size - wall.x - wall.w)
        const y = MAP.room.y0 + wall.y
        // 贴地阴影
        ctx.fillStyle = 'rgba(36,31,26,0.16)'
        ctx.fillRect(x + 4, y + 5, wall.w, wall.h)
        // 墙体的暖灰砖面：比中间隔墙浅一档，和柱子区分
        ctx.fillStyle = '#8d8171'
        ctx.fillRect(x, y, wall.w, wall.h)
        ctx.fillStyle = 'rgba(255,250,240,0.28)'
        ctx.fillRect(x + 2, y + 2, wall.w - 4, 3)
        ctx.fillStyle = 'rgba(36,31,26,0.20)'
        ctx.fillRect(x + 2, y + wall.h - 4, wall.w - 4, 3)
        ctx.strokeStyle = 'rgba(36,31,26,0.70)'
        ctx.lineWidth = 2
        ctx.strokeRect(x, y, wall.w, wall.h)

        // 砖缝：横墙画竖缝，竖墙画横缝
        ctx.strokeStyle = 'rgba(36,31,26,0.16)'
        ctx.lineWidth = 1
        if (wall.w >= wall.h) {
          for (let xx = x + 22; xx < x + wall.w - 4; xx += 22) {
            ctx.beginPath()
            ctx.moveTo(xx, y + 4)
            ctx.lineTo(xx, y + wall.h - 4)
            ctx.stroke()
          }
        } else {
          for (let yy = y + 22; yy < y + wall.h - 4; yy += 22) {
            ctx.beginPath()
            ctx.moveTo(x + 4, yy)
            ctx.lineTo(x + wall.w - 4, yy)
            ctx.stroke()
          }
        }

        // 短墙角上的小铆钉，避免大片灰色太闷
        ctx.fillStyle = 'rgba(255,250,240,0.55)'
        for (const [sx, sy] of [
          [x + 6, y + 6],
          [x + wall.w - 6, y + wall.h - 6],
        ]) {
          ctx.beginPath()
          ctx.arc(sx, sy, 2, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.restore()
    }
  }

  private drawSmoke(smoke: FrameState['smoke']): void {
    if (!smoke) return
    const ctx = this.ctx
    const data = this.image.data
    for (let y = 0; y < MAP.rows; y++) {
      for (let x = 0; x < MAP.cols; x++) {
        const i = y * MAP.cols + x
        const c = smoke.c[i]
        const p = i * 4
        if (c <= 0.012) {
          data[p + 3] = 0
          continue
        }
        const k = Math.min(1, c / 2.6)
        const a = Math.min(0.86, c * 0.36 + 0.04)
        data[p] = Math.round(132 - 76 * k)
        data[p + 1] = Math.round(139 - 80 * k)
        data[p + 2] = Math.round(148 - 86 * k)
        data[p + 3] = Math.round(a * 255)
      }
    }
    this.smokeCtx.putImageData(this.image, 0, 0)
    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.drawImage(this.smokeLayer, MAP.room.x0, MAP.room.y0, MAP.cols * CELL, MAP.rows * CELL)
    ctx.restore()
  }

  private updateParticles(state: FrameState, smoke: SmokeView, dt: number, reduced: boolean): void {
    const cap = reduced ? 110 : 210
    while (this.particles.length < cap) {
      this.particles.push(this.newParticle(state, smoke))
    }
    while (this.particles.length > cap) this.particles.pop()
    for (const p of this.particles) {
      const density = smoke.at(p.side, p.x, p.y)
      if (density > 0.03) p.life = Math.min(1, p.life + dt * 0.9)
      else p.life -= dt * 0.35
      const roomCells = MAP.rows
      const col = Math.max(0, Math.min(roomCells - 1, Math.floor(p.x / CELL)))
      const row = Math.max(0, Math.min(roomCells - 1, Math.floor(p.y / CELL)))
      const ccol = p.side === 'player' ? col : MAP.aiCol + (roomCells - 1 - col)
      const ui = smoke.u[row * MAP.cols + ccol]
      const vi = smoke.v[row * MAP.cols + ccol]
      const vx = p.side === 'player' ? ui : -ui
      p.vx += (vx * 0.55 - p.vx) * Math.min(1, dt * 2.4)
      p.vy += (vi * 0.55 - p.vy) * Math.min(1, dt * 2.4)
      p.x += (p.vx + Math.sin(this.t * 1.7 + p.tint * 6) * 9) * dt
      p.y += (p.vy + Math.cos(this.t * 1.3 + p.tint * 8) * 7) * dt
      if (p.life <= 0 || p.x < -10 || p.x > MAP.room.size + 10 || p.y < -10 || p.y > MAP.room.size + 10) {
        Object.assign(p, this.newParticle(state, smoke))
      }
    }
  }

  private newParticle(state: FrameState, smoke: SmokeView): Particle {
    const side: Side = Math.random() < 0.5 ? 'player' : 'ai'
    // 优先从烟源附近冒出来
    const ownSources = (side === 'player' ? state.player : state.ai).filter((p) => p.kind === 'source' && p.placed)
    let x = Math.random() * MAP.room.size
    let y = Math.random() * MAP.room.size
    if (ownSources.length && Math.random() < 0.7) {
      const s = ownSources[Math.floor(Math.random() * ownSources.length)]
      x = s.x + (Math.random() * 2 - 1) * 42
      y = s.y + (Math.random() * 2 - 1) * 42
    } else {
      let best = -1
      for (let k = 0; k < 8; k++) {
        const tx = Math.random() * MAP.room.size
        const ty = Math.random() * MAP.room.size
        const d = smoke.at(side, tx, ty)
        if (d > best) {
          best = d
          x = tx
          y = ty
        }
      }
    }
    return {
      side,
      x,
      y,
      vx: 0,
      vy: 0,
      life: 0.4 + Math.random() * 0.6,
      size: 1.6 + Math.random() * 3.2,
      tint: Math.random(),
    }
  }

  private drawParticles(): void {
    const ctx = this.ctx
    ctx.save()
    ctx.beginPath()
    ctx.rect(MAP.room.x0, MAP.room.y0, MAP.room.size, MAP.room.size)
    ctx.rect(MAP.ai.x0, MAP.room.y0, MAP.room.size, MAP.room.size)
    ctx.clip()
    for (const p of this.particles) {
      const gx = p.side === 'player' ? MAP.room.x0 + p.x : MAP.ai.x0 + (MAP.room.size - p.x)
      const gy = MAP.room.y0 + p.y
      ctx.fillStyle = `rgba(88,94,104,${0.10 + 0.20 * Math.max(0, p.life)})`
      ctx.beginPath()
      ctx.arc(gx, gy, p.size, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  private drawFlow(state: FrameState): void {
    const ctx = this.ctx
    const all: Array<{ side: Side; p: Prop }> = []
    for (const p of state.player) if (p.placed) all.push({ side: 'player', p })
    if (state.showAi) for (const p of state.ai) if (p.placed) all.push({ side: 'ai', p })
    for (const { side, p } of all) {
      if (p.kind !== 'fan' && p.kind !== 'exhaust') continue
      const gx = side === 'player' ? MAP.room.x0 + p.x : MAP.ai.x0 + (MAP.room.size - p.x)
      const gy = MAP.room.y0 + p.y
      const [dx0, dy0] = [p.dir === 0 || p.dir === 1 || p.dir === 7 ? 1 : p.dir === 3 || p.dir === 4 || p.dir === 5 ? -1 : 0, p.dir === 1 || p.dir === 2 || p.dir === 3 ? 1 : p.dir === 5 || p.dir === 6 || p.dir === 7 ? -1 : 0]
      const dx = side === 'player' ? dx0 : -dx0
      const dy = dy0
      const accent = side === 'player' ? 'rgba(255,92,57,0.55)' : 'rgba(31,169,140,0.55)'
      if (p.kind === 'fan') {
        const len = 190 * (MAP.room.size / 560)
        ctx.save()
        ctx.strokeStyle = accent
        ctx.lineWidth = 1.5
        ctx.setLineDash([7, 8])
        ctx.lineDashOffset = -this.t * 40
        for (const off of [-0.16, 0, 0.16]) {
          const ang = Math.atan2(dy, dx) + off
          const ex = gx + Math.cos(ang) * len
          const ey = gy + Math.sin(ang) * len
          ctx.beginPath()
          ctx.moveTo(gx + Math.cos(ang) * 24, gy + Math.sin(ang) * 24)
          ctx.lineTo(ex, ey)
          ctx.stroke()
        }
        ctx.setLineDash([])
        // 箭头
        const ang = Math.atan2(dy, dx)
        const ax = gx + Math.cos(ang) * (len + 6)
        const ay = gy + Math.sin(ang) * (len + 6)
        ctx.fillStyle = accent
        ctx.beginPath()
        ctx.moveTo(ax, ay)
        ctx.lineTo(ax - Math.cos(ang - 0.5) * 11, ay - Math.sin(ang - 0.5) * 11)
        ctx.lineTo(ax - Math.cos(ang + 0.5) * 11, ay - Math.sin(ang + 0.5) * 11)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
      } else {
        ctx.save()
        ctx.strokeStyle = accent
        ctx.lineWidth = 1.3
        ctx.setLineDash([5, 7])
        for (const r of [62, 118]) {
          ctx.beginPath()
          ctx.arc(gx, gy, r, 0, Math.PI * 2)
          ctx.stroke()
        }
        ctx.setLineDash([])
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2 + Math.PI / 4
          const rx = gx + Math.cos(a) * 46
          const ry = gy + Math.sin(a) * 46
          ctx.fillStyle = accent
          ctx.beginPath()
          ctx.moveTo(rx, ry)
          ctx.lineTo(rx - Math.cos(a - 0.5) * 9, ry - Math.sin(a - 0.5) * 9)
          ctx.lineTo(rx - Math.cos(a + 0.5) * 9, ry - Math.sin(a + 0.5) * 9)
          ctx.closePath()
          ctx.fill()
        }
        ctx.restore()
      }
      // 回风提示：风扇朝门吹时，另一个门进风
      if (p.kind === 'fan' && Math.abs(dx0) > 0.7) {
        const blown = doorAtLocalY(p.y)
        if (blown >= 0) {
          const other = 1 - blown
          const d = MAP.doors[other]
          const cy = (d.y0 + d.y1) / 2
          ctx.save()
          ctx.strokeStyle = 'rgba(75,123,236,0.55)'
          ctx.fillStyle = 'rgba(75,123,236,0.55)'
          ctx.lineWidth = 1.3
          ctx.setLineDash([4, 5])
          const ex = side === 'player' ? MAP.wall.x0 - 30 : MAP.wall.x0 + MAP.wall.w + 30
          ctx.beginPath()
          ctx.moveTo(ex, cy)
          ctx.lineTo(ex + (side === 'player' ? -52 : 52), cy)
          ctx.stroke()
          ctx.setLineDash([])
          ctx.font = '700 9px "PingFang SC", sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText('回风', ex + (side === 'player' ? -32 : 32), cy - 8)
          ctx.restore()
        }
      }
    }
  }

  private drawProps(state: FrameState): void {
    const ctx = this.ctx
    for (const p of state.player) {
      if (!p.placed) continue
      this.drawOne(p, 'player', p.id === state.activeId)
    }
    if (state.showAi) {
      for (const p of state.ai) {
        if (!p.placed) continue
        this.drawOne(p, 'ai', false)
        // AI 的方向箭头
        if (p.kind === 'fan' || p.kind === 'exhaust') {
          this.drawDirArrow(p, 'ai', TEAL)
        }
      }
    }
    // 玩家方向箭头
    for (const p of state.player) {
      if (p.placed && (p.kind === 'fan' || p.kind === 'exhaust')) this.drawDirArrow(p, 'player', CORAL)
    }
    // 选中的挡板：横 / 竖
    const active = state.player.find((p) => p.id === state.activeId && p.placed)
    if (active && active.kind === 'board') this.drawBoardToggle(active)
    // 方向轮盘
    if (state.wheelPropId) {
      const wp = state.player.find((p) => p.id === state.wheelPropId)
      if (wp && wp.placed && (wp.kind === 'fan' || wp.kind === 'exhaust')) this.drawWheel(wp)
    }
    // 底部提示
    const tipY = H - 14
    ctx.fillStyle = 'rgba(36,31,26,0.46)'
    ctx.font = '600 11px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(state.phase === 'place' ? '拖动摆位 · 点方向 · 放完手动释放' : '同一套烟，同时释放 · AI 与它的烟场全程可见', W / 2, tipY)
  }

  private drawOne(p: Prop, side: Side, selected: boolean): void {
    const ctx = this.ctx
    const gx = side === 'player' ? MAP.room.x0 + p.x : MAP.ai.x0 + (MAP.room.size - p.x)
    const gy = MAP.room.y0 + p.y
    const accent = side === 'player' ? CORAL : TEAL
    if (selected) {
      ctx.save()
      ctx.strokeStyle = accent
      ctx.lineWidth = 2
      ctx.setLineDash([5, 5])
      const r = p.kind === 'board' ? 0 : (PROPS[p.kind].r || 20) + 12
      if (p.kind === 'board') {
        const w = p.vertical ? 24 : 112
        const h = p.vertical ? 112 : 24
        roundRect(ctx, gx - w / 2, gy - h / 2, w, h, 8)
      } else {
        ctx.beginPath()
        ctx.arc(gx, gy, r, 0, Math.PI * 2)
      }
      ctx.stroke()
      ctx.restore()
    }
    drawProp(ctx, p.kind, gx, gy, {
      vertical: p.vertical,
      accent,
      alpha: side === 'ai' ? 0.96 : 1,
    })
    if (p.kind === 'source' && (p.power ?? 1) > 1) {
      ctx.save()
      ctx.fillStyle = accent
      roundRect(ctx, gx + 8, gy - 30, 24, 17, 8)
      ctx.fill()
      ctx.fillStyle = PAPER2
      ctx.font = '800 10px "PingFang SC", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('×2', gx + 20, gy - 21)
      ctx.restore()
    }
  }

  private drawDirArrow(p: Prop, side: Side, accent: string): void {
    const ctx = this.ctx
    const gx = side === 'player' ? MAP.room.x0 + p.x : MAP.ai.x0 + (MAP.room.size - p.x)
    const gy = MAP.room.y0 + p.y
    const [dx0, dy0] = [p.dir === 0 || p.dir === 1 || p.dir === 7 ? 1 : p.dir === 3 || p.dir === 4 || p.dir === 5 ? -1 : 0, p.dir === 1 || p.dir === 2 || p.dir === 3 ? 1 : p.dir === 5 || p.dir === 6 || p.dir === 7 ? -1 : 0]
    const dx = side === 'player' ? dx0 : -dx0
    const dy = dy0
    const ang = Math.atan2(dy, dx)
    const ax = gx + Math.cos(ang) * 34
    const ay = gy + Math.sin(ang) * 34
    ctx.save()
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.moveTo(ax, ay)
    ctx.lineTo(ax - Math.cos(ang - 0.55) * 8, ay - Math.sin(ang - 0.55) * 8)
    ctx.lineTo(ax - Math.cos(ang + 0.55) * 8, ay - Math.sin(ang + 0.55) * 8)
    ctx.closePath()
    ctx.fill()
    ctx.restore()
  }

  private drawBoardToggle(p: Prop): void {
    const ctx = this.ctx
    const gx = MAP.room.x0 + p.x
    const gy = MAP.room.y0 + p.y - 44
    ctx.save()
    ctx.fillStyle = 'rgba(255,250,240,0.96)'
    ctx.strokeStyle = INK
    ctx.lineWidth = 1.5
    roundRect(ctx, gx - 34, gy - 12, 68, 24, 12)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = CORAL
    ctx.font = '700 10px "PingFang SC", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(p.vertical ? '竖放 · 点切换' : '横放 · 点切换', gx, gy + 0.5)
    ctx.restore()
  }

  private drawWheel(p: Prop): void {
    const ctx = this.ctx
    const gx = MAP.room.x0 + p.x
    const gy = MAP.room.y0 + p.y
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4
      const cx = gx + Math.cos(ang) * 44
      const cy = gy + Math.sin(ang) * 44
      const active = i === p.dir
      ctx.fillStyle = active ? CORAL : 'rgba(255,250,240,0.94)'
      ctx.strokeStyle = active ? CORAL : 'rgba(36,31,26,0.35)'
      ctx.lineWidth = active ? 2 : 1
      ctx.beginPath()
      ctx.arc(cx, cy, active ? 11 : 9, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = active ? '#fffaf0' : 'rgba(36,31,26,0.55)'
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(ang) * 5, cy + Math.sin(ang) * 5)
      ctx.lineTo(cx + Math.cos(ang + 2.4) * 4, cy + Math.sin(ang + 2.4) * 4)
      ctx.lineTo(cx + Math.cos(ang - 2.4) * 4, cy + Math.sin(ang - 2.4) * 4)
      ctx.closePath()
      ctx.fill()
    }
    ctx.save()
    ctx.fillStyle = 'rgba(36,31,26,0.5)'
    ctx.font = '700 9px "PingFang SC", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('点方向', gx, gy - 58)
    ctx.restore()
  }

  private drawGhost(state: FrameState): void {
    if (!state.ghost) return
    const ctx = this.ctx
    const g = state.ghost
    const gx = MAP.room.x0 + g.x
    const gy = MAP.room.y0 + g.y
    const accent = g.valid ? CORAL : '#b23b2a'
    ctx.save()
    ctx.globalAlpha = 0.62
    drawProp(ctx, g.kind, gx, gy, { vertical: g.vertical, accent })
    ctx.globalAlpha = 1
    ctx.strokeStyle = accent
    ctx.lineWidth = 2
    ctx.setLineDash(g.valid ? [6, 5] : [3, 4])
    if (g.kind === 'board') {
      const w = g.vertical ? 24 : 112
      const h = g.vertical ? 112 : 24
      roundRect(ctx, gx - w / 2, gy - h / 2, w, h, 8)
    } else {
      const r = (PROPS[g.kind].r || 20) + 10
      ctx.beginPath()
      ctx.arc(gx, gy, r, 0, Math.PI * 2)
    }
    ctx.stroke()
    if (!g.valid) {
      ctx.setLineDash([])
      ctx.strokeStyle = '#b23b2a'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.moveTo(gx - 8, gy - 8)
      ctx.lineTo(gx + 8, gy + 8)
      ctx.moveTo(gx + 8, gy - 8)
      ctx.lineTo(gx - 8, gy + 8)
      ctx.stroke()
    }
    ctx.restore()
  }

  private drawFooter(state: FrameState): void {
    const ctx = this.ctx
    ctx.save()
    ctx.restore()
  }

  /** 结果页迷你房间图 */
  drawMini(canvas: HTMLCanvasElement, side: Side, props: Prop[], smoke: Smoke): void {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const S = 220
    canvas.width = S * 2
    canvas.height = S * 2
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.fillStyle = PAPER
    ctx.fillRect(0, 0, S, S)
    const pad = 12
    const size = S - pad * 2
    const k = size / MAP.room.size
    const accent = side === 'player' ? CORAL : TEAL
    ctx.fillStyle = side === 'player' ? '#fffaf2' : '#f4fbf8'
    ctx.strokeStyle = 'rgba(36,31,26,0.6)'
    ctx.lineWidth = 1.5
    roundRect(ctx, pad, pad, size, size, 6)
    ctx.fill()
    ctx.stroke()

    // 无烟区地胶
    const zx = side === 'player' ? pad : pad + size - ZONE_W * k
    ctx.fillStyle = 'rgba(31,169,140,0.18)'
    ctx.fillRect(zx, pad, ZONE_W * k, size)

    // 9 格热力
    const cells = smoke.nineCells(side)
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const v = cells[r * 3 + c]
        ctx.fillStyle = `rgba(48,52,58,${Math.min(0.58, (v / 4) * 0.58)})`
        ctx.fillRect(pad + (size / 3) * c, pad + (size / 3) * r, size / 3, size / 3)
      }
    }
    ctx.strokeStyle = 'rgba(36,31,26,0.18)'
    ctx.lineWidth = 1
    for (let i = 1; i < 3; i++) {
      ctx.beginPath()
      ctx.moveTo(pad + (size / 3) * i, pad)
      ctx.lineTo(pad + (size / 3) * i, pad + size)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(pad, pad + (size / 3) * i)
      ctx.lineTo(pad + size, pad + (size / 3) * i)
      ctx.stroke()
    }

    // 无烟区隔断与入口
    const wallX = pad + (side === 'player' ? NO_SMOKE.wallX : MAP.room.size - NO_SMOKE.wallX) * k
    ctx.fillStyle = 'rgba(31,169,140,0.75)'
    for (const [ly0, ly1] of PARTITION_SEGS) {
      ctx.fillRect(wallX - 1.5, pad + ly0 * k, 3, (ly1 - ly0) * k)
    }
    ctx.strokeStyle = 'rgba(31,169,140,0.55)'
    ctx.lineWidth = 1
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(zx, pad + 2)
    ctx.lineTo(zx, pad + size - 2)
    ctx.stroke()
    ctx.setLineDash([])
    // 内隔墙
    for (const wall of MAP.walls) {
      const x = pad + (side === 'player' ? wall.x : MAP.room.size - wall.x - wall.w) * k
      const y = pad + wall.y * k
      ctx.fillStyle = 'rgba(108,96,82,0.82)'
      ctx.fillRect(x, y, Math.max(1, wall.w * k), Math.max(1, wall.h * k))
    }
    // 柱子
    for (const [px, py] of MAP.pillars) {
      const cx = pad + (side === 'player' ? px : MAP.room.size - px) * k
      const cy = pad + py * k
      ctx.fillStyle = 'rgba(227,218,203,0.9)'
      ctx.strokeStyle = 'rgba(36,31,26,0.55)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(cx, cy, MAP.pillarR * k, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
    }
    // 靠墙的门
    ctx.fillStyle = '#2d2721'
    const wallW = 7
    ctx.fillRect(side === 'player' ? pad + size - wallW : pad, pad, wallW, size)
    ctx.fillStyle = side === 'player' ? '#fffaf2' : '#f4fbf8'
    for (const d of MAP.doors) {
      const y0 = pad + (d.y0 - MAP.room.y0) * k
      const y1 = pad + (d.y1 - MAP.room.y0) * k
      ctx.fillRect(side === 'player' ? pad + size - wallW : pad, y0, wallW, y1 - y0)
    }
    // 道具
    for (const p of props) {
      if (!p.placed) continue
      const x = pad + (side === 'player' ? p.x : MAP.room.size - p.x) * k
      const y = pad + p.y * k
      drawPropMini(ctx, p.kind, x, y, p.vertical, accent)
    }
    ctx.fillStyle = accent
    roundRect(ctx, pad + 4, pad + 4, 34, 18, 9)
    ctx.fill()
    ctx.fillStyle = PAPER2
    ctx.font = '800 10px "PingFang SC", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(side === 'player' ? '你' : 'AI', pad + 21, pad + 13)
  }
}

/** 门洞区的平均烟量（渲染热流用） */
function doorFlux(smoke: FrameState['smoke'], door: number): number {
  if (!smoke) return 0
  const [a, b] = MAP.doorRows[door]
  let sum = 0
  let n = 0
  for (let y = a; y <= b; y++) {
    for (let x = MAP.wallCol; x <= MAP.wallCol + 2; x++) {
      sum += smoke.c[y * MAP.cols + x]
      n++
    }
  }
  return n ? sum / n : 0
}

/** 本地 y 落在哪个门（不依赖 map，避免循环引用） */
function doorAtLocalY(y: number): number {
  for (let i = 0; i < MAP.doors.length; i++) {
    const d = MAP.doors[i]
    if (y >= d.y0 - MAP.room.y0 && y <= d.y1 - MAP.room.y0) return i
  }
  return -1
}
