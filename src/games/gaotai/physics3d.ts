/**
 * 3D 物理：Rapier（Rust/WASM）刚体世界。
 * 一条赛道一个世界：水平台板（两块翻板）+ 弯曲轨道（trimesh）+ 直道 + 凸起 + 软垫。
 * 松手后台板瞬间消失，物品零初速自由落体，落到弯道上被拐成水平。
 */
import RAPIER from '@dimforge/rapier3d-compat'
import type { Collider as RCollider, ColliderDesc as RColliderDesc, RigidBody as RRigidBody, World as RWorld } from '@dimforge/rapier3d-compat'
import { CURVE, MATERIALS, PHYSICS, PLATE, SCENE, TRACK } from './config'
import { curvePolyline, placeQuat, placeRestY } from './level3d'
import type { ItemDef } from './types'
import { itemBounds, potatoHullPoints } from './three/item3d'
import { SoftBody3D } from './soft/body'

let ready = false
export async function initPhysics(): Promise<void> {
  if (ready) return
  await RAPIER.init()
  ready = true
}

export interface Impact3D {
  speed: number
  point: { x: number; y: number }
  material: string
  tag: string
}

export class Body3D {
  readonly kind = 'rigid' as const
  contacts = 0
  constructor(
    readonly rb: RRigidBody,
    readonly colliders: RCollider[],
    readonly item: ItemDef,
    readonly lane: 0 | 1,
  ) {}

  get position(): { x: number; y: number; z: number } {
    const t = this.rb.translation()
    return { x: t.x, y: t.y, z: t.z }
  }

  get quaternion(): { x: number; y: number; z: number; w: number } {
    return this.rb.rotation()
  }

  speed(): number {
    const v = this.rb.linvel()
    return Math.hypot(v.x, v.y, v.z)
  }

  /** 三轴角速度的模长，用于判断“转得稳不稳” */
  get spin(): number {
    const w = this.rb.angvel()
    return Math.hypot(w.x, w.y, w.z)
  }

  get sleeping(): boolean {
    return this.rb.isSleeping()
  }

  get contactCount(): number {
    return this.contacts
  }

  wake(): void {
    this.rb.wakeUp()
  }

  get isRound(): boolean {
    return this.item.shape.kind === 'circle' || ['wheel', 'can', 'roll', 'bottle', 'corn', 'thermos'].includes(this.item.id)
  }
}

const AXIS_Z: { x: number; y: number; z: number; w: number } = {
  x: Math.sin(Math.PI / 4),
  y: 0,
  z: 0,
  w: Math.cos(Math.PI / 4),
}

/** 把圆柱的轴从 Y 转到 X：瓶子、玉米这类横躺的回转体用 */
const AXIS_X: { x: number; y: number; z: number; w: number } = {
  x: 0,
  y: 0,
  z: Math.sin(Math.PI / 4),
  w: Math.cos(Math.PI / 4),
}

const HALF_W = SCENE.laneWidth / 2

export class LaneWorld3D {
  readonly world: RWorld
  body: Body3D | null = null
  /** 软体：用它接替 body（一局每条道只有一件物品，不需要和刚体共存） */
  soft: SoftBody3D | null = null
  onImpact?: (impact: Impact3D) => void
  private prevVy = 0
  private fixed: RRigidBody
  private leaves: RCollider[] = []

  constructor(readonly lane: 0 | 1) {
    this.world = new RAPIER.World({ x: 0, y: -PHYSICS.gravity, z: 0 })
    this.world.timestep = 1 / 120
    this.fixed = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    this.buildLevel(lane)
  }

  private box(
    hx: number,
    hy: number,
    hz: number,
    x: number,
    y: number,
    z: number,
    friction: number,
    restitution: number,
    rotation?: { x: number; y: number; z: number; w: number },
  ): RCollider {
    const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
      .setTranslation(x, y, z)
      .setFriction(friction)
      .setRestitution(restitution)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Multiply)
    if (rotation) desc.setRotation(rotation)
    return this.world.createCollider(desc, this.fixed)
  }

  private trimesh(verts: number[], idx: number[], friction: number, restitution: number): void {
    this.world.createCollider(
      RAPIER.ColliderDesc.trimesh(new Float32Array(verts), new Uint32Array(idx))
        .setFriction(friction)
        .setRestitution(restitution)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Multiply)
        .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Multiply),
      this.fixed,
    )
  }

  private buildLevel(lane: 0 | 1): void {
    const z0 = SCENE.laneZ[lane]
    const earth = MATERIALS.earth
    const wood = MATERIALS.wood

    // 地面：从台子后面一直铺到赛道尽头
    const fx0 = TRACK.back
    const fx1 = TRACK.end
    this.box((fx1 - fx0) / 2, 0.15, HALF_W + 0.15, (fx0 + fx1) / 2, -0.15, z0, earth.friction, earth.restitution)
    // 直道两侧矮护栏
    const railLen = (TRACK.end - CURVE.x1) / 2
    const railX = (TRACK.end + CURVE.x1) / 2
    this.box(railLen, 0.05, 0.025, railX, 0.05, z0 + HALF_W, earth.friction, earth.restitution)
    this.box(railLen, 0.05, 0.025, railX, 0.05, z0 - HALF_W, earth.friction, earth.restitution)

    // 弯曲轨道：用一串带厚度的长方体拼出弧面（比薄壳 trimesh 稳，不会穿模卡死）
    const pts = curvePolyline()
    const THICK = 0.1
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]
      const b = pts[i + 1]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const len = Math.hypot(dx, dy)
      const ang = Math.atan2(dy, dx)
      const rot = { x: 0, y: 0, z: Math.sin(ang / 2), w: Math.cos(ang / 2) }
      // 弧面本体：略向下偏，让上表面贴合折线
      this.box(
        len / 2 + 0.03,
        THICK / 2,
        HALF_W + 0.02,
        (a.x + b.x) / 2 + Math.sin(ang) * THICK / 2,
        (a.y + b.y) / 2 - Math.cos(ang) * THICK / 2,
        z0,
        wood.friction,
        wood.restitution,
        rot,
      )
      // 两侧挡墙
      for (const side of [-1, 1]) {
        this.box(
          len / 2 + 0.03,
          CURVE.wall / 2,
          0.03,
          (a.x + b.x) / 2,
          (a.y + b.y) / 2 + CURVE.wall / 2,
          z0 + side * HALF_W,
          wood.friction,
          wood.restitution,
          rot,
        )
      }
    }

    // （直道上不放任何东西：没有凸起、没有软垫，就是一条干净的长轨）

    // 尽头挡板：轻而滚得远的件撞上去会弹回来，这是正常表现
    this.box(0.05, 0.22, HALF_W + 0.03, TRACK.end + 0.05, 0.22, z0, 0.25, 0.45)

    // 台板：两块对开的翻板（物理上是两块静态板，开门时直接移除）
    for (const dir of [-1, 1]) {
      const leaf = this.box(
        (PLATE.x1 - PLATE.x0) / 4,
        PLATE.thickness / 2,
        PLATE.width / 2,
        dir * (PLATE.x1 - PLATE.x0) / 4,
        PLATE.y - PLATE.thickness / 2,
        z0,
        wood.friction,
        wood.restitution,
      )
      this.leaves.push(leaf)
    }
  }

  /** 瞬间打开台板：移走两块翻板的碰撞体，并唤醒物品 */
  openDoor(): void {
    if (this.soft) {
      this.soft.release()
      return
    }
    for (const leaf of this.leaves) this.world.removeCollider(leaf, false)
    this.leaves = []
    this.body?.wake()
  }

  /** 软体：不经过 Rapier，自己在剖面 + 挡墙 + 台板上求解 */
  spawnSoft(item: ItemDef, x: number, zLocal: number, yawDeg: number, pitchDeg = 0, rollDeg = 0): SoftBody3D {
    const body = new SoftBody3D(item, this.lane, { x, z: zLocal, yawDeg, pitchDeg, rollDeg })
    body.onImpact = (e) => {
      const tag = this.tagAt(e.point.x)
      this.onImpact?.({ speed: e.speed, point: e.point, material: tag === 'curve' ? 'wood' : 'earth', tag })
    }
    this.soft = body
    this.body = null
    return body
  }

  spawn(item: ItemDef, x: number, zLocal: number, yawDeg: number, pitchDeg = 0, rollDeg = 0): Body3D {
    const b = itemBounds(item)
    const q = placeQuat(yawDeg, pitchDeg, rollDeg)
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, placeRestY(item, q), SCENE.laneZ[this.lane] + zLocal)
      .setRotation(q)
      .setCcdEnabled(true)
      .setAngularDamping(item.angularDamping)
    const rb = this.world.createRigidBody(rbDesc)

    // 碰撞体按 1:1 真实形状选：圆柱/圆角圆柱、胶囊、球、圆角盒、凸包。
    const descs: RColliderDesc[] = []
    const finish = (d: RColliderDesc): RColliderDesc => d
      .setMass(item.mass)
      .setFriction(item.friction)
      .setRestitution(item.restitution)
      .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Average)
      .setRestitutionCombineRule(RAPIER.CoefficientCombineRule.Average)

    if (item.id === 'mug') {
      // 杯身沿局部 Z；FLAT 后正好竖直，柄不参与碰撞
      descs.push(finish(RAPIER.ColliderDesc.roundCylinder(b.depth / 2, b.hx, 0.008).setRotation(AXIS_Z)))
    } else if (item.id === 'thermos') {
      // 保温杯是竖立细长圆柱：半径 = hx，高度 = 2*hy；不能套横躺胶囊
      descs.push(finish(RAPIER.ColliderDesc.roundCylinder(b.hy, b.hx, 0.006)))
    } else if (item.collider === 'roundCylinder') {
      // 轮子 / 易拉罐 / 卷纸：圆角圆柱，轴沿局部 Y；FLAT 后轴横跨赛道（世界 Z）
      const border = item.id === 'wheel' ? Math.min(0.006, b.depth / 2 * 0.35) : Math.min(0.004, b.depth / 2 * 0.5)
      descs.push(finish(RAPIER.ColliderDesc
        .roundCylinder(b.depth / 2, b.hx, border)))
    } else if (item.collider === 'capsule') {
      if (item.id === 'bottle') {
        // 瓶身胶囊 + 颈口短圆柱，整体沿 X 横躺；不再是一根等粗圆柱
        const bodyShape = new RAPIER.Capsule(Math.max(0.001, b.hx - b.hy), b.hy)
        const neckShape = new RAPIER.Cylinder(0.015, 0.012)
        descs.push(finish(RAPIER.ColliderDesc.compound(
          [bodyShape, neckShape],
          [{ x: 0, y: 0, z: 0 }, { x: b.hx * 0.92, y: 0, z: 0 }],
          [AXIS_X, AXIS_X],
        )))
      } else {
        // 玉米：胶囊，长度沿 X；端部天然圆头，比平头圆柱更接近实物
        const halfHeight = Math.max(0.001, b.hx - b.hy)
        descs.push(finish(RAPIER.ColliderDesc
          .capsule(halfHeight, b.hy)
          .setRotation(AXIS_X)))
      }
    } else if (item.collider === 'sphere') {
      descs.push(finish(RAPIER.ColliderDesc.ball(b.hx)))
    } else if (item.collider === 'roundBox') {
      const border = Math.min(0.006, b.hx * 0.25, b.hy * 0.25, b.depth / 2 * 0.35)
      descs.push(finish(RAPIER.ColliderDesc.roundCuboid(b.hx, b.hy, b.depth / 2, border)))
    } else if (item.id === 'banana') {
      // 香蕉不是实心凸包：用 7 个小球沿弧形排成复合体，凹面不会被填平
      const shapes: RAPIER.Shape[] = []
      const pos: Array<{ x: number; y: number; z: number }> = []
      const rot: Array<{ x: number; y: number; z: number; w: number }> = []
      const n = 7
      for (let i = 0; i < n; i++) {
        const s = -0.9 + (1.8 * i) / (n - 1)
        shapes.push(new RAPIER.Ball(Math.min(0.018, b.hy * 0.42)))
        pos.push({ x: s * b.hx * 0.92, y: 0.040 * (1 - s * s) - 0.018, z: 0 })
        rot.push({ x: 0, y: 0, z: 0, w: 1 })
      }
      descs.push(finish(RAPIER.ColliderDesc.compound(shapes, pos, rot)))
    } else if (item.id === 'spring') {
      // 弹簧：沿真实螺旋线排一串小球，保留中空和线圈感，而不是一个实心凸包
      const shapes: RAPIER.Shape[] = []
      const pos: Array<{ x: number; y: number; z: number }> = []
      const rot: Array<{ x: number; y: number; z: number; w: number }> = []
      const n = 18
      const coilR = Math.max(0.008, b.hy * 0.62)
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1)
        const a = Math.PI * 12 * t
        shapes.push(new RAPIER.Ball(Math.min(0.009, coilR * 0.55)))
        pos.push({
          x: -b.hx + 2 * b.hx * t,
          y: Math.cos(a) * coilR,
          z: Math.sin(a) * coilR,
        })
        rot.push({ x: 0, y: 0, z: 0, w: 1 })
      }
      descs.push(finish(RAPIER.ColliderDesc.compound(shapes, pos, rot)))
    } else if (item.id === 'potato') {
      // 和外观同一套疙瘩形状采样，避免碰撞体比土豆更圆、滚得更远
      const hull = RAPIER.ColliderDesc.convexHull(potatoHullPoints(b.hx, b.hy, b.depth / 2))
      descs.push(finish(hull ?? RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.depth / 2)))
    } else {
      // 香蕉 / 回旋镖 / 弹簧：真实轮廓凸包；弹簧先保证不穿模，后续再拆分段复合体
      const pts: number[] = []
      for (const p of b.points) pts.push(p.x, p.y, -b.depth / 2, p.x, p.y, b.depth / 2)
      const hull = RAPIER.ColliderDesc.convexHull(new Float32Array(pts))
      descs.push(finish(hull ?? RAPIER.ColliderDesc.cuboid(b.hx, b.hy, b.depth / 2)))
    }

    const colliders = descs.map((d) => this.world.createCollider(d, rb))
    const body = new Body3D(rb, colliders, item, this.lane)
    this.body = body
    this.prevVy = 0
    return body
  }

  step(dt: number): void {
    if (this.soft) {
      this.soft.step(dt)
      return
    }
    const b = this.body
    if (!b) return
    const v = b.rb.linvel()
    const speed = Math.hypot(v.x, v.y, v.z)
    if (speed > 0.02) {
      const mass = b.item.mass
      if (b.item.dragCoef > 0) {
        const k = b.item.dragCoef * mass * speed * dt
        b.rb.applyImpulse({ x: -v.x * k, y: -v.y * k, z: -v.z * k }, true)
      }
      // 滚动阻力：绕轮轴力矩 T_rr = μ_rr · N · r，而不是沿速度方向直接刹车。
      // μ_rr 取“物品自身 + 当前地面”的配对值；木头弯道和地面分别取值。
      if (b.contacts > 0 && b.isRound && b.item.rollingResistance > 0) {
        const t = b.rb.translation()
        const surface = this.tagAt(t.x) === 'curve' ? MATERIALS.wood : MATERIALS.earth
        const muRR = 0.5 * (b.item.rollingResistance + surface.rollRes)
        // 滚动半径：圆截面取真实半径；瓶/玉米这类胶囊取短半轴。
        const bounds = itemBounds(b.item)
        const radius = b.item.shape.kind === 'circle'
          ? b.item.shape.radius
          : Math.max(0.005, Math.min(bounds.hx, bounds.hy))
        const normal = mass * PHYSICS.gravity
        const torque = muRR * normal * radius * dt
        const w = b.rb.angvel()
        const spin = Math.hypot(w.x, w.y, w.z)
        if (spin > 0.02) {
          b.rb.applyTorqueImpulse({
            x: -(w.x / spin) * torque,
            y: -(w.y / spin) * torque,
            z: -(w.z / spin) * torque,
          }, true)
        }
      }
    }

    this.world.timestep = dt
    this.world.step()
    this.countContacts()

    const t = b.rb.translation()
    const vy = b.rb.linvel().y
    if (this.prevVy < -0.45 && vy > 0.12) {
      const tag = this.tagAt(t.x)
      this.onImpact?.({
        speed: -this.prevVy,
        point: { x: t.x, y: t.y },
        material: tag === 'curve' ? 'wood' : 'earth',
        tag,
      })
    }
    this.prevVy = vy
  }

  private tagAt(x: number): string {
    return x <= CURVE.x1 ? 'curve' : 'ground'
  }

  private countContacts(): void {
    const b = this.body
    if (!b) return
    let n = 0
    for (const c of b.colliders) {
      this.world.contactPairsWith(c, () => {
        n += 1
      })
    }
    b.contacts = n
  }

  allSettled(): boolean {
    if (this.soft) return this.soft.sleeping
    return !this.body || this.body.sleeping
  }

  dispose(): void {
    this.body = null
    this.soft = null
    this.leaves = []
    this.world.free()
  }
}

export function buildLaneWorld(lane: 0 | 1): LaneWorld3D {
  return new LaneWorld3D(lane)
}
