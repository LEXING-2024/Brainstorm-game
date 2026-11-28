/**
 * 软体离线验机：不渲染，直接把一件软体从台面上放下去，看它
 *   ① 会不会穿过滑道 ② 能不能被弯道拐平 ③ 能在直道上停住 ④ 每步多少毫秒
 * 用法：npx tsx tools/softcheck.ts [banana|bread|slipper]
 */
import { ITEMS } from '../src/games/gaotai/items'
import { PHYSICS, PLATE, TRACK } from '../src/games/gaotai/config'
import { SOFT_IDS, SoftBody3D } from '../src/games/gaotai/soft/body'
import { softTopology } from '../src/games/gaotai/soft/mesh'
import { trackProfile } from '../src/games/gaotai/soft/profile'
import type { ItemId } from '../src/games/gaotai/types'

const PLACES = [
  { tag: '中偏里', x: -0.1, z: 0, yaw: 0, pitch: 0, roll: 0 },
  { tag: '靠里', x: -0.4, z: 0.1, yaw: 80, pitch: 0, roll: 0 },
  { tag: '靠外', x: 0.42, z: -0.2, yaw: 30, pitch: 20, roll: 0 },
  { tag: '贴边斜躺', x: 0.3, z: 0.8, yaw: 150, pitch: 0, roll: 35 },
]

function runOne(id: ItemId, place: (typeof PLACES)[number]): void {
  const item = ITEMS.find((i) => i.id === id)!
  const topo = softTopology(item)
  const body = new SoftBody3D(item, 1, {
    x: place.x,
    z: place.z,
    yawDeg: place.yaw,
    pitchDeg: place.pitch,
    rollDeg: place.roll,
  })
  body.release()

  const profile = trackProfile()
  const q = { hit: false, nx: 0, ny: 1, sd: 0, px: 0, py: 0, clamped: false }
  let maxPenetration = 0
  let maxPenWhere = ''
  let minY = Infinity
  let steps = 0
  let totalMs = 0
  let settledAt = -1
  const dt = PHYSICS.fixedDt
  const limit = 16

  while (steps * dt < limit) {
    const t0 = performance.now()
    body.step(dt)
    totalMs += performance.now() - t0
    steps += 1

    // 穿透检查：所有质点相对赛道剖面的负距离
    let pen = 0
    let where = ''
    for (let i = 0; i < topo.n; i++) {
      const px = body.solver.pos[i * 3]
      const py = body.solver.pos[i * 3 + 1]
      profile.query(px, py, q)
      // 和物理里的判定保持一致：拐角端点处的负距离不算穿透（那是 SDF 近似的老毛病）
      if (q.clamped && q.sd < 0) continue
      const over = topo.thick[i] - q.sd
      if (over > pen) {
        pen = over
        where = `t=${(steps * dt).toFixed(2)} x=${px.toFixed(2)} y=${py.toFixed(2)} sd=${q.sd.toFixed(3)}`
      }
    }
    if (pen > maxPenetration) {
      maxPenetration = pen
      maxPenWhere = where
    }
    minY = Math.min(minY, body.minY())

    if (body.minY() < TRACK.outY) {
      settledAt = steps * dt
      break
    }
    if (body.sleeping) {
      settledAt = steps * dt
      break
    }
  }

  const dist = Math.max(0, body.farthestX())
  const ms = steps ? totalMs / steps : 0
  const c = body.position
  profile.query(c.x, c.y, q)
  console.log(
    `${id.padEnd(8)} ${place.tag.padEnd(6)} 距离 ${dist.toFixed(2).padStart(6)} m` +
      ` | 用时 ${(settledAt < 0 ? limit : settledAt).toFixed(2).padStart(5)} s` +
      ` | 穿透 ${(maxPenetration * 1000).toFixed(1).padStart(5)} mm` +
      ` | 停在 (${c.x.toFixed(2)}, ${c.y.toFixed(2)}) 面高 ${q.py.toFixed(2)}` +
      ` | 最低 ${minY.toFixed(2).padStart(6)} m` +
      ` | 每步 ${ms.toFixed(3)} ms` +
      (maxPenetration > 0.02 ? `\n               ↳ ${maxPenWhere}` : ''),
  )
}

const only = process.argv[2] as ItemId | undefined
const ids = only && SOFT_IDS.includes(only) ? [only] : SOFT_IDS

for (const id of ids) {
  const item = ITEMS.find((i) => i.id === id)!
  const topo = softTopology(item)
  console.log(
    `\n${item.name}：质点 ${topo.n} / 三角 ${topo.tris.length / 3} / 边 ${topo.edges.length / 2}` +
      ` / 抗弯 ${topo.bends.length / 4} / 厚度 ${topo.depth} m / 台板 ${PLATE.y} m`,
  )
  for (const place of PLACES) runOne(id, place)
}
