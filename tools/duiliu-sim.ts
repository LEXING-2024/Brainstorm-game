/**
 * 《对流烟道》无头自检 / 调参工具。
 *
 *   npm run sim-duiliu
 *   npx tsx tools/duiliu-sim.ts --map
 *   npx tsx tools/duiliu-sim.ts --flow 1
 *   npx tsx tools/duiliu-sim.ts --smoke L1-A
 */

import { MAP, PHYS } from '../src/games/duiliu/config'
import { LEVELS, levelById } from '../src/games/duiliu/levels'
import { buildFlow, legalPlacement, sampleFlow } from '../src/games/duiliu/field'
import { SmokeSim, layoutSeed } from '../src/games/duiliu/smoke'
import { starsFor } from '../src/games/duiliu/levels'
import type { BoardDir, LevelDef, PlacedProp, PropKind } from '../src/games/duiliu/types'

interface Scenario {
  label: string
  level: number
  props: Array<[PropKind, number, number, BoardDir?]>
}

const SCENARIOS: Scenario[] = [
  // 第 1 关：翻墙 + 冷源按压
  { label: 'L1-A 空场', level: 1, props: [] },
  { label: 'L1-B 热源+冷源', level: 1, props: [['heat', 260, 520], ['cold', 840, 290]] },
  { label: 'L1-C 冷源压到底', level: 1, props: [['heat', 260, 520], ['cold', 840, 560]] },
  { label: 'L1-D 加挡板', level: 1, props: [['heat', 260, 520], ['cold', 840, 290], ['board', 620, 470]] },
  // 第 2 关：窄缝
  { label: 'L2-A 空场', level: 2, props: [] },
  { label: 'L2-B 缝后冷源', level: 2, props: [['heat', 250, 520], ['cold', 760, 480]] },
  { label: 'L2-C 冷源再往右', level: 2, props: [['heat', 250, 520], ['cold', 790, 480]] },
  { label: 'L2-D 加挡板', level: 2, props: [['heat', 250, 520], ['cold', 760, 480], ['board', 700, 360, 'h'], ['board', 680, 420, 'h']] },
  // 第 3 关：高处
  { label: 'L3-A 空场', level: 3, props: [] },
  { label: 'L3-B 双热源', level: 3, props: [['heat', 340, 520], ['heat', 880, 220]] },
  { label: 'L3-C 双热源+挡板', level: 3, props: [['heat', 340, 520], ['heat', 880, 220], ['board', 660, 300]] },
  // 第 4 关：取舍
  { label: 'L4-A 空场', level: 4, props: [] },
  { label: 'L4-B 走高格', level: 4, props: [['heat', 260, 520]] },
  { label: 'L4-C 热+冷', level: 4, props: [['heat', 260, 520], ['cold', 1000, 360]] },
  { label: 'L4-D 全上', level: 4, props: [['heat', 260, 520], ['cold', 1000, 360], ['board', 700, 300, 'h']] },
  // 第 5 关：陷阱
  { label: 'L5-A 空场', level: 5, props: [] },
  { label: 'L5-B 热源', level: 5, props: [['heat', 280, 500]] },
  { label: 'L5-C 热+冷压目标', level: 5, props: [['heat', 280, 500], ['cold', 700, 80]] },
  { label: 'L5-D 热+双冷', level: 5, props: [['heat', 280, 500], ['cold', 700, 80], ['cold', 950, 320]] },
  // 第 6 关：综合
  { label: 'L6-A 空场', level: 6, props: [] },
  { label: 'L6-B 双热', level: 6, props: [['heat', 280, 520], ['heat', 540, 420]] },
  { label: 'L6-C 双热+冷', level: 6, props: [['heat', 280, 520], ['heat', 540, 420], ['cold', 900, 420]] },
  { label: 'L6-D 全套', level: 6, props: [['heat', 280, 520], ['heat', 540, 420], ['cold', 900, 420], ['board', 620, 300, 'h'], ['board', 640, 520, 'h']] },
  // 第 7 关：地狱·逆流
  { label: 'L7-A 空场', level: 7, props: [] },
  { label: 'L7-B 最佳', level: 7, props: [['heat', 460, 480], ['heat', 760, 420], ['cold', 1000, 150], ['cold', 1050, 400]] },
  { label: 'L7-C 次优', level: 7, props: [['heat', 460, 480], ['heat', 900, 420], ['cold', 1000, 150], ['cold', 1050, 400]] },
  // 第 8 关：地狱·终局
  { label: 'L8-A 空场', level: 8, props: [] },
  { label: 'L8-B 最佳', level: 8, props: [['heat', 280, 520], ['heat', 520, 380], ['cold', 900, 320]] },
  // 第 9 关：特殊·双生
  { label: 'L9-A 空场', level: 9, props: [] },
  { label: 'L9-B 常规双热', level: 9, props: [['heat', 180, 470], ['heat', 1100, 470]] },
  { label: 'L9-C 单热', level: 9, props: [['heat', 180, 470]] },
  { label: 'L9-D 最佳', level: 9, props: [['heat', 220, 480], ['heat', 1040, 500]] },
  // 第 10 关：特殊·风口
  { label: 'L10-A 空场', level: 10, props: [] },
  { label: 'L10-B 单热', level: 10, props: [['heat', 180, 470]] },
  { label: 'L10-C 最佳', level: 10, props: [['heat', 180, 470], ['board', 900, 450, 'v']] },
  // 第 11 关：特殊·三塔
  { label: 'L11-A 空场', level: 11, props: [] },
  { label: 'L11-B 双热', level: 11, props: [['heat', 180, 470], ['heat', 1100, 470]] },
  { label: 'L11-C 常规', level: 11, props: [['heat', 180, 470], ['heat', 1100, 470], ['cold', 640, 300]] },
  { label: 'L11-D 最佳', level: 11, props: [['heat', 220, 470], ['heat', 1040, 470], ['cold', 680, 280]] },
]

function makeProps(sc: Scenario): PlacedProp[] {
  return sc.props.map(([kind, x, y, dir], i) => ({
    id: i + 1,
    kind,
    x,
    y,
    dir: dir ?? 'h',
  }))
}

function asciiMap(level: LevelDef): void {
  const step = 2
  const cols = MAP.cols / step
  const rows = MAP.rows / step
  const solid = buildFlow(level, []).solid
  let out = ''
  for (let j = 0; j < rows; j++) {
    let line = ''
    for (let i = 0; i < cols; i++) {
      const ii = i * step
      const jj = j * step
      const x = ii * MAP.cell + MAP.cell
      const y = jj * MAP.cell + MAP.cell
      const k = jj * MAP.cols + ii
      let ch = '.'
      if (solid[k]) ch = '#'
      if (Math.abs(x - level.source.x) < 28 && Math.abs(y - level.source.y) < 28) ch = 'S'
      for (const z of level.zones) {
        if (x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h) ch = z.value > 0 ? '+' : '-'
      }
      line += ch
    }
    out += line + '\n'
  }
  console.log(`\n== 第 ${level.id} 关 ${level.name} ==`)
  console.log(`源 (${level.source.x}, ${level.source.y})  门槛 ${level.thresholds.one}/${level.thresholds.two}/${level.thresholds.three}`)
  console.log(out)
}

function formatZones(sim: SmokeSim): string {
  return sim
    .zones()
    .map((z) => `${z.zone.label}${z.zone.value > 0 ? '+' : ''}${z.zone.value}=${z.score.toFixed(1)}(浓度${(z.mean * 100).toFixed(0)})`)
    .join(' ')
}

function runScenario(sc: Scenario, verbose = false): void {
  const level = levelById(sc.level)
  const props = makeProps(sc)
  let legal = true
  for (const p of props) {
    if (!legalPlacement(level, props.filter((q) => q.id !== p.id), p.kind, p.x, p.y, p.dir, p.id)) {
      legal = false
      console.log(`  ! ${sc.label} 摆位非法: ${p.kind} @ ${p.x},${p.y}`)
    }
  }
  const flow = buildFlow(level, props)
  let maxSpeed = 0
  let sumSpeed = 0
  let open = 0
  for (let k = 0; k < flow.speed.length; k++) {
    if (flow.solid[k]) continue
    maxSpeed = Math.max(maxSpeed, flow.speed[k])
    sumSpeed += flow.speed[k]
    open++
  }
  const sim = new SmokeSim(level, flow, layoutSeed(level.id, props), 1 / 60)
  const t0 = performance.now()
  sim.run(15)
  const ms = performance.now() - t0
  const res = sim.result()
  const stars = starsFor(level.thresholds, res.net)
  console.log(
    `${sc.label.padEnd(22)} 合法=${legal ? '√' : '×'} 风 max=${maxSpeed.toFixed(0)} avg=${(sumSpeed / Math.max(1, open)).toFixed(1)} | ` +
      `净 ${res.net.toFixed(1)} ${'★'.repeat(stars)} | ${formatZones(sim)} | 漏 ${(res.lostFraction * 100).toFixed(0)}% 抓 ${(res.capturedFraction * 100).toFixed(0)}% | ${ms.toFixed(0)}ms`,
  )
  if (verbose) {
    const data = sim.data()
    let rows = ''
    for (let j = 0; j < MAP.rows; j += 2) {
      let line = ''
      for (let i = 0; i < MAP.cols; i += 2) {
        const k = j * MAP.cols + i
        const c = data[k]
        line += c > 2.4 ? '█' : c > 1.6 ? '▓' : c > 0.9 ? '▒' : c > 0.35 ? '░' : flow.solid[k] ? '#' : ' '
      }
      rows += line + '\n'
    }
    console.log(rows)
  }
}

function flowVectors(levelId: number): void {
  const level = levelById(levelId)
  const sc =
    SCENARIOS.find((s) => s.level === levelId && s.props.length === 2) ??
    SCENARIOS.find((s) => s.level === levelId)
  const props = sc ? makeProps(sc) : []
  const flow = buildFlow(level, props, { project: process.argv.includes('--project') })
  let maxSpeed = 0
  let avg = 0
  let open = 0
  for (let k = 0; k < flow.speed.length; k++) {
    if (flow.solid[k]) continue
    maxSpeed = Math.max(maxSpeed, flow.speed[k])
    avg += flow.speed[k]
    open++
  }
  console.log(`flow level ${levelId} (${sc?.label ?? '空'}) raw=${process.argv.includes('--raw')} max=${maxSpeed.toFixed(1)} avg=${(avg / open).toFixed(1)}`)
  const arrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗']
  let out = ''
  for (let j = 0; j < MAP.rows; j += 2) {
    let line = ''
    for (let i = 0; i < MAP.cols; i += 2) {
      const k = j * MAP.cols + i
      if (flow.solid[k]) {
        line += '#'
        continue
      }
      const v = sampleFlow(flow, i * MAP.cell + MAP.cell, j * MAP.cell + MAP.cell)
      const sp = Math.hypot(v.vx, v.vy)
      if (sp < 5) {
        line += '·'
        continue
      }
      const ang = Math.atan2(v.vy, v.vx)
      const idx = Math.round(((ang + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8
      line += arrows[idx]
    }
    out += line + '\n'
  }
  console.log(out)
}

const args = process.argv.slice(2)
const withMap = args.includes('--map')
const flowArg = args.indexOf('--flow')
if (flowArg >= 0) {
  flowVectors(Number(args[flowArg + 1] ?? 1))
  process.exit(0)
}

if (withMap) {
  for (const lv of LEVELS) asciiMap(lv)
  process.exit(0)
}

const verboseLabel = args.find((a) => a.startsWith('L'))
for (const sc of SCENARIOS) runScenario(sc, verboseLabel !== undefined && sc.label.startsWith(verboseLabel))

const probeArg = args.find((a) => a.startsWith('--probe='))
if (probeArg) {
  const label = probeArg.split('=')[1]
  const sc = SCENARIOS.find((s) => s.label.startsWith(label))
  if (sc) {
    const level = levelById(sc.level)
    const flow = buildFlow(level, makeProps(sc))
    console.log(`probe ${label}`)
    for (const y of [560, 520, 480, 440, 400, 360, 320, 280, 240, 200, 160, 120]) {
      let line = `y=${String(y).padStart(3)}: `
      for (const x of [180, 220, 260, 300, 340, 380, 600, 700, 800, 860, 920, 1000]) {
        const v = sampleFlow(flow, x, y)
        line += `${x},${y}(${v.vx.toFixed(0)},${v.vy.toFixed(0)}) `
      }
      console.log(line)
    }
  }
}

