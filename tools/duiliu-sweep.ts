import { levelById } from '../src/games/duiliu/levels'
import { buildFlow } from '../src/games/duiliu/field'
import { SmokeSim } from '../src/games/duiliu/smoke'
import type { PlacedProp } from '../src/games/duiliu/types'

const level = levelById(1)

interface Row {
  heatX: number
  coldX: number
  coldY: number
  net: number
  boxAvg: number
  boxMax: number
}

const rows: Row[] = []
for (const heatX of [220, 260, 300, 340]) {
  for (const coldX of [780, 840, 900, 960]) {
    for (const coldY of [300, 360, 420, 480]) {
      const props: PlacedProp[] = [
        { id: 1, kind: 'heat', x: heatX, y: 520, dir: 'h' },
        { id: 2, kind: 'cold', x: coldX, y: coldY, dir: 'h' },
      ]
      const flow = buildFlow(level, props)
      const sim = new SmokeSim(level, flow, 7, 1 / 60)
      sim.run(15)
      const zones = sim.zones()
      const net = zones.reduce((s, z) => s + z.score, 0)
      let boxSum = 0
      let boxMax = 0
      let boxCount = 0
      for (let y = 400; y <= 520; y += 16) {
        for (let x = coldX - 60; x <= coldX + 60; x += 16) {
          const c = sim.concentrationAt(x, y)
          boxSum += c
          boxMax = Math.max(boxMax, c)
          boxCount++
        }
      }
      rows.push({ heatX, coldX, coldY, net, boxAvg: boxSum / boxCount, boxMax })
    }
  }
}

rows.sort((a, b) => b.boxAvg - a.boxAvg)
for (const r of rows.slice(0, 20)) {
  console.log(
    `heat(${r.heatX},520) cold(${r.coldX},${r.coldY}) 小格avg=${r.boxAvg.toFixed(3)} max=${r.boxMax.toFixed(2)} 大格净=${r.net.toFixed(2)}`,
  )
}
