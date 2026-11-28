import { levelById } from '../src/games/duiliu/levels'
import { buildFlow, legalPlacement, sampleFlow } from '../src/games/duiliu/field'
import { SmokeSim } from '../src/games/duiliu/smoke'
import type { PlacedProp } from '../src/games/duiliu/types'

const id = Number(process.argv[2] ?? 2)
const level = levelById(id)
const props: PlacedProp[] = []
for (let i = 3; i < process.argv.length; i += 3) {
  props.push({
    id: props.length + 1,
    kind: process.argv[i] as PlacedProp['kind'],
    x: Number(process.argv[i + 1]),
    y: Number(process.argv[i + 2]),
    dir: 'h',
  })
}
if (props.length === 0) {
  props.push(
    { id: 1, kind: 'heat', x: 500, y: 520, dir: 'h' },
    { id: 2, kind: 'cold', x: 900, y: 470, dir: 'h' },
  )
}

const flow = buildFlow(level, props)
let legal = true
for (let i = 0; i < props.length; i++) {
  const p = props[i]
  const ok = legalPlacement(level, props.slice(0, i), p.kind, p.x, p.y, p.dir ?? 'h')
  if (!ok) legal = false
  console.log(`${p.kind}(${p.x},${p.y}) legal=${ok}`)
}
console.log(`all legal=${legal}`)
for (const y of [380, 400, 440, 480, 520]) {
  let line = `y=${y}: `
  for (const x of [480, 520, 560, 580, 620, 700, 800, 900, 1000]) {
    const v = sampleFlow(flow, x, y)
    line += `${x}(${v.vx.toFixed(0)},${v.vy.toFixed(0)}) `
  }
  console.log(line)
}

const sim = new SmokeSim(level, flow, 7, 1 / 60)
sim.run(15)
const zones = sim.zones()
for (const z of zones) console.log(`${z.zone.label} mean=${(z.mean * 100).toFixed(1)} score=${z.score.toFixed(1)}`)
console.log('at 15s')
for (const y of [360, 400, 440, 480, 520]) {
  let line = `y=${y}: `
  for (const x of [500, 560, 620, 700, 800, 900, 1000]) {
    line += `${x}:${(sim.concentrationAt(x, y) * 100).toFixed(0)} `
  }
  console.log(line)
}
