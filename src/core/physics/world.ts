/**
 * 2D 刚体物理世界（顺序冲量求解器）
 *  - 固定步长驱动（由游戏层控制 dt）
 *  - Coulomb 摩擦 + 恢复系数（带静止阈值，避免抖动）
 *  - 位置修正、滚动阻力、休眠、冲击事件
 */
import { Vec2, clamp, vdot, vlen, vperp, vscale, vsub, vec2 } from '../math'
import { Body } from './body'
import { collide } from './collide'

export interface Impact {
  body: Body
  other: Body
  point: Vec2
  normal: Vec2
  /** 法向接近速度（正数，m/s） */
  speed: number
  tag: string
  material: string
}

interface ContactPoint {
  point: Vec2
  penetration: number
  normalImpulse: number
  tangentImpulse: number
  massNormal: number
  massTangent: number
  targetVn: number
  tangent: Vec2
}

interface Contact {
  a: Body
  b: Body
  normal: Vec2
  points: ContactPoint[]
  friction: number
}

const REST_THRESHOLD = 0.9 // 小于此接近速度不反弹（防止静止抖动）
const MAX_SPEED = 45

export class PhysicsWorld {
  readonly bodies: Body[] = []
  gravity: Vec2 = vec2(0, -9.8)
  contacts: Contact[] = []
  impacts: Impact[] = []
  velocityIterations = 10
  positionIterations = 3
  sleepEnabled = true
  time = 0
  onImpact: ((impact: Impact) => void) | null = null

  add(body: Body): Body {
    this.bodies.push(body)
    return body
  }

  step(dt: number): void {
    this.time += dt
    this.integrateForces(dt)
    this.impacts.length = 0
    this.buildContacts(true)
    for (let i = 0; i < this.velocityIterations; i++) this.solveVelocities()
    this.integrateVelocities(dt)

    for (let i = 0; i < this.positionIterations; i++) {
      this.buildContacts(false)
      this.correctPositions()
    }

    this.buildContacts(false)
    this.applyRollingResistance(dt)
    this.updateSleep(dt)
  }

  private integrateForces(dt: number): void {
    for (const b of this.bodies) {
      if (b.isStatic || b.sleeping) continue
      const speed = b.speed()
      // 重力 + 二次空气阻力
      const k = b.dragCoef * speed
      b.velocity.x += (this.gravity.x - k * b.velocity.x) * dt
      b.velocity.y += (this.gravity.y - k * b.velocity.y) * dt
      b.angularVelocity *= Math.exp(-b.angularDamping * dt)

      const s = b.speed()
      if (s > MAX_SPEED) {
        b.velocity = vscale(b.velocity, MAX_SPEED / s)
      }
    }
  }

  private integrateVelocities(dt: number): void {
    for (const b of this.bodies) {
      if (b.isStatic || b.sleeping) continue
      b.position.x += b.velocity.x * dt
      b.position.y += b.velocity.y * dt
      b.angle += b.angularVelocity * dt
      b.sync()
    }
  }

  private buildContacts(recordImpacts: boolean): void {
    this.contacts.length = 0
    for (const b of this.bodies) {
      b.contactCount = 0
      b.contactRollRes = 0
      if (!b.isStatic) continue
      b.sync()
    }

    const bodies = this.bodies
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i]
      if (a.isStatic || a.sleeping) continue
      for (let j = 0; j < bodies.length; j++) {
        if (i === j) continue
        const b = bodies[j]
        if (!b.isStatic) {
          if (b.sleeping || j < i) continue
        }
        if (!aabbOverlap(a, b, 0.02)) continue

        const manifold = collide(a, b)
        if (!manifold) continue

        const normal = manifold.normal
        const friction = Math.sqrt(Math.max(a.friction, 0) * Math.max(b.friction, 0))
        const restitution = Math.max(0, Math.min(1, a.restitution * b.restitution))
        const tangent = vperp(normal)
        const points: ContactPoint[] = []

        let maxApproach = 0
        for (const mp of manifold.points) {
          const ra = vsub(mp.point, a.position)
          const rb = vsub(mp.point, b.position)
          const rnA = ra.x * normal.y - ra.y * normal.x
          const rnB = rb.x * normal.y - rb.y * normal.x
          const rnTA = ra.x * tangent.y - ra.y * tangent.x
          const rnTB = rb.x * tangent.y - rb.y * tangent.x
          const kN = a.invMass + b.invMass + a.invInertia * rnA * rnA + b.invInertia * rnB * rnB
          const kT = a.invMass + b.invMass + a.invInertia * rnTA * rnTA + b.invInertia * rnTB * rnTB
          const rel = vsub(b.pointVelocity(mp.point), a.pointVelocity(mp.point))
          const vn0 = vdot(rel, normal)
          if (-vn0 > maxApproach) maxApproach = -vn0
          const targetVn = vn0 < -REST_THRESHOLD ? -restitution * vn0 : 0
          points.push({
            point: mp.point,
            penetration: mp.penetration,
            normalImpulse: 0,
            tangentImpulse: 0,
            massNormal: kN > 1e-12 ? 1 / kN : 0,
            massTangent: kT > 1e-12 ? 1 / kT : 0,
            targetVn,
            tangent,
          })
        }

        if (!points.length) continue
        this.contacts.push({ a, b, normal, points, friction })
        a.contactCount += 1
        b.contactCount += 1
        a.contactRollRes = Math.max(a.contactRollRes, b.rollingResistance)
        b.contactRollRes = Math.max(b.contactRollRes, a.rollingResistance)

        if (recordImpacts && b.isStatic && maxApproach > 1.2) {
          const impact: Impact = {
            body: a,
            other: b,
            point: points[0].point,
            normal,
            speed: maxApproach,
            tag: b.tag,
            material: b.material,
          }
          if (this.impacts.length < 8) this.impacts.push(impact)
          if (this.onImpact) this.onImpact(impact)
        }
      }
    }
  }

  private solveVelocities(): void {
    for (const contact of this.contacts) {
      const { a, b, normal, friction } = contact
      for (const cp of contact.points) {
        // 法向冲量
        const va = a.pointVelocity(cp.point)
        const vb = b.pointVelocity(cp.point)
        const vn = vdot(vsub(vb, va), normal)
        let lambda = -cp.massNormal * (vn - cp.targetVn)
        const oldN = cp.normalImpulse
        const newN = Math.max(oldN + lambda, 0)
        lambda = newN - oldN
        cp.normalImpulse = newN
        if (lambda !== 0) {
          const impulse = vscale(normal, lambda)
          b.applyImpulse(impulse, cp.point)
          a.applyImpulse(vscale(impulse, -1), cp.point)
        }

        // 切向（摩擦）冲量
        const va2 = a.pointVelocity(cp.point)
        const vb2 = b.pointVelocity(cp.point)
        const vt = vdot(vsub(vb2, va2), cp.tangent)
        let lambdaT = -cp.massTangent * vt
        const maxFriction = friction * cp.normalImpulse
        const oldT = cp.tangentImpulse
        const newT = clamp(oldT + lambdaT, -maxFriction, maxFriction)
        lambdaT = newT - oldT
        cp.tangentImpulse = newT
        if (lambdaT !== 0) {
          const impulse = vscale(cp.tangent, lambdaT)
          b.applyImpulse(impulse, cp.point)
          a.applyImpulse(vscale(impulse, -1), cp.point)
        }
      }
    }
  }

  private correctPositions(): void {
    const slop = 0.002
    for (const contact of this.contacts) {
      const { a, b, normal } = contact
      const invSum = a.invMass + b.invMass
      if (invSum <= 0) continue
      for (const cp of contact.points) {
        const push = Math.max(cp.penetration - slop, 0) * 0.35
        if (push <= 0) continue
        const ca = (push * a.invMass) / invSum
        const cb = (push * b.invMass) / invSum
        a.position = vsub(a.position, vscale(normal, ca))
        b.position = vsub(b.position, vscale(normal, -cb))
        a.sync()
        b.sync()
      }
    }
  }

  private applyRollingResistance(dt: number): void {
    for (const b of this.bodies) {
      if (b.isStatic || b.sleeping) continue
      if (b.contactCount === 0) continue
      // 圆形才是真正滚动；多边形以滑动/翻滚为主，滚动阻力按 30% 计，避免把滑动直接刹死
      const rr = Math.max(b.rollingResistance, b.contactRollRes) * (b.shape.kind === 'circle' ? 1 : 0.3)
      if (rr <= 0) continue
      const speed = b.speed()
      if (speed > 0.02) {
        const decel = rr * 9.8 * dt
        const factor = Math.max(0, 1 - decel / speed)
        b.velocity = vscale(b.velocity, factor)
      }
      b.angularVelocity *= Math.max(0, 1 - rr * 4 * dt)
    }
  }

  private updateSleep(dt: number): void {
    if (!this.sleepEnabled) return
    for (const b of this.bodies) {
      if (b.isStatic || b.sleeping) continue
      const slow = b.speed() < 0.05 && Math.abs(b.angularVelocity) < 0.2
      if (slow && b.contactCount > 0) {
        b.sleepTimer += dt
        if (b.sleepTimer > 0.5) b.sleep()
      } else {
        b.sleepTimer = 0
      }
    }
  }

  /** 是否所有动态刚体都已休眠或静止 */
  allSettled(): boolean {
    return this.bodies.every((b) => b.isStatic || b.sleeping)
  }

  dynamicBodies(): Body[] {
    return this.bodies.filter((b) => !b.isStatic)
  }

  maxSpeed(): number {
    let max = 0
    for (const b of this.bodies) if (!b.isStatic) max = Math.max(max, b.speed())
    return max
  }

  static point(body: Body, local: Vec2): Vec2 {
    return {
      x: body.position.x + local.x * Math.cos(body.angle) - local.y * Math.sin(body.angle),
      y: body.position.y + local.x * Math.sin(body.angle) + local.y * Math.cos(body.angle),
    }
  }

  static distance(a: Vec2, b: Vec2): number {
    return vlen(vsub(a, b))
  }
}

function aabbOverlap(a: Body, b: Body, margin: number): boolean {
  return !(
    a.aabb.maxX + margin < b.aabb.minX ||
    a.aabb.minX - margin > b.aabb.maxX ||
    a.aabb.maxY + margin < b.aabb.minY ||
    a.aabb.minY - margin > b.aabb.maxY
  )
}
