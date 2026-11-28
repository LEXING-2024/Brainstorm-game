/**
 * 台面高度扫描：不同 PLATE.y 下的落点距离分布（均值 / 极差）。
 * 用法：npx tsx tools/sweep.ts
 */
import { buildLaneWorld, initPhysics } from '../src/games/gaotai/physics3d'
import { ITEMS } from '../src/games/gaotai/items'
import { PLATE, TRACK } from '../src/games/gaotai/config'

const XS = [-0.4, -0.2, 0, 0.2, 0.4]
const DT = 1 / 120

async function run(itemId: string, x: number): Promise<number> {
  const item = ITEMS.find((i) => i.id === itemId)!
  const world = buildLaneWorld(1)
  const body = world.spawn(item, x, 0, 0)
  world.openDoor()
  let rest = 0
  let t = 0
  while (t < 14) {
    world.step(DT)
    t += DT
    if (body.position.y < TRACK.outY) break
    if (body.sleeping || body.speed() < 0.15) rest += DT
    else rest = 0
    if (rest > 0.8) break
  }
  const d = body.position.x
  world.dispose()
  return d
}

async function main(): Promise<void> {
  await initPhysics()
  for (const y of [1.84, 1.7, 1.55, 1.4]) {
    PLATE.y = y
    const all: number[] = []
    const lines: string[] = []
    for (const item of ITEMS) {
      const ds: number[] = []
      for (const x of XS) ds.push(await run(item.id, x))
      all.push(...ds)
      const mean = ds.reduce((a, b) => a + b, 0) / ds.length
      lines.push(`${item.id.padEnd(9)}${mean.toFixed(2).padStart(6)}  [${Math.min(...ds).toFixed(1)}..${Math.max(...ds).toFixed(1)}]`)
    }
    const mean = all.reduce((a, b) => a + b, 0) / all.length
    console.log(`\n=== PLATE.y = ${y}  全样均值 ${mean.toFixed(2)} m ===`)
    console.log(lines.join('\n'))
  }
}

void main()
