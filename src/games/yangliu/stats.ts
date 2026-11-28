/**
 * 第 04 期本地存档读取：首页只关心星级，写入仍由 game.ts 负责。
 */

import { STORAGE } from './config'
import { LEVELS } from './levels'
import type { YangliuSave } from './types'

const EMPTY: YangliuSave = { levels: {}, achievements: [], plays: 0 }

export function loadSave(): YangliuSave {
  try {
    const raw = localStorage.getItem(STORAGE.progress)
    if (!raw) return { ...EMPTY, levels: {}, achievements: [] }
    const parsed = JSON.parse(raw) as Partial<YangliuSave>
    return {
      levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
      plays: typeof parsed.plays === 'number' ? parsed.plays : 0,
    }
  } catch {
    return { ...EMPTY, levels: {}, achievements: [] }
  }
}

export function starsMap(save: YangliuSave): Record<number, number> {
  const out: Record<number, number> = {}
  for (const lv of LEVELS) out[lv.id] = save.levels[lv.id]?.stars ?? 0
  return out
}

export function totalStars(save: YangliuSave): number {
  return LEVELS.reduce((s, lv) => s + (save.levels[lv.id]?.stars ?? 0), 0)
}

export function clearedCount(save: YangliuSave): number {
  return LEVELS.filter((lv) => (save.levels[lv.id]?.stars ?? 0) > 0).length
}
