/**
 * 第 03 期本地存档：每关星级 / 最高净得分 / 成就。
 * key: bnd:duiliu:progress:v1
 */

import { STORAGE } from './config'
import { LEVELS } from './levels'
import type { DuiliuSave, LevelProgress, PlacedProp, ZoneResult } from './types'

export interface AchievementDef {
  id: string
  name: string
  desc: string
  icon: string
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-clear', name: '烟道通了', desc: '首次通过任意一关', icon: '🚪' },
  { id: 'first-three', name: '三星烟道', desc: '首次拿到三星', icon: '✨' },
  { id: 'cold-only', name: '逆流而上', desc: '一个热源都不放，还通了关', icon: '🧊' },
  { id: 'zero-waste', name: '一滴不漏', desc: '超过一半的烟进了正分格', icon: '🎯' },
  { id: 'one-heat-two', name: '一源两用', desc: '一个热源，喂到两个正分格', icon: '🔥' },
  { id: 'minimal', name: '极简主义', desc: '只用 1 件道具就通关', icon: '🪶' },
  { id: 'precision', name: '卡点大师', desc: '净得分与三星门槛相差 1 分以内', icon: '📐' },
  { id: 'all-three', name: '烟道全通', desc: `全部 ${LEVELS.length} 关三星`, icon: '👑' },
]

const EMPTY: DuiliuSave = { levels: {}, achievements: [], plays: 0 }

export function loadSave(): DuiliuSave {
  try {
    const raw = localStorage.getItem(STORAGE.progress)
    if (!raw) return { ...EMPTY, levels: {}, achievements: [] }
    const parsed = JSON.parse(raw) as Partial<DuiliuSave>
    return {
      levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
      achievements: Array.isArray(parsed.achievements) ? parsed.achievements : [],
      plays: typeof parsed.plays === 'number' ? parsed.plays : 0,
    }
  } catch {
    return { ...EMPTY, levels: {}, achievements: [] }
  }
}

export function saveProgress(save: DuiliuSave): void {
  try {
    localStorage.setItem(STORAGE.progress, JSON.stringify(save))
  } catch {
    /* 隐私模式忽略 */
  }
}

export function starsMap(save: DuiliuSave): Record<number, number> {
  const out: Record<number, number> = {}
  for (const lv of LEVELS) out[lv.id] = save.levels[lv.id]?.stars ?? 0
  return out
}

export function clearedCount(save: DuiliuSave): number {
  return LEVELS.filter((lv) => (save.levels[lv.id]?.stars ?? 0) > 0).length
}

export function totalStars(save: DuiliuSave): number {
  return LEVELS.reduce((s, lv) => s + (save.levels[lv.id]?.stars ?? 0), 0)
}

export function recordResult(
  save: DuiliuSave,
  levelId: number,
  stars: number,
  net: number,
): { save: DuiliuSave; newBest: boolean } {
  const prev: LevelProgress = save.levels[levelId] ?? { stars: 0, best: 0, plays: 0 }
  const newBest = net > prev.best
  const next: DuiliuSave = {
    ...save,
    levels: {
      ...save.levels,
      [levelId]: {
        stars: Math.max(prev.stars, stars),
        best: Math.max(prev.best, net),
        plays: prev.plays + 1,
      },
    },
    plays: save.plays + 1,
  }
  return { save: next, newBest }
}

export interface AchContext {
  levelId: number
  stars: number
  net: number
  props: PlacedProp[]
  zones: ZoneResult[]
  capturedFraction: number
  thresholdThree: number
}

export function evaluateAchievements(ctx: AchContext, save: DuiliuSave): { unlocked: string[]; fresh: string[] } {
  const before = new Set(save.achievements)
  const unlocked = new Set(before)
  const add = (id: string, ok: boolean): void => {
    if (ok) unlocked.add(id)
  }
  add('first-clear', ctx.stars >= 1)
  add('first-three', ctx.stars >= 3)

  const heatCount = ctx.props.filter((p) => p.kind === 'heat').length
  add('cold-only', ctx.stars >= 1 && heatCount === 0)

  add('zero-waste', ctx.stars >= 1 && ctx.capturedFraction >= 0.55)

  const positiveHit = ctx.zones.filter((z) => z.zone.value > 0 && z.score > 1.5).length
  add('one-heat-two', heatCount === 1 && positiveHit >= 2)

  add('minimal', ctx.stars >= 1 && ctx.props.length <= 1)

  add('precision', Math.abs(ctx.net - ctx.thresholdThree) <= 1)

  add('all-three', LEVELS.every((lv) => (save.levels[lv.id]?.stars ?? 0) >= 3))

  const fresh = Array.from(unlocked).filter((id) => !before.has(id))
  return { unlocked: Array.from(unlocked), fresh }
}

export function loadSound(): boolean {
  try {
    return localStorage.getItem(STORAGE.sound) !== 'off'
  } catch {
    return true
  }
}

export function saveSound(on: boolean): void {
  try {
    localStorage.setItem(STORAGE.sound, on ? 'on' : 'off')
  } catch {
    /* ignore */
  }
}
