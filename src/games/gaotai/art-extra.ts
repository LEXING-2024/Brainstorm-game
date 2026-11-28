/** 后加物品的矢量画法（回旋镖、易拉罐、骰子、卷纸、马克杯、遥控器、西瓜……面包）。 */
import type { ItemId } from './types'

const INK = '#241f1a'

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

export function drawExtraItem(
  ctx: CanvasRenderingContext2D,
  id: ItemId,
): boolean {
  switch (id) {
    case 'boomerang':
      drawBoomerang(ctx)
      return true
    case 'can':
      drawCan(ctx)
      return true
    case 'dice':
      drawDice(ctx)
      return true
    case 'roll':
      drawRoll(ctx)
      return true
    case 'mug':
      drawMug(ctx)
      return true
    case 'remote':
      drawRemote(ctx)
      return true
    case 'watermelon':
      drawWatermelon(ctx)
      return true
    case 'corn':
      drawCorn(ctx)
      return true
    case 'mouse':
      drawMouse(ctx)
      return true
    case 'thermos':
      drawThermos(ctx)
      return true
    case 'potato':
      drawPotato(ctx)
      return true
    case 'football':
      drawFootball(ctx)
      return true
    case 'bread':
      drawBread(ctx)
      return true
    case 'spring':
      drawSpring(ctx)
      return true
    default:
      return false
  }
}

function drawMug(ctx: CanvasRenderingContext2D): void {
  // 把手
  ctx.beginPath()
  ctx.moveTo(0.07, -0.045)
  ctx.bezierCurveTo(0.15, -0.06, 0.15, 0.06, 0.07, 0.05)
  ctx.lineWidth = 0.024
  ctx.strokeStyle = '#e7e2d6'
  ctx.stroke()
  line(ctx, 0.009)
  ctx.stroke()

  rr(ctx, -0.09, -0.075, 0.17, 0.15, 0.02)
  const grad = ctx.createLinearGradient(-0.09, 0, 0.08, 0)
  grad.addColorStop(0, '#fbf8f2')
  grad.addColorStop(0.6, '#efe9dc')
  grad.addColorStop(1, '#d8d0bf')
  ctx.fillStyle = grad
  ctx.fill()
  line(ctx, 0.01)
  ctx.stroke()

  // 杯口
  rr(ctx, -0.09, -0.075, 0.17, 0.026, 0.012)
  ctx.fillStyle = '#fdfbf6'
  ctx.fill()

  // 咖啡
  rr(ctx, -0.075, -0.058, 0.14, 0.016, 0.008)
  ctx.fillStyle = '#6b4a30'
  ctx.fill()

  // 高光
  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.fillRect(-0.06, -0.03, 0.016, 0.07)
}

function drawRemote(ctx: CanvasRenderingContext2D): void {
  rr(ctx, -0.155, -0.04, 0.31, 0.08, 0.018)
  const grad = ctx.createLinearGradient(0, -0.04, 0, 0.04)
  grad.addColorStop(0, '#4a5058')
  grad.addColorStop(0.5, '#333940')
  grad.addColorStop(1, '#22262b')
  ctx.fillStyle = grad
  ctx.fill()
  line(ctx, 0.01)
  ctx.stroke()

  // 发射头
  rr(ctx, 0.13, -0.016, 0.02, 0.032, 0.008)
  ctx.fillStyle = '#d8493c'
  ctx.fill()

  // 按键
  const btn = ['#d9d4c8', '#d9d4c8', '#c7c1b4']
  btn.forEach((c, i) => {
    rr(ctx, -0.1 + i * 0.05, -0.02, 0.032, 0.032, 0.008)
    ctx.fillStyle = c
    ctx.fill()
    line(ctx, 0.005, 'rgba(0,0,0,0.35)')
    ctx.stroke()
  })
  rr(ctx, 0.02, -0.021, 0.03, 0.042, 0.009)
  ctx.fillStyle = '#e8b94a'
  ctx.fill()
}

function drawWatermelon(ctx: CanvasRenderingContext2D): void {
  const r = 0.19
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  const grad = ctx.createRadialGradient(-0.06, -0.07, 0.02, 0, 0, r)
  grad.addColorStop(0, '#6aa85a')
  grad.addColorStop(0.6, '#3f7d3a')
  grad.addColorStop(1, '#2b5a28')
  ctx.fillStyle = grad
  ctx.fill()
  line(ctx, 0.011)
  ctx.stroke()

  // 瓜纹
  ctx.strokeStyle = '#29502a'
  ctx.lineWidth = 0.012
  for (const k of [-0.1, 0, 0.1]) {
    ctx.beginPath()
    ctx.moveTo(k - 0.02, -r + 0.02)
    ctx.quadraticCurveTo(k + 0.04, 0, k - 0.02, r - 0.02)
    ctx.stroke()
  }

  ctx.beginPath()
  ctx.ellipse(-0.07, -0.08, 0.04, 0.026, -0.6, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.fill()
}

function drawCorn(ctx: CanvasRenderingContext2D): void {
  // 苞叶
  ctx.beginPath()
  ctx.moveTo(-0.09, 0.02)
  ctx.quadraticCurveTo(-0.2, 0.06, -0.21, 0.12)
  ctx.quadraticCurveTo(-0.13, 0.09, -0.06, 0.05)
  ctx.closePath()
  ctx.fillStyle = '#6f9b45'
  ctx.fill()
  line(ctx, 0.008)
  ctx.stroke()

  // 玉米棒
  rr(ctx, -0.19, -0.05, 0.345, 0.1, 0.05)
  const grad = ctx.createLinearGradient(0, -0.05, 0, 0.05)
  grad.addColorStop(0, '#ffd95e')
  grad.addColorStop(0.55, '#f2c744')
  grad.addColorStop(1, '#d8a92c')
  ctx.fillStyle = grad
  ctx.fill()
  line(ctx, 0.01)
  ctx.stroke()

  // 玉米粒
  ctx.fillStyle = 'rgba(214,164,38,0.55)'
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 2; j++) {
      ctx.beginPath()
      ctx.ellipse(-0.15 + i * 0.055, -0.022 + j * 0.044, 0.016, 0.013, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function drawMouse(ctx: CanvasRenderingContext2D): void {
  rr(ctx, -0.05, -0.085, 0.1, 0.17, 0.045)
  const grad = ctx.createLinearGradient(-0.05, 0, 0.05, 0)
  grad.addColorStop(0, '#9aa3b0')
  grad.addColorStop(0.55, '#7c8592')
  grad.addColorStop(1, '#5f6874')
  ctx.fillStyle = grad
  ctx.fill()
  line(ctx, 0.01)
  ctx.stroke()

  // 左右键缝
  ctx.beginPath()
  ctx.moveTo(-0.05, -0.02)
  ctx.quadraticCurveTo(0, 0.012, 0.05, -0.02)
  ctx.strokeStyle = 'rgba(30,34,40,0.55)'
  ctx.lineWidth = 0.007
  ctx.stroke()

  // 滚轮
  rr(ctx, -0.012, -0.055, 0.024, 0.03, 0.008)
  ctx.fillStyle = '#e0b44a'
  ctx.fill()
  line(ctx, 0.005, 'rgba(0,0,0,0.3)')
  ctx.stroke()
}

function drawThermos(ctx: CanvasRenderingContext2D): void {
  rr(ctx, -0.13, -0.052, 0.26, 0.104, 0.05)
  const grad = ctx.createLinearGradient(0, -0.052, 0, 0.052)
  grad.addColorStop(0, '#d98a63')
  grad.addColorStop(0.4, '#bf6d4a')
  grad.addColorStop(1, '#8d4c31')
  ctx.fillStyle = grad
  ctx.fill()
  line(ctx, 0.01)
  ctx.stroke()

  // 杯盖
  rr(ctx, 0.075, -0.052, 0.052, 0.104, 0.02)
  ctx.fillStyle = '#3f4348'
  ctx.fill()
  line(ctx, 0.008, 'rgba(0,0,0,0.4)')
  ctx.stroke()

  // 高光
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  rr(ctx, -0.1, -0.04, 0.016, 0.08, 0.008)
  ctx.fill()
}

function drawPotato(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath()
  ctx.moveTo(-0.15, -0.012)
  ctx.quadraticCurveTo(-0.13, -0.07, -0.04, -0.076)
  ctx.quadraticCurveTo(0.06, -0.08, 0.13, -0.046)
  ctx.quadraticCurveTo(0.17, -0.01, 0.12, 0.056)
  ctx.quadraticCurveTo(0.03, 0.085, -0.06, 0.066)
  ctx.quadraticCurveTo(-0.145, 0.05, -0.15, -0.012)
  ctx.closePath()
  const grad = ctx.createRadialGradient(-0.04, -0.03, 0.02, 0, 0, 0.17)
  grad.addColorStop(0, '#d3a878')
  grad.addColorStop(0.65, '#b58a5c')
  grad.addColorStop(1, '#8d653f')
  ctx.fillStyle = grad
  ctx.fill()
  line(ctx, 0.011)
  ctx.stroke()

  // 芽眼
  ctx.fillStyle = 'rgba(90,60,35,0.55)'
  for (const [x, y] of [[-0.075, -0.02], [-0.01, 0.03], [0.06, -0.01], [0.095, 0.035], [-0.05, 0.045]]) {
    ctx.beginPath()
    ctx.ellipse(x, y, 0.012, 0.008, 0.3, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawFootball(ctx: CanvasRenderingContext2D): void {
  const r = 0.11
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  const grad = ctx.createRadialGradient(-0.035, -0.045, 0.01, 0, 0, r)
  grad.addColorStop(0, '#ffffff')
  grad.addColorStop(0.65, '#f4f2ec')
  grad.addColorStop(1, '#d9d5ca')
  ctx.fillStyle = grad
  ctx.fill()
  line(ctx, 0.009)
  ctx.stroke()

  // 中间一块黑五边形 + 四周几块
  const patch = (cx: number, cy: number, s: number, rot: number) => {
    ctx.beginPath()
    for (let i = 0; i < 5; i++) {
      const a = rot + (i / 5) * Math.PI * 2
      const x = cx + Math.cos(a) * s
      const y = cy + Math.sin(a) * s
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.fillStyle = '#24262a'
    ctx.fill()
  }
  patch(0, 0, 0.032, -Math.PI / 2)
  patch(-0.062, -0.04, 0.022, 0.4)
  patch(0.058, -0.045, 0.021, 1.2)
  patch(0.066, 0.045, 0.022, -0.3)
  patch(-0.05, 0.062, 0.02, 0.9)

  // 缝线
  ctx.strokeStyle = 'rgba(90,90,90,0.5)'
  ctx.lineWidth = 0.005
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i / 5) * Math.PI * 2
    ctx.beginPath()
    ctx.moveTo(Math.cos(a) * 0.033, Math.sin(a) * 0.033)
    ctx.lineTo(Math.cos(a) * (r - 0.014), Math.sin(a) * (r - 0.014))
    ctx.stroke()
  }

  ctx.beginPath()
  ctx.ellipse(-0.04, -0.055, 0.024, 0.016, -0.6, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.fill()
}

function drawBread(ctx: CanvasRenderingContext2D): void {
  rr(ctx, -0.11, -0.05, 0.22, 0.1, 0.05)
  const grad = ctx.createLinearGradient(0, -0.05, 0, 0.05)
  grad.addColorStop(0, '#e8b977')
  grad.addColorStop(0.45, '#d9a05f')
  grad.addColorStop(1, '#b87a3c')
  ctx.fillStyle = grad
  ctx.fill()
  line(ctx, 0.01)
  ctx.stroke()

  // 顶部割口
  ctx.fillStyle = '#f4d6a6'
  ctx.beginPath()
  ctx.moveTo(-0.06, -0.03)
  ctx.quadraticCurveTo(0, -0.048, 0.06, -0.03)
  ctx.quadraticCurveTo(0, -0.036, -0.06, -0.03)
  ctx.closePath()
  ctx.fill()

  // 气孔
  ctx.fillStyle = 'rgba(150,100,55,0.4)'
  for (const [x, y] of [[-0.06, 0.015], [0, 0.005], [0.055, 0.02], [-0.02, 0.032]]) {
    ctx.beginPath()
    ctx.ellipse(x, y, 0.014, 0.008, 0, 0, Math.PI * 2)
    ctx.fill()
  }
}



function drawBoomerang(ctx: CanvasRenderingContext2D): void {
  // 斜着摆，别立成对勾：先转个角，看着像在空中飞
  ctx.save()
  ctx.translate(0, 0.012)
  ctx.rotate(-0.62)
  // 两条臂：从下拐点各自向外上方张开，尖端略翘
  const grad = ctx.createLinearGradient(0, -0.1, 0, 0.08)
  grad.addColorStop(0, '#e6b06a')
  grad.addColorStop(0.5, '#c98a4e')
  grad.addColorStop(1, '#9d6532')

  const arm = (sx: number, sy: number, ex: number, ey: number, w: number) => {
    const dx = ex - sx
    const dy = ey - sy
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    ctx.beginPath()
    ctx.moveTo(sx + nx * w, sy + ny * w)
    ctx.lineTo(ex + nx * w * 0.7, ey + ny * w * 0.7)
    ctx.lineTo(ex - nx * w * 0.7, ey - ny * w * 0.7)
    ctx.lineTo(sx - nx * w, sy - ny * w)
    ctx.closePath()
    ctx.fillStyle = grad
    ctx.fill()
    line(ctx, 0.009)
    ctx.stroke()
  }

  // 左臂 + 右臂（在下方拐点相接）
  arm(0, 0.045, -0.16, -0.085, 0.026)
  arm(0, 0.045, 0.16, -0.085, 0.026)

  // 拐点补一个小圆角
  ctx.beginPath()
  ctx.arc(0, 0.045, 0.032, 0, Math.PI * 2)
  ctx.fillStyle = '#c98a4e'
  ctx.fill()
  line(ctx, 0.009)
  ctx.stroke()

  // 臂上的两道刻线
  ctx.strokeStyle = 'rgba(120,75,35,0.45)'
  ctx.lineWidth = 0.005
  for (const s of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(s * 0.035, 0.03)
    ctx.lineTo(s * 0.115, -0.058)
    ctx.stroke()
  }

  // 高光
  ctx.beginPath()
  ctx.ellipse(-0.1, -0.062, 0.026, 0.008, -0.55, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.fill()
  ctx.restore()
}

function drawCan(ctx: CanvasRenderingContext2D): void {
  rr(ctx, -0.115, -0.062, 0.23, 0.124, 0.03)
  const grad = ctx.createLinearGradient(0, -0.062, 0, 0.062)
  grad.addColorStop(0, '#e8edf2')
  grad.addColorStop(0.25, '#c3ccd6')
  grad.addColorStop(0.55, '#f7fafc')
  grad.addColorStop(1, '#a7b2bd')
  ctx.fillStyle = grad
  ctx.fill()
  line(ctx, 0.01)
  ctx.stroke()

  ctx.fillStyle = '#d84234'
  ctx.fillRect(-0.115, -0.018, 0.23, 0.038)
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.fillRect(-0.115, -0.006, 0.23, 0.006)

  ctx.beginPath()
  ctx.ellipse(0.015, -0.062, 0.05, 0.012, 0, 0, Math.PI * 2)
  ctx.fillStyle = '#8f9aa5'
  ctx.fill()
  line(ctx, 0.006, '#6e7883')
  ctx.stroke()

  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.fillRect(-0.09, -0.055, 0.02, 0.11)
}

function drawDice(ctx: CanvasRenderingContext2D): void {
  rr(ctx, -0.066, -0.066, 0.132, 0.132, 0.022)
  ctx.fillStyle = '#fdfaf3'
  ctx.fill()
  line(ctx, 0.011)
  ctx.stroke()

  const dot = (x: number, y: number) => {
    ctx.beginPath()
    ctx.arc(x, y, 0.0125, 0, Math.PI * 2)
    ctx.fillStyle = '#2c2a26'
    ctx.fill()
  }
  dot(-0.032, -0.032)
  dot(0.032, -0.032)
  dot(0, 0)
  dot(-0.032, 0.032)
  dot(0.032, 0.032)

  ctx.fillStyle = 'rgba(255,255,255,0.5)'
  ctx.fillRect(-0.05, -0.05, 0.03, 0.02)
}

function drawRoll(ctx: CanvasRenderingContext2D): void {
  const r = 0.11
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fillStyle = '#fbf5ea'
  ctx.fill()
  line(ctx, 0.011)
  ctx.stroke()

  for (let i = 1; i <= 3; i++) {
    ctx.beginPath()
    ctx.arc(0, 0, r * (i / 4), 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(150, 130, 105, 0.35)'
    ctx.lineWidth = 0.006
    ctx.stroke()
  }

  ctx.beginPath()
  ctx.moveTo(r - 0.01, -0.02)
  ctx.quadraticCurveTo(r + 0.06, 0.01, r + 0.03, 0.055)
  ctx.lineTo(r - 0.02, 0.03)
  ctx.closePath()
  ctx.fillStyle = '#fffdf6'
  ctx.fill()
  line(ctx, 0.006, 'rgba(120,100,80,0.5)')
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(0, 0, 0.022, 0, Math.PI * 2)
  ctx.fillStyle = '#c8b59d'
  ctx.fill()
}

function drawSpring(ctx: CanvasRenderingContext2D): void {
  const loops = 5
  const half = 0.09
  const rx = 0.021
  const ry = 0.045
  for (let i = 0; i < loops; i++) {
    const x = -half + (2 * half * i) / (loops - 1)
    ctx.beginPath()
    ctx.ellipse(x, 0, rx, ry, 0, 0, Math.PI * 2)
    ctx.lineWidth = 0.014
    ctx.strokeStyle = '#9aa3ad'
    ctx.stroke()
    ctx.beginPath()
    ctx.ellipse(x - 0.002, -0.003, rx * 0.72, ry * 0.72, 0, -Math.PI * 0.9, Math.PI * 0.2)
    ctx.lineWidth = 0.005
    ctx.strokeStyle = '#eef2f6'
    ctx.stroke()
  }
  // 两端各收一段短直线，读起来更像一截弹簧
  line(ctx, 0.012, '#7d8792')
  ctx.beginPath()
  ctx.moveTo(-half - 0.012, 0)
  ctx.lineTo(-half + 0.012, 0)
  ctx.moveTo(half - 0.012, 0)
  ctx.lineTo(half + 0.012, 0)
  ctx.stroke()
}
