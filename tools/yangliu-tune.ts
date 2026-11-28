/** 关卡调参：对同一关试多组布局，打印每个目标区的水汽 / 温度 / 总分。用法：npx tsx tools/yangliu-tune.ts 4 */
import { levelById, starsFor } from '../src/games/yangliu/levels'
import { ClimateSim } from '../src/games/yangliu/climate'
import { buildTerrain, canPlace } from '../src/games/yangliu/terrain'
import type { PlacedProp, PropKind } from '../src/games/yangliu/types'
import type { RefProp } from './yangliu-refs'

const id = Number(process.argv[2]) || 1
const level = levelById(id)

const CANDIDATES: Record<number, Array<{ name: string; props: RefProp[] }>> = {
  2: [
    {
      name: '双暖贴岸',
      props: [
        { kind: 'warm', x: 250, y: 420 },
        { kind: 'warm', x: 330, y: 420 },
      ],
    },
    {
      name: '近岸+外海',
      props: [
        { kind: 'warm', x: 210, y: 420 },
        { kind: 'warm', x: 320, y: 420 },
      ],
    },
  ],
  4: [
    {
      name: '基准',
      props: [
        { kind: 'warm', x: 170, y: 420 },
        { kind: 'wind', x: 560, y: 320, dir: 0, power: 1 },
        { kind: 'cold', x: 1160, y: 420 },
      ],
    },
    {
      name: '暖流远投',
      props: [
        { kind: 'warm', x: 105, y: 420 },
        { kind: 'wind', x: 560, y: 320, dir: 0, power: 1 },
        { kind: 'cold', x: 1160, y: 420 },
      ],
    },
    {
      name: '弱风',
      props: [
        { kind: 'warm', x: 170, y: 420 },
        { kind: 'wind', x: 560, y: 320, dir: 0, power: 0 },
        { kind: 'cold', x: 1160, y: 420 },
      ],
    },
    {
      name: '寒流近岸',
      props: [
        { kind: 'warm', x: 150, y: 420 },
        { kind: 'wind', x: 560, y: 320, dir: 0, power: 1 },
        { kind: 'cold', x: 1050, y: 420 },
      ],
    },
  ],
  6: [
    {
      name: '暖290无寒',
      props: [{ kind: 'warm', x: 290, y: 420 }],
    },
    {
      name: '暖290寒300',
      props: [
        { kind: 'warm', x: 290, y: 420 },
        { kind: 'cold', x: 300, y: 420 },
      ],
    },
    {
      name: '暖290寒340',
      props: [
        { kind: 'warm', x: 290, y: 420 },
        { kind: 'cold', x: 340, y: 420 },
      ],
    },
    {
      name: '暖290寒380',
      props: [
        { kind: 'warm', x: 290, y: 420 },
        { kind: 'cold', x: 380, y: 420 },
      ],
    },
    {
      name: '暖250寒380',
      props: [
        { kind: 'warm', x: 250, y: 420 },
        { kind: 'cold', x: 380, y: 420 },
      ],
    },
  ],
  8: [
    {
      name: '基准',
      props: [
        { kind: 'warm', x: 270, y: 420 },
        { kind: 'wind', x: 340, y: 370, dir: 0, power: 2 },
        { kind: 'wind', x: 620, y: 330, dir: 0, power: 2 },
      ],
    },
    {
      name: '第二台更近',
      props: [
        { kind: 'warm', x: 270, y: 420 },
        { kind: 'wind', x: 340, y: 370, dir: 0, power: 2 },
        { kind: 'wind', x: 560, y: 330, dir: 0, power: 2 },
      ],
    },
  ],
  9: [
    {
      name: '基准',
      props: [
        { kind: 'warm', x: 180, y: 420 },
        { kind: 'wind', x: 500, y: 300, dir: 0, power: 2 },
        { kind: 'cold', x: 1180, y: 420 },
        { kind: 'terra', x: 700, y: 176, mode: 0 },
      ],
    },
    {
      name: '暖流远投弱风',
      props: [
        { kind: 'warm', x: 110, y: 420 },
        { kind: 'wind', x: 500, y: 300, dir: 0, power: 1 },
        { kind: 'cold', x: 1180, y: 420 },
        { kind: 'terra', x: 700, y: 176, mode: 0 },
      ],
    },
    {
      name: '不拔峰',
      props: [
        { kind: 'warm', x: 150, y: 420 },
        { kind: 'wind', x: 500, y: 300, dir: 0, power: 2 },
        { kind: 'cold', x: 1180, y: 420 },
      ],
    },
  ],
}

const list = CANDIDATES[id]
if (!list) {
  console.log(`没有为第 ${id} 关配置候选布局`)
} else {
  for (const cand of list) {
    const terrain0 = buildTerrain(level, [])
    const props: PlacedProp[] = cand.props.map((p, i) => ({
      id: i + 1,
      kind: p.kind as PropKind,
      x: p.x,
      y: p.kind === 'terra' ? terrain0.surfaceYAt(p.x) : p.y,
      dir: p.dir ?? 0,
      power: p.power ?? 1,
      mode: p.mode ?? 0,
    }))
    const legal = props.every((p) => canPlace(level, terrain0, props, p.kind, p.x, p.y, p.dir, p.power, p.mode, p.id))
    const sim = new ClimateSim(level, props)
    sim.run(20)
    const r = sim.result()
    const stars = starsFor(level.thresholds, r.net)
    console.log(
      `\n[${cand.name}] ${legal ? '合法' : '非法'} net=${r.net.toFixed(1)} ${stars}★`,
    )
    for (const z of r.zones) {
      console.log(`  ${z.zone.label} ${z.zone.want} m=${z.moisture.toFixed(2)} w=${z.warmth.toFixed(2)} score=${z.score.toFixed(0)}/${z.zone.value}`)
    }
  }
}
