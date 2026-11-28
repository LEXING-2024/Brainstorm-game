import { levelById } from '../src/games/duiliu/levels'
import { buildFlow, legalPlacement } from '../src/games/duiliu/field'
import { SmokeSim } from '../src/games/duiliu/smoke'
import type { PlacedProp, PropKind } from '../src/games/duiliu/types'

const level = levelById(Number(process.argv[2] ?? 1))
const dt = 1 / 30

interface Candidate {
  props: PlacedProp[]
  net: number
  stars: number
}

function evaluate(props: PlacedProp[]): Candidate {
  const flow = buildFlow(level, props)
  const sim = new SmokeSim(level, flow, 7, dt)
  sim.run(15)
  const zones = sim.zones()
  const net = Math.round(zones.reduce((s, z) => s + z.score, 0) * 10) / 10
  const t = level.thresholds
  const stars = net >= t.three ? 3 : net >= t.two ? 2 : net >= t.one ? 1 : 0
  return { props, net, stars }
}

function canPlace(props: PlacedProp[], kind: PropKind, x: number, y: number): boolean {
  return legalPlacement(level, props, kind, x, y, 'h')
}

const out: Candidate[] = []

if (level.id === 2) {
  for (const hx of [220, 250, 280, 310, 340, 370]) {
    for (const hy of [480, 510, 540]) {
      for (const cx of [760, 820, 880, 940, 1000]) {
        for (const cy of [380, 420, 460, 500]) {
          const props: PlacedProp[] = [
            { id: 1, kind: 'heat', x: hx, y: hy, dir: 'h' },
            { id: 2, kind: 'cold', x: cx, y: cy, dir: 'h' },
          ]
          if (!canPlace([], 'heat', hx, hy) || !canPlace(props.slice(0, 1), 'cold', cx, cy)) continue
          out.push(evaluate(props))
        }
      }
    }
  }
}

if (level.id === 3) {
  for (const h1x of [300, 340, 380, 420]) {
    for (const h2x of [700, 760, 800, 840, 880]) {
      for (const h2y of [220, 280, 340, 400]) {
        const props: PlacedProp[] = [
          { id: 1, kind: 'heat', x: h1x, y: 520, dir: 'h' },
          { id: 2, kind: 'heat', x: h2x, y: h2y, dir: 'h' },
        ]
        if (!canPlace([], 'heat', h1x, 520) || !canPlace(props.slice(0, 1), 'heat', h2x, h2y)) continue
        out.push(evaluate(props))
      }
    }
  }
}

if (level.id === 6) {
  for (const h1x of [280, 320, 360, 400]) {
    for (const h2x of [540, 580, 620, 660, 700]) {
      for (const h2y of [300, 360, 420, 480]) {
        for (const cx of [820, 900, 980, 1060]) {
          for (const cy of [240, 300, 360, 420]) {
            const props: PlacedProp[] = [
              { id: 1, kind: 'heat', x: h1x, y: 520, dir: 'h' },
              { id: 2, kind: 'heat', x: h2x, y: h2y, dir: 'h' },
              { id: 3, kind: 'cold', x: cx, y: cy, dir: 'h' },
            ]
            if (!canPlace([], 'heat', h1x, 520)) continue
            if (!canPlace(props.slice(0, 1), 'heat', h2x, h2y)) continue
            if (!canPlace(props.slice(0, 2), 'cold', cx, cy)) continue
            out.push(evaluate(props))
          }
        }
      }
    }
  }
}

if (level.id === 7) {
  for (const h1x of [300, 380, 460]) {
    for (const h1y of [480, 520]) {
      for (const h2x of [620, 760, 900]) {
        for (const h2y of [300, 420, 500]) {
          for (const c1x of [900, 1000]) {
            for (const c1y of [150, 300]) {
              for (const c2x of [960, 1050]) {
                for (const c2y of [100, 250, 400]) {
                  const props: PlacedProp[] = [
                    { id: 1, kind: 'heat', x: h1x, y: h1y, dir: 'h' },
                    { id: 2, kind: 'heat', x: h2x, y: h2y, dir: 'h' },
                    { id: 3, kind: 'cold', x: c1x, y: c1y, dir: 'h' },
                    { id: 4, kind: 'cold', x: c2x, y: c2y, dir: 'h' },
                  ]
                  if (!canPlace([], 'heat', h1x, h1y)) continue
                  if (!canPlace(props.slice(0, 1), 'heat', h2x, h2y)) continue
                  if (!canPlace(props.slice(0, 2), 'cold', c1x, c1y)) continue
                  if (!canPlace(props.slice(0, 3), 'cold', c2x, c2y)) continue
                  out.push(evaluate(props))
                }
              }
            }
          }
        }
      }
    }
  }
}

if (level.id === 8) {
  for (const h1x of [280, 340, 400]) {
    for (const h2x of [520, 600, 680]) {
      for (const h2y of [300, 380, 460]) {
        for (const cx of [820, 900, 980]) {
          for (const cy of [240, 320, 400]) {
            const props: PlacedProp[] = [
              { id: 1, kind: 'heat', x: h1x, y: 520, dir: 'h' },
              { id: 2, kind: 'heat', x: h2x, y: h2y, dir: 'h' },
              { id: 3, kind: 'cold', x: cx, y: cy, dir: 'h' },
            ]
            if (!canPlace([], 'heat', h1x, 520)) continue
            if (!canPlace(props.slice(0, 1), 'heat', h2x, h2y)) continue
            if (!canPlace(props.slice(0, 2), 'cold', cx, cy)) continue
            out.push(evaluate(props))
          }
        }
      }
    }
  }
}

if (level.id === 9) {
  for (const h1x of [180, 220, 260]) {
    for (const h1y of [460, 480, 500]) {
      for (const h2x of [1040, 1080, 1100]) {
        for (const h2y of [460, 480, 500]) {
          const props: PlacedProp[] = [
            { id: 1, kind: 'heat', x: h1x, y: h1y, dir: 'h' },
            { id: 2, kind: 'heat', x: h2x, y: h2y, dir: 'h' },
          ]
          if (!canPlace([], 'heat', h1x, h1y)) continue
          if (!canPlace(props.slice(0, 1), 'heat', h2x, h2y)) continue
          out.push(evaluate(props))
        }
      }
    }
  }
}

if (level.id === 10) {
  for (const hx of [180, 220, 260]) {
    for (const hy of [460, 480, 500]) {
      for (const bx of [860, 900, 940]) {
        for (const by of [430, 450, 470]) {
          const props: PlacedProp[] = [
            { id: 1, kind: 'heat', x: hx, y: hy, dir: 'h' },
            { id: 2, kind: 'board', x: bx, y: by, dir: 'v' },
          ]
          if (!canPlace([], 'heat', hx, hy)) continue
          if (!legalPlacement(level, props.slice(0, 1), 'board', bx, by, 'v')) continue
          out.push(evaluate(props))
        }
      }
    }
  }
}

if (level.id === 11) {
  for (const h1x of [180, 220, 260]) {
    for (const h2x of [1040, 1080, 1100]) {
      for (const cx of [600, 640, 680]) {
        for (const cy of [280, 300, 320]) {
          const props: PlacedProp[] = [
            { id: 1, kind: 'heat', x: h1x, y: 470, dir: 'h' },
            { id: 2, kind: 'heat', x: h2x, y: 470, dir: 'h' },
            { id: 3, kind: 'cold', x: cx, y: cy, dir: 'h' },
          ]
          if (!canPlace([], 'heat', h1x, 470)) continue
          if (!canPlace(props.slice(0, 1), 'heat', h2x, 470)) continue
          if (!canPlace(props.slice(0, 2), 'cold', cx, cy)) continue
          out.push(evaluate(props))
        }
      }
    }
  }
}

out.sort((a, b) => b.net - a.net)
const top = out.slice(0, 15)
for (const c of top) {
  console.log(
    `净=${c.net.toFixed(1)} ★${c.stars} ` +
      c.props.map((p) => `${p.kind}(${p.x},${p.y})`).join(' '),
  )
}
console.log(`evaluated ${out.length}, max=${top[0]?.net ?? 0}`)
