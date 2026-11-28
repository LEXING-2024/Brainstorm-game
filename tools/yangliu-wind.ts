import { levelById } from '../src/games/yangliu/levels'
import { ClimateSim } from '../src/games/yangliu/climate'
import { propsOf } from './yangliu-refs'

const level = levelById(Number(process.argv[2]) || 5)
const sim = new ClimateSim(level, propsOf(level.id))
const ys = [390, 370, 350, 330, 310, 290, 270, 250, 230, 210]
for (let x = 380; x <= 520; x += 20) {
  const parts: string[] = []
  for (const y of ys) {
    const w = sim.windAt(x, y)
    parts.push(`${y}:${w.vx.toFixed(0)},${w.vy.toFixed(0)}`)
  }
  console.log(`x=${x} surf=${sim.terrain.surfaceYAt(x).toFixed(0)} | ${parts.join(' ')}`)
}
