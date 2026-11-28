/**
 * 3D 舞台：Three.js 透视场景 + 2D HUD 叠层。
 * 两条赛道沿 Z 前后排开：靠近镜头（z 大）的是玩家，远一点的是 AI。
 * 场景 = 水平台板（两块对开翻板）+ 弯曲轨道 + 直道；物理不在这里，渲染只读 body 的位姿。
 */
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { CURVE, PLACEMENT, PLATE, SCENE, TRACK } from '../config'
import { curvePolyline, placeQuat, placeRestY } from '../level3d'
import type { ItemDef, ItemId, LaneRender, RenderState } from '../types'
import { FONT, pill } from '../render/view'
import { drawItemArt } from '../art'
import { buildItemMesh, itemBounds } from './item3d'
import { buildSoftMesh, buildSoftPreview, updateSoftMesh } from './softMesh'
import type { SoftBody3D } from '../soft/body'
import { ITEMS } from '../items'
import { setMaxAnisotropy, surfaceMaterial } from './textures'

const W = SCENE.laneWidth
const Z = SCENE.laneZ
const FLOOR_X0 = TRACK.back
const FLOOR_X1 = TRACK.end
const FLOOR_MID = (FLOOR_X0 + FLOOR_X1) / 2
const FLOOR_LEN = FLOOR_X1 - FLOOR_X0

/** 三轴手柄的臂长（米） */
const GIZMO = { arm: 0.46, shaft: 0.34, head: 0.44 }

/** 算机位用的探针相机（复用，不参与渲染） */
const FIT_CAM = new THREE.PerspectiveCamera(26, 1, 0.1, 400)

/** 取景用的真实轮廓点：只框有东西的地方，不框「空气角」 */
const FRAME_POINTS: THREE.Vector3[] = (() => {
  const pts: THREE.Vector3[] = []
  for (const z0 of SCENE.laneZ) {
    for (const dz of [-SCENE.laneWidth / 2 - 0.12, SCENE.laneWidth / 2 + 0.05]) {
      pts.push(new THREE.Vector3(PLATE.x0 - 0.06, PLATE.y + 0.16, z0 + dz))
      pts.push(new THREE.Vector3(PLATE.x0 - 0.11, 0, z0 + dz))
      pts.push(new THREE.Vector3(CURVE.x1, 0.1, z0 + dz))
      pts.push(new THREE.Vector3(TRACK.end, 0.06, z0 + dz))
    }
  }
  return pts
})()

/** 点到线段的距离（像素空间，用来做轴拾取） */
function pointSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  const t = len2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t))
}

/** 滑道统一剖面：一块 DECK 厚的木板 + 一圈 RAIL_T 厚、CURVE.wall 高的挡边，从竖直段一直铺到直道末端 */
const DECK = 0.07
const RAIL_T = 0.05

/** 滑道统一配色：滑道面（台板下方 → 弯 → 直道）同一块木头，护栏/挡墙同一圈边色 */
const COL = {
  floor: 0xc9bda9,
  floorSide: 0xb99a76,
  rail: 0xb98b58,
  plate: 0xe0b07c,
  plateEdge: 0xb98b58,
  curve: 0xefcfa0,
  curveSide: 0xb98b58,
  track: 0xefcfa0,
  bump: 0xc9c2b2,
  mat: 0xf3c9d8,
}

/** 走木纹的色号：台板、滑道、护栏、直道、地面都带同一套木头纹理 */
const WOODS = new Set([COL.floor, COL.floorSide, COL.rail, COL.plate, COL.plateEdge, COL.curve, COL.curveSide, COL.track, 0xe9dbc6])

function mat(color: number, rough = 0.8, metal = 0): THREE.MeshStandardMaterial {
  if (WOODS.has(color)) {
    return surfaceMaterial('wood', color, { roughness: rough, metalness: metal, repeat: [2, 2], noRough: true })
  }
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })
}

function box(
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number,
  rotZ = 0,
  receive = true,
  cast = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color))
  // 大块木面按真实尺寸铺贴图：贴图一格 ≈ 0.95 m，木纹不会被拉成塑料条
  if (WOODS.has(color) && Math.min(w, h, d) > 0.03) {
    const rx = Math.max(1, Math.round(w / 0.95))
    const ry = Math.max(1, Math.round(Math.max(h, d) / 0.95))
    mesh.material = surfaceMaterial('wood', color, { roughness: 0.78, repeat: [rx, ry], noRough: true })
  }
  mesh.position.set(x, y, z)
  mesh.rotation.z = rotZ
  mesh.castShadow = cast
  mesh.receiveShadow = receive
  return mesh
}

/**
 * 沿剖面法线偏移一条折线：垂直段也能得到正确的厚度，不会三角形自交。
 * 法线约定与物理一致：n = (sin ang, −cos ang)，指向「实体侧」。
 */
function offsetPolyline(pts: { x: number; y: number }[], d: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = []
  const norm = (ax: number, ay: number, bx: number, by: number) => {
    const ang = Math.atan2(by - ay, bx - ax)
    return { nx: Math.sin(ang), ny: -Math.cos(ang) }
  }
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const a = i === 0 ? norm(p.x, p.y, pts[1].x, pts[1].y) : norm(pts[i - 1].x, pts[i - 1].y, p.x, p.y)
    const b =
      i === pts.length - 1
        ? a
        : norm(p.x, p.y, pts[i + 1].x, pts[i + 1].y)
    let nx = a.nx + b.nx
    let ny = a.ny + b.ny
    const len = Math.hypot(nx, ny) || 1
    nx /= len
    ny /= len
    out.push({ x: p.x + nx * d, y: p.y + ny * d })
  }
  return out
}

/** 沿剖面法线推出侧墙（朝外/朝上），垂直段就是朝 +x 的那面 */
function offsetOutward(pts: { x: number; y: number }[], d: number): { x: number; y: number }[] {
  const inner = offsetPolyline(pts, d)
  return inner.map((p, i) => ({ x: pts[i].x + (pts[i].x - p.x), y: pts[i].y + (pts[i].y - p.y) }))
}

export class StageRenderer {
  private canvas: HTMLCanvasElement
  private hud: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private three: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera: THREE.PerspectiveCamera
  private raycaster = new THREE.Raycaster()
  private items: [Record<ItemId, THREE.Group>, Record<ItemId, THREE.Group>]
  private ghosts: [Record<ItemId, THREE.Group>, Record<ItemId, THREE.Group>]
  private marks: [THREE.Sprite, THREE.Sprite]
  private leaves: [THREE.Group, THREE.Group][] = []
  private leafParts: [THREE.Mesh, THREE.Mesh][] = []
  /** 台板底下的垫板：随翻板一起淡出，不然松手后顶上还留着「平台」 */
  private baseParts: THREE.Mesh[] = []
  private ghostId: [ItemId | null, ItemId | null] = [null, null]
  private shownId: [ItemId | null, ItemId | null] = [null, null]
  /** 软体的动态网格（每条道最多一件），和 items 里的静态网格二选一显示 */
  private soft: [THREE.Mesh | null, THREE.Mesh | null] = [null, null]
  private softItem: [ItemId | null, ItemId | null] = [null, null]
  /** 物品底下的接触阴影：跟着物品走、按离地高度淡出，补上实时阴影缺的那口「贴地感」 */
  private blobs: [THREE.Mesh, THREE.Mesh]
  /** 平移手柄：X 沿赛道 / Z 横向（高度不可调，所以没有 Y） */
  private gizmo = new THREE.Group()
  private axisDirs = {
    x: new THREE.Vector3(1, 0, 0),
    z: new THREE.Vector3(0, 0, 1),
  }
  /** 0 = 全景机位，1 = 推近到台面 */
  private blend = 0
  private wideRig = { pos: new THREE.Vector3(3.4, 4.6, 9.4), target: new THREE.Vector3(3.1, 1.15, 0), fov: 26 }
  /** 摆放机位：只框住自己这块台面（正对 + 略微俯视），远道整个不进画 */
  private placeRig = { pos: new THREE.Vector3(-3.15, 7.45, SCENE.laneZ[1]), target: new THREE.Vector3(0.2, 4.75, SCENE.laneZ[1]), fov: 38 }
  /** 比赛跟拍（画中画）：1:1 小物件在全景里只有几像素，单独给一个近景 */
  private closeCam = new THREE.PerspectiveCamera(38, 1, 0.02, 30)
  private closeFocus = new THREE.Vector3(0, 0.2, SCENE.laneZ[1])
  private closeReady = false
  private closeRect = { x: 0, y: 0, w: 0, h: 0 }
  private closeLabel = ''
  private dragAxis: 'x' | 'z' | null = null
  private dragDir = new THREE.Vector2(0, -1)
  private dragFrom = new THREE.Vector2()
  private dragLen = 60
  private w = 1
  private h = 1
  private dpr = 1
  private t = 0
  private shake: [number, number] = [0, 0]
  private cameraBase = new THREE.Vector3(3.4, 4.6, 9.4)
  private target = new THREE.Vector3(2.35, 0.95, 0)

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.three = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false })
    this.three.shadowMap.enabled = true
    this.three.shadowMap.type = THREE.PCFShadowMap
    this.three.toneMapping = THREE.ACESFilmicToneMapping
    this.three.toneMappingExposure = 0.98
    this.scene.background = new THREE.Color('#f7f0e5')
    // 贴图清晰度：各向异性按显卡上限给满，斜看台面不会糊成一片
    setMaxAnisotropy(Math.min(8, this.three.capabilities.getMaxAnisotropy()))
    // 环境反射：金属罐、保温杯、塑料需要一层真实的高光环境，不然永远是平涂色块
    const pmrem = new THREE.PMREMGenerator(this.three)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.24
    pmrem.dispose()

    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 80)
    this.camera.position.copy(this.cameraBase)
    this.camera.lookAt(this.target)

    this.hud = document.createElement('canvas')
    this.hud.className = 'stage-hud'
    canvas.parentElement?.appendChild(this.hud)
    const ctx = this.hud.getContext('2d')
    if (!ctx) throw new Error('HUD Canvas 2D 不可用')
    this.ctx = ctx

    this.buildLights()
    this.buildTable()
    this.buildGizmo()
    for (const lane of [0, 1]) this.scene.add(this.buildLane(lane as 0 | 1))

    this.items = [
      this.buildItemSet(0, false) as Record<ItemId, THREE.Group>,
      this.buildItemSet(1, false) as Record<ItemId, THREE.Group>,
    ]
    this.ghosts = [
      this.buildItemSet(0, true) as Record<ItemId, THREE.Group>,
      this.buildItemSet(1, true) as Record<ItemId, THREE.Group>,
    ]
    this.marks = [this.makeMark(0), this.makeMark(1)]
    this.blobs = [this.makeBlob(), this.makeBlob()]

    this.resize()
    if (import.meta.env.DEV) (window as unknown as { __stage?: StageRenderer }).__stage = this
  }

  private buildTable(): void {
    const table = new THREE.Mesh(new THREE.PlaneGeometry(34, 26), mat(0xe9dbc6, 0.95))
    table.material = surfaceMaterial('wood', 0xe9dbc6, { roughness: 0.95, repeat: [14, 11], noRough: true })
    table.rotation.x = -Math.PI / 2
    table.position.set(4.4, -0.34, 0)
    // 桌面只是背景，但平台落在桌面上的那圈影子是「站稳」的凭据，必须留着
    table.receiveShadow = true
    this.scene.add(table)
  }

  /** 台面操纵器：只有两根平移轴 —— X 沿赛道（红）/ Z 横向（蓝）；高度不给调，永远贴着台面 */
  private buildGizmo(): void {
    const defs: Array<{ axis: 'x' | 'z'; color: number; rot: THREE.Euler }> = [
      { axis: 'x', color: 0xff5c39, rot: new THREE.Euler(0, 0, -Math.PI / 2) },
      { axis: 'z', color: 0x3a7bd5, rot: new THREE.Euler(Math.PI / 2, 0, 0) },
    ]
    for (const def of defs) {
      const dir = this.axisDirs[def.axis]
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, GIZMO.shaft, 10), mat(def.color, 0.4))
      shaft.position.copy(dir).multiplyScalar(GIZMO.shaft / 2 + 0.02)
      shaft.setRotationFromEuler(def.rot)
      shaft.castShadow = false
      const head = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.14, 12), mat(def.color, 0.4))
      head.position.copy(dir).multiplyScalar(GIZMO.head)
      head.setRotationFromEuler(def.rot)
      head.castShadow = false
      this.gizmo.add(shaft, head)
    }
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), mat(0xfff3df, 0.32))
    knob.castShadow = false
    this.gizmo.add(knob)
    this.gizmo.visible = false
    this.scene.add(this.gizmo)
  }

  private buildLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xfff8ec, 0xb8a48c, 0.72))
    const sun = new THREE.DirectionalLight(0xfff3df, 1.85)
    sun.position.set(6.0, 10.5, 8.0)
    sun.target.position.set(4, 0, 0)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.left = -10
    sun.shadow.camera.right = 10
    sun.shadow.camera.top = 11
    sun.shadow.camera.bottom = -8
    sun.shadow.camera.near = 0.5
    sun.shadow.camera.far = 36
    sun.shadow.bias = -0.0008
    this.scene.add(sun)
    this.scene.add(sun.target)
    // 台板正下方那面竖直滑道整段都在阴影里，从镜头这一侧补一盏无影低光，不然只剩一团黑
    const fill = new THREE.DirectionalLight(0xfff2e0, 0.75)
    fill.position.set(-9.0, 3.6, 3.0)
    fill.target.position.set(0.0, 3.2, 0)
    fill.castShadow = false
    this.scene.add(fill)
    this.scene.add(fill.target)
  }

  /** 弯道剖面挤出的「厚壳」几何（渲染用，与物理 trimesh 同一条折线） */
  private curveShell(): THREE.Mesh {
    const pts = curvePolyline()
    const inner = offsetPolyline(pts, DECK)
    const shape = new THREE.Shape()
    shape.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x, pts[i].y)
    for (let i = inner.length - 1; i >= 0; i--) shape.lineTo(inner[i].x, inner[i].y)
    shape.closePath()
    const geo = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false })
    geo.translate(0, 0, -W / 2)
    const mesh = new THREE.Mesh(geo, surfaceMaterial('wood', COL.curve, { roughness: 0.75, repeat: [1, 1], noRough: true }))
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }

  /** 弯道两侧挡墙（跟随曲面的窄条，竖直段会立成两片挡板） */
  private curveWall(side: -1 | 1): THREE.Mesh {
    const pts = curvePolyline()
    const outer = offsetOutward(pts, CURVE.wall)
    const shape = new THREE.Shape()
    shape.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i].x, pts[i].y)
    for (let i = outer.length - 1; i >= 0; i--) shape.lineTo(outer[i].x, outer[i].y)
    shape.closePath()
    const geo = new THREE.ExtrudeGeometry(shape, { depth: RAIL_T, bevelEnabled: false })
    geo.translate(0, 0, side * (W / 2) - RAIL_T / 2)
    const mesh = new THREE.Mesh(geo, surfaceMaterial('wood', COL.curveSide, { roughness: 0.78, repeat: [1, 1], noRough: true }))
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  }

  private buildLane(lane: 0 | 1): THREE.Group {
    const g = new THREE.Group()
    const z = Z[lane]

    // 地面
    g.add(box(FLOOR_LEN, 0.3, W + 0.2, COL.floor, FLOOR_MID, -0.15, z))
    // 直道：跟弯道同一种木板（顶面 y≈0.003，板往下挂 DECK 厚），一眼看出来是一条连续的长轨
    const trackLen = TRACK.end - CURVE.x1
    g.add(box(trackLen, DECK, W, COL.track, CURVE.x1 + trackLen / 2, 0.003 - DECK / 2, z, 0, false, false))
    // 直道两侧挡边：跟弯道挡墙同一高度、同一厚度
    const railX0 = CURVE.x1
    const railX1 = TRACK.end
    const railMid = (railX0 + railX1) / 2
    for (const side of [-1, 1]) {
      g.add(box(railX1 - railX0, CURVE.wall, RAIL_T, COL.rail, railMid, CURVE.wall / 2, z + side * W / 2, 0, false, false))
    }
    // 尽头挡板：和挡边同色同材质，把直道封住（物理端也是同样尺寸）
    g.add(box(0.1, 0.44, W, COL.rail, TRACK.end + 0.05, 0.22, z, 0, true))
    g.add(box(0.14, 0.03, W, COL.plateEdge, TRACK.end + 0.05, 0.455, z, 0, false))
    // 米刻度（从弯道出口开始，每米一条）
    for (let d = Math.ceil(railX0); d <= TRACK.end - 1; d++) {
      if (d % 2 === 0) {
        g.add(box(0.014, 0.0012, W, 0xb99a76, d, 0.0036, z, 0, false, false))
      }
    }

    // 弯曲轨道 + 侧墙
    const shell = this.curveShell()
    shell.position.z = z
    g.add(shell)
    for (const side of [-1, 1] as const) {
      const wall = this.curveWall(side)
      wall.position.z = z
      g.add(wall)
    }

    // 直道上什么也不摆：就是一条干净的长轨

    // 高台支架：两根立柱站在台板后缘外侧（避开滑道），一根横梁托住台板
    const postH = PLATE.y - PLATE.thickness
    const postX = PLATE.x0 - 0.28
    const postZ = PLATE.width / 2 + 0.14
    for (const s of [-1, 1]) {
      g.add(box(0.16, postH, 0.16, COL.plateEdge, postX, postH / 2, z + s * postZ))
    }
    g.add(box(0.26, 0.14, PLATE.width + 0.5, COL.plateEdge, PLATE.x0 - 0.24, postH - 0.07, z))
    // 台板底下那层垫板：开门时跟翻板一起淡出，否则松完手顶上还留着一块「平台」
    const baseSlab = box(PLATE.x1 - PLATE.x0 + 0.16, PLATE.thickness * 0.6, PLATE.width + 0.22, COL.plateEdge, 0, PLATE.y - PLATE.thickness * 1.1, z)
    g.add(baseSlab)
    this.baseParts.push(baseSlab)
    const half = (PLATE.x1 - PLATE.x0) / 2
    const near = new THREE.Group()
    near.position.set(PLATE.x1, PLATE.y, z)
    const nearLeaf = box(half, PLATE.thickness, PLATE.width, COL.plate, -half / 2, -PLATE.thickness / 2, 0)
    near.add(nearLeaf)
    g.add(near)

    const far = new THREE.Group()
    far.position.set(PLATE.x0, PLATE.y, z)
    const farLeaf = box(half, PLATE.thickness, PLATE.width, COL.plate, half / 2, -PLATE.thickness / 2, 0)
    far.add(farLeaf)
    g.add(far)

    this.leaves.push([far, near])
    this.leafParts.push([farLeaf, nearLeaf])
    return g
  }

  private buildItemSet(lane: 0 | 1, ghost: boolean): Record<ItemId, THREE.Group> {
    const set = {} as Record<ItemId, THREE.Group>
    for (const item of ITEMS) {
      // 软体用静止姿态的软网格：摆放预览和松手后的形状必须是同一个
      const mesh = (item.soft ? (buildSoftPreview(item) as unknown as THREE.Group) : buildItemMesh(item))
      mesh.visible = false
      if (ghost) {
        mesh.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            const m = (o.material as THREE.MeshStandardMaterial).clone()
            m.transparent = true
            m.opacity = 0.55
            m.depthWrite = false
            o.material = m
            o.castShadow = false
          }
        })
      }
      this.scene.add(mesh)
      set[item.id] = mesh
    }
    return set
  }

  private makeMark(lane: 0 | 1): THREE.Sprite {
    const c = document.createElement('canvas')
    c.width = 128
    c.height = 128
    const g = c.getContext('2d')!
    g.fillStyle = 'rgba(255,255,255,0.92)'
    g.beginPath()
    g.arc(64, 64, 52, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = '#241f1a'
    g.lineWidth = 6
    g.stroke()
    g.fillStyle = '#241f1a'
    g.font = `800 62px ${FONT}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('?', 64, 66)
    const tex = new THREE.CanvasTexture(c)
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }))
    sprite.scale.set(0.42, 0.42, 1)
    sprite.position.set(0, 0, Z[lane])
    sprite.visible = false
    this.scene.add(sprite)
    return sprite
  }

  /** 全景机位：把「两块台板 + 弯道口 + 两条直道末端」的真实轮廓点框进画面（任何画幅都自适应） */
  private fitCamera(): void {
    const aspect = Math.max(0.6, this.w / this.h)
    const pitch = (26 * Math.PI) / 180
    // 竖屏时把机位绕 Y 轴偏一点：长赛道斜着穿过竖画幅，比横着摆更占地方
    const ratio = this.w / this.h
    const yaw = ratio < 1.05 ? 0.62 : ratio < 1.45 ? 0.34 : 0
    const tx = 4.9
    const ty = 1.3
    /** 以目标点为原点、按俯仰 + 偏航算出的机位偏移 */
    const offset = (d: number): { x: number; y: number; z: number } => {
      const oy = d * Math.sin(pitch)
      const oz = d * Math.cos(pitch)
      return { x: oz * Math.sin(yaw), y: oy, z: oz * Math.cos(yaw) }
    }
    const fits = (d: number): boolean => {
      const cam = FIT_CAM
      const off = offset(d)
      cam.fov = this.wideRig.fov
      cam.aspect = aspect
      cam.position.set(tx - 0.15 + off.x, ty + off.y, off.z)
      cam.lookAt(tx, ty, 0)
      cam.updateMatrixWorld()
      cam.updateProjectionMatrix()
      return FRAME_POINTS.every((p) => {
        const v = p.clone().project(cam)
        return Math.abs(v.x) <= 0.97 && Math.abs(v.y) <= 0.97 && v.z < 1
      })
    }
    let lo = 5
    let hi = 90
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2
      if (fits(mid)) hi = mid
      else lo = mid
    }
    const d = hi
    const off = offset(d)
    this.wideRig.target.set(tx, ty, 0)
    this.wideRig.pos.set(tx - 0.15 + off.x, ty + off.y, off.z)
    this.cameraBase.copy(this.wideRig.pos)
    this.target.copy(this.wideRig.target)
    const s = this.blend * this.blend * (3 - 2 * this.blend)
    this.camera.position.lerpVectors(this.wideRig.pos, this.placeRig.pos, s)
    this.camera.fov = this.wideRig.fov + (this.placeRig.fov - this.wideRig.fov) * s
    this.camera.updateProjectionMatrix()
    this.camera.lookAt(
      this.wideRig.target.x + (this.placeRig.target.x - this.wideRig.target.x) * s,
      this.wideRig.target.y + (this.placeRig.target.y - this.wideRig.target.y) * s,
      this.wideRig.target.z + (this.placeRig.target.z - this.wideRig.target.z) * s,
    )
  }

  resize(): void {
    // 量外层容器而不是画布本身：画布是 100%/100% 的，容器被 dock 挤动时画布 rect 会滞后一帧
    const host = this.canvas.parentElement
    const rect = this.canvas.getBoundingClientRect()
    const w = Math.max(1, host ? host.clientWidth : rect.width)
    const h = Math.max(1, host ? host.clientHeight : rect.height)
    // 清晰度与帧率的折中：高 DPI 屏按 1.5× 渲染（比 1× 锐、比 2× 省约 44% 像素）
    this.dpr = Math.min(1.5, window.devicePixelRatio || 1)
    this.w = w
    this.h = h
    this.three.setPixelRatio(this.dpr)
    this.three.setSize(this.w, this.h, false)
    this.camera.aspect = this.w / this.h
    this.camera.updateProjectionMatrix()
    this.closeCam.aspect = Math.max(0.8, this.w / this.h)
    this.closeCam.updateProjectionMatrix()
    this.hud.width = Math.round(this.w * this.dpr)
    this.hud.height = Math.round(this.h * this.dpr)
    this.fitCamera()
  }

  hitLane(x: number, y: number): 0 | 1 | -1 {
    const rect = this.canvas.getBoundingClientRect()
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return -1
    return 1
  }

  /** 拾取操纵器：屏幕空间里比「指针到两根投影轴段」的距离，短轴也能点中 */
  axisHit(clientX: number, clientY: number): 'x' | 'z' | null {
    if (!this.gizmo.visible) return null
    const rect = this.canvas.getBoundingClientRect()
    const px = clientX - rect.left
    const py = clientY - rect.top
    let best: 'x' | 'z' | null = null
    let bestDist = 13
    // 中心小球附近留给「台面拖拽」，免得一点就变成轴拖
    const [cx, cy] = this.canvasPoint(this.gizmo.position, rect)
    if (Math.hypot(px - cx, py - cy) < 12) return null
    for (const axis of ['x', 'z'] as const) {
      const [ax, ay] = this.canvasPoint(this.gizmo.position, rect)
      const [bx, by] = this.canvasPoint(
        this.gizmo.position.clone().addScaledVector(this.axisDirs[axis], GIZMO.arm),
        rect,
      )
      const dist = pointSegment(px, py, ax, ay, bx, by)
      if (dist < bestDist) {
        bestDist = dist
        best = axis
      }
    }
    return best
  }

  /** 开始沿某根轴拖拽：按「屏幕上这根轴 1 米有多长」换算，轴再短也不会乱蹦 */
  beginAxisDrag(axis: 'x' | 'z', clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect()
    const [ax, ay] = this.canvasPoint(this.gizmo.position, rect)
    const [bx, by] = this.canvasPoint(
      this.gizmo.position.clone().addScaledVector(this.axisDirs[axis], GIZMO.arm),
      rect,
    )
    const len = Math.hypot(bx - ax, by - ay)
    const dirX = len > 0.01 ? (bx - ax) / len : 0
    const dirY = len > 0.01 ? (by - ay) / len : -1
    // 投影太短（轴几乎正对相机）时压一下灵敏度：每米至少按 26 像素算
    this.dragAxis = axis
    this.dragLen = Math.max(len, 26) / GIZMO.arm
    this.dragDir.set(dirX, dirY)
    this.dragFrom.set(clientX, clientY)
  }

  /** 沿轴的世界位移（米），相对按下那一刻 */
  axisDrag(axis: 'x' | 'z', clientX: number, clientY: number): number {
    if (this.dragAxis !== axis) return 0
    const along = (clientX - this.dragFrom.x) * this.dragDir.x + (clientY - this.dragFrom.y) * this.dragDir.y
    return along / this.dragLen
  }

  private canvasPoint(v: THREE.Vector3, rect: DOMRect): [number, number] {
    const p = v.clone().project(this.camera)
    return [((p.x + 1) / 2) * rect.width, ((1 - p.y) / 2) * rect.height]
  }

  private ndcOf(clientX: number, clientY: number): THREE.Vector2 {
    const rect = this.canvas.getBoundingClientRect()
    return new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
  }

  /** 屏幕 → 台面平面：返回落点 x 与相对赛道的 z（未夹取，交给调用方夹） */
  screenToWorld(lane: 0 | 1, x: number, y: number): { x: number; z: number } {
    this.raycaster.setFromCamera(this.ndcOf(x, y), this.camera)
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PLATE.y)
    const point = new THREE.Vector3()
    const hit = this.raycaster.ray.intersectPlane(plane, point)
    if (!hit) return { x: PLACEMENT.defaultX, z: PLACEMENT.defaultZ }
    return { x: point.x, z: point.z - Z[lane] }
  }

  shakeLane(lane: 0 | 1, amount: number): void {
    this.shake[lane] = Math.max(this.shake[lane], Math.min(6, amount))
  }

  private project(lane: 0 | 1, x: number, y: number, z?: number): [number, number] {
    const v = new THREE.Vector3(x, y, z === undefined ? Z[lane] : Z[lane] + z).project(this.camera)
    return [((v.x + 1) / 2) * this.w, ((1 - v.y) / 2) * this.h]
  }

  private ppmAt(lane: 0 | 1, x: number, y: number): number {
    const a = this.project(lane, x, y)
    const b = this.project(lane, x + 1, y)
    return Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
  }

  /** 物品底下的接触阴影贴片：一张径向渐变，随离地高度淡出 */
  private makeBlob(): THREE.Mesh {
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d')
    if (!g) throw new Error('Canvas 2D 不可用')
    const grad = g.createRadialGradient(64, 64, 3, 64, 64, 62)
    grad.addColorStop(0, 'rgba(42,30,18,0.9)')
    grad.addColorStop(0.42, 'rgba(42,30,18,0.52)')
    grad.addColorStop(1, 'rgba(42,30,18,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 128, 128)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    const material = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      opacity: 0.3,
    })
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material)
    mesh.rotation.x = -Math.PI / 2
    mesh.renderOrder = 2
    mesh.visible = false
    this.scene.add(mesh)
    return mesh
  }

  /** 每帧更新一条道的接触阴影：摆放态贴在台板上，落下来之后贴在道具面 */
  private syncBlob(index: 0 | 1, lane: LaneRender): void {
    const blob = this.blobs[index]
    const ghost = lane.ghost
    const item = lane.item ?? ghost?.item
    if (!item || lane.hidden) {
      blob.visible = false
      return
    }
    const b = itemBounds(item)
    if (!lane.body) {
      if (!ghost) {
        blob.visible = false
        return
      }
      blob.visible = true
      blob.position.set(ghost.x, PLATE.y + 0.004, Z[index] + ghost.z)
      blob.scale.set(b.hx * 2.6, b.hy * 2.6, 1)
      ;(blob.material as THREE.MeshBasicMaterial).opacity = 0.34
      return
    }
    const p = lane.body.position
    const onPlate = p.y > PLATE.y - 0.22 && p.x > PLATE.x0 - 0.1 && p.x < PLATE.x1 + 0.1
    const ground = onPlate ? PLATE.y + 0.004 : 0.012
    const height = Math.max(0, p.y - ground)
    const fade = THREE.MathUtils.clamp(1 - height / 1.25, 0, 1)
    blob.visible = fade > 0.02
    blob.position.set(p.x, ground, p.z)
    blob.scale.set(b.hx * 2.6, b.hy * 2.6, 1)
    ;(blob.material as THREE.MeshBasicMaterial).opacity = 0.32 * fade * fade
  }

  private syncLane(index: 0 | 1, lane: LaneRender): void {
    const set = this.items[index]
    const ghostSet = this.ghosts[index]
    const soft = lane.body && lane.body.kind === 'soft' ? lane.body : null
    if (lane.item) {
      if (this.shownId[index] !== lane.item.id) {
        for (const key of Object.keys(set)) set[key as ItemId].visible = false
        this.shownId[index] = lane.item.id
      }
      if (soft) {
        set[lane.item.id].visible = false
        this.syncSoft(index, lane.item, soft, lane.hidden)
      } else {
        this.hideSoft(index)
        const mesh = set[lane.item.id]
        mesh.visible = !lane.hidden
        if (lane.body) {
          const p = lane.body.position
          mesh.position.set(p.x, p.y, p.z)
          const q = lane.body.quaternion
          mesh.quaternion.set(q.x, q.y, q.z, q.w)
        }
      }
      const mark = this.marks[index]
      mark.visible = lane.hidden && !!lane.body
      if (lane.body) mark.position.set(lane.body.position.x, lane.body.position.y + 0.42, lane.body.position.z)
    } else {
      if (this.shownId[index]) {
        for (const key of Object.keys(set)) set[key as ItemId].visible = false
        this.shownId[index] = null
      }
      this.hideSoft(index)
      this.marks[index].visible = false
    }

    // 放置预览（两条道都有：AI 也在台板上摆了一件）
    const ghost = lane.ghost
    if (ghost) {
      if (this.ghostId[index] !== ghost.item.id) {
        for (const key of Object.keys(ghostSet)) ghostSet[key as ItemId].visible = false
        this.ghostId[index] = ghost.item.id
      }
      const g = ghostSet[ghost.item.id]
      const q = placeQuat(ghost.yawDeg, ghost.pitchDeg, ghost.rollDeg)
      g.visible = true
      g.position.set(ghost.x, placeRestY(ghost.item, q), Z[index] + ghost.z)
      g.quaternion.set(q.x, q.y, q.z, q.w)
    } else if (this.ghostId[index]) {
      for (const key of Object.keys(ghostSet)) ghostSet[key as ItemId].visible = false
      this.ghostId[index] = null
    }
    this.syncBlob(index, lane)
  }

  /**
   * 软体：每条道一个动态网格，顶点每帧从求解器抄。
   * 网格放在 (0, 0, laneZ) 处，顶点是「相对赛道中线」的世界坐标，所以换道不用重建。
   */
  private syncSoft(index: 0 | 1, item: ItemDef, body: SoftBody3D, hidden: boolean): void {
    let mesh = this.soft[index]
    if (!mesh || this.softItem[index] !== item.id) {
      if (mesh) this.scene.remove(mesh)
      mesh = buildSoftMesh(item)
      mesh.position.set(0, 0, Z[index])
      this.scene.add(mesh)
      this.soft[index] = mesh
      this.softItem[index] = item.id
    }
    mesh.visible = !hidden
    updateSoftMesh(mesh, body.renderPos)
  }

  private hideSoft(index: 0 | 1): void {
    const mesh = this.soft[index]
    if (mesh) mesh.visible = false
  }

  render(state: RenderState, dt: number): void {
    // 每次画之前校一下尺寸：相机推进/面板开合都会改舞台高度，等 RO 会慢一帧、画面被拉扁
    const host = this.canvas.parentElement
    if (host && (Math.abs(host.clientWidth - this.w) > 1 || Math.abs(host.clientHeight - this.h) > 1)) {
      this.resize()
    }
    this.t += dt
    for (let i = 0; i < 2; i++) this.shake[i] = this.shake[i] * Math.exp(-6 * dt)
    this.updateCamera(dt, state)
    this.animateDoors(state.door)
    this.syncLane(0, state.ai)
    this.syncLane(1, state.player)
    const ghost = state.player.ghost
    this.gizmo.visible = !!ghost && state.phase === 'place'
    if (ghost) {
      const q = placeQuat(ghost.yawDeg, ghost.pitchDeg, ghost.rollDeg)
      this.gizmo.position.set(ghost.x, placeRestY(ghost.item, q), Z[1] + ghost.z)
    }
    this.three.render(this.scene, this.camera)
    this.drawCloseUp(state, dt)
    this.drawHud(state)
  }

  /** 比赛/摆放时左下角画中画：全景和 1:1 特写同屏，小物件不会小到看不见。 */
  private drawCloseUp(state: RenderState, dt: number): void {
    const lane = state.player
    const body = lane.body
    let item: ItemDef | null = null
    let label = ''
    let target: THREE.Vector3 | null = null

    if (state.phase === 'place' && lane.ghost) {
      const g = lane.ghost
      const q = placeQuat(g.yawDeg, g.pitchDeg, g.rollDeg)
      target = new THREE.Vector3(g.x, placeRestY(g.item, q) + 0.02, Z[1] + g.z)
      item = g.item
      label = '特写'
    } else if (state.phase === 'race' && body && !lane.hidden) {
      const p = body.position
      target = new THREE.Vector3(p.x, p.y + 0.02, p.z)
      item = lane.item
      label = '跟拍'
    }

    if (!target || !item) {
      this.closeReady = false
      this.closeLabel = ''
      this.closeRect.w = 0
      return
    }
    if (this.closeLabel !== label) {
      this.closeReady = false
      this.closeLabel = label
    }
    if (!this.closeReady) {
      this.closeFocus.copy(target)
      this.closeReady = true
    }
    this.closeFocus.lerp(target, 1 - Math.exp(-10 * dt))
    const b = itemBounds(item)
    const size = Math.max(0.04, b.hx * 2, b.hy * 2, b.depth)
    const dist = Math.min(1.65, Math.max(0.55, size * 6))
    this.closeCam.position.set(
      this.closeFocus.x - dist * 0.72,
      Math.max(0.28, this.closeFocus.y + dist * 0.42),
      this.closeFocus.z + dist * 0.78,
    )
    this.closeCam.lookAt(this.closeFocus.x, this.closeFocus.y + 0.01, this.closeFocus.z)

    const pw = Math.max(180, Math.min(360, this.w * 0.28))
    const ph = Math.round(pw * 0.72)
    const margin = 18
    const x = margin
    const y = this.h - ph - margin
    this.closeRect = { x, y, w: pw, h: ph }
    this.closeCam.aspect = pw / ph
    this.closeCam.updateProjectionMatrix()

    this.three.setScissorTest(true)
    // WebGL 的 viewport 原点在左下角，画中画贴底边。
    this.three.setViewport(x, margin, pw, ph)
    this.three.setScissor(x, margin, pw, ph)
    this.three.autoClear = false
    this.three.clearDepth()
    this.three.render(this.scene, this.closeCam)
    this.three.autoClear = true
    this.three.setScissorTest(false)
    this.three.setViewport(0, 0, this.w, this.h)
  }

  /** 机位在「全景」与「推近台面」之间平滑过渡：摆放时推进，松手后退回全景看全程 */
  private updateCamera(dt: number, state: RenderState): void {
    const want = state.phase === 'place' ? 1 : 0
    this.blend += (want - this.blend) * (1 - Math.exp(-7 * dt))
    if (Math.abs(this.blend - want) < 0.004) this.blend = want
    const s = this.blend * this.blend * (3 - 2 * this.blend)
    const jitter = this.shake[0] + this.shake[1]
    this.camera.position.set(
      this.wideRig.pos.x + (this.placeRig.pos.x - this.wideRig.pos.x) * s + Math.sin(this.t * 63) * jitter * 0.05,
      this.wideRig.pos.y + (this.placeRig.pos.y - this.wideRig.pos.y) * s + Math.cos(this.t * 51) * jitter * 0.03,
      this.wideRig.pos.z + (this.placeRig.pos.z - this.wideRig.pos.z) * s,
    )
    const fov = this.wideRig.fov + (this.placeRig.fov - this.wideRig.fov) * s
    if (Math.abs(this.camera.fov - fov) > 0.02) {
      this.camera.fov = fov
      this.camera.updateProjectionMatrix()
    }
    this.cameraBase.copy(this.camera.position)
    this.target.set(
      this.wideRig.target.x + (this.placeRig.target.x - this.wideRig.target.x) * s,
      this.wideRig.target.y + (this.placeRig.target.y - this.wideRig.target.y) * s,
      this.wideRig.target.z + (this.placeRig.target.z - this.wideRig.target.z) * s,
    )
    this.camera.lookAt(this.target)
  }

  /**
   * 台板翻板：0 → 1 之间先往下翻 110°（两块板子朝两侧让开），
   * 翻到位之后再整块淡出 —— 松手之后台面上不该还留着一块「平台」。
   */
  private animateDoors(open: number): void {
    const k = Math.max(0, Math.min(1, open))
    const eased = 1 - (1 - k) * (1 - k)
    const angle = eased * Math.PI * 0.61
    for (const pair of this.leaves) {
      pair[0].rotation.z = -angle
      pair[1].rotation.z = angle
    }
    const fade = k <= 0.45 ? 1 : Math.max(0, 1 - (k - 0.45) / 0.55)
    for (const pair of this.leafParts) {
      for (const part of pair) this.fadePart(part, fade)
    }
    for (const part of this.baseParts) this.fadePart(part, fade)
  }

  private fadePart(part: THREE.Mesh, fade: number): void {
    const m = part.material as THREE.MeshStandardMaterial
    m.transparent = fade < 0.999
    m.opacity = fade
    m.depthWrite = fade > 0.9
    part.visible = fade > 0.02
    part.castShadow = fade > 0.6
  }

  private drawHud(state: RenderState): void {
    const ctx = this.ctx
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    ctx.clearRect(0, 0, this.w, this.h)

    for (const index of [0, 1] as const) {
      const lane = index === 0 ? state.ai : state.player
      const proj = (x: number, y: number, z?: number) => this.project(index, x, y, z)
      const ppm = this.ppmAt(index, 3, 0.2)
      if (!lane.hidden && lane.trail.length > 1) {
        ctx.save()
        ctx.strokeStyle = index === 0 ? 'rgba(31,169,140,0.45)' : 'rgba(255,92,57,0.45)'
        ctx.lineWidth = 2
        ctx.beginPath()
        lane.trail.forEach((p, i) => {
          const [sx, sy] = proj(p.x, p.y, p.z)
          i === 0 ? ctx.moveTo(sx, sy) : ctx.lineTo(sx, sy)
        })
        ctx.stroke()
        ctx.restore()
      }
      lane.effects.draw(ctx, (x, y) => proj(x, y), ppm)
    }

    // 摆放时给两块台面挂个牌子：正对视角下，靠得近的那块才是你的
    if (state.phase === 'place' && !state.ai.hidden) {
      for (const index of [0, 1] as const) {
        const [sx, sy] = this.project(index, PLATE.x1 + 0.28, PLATE.y + 0.36, 0)
        ctx.save()
        ctx.textAlign = 'center'
        pill(ctx, sx - 21, sy - 11, 42, 22, index === 0 ? 'rgba(31,169,140,0.92)' : 'rgba(255,92,57,0.92)')
        ctx.fillStyle = '#fff'
        ctx.font = `800 11px ${FONT}`
        ctx.fillText(index === 0 ? 'AI' : '你', sx, sy + 4)
        ctx.restore()
      }
    }

    // 距离 / 速度 / 落地次数已经全部并进顶上的比分卡，画面上不再挂小卡片挡赛道
    if (this.closeRect.w > 0) {
      const r = this.closeRect
      ctx.save()
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'
      ctx.lineWidth = 2
      ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2)
      ctx.fillStyle = 'rgba(20,18,16,0.72)'
      ctx.fillRect(r.x + 8, r.y + 8, 42, 18)
      ctx.fillStyle = '#fff'
      ctx.font = `800 10px ${FONT}`
      ctx.textAlign = 'center'
      ctx.fillText(this.closeLabel || '特写', r.x + 29, r.y + 20)
      ctx.restore()
    }
  }

  /** 物品栏缩略图（还是 2D 手绘，尺寸小、清晰） */
  drawThumb(canvas: HTMLCanvasElement, item: ItemDef): void {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = Math.max(1, window.devicePixelRatio || 1)
    const css = canvas.width / dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, css, css)
    const radius = item.shape.kind === 'circle' ? item.shape.radius : 0.17
    const scale = (css * 0.62) / (radius * 2)
    ctx.save()
    ctx.translate(css / 2, css / 2)
    ctx.scale(scale, scale)
    ctx.translate(-item.com.x, item.com.y)
    drawItemArt(ctx, item.id)
    ctx.restore()
  }
}
