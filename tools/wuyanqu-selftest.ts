/**
 * 无头自检：不打开浏览器，直接跑所有地图的烟场与 AI 摆位。
 * npx tsx tools/wuyanqu-selftest.ts
 */
import { RNG } from '../src/core/math'
import { DIFFICULTY, NO_SMOKE, TIME } from '../src/games/wuyanqu/config'
import { MAPS } from '../src/games/wuyanqu/maps'
import { applyMap, buildSolid, canPlace, emptyPlayerProps, repairPlacement } from '../src/games/wuyanqu/map'
import { planAi, emptyHistory } from '../src/games/wuyanqu/ai'
import { Smoke } from '../src/games/wuyanqu/smoke'
import type { Difficulty } from '../src/games/wuyanqu/config'
import type { Prop } from '../src/games/wuyanqu/types'

function score(player: Prop[], ai: Prop[]): { p: number; a: number; roomP: number; roomA: number; filtered: number } {
  const solid = buildSolid(player, ai)
  const f = new Smoke(player, ai, solid)
  const steps = Math.round(TIME.release * 60)
  for (let i = 0; i < steps; i++) f.step()
  return {
    p: f.score('player'),
    a: f.score('ai'),
    roomP: f.roomScore('player'),
    roomA: f.roomScore('ai'),
    filtered: f.filtered.player,
  }
}

function playerLab(): Prop[] {
  const props = emptyPlayerProps()
  for (const p of props) {
    p.placed = true
    if (!canPlace(props, p, p.id)) {
      Object.assign(p, repairPlacement(props.filter((q) => q.id !== p.id), p), { placed: true })
    }
  }
  return props
}

function allLegal(props: Prop[]): boolean {
  return props.every((p) => canPlace(props.filter((q) => q.id !== p.id), p, p.id))
}

const rng = new RNG(20261128)
const diffs: Difficulty[] = ['easy', 'normal', 'hard']
const scores: number[] = []
const signatures = new Set<string>()

for (const def of MAPS) {
  applyMap(def.id)
  const signature = JSON.stringify([def.room, def.pillars, def.walls, def.doorYs])
  if (signatures.has(signature)) throw new Error(`${def.id} 和别的地图几何完全一样`)
  signatures.add(signature)
  console.log(`\n=== ${def.name} ${def.room}×${def.room} · 柱 ${def.pillars.length} · 墙 ${def.walls.length} · 门 ${def.doorYs.join('/')} ===`)

  const initial = emptyPlayerProps().map((p) => ({ ...p, placed: true }))
  console.log(`开局 4 件默认位合法=${allLegal(initial)}`)
  if (!allLegal(initial)) throw new Error(`${def.id} 的开局默认位不合法`)

  for (const d of diffs) {
    const plan = planAi({ difficulty: d, history: emptyHistory(), rng })
    console.log(`AI ${d} ${plan.persona} 摆位合法=${allLegal(plan.props)} 门注=${plan.doorBet + 1}`)
    if (!allLegal(plan.props)) throw new Error(`${def.id} 的 AI 摆位越界/重叠`)
  }

  const lab = playerLab()
  const aiPlan = planAi({ difficulty: 'normal', history: emptyHistory(), rng })
  const base = score(lab, aiPlan.props)
  const zoneBoard = lab.find((p) => p.kind === 'board')
  console.log(`玩家实验位挡板：位置=${zoneBoard?.x},${zoneBoard?.y} 合法=${allLegal(lab)}`)
  console.log(`实验位 vs AI(${aiPlan.persona})：无烟区 ${base.p.toFixed(1)} / ${base.a.toFixed(1)}；全屋 ${base.roomP.toFixed(1)} / ${base.roomA.toFixed(1)}`)
  scores.push(base.p, base.a, base.roomP, base.roomA)

  const sourceInZone = { ...lab.find((p) => p.kind === 'source')!, x: NO_SMOKE.x1 / 2, y: def.room / 2, placed: true }
  console.log(`烟源禁放无烟区：${!canPlace([], sourceInZone, sourceInZone.id)}`)

  const sealed = lab.map((p) => (p.kind === 'board' ? { ...p, x: def.room - 12, y: (NO_SMOKE.entry.y0 + NO_SMOKE.entry.y1) / 2 } : p))
  const sealedScore = score(sealed, aiPlan.props)
  console.log(`挡板堵入口：无烟区 ${sealedScore.p.toFixed(1)}（比原来 ${(sealedScore.p - base.p).toFixed(1)}）`)
  scores.push(sealedScore.p)

  if (!allLegal(lab)) throw new Error(`${def.id} 的玩家实验位不合法`)
}

if (!scores.every(Number.isFinite)) throw new Error('分数出现 NaN')
if (!scores.every((v) => v >= 0 && v <= 400)) throw new Error('分数超出 0～400')
console.log(`\n自检通过：${MAPS.length} 张地图、3 档 AI、双烟源合并`)
