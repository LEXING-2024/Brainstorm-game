/**
 * 物品矢量美术：全部用 Canvas 现场绘制，无外部素材。
 * 坐标约定：以质心为原点、单位为米、y 轴向下（和 Canvas 一致）。
 */
import type { ItemId } from './types'
import { drawExtraItem } from './art-extra'

const INK = '#241f1a'

interface ArtOptions {
  alpha?: number
  outline?: boolean
  highlight?: boolean
}

function rr(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + w - radius, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius)
  ctx.lineTo(x + w, y + h - radius)
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h)
  ctx.lineTo(x + radius, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

function line(ctx: CanvasRenderingContext2D, width: number, color = INK): void {
  ctx.lineWidth = width
  ctx.strokeStyle = color
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
}

export function drawItemArt(
  ctx: CanvasRenderingContext2D,
  id: ItemId,
  opts: ArtOptions = {},
): void {
  const { alpha = 1, outline = true, highlight = true } = opts
  ctx.save()
  ctx.globalAlpha = alpha
  switch (id) {
    case 'wheel':
      drawWheel(ctx, outline, highlight)
      break
    case 'box':
      drawBox(ctx, outline, highlight)
      break
    case 'banana':
      drawBanana(ctx, outline)
      break
    case 'ball':
      drawBall(ctx, outline, highlight)
      break
    case 'slipper':
      drawSlipper(ctx, outline)
      break
    case 'bottle':
      drawBottle(ctx, outline)
      break
    case 'book':
      drawBook(ctx, outline)
      break
    default:
      drawExtraItem(ctx, id)
      break
  }
  ctx.restore()
}

function drawWheel(ctx: CanvasRenderingContext2D, outline: boolean, highlight: boolean): void {
  const r = 0.17
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fillStyle = '#343b44'
  ctx.fill()

  // 胎纹
  ctx.save()
  line(ctx, 0.012, '#20262c')
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * (r - 0.012), Math.sin(a) * (r - 0.012))
    ctx.lineTo(Math.cos(a) * (r - 0.038), Math.sin(a) * (r - 0.038))
    ctx.stroke()
  }
  ctx.restore()

  ctx.beginPath()
  ctx.arc(0, 0, 0.112, 0, Math.PI * 2)
  ctx.fillStyle = '#c9d2dd'
  ctx.fill()
  if (outline) {
    line(ctx, 0.014)
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(0, 0, 0.112, 0, Math.PI * 2)
    ctx.stroke()
  }

  // 辐条
  line(ctx, 0.013, '#7b8794')
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * 0.035, Math.sin(a) * 0.035)
    ctx.lineTo(Math.cos(a) * 0.1, Math.sin(a) * 0.1)
    ctx.stroke()
  }

  ctx.beginPath()
  ctx.arc(0, 0, 0.042, 0, Math.PI * 2)
  ctx.fillStyle = '#f6bf4f'
  ctx.fill()
  if (outline) {
    line(ctx, 0.01)
    ctx.stroke()
  }

  if (highlight) {
    ctx.beginPath()
    ctx.arc(-0.05, -0.055, 0.06, Math.PI * 0.95, Math.PI * 1.45)
    ctx.strokeStyle = 'rgba(255,255,255,0.35)'
    ctx.lineWidth = 0.018
    ctx.stroke()
  }
}

function drawBox(ctx: CanvasRenderingContext2D, outline: boolean, highlight: boolean): void {
  const h = 0.17
  rr(ctx, -h, -h, h * 2, h * 2, 0.028)
  ctx.fillStyle = '#d8a86b'
  ctx.fill()
  if (outline) {
    line(ctx, 0.013)
    ctx.stroke()
  }
  // 胶带
  ctx.fillStyle = 'rgba(245, 222, 179, 0.85)'
  ctx.fillRect(-0.028, -h + 0.006, 0.056, h * 2 - 0.012)
  ctx.strokeStyle = 'rgba(120, 88, 52, 0.35)'
  ctx.lineWidth = 0.006
  ctx.beginPath()
  ctx.moveTo(-0.028, -h + 0.008)
  ctx.lineTo(-0.028, h - 0.008)
  ctx.moveTo(0.028, -h + 0.008)
  ctx.lineTo(0.028, h - 0.008)
  ctx.stroke()
  // 折痕
  line(ctx, 0.008, 'rgba(110,78,44,0.5)')
  ctx.beginPath()
  ctx.moveTo(-h + 0.012, -h + 0.06)
  ctx.lineTo(h - 0.012, -h + 0.06)
  ctx.stroke()
  // 小标签
  ctx.fillStyle = '#f1e2c6'
  ctx.fillRect(h - 0.075, h - 0.07, 0.055, 0.038)
  ctx.strokeStyle = 'rgba(90,63,36,0.5)'
  ctx.lineWidth = 0.006
  ctx.strokeRect(h - 0.075, h - 0.07, 0.055, 0.038)
  if (highlight) {
    ctx.fillStyle = 'rgba(255,255,255,0.18)'
    ctx.fillRect(-h + 0.02, -h + 0.02, h * 2 - 0.04, 0.05)
  }
}

function drawBanana(ctx: CanvasRenderingContext2D, outline: boolean): void {
  ctx.beginPath()
  ctx.moveTo(-0.245, 0.075)
  ctx.quadraticCurveTo(0, -0.175, 0.245, 0.075)
  ctx.quadraticCurveTo(0, -0.02, -0.245, 0.075)
  ctx.closePath()
  ctx.fillStyle = '#ffd447'
  ctx.fill()
  if (outline) {
    line(ctx, 0.012)
    ctx.stroke()
  }
  // 高光
  ctx.beginPath()
  ctx.moveTo(-0.17, 0.03)
  ctx.quadraticCurveTo(0, -0.115, 0.17, 0.03)
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'
  ctx.lineWidth = 0.016
  ctx.stroke()
  // 两端褐色
  ctx.fillStyle = '#8c6239'
  ctx.beginPath()
  ctx.arc(-0.243, 0.072, 0.022, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(0.243, 0.072, 0.022, 0, Math.PI * 2)
  ctx.fill()
  // 斑点
  ctx.fillStyle = 'rgba(160,110,50,0.35)'
  ;[
    [-0.02, -0.03],
    [0.06, -0.015],
    [-0.09, 0.0],
  ].forEach(([x, y]) => {
    ctx.beginPath()
    ctx.ellipse(x, y, 0.012, 0.007, 0.4, 0, Math.PI * 2)
    ctx.fill()
  })
}

function drawBall(ctx: CanvasRenderingContext2D, outline: boolean, highlight: boolean): void {
  const r = 0.15
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  const grad = ctx.createRadialGradient(-0.05, -0.06, 0.02, 0, 0, r)
  grad.addColorStop(0, '#ff8a7a')
  grad.addColorStop(0.6, '#ef5b5b')
  grad.addColorStop(1, '#c73e46')
  ctx.fillStyle = grad
  ctx.fill()
  if (outline) {
    line(ctx, 0.013)
    ctx.stroke()
  }
  // 球缝
  ctx.beginPath()
  ctx.arc(-0.02, 0.02, 0.19, Math.PI * 1.1, Math.PI * 1.55)
  ctx.strokeStyle = 'rgba(120, 30, 40, 0.55)'
  ctx.lineWidth = 0.012
  ctx.stroke()
  if (highlight) {
    ctx.beginPath()
    ctx.ellipse(-0.055, -0.06, 0.045, 0.03, -0.5, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(255,255,255,0.5)'
    ctx.fill()
  }
}

function drawSlipper(ctx: CanvasRenderingContext2D, outline: boolean): void {
  rr(ctx, -0.2, -0.082, 0.4, 0.164, 0.078)
  ctx.fillStyle = '#4f7cff'
  ctx.fill()
  if (outline) {
    line(ctx, 0.012)
    ctx.stroke()
  }
  // 鞋底
  ctx.save()
  rr(ctx, -0.196, 0.032, 0.392, 0.05, 0.024)
  ctx.fillStyle = '#243b78'
  ctx.fill()
  ctx.restore()
  // 鞋面绑带
  ctx.beginPath()
  ctx.moveTo(-0.05, -0.082)
  ctx.quadraticCurveTo(0.015, -0.13, 0.075, -0.082)
  ctx.lineTo(0.06, 0.02)
  ctx.quadraticCurveTo(0.0, -0.03, -0.06, 0.02)
  ctx.closePath()
  ctx.fillStyle = '#7ea7ff'
  ctx.fill()
  line(ctx, 0.009)
  ctx.stroke()
  // 脚趾亮面
  ctx.beginPath()
  ctx.ellipse(0.1, -0.005, 0.07, 0.045, -0.1, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,255,255,0.12)'
  ctx.fill()
}

function drawBottle(ctx: CanvasRenderingContext2D, outline: boolean): void {
  // 瓶身
  rr(ctx, -0.165, -0.066, 0.25, 0.132, 0.05)
  ctx.fillStyle = 'rgba(147, 214, 205, 0.9)'
  ctx.fill()
  line(ctx, 0.011)
  ctx.stroke()
  // 水
  ctx.save()
  rr(ctx, -0.16, 0.002, 0.24, 0.06, 0.03)
  ctx.fillStyle = 'rgba(64, 160, 148, 0.85)'
  ctx.fill()
  ctx.restore()
  // 瓶颈
  rr(ctx, 0.08, -0.032, 0.085, 0.064, 0.02)
  ctx.fillStyle = 'rgba(147, 214, 205, 0.95)'
  ctx.fill()
  line(ctx, 0.011)
  ctx.stroke()
  // 瓶盖
  rr(ctx, 0.16, -0.038, 0.03, 0.076, 0.012)
  ctx.fillStyle = '#f1f1f1'
  ctx.fill()
  line(ctx, 0.009)
  ctx.stroke()
  // 标签
  ctx.fillStyle = '#fff6d8'
  ctx.fillRect(-0.1, -0.045, 0.09, 0.09)
  ctx.strokeStyle = 'rgba(60, 80, 80, 0.35)'
  ctx.lineWidth = 0.006
  ctx.strokeRect(-0.1, -0.045, 0.09, 0.09)
  ctx.fillStyle = 'rgba(60,80,80,0.45)'
  ctx.fillRect(-0.09, -0.03, 0.07, 0.012)
  ctx.fillRect(-0.09, -0.006, 0.05, 0.008)
}

function drawBook(ctx: CanvasRenderingContext2D, outline: boolean): void {
  rr(ctx, -0.17, -0.048, 0.34, 0.083, 0.012)
  ctx.fillStyle = '#e76f51'
  ctx.fill()
  line(ctx, 0.011)
  ctx.stroke()
  // 书页
  ctx.fillStyle = '#fff8e7'
  ctx.fillRect(-0.155, -0.038, 0.315, 0.06)
  // 封面
  ctx.fillStyle = '#e76f51'
  ctx.fillRect(-0.17, -0.048, 0.335, 0.05)
  // 书脊
  ctx.fillStyle = '#b8492e'
  ctx.fillRect(-0.17, -0.048, 0.025, 0.083)
  // 封面字
  ctx.fillStyle = 'rgba(255, 246, 226, 0.85)'
  ctx.fillRect(-0.11, -0.032, 0.12, 0.012)
  ctx.fillRect(-0.11, -0.012, 0.08, 0.009)
  line(ctx, 0.008)
  ctx.strokeRect(-0.17, -0.048, 0.34, 0.083)
}
