/**
 * 软体性能拆分：求解 / 渲染顶点 / 剖面查询 各占多少
 * 用法：npx tsx tools/softbench.ts [banana]
 */
import { ITEMS } from '../src/games/gaotai/items'
import { SoftBody3D } from '../src/games/gaotai/soft/body'
import { softTopology } from '../src/games/gaotai/soft/mesh'
import { trackProfile } from '../src/games/gaotai/soft/profile'
import type { ItemId } from '../src/games/gaotai/types'

const id = (process.argv[2] as ItemId) || 'banana'
const item = ITEMS.find((i) => i.id === id)!
const topo = softTopology(item)
const body = new SoftBody3D(item, 1, { x: 0, z: 0, yawDeg: 0, pitchDeg: 0, rollDeg: 0 })

const DT = 1 / 120
const N = 400

// 先热身 150 步，别把 JIT 编译算进去
for (let i = 0; i < 150; i++) body.step(DT)

// 1) 整步
// 1) 整步 ×3 轮，看稳态
for (let round = 0; round < 3; round++) {
  const tStart = performance.now()
  let acc = 0
  for (let i = 0; i < N; i++) {
    body.step(DT)
    acc += body.lastStepMs + body.lastRenderMs
  }
  const wall = (performance.now() - tStart) / N
  console.log(`  第 ${round + 1} 轮整步 ${wall.toFixed(3)} ms（内部计时合计 ${(acc / N).toFixed(3)} ms）`)
}
let t = performance.now()
for (let i = 0; i < N; i++) body.step(DT)
const full = (performance.now() - t) / N

// 2) 只求解（碰撞回调照旧），不更新渲染顶点：把 updateRender 的耗时从整步里扣掉
t = performance.now()
for (let i = 0; i < N; i++) body.solver.step(DT, (() => 0) as never, 9.8)
const solve = (performance.now() - t) / N

// 3) 只做剖面查询：每质点一次
const prof = trackProfile()
const q = { hit: false, nx: 0, ny: 1, sd: 0, px: 0, py: 0, clamped: false }
const n = topo.n
const px = new Float32Array(n)
const py = new Float32Array(n)
for (let i = 0; i < n; i++) {
  px[i] = (i / n) * 6 - 0.5
  py[i] = 3 - (i / n) * 2
}
t = performance.now()
for (let k = 0; k < N; k++) {
  for (let i = 0; i < n; i++) prof.query(px[i], py[i], q)
}
const queries = (performance.now() - t) / N

console.log(
  `${item.name}: 质点 ${n} 三角 ${topo.tris.length / 3} 边 ${topo.edges.length / 2} 抗弯 ${topo.bends.length / 4}`,
)
console.log(`  整步 ${full.toFixed(3)} ms | 纯求解(无渲染) ${solve.toFixed(3)} ms | 单轮剖面查询 ${queries.toFixed(3)} ms`)
console.log(`  6 子步 → 每子步约 ${(full / 6).toFixed(3)} ms`)
console.log(`  内部计时：求解 ${body.lastStepMs.toFixed(3)} ms / 重算渲染顶点 ${body.lastRenderMs.toFixed(3)} ms`)

// 4) 只算约束（无碰撞、无积分），量约束本身
const s2 = body.solver
const T = 500
let t2 = performance.now()
for (let k = 0; k < T; k++) {
  ;(s2 as unknown as { solveEdges: (v: number) => void }).solveEdges(0.82)
  ;(s2 as unknown as { solveBends: (v: number) => void }).solveBends(0.26)
}
console.log(`  一轮约束(边+弯) ${((performance.now() - t2) / T).toFixed(3)} ms → 每步 6 子步×2 迭代 = 12 轮`)
