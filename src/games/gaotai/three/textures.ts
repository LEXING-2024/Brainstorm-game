/**
 * 程序化材质贴图：全部用 canvas 现场生成，不引外部图片。
 *
 * 贴图只负责「纹理起伏」，颜色仍由材质色决定（map 是灰度调制），
 * 所以同一张 wood 能被台板、书本、方盒共用而不串色。
 * 贴图本身是 512×512、各向异性拉满：斜着看台面也是清楚的，不会糊成一片。
 */
import * as THREE from 'three'

export type SurfaceKind =
  | 'wood'
  | 'paper'
  | 'cloth'
  | 'rubber'
  | 'leather'
  | 'metal'
  | 'ceramic'
  | 'plastic'
  | 'crust'
  | 'skin'
  | 'stripe'
  | 'organic'
  | 'football'

const SIZE = 512
let maxAniso = 4

/** 由 StageRenderer 在构造时注入显卡支持的各向异性上限 */
export function setMaxAnisotropy(n: number): void {
  maxAniso = Math.max(1, Math.min(16, n))
}

/** 固定种子伪随机：同一台机器每次生成的纹理都一样，截图可对比 */
function rng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

interface Canvas2D {
  c: HTMLCanvasElement
  g: CanvasRenderingContext2D
}

function makeCanvas(size = SIZE): Canvas2D {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  if (!g) throw new Error('Canvas 2D 不可用')
  return { c, g }
}

/** 循环平铺的画点：靠近边缘时在对侧补一份，贴图没有接缝 */
function wrapDot(g: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number, color: string, size = SIZE): void {
  g.fillStyle = color
  g.globalAlpha = alpha
  for (const dx of [0, x < size / 2 ? size : -size]) {
    for (const dy of [0, y < size / 2 ? size : -size]) {
      const px = x + dx
      const py = y + dy
      if (px < -r || px > size + r || py < -r || py > size + r) continue
      g.beginPath()
      g.arc(px, py, r, 0, Math.PI * 2)
      g.fill()
    }
  }
  g.globalAlpha = 1
}

/** 循环平铺的软斑：radialGradient 画大块淡色，用于陶瓷釉面、面包表皮 */
function wrapBlob(g: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number, color: string, size = SIZE): void {
  for (const dx of [0, x < size / 2 ? size : -size]) {
    for (const dy of [0, y < size / 2 ? size : -size]) {
      const px = x + dx
      const py = y + dy
      if (px + r < 0 || px - r > size || py + r < 0 || py - r > size) continue
      const grad = g.createRadialGradient(px, py, 0, px, py, r)
      grad.addColorStop(0, color)
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      g.globalAlpha = alpha
      g.fillStyle = grad
      g.fillRect(px - r, py - r, r * 2, r * 2)
      g.globalAlpha = 1
    }
  }
}

/* ------------------------------------------------------------------ *
 * 各种材质
 * ------------------------------------------------------------------ */

/** 木头：一条条顺纹 + 几个结疤；底色偏亮，乘上木色才是成品色 */
function woodCanvas(): HTMLCanvasElement {
  const { c, g } = makeCanvas()
  const rand = rng(0x5eed)
  g.fillStyle = '#e6decf'
  g.fillRect(0, 0, SIZE, SIZE)
  // 顺纹：横向、轻微起伏，粗细不同
  for (let i = 0; i < 190; i++) {
    const y = rand() * SIZE
    const thick = 0.7 + rand() * 2.6
    const dark = rand() < 0.72
    g.strokeStyle = dark ? '#8a714c' : '#fff8e8'
    g.globalAlpha = 0.035 + rand() * 0.095
    g.lineWidth = thick
    const phase = rand() * 8
    g.beginPath()
    g.moveTo(-4, y)
    for (let x = 0; x <= SIZE + 8; x += 16) {
      g.lineTo(x, y + Math.sin(x / 47 + phase) * 2.6 + Math.sin(x / 13 + phase * 2) * 0.7)
    }
    g.stroke()
  }
  g.globalAlpha = 1
  // 细颗粒
  for (let i = 0; i < 3000; i++) {
    const v = rand()
    wrapDot(g, rand() * SIZE, rand() * SIZE, 0.6 + rand() * 0.9, 0.022 + v * 0.045, v < 0.55 ? '#7a6140' : '#fff8e8')
  }
  // 结疤：几圈椭圆
  for (let k = 0; k < 5; k++) {
    const x = rand() * SIZE
    const y = rand() * SIZE
    const rx = 9 + rand() * 14
    const ry = rx * (0.25 + rand() * 0.2)
    for (let ring = 0; ring < 4; ring++) {
      g.strokeStyle = '#8a7048'
      g.globalAlpha = 0.09 - ring * 0.015
      g.lineWidth = 1.2
      g.beginPath()
      g.ellipse(x, y, rx + ring * 3, ry + ring * 3, 0, 0, Math.PI * 2)
      g.stroke()
    }
  }
  g.globalAlpha = 1
  return c
}

/** 纸张：细纤维 + 极淡的杂点 */
function paperCanvas(): HTMLCanvasElement {
  const { c, g } = makeCanvas()
  const rand = rng(0x1a2b)
  g.fillStyle = '#f4f1e9'
  g.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < 1800; i++) {
    const x = rand() * SIZE
    const y = rand() * SIZE
    const len = 2 + rand() * 8
    const ang = rand() * Math.PI
    g.strokeStyle = rand() < 0.8 ? '#a2937b' : '#ffffff'
    g.globalAlpha = 0.05 + rand() * 0.07
    g.lineWidth = 0.7
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len)
    g.stroke()
  }
  g.globalAlpha = 1
  return c
}

/** 布：经纬线交叉，近看有织纹 */
function clothCanvas(): HTMLCanvasElement {
  const { c, g } = makeCanvas()
  const rand = rng(0x77aa)
  g.fillStyle = '#eeeae1'
  g.fillRect(0, 0, SIZE, SIZE)
  const step = 7
  for (let y = 0; y < SIZE; y += step) {
    g.strokeStyle = '#8d8271'
    g.globalAlpha = 0.1 + rand() * 0.1
    g.lineWidth = 1.5
    g.beginPath()
    g.moveTo(0, y + (rand() - 0.5) * 0.4)
    g.lineTo(SIZE, y + (rand() - 0.5) * 0.4)
    g.stroke()
  }
  for (let x = 0; x < SIZE; x += step) {
    g.strokeStyle = '#ffffff'
    g.globalAlpha = 0.09 + rand() * 0.06
    g.lineWidth = 1.5
    g.beginPath()
    g.moveTo(x, 0)
    g.lineTo(x, SIZE)
    g.stroke()
  }
  g.globalAlpha = 1
  for (let i = 0; i < 1400; i++) {
    wrapDot(g, rand() * SIZE, rand() * SIZE, 0.7 + rand() * 1.2, 0.02 + rand() * 0.04, rand() < 0.6 ? '#6f6659' : '#ffffff')
  }
  return c
}

/** 橡胶/轮胎：细密的颗粒，不是光滑塑料 */
function rubberCanvas(): HTMLCanvasElement {
  const { c, g } = makeCanvas()
  const rand = rng(0x2f31)
  g.fillStyle = '#e6e2d9'
  g.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < 3200; i++) {
    const r = 0.7 + rand() * 2.1
    wrapDot(g, rand() * SIZE, rand() * SIZE, r, 0.05 + rand() * 0.13, rand() < 0.75 ? '#6f685d' : '#fffaf0')
  }
  return c
}

/** 皮革（足球）：比橡胶更大的皮面颗粒 */
function leatherCanvas(): HTMLCanvasElement {
  const { c, g } = makeCanvas()
  const rand = rng(0x9b1c)
  g.fillStyle = '#eae6dd'
  g.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < 900; i++) {
    const x = rand() * SIZE
    const y = rand() * SIZE
    const r = 1.6 + rand() * 2.6
    g.strokeStyle = '#6f665a'
    g.globalAlpha = 0.1 + rand() * 0.14
    g.lineWidth = 1
    g.beginPath()
    g.ellipse(x, y, r, r * (0.6 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2)
    g.stroke()
  }
  g.globalAlpha = 1
  for (let i = 0; i < 1600; i++) {
    wrapDot(g, rand() * SIZE, rand() * SIZE, 0.6 + rand() * 1.2, 0.02 + rand() * 0.05, rand() < 0.7 ? '#7c7264' : '#ffffff')
  }
  return c
}

/** 足球：皮革底 + 六块黑五边形。UV 是等距柱状投影，横向按纬度做 1/cos 补偿，
 *  这样贴到球面上五边形不会被拉成竖条。 */
function footballCanvas(): HTMLCanvasElement {
  const c = leatherCanvas()
  const g = c.getContext('2d')
  if (!g) return c
  const spots: Array<[number, number]> = [
    [0.55, 0.35],
    [0.55, 2.45],
    [0.55, 4.55],
    [-0.5, 1.35],
    [-0.5, 3.45],
    [-0.5, 5.55],
  ]
  const R = 0.26
  for (const [lat, lon] of spots) {
    const cx = (lon / (Math.PI * 2)) * SIZE
    const cy = (1 - (0.5 + lat / Math.PI)) * SIZE
    const rx = ((R / (Math.PI * 2)) * SIZE) / Math.cos(lat)
    const ry = (R / Math.PI) * SIZE
    g.save()
    g.translate(cx, cy)
    g.beginPath()
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i / 5) * Math.PI * 2
      const x = Math.cos(a) * rx
      const y = Math.sin(a) * ry
      if (i === 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    }
    g.closePath()
    g.fillStyle = '#24282d'
    g.fill()
    g.restore()
  }
  return c
}

/** 金属：拉丝 + 细高光，罐身和保温杯用 */
function metalCanvas(): HTMLCanvasElement {
  const { c, g } = makeCanvas()
  const rand = rng(0xcafe)
  g.fillStyle = '#ececee'
  g.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < 360; i++) {
    const y = rand() * SIZE
    g.strokeStyle = rand() < 0.7 ? '#9ba0a8' : '#ffffff'
    g.globalAlpha = 0.03 + rand() * 0.08
    g.lineWidth = 0.6 + rand() * 1.6
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(SIZE, y + (rand() - 0.5) * 1.2)
    g.stroke()
  }
  g.globalAlpha = 1
  for (let i = 0; i < 900; i++) {
    wrapDot(g, rand() * SIZE, rand() * SIZE, 0.5 + rand() * 0.8, 0.02 + rand() * 0.04, '#6d727a')
  }
  return c
}

/** 陶瓷：釉面有极淡的起伏，不像塑料那么平 */
function ceramicCanvas(): HTMLCanvasElement {
  const { c, g } = makeCanvas()
  const rand = rng(0x11cc)
  g.fillStyle = '#f5f2ec'
  g.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < 26; i++) {
    wrapBlob(g, rand() * SIZE, rand() * SIZE, 30 + rand() * 90, 0.03 + rand() * 0.03, '#b8ab94')
  }
  for (let i = 0; i < 1200; i++) {
    wrapDot(g, rand() * SIZE, rand() * SIZE, 0.5 + rand() * 0.9, 0.015 + rand() * 0.03, '#8f8676')
  }
  return c
}

/** 塑料：非常细的颗粒，只有反光变化，没有花纹 */
function plasticCanvas(): HTMLCanvasElement {
  const { c, g } = makeCanvas()
  const rand = rng(0x33dd)
  g.fillStyle = '#f1efe9'
  g.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < 2200; i++) {
    wrapDot(g, rand() * SIZE, rand() * SIZE, 0.5 + rand() * 0.8, 0.015 + rand() * 0.035, rand() < 0.7 ? '#a49c8e' : '#ffffff')
  }
  return c
}

/** 面包皮：气孔 + 烤色斑块 */
function crustCanvas(): HTMLCanvasElement {
  const { c, g } = makeCanvas()
  const rand = rng(0xb7ad)
  g.fillStyle = '#e7d3b6'
  g.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < 40; i++) {
    wrapBlob(g, rand() * SIZE, rand() * SIZE, 22 + rand() * 70, 0.12 + rand() * 0.12, '#a06b37')
  }
  for (let i = 0; i < 520; i++) {
    const r = 1 + rand() * 3.2
    wrapDot(g, rand() * SIZE, rand() * SIZE, r, 0.18 + rand() * 0.28, '#7c5026')
    wrapDot(g, rand() * SIZE, rand() * SIZE, r * 0.55, 0.25, '#5d3818')
  }
  // 表皮鼓起的小泡：亮边
  for (let i = 0; i < 240; i++) {
    wrapDot(g, rand() * SIZE, rand() * SIZE, 1.4 + rand() * 3, 0.12 + rand() * 0.16, '#fff1d8')
  }
  return c
}

/** 香蕉皮：黄底上细小的褐斑，越放越像真香蕉（不做纵向棱，那会把弯月切成纸片） */
function skinCanvas(): HTMLCanvasElement {
  const { c, g } = makeCanvas()
  const rand = rng(0xba5a)
  g.fillStyle = '#f7f3e2'
  g.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < 900; i++) {
    const r = 0.7 + rand() * 1.6
    wrapDot(g, rand() * SIZE, rand() * SIZE, r, 0.05 + rand() * 0.13, rand() < 0.6 ? '#7c5626' : '#c8a34a')
  }
  return c
}

/** 西瓜：纵向深色条纹（球面 UV 直接包上去） */
function stripeCanvas(): HTMLCanvasElement {
  const { c, g } = makeCanvas()
  const rand = rng(0x77cc)
  g.fillStyle = '#eef2e6'
  g.fillRect(0, 0, SIZE, SIZE)
  const bands = 8
  for (let b = 0; b < bands; b++) {
    const cx = (b + 0.5) * (SIZE / bands)
    const half = SIZE / bands * 0.17
    g.strokeStyle = '#1c2f1c'
    g.lineWidth = half * 2
    g.globalAlpha = 0.55
    g.beginPath()
    g.moveTo(cx, -8)
    for (let y = 0; y <= SIZE + 8; y += 20) g.lineTo(cx + Math.sin(y / 55 + b) * 7, y)
    g.stroke()
    // 条纹边缘发亮，瓜皮有厚度
    g.strokeStyle = '#ffffff'
    g.globalAlpha = 0.16
    g.lineWidth = 2.4
    for (const s of [-1, 1]) {
      g.beginPath()
      g.moveTo(cx + s * (half + 2), -8)
      for (let y = 0; y <= SIZE + 8; y += 20) g.lineTo(cx + s * (half + 2) + Math.sin(y / 55 + b) * 7, y)
      g.stroke()
    }
  }
  g.globalAlpha = 1
  for (let i = 0; i < 900; i++) {
    wrapDot(g, rand() * SIZE, rand() * SIZE, 0.5 + rand() * 1.1, 0.03 + rand() * 0.05, '#26452a')
  }
  return c
}

/** 土豆/玉米一类：土色斑块 + 少量眼点 */
function organicCanvas(): HTMLCanvasElement {
  const { c, g } = makeCanvas()
  const rand = rng(0x0f00)
  g.fillStyle = '#efe7d9'
  g.fillRect(0, 0, SIZE, SIZE)
  for (let i = 0; i < 34; i++) {
    wrapBlob(g, rand() * SIZE, rand() * SIZE, 26 + rand() * 80, 0.06 + rand() * 0.1, '#8a6435')
  }
  for (let i = 0; i < 2400; i++) {
    wrapDot(g, rand() * SIZE, rand() * SIZE, 0.6 + rand() * 1.6, 0.03 + rand() * 0.07, rand() < 0.6 ? '#6d4f28' : '#fffdf2')
  }
  // 眼点
  for (let i = 0; i < 14; i++) {
    const x = rand() * SIZE
    const y = rand() * SIZE
    g.fillStyle = '#5c4220'
    g.globalAlpha = 0.25 + rand() * 0.2
    g.beginPath()
    g.ellipse(x, y, 2.6 + rand() * 3, 1.6 + rand() * 2, rand() * Math.PI, 0, Math.PI * 2)
    g.fill()
  }
  g.globalAlpha = 1
  return c
}

/** 粗糙度/凹凸共用的一张灰度噪声：让高光沿着纹理碎开 */
function grainCanvas(seed: number, lo = 198, hi = 246): HTMLCanvasElement {
  const { c, g } = makeCanvas(256)
  const rand = rng(seed)
  const img = g.createImageData(256, 256)
  for (let i = 0; i < img.data.length; i += 4) {
    const v = lo + rand() * (hi - lo)
    img.data[i] = v
    img.data[i + 1] = v
    img.data[i + 2] = v
    img.data[i + 3] = 255
  }
  g.putImageData(img, 0, 0)
  return c
}

const CANVAS: Record<SurfaceKind, () => HTMLCanvasElement> = {
  wood: woodCanvas,
  paper: paperCanvas,
  cloth: clothCanvas,
  rubber: rubberCanvas,
  leather: leatherCanvas,
  metal: metalCanvas,
  ceramic: ceramicCanvas,
  plastic: plasticCanvas,
  crust: crustCanvas,
  skin: skinCanvas,
  stripe: stripeCanvas,
  organic: organicCanvas,
  football: footballCanvas,
}

const GRAIN: Partial<Record<SurfaceKind, number>> = {
  wood: 0x71a3,
  paper: 0x22b9,
  cloth: 0x51cd,
  rubber: 0x8841,
  leather: 0x6e2f,
  metal: 0xa313,
  ceramic: 0x3c9d,
  crust: 0xd02a,
  skin: 0x5bb1,
  organic: 0x47e7,
  football: 0x6e2f,
}

interface Surface {
  map: THREE.Texture
  rough: THREE.Texture | null
  bump: THREE.Texture | null
}

const mapCache = new Map<SurfaceKind, THREE.CanvasTexture>()
const grainCache = new Map<SurfaceKind, THREE.CanvasTexture>()
const surfaceCache = new Map<string, Surface>()

function baseMap(kind: SurfaceKind): THREE.CanvasTexture {
  let t = mapCache.get(kind)
  if (!t) {
    t = new THREE.CanvasTexture(CANVAS[kind]())
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = maxAniso
    t.needsUpdate = true
    mapCache.set(kind, t)
  }
  return t
}

function grainMap(kind: SurfaceKind): THREE.CanvasTexture | null {
  const seed = GRAIN[kind]
  if (seed === undefined) return null
  let t = grainCache.get(kind)
  if (!t) {
    t = new THREE.CanvasTexture(grainCanvas(seed))
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.NoColorSpace
    t.anisotropy = maxAniso
    t.needsUpdate = true
    grainCache.set(kind, t)
  }
  return t
}

/** 这些材质的凹凸直接用花纹本身（布纹/皮纹/纸纤维/面包孔），比通用噪声更像那个东西 */
const PATTERN_BUMP: SurfaceKind[] = ['wood', 'paper', 'cloth', 'leather', 'crust', 'skin', 'stripe', 'organic']

/**
 * 取一张按 repeat 配置好的表面贴图。
 * map 与粗糙度/凹凸共用同一个 Source（clone 只改 repeat，不多占显存）。
 */
export function surface(kind: SurfaceKind, rx = 1, ry = 1): Surface {
  const key = `${kind}|${rx}|${ry}`
  const hit = surfaceCache.get(key)
  if (hit) return hit
  const base = baseMap(kind)
  const copy = base.clone()
  copy.repeat.set(rx, ry)
  copy.needsUpdate = true
  const grain = grainMap(kind)
  const rough = grain ? grain.clone() : null
  let bump: THREE.Texture | null = null
  if (PATTERN_BUMP.includes(kind)) {
    // 用花纹本身当凹凸：布纹、皮纹、纸纤维会真的沿着纹理起伏
    bump = base.clone()
    bump.colorSpace = THREE.NoColorSpace
    bump.repeat.set(rx, ry)
    bump.needsUpdate = true
  } else if (grain) {
    bump = grain.clone()
  }
  if (rough) {
    rough.repeat.set(rx, ry)
    rough.needsUpdate = true
  }
  if (bump) {
    bump.repeat.set(rx, ry)
    bump.needsUpdate = true
  }
  const s: Surface = { map: copy, rough, bump }
  surfaceCache.set(key, s)
  return s
}

interface MatOpts {
  roughness?: number
  metalness?: number
  repeat?: [number, number]
  /** 凹凸强度（米），0 = 不用凹凸 */
  bump?: number
  /** 大面积的表面关掉粗糙度贴图，省一次纹理采样（木纹靠颜色贴图已经够） */
  noRough?: boolean
}

/** 带纹理的 PBR 材质：颜色还是原来的颜色，纹理只改性感和细节 */
export function surfaceMaterial(kind: SurfaceKind, color: number, opts: MatOpts = {}): THREE.MeshStandardMaterial {
  const s = surface(kind, ...(opts.repeat ?? [1, 1]))
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.6,
    metalness: opts.metalness ?? 0.05,
    map: s.map,
  })
  if (s.rough && !opts.noRough) m.roughnessMap = s.rough
  if (s.bump && (opts.bump ?? 0) > 0) {
    m.bumpMap = s.bump
    m.bumpScale = opts.bump ?? 0
  }
  return m
}
