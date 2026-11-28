import { levelById } from '../src/games/duiliu/levels'
import { buildFlow, cellCenterX, cellCenterY, idxOf } from '../src/games/duiliu/field'
import { SmokeSim } from '../src/games/duiliu/smoke'
import { MAP } from '../src/games/duiliu/config'
import type { PlacedProp } from '../src/games/duiliu/types'

const level = levelById(1)
const props: PlacedProp[] = [
  { id: 1, kind: 'heat', x: 300, y: 520, dir: 'h' },
  { id: 2, kind: 'cold', x: 860, y: 366, dir: 'h' },
]
const flow = buildFlow(level, props)

for (const y of [526, 500, 480, 460, 440]) {
  const j = Math.floor(y / MAP.cell)
  let line = `y=${y} j=${j}: `
  for (const x of [196, 200, 220, 240, 260, 280, 300, 320]) {
    const i = Math.floor(x / MAP.cell)
    const k = idxOf(i, j)
    line += `x${x}(${flow.vx[k].toFixed(1)},${flow.vy[k].toFixed(1)}) `
  }
  console.log(line)
}

const sim = new SmokeSim(level, flow, 7, 1 / 60)
for (let s = 1; s <= 15; s++) {
  sim.run(1)
  let mass = 0
  let mx = 0
  let my = 0
  let maxX = 0
  let minY = 9999
  let maxC = 0
  const data = sim.data()
  for (let j = 1; j <= MAP.rows - 3; j++) {
    for (let i = 1; i <= MAP.cols - 2; i++) {
      const k = idxOf(i, j)
      const v = data[k]
      if (v <= 0) continue
      mass += v
      mx += v * cellCenterX(i)
      my += v * cellCenterY(j)
      if (v > 0.02) {
        maxX = Math.max(maxX, cellCenterX(i))
        minY = Math.min(minY, cellCenterY(j))
      }
      maxC = Math.max(maxC, v)
    }
  }
  console.log(
    `t=${s}s mass=${mass.toFixed(2)} maxC=${maxC.toFixed(2)} frontX=${maxX.toFixed(0)} topY=${minY.toFixed(0)} centroid=(${(mx / Math.max(mass, 1e-9)).toFixed(0)},${(my / Math.max(mass, 1e-9)).toFixed(0)}) lost=${sim.lost.toFixed(2)}`,
  )
}

console.log('concentration at t=15:')
for (const y of [120, 200, 280, 360, 440, 520]) {
  let line = `y=${y}: `
  for (const x of [300, 400, 500, 600, 700, 760, 820, 860, 900, 960]) {
    line += `${x}:${sim.concentrationAt(x, y).toFixed(2)} `
  }
  console.log(line)
}
