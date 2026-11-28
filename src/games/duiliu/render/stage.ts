/**
 * 第 03 期的舞台：2D 侧视烟道剖面。
 *
 * 画面分三层：烟道（墙 / 格 / 烟源）→ 气流预览（离屏 canvas，布局一变才重画）
 * → 烟层（80×40 浓度纹理放大 + 少量粒子）。结算时再盖一层热力图。
 */

import { MAP, PALETTE, PHYS, PROPS } from '../config'
import type { BoardDir, FlowField, LevelDef, Phase, PlacedProp, PropKind, Zone } from '../types'
import { SmokeSim } from '../smoke'
import { sampleFlow } from '../field'
import { propRect } from '../levels'

const W = MAP.w
const H = MAP.h

export interface DrawOptions {
  phase: Phase
  selectedId: number | null
  ghost: { kind: PropKind; x: number; y: number; dir: BoardDir; valid: boolean } | null
  preview: boolean
  hoverId: number | null
  /** 结算时的每格统计 */
  zoneScores?: Array<{ zone: Zone; mean: number; score: number }>
  heatmap?: boolean
  elapsed?: number
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  size: number
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function fmt(n: number, d = 1): string {
  const s = n.toFixed(d)
  return n > 0 ? `+${s}` : s
}

export class DuiliuStage {
  readonly canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private dpr = 1
  private scale = 1
  private ox = 0
  private oy = 0
  private cssW = 1280
  private cssH = 640

  private level: LevelDef | null = null
  private props: PlacedProp[] = []
  private flow: FlowField | null = null
  private smoke: SmokeSim | null = null
  private flowCanvas: HTMLCanvasElement

  private smokeImage: ImageData | null = null
  private smokeCanvas: HTMLCanvasElement
  private smokeCtx: CanvasRenderingContext2D

  private particles: Particle[] = []
  private time = 0

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D 不可用')
    this.ctx = ctx

    this.flowCanvas = document.createElement('canvas')
    this.flowCanvas.width = W
    this.flowCanvas.height = H

    this.smokeCanvas = document.createElement('canvas')
    this.smokeCanvas.width = MAP.cols
    this.smokeCanvas.height = MAP.rows
    const sctx = this.smokeCanvas.getContext('2d')
    if (!sctx) throw new Error('烟雾离屏 Canvas 不可用')
    this.smokeCtx = sctx
    this.smokeImage = sctx.createImageData(MAP.cols, MAP.rows)

    this.resize()
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect()
    this.cssW = Math.max(1, rect.width)
    this.cssH = Math.max(1, rect.height)
    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    const bw = Math.round(this.cssW * this.dpr)
    const bh = Math.round(this.cssH * this.dpr)
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw
      this.canvas.height = bh
    }
    this.scale = Math.min(bw / W, bh / H)
    this.ox = (bw - W * this.scale) / 2
    this.oy = (bh - H * this.scale) / 2
  }

  screenToWorld(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect()
    const px = (clientX - rect.left) * this.dpr
    const py = (clientY - rect.top) * this.dpr
    const x = (px - this.ox) / this.scale
    const y = (py - this.oy) / this.scale
    if (x < 0 || x > W || y < 0 || y > H) return null
    return { x, y }
  }

  setLevel(level: LevelDef, props: PlacedProp[], flow: FlowField): void {
    this.level = level
    this.props = props
    this.flow = flow
    this.buildFlowCanvas(flow)
  }

  setFlow(flow: FlowField): void {
    this.flow = flow
    this.buildFlowCanvas(flow)
  }

  setProps(props: PlacedProp[]): void {
    this.props = props
  }

  startRelease(sim: SmokeSim): void {
    this.smoke = sim
    this.particles = []
    for (let n = 0; n < 40; n++) this.spawnParticle(true)
  }

  clearSmoke(): void {
    this.smoke = null
    this.particles = []
  }

  // ---------------------------------------------------------------- 气流预览

  private buildFlowCanvas(flow: FlowField): void {
    const fc = this.flowCanvas.getContext('2d')
    if (!fc) return
    fc.clearRect(0, 0, W, H)
    fc.lineCap = 'round'
    fc.lineJoin = 'round'

    const seeds: Array<[number, number]> = []
    for (let y = 40; y < MAP.ground - 12; y += 54) {
      for (let x = 34; x < W - 24; x += 64) seeds.push([x, y])
    }

    for (const [sx, sy] of seeds) {
      const w = this.warmAt(flow, sx, sy)
      const color =
        w > 0.22 ? '255,92,57' : w < -0.22 ? '75,123,236' : '86,84,96'
      const start = sampleFlow(flow, sx, sy)
      if (Math.hypot(start.vx, start.vy) < 9) continue
      this.drawStreamline(fc, flow, sx, sy, color, 1)
      this.drawStreamline(fc, flow, sx, sy, color, -1)
    }

    // 窄缝加速：在流线密集处点几颗小三角
    fc.globalAlpha = 1
  }

  private warmAt(flow: FlowField, x: number, y: number): number {
    const i = Math.max(0, Math.min(MAP.cols - 1, Math.floor(x / MAP.cell)))
    const j = Math.max(0, Math.min(MAP.rows - 1, Math.floor(y / MAP.cell)))
    return flow.warm[j * MAP.cols + i] ?? 0
  }

  private drawStreamline(
    ctx2: CanvasRenderingContext2D,
    flow: FlowField,
    x: number,
    y: number,
    color: string,
    dir: number,
  ): void {
    const pts: Array<{ x: number; y: number; speed: number }> = [{ x, y, speed: 0 }]
    let px = x
    let py = y
    for (let s = 0; s < 9; s++) {
      const v = sampleFlow(flow, px, py)
      const sp = Math.hypot(v.vx, v.vy)
      if (sp < 7) break
      const step = Math.min(14, 9 + sp * 0.02)
      const nx = px + (v.vx / sp) * step * dir
      const ny = py + (v.vy / sp) * step * dir
      if (nx < 14 || nx > W - 14 || ny < 10 || ny > MAP.ground - 6) break
      pts.push({ x: nx, y: ny, speed: sp })
      px = nx
      py = ny
    }
    if (pts.length < 2) return
    const avgSpeed = pts.reduce((s, p) => s + p.speed, 0) / pts.length
    const alpha = Math.min(0.38, 0.1 + avgSpeed / 900)
    ctx2.strokeStyle = `rgba(${color},${alpha})`
    ctx2.lineWidth = 1.8
    ctx2.beginPath()
    ctx2.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) {
      const midX = (pts[i - 1].x + pts[i].x) / 2
      const midY = (pts[i - 1].y + pts[i].y) / 2
      ctx2.quadraticCurveTo(pts[i - 1].x, pts[i - 1].y, midX, midY)
    }
    const last = pts[pts.length - 1]
    ctx2.lineTo(last.x, last.y)
    ctx2.stroke()

    // 箭头：箭头只在起点画一小段
    if (pts.length >= 3) {
      const a = pts[0]
      const b = pts[2]
      const ang = Math.atan2(b.y - a.y, b.x - a.x)
      ctx2.fillStyle = `rgba(${color},${Math.min(0.5, alpha + 0.08)})`
      ctx2.beginPath()
      ctx2.moveTo(a.x + Math.cos(ang) * 5, a.y + Math.sin(ang) * 5)
      ctx2.lineTo(a.x + Math.cos(ang + 2.5) * 6, a.y + Math.sin(ang + 2.5) * 6)
      ctx2.lineTo(a.x + Math.cos(ang - 2.5) * 6, a.y + Math.sin(ang - 2.5) * 6)
      ctx2.closePath()
      ctx2.fill()
    }
  }

  // ---------------------------------------------------------------- 粒子

  private spawnParticle(seed = false): void {
    if (!this.level) return
    const lv = this.level
    const sources = lv.sources?.length ? lv.sources : [lv.source]
    const src = sources[Math.floor(Math.random() * sources.length)]
    this.particles.push({
      x: src.x + (Math.random() - 0.5) * 18,
      y: src.y + (Math.random() - 0.5) * 12,
      vx: (Math.random() - 0.5) * 14,
      vy: -8 - Math.random() * 16,
      life: seed ? Math.random() * 3 : 0,
      max: 2.6 + Math.random() * 3.2,
      size: 5 + Math.random() * 11,
    })
    if (this.particles.length > 150) this.particles.shift()
  }

  private updateParticles(dt: number): void {
    if (!this.flow) return
    for (const p of this.particles) {
      const v = sampleFlow(this.flow, p.x, p.y)
      p.vx += (v.vx * 0.9 + (Math.random() - 0.5) * 8 - p.vx) * Math.min(1, dt * 2.2)
      p.vy += (v.vy * 0.9 - PHYS.buoyancy * 0.8 + (Math.random() - 0.5) * 8 - p.vy) * Math.min(1, dt * 2.2)
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.life += dt
      if (p.life >= p.max || p.y < 10 || p.x < 12 || p.x > W - 12) {
        const sources = this.level ? (this.level.sources?.length ? this.level.sources : [this.level.source]) : []
        const src = sources[Math.floor(Math.random() * sources.length)]
        if (src) {
          p.x = src.x + (Math.random() - 0.5) * 14
          p.y = src.y + (Math.random() - 0.5) * 8
        }
        p.vx = (Math.random() - 0.5) * 10
        p.vy = -6 - Math.random() * 12
        p.life = 0
        p.max = 2.6 + Math.random() * 3.2
      }
    }
  }

  // ---------------------------------------------------------------- 主绘制

  draw(dt: number, opts: DrawOptions): void {
    this.time += dt
    const ctx = this.ctx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.fillStyle = PALETTE.paper
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    ctx.setTransform(this.scale, 0, 0, this.scale, this.ox, this.oy)
    if (!this.level) return

    this.drawFlue(opts)

    if (opts.preview && opts.phase !== 'select') {
      ctx.save()
      ctx.globalAlpha = opts.phase === 'release' ? 0.42 : opts.phase === 'result' ? 0.2 : 0.75
      ctx.drawImage(this.flowCanvas, 0, 0)
      ctx.restore()
    }

    if (opts.phase === 'release' || opts.phase === 'result') {
      this.drawSmoke(dt, opts)
    } else {
      this.drawSource()
    }

    this.drawProps(opts)
    if (opts.ghost) this.drawGhost(opts.ghost)

    if (opts.heatmap && opts.zoneScores) {
      this.drawHeatmap(opts.zoneScores)
    }

    this.drawZones(opts)

    if (opts.phase === 'place') {
      this.drawPlaceHints(opts)
    }
  }

  private drawFlue(opts: DrawOptions): void {
    const ctx = this.ctx

    // 纸面网格
    ctx.save()
    ctx.strokeStyle = 'rgba(36,31,26,0.045)'
    ctx.lineWidth = 1
    for (let x = 64; x < W; x += 64) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, MAP.ground)
      ctx.stroke()
    }
    for (let y = 64; y < MAP.ground; y += 64) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(W, y)
      ctx.stroke()
    }
    ctx.restore()

    // 顶部出口：不是墙，是一排格栅
    ctx.save()
    const ventGrad = ctx.createLinearGradient(0, 0, 0, 52)
    ventGrad.addColorStop(0, 'rgba(36,31,26,0.16)')
    ventGrad.addColorStop(1, 'rgba(36,31,26,0)')
    ctx.fillStyle = ventGrad
    ctx.fillRect(0, 0, W, 52)
    ctx.strokeStyle = 'rgba(36,31,26,0.32)'
    ctx.lineWidth = 2
    ctx.setLineDash([14, 18])
    ctx.beginPath()
    ctx.moveTo(14, 14)
    ctx.lineTo(W - 14, 14)
    ctx.stroke()
    ctx.setLineDash([])
    ctx.fillStyle = 'rgba(36,31,26,0.42)'
    ctx.font = '700 11px "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('出口 · 烟到这里就算跑了', W / 2, 36)
    ctx.restore()

    // 外框（顶部留出风口）
    ctx.fillStyle = PALETTE.ink
    ctx.fillRect(0, 0, MAP.frame, MAP.ground)
    ctx.fillRect(W - MAP.frame, 0, MAP.frame, H)
    ctx.fillRect(0, MAP.ground, W, H - MAP.ground)
    ctx.fillRect(0, 0, MAP.frame, 16)
    ctx.fillRect(W - MAP.frame, 0, MAP.frame, 16)

    // 横风提示：风口关卡的持续风，画在顶部出口下方
    const ambient = this.level?.ambient
    if (ambient && Math.abs(ambient.vx) > 0.1) {
      const dir = Math.sign(ambient.vx)
      ctx.save()
      ctx.strokeStyle = 'rgba(75,123,236,0.38)'
      ctx.lineWidth = 2
      for (let x = 80; x < W - 80; x += 150) {
        const tip = x + dir * 52
        ctx.beginPath()
        ctx.moveTo(x, 64)
        ctx.lineTo(tip, 64)
        ctx.moveTo(tip, 64)
        ctx.lineTo(tip - dir * 9, 59)
        ctx.moveTo(tip, 64)
        ctx.lineTo(tip - dir * 9, 69)
        ctx.stroke()
      }
      ctx.restore()
    }

    // 地面刻度
    ctx.strokeStyle = 'rgba(255,250,240,0.16)'
    ctx.lineWidth = 1
    for (let x = 80; x < W; x += 80) {
      ctx.beginPath()
      ctx.moveTo(x, MAP.ground + 6)
      ctx.lineTo(x, MAP.ground + 22)
      ctx.stroke()
    }

    for (const wall of this.level?.walls ?? []) {
      this.drawWall(wall.x, wall.y, wall.w, wall.h, wall.style ?? 'slab')
    }

    if (opts.phase === 'release' && opts.elapsed !== undefined) {
      // 顶部出口的“抽走”小箭头
      const alpha = 0.25 + Math.sin(this.time * 4) * 0.08
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.fillStyle = PALETTE.ink
      for (let x = 200; x <= 1080; x += 220) {
        ctx.beginPath()
        ctx.moveTo(x, 66)
        ctx.lineTo(x - 7, 80)
        ctx.lineTo(x + 7, 80)
        ctx.closePath()
        ctx.fill()
      }
      ctx.restore()
    }
  }

  private drawWall(x: number, y: number, w: number, h: number, style: string): void {
    const ctx = this.ctx
    ctx.save()
    const r = style === 'pillar' ? Math.min(18, w / 2) : 4
    roundedRect(ctx, x, y, w, h, r)
    ctx.fillStyle = PALETTE.wall
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = 'rgba(36,31,26,0.9)'
    ctx.stroke()

    // 顶面高光
    ctx.fillStyle = 'rgba(255,250,240,0.16)'
    ctx.fillRect(x + 3, y + 3, w - 6, 3)

    // 墙砖缝
    ctx.strokeStyle = 'rgba(255,250,240,0.12)'
    ctx.lineWidth = 1
    if (w >= h) {
      for (let tx = x + 28; tx < x + w - 8; tx += 34) {
        ctx.beginPath()
        ctx.moveTo(tx, y + 4)
        ctx.lineTo(tx, y + h - 4)
        ctx.stroke()
      }
    } else {
      for (let ty = y + 28; ty < y + h - 8; ty += 34) {
        ctx.beginPath()
        ctx.moveTo(x + 4, ty)
        ctx.lineTo(x + w - 4, ty)
        ctx.stroke()
      }
    }
    ctx.restore()
  }

  private drawZones(opts: DrawOptions): void {
    if (!this.level) return
    const ctx = this.ctx
    for (const zone of this.level.zones) {
      const good = zone.value > 0
      const color = good ? '31,169,140' : '255,92,57'
      ctx.save()
      roundedRect(ctx, zone.x, zone.y, zone.w, zone.h, 12)
      ctx.fillStyle = `rgba(${color},0.09)`
      ctx.fill()
      ctx.lineWidth = 3
      ctx.strokeStyle = `rgba(${color},0.52)`
      ctx.setLineDash([12, 9])
      ctx.stroke()
      ctx.setLineDash([])

      // 四角括号
      ctx.strokeStyle = `rgba(${color},0.9)`
      ctx.lineWidth = 3
      const br = 16
      const corners = [
        [zone.x, zone.y, 1, 1],
        [zone.x + zone.w, zone.y, -1, 1],
        [zone.x, zone.y + zone.h, 1, -1],
        [zone.x + zone.w, zone.y + zone.h, -1, -1],
      ]
      for (const [cx, cy, sx, sy] of corners) {
        ctx.beginPath()
        ctx.moveTo(cx + sx * br, cy)
        ctx.lineTo(cx, cy)
        ctx.lineTo(cx, cy + sy * br)
        ctx.stroke()
      }

      // 分值徽章
      const label = `${zone.label} ${fmt(zone.value, 0)}`
      ctx.font = '800 13px "PingFang SC", "Microsoft YaHei", sans-serif'
      const tw = ctx.measureText(label).width
      roundedRect(ctx, zone.x + 12, zone.y + 12, tw + 18, 26, 13)
      ctx.fillStyle = good ? '#1fa98c' : '#ff5c39'
      ctx.fill()
      ctx.fillStyle = '#fffaf0'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, zone.x + 21, zone.y + 26)

      const zs = opts.zoneScores?.find((z) => z.zone.id === zone.id)
      if (zs && (opts.phase === 'release' || opts.phase === 'result')) {
        ctx.textAlign = 'center'
        ctx.textBaseline = 'alphabetic'
        ctx.font = '800 15px ui-monospace, "SFMono-Regular", Consolas, monospace'
        ctx.fillStyle = good ? '#0d7663' : '#c93b1c'
        ctx.globalAlpha = 0.9
        ctx.fillText(`浓度 ${Math.round(zs.mean * 100)} · ${fmt(zs.score)}`, zone.x + zone.w / 2, zone.y + zone.h - 18)
      }
      ctx.restore()
    }
  }

  private drawSource(): void {
    if (!this.level) return
    const ctx = this.ctx
    const sources = this.level.sources?.length ? this.level.sources : [this.level.source]
    const pulse = 0.5 + Math.sin(this.time * 2.4) * 0.12

    for (let i = 0; i < sources.length; i++) {
      const src = sources[i]
      const sx = src.x
      const sy = src.y

      ctx.save()
      // 底部烟囱
      ctx.fillStyle = '#4b4036'
      roundedRect(ctx, sx - 20, sy + 14, 40, MAP.ground - sy - 12, 5)
      ctx.fill()
      ctx.strokeStyle = 'rgba(36,31,26,0.9)'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.fillStyle = 'rgba(36,31,26,0.35)'
      for (let y = sy + 26; y < MAP.ground - 8; y += 12) ctx.fillRect(sx - 15, y, 30, 2)

      // 烟嘴
      const grad = ctx.createRadialGradient(sx, sy, 3, sx, sy, 40)
      grad.addColorStop(0, `rgba(61,63,72,${0.9})`)
      grad.addColorStop(0.5, `rgba(61,63,72,${0.32 * pulse})`)
      grad.addColorStop(1, 'rgba(61,63,72,0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(sx, sy, 40, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#3d3f48'
      ctx.beginPath()
      ctx.arc(sx, sy, 11, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#fffaf0'
      ctx.lineWidth = 2
      ctx.stroke()

      ctx.fillStyle = 'rgba(36,31,26,0.55)'
      ctx.font = '700 11px "PingFang SC", "Microsoft YaHei", sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(sources.length > 1 ? `烟源 ${i + 1}` : '烟源', sx, sy - 26)
      ctx.restore()
    }
  }

  private drawProps(opts: DrawOptions): void {
    for (const p of this.props) {
      const selected = p.id === opts.selectedId
      const hover = p.id === opts.hoverId
      if (p.kind === 'board') this.drawBoard(p, selected || hover)
      else this.drawThermal(p, selected || hover)
    }
  }

  private drawThermal(p: PlacedProp, highlight: boolean): void {
    const ctx = this.ctx
    const spec = PROPS[p.kind]
    const hot = p.kind === 'heat'
    const pulse = 0.5 + Math.sin(this.time * (hot ? 3.1 : 2.2) + p.id) * 0.5
    const R = spec.radius

    ctx.save()
    // 光晕
    const grad = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, 58 + pulse * 10)
    grad.addColorStop(0, hot ? 'rgba(255,92,57,0.42)' : 'rgba(75,123,236,0.42)')
    grad.addColorStop(0.55, hot ? 'rgba(255,140,80,0.14)' : 'rgba(110,150,255,0.14)')
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(p.x, p.y, 72, 0, Math.PI * 2)
    ctx.fill()

    // 上下流动的小纹
    ctx.strokeStyle = hot ? 'rgba(255,92,57,0.45)' : 'rgba(75,123,236,0.45)'
    ctx.lineWidth = 2
    for (let i = 0; i < 3; i++) {
      const off = ((this.time * (hot ? -26 : 26) + i * 24 + p.id * 9) % 72 + 72) % 72
      const y = hot ? p.y - 34 - off : p.y + 34 + off
      const a = Math.max(0, 1 - off / 72)
      ctx.globalAlpha = a * 0.5
      ctx.beginPath()
      ctx.moveTo(p.x - 7, y)
      ctx.quadraticCurveTo(p.x, y + (hot ? 6 : -6), p.x + 7, y)
      ctx.stroke()
    }
    ctx.globalAlpha = 1

    // 本体
    ctx.beginPath()
    ctx.arc(p.x, p.y, R, 0, Math.PI * 2)
    ctx.fillStyle = hot ? '#ff5c39' : '#4b7bec'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = PALETTE.ink
    ctx.stroke()

    // 内圈
    ctx.beginPath()
    ctx.arc(p.x, p.y, R - 7, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(255,250,240,0.7)'
    ctx.lineWidth = 2
    ctx.stroke()

    // 箭头
    ctx.fillStyle = '#fffaf0'
    const arrow = hot ? -1 : 1
    for (let i = 0; i < 2; i++) {
      const y = p.y + arrow * (2 + i * 7)
      ctx.beginPath()
      ctx.moveTo(p.x, y + arrow * 4)
      ctx.lineTo(p.x - 4.5, y - arrow * 2)
      ctx.lineTo(p.x + 4.5, y - arrow * 2)
      ctx.closePath()
      ctx.fill()
    }

    if (highlight) {
      ctx.strokeStyle = '#fffaf0'
      ctx.lineWidth = 2.5
      ctx.setLineDash([5, 5])
      ctx.beginPath()
      ctx.arc(p.x, p.y, R + 8, 0, Math.PI * 2)
      ctx.stroke()
      ctx.setLineDash([])
    }
    ctx.restore()
  }

  private drawBoard(p: PlacedProp, highlight: boolean): void {
    const ctx = this.ctx
    ctx.save()
    ctx.translate(p.x, p.y)
    if (p.dir === 'v') ctx.rotate(Math.PI / 2)
    const len = PROPS.board.len ?? 132
    const thick = PROPS.board.thick ?? 14
    roundedRect(ctx, -len / 2, -thick / 2, len, thick, 5)
    ctx.fillStyle = PALETTE.wood
    ctx.fill()
    ctx.lineWidth = 2.5
    ctx.strokeStyle = PALETTE.ink
    ctx.stroke()

    ctx.fillStyle = 'rgba(255,250,240,0.35)'
    ctx.fillRect(-len / 2 + 6, -thick / 2 + 3, len - 12, 2)
    ctx.strokeStyle = 'rgba(91,58,27,0.3)'
    ctx.lineWidth = 1
    for (let x = -len / 2 + 24; x < len / 2 - 10; x += 22) {
      ctx.beginPath()
      ctx.moveTo(x, -thick / 2 + 2)
      ctx.quadraticCurveTo(x + 3, 0, x, thick / 2 - 2)
      ctx.stroke()
    }
    ctx.fillStyle = 'rgba(36,31,26,0.55)'
    for (const x of [-len / 2 + 12, len / 2 - 12]) {
      ctx.beginPath()
      ctx.arc(x, 0, 2.2, 0, Math.PI * 2)
      ctx.fill()
    }
    if (highlight) {
      ctx.strokeStyle = '#fffaf0'
      ctx.lineWidth = 2
      ctx.setLineDash([4, 4])
      roundedRect(ctx, -len / 2 - 6, -thick / 2 - 6, len + 12, thick + 12, 8)
      ctx.stroke()
      ctx.setLineDash([])
    }
    ctx.restore()
  }

  private drawGhost(ghost: NonNullable<DrawOptions['ghost']>): void {
    const ctx = this.ctx
    ctx.save()
    ctx.globalAlpha = 0.5
    if (ghost.kind === 'board') {
      const p: PlacedProp = { id: -1, kind: 'board', x: ghost.x, y: ghost.y, dir: ghost.dir }
      const r = propRect(p)
      roundedRect(ctx, r.x, r.y, r.w, r.h, 5)
      ctx.fillStyle = ghost.valid ? '#d3a066' : 'rgba(255,92,57,0.55)'
      ctx.fill()
      ctx.setLineDash([5, 5])
      ctx.strokeStyle = ghost.valid ? '#0d7663' : '#ff5c39'
      ctx.lineWidth = 2.5
      ctx.stroke()
      ctx.setLineDash([])
    } else {
      const R = PROPS[ghost.kind].radius
      ctx.beginPath()
      ctx.arc(ghost.x, ghost.y, R, 0, Math.PI * 2)
      ctx.fillStyle = ghost.kind === 'heat' ? '#ff5c39' : '#4b7bec'
      ctx.fill()
      ctx.strokeStyle = ghost.valid ? '#0d7663' : '#ff5c39'
      ctx.lineWidth = 3
      ctx.setLineDash([4, 4])
      ctx.stroke()
      ctx.setLineDash([])
      // 方向提示
      ctx.fillStyle = '#fffaf0'
      ctx.beginPath()
      const dir = ghost.kind === 'heat' ? -1 : 1
      ctx.moveTo(ghost.x, ghost.y + dir * (R - 3))
      ctx.lineTo(ghost.x - 5, ghost.y + dir * (R - 11))
      ctx.lineTo(ghost.x + 5, ghost.y + dir * (R - 11))
      ctx.closePath()
      ctx.fill()
    }
    ctx.restore()
  }

  private drawPlaceHints(opts: DrawOptions): void {
    if (!this.level) return
    const ctx = this.ctx
    for (const p of this.props) {
      if (p.id !== opts.selectedId) continue
      ctx.save()
      ctx.fillStyle = 'rgba(36,31,26,0.62)'
      ctx.font = '700 10px "PingFang SC", "Microsoft YaHei", sans-serif'
      ctx.textAlign = 'center'
      if (p.kind === 'board') {
        ctx.fillText(p.dir === 'h' ? '横放 · R 换方向' : '竖放 · R 换方向', p.x, p.y - 26)
      } else {
        ctx.fillText(p.kind === 'heat' ? '往上推' : '往下压', p.x, p.y - 32)
      }
      ctx.restore()
    }
  }

  private drawHeatmap(zoneScores: NonNullable<DrawOptions['zoneScores']>): void {
    const ctx = this.ctx
    const step = 24
    for (const zs of zoneScores) {
      const zone = zs.zone
      const good = zone.value > 0
      const i0 = Math.max(1, Math.floor(zone.x / MAP.cell))
      const i1 = Math.min(MAP.cols - 2, Math.floor((zone.x + zone.w - 1) / MAP.cell))
      const j0 = Math.max(0, Math.floor(zone.y / MAP.cell))
      const j1 = Math.min(MAP.rows - 3, Math.floor((zone.y + zone.h - 1) / MAP.cell))
      for (let j = j0; j <= j1; j += 2) {
        for (let i = i0; i <= i1; i += 2) {
          const x = i * MAP.cell
          const y = j * MAP.cell
          if (x + step * 2 < zone.x || y + step * 2 < zone.y) continue
          const c = this.smoke?.data()[j * MAP.cols + i] ?? 0
          const a = Math.min(0.55, c / PHYS.cap) * (good ? 0.9 : 0.75)
          if (a < 0.03) continue
          ctx.fillStyle = good ? `rgba(31,169,140,${a})` : `rgba(255,92,57,${a})`
          ctx.fillRect(x, y, MAP.cell * 2 - 1, MAP.cell * 2 - 1)
        }
      }
    }
  }

  private drawSmoke(dt: number, opts: DrawOptions): void {
    if (!this.smoke || !this.flow) return
    const ctx = this.ctx
    const data = this.smoke.data()
    const field = this.flow
    const img = this.smokeImage
    if (!img) return
    const px = img.data
    for (let j = 0; j < MAP.rows; j++) {
      for (let i = 0; i < MAP.cols; i++) {
        const k = j * MAP.cols + i
        const q = k * 4
        if (field.solid[k]) {
          px[q + 3] = 0
          continue
        }
        const c = data[k]
        const a = Math.min(1, c / (PHYS.cap * 0.85)) * 0.88
        const warm = field.warm[k]
        px[q] = Math.round(58 + Math.max(0, warm) * 54 - Math.max(0, -warm) * 8)
        px[q + 1] = Math.round(60 + Math.max(0, warm) * 6 + Math.max(0, -warm) * 12)
        px[q + 2] = Math.round(72 + Math.max(0, -warm) * 58 - Math.max(0, warm) * 18)
        px[q + 3] = Math.round(a * 255)
      }
    }
    this.smokeCtx.putImageData(img, 0, 0)

    ctx.save()
    ctx.imageSmoothingEnabled = true
    ctx.filter = 'blur(3px)'
    ctx.globalAlpha = 0.96
    ctx.drawImage(this.smokeCanvas, 0, 0, W, H)
    ctx.filter = 'none'
    ctx.restore()

    // 粒子
    this.updateParticles(dt)
    const rate = 26
    if (Math.random() < dt * rate) this.spawnParticle()
    ctx.save()
    for (const p of this.particles) {
      const lifeT = p.life / p.max
      const a = Math.sin(Math.min(1, lifeT) * Math.PI) * 0.16
      if (a <= 0.01) continue
      ctx.fillStyle = `rgba(61,63,72,${a})`
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.size * (0.7 + lifeT * 0.7), 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()

    if (opts.phase === 'release') {
      // 烟源还在冒
      this.drawSourceGlow()
    }
  }

  private drawSourceGlow(): void {
    if (!this.level) return
    const ctx = this.ctx
    const sources = this.level.sources?.length ? this.level.sources : [this.level.source]
    for (const src of sources) {
      const sx = src.x
      const sy = src.y
      const grad = ctx.createRadialGradient(sx, sy, 2, sx, sy, 30)
      grad.addColorStop(0, 'rgba(61,63,72,0.5)')
      grad.addColorStop(1, 'rgba(61,63,72,0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(sx, sy, 30, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

/** 关卡缩略图：关卡地图和结算复盘共用 */
export function drawSchematic(
  canvas: HTMLCanvasElement,
  level: LevelDef,
  props: PlacedProp[] = [],
): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height
  ctx.clearRect(0, 0, w, h)
  const scale = Math.min(w / W, h / H)
  const ox = (w - W * scale) / 2
  const oy = (h - H * scale) / 2

  ctx.save()
  ctx.translate(ox, oy)
  ctx.scale(scale, scale)
  ctx.fillStyle = '#f7f1e6'
  ctx.fillRect(0, 0, W, H)

  // 外框
  ctx.fillStyle = PALETTE.ink
  ctx.fillRect(0, 0, MAP.frame, H)
  ctx.fillRect(W - MAP.frame, 0, MAP.frame, H)
  ctx.fillRect(0, MAP.ground, W, H - MAP.ground)
  ctx.fillStyle = 'rgba(36,31,26,0.18)'
  ctx.fillRect(0, 0, W, 12)

  // 墙
  ctx.fillStyle = PALETTE.wall
  for (const wall of level.walls) {
    ctx.fillRect(wall.x, wall.y, wall.w, wall.h)
  }

  // 格
  for (const zone of level.zones) {
    const good = zone.value > 0
    ctx.fillStyle = good ? 'rgba(31,169,140,0.22)' : 'rgba(255,92,57,0.22)'
    ctx.fillRect(zone.x, zone.y, zone.w, zone.h)
    ctx.strokeStyle = good ? 'rgba(31,169,140,0.7)' : 'rgba(255,92,57,0.7)'
    ctx.lineWidth = 8
    ctx.strokeRect(zone.x, zone.y, zone.w, zone.h)
  }

  // 烟源
  const sources = level.sources?.length ? level.sources : [level.source]
  for (const src of sources) {
    ctx.fillStyle = '#3d3f48'
    ctx.beginPath()
    ctx.arc(src.x, src.y, 22, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#fffaf0'
    ctx.lineWidth = 5
    ctx.stroke()
  }

  // 道具
  for (const p of props) {
    if (p.kind === 'board') {
      const r = propRect(p)
      ctx.fillStyle = PALETTE.wood
      ctx.fillRect(r.x, r.y, r.w, r.h)
      ctx.strokeStyle = PALETTE.ink
      ctx.lineWidth = 4
      ctx.strokeRect(r.x, r.y, r.w, r.h)
    } else {
      ctx.fillStyle = p.kind === 'heat' ? '#ff5c39' : '#4b7bec'
      ctx.beginPath()
      ctx.arc(p.x, p.y, 26, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = PALETTE.ink
      ctx.lineWidth = 5
      ctx.stroke()
    }
  }
  ctx.restore()
}
