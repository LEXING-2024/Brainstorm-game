import './styles/theme.css'
import './styles/home.css'
import { loadStats } from './core/storage'
import { LEVELS, isLevelUnlocked } from './games/duiliu/levels'
import { clearedCount, loadSave, starsMap, totalStars } from './games/duiliu/stats'
import { LEVELS as YL_LEVELS, isLevelUnlocked as ylUnlocked } from './games/yangliu/levels'
import {
  clearedCount as ylCleared,
  loadSave as ylLoad,
  starsMap as ylStars,
  totalStars as ylTotal,
} from './games/yangliu/stats'

const stats = loadStats()
const epRecordEl = document.querySelector<HTMLElement>('#ep-record')
const statLevelsEl = document.querySelector<HTMLElement>('#stat-levels')

// 第 01 期 1 个固定台 + 第 02 期 8 张地图 + 第 03/04 期关卡总数
if (statLevelsEl) statLevelsEl.textContent = String(1 + 8 + LEVELS.length + YL_LEVELS.length)

if (epRecordEl) {
  if (stats.plays > 0) {
    const pieces = [
      `本地最佳 ${stats.best.toFixed(2)} m`,
      `${stats.wins} 胜 ${stats.losses} 负${stats.ties > 0 ? ` ${stats.ties} 平` : ''}`,
      `玩了 ${stats.plays} 局`
    ]
    epRecordEl.textContent = pieces.join(' · ')
  } else {
    epRecordEl.textContent = '还没有记录，去放第一次。'
  }
}

// 第 03 期《对流烟道》的关卡进度
const dsave = loadSave()
const dstars = starsMap(dsave)
const dtotal = totalStars(dsave)
const dcleared = clearedCount(dsave)
const dStarsEl = document.querySelector<HTMLElement>('#dliu-stars')
const dSummaryEl = document.querySelector<HTMLElement>('#dliu-summary')
if (dStarsEl) dStarsEl.textContent = String(dtotal)
const dStarsCapEl = dStarsEl?.parentElement?.querySelector<HTMLElement>('i')
if (dStarsCapEl) dStarsCapEl.textContent = `/${LEVELS.length * 3} 星`
if (dSummaryEl) {
  const word =
    ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二'][LEVELS.length] ??
    String(LEVELS.length)
  dSummaryEl.textContent =
    dtotal >= LEVELS.length * 3
      ? `${word}条烟道全亮，${LEVELS.length * 3} 颗星收齐。`
      : dcleared === 0
        ? `${word}条烟道，等你一条一条点亮。`
        : `已通 ${dcleared}/${LEVELS.length} 关 · 再拿 ${LEVELS.length * 3 - dtotal} 颗星就全亮。`
}

for (const node of document.querySelectorAll<HTMLElement>('#dliu-track .track03-node')) {
  const id = Number(node.dataset.level)
  if (!Number.isFinite(id)) continue
  node.setAttribute('href', `./games/duiliu/index.html?level=${id}`)
  node.removeAttribute('aria-disabled')
  const stars = dstars[id] ?? 0
  const starsEl = node.querySelector<HTMLElement>('[data-stars]')
  if (starsEl) starsEl.textContent = '★'.repeat(stars) + '☆'.repeat(Math.max(0, 3 - stars))
  node.classList.toggle('is-cleared', stars > 0)
  node.classList.toggle('is-locked', !isLevelUnlocked(id, dstars))
}

// 第 04 期《洋流推演》的关卡进度
const ysave = ylLoad()
const ystars = ylStars(ysave)
const ytotal = ylTotal(ysave)
const ycleared = ylCleared(ysave)
const yStarsEl = document.querySelector<HTMLElement>('#yl-stars')
const ySummaryEl = document.querySelector<HTMLElement>('#yl-summary')
if (yStarsEl) yStarsEl.textContent = String(ytotal)
if (ySummaryEl) {
  const word =
    ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'][YL_LEVELS.length] ??
    String(YL_LEVELS.length)
  ySummaryEl.textContent =
    ytotal >= YL_LEVELS.length * 3
      ? `九块大陆全推完，${YL_LEVELS.length * 3} 颗星收齐。`
      : ycleared === 0
        ? `${word}块大陆，等你一块一块推演。`
        : `已推演 ${ycleared}/${YL_LEVELS.length} 块 · 再拿 ${YL_LEVELS.length * 3 - ytotal} 颗星就全亮。`
}

for (const node of document.querySelectorAll<HTMLElement>('#yl-track .track03-node')) {
  const id = Number(node.dataset.level)
  if (!Number.isFinite(id)) continue
  node.setAttribute('href', `./games/yangliu/index.html?level=${id}`)
  node.removeAttribute('aria-disabled')
  const stars = ystars[id] ?? 0
  const starsEl = node.querySelector<HTMLElement>('[data-stars]')
  if (starsEl) starsEl.textContent = '★'.repeat(stars) + '☆'.repeat(Math.max(0, 3 - stars))
  node.classList.toggle('is-cleared', stars > 0)
  node.classList.toggle('is-locked', !ylUnlocked(id, ystars))
}

// 第 02 期《无烟区》的本地战绩
const ep2El = document.querySelector<HTMLElement>('#ep2-record')
if (ep2El) {
  try {
    const raw = localStorage.getItem('bnd:wuyanqu:stats:v1')
    if (raw) {
      const s = JSON.parse(raw) as {
        plays?: number
        wins?: number
        losses?: number
        ties?: number
        best?: number
      }
      if ((s.plays ?? 0) > 0) {
        const best = typeof s.best === 'number' && s.best > 0 ? `${s.best.toFixed(1)}` : '—'
        ep2El.textContent = `本地最低无烟区烟量 ${best} · ${s.wins ?? 0} 胜 ${s.losses ?? 0} 负${(s.ties ?? 0) > 0 ? ` ${s.ties} 平` : ''} · 玩了 ${s.plays} 局`
      } else {
        ep2El.textContent = '还没有记录，去守第一块无烟区。'
      }
    }
  } catch {
    ep2El.textContent = '还没有记录，去守第一块无烟区。'
  }
}
