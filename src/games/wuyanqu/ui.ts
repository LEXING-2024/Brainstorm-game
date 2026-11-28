/**
 * 页面 DOM：地图选择、道具槽、比分、结算、帮助。
 * 场景画在 canvas 里，这里只管可点的东西和文案。
 */
import { ACHIEVEMENTS, type Achievement, type WuyanquStats } from './stats'
import { PROPS, type Difficulty } from './config'
import { MAPS } from './maps'
import { drawPropIcon } from './render/icons'
import { aiMind, commentary, resultSub, resultTitle } from './copy'
import type { RoundResult } from './types'

export interface UIActions {
  onSelectSlot: (kind: string) => void
  onConfirm: () => void
  onSetMap: (id: string) => void
  onAgain: () => void
  onCycleDiff: () => void
  onShare: () => void
  onToggleSound: () => void
  onSetDiff: (d: Difficulty) => void
  onOpenHelp: () => void
  onCloseHelp: () => void
  onSkip: () => void
}

export interface ResultView {
  result: RoundResult
  unlocked: Achievement[]
  stats: WuyanquStats
  drawMini: (side: 'player' | 'ai', canvas: HTMLCanvasElement) => void
}

interface SlotDef {
  id: string
  name: string
  kind: keyof typeof PROPS
}

const SLOTS: SlotDef[] = [
  { id: 'source', name: '双烟源', kind: 'source' },
  { id: 'fan', name: '风扇', kind: 'fan' },
  { id: 'board', name: '挡板', kind: 'board' },
  { id: 'exhaust', name: '吸风机', kind: 'exhaust' },
]

export class GameUI {
  private root: HTMLElement
  private actions: UIActions
  private slotRow: HTMLElement
  private slotEls = new Map<string, HTMLButtonElement>()
  private mapSelect: HTMLSelectElement
  private mapSizeEl: HTMLElement
  private phaseEl: HTMLElement
  private meEl: HTMLElement
  private aiEl: HTMLElement
  private tipEl: HTMLElement
  private toastEl: HTMLElement
  private slowmoEl: HTMLElement
  private releaseWrap: HTMLElement
  private releaseFill: HTMLElement
  private resultEl: HTMLElement
  private helpEl: HTMLElement
  private confirmBtn: HTMLButtonElement
  private soundBtn: HTMLButtonElement
  private diffBtns: HTMLButtonElement[] = []
  private dockViews: HTMLElement[] = []
  private toastTimer = 0

  constructor(root: HTMLElement, actions: UIActions) {
    this.root = root
    this.actions = actions
    this.slotRow = this.q('#slot-row')
    this.mapSelect = this.q<HTMLSelectElement>('#map-select')
    this.mapSizeEl = this.q('#hud-map-size')
    this.phaseEl = this.q('#hud-phase')
    this.meEl = this.q('#hud-me')
    this.aiEl = this.q('#hud-ai')
    this.tipEl = this.q('#tip')
    this.toastEl = this.q('#toast')
    this.slowmoEl = this.q('#slowmo')
    this.releaseWrap = this.q('#release-progress')
    this.releaseFill = this.q('#release-fill')
    this.resultEl = this.q('#result')
    this.helpEl = this.q('#help')
    this.confirmBtn = this.q<HTMLButtonElement>('#btn-confirm')
    this.soundBtn = this.q<HTMLButtonElement>('#btn-sound')
    this.dockViews = Array.from(root.querySelectorAll<HTMLElement>('.dock-view'))
    this.diffBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('.diff-btn'))

    this.buildMaps()
    this.buildSlots()
    this.bind()
  }

  private q<T extends HTMLElement = HTMLElement>(selector: string): T {
    const el = this.root.querySelector<T>(selector)
    if (!el) throw new Error(`missing element: ${selector}`)
    return el
  }

  private buildMaps(): void {
    for (const m of MAPS) {
      const opt = document.createElement('option')
      opt.value = m.id
      opt.textContent = `${m.name} ${m.room}`
      this.mapSelect.append(opt)
    }
  }

  private buildSlots(): void {
    for (const def of SLOTS) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'slot'
      btn.dataset.id = def.id
      const canvas = document.createElement('canvas')
      canvas.width = 56
      canvas.height = 56
      const ctx = canvas.getContext('2d')
      if (ctx) drawPropIcon(ctx, def.kind, 56, '#ff5c39')
      const name = document.createElement('span')
      name.className = 'slot-name'
      name.textContent = def.name
      const state = document.createElement('em')
      state.className = 'slot-state'
      state.textContent = '待放'
      btn.append(canvas, name, state)
      btn.addEventListener('click', () => this.actions.onSelectSlot(def.kind))
      this.slotRow.append(btn)
      this.slotEls.set(def.kind, btn)
    }
  }

  private bind(): void {
    this.confirmBtn.addEventListener('click', () => this.actions.onConfirm())
    this.mapSelect.addEventListener('change', () => this.actions.onSetMap(this.mapSelect.value))
    this.q('#btn-again').addEventListener('click', () => this.actions.onAgain())
    this.q('#btn-diff').addEventListener('click', () => this.actions.onCycleDiff())
    this.q('#btn-share').addEventListener('click', () => this.actions.onShare())
    this.q('#btn-skip').addEventListener('click', () => this.actions.onSkip())
    this.soundBtn.addEventListener('click', () => this.actions.onToggleSound())
    this.q('#btn-help').addEventListener('click', () => this.actions.onOpenHelp())
    this.q('#btn-help-close').addEventListener('click', () => this.actions.onCloseHelp())
    for (const btn of this.diffBtns) {
      btn.addEventListener('click', () => {
        const d = btn.dataset.diff
        if (d === 'easy' || d === 'normal' || d === 'hard') this.actions.onSetDiff(d)
      })
    }
  }

  setPhase(phase: string): void {
    this.root.dataset.phase = phase
    for (const view of this.dockViews) {
      const v = view.dataset.view
      view.hidden = phase === 'result' ? true : v !== (phase === 'place' ? 'place' : 'release')
    }
    this.resultEl.hidden = phase !== 'result'
    this.releaseWrap.hidden = phase !== 'release'
    if (phase !== 'release') this.slowmoEl.hidden = true
  }

  setPhaseLabel(text: string): void {
    this.phaseEl.textContent = text
  }

  setMap(id: string): void {
    const m = MAPS.find((q) => q.id === id) ?? MAPS[0]
    this.mapSelect.value = m.id
    this.mapSizeEl.textContent = `${m.room} × ${m.room}`
    this.mapSizeEl.title = m.tag
    this.mapSelect.title = `${m.name} · ${m.tag}`
  }

  setReleaseProgress(t: number): void {
    this.releaseFill.style.width = `${Math.max(0, Math.min(1, t)) * 100}%`
  }

  setScores(me: number | null, ai: number | null): void {
    this.meEl.textContent = me == null ? '--' : me.toFixed(1)
    this.aiEl.textContent = ai == null ? '??' : ai.toFixed(1)
  }

  setTip(text: string): void {
    this.tipEl.textContent = text
  }

  renderSlots(props: Array<{ id: string; placed: boolean; kind: string }>, activeId: string | null): void {
    for (const [kind, el] of this.slotEls) {
      const p = props.find((q) => q.kind === kind)
      const placed = Boolean(p?.placed)
      const active = Boolean(p && p.id === activeId)
      el.classList.toggle('is-placed', placed)
      el.classList.toggle('is-active', active)
      el.setAttribute('aria-pressed', active ? 'true' : 'false')
      const state = el.querySelector<HTMLElement>('.slot-state')
      if (state) state.textContent = active ? (placed ? '调整中' : '找位置') : placed ? '已放' : '待放'
    }
  }

  setConfirm(remaining: number): void {
    this.confirmBtn.textContent = remaining > 0 ? `还差 ${remaining} 件 · 释放` : '确认释放'
    this.confirmBtn.classList.toggle('is-warn', remaining > 0)
  }

  setDifficulty(d: Difficulty): void {
    for (const b of this.diffBtns) b.classList.toggle('is-on', b.dataset.diff === d)
  }

  setSound(on: boolean): void {
    this.soundBtn.textContent = on ? '音效 · 开' : '音效 · 关'
  }

  showSlowmo(on: boolean): void {
    this.slowmoEl.hidden = !on
  }

  toast(text: string, ms = 2200): void {
    window.clearTimeout(this.toastTimer)
    this.toastEl.textContent = text
    this.toastEl.hidden = false
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.hidden = true
    }, ms)
  }

  showResult(view: ResultView): void {
    const r = view.result
    this.root.dataset.phase = 'result'
    this.resultEl.hidden = false
    this.releaseWrap.hidden = true
    this.slowmoEl.hidden = true
    this.q('#result-map').textContent = `${r.mapName} · ${r.mapSize}×${r.mapSize}`

    const title = this.q('#result-title')
    title.textContent = resultTitle(r)
    title.className = `result-title ${r.tie ? 'tie' : r.win ? 'win' : 'lose'}`
    this.q('#result-sub').textContent = resultSub(r)
    this.q('#score-me').textContent = r.player.toFixed(1)
    this.q('#score-ai').textContent = r.ai.toFixed(1)
    const gap = this.q('#score-gap')
    gap.textContent = r.tie ? '±0' : r.margin.toFixed(1)
    this.q('#score-gap-label').textContent = r.tie ? '完全打平' : r.win ? '你少吸的' : '你多吸的'

    this.renderHeat(r)
    view.drawMini('player', this.q<HTMLCanvasElement>('#mini-me'))
    view.drawMini('ai', this.q<HTMLCanvasElement>('#mini-ai'))
    this.q('#commentary').textContent = commentary(r)
    this.q('#ai-mind').textContent = `AI：${aiMind(r)}`

    const ach = this.q('#result-ach')
    ach.innerHTML = ''
    if (view.unlocked.length) {
      ach.hidden = false
      for (const a of view.unlocked) {
        const chip = document.createElement('span')
        chip.className = 'ach-chip'
        chip.innerHTML = `<b>${a.icon}</b><span>${a.name}</span>`
        chip.title = a.desc
        ach.append(chip)
      }
    } else {
      ach.hidden = true
    }

    const best = Number.isFinite(view.stats.best) ? view.stats.best.toFixed(1) : '—'
    this.q('#result-stats').textContent = `第 ${view.stats.plays} 局 · ${view.stats.wins} 胜 ${view.stats.losses} 负 ${view.stats.ties} 平 · 本地最低无烟区烟量 ${best}`
  }

  private renderHeat(r: RoundResult): void {
    const heat = this.q('#heat')
    heat.innerHTML = ''
    for (let i = 0; i < 9; i++) {
      const v = r.playerCells[i] ?? 0
      const cell = document.createElement('div')
      cell.className = 'heat-cell'
      if (i % 3 === 0) {
        cell.classList.add('is-zone')
        cell.title = '无烟区'
      }
      const alpha = Math.min(0.6, 0.06 + (v / 4) * 0.54)
      cell.style.background = `rgba(36,31,26,${alpha})`
      cell.style.color = alpha > 0.38 ? '#fffaf0' : 'rgba(36,31,26,0.82)'
      cell.textContent = String(Math.round(v * 100))
      heat.append(cell)
    }
  }

  openHelp(stats: WuyanquStats): void {
    const list = this.q('#help-ach')
    list.innerHTML = ''
    for (const a of ACHIEVEMENTS) {
      const unlocked = stats.achievements.includes(a.id)
      const li = document.createElement('li')
      li.className = unlocked ? 'on' : 'off'
      li.innerHTML = unlocked
        ? `<b>${a.icon}</b><span>${a.name}</span><i>${a.desc}</i>`
        : `<b>${a.hidden ? '❓' : '🔒'}</b><span>${a.hidden ? '？？？' : a.name}</span><i>${a.hidden ? '隐藏成就，触发条件不剧透。' : a.desc}</i>`
      list.append(li)
    }
    this.helpEl.hidden = false
  }

  closeHelp(): void {
    this.helpEl.hidden = true
  }
}
