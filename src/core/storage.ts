/**
 * 本地存档：战绩、最佳距离、连胜、成就。
 */
export interface GaotaiStats {
  plays: number
  wins: number
  losses: number
  ties: number
  best: number
  streak: number
  bestStreak: number
  achievements: string[]
}

export interface Achievement {
  id: string
  name: string
  desc: string
  icon: string
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-win', name: '第一次赢', desc: '首次战胜 AI', icon: '🏆' },
  { id: 'long-shot', name: '放得挺远', desc: '单次距离超过 5 米', icon: '📏' },
  { id: 'slipper-win', name: '拖鞋战神', desc: '用拖鞋战胜 AI', icon: '🩴' },
  { id: 'remote-win', name: '遥控奇迹', desc: '用遥控器战胜 AI', icon: '📱' },
  { id: 'no-bounce', name: '一路到底', desc: '0 次弹跳还赢了', icon: '🎯' },
  { id: 'bounce-master', name: '弹跳狂魔', desc: '弹跳 5 次以上并获胜', icon: '🫧' },
  { id: 'comeback', name: '趁它卡住', desc: 'AI 没滚远时反超获胜', icon: '🐢' },
  { id: 'photo-finish', name: '一厘米险胜', desc: '以 2 厘米以内的差距获胜', icon: '📐' },
  { id: 'streak-3', name: '三连放', desc: '连续战胜 AI 3 次', icon: '🔥' },
]

const KEY = 'bnd:gaotai:stats:v1'

const EMPTY: GaotaiStats = {
  plays: 0,
  wins: 0,
  losses: 0,
  ties: 0,
  best: 0,
  streak: 0,
  bestStreak: 0,
  achievements: [],
}

export function loadStats(): GaotaiStats {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...EMPTY, achievements: [] }
    const parsed = JSON.parse(raw) as Partial<GaotaiStats>
    return {
      ...EMPTY,
      ...parsed,
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
    }
  } catch {
    return { ...EMPTY, achievements: [] }
  }
}

export function saveStats(stats: GaotaiStats): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(stats))
  } catch {
    /* 隐私模式下忽略 */
  }
}

export interface AchievementContext {
  win: boolean
  tie: boolean
  distance: number
  aiDistance: number
  margin: number
  bounces: number
  playerItem: string
  aiItem: string
  playerOut: boolean
  aiOut: boolean
}

export function evaluateAchievements(
  ctx: AchievementContext,
  stats: GaotaiStats,
  nextStreak: number,
): string[] {
  const unlocked = new Set(stats.achievements)
  const add = (id: string, condition: boolean) => {
    if (condition && !unlocked.has(id)) unlocked.add(id)
  }
  add('first-win', ctx.win)
  add('long-shot', ctx.distance >= 5)
  add('slipper-win', ctx.win && ctx.playerItem === 'slipper')
  add('remote-win', ctx.win && ctx.playerItem === 'remote')
  add('no-bounce', ctx.win && ctx.bounces === 0)
  add('bounce-master', ctx.win && ctx.bounces >= 5)
  add('comeback', ctx.win && ctx.aiDistance < 4)
  add('photo-finish', ctx.win && ctx.margin <= 0.02)
  add('streak-3', ctx.win && nextStreak >= 3)
  return Array.from(unlocked)
}

export interface RecordOutcome {
  result: 'win' | 'loss' | 'tie'
  distance: number
}

export function recordGame(outcome: RecordOutcome, stats: GaotaiStats): GaotaiStats {
  const next: GaotaiStats = {
    ...stats,
    plays: stats.plays + 1,
    best: Math.max(stats.best, outcome.distance),
  }
  if (outcome.result === 'win') {
    next.wins += 1
    next.streak = stats.streak + 1
    next.bestStreak = Math.max(stats.bestStreak, next.streak)
  } else if (outcome.result === 'loss') {
    next.losses += 1
    next.streak = 0
  } else {
    next.ties += 1
    next.streak = 0
  }
  return next
}
