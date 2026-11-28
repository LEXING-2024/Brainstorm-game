/** 11 胜制：先到 11 分赢下整场，最多 21 局。平局不计分。 */
import { SERIES } from './config'
import type { RoundResult } from './types'

export interface SeriesState {
  player: number
  ai: number
  round: number
  target: number
}

export function newSeries(): SeriesState {
  return { player: 0, ai: 0, round: 1, target: SERIES.target }
}

export function applyResult(state: SeriesState, result: RoundResult): SeriesState {
  const next: SeriesState = { ...state, round: state.round + 1 }
  if (result === 'win') next.player += 1
  if (result === 'loss') next.ai += 1
  return next
}

export function seriesWinner(state: SeriesState): 'player' | 'ai' | null {
  if (state.player >= state.target) return 'player'
  if (state.ai >= state.target) return 'ai'
  return null
}

export function seriesLine(state: SeriesState): string {
  return `第 ${state.round} 局 · ${state.player} : ${state.ai}`
}
