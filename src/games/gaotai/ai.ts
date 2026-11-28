/**
 * AI 对手：盲选——它看不到你这一局摆了什么，只看得到你之前用掉的物品，
 * 靠这些推断你手里还剩什么，再按「田忌」策略出件、摆位。
 *
 * 它只知道通识：轮子圆、卷纸是个筒、遥控器扁带按键——估个大概强弱而已，
 * 没有任何物品的实测滚距，也不知道台面上哪一列最占便宜。摆放全凭手感，
 * 所以同一件东西两次出手，距离可以差不少。
 */
import type { RNG } from '../../core/math'
import { AI } from './config'
import { clampPlaceFor } from './level3d'
import { ITEMS } from './items'
import { beliefOf, decide, guessOpponent, type Belief, type Mood } from './strategy'
import type { ItemDef, ItemId } from './types'

export interface AiIntel {
  /** 你已经用掉的物品（都是公开信息：每局跑完双方物品就揭晓） */
  playerUsed: ItemId[]
  aiWins: number
  playerWins: number
  target: number
}

export interface AIPlan {
  item: ItemDef
  x: number
  z: number
  yawDeg: number
  /** 它猜你这一手会出哪件（结算时可以摊牌） */
  guess: ItemDef
  mood: Mood
  thought: string
}

export function planAi(rng: RNG, aiUsed: ItemId[], intel: AiIntel): AIPlan {
  // AI 也有自己的一箱 21 件：用过的先不放回，用光了才补满
  const left = ITEMS.filter((i) => !aiUsed.includes(i.id))
  const pool = left.length ? left : ITEMS
  // 你的箱子：21 件里除去已经露过面的
  const playerLeft = ITEMS.filter((i) => !intel.playerUsed.includes(i.id))
  const belief: Belief = beliefOf(rng)
  const guess = guessOpponent(rng, playerLeft, intel.playerWins, intel.target, belief)

  const decision = decide(rng, {
    guess,
    pool,
    aiWins: intel.aiWins,
    playerWins: intel.playerWins,
    target: intel.target,
  }, belief)

  const item = decision.item
  // 朝向：只按常识摆——瓶要横躺；其余随手歪一点，偶尔歪得明显
  const lay = item.id === 'bottle' ? 90 : 0
  const wide = rng.chance(AI.yawWideChance) ? rng.gauss(0, 55) : 0
  const yawDeg = Math.round((((lay + wide + rng.gauss(0, AI.yawNoiseDeg)) % 360) + 360) % 360)

  // 落点：没有最优列，中段凭手感，偶尔伸手贴边；宽件仍旧收进滑道内宽
  const edge = rng.chance(AI.place.edgeChance) ? (rng.chance(0.5) ? 1 : -1) * AI.place.edgeX : 0
  const place = clampPlaceFor(item, {
    x: decision.bias + edge + rng.gauss(0, AI.place.noise),
    z: rng.gauss(0, AI.zNoise),
    yawDeg,
    pitchDeg: 0,
    rollDeg: 0,
  })

  return {
    item,
    x: place.x,
    z: place.z,
    yawDeg,
    guess,
    mood: decision.mood,
    thought: decision.thought,
  }
}
