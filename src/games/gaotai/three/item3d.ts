/** 3D 物品：网格、碰撞体尺寸、贴面支撑计算。一件物品 = 一个 Group（几何已居中）。 */
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { ItemDef, ItemId } from '../types'
import { surfaceMaterial, type SurfaceKind } from './textures'

/** 每件物品的厚度（沿 Z）与圆柱半径；圆球类用 radius。 */
export const ITEM_DEPTH: Record<ItemId, number> = {
  wheel: 0.045,
  box: 0.30,
  banana: 0.035,
  ball: 0.12,
  slipper: 0.03,
  bottle: 0.065,
  book: 0.025,
  boomerang: 0.012,
  can: 0.123,
  dice: 0.016,
  roll: 0.10,
  mug: 0.095,
  remote: 0.02,
  watermelon: 0.25,
  corn: 0.05,
  mouse: 0.04,
  thermos: 0.065,
  potato: 0.06,
  football: 0.22,
  bread: 0.02,
  spring: 0.04,
}

export const CYLINDER_ITEMS: ItemId[] = ['wheel', 'can', 'roll']
export const SPHERE_ITEMS: ItemId[] = ['ball', 'watermelon', 'football']

/** 物品主色（软体和刚体共用，卡片矢量图另有一套） */
export function itemColor(id: ItemId): number {
  return COLORS[id]
}

const COLORS: Record<ItemId, number> = {
  wheel: 0x2f3338,
  box: 0xd9a86a,
  banana: 0xf4cf3f,
  ball: 0xff5c39,
  slipper: 0x6f7ecb,
  bottle: 0x8fc9da,
  book: 0x4a6fa5,
  boomerang: 0xc98a4e,
  can: 0xc3c9d2,
  dice: 0xf4efe4,
  roll: 0xefe6d6,
  mug: 0xf0ede6,
  remote: 0x3a3f46,
  watermelon: 0x3f7d3a,
  corn: 0xf2c744,
  mouse: 0x7c8592,
  thermos: 0xbf6d4a,
  potato: 0xb58a5c,
  football: 0xf7f5ef,
  bread: 0xd9a05f,
  spring: 0xb7bec7,
}

export interface Bounds {
  hx: number
  hy: number
  depth: number
  /** 居中后的多边形点（圆为空） */
  points: Array<{ x: number; y: number }>
}

/** 土豆表面的低频起伏，渲染和碰撞凸包共用同一套形状 */
function potatoLump(ux: number, uy: number, uz: number): number {
  return (
    1 +
    0.105 * Math.sin(5 * ux + 1.1) * Math.sin(4 * uy + 0.6) +
    0.055 * Math.cos(6 * uz + 2.2) +
    0.022 * Math.sin(9 * ux + 4 * uy)
  )
}

/** 给 Rapier 的土豆凸包：按同一套疙瘩形状采样，碰撞不会比外观更圆 */
export function potatoHullPoints(hx: number, hy: number, hz: number, nLat = 10, nLon = 16): Float32Array {
  const pts: number[] = []
  for (let i = 0; i <= nLat; i++) {
    const lat = -Math.PI / 2 + (i / nLat) * Math.PI
    const c = Math.cos(lat)
    const s = Math.sin(lat)
    for (let j = 0; j < nLon; j++) {
      const lon = (j / nLon) * Math.PI * 2
      const ux = c * Math.cos(lon)
      const uy = c * Math.sin(lon)
      const uz = s
      const l = potatoLump(ux, uy, uz)
      pts.push(hx * ux * l, hy * uy * l, hz * uz * l)
    }
  }
  return new Float32Array(pts)
}

/** 物品在局部坐标的包围盒（几何中心 = 原点）。 */
export function itemBounds(item: ItemDef): Bounds {
  const depth = ITEM_DEPTH[item.id] || 0.1
  if (item.shape.kind === 'circle') {
    // 圆形轮廓的真实厚度由 ITEM_DEPTH 给出；球类就是直径，轮/罐/卷纸是宽度或长度。
    return { hx: item.shape.radius, hy: item.shape.radius, depth: depth || item.shape.radius * 0.6, points: [] }
  }
  const raw = item.shape.points
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const p of raw) {
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  return {
    hx: (maxX - minX) / 2,
    hy: (maxY - minY) / 2,
    depth,
    points: raw.map((p) => ({ x: p.x - cx, y: p.y - cy })),
  }
}

/** 绕 Z 转 angle 后，沿方向 n 的最高支撑距离（用于贴着斜面摆放）。 */
export function supportAlong(item: ItemDef, angle: number, nx: number, ny: number): number {
  const b = itemBounds(item)
  const ca = Math.cos(-angle)
  const sa = Math.sin(-angle)
  const lx = nx * ca - ny * sa
  const ly = nx * sa + ny * ca
  if (!b.points.length) return b.hx
  let max = -Infinity
  for (const p of b.points) max = Math.max(max, p.x * lx + p.y * ly)
  return max
}

/**
 * 每件物品的主表面：贴图类型 + 平铺次数 + 凹凸强度。
 * repeat 是按物品真实尺寸调的——颗粒必须跟物件一样大，放大才像真的。
 */
const SURFACE: Record<ItemId, { kind: SurfaceKind; repeat: [number, number]; bump?: number; rough?: number }> = {
  wheel: { kind: 'rubber', repeat: [6, 2], bump: 0.003 },
  box: { kind: 'wood', repeat: [2, 2], bump: 0.0025 },
  banana: { kind: 'skin', repeat: [1, 1], bump: 0.0008 },
  ball: { kind: 'rubber', repeat: [3, 2], bump: 0.002 },
  slipper: { kind: 'cloth', repeat: [3, 2], bump: 0.004 },
  bottle: { kind: 'plastic', repeat: [2, 1], rough: 0.3 },
  book: { kind: 'paper', repeat: [2, 1], bump: 0.0015 },
  boomerang: { kind: 'wood', repeat: [1, 1], bump: 0.002 },
  can: { kind: 'metal', repeat: [4, 1], rough: 0.28 },
  dice: { kind: 'plastic', repeat: [1, 1], rough: 0.4 },
  roll: { kind: 'paper', repeat: [4, 1], bump: 0.0015 },
  mug: { kind: 'ceramic', repeat: [2, 1], rough: 0.26 },
  remote: { kind: 'plastic', repeat: [3, 2], rough: 0.42 },
  watermelon: { kind: 'stripe', repeat: [1, 1], rough: 0.45 },
  corn: { kind: 'organic', repeat: [2, 1], bump: 0.0025 },
  mouse: { kind: 'plastic', repeat: [3, 2], rough: 0.42 },
  thermos: { kind: 'metal', repeat: [3, 1], rough: 0.34 },
  potato: { kind: 'organic', repeat: [1, 1], bump: 0.003 },
  football: { kind: 'football', repeat: [1, 1], bump: 0.0015, rough: 0.32 },
  bread: { kind: 'crust', repeat: [1, 1], bump: 0.0015, rough: 0.8 },
  spring: { kind: 'metal', repeat: [3, 1], rough: 0.3 },
}

/** 主表面材质；不传 id 就是纯色（贴片、按钮一类的小零件用纯色） */
const material = (color: number, rough = 0.62, metal = 0.05, id?: ItemId) => {
  if (!id) return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })
  const s = SURFACE[id]
  return surfaceMaterial(s.kind, color, {
    roughness: s.rough ?? rough,
    metalness: metal,
    repeat: s.repeat,
    bump: s.bump,
    // 金属件不用粗糙度噪声：拉伸后的噪声会在圆柱上变成一圈圈假波纹
    noRough: s.kind === 'metal',
  })
}

/** 给软体网格用：和刚体版同一套表面（软体自己算 UV，UV 单位是米） */
export function itemSurfaceMaterial(id: ItemId): THREE.MeshStandardMaterial {
  const s = SURFACE[id]
  const rough = s.rough ?? (id === 'banana' ? 0.5 : id === 'slipper' ? 0.82 : 0.7)
  return surfaceMaterial(s.kind, COLORS[id], { roughness: rough, metalness: 0.02, repeat: s.repeat, bump: s.bump })
}

/** 闭合 Catmull-Rom 加密：低多边形轮廓 → 平滑曲线（只影响外观，物理还是原来的多边形） */
function smoothPoly(points: Array<{ x: number; y: number }>, step = 0.022): Array<{ x: number; y: number }> {
  const n = points.length
  if (n < 3) return points
  const out: Array<{ x: number; y: number }> = []
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n]
    const p1 = points[i]
    const p2 = points[(i + 1) % n]
    const p3 = points[(i + 2) % n]
    const len = Math.hypot(p2.x - p1.x, p2.y - p1.y)
    const seg = Math.max(2, Math.min(12, Math.ceil(len / step)))
    for (let k = 0; k < seg; k++) {
      const t = k / seg
      const t2 = t * t
      const t3 = t2 * t
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      })
    }
  }
  return out
}

function extrude(points: Array<{ x: number; y: number }>, depth: number, color: number, smooth = false, id?: ItemId): THREE.Mesh {
  const shape = new THREE.Shape()
  const pts = smooth ? smoothPoly(points) : points
  pts.forEach((p, i) => (i === 0 ? shape.moveTo(p.x, p.y) : shape.lineTo(p.x, p.y)))
  shape.closePath()
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.014,
    bevelThickness: 0.012,
    bevelSegments: 4,
    curveSegments: 16,
  })
  geo.translate(0, 0, -depth / 2)
  const mesh = new THREE.Mesh(geo, material(color, 0.62, 0.05, id))
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** 生成某件物品的 3D 网格（几何中心在原点，轴沿 Z 的圆柱已摆平）。 */
export function buildItemMesh(item: ItemDef): THREE.Group {
  const g = new THREE.Group()
  const b = itemBounds(item)
  const color = COLORS[item.id]

  if (SPHERE_ITEMS.includes(item.id)) {
    const r = b.hx
    const roughness = item.id === 'football' ? 0.35 : item.id === 'watermelon' ? 0.55 : 0.55
    const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 44, 30), material(color, roughness, 0.02, item.id))
    ball.castShadow = true
    ball.receiveShadow = true
    g.add(ball)
    if (item.id === 'watermelon') {
      // 瓜皮条纹走贴图（球面 UV 直接包裹），不再用贴片环
    }
    return g
  }

  if (CYLINDER_ITEMS.includes(item.id)) {
    const r = b.hx
    const len = b.depth
    // 轮轴沿局部 Y：placeQuat 的 FLAT_QUAT 会把它转到世界 Z（横跨赛道），
    // 这样轮子/罐/卷纸才是“立着滚”，而不是平躺的圆盘。
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(r, r, len, 44, 1, true),
      material(color, item.id === 'can' ? 0.34 : 0.7, item.id === 'can' ? 0.55 : 0.05, item.id),
    )
    body.castShadow = true
    body.receiveShadow = true
    g.add(body)
    const capMat = material(item.id === 'can' ? 0xe3e7ec : color, item.id === 'can' ? 0.25 : 0.62, item.id === 'can' ? 0.7 : 0.05, item.id)
    for (const s of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CircleGeometry(r, 44), capMat)
      cap.position.y = s * len / 2
      cap.rotation.x = s * Math.PI / 2
      cap.castShadow = false
      g.add(cap)
    }
    if (item.id === 'wheel') {
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.50, r * 0.50, len + 0.006, 32), material(0xf2b23a, 0.5, 0.2))
      hub.castShadow = true
      g.add(hub)
      // 胎侧一圈细纹（只是贴面，不做出凸起的齿）
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.999, 0.004, 6, 44), material(0x24282c, 0.85))
      ring.rotation.x = Math.PI / 2
      ring.position.y = len * 0.28
      ring.castShadow = false
      g.add(ring)
    }
    if (item.id === 'can') {
      // 罐口：一圈缩颈 + 拉环
      const neck = new THREE.Mesh(new THREE.TorusGeometry(r * 0.82, 0.006, 8, 34), material(0xb9c0c8, 0.3, 0.75))
      neck.rotation.x = Math.PI / 2
      neck.position.y = len / 2 - 0.004
      g.add(neck)
      const tab = new THREE.Mesh(new THREE.TorusGeometry(0.008, 0.002, 6, 16), material(0xa9b1ba, 0.35, 0.7))
      tab.position.set(0.007, len / 2 + 0.002, 0)
      g.add(tab)
    }
    if (item.id === 'roll') {
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, len + 0.01, 32), material(0xcdbfa6, 0.8))
      g.add(hole)
      // 卷纸断口：一条贴边的浅色带
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.006, len * 0.98, 0.004), material(0xfffaf0, 0.9))
      edge.position.set(-r + 0.004, 0, 0)
      g.add(edge)
    }
    return g
  }

  /** 土豆：低频率起伏的椭球，一圈疙瘩，不再是挤出来的板 */
  if (item.id === 'potato') {
    const geo = new THREE.SphereGeometry(1, 40, 28)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const ux = pos.getX(i)
      const uy = pos.getY(i)
      const uz = pos.getZ(i)
      const lump = potatoLump(ux, uy, uz)
      pos.setXYZ(i, ux * b.hx * lump, uy * b.hy * lump, uz * (b.depth / 2) * lump)
    }
    geo.computeVertexNormals()
    const skin = material(color, 0.78, 0.01, item.id)
    const spud = new THREE.Mesh(geo, skin)
    spud.castShadow = true
    spud.receiveShadow = true
    g.add(spud)

    // 几块鼓出来的疙瘩，侧影才不像鸡蛋
    const knob = (dx: number, dy: number, dz: number, r: number) => {
      const v = new THREE.Vector3(dx, dy, dz).normalize()
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), skin)
      m.position.set(v.x * b.hx * 0.84, v.y * b.hy * 0.84, v.z * (b.depth / 2) * 0.84)
      m.scale.set(1, 1.1, 0.82)
      m.castShadow = true
      g.add(m)
    }
    knob(-0.55, 0.42, 0.2, 0.017)
    knob(0.5, -0.4, 0.12, 0.015)
    knob(0.12, 0.86, -0.1, 0.013)
    knob(-0.94, -0.1, -0.05, 0.014)
    knob(0.18, -0.96, 0.02, 0.013)

    // 芽眼：深色小凹点
    const eyeMat = material(0x7a4f2c, 0.8)
    const eyes: Array<[number, number, number]> = [
      [0.18, 0.4, 0.9],
      [-0.5, 0.15, 0.85],
      [0.6, 0.5, 0.62],
      [-0.15, -0.62, 0.76],
      [0.78, -0.2, 0.58],
      [-0.7, -0.42, 0.55],
      [0.35, 0.1, 0.93],
    ]
    for (const [dx, dy, dz] of eyes) {
      const v = new THREE.Vector3(dx, dy, dz).normalize()
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), eyeMat)
      m.position.set(v.x * b.hx * 0.99, v.y * b.hy * 0.99, v.z * (b.depth / 2) * 0.99)
      m.scale.set(1, 1, 0.4)
      g.add(m)
    }
    return g
  }

  /** 鼠标：拱背、平底，前面一颗滚轮，两侧键 */
  if (item.id === 'mouse') {
    const geo = new THREE.SphereGeometry(1, 44, 28)
    const pos = geo.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const ux = pos.getX(i)
      const uy = pos.getY(i)
      const uz = pos.getZ(i)
      // 前窄后宽，顶面后高前低，像一只真的鼠标
      const taper = 1.02 - 0.18 * Math.pow((uy + 1) / 2, 1.2)
      const dome = 0.88 + 0.12 * (1 - (uy + 1) / 2)
      let z = uz * (b.depth / 2) * dome
      if (z < -b.depth * 0.35) z = -b.depth / 2
      pos.setXYZ(i, ux * b.hx * taper, uy * b.hy, z)
    }
    geo.computeVertexNormals()
    const shell = new THREE.Mesh(geo, material(color, 0.42, 0.05, item.id))
    shell.castShadow = true
    shell.receiveShadow = true
    g.add(shell)

    // 顶面高度，用来把左右键做成贴着壳的曲面片
    const topZ = (x: number, y: number): number => {
      const uy = y / b.hy
      const taper = 1.02 - 0.18 * Math.pow((uy + 1) / 2, 1.2)
      const ux = x / (b.hx * taper)
      const q = 1 - ux * ux - uy * uy
      if (q <= 0) return 0
      return Math.sqrt(q) * (b.depth / 2) * (0.88 + 0.12 * (1 - (uy + 1) / 2))
    }

    // 左右键分缝：一条贴着拱背的细管，避免平面条带陷进壳里变成虚线
    {
      const pts: THREE.Vector3[] = []
      for (let j = 0; j <= 12; j++) {
        const y = 0.003 + (j / 12) * 0.039
        pts.push(new THREE.Vector3(0, y, topZ(0, y) + 0.0008))
      }
      const seam = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.0013, 6, false),
        material(0x59616d, 0.55),
      )
      seam.castShadow = false
      g.add(seam)
    }

    const dark = material(0x2f3338, 0.5)
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.01, 18), dark)
    wheel.rotation.z = Math.PI / 2
    wheel.position.set(0, 0.038, topZ(0, 0.038) - 0.0035)
    wheel.castShadow = false
    g.add(wheel)

    for (const s of [-1, 1]) {
      const btn = new THREE.Mesh(new RoundedBoxGeometry(0.003, 0.011, 0.006, 2, 0.0012), material(0x59616d, 0.55))
      btn.position.set(-b.hx + 0.001, s * 0.012, 0.001)
      btn.castShadow = false
      g.add(btn)
    }
    return g
  }

  /** 玉米：一根穗轴 + 满身玉米粒，不是一块带点点的黄板 */
  if (item.id === 'corn') {
    const r = b.hy
    const len = b.hx * 2
    const cobGeo = new THREE.CapsuleGeometry(r, Math.max(0.02, len - r * 2), 8, 24)
    cobGeo.rotateZ(Math.PI / 2)
    const cob = new THREE.Mesh(cobGeo, material(color, 0.62, 0.02, item.id))
    cob.castShadow = true
    cob.receiveShadow = true
    g.add(cob)

    const rows = 22
    const around = 22
    const kernelGeo = new THREE.SphereGeometry(1, 8, 6)
    const kernelMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.48, metalness: 0.02 })
    const kernels = new THREE.InstancedMesh(kernelGeo, kernelMat, rows * around)
    const dummy = new THREE.Object3D()
    const shades = [new THREE.Color(0xffd45c), new THREE.Color(0xf5c24a), new THREE.Color(0xffdf7c)]
    let n = 0
    for (let i = 0; i < rows; i++) {
      const x = -len / 2 + r * 0.38 + (i / (rows - 1)) * (len - r * 0.76)
      for (let j = 0; j < around; j++) {
        const a = (j / around) * Math.PI * 2 + i * 0.35
        const jitter = 0.9 + ((i * 7 + j * 11) % 5) * 0.05
        dummy.position.set(x, Math.cos(a) * r * 0.99, Math.sin(a) * r * 0.99)
        dummy.scale.set(0.0046 * jitter, 0.0036 * jitter, 0.0036 * jitter)
        dummy.updateMatrix()
        kernels.setMatrixAt(n, dummy.matrix)
        kernels.setColorAt(n, shades[(i + j * 2) % 3])
        n++
      }
    }
    kernels.castShadow = true
    kernels.instanceMatrix.needsUpdate = true
    g.add(kernels)

    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.011, 0.022, 10), material(0xb89a4a, 0.8))
    stalk.rotation.z = Math.PI / 2
    stalk.position.x = -len / 2 - 0.006
    g.add(stalk)
    return g
  }

  /** 瓶子：回转体瓶身 + 收颈 + 瓶盖 + 标签，躺下就是真瓶子 */
  if (item.id === 'bottle') {
    const r = b.hy
    const len = b.hx * 2
    const profile = [
      new THREE.Vector2(0.001, -len / 2),
      new THREE.Vector2(r * 0.55, -len / 2),
      new THREE.Vector2(r, -len / 2 + r * 0.35),
      new THREE.Vector2(r, len / 2 - 0.06),
      new THREE.Vector2(r * 0.62, len / 2 - 0.045),
      new THREE.Vector2(r * 0.45, len / 2 - 0.02),
      new THREE.Vector2(r * 0.47, len / 2),
      new THREE.Vector2(0.001, len / 2),
    ]
    const bodyGeo = new THREE.LatheGeometry(profile, 40)
    bodyGeo.rotateZ(-Math.PI / 2)
    const body = new THREE.Mesh(bodyGeo, material(color, 0.32, 0.03, item.id))
    body.castShadow = true
    body.receiveShadow = true
    g.add(body)

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.02, 30), material(0x3f6f8f, 0.4, 0.15))
    cap.rotation.z = Math.PI / 2
    cap.position.x = len / 2 + 0.009
    cap.castShadow = true
    g.add(cap)

    const label = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.006, r * 1.006, len * 0.42, 40, 1, true),
      surfaceMaterial('paper', 0xf2efe6, { roughness: 0.82, metalness: 0.01, repeat: [2, 1], bump: 0.0012 }),
    )
    label.rotation.z = Math.PI / 2
    label.material.side = THREE.DoubleSide
    g.add(label)
    return g
  }

  if (item.id === 'banana' || item.id === 'boomerang') {
    // 天然物件把轮廓圆滑掉
    g.add(extrude(b.points, b.depth, color, item.id === 'boomerang', item.id))
    return g
  }

  /** 保温杯：真圆柱 + 缩颈 + 杯盖，不再是一块挤出来的板 */
  if (item.id === 'thermos') {
    const r = b.depth / 2
    const len = b.hy * 2
    const bodyGeo = new THREE.CylinderGeometry(r, r * 0.97, len * 0.78, 40, 1, false)
    const body = new THREE.Mesh(bodyGeo, material(color, 0.42, 0.35, item.id))
    body.position.y = -len * 0.11
    body.castShadow = true
    body.receiveShadow = true
    g.add(body)
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r * 0.92, len * 0.06, 40), material(0xa85f3f, 0.4, 0.5))
    neck.position.y = len * 0.29
    neck.castShadow = true
    g.add(neck)
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.76, r * 0.76, len * 0.12, 40), material(0x394046, 0.45, 0.4))
    cap.position.y = len * 0.36
    cap.castShadow = true
    g.add(cap)
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.97, r * 0.94, 0.012, 40), material(0xa85f3f, 0.5, 0.3))
    foot.position.y = -len * 0.5
    g.add(foot)
    return g
  }

  /** 马克杯：回转体杯身 + 外置 C 形柄，杯轴沿 Z（躺平后正好立着） */
  if (item.id === 'mug') {
    const r = b.hx
    const h = b.depth
    const wall = Math.max(0.0038, r * 0.085)
    const bottom = h * 0.07
    const profile = [
      new THREE.Vector2(0.001, -h / 2),
      new THREE.Vector2(r * 0.9, -h / 2),
      new THREE.Vector2(r, -h / 2 + bottom),
      new THREE.Vector2(r, h / 2 - wall * 1.4),
      new THREE.Vector2(r - wall * 0.2, h / 2),
      new THREE.Vector2(r - wall, h / 2),
      new THREE.Vector2(r - wall, -h / 2 + bottom),
      new THREE.Vector2(0.001, -h / 2 + bottom),
    ]
    const cup = new THREE.Mesh(new THREE.LatheGeometry(profile, 48), material(color, 0.35, 0.02, item.id))
    cup.material.side = THREE.DoubleSide
    cup.castShadow = true
    cup.receiveShadow = true

    const pts = [
      new THREE.Vector3(r - wall, h * 0.25, 0),
      new THREE.Vector3(r + r * 0.28, h * 0.3, 0),
      new THREE.Vector3(r + r * 0.55, h * 0.2, 0),
      new THREE.Vector3(r + r * 0.68, 0, 0),
      new THREE.Vector3(r + r * 0.55, -h * 0.2, 0),
      new THREE.Vector3(r + r * 0.28, -h * 0.3, 0),
      new THREE.Vector3(r - wall, -h * 0.25, 0),
    ]
    const handle = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, Math.max(0.0055, r * 0.13), 8, false),
      material(color, 0.45, 0.02, item.id),
    )
    handle.castShadow = true

    const mug = new THREE.Group()
    mug.add(cup, handle)
    mug.rotation.x = Math.PI / 2
    g.add(mug)
    return g
  }

  /** 书本：闭合硬壳，封面只比纸页大 3 mm，书脊把上下封面连起来 */
  if (item.id === 'book') {
    const w = b.hx * 2
    const hgt = b.hy * 2
    const th = b.depth
    const pages = new THREE.Mesh(
      new RoundedBoxGeometry(w - 0.006, hgt - 0.006, th - 0.006, 3, 0.0015),
      surfaceMaterial('paper', 0xf6ecd8, { roughness: 0.92, metalness: 0.01, repeat: [2, 1], bump: 0.0015, noRough: true }),
    )
    pages.castShadow = true
    pages.receiveShadow = true
    g.add(pages)

    const coverMat = surfaceMaterial('cloth', color, { roughness: 0.74, metalness: 0.02, repeat: [2, 2], bump: 0.0028 })
    for (const s of [-1, 1]) {
      const cover = new THREE.Mesh(new RoundedBoxGeometry(w, hgt, 0.0045, 3, 0.0018), coverMat)
      cover.position.z = s * (th / 2 - 0.00225)
      cover.castShadow = true
      g.add(cover)
    }
    const spine = new THREE.Mesh(
      new RoundedBoxGeometry(0.01, hgt, th, 2, 0.002),
      surfaceMaterial('cloth', 0x39547e, { roughness: 0.78, repeat: [1, 2], bump: 0.0028 }),
    )
    spine.position.x = -b.hx + 0.005
    spine.castShadow = true
    g.add(spine)

    // 书签带：一小截红绸从下边缘探出来
    const ribbon = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.026, 0.0008), material(0xb23a3a, 0.75))
    ribbon.position.set(w * 0.1, -hgt / 2 - 0.002, th / 2 + 0.0004)
    g.add(ribbon)

    // 封面压印：两道很浅的横线，平看只是一条暗纹
    const foil = material(0x2e4667, 0.6)
    for (const yy of [-hgt * 0.3, -hgt * 0.24]) {
      const line = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 0.0018, 0.0006), foil)
      line.position.set(w * 0.02, yy, th / 2 + 0.0003)
      g.add(line)
    }
    return g
  }

  /** 弹簧：一根真正盘起来的钢簧，落地靠弹性乱跳 */
  if (item.id === 'spring') {
    const pts: THREE.Vector3[] = []
    const N = 180
    const coilR = b.hy * 0.78
    const halfX = b.hx * 0.86
    for (let i = 0; i <= N; i++) {
      const t = i / N
      const a = Math.PI * 2 * 6 * t
      pts.push(new THREE.Vector3(-halfX + 2 * halfX * t, Math.cos(a) * coilR, Math.sin(a) * coilR))
    }
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 220, 0.011, 8, false),
      material(color, 0.28, 0.72, item.id),
    )
    tube.castShadow = true
    tube.receiveShadow = true
    g.add(tube)
    const capMat = material(0xd8dde4, 0.24, 0.8)
    for (const p of [pts[0], pts[N]]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), capMat)
      cap.position.copy(p)
      cap.castShadow = true
      g.add(cap)
    }
    return g
  }

  // 方盒类：方盒 / 拖鞋 / 骰子 / 遥控器 / 鼠标 / 面包
  const radius =
    item.id === 'slipper' ? 0.05
    : item.id === 'dice' ? 0.018
    : item.id === 'remote' ? 0.012
    : item.id === 'bread' ? 0.045
    : 0.022
  const geo = new RoundedBoxGeometry(Math.max(0.02, b.hx * 2), Math.max(0.02, b.hy * 2), Math.max(0.02, b.depth), 4, radius)
  const box = new THREE.Mesh(geo, material(color, item.id === 'slipper' ? 0.85 : 0.62, 0.05, item.id))
  box.castShadow = true
  box.receiveShadow = true
  g.add(box)
  if (item.id === 'dice') {
    // 六个面各自的点数，按真实骰子排（对面加起来是 7）
    const pip = material(0x2a2622, 0.42)
    const dot = new THREE.SphereGeometry(0.0115, 12, 8)
    const ax = b.hx
    const ay = b.hy
    const az = b.depth / 2
    const spread = 0.036
    const put = (face: 'x+' | 'x-' | 'y+' | 'y-' | 'z+' | 'z-', count: number) => {
      const layouts: Record<number, Array<[number, number]>> = {
        1: [[0, 0]],
        2: [[-1, -1], [1, 1]],
        3: [[-1, -1], [0, 0], [1, 1]],
        4: [[-1, -1], [-1, 1], [1, -1], [1, 1]],
        5: [[-1, -1], [-1, 1], [1, -1], [1, 1], [0, 0]],
        6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]],
      }
      for (const [u, v] of layouts[count]) {
        const d = new THREE.Mesh(dot, pip)
        if (face === 'z+' || face === 'z-') {
          d.position.set(u * spread, v * spread, (face === 'z+' ? 1 : -1) * (az - 0.001))
          d.scale.z = 0.25
        } else if (face === 'x+' || face === 'x-') {
          d.position.set((face === 'x+' ? 1 : -1) * (ax - 0.001), u * spread, v * spread)
          d.scale.x = 0.25
        } else {
          d.position.set(u * spread, (face === 'y+' ? 1 : -1) * (ay - 0.001), v * spread)
          d.scale.y = 0.25
        }
        g.add(d)
      }
    }
    put('z+', 1)
    put('z-', 6)
    put('x+', 2)
    put('x-', 5)
    put('y+', 3)
    put('y-', 4)
  }
  if (item.id === 'remote') {
    const btn = material(0xe8e3d8, 0.5)
    for (const k of [-0.055, 0, 0.055]) {
      const b1 = new THREE.Mesh(new RoundedBoxGeometry(0.032, 0.032, 0.006, 2, 0.004), btn)
      b1.position.set(k, 0, b.depth / 2 + 0.002)
      g.add(b1)
    }
  }
  if (item.id === 'bread') {
    const crust = new THREE.Mesh(
      new RoundedBoxGeometry(b.hx * 2 - 0.01, b.hy * 2 - 0.012, 0.022, 2, 0.01),
      surfaceMaterial('crust', 0xb87a3c, { roughness: 0.85, repeat: [2, 1], bump: 0.003 }),
    )
    crust.position.y = b.depth / 2 - 0.004
    crust.castShadow = true
    g.add(crust)
  }
  return g
}

