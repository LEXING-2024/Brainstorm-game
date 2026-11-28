/** 单关诊断：目标区云量、雨量、湿度随时间的变化。用法：npx tsx tools/yangliu-probe.ts 5 */
import { levelById } from '../src/games/yangliu/levels'
import { ClimateSim, idx } from '../src/games/yangliu/climate'
import { MAP } from '../src/games/yangliu/config'
import { zoneColumns } from '../src/games/yangliu/terrain'
import { propsOf } from './yangliu-refs'

const id = Number(process.argv[2]) || 1
const level = levelById(id)
const props = propsOf(id)
const sim = new ClimateSim(level, props)

console.log(`L${id} ${level.name} props=${props.map((p) => `${p.kind}(${p.x},${p.y})`).join(' ')}`)

for (let t = 0; t <= 20; t += 2) {
  while (sim.time < t) sim.step(1 / 60)
  const zone = level.zones[0]
  const cols = zoneColumns(level, sim.terrain, zone)
  let m = 0
  let c = 0
  let r = 0
  let w = 0
  for (const i of cols) {
    m += sim.moisture[i]
    w += sim.warmth[i]
    r += sim.rainNow[i]
    for (let j = 0; j < MAP.rows; j++) c += sim.cloud[idx(i, j)]
  }
  const n = Math.max(1, cols.length)
  const bands: string[] = []
  for (let x = 300; x <= 1100; x += 100) {
    const ii = Math.floor(x / 20)
    let cc = 0
    for (let j = 0; j < MAP.rows; j++) cc += sim.cloud[idx(ii, j)]
    bands.push(`${x}:${cc.toFixed(1)}/${sim.moisture[ii].toFixed(2)}`)
  }
  console.log(
    `t=${t} zone(${zone.label}) moist=${(m / n).toFixed(2)} warm=${(w / n).toFixed(2)} cloud=${(c / n).toFixed(2)} rain=${(r / n).toFixed(2)} | ${bands.join(' ')}`,
  )
}

console.log(sim.result().zones)
