/** 《洋流推演》的文案与成就定义。 */

import type { LevelDef, RunResult, ZoneResult } from './types'

export const ACHIEVEMENTS = [
  { id: 'first-rain', name: '第一滴雨', desc: '第一次看见云在目标区落下。', icon: '☂' },
  { id: 'first-clear', name: '气候工程师', desc: '第一次完成一关。', icon: '✦' },
  { id: 'three-star', name: '三星气候', desc: '第一次拿到三星。', icon: '★' },
  { id: 'no-wind', name: '无风之神', desc: '不摆风机完成任意一关。', icon: '≈' },
  { id: 'cold-touch', name: '寒流妙手', desc: '用寒流完成任意一关。', icon: '❄' },
  { id: 'precision', name: '差一点', desc: '净得分落在三星门槛前 2 分以内。', icon: '◈' },
  { id: 'flood', name: '水漫金山', desc: '把任意目标区浇成沼泽。', icon: '≋' },
  { id: 'all-three', name: '洋流全图', desc: '九关全部三星。', icon: '卍' },
] as const

export type AchievementId = (typeof ACHIEVEMENTS)[number]['id']

export function achievementById(id: string): (typeof ACHIEVEMENTS)[number] | undefined {
  return ACHIEVEMENTS.find((a) => a.id === id)
}

export function wantName(want: string): string {
  return want === 'wet' ? '降雨' : want === 'dry' ? '干旱' : want === 'warm' ? '升温' : '低温'
}

export function resultHeadline(result: RunResult): string {
  if (result.flood >= 0.96) return '雨下过头了'
  if (result.stars === 3) return '气候按剧本走'
  if (result.stars === 2) return '差一口气'
  if (result.stars === 1) return '勉强像样'
  return '云没有听话'
}

export function resultComment(result: RunResult, level: LevelDef): string {
  if (result.flood >= 0.96) return '目标区已经泡成沼泽。暖流少一点、或者让寒流在边上刹一脚。'
  if (result.stars === 3) return `“${level.lesson}”你做到了。`
  const weak = [...result.zones].sort((a, b) => a.score - b.score)[0]
  if (!weak) return '再试一次。'
  if (weak.zone.want === 'wet' && weak.moisture < weak.zone.band[0]) {
    return `${weak.zone.label}还太干。把暖流往上游挪一点，或者让风机把云抬得更高。`
  }
  if (weak.zone.want === 'wet') return `${weak.zone.label}雨太多了。暖流收一点，或用寒流压一压海面蒸发。`
  if (weak.zone.want === 'dry') return `${weak.zone.label}还是湿。把水汽拦在上风处，别让它翻过山脊。`
  if (weak.zone.want === 'warm') return `${weak.zone.label}不够暖。暖流要贴着岸放，别暖到外海去。`
  return `${weak.zone.label}不够冷。暖湿气流别往山顶送，或者把山再拔高一点。`
}

export function zoneLine(z: ZoneResult): string {
  const pct = z.zone.want === 'wet' ? z.moisture : z.zone.want === 'dry' ? 1 - z.moisture : z.zone.want === 'warm' ? z.warmth : 1 - z.warmth
  return `${z.zone.label} ${Math.round(pct * 100)}% · ${z.state}`
}

export function efficiencyLine(result: RunResult): string {
  const pct = Math.round(result.efficiency * 100)
  if (result.rainTotal < 5) return '几乎没下雨'
  if (pct >= 65) return `雨水利用率 ${pct}% · 精准`
  if (pct >= 35) return `雨水利用率 ${pct}% · 一半落在路上`
  return `雨水利用率 ${pct}% · 大多下回海里`
}

export function reservedWords(level: LevelDef): string {
  const parts: string[] = []
  if (level.grants.warm) parts.push(`暖流 ${level.grants.warm}`)
  if (level.grants.cold) parts.push(`寒流 ${level.grants.cold}`)
  if (level.grants.wind) parts.push(`风机 ${level.grants.wind}`)
  if (level.grants.terra) parts.push(`地形 ${level.grants.terra}`)
  return parts.join(' · ')
}
