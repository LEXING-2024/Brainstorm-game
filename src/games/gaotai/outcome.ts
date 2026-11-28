/** 单局判定与文案。距离优先，平局看落地次数与用时。 */
import type { RNG } from '../../core/math'
import { COPIES, TRACK } from './config'
import type { RoundResult, RunSummary } from './types'

export interface Outcome {
  result: RoundResult
  margin: number
  commentary: string
}

export function decide(player: RunSummary, ai: RunSummary, rng: RNG): Outcome {
  let result: RoundResult = 'tie'
  if (player.out !== ai.out) {
    result = player.out ? 'loss' : 'win'
  } else if (Math.abs(player.distance - ai.distance) >= 0.005) {
    result = player.distance > ai.distance ? 'win' : 'loss'
  } else if (player.bounces !== ai.bounces) {
    result = player.bounces < ai.bounces ? 'win' : 'loss'
  } else if (Math.abs(player.time - ai.time) > 0.02) {
    result = player.time < ai.time ? 'win' : 'loss'
  }

  const margin = Math.abs(player.distance - ai.distance)
  return { result, margin, commentary: commentOn(result, player, ai, margin, rng) }
}

function commentOn(
  result: RoundResult,
  p: RunSummary,
  a: RunSummary,
  margin: number,
  rng: RNG,
): string {
  if (p.out) return `它冲出了 ${TRACK.end} m 的赛道，物理替你做了决定。`
  if (a.out && result === 'win') return 'AI 冲过头了，这局靠的是它的贪心。'
  if (result === 'tie') return rng.pick(COPIES.tie)
  if (p.distance < 0.2) return COPIES.zero[0]
  if (result === 'win') {
    if (margin < 0.05) return `就赢 ${(margin * 100).toFixed(0)} 厘米，心跳比物品滚得还快。`
    return `${p.item.name}滑了 ${p.distance.toFixed(2)} m，${rng.pick(COPIES.win)}`
  }
  if (a.distance < 0.5) return 'AI 也没滚远，但就是比你多一点点，气不气。'
  return `${rng.pick(COPIES.lose)}（${a.item.name} ${a.distance.toFixed(2)} m）`
}
