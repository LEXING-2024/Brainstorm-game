/**
 * 第 04 期《洋流推演》无头自检。
 *
 * 跑每关的参考布局，输出摆位合法性、目标区湿度 / 温度、净得分与星级。
 * 用法：npx tsx tools/yangliu-sim.ts [关卡号]
 */

import { LEVELS, levelById, starsFor } from '../src/games/yangliu/levels'
import { ClimateSim } from '../src/games/yangliu/climate'
import { buildTerrain, canPlace } from '../src/games/yangliu/terrain'
import { TIME } from '../src/games/yangliu/config'
import { propsOf } from './yangliu-refs'

function run(levelId: number): void {
  const level = levelById(levelId)
  const props = propsOf(levelId)
  const terrain0 = buildTerrain(level, [])
  const legal = props.map((p) => canPlace(level, terrain0, props, p.kind, p.x, p.y, p.dir, p.power, p.mode, p.id))
  const sim = new ClimateSim(level, props)
  sim.run(TIME.release)
  const result = sim.result(starsFor(level.thresholds, 0))
  const stars = starsFor(level.thresholds, result.net)
  console.log(`\n=== ${String(level.id).padStart(2, '0')} ${level.name} ===`)
  console.log(`摆位 ${legal.every(Boolean) ? '合法' : '非法'} [${legal.map((b) => (b ? '√' : '×')).join(' ')}]`)
  for (const z of result.zones) {
    console.log(
      `  ${z.zone.label.padEnd(5)} ${z.zone.want}  湿度 ${z.moisture.toFixed(3)}  温度 ${z.warmth.toFixed(3)}  ${z.state}  得分 ${z.score.toFixed(1)} / ${z.zone.value}`,
    )
  }
  console.log(
    `净得分 ${result.net.toFixed(1)} · ${stars} 星（门槛 ${level.thresholds.one}/${level.thresholds.two}/${level.thresholds.three}） · 总雨 ${result.rainTotal.toFixed(1)} · 目标雨占比 ${(result.efficiency * 100).toFixed(0)}%`,
  )
}

const only = Number(process.argv[2])
if (Number.isFinite(only) && only > 0) run(only)
else for (const lv of LEVELS) run(lv.id)
