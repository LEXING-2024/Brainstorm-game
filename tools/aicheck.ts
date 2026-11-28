/**
 * AI 策略巡检：假打一整场（先到 11 胜），看 AI 是不是真的在「田忌」。
 *
 * 这里有两份数据，故意分开：
 * ① TRUE：物品的**真实**九档均值（sim3d 实测，只有这个巡检工具见过，游戏里 AI 和玩家都看不到）；
 * ② AI 的 instinct：只有通识直觉 + 常识偏差，没有任何实测数字（见 config.AI）。
 * 出牌用 ② 决策，赛果用 ① 加「摆放手感」的随机量来算 —— 同一件东西摆得不一样，距离就是不一样。
 *
 * 用法：npx tsx tools/aicheck.ts
 */
import { RNG } from '../src/core/math'
import { planAi } from '../src/games/gaotai/ai'
import { ITEMS } from '../src/games/gaotai/items'
import { AI, SERIES } from '../src/games/gaotai/config'
import type { ItemId } from '../src/games/gaotai/types'

/** 1:1 真实尺寸实测九档均值（m）：只给本工具算赛果，AI 读不到这张表 */
const TRUE: Record<ItemId, number> = {
  wheel: 13.5,
  ball: 11.5,
  football: 14.4,
  watermelon: 15.3,
  roll: 7.3,
  bottle: 4.5,
  mug: 3.5,
  dice: 2.8,
  box: 4.0,
  can: 5.6,
  mouse: 3.3,
  book: 2.3,
  banana: 3.1,
  thermos: 5.1,
  potato: 4.3,
  bread: 1.8,
  boomerang: 1.9,
  corn: 3.2,
  slipper: 2.5,
  remote: 3.5,
  spring: 4.0,
}

/** 摆放手感带来的距离抖动（±1.2 m 量级）：同一件物品，摆得歪一点就差不少 */
const PLACE_STD = 1.2

const rng = new RNG(20261128)
const target = SERIES.target
let player = 0
let ai = 0
let round = 1
const playerUsed: ItemId[] = []
const aiUsed: ItemId[] = []
let dealt = 0

// 玩家的出牌顺序：故意忽强忽弱，逼 AI 做取舍
const order: ItemId[] = [
  'bread', 'ball', 'mouse', 'watermelon', 'banana', 'wheel', 'football', 'boomerang',
  'corn', 'roll', 'potato', 'bottle', 'mug', 'dice', 'book', 'remote',
  'slipper', 'thermos', 'can', 'box', 'spring',
]

while (player < target && ai < target && round <= 23) {
  // 牌堆补货：剩不到两件就重新装满（跟游戏里一样）
  if (ITEMS.length - playerUsed.length < 1) playerUsed.length = 0
  if (ITEMS.length - aiUsed.length < 1) aiUsed.length = 0
  const playerItem = ITEMS.find((i) => i.id === order[(round - 1) % order.length])!
  // 盲摆：AI 只知道玩家「之前」用掉过什么，这一局的牌它看不到
  const plan = planAi(rng, [...aiUsed], {
    playerUsed,
    aiWins: ai,
    playerWins: player,
    target,
  })
  playerUsed.push(playerItem.id)
  aiUsed.push(plan.item.id)
  dealt += 1
  // 赛果只认真实均值 + 摆放手感
  const mine = TRUE[playerItem.id] + rng.gauss(0, PLACE_STD)
  const theirs = TRUE[plan.item.id] + rng.gauss(0, PLACE_STD)
  const win = mine > theirs
  if (win) player += 1
  else ai += 1
  const foot = `${plan.x >= 0 ? '+' : ''}${plan.x.toFixed(2)},${plan.z >= 0 ? '+' : ''}${plan.z.toFixed(2)} yaw ${plan.yawDeg}°`
  console.log(
    `第 ${String(round).padStart(2)} 局  你 ${playerItem.name.padEnd(4, '　')}(${TRUE[playerItem.id].toFixed(1)} m)` +
      `  vs  AI ${plan.item.name.padEnd(4, '　')}(${TRUE[plan.item.id].toFixed(1)} m)` +
      `  ${plan.mood.padEnd(9)}  ${win ? '你赢' : 'AI 赢'}   ${player}:${ai}` +
      `   摆位 ${foot}   「${plan.thought}」`,
  )
  round += 1
}

const dup = aiUsed.filter((id, i) => aiUsed.indexOf(id) !== i)
console.log(`\n终局 ${player}:${ai}（${player >= target ? '玩家' : 'AI'} 拿下）。AI 共出 ${dealt} 件，重复：${dup.length ? dup.join(',') : '无'}`)

// 顺手体检：AI 的「通识直觉」跟真实强弱差多远（差得越明显，越说明它没偷看实测表）
const trueList = ITEMS.map((i) => TRUE[i.id]).sort((a, b) => b - a)
const diffs = ITEMS.map((item) => ({
  name: item.name,
  true: TRUE[item.id],
  guess: (AI.instinct[item.id] ?? 0.45) + (AI.misread[item.id] ?? 0),
})).sort((a, b) => b.guess - a.guess)
console.log('\nAI 心里的强弱排名（通识）  vs  实测均值：')
for (const d of diffs) {
  console.log(
    `  ${d.name.padEnd(4, '　')} 心里 ${d.guess.toFixed(2)}   实测 ${d.true.toFixed(1)} m（第 ${trueList.indexOf(d.true) + 1} 名）`,
  )
}
