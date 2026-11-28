/** 结算面板：单局结果 + 整场比分。 */
import { ACHIEVEMENTS } from '../../core/storage'
import type { RoundResult, RunSummary } from './types'

export interface ResultView {
  result: RoundResult
  margin: number
  player: RunSummary
  ai: RunSummary
  commentary: string
  newAchievements: string[]
  series: { player: number; ai: number; round: number; target: number }
  matchOver: boolean
  matchWinner: 'player' | 'ai' | null
}

export function renderResult(root: HTMLElement, view: ResultView): void {
  const title = root.querySelector<HTMLElement>('#result-title')
  const sub = root.querySelector<HTMLElement>('#result-sub')
  const series = root.querySelector<HTMLElement>('#result-series')
  const again = root.querySelector<HTMLElement>('#btn-again')

  if (title) {
    if (view.matchOver && view.matchWinner === 'player') {
      title.textContent = '赢下整场'
      title.className = 'result-title win'
    } else if (view.matchOver && view.matchWinner === 'ai') {
      title.textContent = '整场输了'
      title.className = 'result-title lose'
    } else if (view.matchOver) {
      title.textContent = '整场打平'
      title.className = 'result-title tie'
    } else {
      title.textContent = view.result === 'win' ? '这一局你赢了' : view.result === 'tie' ? '平局' : '这一局输了'
      title.className = `result-title ${view.result === 'win' ? 'win' : view.result === 'tie' ? 'tie' : 'lose'}`
    }
  }

  if (sub) {
    if (view.matchOver) {
      sub.textContent =
        view.matchWinner === 'player'
          ? `你先到 ${view.series.target} 胜，整场收工。`
          : view.matchWinner === 'ai'
            ? `AI 先到 ${view.series.target} 胜，下回再来。`
            : '21 局打完，10-10，整场平局。'
    } else if (view.result === 'tie') {
      sub.textContent = '距离一样，这一局不算分'
    } else if (view.result === 'win') {
      sub.textContent = `领先 ${view.margin.toFixed(2)} m · ${view.player.item.name}争气`
    } else {
      sub.textContent = `落后 ${view.margin.toFixed(2)} m · ${view.ai.item.name}今天手感不错`
    }
  }

  if (series) {
    series.innerHTML = `
      <span>第 ${view.series.round} 局</span>
      <b>${view.series.player}<i> : </i>${view.series.ai}</b>
      <span>21局11胜</span>
    `
  }

  const compare = root.querySelector<HTMLElement>('#result-compare')
  if (compare) {
    compare.innerHTML = `
      <div class="compare-row ai">
        <span class="side">AI</span>
        <span class="what">${view.ai.item.name}</span>
        <strong>${view.ai.distance.toFixed(2)} <i>m</i></strong>
        <span class="detail">${view.ai.out ? '出界' : `${view.ai.bounces} 次落地`} · 峰值 ${view.ai.topSpeed.toFixed(1)} m/s</span>
      </div>
      <div class="compare-row me">
        <span class="side">你</span>
        <span class="what">${view.player.item.name}</span>
        <strong>${view.player.distance.toFixed(2)} <i>m</i></strong>
        <span class="detail">${view.player.out ? '出界' : `${view.player.bounces} 次落地`} · 峰值 ${view.player.topSpeed.toFixed(1)} m/s</span>
      </div>
    `
  }

  const commentary = root.querySelector<HTMLElement>('#commentary')
  if (commentary) commentary.textContent = view.commentary

  const ach = root.querySelector<HTMLElement>('#result-achievements')
  if (ach) {
    if (view.newAchievements.length) {
      ach.hidden = false
      ach.innerHTML = view.newAchievements
        .map((id) => {
          const a = ACHIEVEMENTS.find((x) => x.id === id)
          return a ? `<span class="ach-chip"><b>${a.icon}</b> 解锁：${a.name}</span>` : ''
        })
        .join('')
    } else {
      ach.hidden = true
      ach.innerHTML = ''
    }
  }

  if (again) again.textContent = view.matchOver ? '再来一场' : '下一局'
}
