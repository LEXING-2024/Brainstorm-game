/**
 * 软体物品：把软体求解器、赛道碰撞、渲染顶点打包成和刚体一样的对外接口。
 * 上层（game.ts / stage3d.ts）拿到的东西和 Body3D 一样：位置、速度、接触、睡觉。
 *
 * 碰撞只和三样东西打交道：赛道剖面（折线）、z 方向挡墙、未开门时的台板。
 * 因为每局每条道只有一件物品，软体之间、软体和刚体之间都不需要互撞。
 */
import { CURVE, PLATE, SCENE, TRACK } from '../config'
import { placeQuat } from '../level3d'
import type { ItemDef, ItemId } from '../types'
import { softTopology, type SoftTopology } from './mesh'
import { TrackProfile, trackProfile, type SurfaceQuery } from './profile'
import { SoftSolver, type ContactNormal, type SoftParams } from './solver'

/** 哪些物品是软体。其余仍然是刚体（轮子、罐、杯、骰子这些现实里本来就硬） */
export function isSoft(item: ItemDef): boolean {
  return item.soft === 'shell'
}

export const SOFT_IDS: ItemId[] = ['banana', 'slipper', 'bread']

/** 每件软体自己的手感：刚度、阻尼、摩擦、子步 */
export const SOFT_TUNING: Partial<Record<ItemId, Partial<SoftParams>>> = {
  banana: { edgeStiff: 1, bendStiff: 1, damping: 0.9, friction: 0.56, substeps: 4, iterations: 2 },
  slipper: { edgeStiff: 1, bendStiff: 0.96, damping: 1.05, friction: 0.5, substeps: 4, iterations: 2 },
  bread: { edgeStiff: 0.9, bendStiff: 0.28, damping: 1.05, friction: 0.55, substeps: 5, iterations: 1 },
}

interface Pose {
  x: number
  z: number
  yawDeg: number
  pitchDeg: number
  rollDeg: number
}

const HALF_W = SCENE.laneWidth / 2

/** 摆放时：让旋转后的最低点正好压在台面上（和刚体的 placeRestY 同义） */
export function softRestY(item: ItemDef, q: { x: number; y: number; z: number; w: number }, clearance = 0.006): number {
  const topo = softTopology(item)
  const { x: qx, y: qy, z: qz, w: qw } = q
  const m3 = 2 * (qx * qy + qz * qw)
  const m4 = 1 - 2 * (qx * qx + qz * qz)
  const m5 = 2 * (qy * qz - qx * qw)
  let minY = Infinity
  for (let i = 0; i < topo.n; i++) {
    const lx = topo.rest[i * 3]
    const ly = topo.rest[i * 3 + 1]
    const y = m3 * lx + m4 * ly - topo.thick[i]
    if (y < minY) minY = y
  }
  return PLATE.y + clearance - minY
}

export class SoftBody3D {
  readonly kind = 'soft' as const
  readonly item: ItemDef
  readonly lane: 0 | 1
  readonly topo: SoftTopology
  readonly solver: SoftSolver
  /** 渲染顶点（相对赛道中线）：2n 个，上壳 + 下壳 */
  readonly renderPos: Float32Array
  readonly renderIndex: Uint32Array

  private readonly laneZ: number
  private readonly profile: TrackProfile
  private released = false
  private readonly center = { x: 0, y: 0, z: 0 }
  private readonly q: SurfaceQuery = { hit: false, nx: 0, ny: 1, sd: 0, px: 0, py: 0, clamped: false }
  private readonly hit: ContactNormal = { nx: 0, ny: 0, nz: 0, hit: false }
  private sleepBoost = 0
  private asleep = false
  /** 最近一帧求解耗时（ms），性能面板用 */
  lastStepMs = 0
  /** 最近一帧重建渲染顶点的耗时（ms） */
  lastRenderMs = 0
  /** 渲染法线缓存，别每帧新建 */
  private readonly normalBuf: Float32Array
  /** 累计接触（子步内重置，这里取最后一次） */
  contacts = 0
  /** 撞击回调：和刚体的 onImpact 同一套参数，粒子/音效/抖屏共用 */
  onImpact?: (ev: { speed: number; point: { x: number; y: number }; tag: string }) => void
  private impactCooldown = 0

  constructor(item: ItemDef, lane: 0 | 1, pose: Pose) {
    this.item = item
    this.lane = lane
    this.laneZ = SCENE.laneZ[lane]
    this.topo = softTopology(item)
    this.solver = new SoftSolver(this.topo, item.mass, SOFT_TUNING[item.id] ?? {})
    this.renderPos = new Float32Array(this.topo.n * 6)
    this.renderIndex = this.topo.renderIndex
    this.normalBuf = new Float32Array(this.topo.n * 3)
    this.profile = trackProfile()

    const q = placeQuat(pose.yawDeg, pose.pitchDeg, pose.rollDeg)
    const oy = softRestY(item, q)
    this.solver.reset(q, pose.x, oy, this.laneZ + pose.z)
    // 摆放时先自己躺稳：倾斜着放会真的塌下来贴住台面
    this.settle(10)
    this.syncCenter()
    this.updateRender()
  }

  private settle(steps: number): void {
    for (let i = 0; i < steps; i++) this.solver.step(1 / 240, this.collide, 9.8)
    this.solver.resetVelocity()
  }

  release(): void {
    this.released = true
    this.asleep = false
    this.sleepBoost = 0
  }

  wake(): void {
    this.asleep = false
    this.sleepBoost = 0
  }

  /** 赛道碰撞：返回需要沿法线推出的距离（世界坐标法线 x/y/z 写进 out） */
  private collide = (px: number, py: number, pz: number, r: number, out: ContactNormal): number => {
    out.hit = false
    let pushX = 0
    let pushY = 0
    let pushZ = 0
    let depth = 0

    // 1) 赛道剖面（只在半径范围内才做精确计算；拐角端点处的负距离不可信，忽略）
    const s = this.profile.query(px, py, this.q, r + 0.02)
    if (s.hit && s.sd < r && !(s.clamped && s.sd < 0)) {
      const d = r - s.sd
      pushX += s.nx * d
      pushY += s.ny * d
      depth += d
    }

    // 2) 两侧挡墙（-z / +z），只在滑道与直道有墙
    const zl = pz - this.laneZ
    const lim = HALF_W - r
    if (zl > lim) {
      pushZ -= zl - lim
      depth += zl - lim
    } else if (zl < -lim) {
      pushZ += -lim - zl
      depth += -lim - zl
    }

    // 3) 尽头挡板
    if (px + r > TRACK.end + 0.05) {
      const d = px + r - (TRACK.end + 0.05)
      pushX -= d
      depth += d
    }

    // 4) 台板（只在没开门时托着；开门后就自由落体）
    if (!this.released && Math.abs(px) <= PLATE.x1 + 0.08 && Math.abs(zl) <= PLATE.width / 2) {
      const floor = PLATE.y + r
      if (py < floor) {
        const d = floor - py
        pushY += d
        depth += d
      }
    }

    if (depth <= 0) return 0
    const l = Math.hypot(pushX, pushY, pushZ) || 1
    out.hit = true
    out.nx = pushX / l
    out.ny = pushY / l
    out.nz = pushZ / l
    return depth
  }

  private syncCenter(): void {
    this.solver.center(this.center)
  }

  step(dt: number): void {
    const t0 = performance.now()
    this.solver.step(dt, this.collide, 9.8)
    this.lastStepMs = performance.now() - t0
    this.contacts = this.solver.contacts
    this.syncCenter()
    const t1 = performance.now()
    this.updateRender()
    this.lastRenderMs = performance.now() - t1

    // 撞击：软体不会像刚体那样整体弹起来，用「接触点沿法线向里的速度」当撞击强度
    this.impactCooldown -= dt
    const hit = this.solver.impact
    if (this.onImpact && hit.speed > 1.2 && this.impactCooldown <= 0) {
      this.impactCooldown = 0.07
      this.onImpact({
        speed: hit.speed,
        point: { x: hit.x, y: hit.y },
        tag: hit.x <= CURVE.x1 ? 'curve' : 'ground',
      })
    }

    const speed = this.solver.maxSpeed()
    if (speed < 0.05 && this.contacts > 0) {
      this.sleepBoost += dt
      if (this.sleepBoost > 0.35) {
        this.asleep = true
        this.solver.resetVelocity()
      }
    } else {
      this.sleepBoost = 0
      this.asleep = false
    }
  }

  get position(): { x: number; y: number; z: number } {
    this.syncCenter()
    return this.center
  }

  /** 软体没有整体姿态（朝向已经在质点上），调用方按「不规则网格」渲染 */
  get quaternion(): { x: number; y: number; z: number; w: number } {
    return { x: 0, y: 0, z: 0, w: 1 }
  }

  speed(): number {
    return this.solver.centerSpeed()
  }

  get spin(): number {
    return this.solver.jitter()
  }

  get sleeping(): boolean {
    return this.asleep
  }

  get contactCount(): number {
    return this.contacts
  }

  /** 距起点最远的质点（结算时软体可能比质心更靠前，用这个更公平） */
  farthestX(): number {
    let m = -Infinity
    const n = this.topo.n
    for (let i = 0; i < n; i++) m = Math.max(m, this.solver.pos[i * 3])
    return m
  }

  minY(): number {
    return this.solver.minY()
  }

  /** 把世界坐标写成「上壳 + 下壳」两层渲染顶点（z 相对赛道中线） */
  private updateRender(): void {
    const n = this.topo.n
    const pos = this.solver.pos
    const tris = this.topo.tris
    const nrm = this.normalBuf
    nrm.fill(0)
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t]
      const b = tris[t + 1]
      const c = tris[t + 2]
      const ax = pos[a * 3]
      const ay = pos[a * 3 + 1]
      const az = pos[a * 3 + 2]
      const ux = pos[b * 3] - ax
      const uy = pos[b * 3 + 1] - ay
      const uz = pos[b * 3 + 2] - az
      const vx = pos[c * 3] - ax
      const vy = pos[c * 3 + 1] - ay
      const vz = pos[c * 3 + 2] - az
      const nx1 = uy * vz - uz * vy
      const ny1 = uz * vx - ux * vz
      const nz1 = ux * vy - uy * vx
      nrm[a * 3] += nx1
      nrm[a * 3 + 1] += ny1
      nrm[a * 3 + 2] += nz1
      nrm[b * 3] += nx1
      nrm[b * 3 + 1] += ny1
      nrm[b * 3 + 2] += nz1
      nrm[c * 3] += nx1
      nrm[c * 3 + 1] += ny1
      nrm[c * 3 + 2] += nz1
    }
    const thick = this.topo.thick
    const out = this.renderPos
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1
      const nx = nrm[i * 3] / l
      const ny = nrm[i * 3 + 1] / l
      const nz = nrm[i * 3 + 2] / l
      const x = pos[i * 3]
      const y = pos[i * 3 + 1]
      const z = pos[i * 3 + 2] - this.laneZ
      const h = thick[i]
      out[i * 3] = x + nx * h
      out[i * 3 + 1] = y + ny * h
      out[i * 3 + 2] = z + nz * h
      const j = (i + n) * 3
      out[j] = x - nx * h
      out[j + 1] = y - ny * h
      out[j + 2] = z - nz * h
    }
  }
}
