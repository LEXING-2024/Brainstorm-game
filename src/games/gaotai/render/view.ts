/** Canvas 2D 小工具：字体、圆角矩形、药丸标签（供 HUD 与缩略图复用）。 */

export const FONT = '"Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export function roundRectPath(ctx: CanvasRenderingContext2D, r: Rect, radius = 0): void {
  const rad = Math.min(radius, r.w / 2, r.h / 2)
  ctx.beginPath()
  ctx.moveTo(r.x + rad, r.y)
  ctx.lineTo(r.x + r.w - rad, r.y)
  ctx.quadraticCurveTo(r.x + r.w, r.y, r.x + r.w, r.y + rad)
  ctx.lineTo(r.x + r.w, r.y + r.h - rad)
  ctx.quadraticCurveTo(r.x + r.w, r.y + r.h, r.x + r.w - rad, r.y + r.h)
  ctx.lineTo(r.x + rad, r.y + r.h)
  ctx.quadraticCurveTo(r.x, r.y + r.h, r.x, r.y + r.h - rad)
  ctx.lineTo(r.x, r.y + rad)
  ctx.quadraticCurveTo(r.x, r.y, r.x + rad, r.y)
  ctx.closePath()
}

export function pill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  stroke = 'rgba(36,31,26,0.12)',
): void {
  roundRectPath(ctx, { x, y, w, h }, h / 2)
  ctx.fillStyle = fill
  ctx.fill()
  if (stroke !== 'none') {
    ctx.strokeStyle = stroke
    ctx.lineWidth = 1
    ctx.stroke()
  }
}
