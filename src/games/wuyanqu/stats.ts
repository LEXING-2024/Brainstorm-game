/**
 * 《无烟区》本地存档：胜场、最低烟量、成就。
 * 成就都挂在物理梗上，不挂「玩满 100 局」这种凑数条件。
 */
import { STORAGE } from './config'
import type { RoundResult } from './types'

export interface Achievement {
  id: string
  name: string
  desc: string
  icon: string
  hidden?: boolean
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-win', name: '第一次赢', desc: '首次战胜 AI。', icon: '🏆' },
  { id: 'zero', name: '无烟区零烟', desc: '无烟区烟量低于 1.0 还赢。', icon: '🫧' },
  { id: 'board-save', name: '挡板反杀', desc: '挡板堵门或堵无烟区入口，并且赢下这局。', icon: '🚪' },
  { id: 'exhaust-mvp', name: '吸风机 MVP', desc: '滤芯吃掉 18 点以上的烟，并且赢。', icon: '🌀' },
  { id: 'one-point', name: '一口烟险胜', desc: '以 2 分以内的差距赢。', icon: '📏' },
  { id: 'double-seal', name: '双门全封', desc: '两个门都被挡板封死，还赢了。', icon: '🧱' },
  { id: 'hard-3', name: '困难三连', desc: '困难档连续赢 3 局。', icon: '🔥' },
  { id: 'sauna', name: '桑拿房胜利', desc: '自己全屋烟量超过 70 分还能赢。', icon: '🥵' },
  { id: 'fan-backfire', name: '风扇帮倒忙', desc: '风扇对着门猛吹，结果全屋超过 55 分还输了。', icon: '🌬️' },
  { id: 'self-seal', name: '你保护的是烟', desc: '挡板封住自己的主烟囱，然后输了。', icon: '🚬', hidden: true },
]

export interface WuyanquStats {
  plays: number
  wins: number
  losses: number
  ties: number
  /** 历史最低烟量（不论胜负） */
  best: number
  streak: number
  bestStreak: number
  hardStreak: number
  achievements: string[]
}

const EMPTY: WuyanquStats = {
  plays: 0,
  wins: 0,
  losses: 0,
  ties: 0,
  best: Infinity,
  streak: 0,
  bestStreak: 0,
  hardStreak: 0,
  achievements: [],
}

export function loadStats(): WuyanquStats {
  try {
    const raw = localStorage.getItem(STORAGE.stats)
    if (!raw) return { ...EMPTY, achievements: [] }
    const parsed = JSON.parse(raw) as Partial<WuyanquStats>
    return {
      ...EMPTY,
      ...parsed,
      best: typeof parsed.best === 'number' ? parsed.best : Infinity,
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
    }
  } catch {
    return { ...EMPTY, achievements: [] }
  }
}

export function saveStats(stats: WuyanquStats): void {
  try {
    localStorage.setItem(STORAGE.stats, JSON.stringify({ ...stats, best: Number.isFinite(stats.best) ? stats.best : 0 }))
  } catch {
    /* 隐私模式忽略 */
  }
}

export function recordRound(result: RoundResult, stats: WuyanquStats): { next: WuyanquStats; unlocked: Achievement[] } {
  const next: WuyanquStats = {
    ...stats,
    plays: stats.plays + 1,
    achievements: [...stats.achievements],
  }
  next.best = Math.min(stats.best, result.player)

  if (result.win) {
    next.wins += 1
    next.streak += 1
    next.bestStreak = Math.max(next.bestStreak, next.streak)
    next.hardStreak = result.difficulty === 'hard' ? next.hardStreak + 1 : 0
  } else if (result.loss) {
    next.losses += 1
    next.streak = 0
    next.hardStreak = 0
  } else {
    next.ties += 1
    next.streak = 0
    next.hardStreak = 0
  }

  const unlocked: Achievement[] = []
  const add = (id: string, on: boolean): void => {
    if (!on || next.achievements.includes(id)) return
    const a = ACHIEVEMENTS.find((q) => q.id === id)
    if (!a) return
    next.achievements.push(id)
    unlocked.push(a)
  }

  add('first-win', result.win)
  add('zero', result.win && result.player < 1.0)
  add('board-save', result.win && (result.playerBoardDoor >= 0 || result.playerBoardZone))
  add('exhaust-mvp', result.win && result.filtered.player >= 18)
  add('one-point', result.win && result.margin <= 2)
  add('double-seal', result.win && result.doubleSealed)
  add('hard-3', result.difficulty === 'hard' && next.hardStreak >= 3)
  add('sauna', result.win && result.playerRoom > 70)
  add('fan-backfire', result.loss && result.playerRoom > 55 && result.playerPushing)
  add('self-seal', result.loss && result.selfSealed)

  return { next, unlocked }
}

export function achievementProgress(stats: WuyanquStats): string {
  return `${stats.achievements.length}/${ACHIEVEMENTS.length}`
}
