/**
 * 侧视剖面舞台：天空、海、陆地、气候带、云雨、道具。
 * 只负责画，不碰游戏状态；所有输入都在 game.ts 里处理。
 */

import { CLIMATE_STATES, MAP, PALETTE, PROPS, WANT_COLORS } from '../config'
import { climateState } from '../terrain'
import { zoneBandPath } from '../levels'
import type { ClimateSim } from '../climate'
import type { ClimateZone, GhostState, LevelDef, Phase, PlacedProp, ZoneResult } from '../types'
import type { TerrainModel } from '../terrain'

const { w: W, h: H, seaY: SEA, seabed: BED } = MAP

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.lineTo(x + w - rr, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr)
  ctx.lineTo(x + w, y + h - rr)
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h)
  ctx.lineTo(x + rr, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr)
  ctx.lineTo(x, y + rr)
  ctx.quadraticCurveTo(x, y, x + rr, y)
  ctx.closePath()
}

export class Stage {
  readonly canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private dpr = 1
  level: LevelDef | null = null
  terrain: TerrainModel | null = null
  props: PlacedProp[] = []
  sim: ClimateSim | null = null
  phase: Phase = 'select'
  ghost: GhostState | null = null
  preview = true
  zoneResults: ZoneResult[] | null = null
  hoverId: number | null = null
  time = 0
  private landPath: Path2D | null = null

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.resize()
  }

  resize(): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    this.dpr = dpr
    this.canvas.width = Math.round(W * dpr)
    this.canvas.height = Math.round(H * dpr)
  }

  setScene(level: LevelDef, terrain: TerrainModel, props: PlacedProp[]): void {
    this.level = level
    this.terrain = terrain
    this.props = props
    this.buildLandPath()
  }

  setProps(props: PlacedProp[]): void {
    this.props = props
  }

  setSim(sim: ClimateSim | null): void {
    this.sim = sim
  }

  setZoneResults(results: ZoneResult[] | null): void {
    this.zoneResults = results
  }

  private buildLandPath(): void {
    if (!this.level || !this.terrain) return
    const end = this.level.rightSea ?? W
    const path = new Path2D()
    path.moveTo(this.level.coast, SEA)
    for (let x = this.level.coast; x <= end; x += 4) {
      path.lineTo(x, this.terrain.surfaceYAt(x))
    }
    path.lineTo(end, SEA)
    path.lineTo(end, H)
    path.lineTo(this.level.coast, H)
    path.closePath()
    this.landPath = path
  }

  screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const r = this.canvas.getBoundingClientRect()
    return {
      x: ((clientX - r.left) / r.width) * W,
      y: ((clientY - r.top) / r.height) * H,
    }
  }

  draw(t: number): void {
    this.time = t
    const ctx = this.ctx
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.clearRect(0, 0, W, H)
    this.drawSky()
    this.drawSea()
    this.drawTerrain()
    this.drawWindPreview()
    this.drawZones()
    this.drawProps()
    this.drawClouds()
    this.drawRain()
    this.drawGhost()
  }

  private drawSky(): void {
    const ctx = this.ctx
    const g = ctx.createLinearGradient(0, 0, 0, SEA)
    g.addColorStop(0, '#f7ecd0')
    g.addColorStop(0.55, '#f3efe0')
    g.addColorStop(1, '#dcebe7')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, SEA + 2)

    // 太阳
    const sx = 1090 + Math.sin(this.time * 0.02) * 3
    const sy = 122
    const halo = ctx.createRadialGradient(sx, sy, 10, sx, sy, 88)
    halo.addColorStop(0, 'rgba(255,209,102,0.55)')
    halo.addColorStop(0.5, 'rgba(255,209,102,0.16)')
    halo.addColorStop(1, 'rgba(255,209,102,0)')
    ctx.fillStyle = halo
    ctx.fillRect(sx - 90, sy - 90, 180, 180)
    ctx.beginPath()
    ctx.arc(sx, sy, 26, 0, Math.PI * 2)
    ctx.fillStyle = '#ffd87a'
    ctx.fill()

    // 远处海雾
    const haze = ctx.createLinearGradient(0, SEA - 70, 0, SEA + 20)
    haze.addColorStop(0, 'rgba(232,240,232,0)')
    haze.addColorStop(1, 'rgba(232,240,232,0.32)')
    ctx.fillStyle = haze
    ctx.fillRect(0, SEA - 70, W, 90)

    // 细颗粒纸纹
    ctx.save()
    ctx.globalAlpha = 0.05
    for (let i = 0; i < 46; i++) {
      const x = hash(i * 3.7) * W
      const y = hash(i * 5.1) * SEA
      ctx.fillStyle = i % 2 ? '#ffffff' : '#6f5f4a'
      ctx.fillRect(x, y, 2, 1)
    }
    ctx.restore()
  }

  private oceanRanges(): Array<{ x0: number; x1: number }> {
    if (!this.level) return []
    const out = [{ x0: 0, x1: this.level.coast }]
    if (this.level.rightSea !== undefined) out.push({ x0: this.level.rightSea, x1: W })
    return out
  }

  private drawSea(): void {
    const ctx = this.ctx
    const g = ctx.createLinearGradient(0, SEA, 0, H)
    g.addColorStop(0, '#46b1b3')
    g.addColorStop(0.18, '#2b8b95')
    g.addColorStop(0.55, '#175f70')
    g.addColorStop(1, '#0c3e4f')
    ctx.fillStyle = g
    ctx.fillRect(0, SEA - 2, W, H - SEA + 2)

    // 海底
    ctx.beginPath()
    ctx.moveTo(0, BED + 8)
    for (let x = 0; x <= W; x += 60) {
      ctx.lineTo(x, BED + Math.sin(x * 0.01) * 6)
    }
    ctx.lineTo(W, H)
    ctx.lineTo(0, H)
    ctx.fillStyle = 'rgba(8,39,48,0.65)'
    ctx.fill()

    // 海面波光
    ctx.save()
    ctx.strokeStyle = 'rgba(233,250,246,0.5)'
    ctx.lineWidth = 1.4
    for (let k = 0; k < 3; k++) {
      ctx.beginPath()
      const y0 = SEA + 4 + k * 7
      for (let x = 0; x <= W; x += 12) {
        const y = y0 + Math.sin(x * 0.018 + this.time * (0.8 + k * 0.12) + k) * 2.2
        if (x === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      ctx.globalAlpha = 0.22 - k * 0.05
      ctx.stroke()
    }
    ctx.restore()

    if (!this.sim) return
    const sst = this.sim.sst
    // 暖 / 冷海面的色块
    for (let i = 0; i < MAP.cols; i++) {
      const x = i * MAP.cell
      if (this.sim.surfaceY[i] < SEA - 2) continue
      const v = sst[i]
      if (v > 0.58) {
        const a = Math.min(0.5, (v - 0.58) * 1.6)
        const grad = this.ctx.createLinearGradient(x, SEA, x, SEA + 26)
        grad.addColorStop(0, `rgba(255,112,72,${a})`)
        grad.addColorStop(1, 'rgba(255,112,72,0)')
        this.ctx.fillStyle = grad
        this.ctx.fillRect(x - 4, SEA, MAP.cell + 8, 30)
      } else if (v < 0.34) {
        const a = Math.min(0.4, (0.34 - v) * 1.4)
        const grad = this.ctx.createLinearGradient(x, SEA, x, SEA + 26)
        grad.addColorStop(0, `rgba(63,126,232,${a})`)
        grad.addColorStop(1, 'rgba(63,126,232,0)')
        this.ctx.fillStyle = grad
        this.ctx.fillRect(x - 4, SEA, MAP.cell + 8, 30)
      }
    }

    // 暖流白汽 / 寒流雾
    for (const p of this.props) {
      if (p.kind === 'warm') this.drawSteam(p.x, p.y)
      if (p.kind === 'cold') this.drawColdMist(p.x, p.y)
    }
    void ctx
  }

  private drawSteam(x: number, y: number): void {
    const ctx = this.ctx
    ctx.save()
    for (let i = 0; i < 11; i++) {
      const phase = hash(i * 7 + x) * 6.28
      const t = (this.time * 0.28 + phase) % 1
      const px = x + Math.sin(phase + this.time * 1.1) * 16 + (hash(i) - 0.5) * 26
      const py = y - 6 - t * 62
      const a = (1 - t) * 0.42
      ctx.fillStyle = `rgba(255,236,220,${a})`
      ctx.beginPath()
      ctx.arc(px, py, 5 + t * 8, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  private drawColdMist(x: number, y: number): void {
    const ctx = this.ctx
    ctx.save()
    for (let i = 0; i < 7; i++) {
      const phase = hash(i * 9 + x) * 6.28
      const t = (this.time * 0.18 + phase) % 1
      const px = x + Math.sin(phase) * 22 + (hash(i + 3) - 0.5) * 34
      const py = y + 6 + t * 22
      ctx.fillStyle = `rgba(190,214,255,${(1 - t) * 0.24})`
      ctx.beginPath()
      ctx.ellipse(px, py, 16 + t * 10, 5 + t * 4, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  private drawTerrain(): void {
    if (!this.landPath || !this.level || !this.terrain) return
    const ctx = this.ctx

    const g = ctx.createLinearGradient(0, 180, 0, H)
    g.addColorStop(0, '#8b7b64')
    g.addColorStop(0.35, '#7a6649')
    g.addColorStop(1, '#4f4130')
    ctx.fillStyle = g
    ctx.fill(this.landPath)

    // 每 20px 一列的地表色带
    const sim = this.sim
    for (let i = 0; i < MAP.cols; i++) {
      const x = i * MAP.cell
      if (x < this.level.coast - 10) continue
      if (this.level.rightSea !== undefined && x > this.level.rightSea) break
      const surf = this.terrain.surfaceYAt(x + 10)
      const elev = this.terrain.elevationAt(x + 10)
      const moisture = sim ? sim.moisture[i] : this.level.initial.moisture
      const warmth = sim ? sim.warmth[i] : this.level.initial.warmth
      const key = climateState(moisture, warmth, elev)
      let color: string = CLIMATE_STATES[key].color
      if (elev > 118 && key !== 'snow') color = PALETTE.rock
      const shade = ctx.createLinearGradient(0, surf - 10, 0, surf + 16)
      shade.addColorStop(0, color)
      shade.addColorStop(1, 'rgba(60,48,34,0.0)')
      ctx.fillStyle = shade
      ctx.fillRect(x + 1, surf - 10, MAP.cell - 2, 26)
    }

    // 山顶雪线
    if (sim) {
      for (let i = 0; i < MAP.cols; i++) {
        const x = i * MAP.cell + 10
        if (x < this.level.coast || (this.level.rightSea !== undefined && x > this.level.rightSea)) continue
        const elev = this.terrain.elevationAt(x)
        const warmth = sim.warmth[i]
        if (elev > 150 && warmth < 0.34) {
          const surf = this.terrain.surfaceYAt(x)
          ctx.beginPath()
          ctx.moveTo(x - 12, surf + 4)
          ctx.lineTo(x - 3, surf - 14)
          ctx.lineTo(x + 4, surf - 3)
          ctx.lineTo(x + 11, surf - 16)
          ctx.lineTo(x + 13, surf + 4)
          ctx.closePath()
          ctx.fillStyle = 'rgba(238,244,245,0.9)'
          ctx.fill()
        }
      }
    }

    // 山体岩纹
    ctx.save()
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'
    ctx.lineWidth = 1
    for (let i = 0; i < 30; i++) {
      const x = this.level.coast + hash(i * 3.3) * ((this.level.rightSea ?? W) - this.level.coast)
      const surf = this.terrain.surfaceYAt(x)
      if (this.terrain.elevationAt(x) < 80) continue
      const y = surf + 18 + hash(i * 7.7) * 80
      ctx.beginPath()
      ctx.moveTo(x - 14, y)
      ctx.lineTo(x + 14, y + 5)
      ctx.stroke()
    }
    ctx.restore()

    this.drawVegetation()
  }

  private drawVegetation(): void {
    if (!this.sim || !this.level || !this.terrain) return
    const ctx = this.ctx
    for (let i = 0; i < MAP.cols; i++) {
      const x = i * MAP.cell + 10
      if (x < this.level.coast + 12) continue
      if (this.level.rightSea !== undefined && x > this.level.rightSea - 12) continue
      const surf = this.terrain.surfaceYAt(x) + 1
      const elev = this.terrain.elevationAt(x)
      const m = this.sim.moisture[i]
      const w = this.sim.warmth[i]
      const key = climateState(m, w, elev)
      const h1 = hash(i * 11.1)
      const h2 = hash(i * 5.9 + 2)
      if (key === 'forest') {
        const n = 1 + Math.floor(h1 * 2)
        for (let k = 0; k < n; k++) {
          const px = x - 6 + k * 10 + h2 * 6
          const hh = 14 + h1 * 12
          ctx.strokeStyle = '#3b2f24'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(px, surf)
          ctx.lineTo(px, surf - hh * 0.45)
          ctx.stroke()
          ctx.fillStyle = k % 2 ? '#2f7a55' : '#398a5e'
          ctx.beginPath()
          ctx.arc(px, surf - hh * 0.55, 6 + h2 * 3, 0, Math.PI * 2)
          ctx.fill()
        }
      } else if (key === 'savanna' || key === 'swamp') {
        ctx.strokeStyle = key === 'swamp' ? '#4a6a43' : '#7d8f46'
        ctx.lineWidth = 1.6
        for (let k = 0; k < 3; k++) {
          const px = x - 7 + k * 6 + h1 * 4
          ctx.beginPath()
          ctx.moveTo(px, surf)
          ctx.lineTo(px + (h2 - 0.5) * 4, surf - 8 - h1 * 7)
          ctx.stroke()
        }
        if (key === 'savanna' && h1 > 0.4) {
          ctx.fillStyle = '#6b8a3f'
          ctx.beginPath()
          ctx.arc(x + 5, surf - 13, 6, Math.PI, 0)
          ctx.fill()
          ctx.strokeStyle = '#5a442f'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(x + 5, surf)
          ctx.lineTo(x + 5, surf - 9)
          ctx.stroke()
        }
      } else if (key === 'steppe') {
        ctx.strokeStyle = 'rgba(120,140,66,0.75)'
        ctx.lineWidth = 1.4
        for (let k = 0; k < 4; k++) {
          const px = x - 8 + k * 5 + h2 * 3
          ctx.beginPath()
          ctx.moveTo(px, surf)
          ctx.lineTo(px + 1, surf - 5 - h1 * 5)
          ctx.stroke()
        }
      } else if (key === 'desert') {
        ctx.fillStyle = 'rgba(180,140,80,0.5)'
        ctx.beginPath()
        ctx.ellipse(x + 4, surf + 2, 9, 2.2, 0, 0, Math.PI * 2)
        ctx.fill()
        if (h2 > 0.72) {
          ctx.strokeStyle = '#8b7a4a'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(x + 2, surf)
          ctx.lineTo(x + 2, surf - 14)
          ctx.moveTo(x - 3, surf - 8)
          ctx.lineTo(x + 2, surf - 11)
          ctx.lineTo(x + 7, surf - 8)
          ctx.stroke()
        }
      } else if (key === 'snow') {
        ctx.fillStyle = 'rgba(255,255,255,0.65)'
        ctx.beginPath()
        ctx.ellipse(x, surf - 2, 8, 3, 0, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  private drawWindPreview(): void {
    if (!this.preview || !this.sim) return
    const ctx = this.ctx
    ctx.save()
    ctx.strokeStyle = 'rgba(63,92,96,0.26)'
    ctx.lineWidth = 1.2
    for (let y = 70; y < SEA - 20; y += 96) {
      for (let x = 50; x < W; x += 128) {
        const w = this.sim.windAt(x, y)
        const sp = Math.hypot(w.vx, w.vy)
        if (sp < 8) continue
        const nx = w.vx / sp
        const ny = w.vy / sp
        const len = 10 + Math.min(16, sp * 0.12)
        const ex = x + nx * len
        const ey = y + ny * len
        ctx.beginPath()
        ctx.moveTo(x - nx * len, y - ny * len)
        ctx.lineTo(ex, ey)
        ctx.stroke()
        ctx.beginPath()
        ctx.moveTo(ex, ey)
        ctx.lineTo(ex - nx * 5 - ny * 3, ey - ny * 5 + nx * 3)
        ctx.lineTo(ex - nx * 5 + ny * 3, ey - ny * 5 - nx * 3)
        ctx.closePath()
        ctx.fillStyle = 'rgba(63,92,96,0.2)'
        ctx.fill()
      }
    }
    ctx.restore()
  }

  private zoneValue(zone: ClimateZone): number {
    const r = this.zoneResults?.find((z) => z.zone.id === zone.id)
    const sim = this.sim
    if (!r && !sim) return 0
    const moisture = r?.moisture ?? 0
    const warmth = r?.warmth ?? 0
    if (zone.want === 'wet') return clamp(moisture, 0, 1)
    if (zone.want === 'dry') return clamp(1 - moisture, 0, 1)
    if (zone.want === 'warm') return clamp(warmth, 0, 1)
    return clamp(1 - warmth, 0, 1)
  }

  private drawZones(): void {
    if (!this.level || !this.terrain) return
    const ctx = this.ctx
    for (const zone of this.level.zones) {
      const c = WANT_COLORS[zone.want]
      const pts = zoneBandPath(zone, (x) => this.terrain!.surfaceYAt(x), 80)
      if (pts.length < 2) continue
      // 底色
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].yTop)
      for (const p of pts) ctx.lineTo(p.x, p.yTop)
      for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i].x, pts[i].yBottom)
      ctx.closePath()
      ctx.fillStyle = c.soft
      ctx.fill()

      // 已完成的气候值
      const val = this.zoneValue(zone)
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].yTop)
      for (const p of pts) ctx.lineTo(p.x, p.yTop)
      for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i].x, pts[i].yBottom)
      ctx.closePath()
      ctx.clip()
      const bottom = Math.max(...pts.map((p) => p.yBottom))
      ctx.fillStyle = c.main
      ctx.globalAlpha = 0.2 + val * 0.25
      ctx.fillRect(zone.x, bottom - 80 * val, zone.w, 80 * val)
      ctx.restore()

      // 顶线
      ctx.beginPath()
      ctx.moveTo(pts[0].x, pts[0].yTop)
      for (const p of pts) ctx.lineTo(p.x, p.yTop)
      ctx.setLineDash([7, 6])
      ctx.strokeStyle = c.main
      ctx.lineWidth = 1.3
      ctx.globalAlpha = 0.7
      ctx.stroke()
      ctx.setLineDash([])
      ctx.globalAlpha = 1

      // 标签
      const cx = zone.x + zone.w / 2
      const top = this.terrain.surfaceYAt(cx) - 86
      const label = `${c.icon} ${zone.label} · ${Math.round(val * 100)}%`
      ctx.font = '600 13px "Noto Sans SC", "Microsoft YaHei", sans-serif'
      const tw = ctx.measureText(label).width
      const pw = tw + 22
      roundRect(ctx, cx - pw / 2, top - 24, pw, 22, 11)
      ctx.fillStyle = 'rgba(255,252,244,0.92)'
      ctx.fill()
      ctx.strokeStyle = c.main
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.fillStyle = '#2b251e'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(label, cx, top - 12)
    }
  }

  private drawProps(): void {
    for (const p of this.props) this.drawProp(p, 1)
  }

  private drawProp(p: PlacedProp, alpha: number, ghost = false): void {
    const ctx = this.ctx
    const spec = PROPS[p.kind]
    ctx.save()
    ctx.globalAlpha = alpha
    if (ghost) ctx.globalAlpha = alpha * 0.75

    if (p.kind === 'warm' || p.kind === 'cold') {
      const color = p.kind === 'warm' ? PALETTE.warm : PALETTE.cold
      const glow = ctx.createRadialGradient(p.x, p.y - 4, 3, p.x, p.y - 4, 46)
      glow.addColorStop(0, p.kind === 'warm' ? 'rgba(255,112,72,0.5)' : 'rgba(63,126,232,0.45)')
      glow.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = glow
      ctx.fillRect(p.x - 48, p.y - 52, 96, 60)

      // 浮标
      ctx.beginPath()
      ctx.ellipse(p.x, p.y + 2, 25, 7, 0, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255,255,255,0.75)'
      ctx.fill()
      ctx.strokeStyle = color
      ctx.lineWidth = 2.5
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(p.x, p.y - 9, 12, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.fillStyle = '#fffaf2'
      ctx.font = '700 11px "Noto Sans SC", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(p.kind === 'warm' ? '暖' : '寒', p.x, p.y - 9)

      if (p.kind === 'warm') {
        ctx.strokeStyle = 'rgba(255,112,72,0.85)'
        ctx.lineWidth = 2
        for (let k = 0; k < 2; k++) {
          const yy = p.y - 24 - k * 7
          ctx.beginPath()
          ctx.moveTo(p.x - 5, yy + 4)
          ctx.lineTo(p.x, yy)
          ctx.lineTo(p.x + 5, yy + 4)
          ctx.stroke()
        }
      } else {
        ctx.strokeStyle = 'rgba(63,126,232,0.85)'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(p.x - 16, p.y - 22)
        ctx.lineTo(p.x + 16, p.y - 22)
        ctx.stroke()
        for (let k = 0; k < 2; k++) {
          const yy = p.y - 16 + k * 6
          ctx.beginPath()
          ctx.moveTo(p.x - 5, yy)
          ctx.lineTo(p.x, yy + 4)
          ctx.lineTo(p.x + 5, yy)
          ctx.stroke()
        }
      }
    } else if (p.kind === 'wind') {
      const dir = [Math.cos(p.dir * Math.PI / 4), Math.sin(p.dir * Math.PI / 4)]
      // 机架
      ctx.strokeStyle = '#6f5a3f'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.moveTo(p.x, p.y + 20)
      ctx.lineTo(p.x, p.y - 6)
      ctx.moveTo(p.x - 9, p.y + 20)
      ctx.lineTo(p.x, p.y + 2)
      ctx.lineTo(p.x + 9, p.y + 20)
      ctx.stroke()
      // 风扇
      ctx.beginPath()
      ctx.arc(p.x, p.y - 10, 11, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255,243,212,0.85)'
      ctx.fill()
      ctx.strokeStyle = '#c98b2e'
      ctx.lineWidth = 1.8
      ctx.stroke()
      ctx.save()
      ctx.translate(p.x, p.y - 10)
      ctx.rotate(this.time * (1.2 + p.power * 0.6))
      ctx.fillStyle = '#c98b2e'
      for (let k = 0; k < 3; k++) {
        ctx.rotate((Math.PI * 2) / 3)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.quadraticCurveTo(7, -3, 9, -8)
        ctx.quadraticCurveTo(3, -8, 0, 0)
        ctx.fill()
      }
      ctx.restore()
      // 朝向箭头
      ctx.strokeStyle = 'rgba(201,139,46,0.95)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(p.x + dir[0] * 18, p.y - 10 + dir[1] * 18)
      ctx.lineTo(p.x + dir[0] * 30, p.y - 10 + dir[1] * 30)
      ctx.stroke()
      const ax = p.x + dir[0] * 30
      const ay = p.y - 10 + dir[1] * 30
      ctx.beginPath()
      ctx.moveTo(ax, ay)
      ctx.lineTo(ax - dir[0] * 6 + dir[1] * 4, ay - dir[1] * 6 - dir[0] * 4)
      ctx.lineTo(ax - dir[0] * 6 - dir[1] * 4, ay - dir[1] * 6 + dir[0] * 4)
      ctx.closePath()
      ctx.fillStyle = '#c98b2e'
      ctx.fill()
    } else {
      // 地形微调器
      const raise = p.mode === 0
      const color = raise ? '#9b8570' : '#6f7d8a'
      ctx.beginPath()
      ctx.ellipse(p.x, p.y, 14, 4, 0, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(36,31,26,0.25)'
      ctx.fill()
      ctx.beginPath()
      ctx.arc(p.x, p.y - 7, 8, 0, Math.PI * 2)
      ctx.fillStyle = color
      ctx.fill()
      ctx.strokeStyle = '#fff4df'
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.strokeStyle = color
      ctx.lineWidth = 2.5
      const s = raise ? -1 : 1
      ctx.beginPath()
      ctx.moveTo(p.x, p.y - 22)
      ctx.lineTo(p.x, p.y - 34)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(p.x - 5, p.y - 28 + s * 2)
      ctx.lineTo(p.x, p.y - 35 + s * 2)
      ctx.lineTo(p.x + 5, p.y - 28 + s * 2)
      ctx.stroke()
    }

    if (ghost) {
      ctx.setLineDash([4, 4])
      ctx.strokeStyle = ghost === true ? 'rgba(36,31,26,0.5)' : 'rgba(36,31,26,0.5)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(p.x, p.y, (PROPS[p.kind].radius + 10) * 1.6, 0, Math.PI * 2)
      ctx.stroke()
    }
    void spec
    ctx.restore()
  }

  private drawClouds(): void {
    if (!this.sim) return
    const ctx = this.ctx
    const view = this.sim.view()
    ctx.save()
    for (let j = 1; j < MAP.rows - 1; j++) {
      for (let i = 1; i < MAP.cols - 1; i++) {
        const k = j * MAP.cols + i
        if (this.sim.solid[k]) continue
        const c = view.cloud[k]
        if (c < 0.04) continue
        const thick = Math.min(1, c / 5.5)
        const x = i * MAP.cell + MAP.cell / 2 + (hash(k) - 0.5) * 12
        const y = j * MAP.cell + MAP.cell / 2 + (hash(k + 9.3) - 0.5) * 9
        const w = 26 + thick * 28 + hash(k + 3.1) * 10
        const h = w * 0.48
        // 云底阴影：在奶油色天空上压出体积
        ctx.fillStyle = `rgba(104,128,136,${0.07 + thick * 0.12})`
        ctx.beginPath()
        ctx.ellipse(x + 2, y + h * 0.55, w * 0.96, h * 0.55, 0, 0, Math.PI * 2)
        ctx.fill()
        // 主体
        ctx.fillStyle = `rgba(255,254,248,${0.3 + thick * 0.24})`
        ctx.beginPath()
        ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
        ctx.fill()
        // 顶部小团，打破横向条带
        ctx.beginPath()
        ctx.ellipse(x - w * 0.28, y - h * 0.35, w * 0.46, h * 0.6, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.beginPath()
        ctx.ellipse(x + w * 0.22, y - h * 0.22, w * 0.4, h * 0.52, 0, 0, Math.PI * 2)
        ctx.fill()
        // 受光顶面
        ctx.fillStyle = `rgba(255,255,255,${0.18 + thick * 0.24})`
        ctx.beginPath()
        ctx.ellipse(x - w * 0.12, y - h * 0.42, w * 0.42, h * 0.3, 0, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.restore()
  }

  private drawRain(): void {
    if (!this.sim) return
    const ctx = this.ctx
    const view = this.sim.view()
    ctx.save()
    ctx.strokeStyle = 'rgba(150,190,205,0.55)'
    ctx.lineWidth = 1.2
    for (let i = 1; i < MAP.cols - 1; i++) {
      const rate = view.rainNow[i]
      if (rate < 0.06) continue
      let cloudBase = -1
      for (let j = 1; j < MAP.rows - 1; j++) {
        const k = j * MAP.cols + i
        if (!this.sim.solid[k] && view.cloud[k] > 0.05) {
          cloudBase = j * MAP.cell
          break
        }
      }
      if (cloudBase < 0) continue
      const surf = this.sim.surfaceY[i]
      const count = Math.min(5, 1 + Math.floor(rate * 6))
      const x0 = i * MAP.cell + MAP.cell / 2
      for (let k = 0; k < count; k++) {
        const phase = hash(i * 13 + k * 7) * 20
        const yy = cloudBase + ((this.time * 40 + phase) % Math.max(1, surf - cloudBase))
        ctx.globalAlpha = 0.25 + Math.min(0.4, rate * 0.3)
        ctx.beginPath()
        ctx.moveTo(x0 - k * 3 + 4, yy)
        ctx.lineTo(x0 - k * 3 + 7, Math.min(surf, yy + 12))
        ctx.stroke()
      }
    }
    ctx.restore()
  }

  private drawGhost(): void {
    if (!this.ghost || !this.ghost.valid) return
    this.drawProp(
      {
        id: -1,
        kind: this.ghost.kind,
        x: this.ghost.x,
        y: this.ghost.y,
        dir: this.ghost.dir,
        power: this.ghost.power,
        mode: this.ghost.mode,
      },
      0.7,
      true,
    )
  }

  snapshot(): string {
    return this.canvas.toDataURL('image/jpeg', 0.82)
  }
}

/** 关卡卡片里的小剖面图 */
export function drawMiniMap(canvas: HTMLCanvasElement, level: LevelDef): void {
  const c = canvas.getContext('2d')!
  const w = canvas.width
  const h = canvas.height
  c.clearRect(0, 0, w, h)
  c.fillStyle = '#f3efe3'
  c.fillRect(0, 0, w, h)
  const seaY = h * 0.66
  c.fillStyle = '#1d7180'
  c.fillRect(0, seaY, w, h - seaY)

  const terrain = buildTerrainLite(level)
  const sx = w / W
  const path = new Path2D()
  path.moveTo(level.coast * sx, seaY)
  for (let x = level.coast; x <= (level.rightSea ?? W); x += 8) {
    path.lineTo(x * sx, (terrain(x) - SEA) * (h / H) + seaY)
  }
  path.lineTo((level.rightSea ?? W) * sx, seaY)
  path.lineTo((level.rightSea ?? W) * sx, h)
  path.lineTo(level.coast * sx, h)
  path.closePath()
  c.fillStyle = '#8b7758'
  c.fill(path)

  for (const zone of level.zones) {
    const color = WANT_COLORS[zone.want].main
    c.fillStyle = color
    c.globalAlpha = 0.5
    const zx = zone.x * sx
    const zw = zone.w * sx
    const cx = (zone.x + zone.w / 2) * sx
    const topY = (terrain(zone.x + zone.w / 2) - SEA) * (h / H) + seaY - h * 0.22
    c.fillRect(zx, topY, zw, h * 0.22)
    c.globalAlpha = 1
    void cx
  }

  c.fillStyle = '#fffaf0'
  c.font = `700 ${Math.round(h * 0.14)}px "Noto Sans SC", sans-serif`
  c.textAlign = 'left'
  c.fillText(String(level.id).padStart(2, '0'), 6, h * 0.18)
}

function buildTerrainLite(level: LevelDef): (x: number) => number {
  const surface = (x: number): number => {
    if (x < level.coast || (level.rightSea !== undefined && x > level.rightSea)) return SEA
    let h = level.terrain[level.terrain.length - 1]?.h ?? 0
    for (let i = 0; i < level.terrain.length - 1; i++) {
      const a = level.terrain[i]
      const b = level.terrain[i + 1]
      if (x >= a.x && x <= b.x) {
        const t = (x - a.x) / Math.max(1, b.x - a.x)
        const s = t * t * (3 - 2 * t)
        h = a.h + (b.h - a.h) * s
        break
      }
      if (x < a.x) {
        h = a.h
        break
      }
    }
    return SEA - h
  }
  return surface
}
