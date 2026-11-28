/**
 * AI 的「田忌」思路：不比绝对强弱，只算这一局该出上马、中马还是下马。
 *
 * 两条硬约束：
 * ① 它**看不到你这一局选了什么**（双方摆位互相不可见，开局才揭晓），只能靠「你已经用掉哪几件」猜。
 * ② 它**不知道任何物品的实测滚距**。它手里只有一本通识账：轮子圆、球圆、遥控器带按键——
 *    凭这个估个大概强弱，还会看走眼（觉得会飞的回旋镖很猛，其实很短）。每局估分再抖一下，
 *    所以同一件东西它也可能今天觉得强、明天觉得弱。
 */
import type { RNG } from '../../core/math'
import { AI } from './config'
import type { ItemDef, ItemId } from './types'

export type Mood = 'all-in' | 'trade' | 'sacrifice' | 'gamble'

export interface Intel {
  /** AI 猜你这一局会出的那件（不是你真选的那件） */
  guess: ItemDef
  /** AI 自己还能用的物品 */
  pool: ItemDef[]
  aiWins: number
  playerWins: number
  target: number
}

export interface Decision {
  item: ItemDef
  mood: Mood
  /** 一句话心思，回合结算后给玩家看 */
  thought: string
  /** 落点基线偏移：负数往后留余量，正数往前搏 */
  bias: number
}

/** 它心里对某件物品的估分（只会是通识直觉 + 常识偏差，游戏里不存在真实距离表） */
export type Belief = (item: ItemDef) => number

/** 每局生成一份新的看法：同一轮内自洽，跨局会变，而且可能看走眼 */
export function beliefOf(rng: RNG): Belief {
  const memo = new Map<ItemId, number>()
  return (item: ItemDef): number => {
    const hit = memo.get(item.id)
    if (hit !== undefined) return hit
    const base = (AI.instinct[item.id] ?? 0.45) + (AI.misread[item.id] ?? 0)
    const value = Math.min(0.99, Math.max(0.05, base + rng.gauss(0, AI.beliefNoise)))
    memo.set(item.id, value)
    return value
  }
}

/**
 * 猜对手这一手会出什么：手里「看起来」最强的多半会被抬上来（尤其你到赛点的时候），
 * 剩下的概率随机——猜错就是这套策略的成本。
 */
export function guessOpponent(
  rng: RNG,
  candidates: ItemDef[],
  playerWins: number,
  target: number,
  belief: Belief,
): ItemDef {
  const sorted = [...candidates].sort((a, b) => belief(b) - belief(a))
  const atMatchPoint = target - playerWins <= 1
  const strongChance = atMatchPoint ? 0.78 : 0.55
  if (sorted.length === 0) return sorted[0]
  if (rng.chance(strongChance)) return sorted[0]
  return rng.pick(sorted)
}

export function decide(rng: RNG, intel: Intel, belief: Belief): Decision {
  const pool = [...(intel.pool.length ? intel.pool : [intel.guess])].sort((a, b) => belief(b) - belief(a))
  const top = pool[0]
  const bottom = pool[pool.length - 1]
  const mine = belief(intel.guess)
  const needMe = intel.target - intel.aiWins
  const needYou = intel.target - intel.playerWins

  // ① 我先到赛点：不留后手，上马全力
  if (needMe <= 1) {
    return { item: top, mood: 'all-in', bias: -0.12, thought: `我差 ${needMe} 局，上马不留后手` }
  }

  // ② 你到赛点：这局我输不起，也只能抬上马
  if (needYou <= 1) {
    return { item: top, mood: 'all-in', bias: -0.16, thought: '你也在赛点，只能硬碰' }
  }

  // ③ 猜你要抬上马、且比我手里最强的还高一档：送了，别浪费好马
  if (mine >= belief(top) + 0.16 && pool.length >= 4) {
    return { item: bottom, mood: 'sacrifice', bias: 0.36, thought: '猜你要抬上马，这局我送' }
  }

  // ④ 猜你出的是弱件：挑「刚好压过」的那件（池子强→弱排，取最后一个够用的）
  const justEnough = pool.filter((i) => belief(i) > mine + 0.05).pop()
  if (justEnough && pool.length >= 3) {
    return { item: justEnough, mood: 'trade', bias: -0.2, thought: '猜你出弱件，中马够赢' }
  }

  // ⑤ 只有上马能赢，但我还输得起：这局也送，把上马留到真正要赢的那局
  if (pool.length - needMe >= 1 && pool.length >= 4) {
    return { item: bottom, mood: 'sacrifice', bias: 0.32, thought: '只有上马能赢，不值得，送一局' }
  }

  // ⑥ 没得挑：上马或者赌一把最弱的
  if (pool.length >= 5 && rng.chance(AI.whimsyChance)) {
    return { item: bottom, mood: 'gamble', bias: 0.22, thought: '赌一手，说不定你也失误' }
  }
  return { item: top, mood: 'all-in', bias: -0.14, thought: '拿上马压你，稳一点' }
}
