/**
 * 无头模拟（3D）：跑 Rapier 同一套关卡与物品，扫台面落点，量最终距离。
 * 用法：npm run sim3d                     全部物品 × 9 个落点
 *       npm run sim3d -- ball             只看某件
 *       TRACE=1 npm run sim3d -- ball 0   逐 0.1 s 打印轨迹
 */
import { buildLaneWorld, initPhysics } from '../src/games/gaotai/physics3d'
import { ITEMS } from '../src/games/gaotai/items'
import { TRACK } from '../src/games/gaotai/config'

const XS = [-0.4, -0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3, 0.4]
const DT = 1 / 120

interface Out {
  x: number
  y: number
  t: number
}

async function run(itemId: string, x: number, trace = false): Promise<Out> {
  const item = ITEMS.find((i) => i.id === itemId)
  if (!item) throw new Error('unknown item')
  const world = buildLaneWorld(1)
  const body = world.spawn(item, x, 0, 0)
  world.openDoor()
  let rest = 0
  let t = 0
  let tick = 0
  while (t < 14) {
    world.step(DT)
    t += DT
    tick += 1
    const p = body.position
    if (trace && tick % 6 === 0) {
      console.log(t.toFixed(2), p.x.toFixed(2), p.y.toFixed(2), p.z.toFixed(2), body.speed().toFixed(2))
    }
    if (p.y < TRACK.outY) break
    if (body.sleeping || body.speed() < 0.15) rest += DT
    else rest = 0
    if (rest > 0.8) break
  }
  const p = body.position
  const out = { x: p.x, y: p.y, t }
  world.dispose()
  return out
}

async function main(): Promise<void> {
  await initPhysics()
  const itemId = process.argv[2]
  if (itemId) {
    const x = Number(process.argv[3] ?? 0)
    const r = await run(itemId, x, process.env.TRACE === '1')
    console.log(`final x=${r.x.toFixed(2)} y=${r.y.toFixed(2)} t=${r.t.toFixed(2)}`)
    return
  }
  console.log('item      ' + XS.map((x) => x.toFixed(2).padStart(6)).join(' '))
  for (const item of ITEMS) {
    const rows: number[] = []
    const ys: number[] = []
    for (const x of XS) {
      const r = await run(item.id, x)
      rows.push(r.x)
      ys.push(r.y)
    }
    console.log(item.id.padEnd(9) + rows.map((d) => d.toFixed(2).padStart(6)).join(' '))
    console.log('   y: ' + ys.map((y) => y.toFixed(2).padStart(6)).join(' '))
  }
}

void main()
