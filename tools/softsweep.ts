/**
 * 软体参数扫线：同一件物品、固定几个摆位，只改摩擦/阻尼，看平均滚距。
 * 用法：npx tsx tools/softsweep.ts banana 0.5:0.7,0.6:0.9,0.7:1.1
 *       （每个候选是 friction:damping）
 */
import { ITEMS } from '../src/games/gaotai/items'
import { PHYSICS, TRACK } from '../src/games/gaotai/config'
import { SOFT_TUNING, SoftBody3D } from '../src/games/gaotai/soft/body'
import { softTopology } from '../src/games/gaotai/soft/mesh'
import type { ItemId } from '../src/games/gaotai/types'

const PLACES = [
  { tag: '中偏里', x: -0.1, z: 0, yaw: 0, pitch: 0, roll: 0 },
  { tag: '靠里', x: -0.4, z: 0.1, yaw: 80, pitch: 0, roll: 0 },
  { tag: '靠外', x: 0.42, z: -0.2, yaw: 30, pitch: 20, roll: 0 },
  { tag: '贴边斜躺', x: 0.3, z: 0.8, yaw: 150, pitch: 0, roll: 35 },
]

const id = process.argv[2] as ItemId
const cands = (process.argv[3] || '0.5:0.7').split(',').map((s) => {
  const [f, d] = s.split(':').map(Number)
  return { f, d }
})
const item = ITEMS.find((i) => i.id === id)!
softTopology(item)

function run(place: (typeof PLACES)[number]): number {
  const body = new SoftBody3D(item, 1, {
    x: place.x,
    z: place.z,
    yawDeg: place.yaw,
    pitchDeg: place.pitch,
    rollDeg: place.roll,
  })
  body.release()
  const dt = PHYSICS.fixedDt
  let steps = 0
  while (steps * dt < 16) {
    body.step(dt)
    steps += 1
    if (body.minY() < TRACK.outY) break
    if (body.sleeping) break
  }
  return Math.max(0, body.farthestX())
}

for (const c of cands) {
  const tuning = SOFT_TUNING[id] ?? {}
  SOFT_TUNING[id] = { ...tuning, friction: c.f, damping: c.d }
  const dists = PLACES.map((p) => run(p))
  const avg = dists.reduce((a, b) => a + b, 0) / dists.length
  console.log(
    `摩擦 ${c.f.toFixed(2)} 阻尼 ${c.d.toFixed(2)} → 均值 ${avg.toFixed(2)} m` +
      ` [${dists.map((d) => d.toFixed(2)).join(' / ')}]`,
  )
}
