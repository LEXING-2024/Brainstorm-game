/**
 * 道具图形：游戏场景、卡槽缩略图、结算小图共用一套。
 * 全部是 Canvas 路径，不依赖图片素材。
 */
import type { PropKind } from '../config'

const INK = '#241f1a'
const PAPER = '#fffaf0'
const WOOD = '#c99a63'
const WOOD_DARK = '#a9763f'

export interface PropDrawOptions {
  vertical?: boolean
  scale?: number
  accent?: string
  alpha?: number
}

export function drawProp(ctx: CanvasRenderingContext2D, kind: PropKind, x: number, y: number, opts: PropDrawOptions = {}): void {
  const { vertical = false, scale = 1, accent = '#ff5c39', alpha = 1 } = opts
  ctx.save()
  ctx.translate(x, y)
  ctx.globalAlpha *= alpha
  ctx.scale(scale, scale)
  if (kind === 'board' && vertical) ctx.rotate(Math.PI / 2)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  if (kind === 'source') {
    // 小机器：底座 + 出烟口 + 余烬
    ctx.fillStyle = '#3a342c'
    ctx.strokeStyle = INK
    ctx.lineWidth = 2.5
    roundRect(ctx, -14, -10, 28, 20, 5)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#575047'
    roundRect(ctx, -10, -6, 20, 5, 2)
    ctx.fill()
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = 'rgba(255,250,240,0.55)'
      ctx.fillRect(-8 + i * 6, 3, 3, 4)
    }
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.arc(10, -7, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(36,31,26,0.55)'
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(10, -7, 6.5, 0, Math.PI * 2)
    ctx.stroke()
  } else if (kind === 'fan') {
    ctx.fillStyle = '#efe6d6'
    ctx.strokeStyle = INK
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(0, 0, 20, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    ctx.strokeStyle = accent
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(0, 0, 16.5, 0, Math.PI * 2)
    ctx.stroke()
    for (let i = 0; i < 3; i++) {
      ctx.save()
      ctx.rotate((i * Math.PI * 2) / 3)
      ctx.fillStyle = 'rgba(36,31,26,0.72)'
      ctx.beginPath()
      ctx.ellipse(8, 0, 9, 4.2, 0.35, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = INK
    ctx.lineWidth = 1.5
    ctx.stroke()
  } else if (kind === 'board') {
    ctx.fillStyle = WOOD
    ctx.strokeStyle = INK
    ctx.lineWidth = 2
    roundRect(ctx, -50, -7, 100, 14, 3)
    ctx.fill()
    ctx.stroke()
    ctx.strokeStyle = WOOD_DARK
    ctx.lineWidth = 1
    for (let i = 0; i < 3; i++) {
      ctx.beginPath()
      ctx.moveTo(-42 + i * 30, -3)
      ctx.lineTo(-26 + i * 30, 3)
      ctx.moveTo(-38 + i * 30, 4)
      ctx.lineTo(-20 + i * 30, -2)
      ctx.stroke()
    }
    ctx.fillStyle = '#6f4c2c'
    for (const bx of [-44, 44]) {
      ctx.beginPath()
      ctx.arc(bx, 0, 2.2, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = accent
    ctx.globalAlpha *= 0.9
    ctx.fillRect(-50, 6.5, 100, 2.5)
  } else {
    // 吸风机：方盒子 + 格栅 + 滤芯
    ctx.fillStyle = '#e4ece7'
    ctx.strokeStyle = INK
    ctx.lineWidth = 2.5
    roundRect(ctx, -19, -19, 38, 38, 7)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#c9d8d0'
    roundRect(ctx, -13, -13, 26, 18, 4)
    ctx.fill()
    ctx.strokeStyle = 'rgba(36,31,26,0.45)'
    ctx.lineWidth = 1.4
    for (let i = 0; i < 4; i++) {
      ctx.beginPath()
      ctx.moveTo(-14, -10 + i * 4)
      ctx.lineTo(14, -10 + i * 4)
      ctx.stroke()
    }
    ctx.fillStyle = accent
    roundRect(ctx, -9, 9, 18, 5, 2.5)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,250,240,0.8)'
    ctx.beginPath()
    ctx.arc(12, -12, 2.2, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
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

/** 卡槽图标：把道具缩到 40×40 盒子里 */
export function drawPropIcon(ctx: CanvasRenderingContext2D, kind: PropKind, box: number, accent: string): void {
  const scale =
    kind === 'board' ? Math.min(0.36, (box - 8) / 100) : kind === 'source' ? 0.9 : kind === 'fan' ? 0.92 : 0.9
  const cx = box / 2
  drawProp(ctx, kind, cx, box / 2, { scale, accent })
}

/** 结果页迷你房间里的缩略道具 */
export function drawPropMini(
  ctx: CanvasRenderingContext2D,
  kind: PropKind,
  x: number,
  y: number,
  vertical: boolean,
  accent: string,
): void {
  const scale = kind === 'board' ? 0.32 : 0.34
  drawProp(ctx, kind, x, y, { scale, vertical, accent })
}
