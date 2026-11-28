/**
 * 刚体定义：位置/角度/速度/质量/惯量/材质参数。
 * 质心即刚体局部的原点，形状顶点相对于质心给出。
 */
import { Vec2, crossSV, vadd, vrotate, vscale, vsub, vec2 } from '../math'
import { Shape } from './shape'

export interface BodyOptions {
  shape: Shape
  position: Vec2
  angle?: number
  mass?: number
  friction?: number
  restitution?: number
  dragCoef?: number
  angularDamping?: number
  rollingResistance?: number
  isStatic?: boolean
  tag?: string
  material?: string
  label?: string
}

export class Body {
  readonly shape: Shape
  readonly isStatic: boolean
  readonly tag: string
  readonly material: string
  readonly label: string

  position: Vec2
  angle: number
  velocity: Vec2 = vec2()
  angularVelocity = 0

  mass: number
  invMass: number
  inertia: number
  invInertia: number

  friction: number
  restitution: number
  /** 二次空气阻力系数：a = -k·|v|·v */
  dragCoef: number
  angularDamping: number
  /** 滚动阻力系数，触地时按 μg 减速 */
  rollingResistance: number

  /** 缓存的变换后顶点/法线（多边形） */
  worldVertices: Vec2[] = []
  worldNormals: Vec2[] = []
  aabb = { minX: 0, minY: 0, maxX: 0, maxY: 0 }

  sleeping = false
  sleepTimer = 0
  contactCount = 0
  /** 当前接触面的附加滚动阻力（软垫、草地等提供） */
  contactRollRes = 0

  constructor(opts: BodyOptions) {
    this.shape = opts.shape
    this.position = { ...opts.position }
    this.angle = opts.angle ?? 0
    this.isStatic = opts.isStatic ?? false
    this.tag = opts.tag ?? ''
    this.material = opts.material ?? 'generic'
    this.label = opts.label ?? ''
    this.friction = opts.friction ?? 0.5
    this.restitution = opts.restitution ?? 0.2
    this.dragCoef = opts.dragCoef ?? 0
    this.angularDamping = opts.angularDamping ?? 0
    this.rollingResistance = opts.rollingResistance ?? 0

    const md = this.shape.massData()
    const targetMass = this.isStatic ? Infinity : opts.mass ?? 1
    if (this.isStatic || !isFinite(targetMass)) {
      this.mass = Infinity
      this.invMass = 0
      this.inertia = Infinity
      this.invInertia = 0
    } else {
      const density = targetMass / Math.max(md.area, 1e-6)
      this.mass = targetMass
      this.invMass = 1 / targetMass
      this.inertia = md.inertia1 * density
      this.invInertia = 1 / Math.max(this.inertia, 1e-9)
    }

    this.sync()
  }

  /** 重新计算世界坐标顶点与包围盒 */
  sync(): void {
    if (this.shape.kind === 'circle') {
      this.aabb = this.shape.aabb(this.position)
      return
    }
    const verts = this.shape.vertices
    const normals = this.shape.normals
    const n = verts.length
    this.worldVertices = new Array(n)
    this.worldNormals = new Array(n)
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (let i = 0; i < n; i++) {
      const w = vadd(this.position, vrotate(verts[i], this.angle))
      this.worldVertices[i] = w
      this.worldNormals[i] = vrotate(normals[i], this.angle)
      if (w.x < minX) minX = w.x
      if (w.y < minY) minY = w.y
      if (w.x > maxX) maxX = w.x
      if (w.y > maxY) maxY = w.y
    }
    this.aabb.minX = minX
    this.aabb.minY = minY
    this.aabb.maxX = maxX
    this.aabb.maxY = maxY
  }

  /** 某世界点的速度：v + ω×r */
  pointVelocity(p: Vec2): Vec2 {
    return vadd(this.velocity, crossSV(this.angularVelocity, vsub(p, this.position)))
  }

  applyImpulse(impulse: Vec2, point: Vec2): void {
    if (this.isStatic || this.invMass === 0) return
    this.velocity = vadd(this.velocity, vscale(impulse, this.invMass))
    const r = vsub(point, this.position)
    this.angularVelocity += this.invInertia * (r.x * impulse.y - r.y * impulse.x)
  }

  /** 休眠（速度归零，不再积分） */
  sleep(): void {
    this.sleeping = true
    this.velocity = vec2()
    this.angularVelocity = 0
  }

  wake(): void {
    this.sleeping = false
    this.sleepTimer = 0
  }

  speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.y)
  }
}
