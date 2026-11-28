/**
 * DOM 界面层：物品栏、放置控件、比分、提示。
 * 结算和帮助的内容渲染拆在 result-view / help-view。
 */
import type { GaotaiStats } from '../../core/storage'
import { ITEMS } from './items'
import type { ItemDef, ItemId, Phase } from './types'
import { PLACEMENT, SERIES } from './config'
import { drawItemArt } from './art'
import { buildHelp, refreshAchievements } from './help-view'
import { renderResult, type ResultView } from './result-view'

export interface UIActions {
  onSelect: (id: ItemId) => void
  onStart: () => void
  onBackToSelect: () => void
  onAgain: () => void
  onShare: () => void
  onToggleSound: () => void
  onNudge: (ds: number) => void
  onNudgeZ: (dz: number) => void
  /** 三轴朝向：yaw = 朝向（绕竖轴），pitch = 俯仰（绕赛道轴），roll = 翻滚（绕横轴） */
  onRotate: (axis: RotAxis, deg: number) => void
  onOpenHelp: () => void
  onCloseHelp: () => void
  onSkip: () => void
  onRandom: () => void
}

export type RotAxis = 'yaw' | 'pitch' | 'roll'

const TRAIT_LABEL: Record<string, string> = {
  roll: '滚',
  bounce: '弹',
  grip: '摩',
  stable: '稳',
  drag: '风',
}

export class GameUI {
  private root: HTMLElement
  private actions: UIActions
  private itemList: HTMLElement
  private rotInputs: Record<RotAxis, HTMLInputElement>
  private rotValues: Record<RotAxis, HTMLElement>
  private positionValue: HTMLElement
  private hint: HTMLElement
  private result: HTMLElement
  private help: HTMLElement
  private toastEl: HTMLElement
  private slowmoEl: HTMLElement
  private countdownEl: HTMLElement
  private phaseTip: HTMLElement
  private dockViews: HTMLElement[] = []
  private toastTimer = 0
  private phase: Phase = 'select'

  constructor(root: HTMLElement, actions: UIActions) {
    this.root = root
    this.actions = actions
    this.itemList = this.q('#item-list')
    this.rotInputs = {
      yaw: this.q<HTMLInputElement>('#rot-yaw'),
      pitch: this.q<HTMLInputElement>('#rot-pitch'),
      roll: this.q<HTMLInputElement>('#rot-roll'),
    }
    this.rotValues = {
      yaw: this.q('#rot-yaw-value'),
      pitch: this.q('#rot-pitch-value'),
      roll: this.q('#rot-roll-value'),
    }
    this.positionValue = this.q('#position-value')
    this.hint = this.q('#place-hint')
    this.result = this.q('#result')
    this.help = this.q('#help')
    this.toastEl = this.q('#toast')
    this.slowmoEl = this.q('#slowmo')
    this.countdownEl = this.q('#countdown')
    this.phaseTip = this.q('#phase-tip')
    this.dockViews = Array.from(root.querySelectorAll<HTMLElement>('.dock-view'))

    this.bindStatic()
    this.buildItems()
    buildHelp(root)
    this.setSound(true)
  }

  private q<T extends HTMLElement = HTMLElement>(selector: string): T {
    const el = this.root.querySelector<T>(selector)
    if (!el) throw new Error(`missing element: ${selector}`)
    return el
  }

  private bindStatic(): void {
    const bind = (selector: string, fn: () => void) => {
      const el = this.root.querySelector<HTMLElement>(selector)
      if (el) el.addEventListener('click', fn)
    }
    bind('#btn-start', () => this.actions.onStart())
    bind('#btn-back-select', () => this.actions.onBackToSelect())
    bind('#btn-again', () => this.actions.onAgain())
    bind('#btn-change', () => this.actions.onBackToSelect())
    bind('#btn-share', () => this.actions.onShare())
    bind('#btn-sound', () => this.actions.onToggleSound())
    bind('#btn-help', () => this.actions.onOpenHelp())
    bind('#btn-help-close', () => this.actions.onCloseHelp())
    bind('#btn-skip', () => this.actions.onSkip())
    bind('#btn-random', () => this.actions.onRandom())
    bind('#btn-angle-reset', () => {
      this.setRotation(0, 0, 0)
      this.actions.onRotate('yaw', 0)
      this.actions.onRotate('pitch', 0)
      this.actions.onRotate('roll', 0)
    })
    bind('#btn-nudge-left', () => this.actions.onNudgeZ(-0.06))
    bind('#btn-nudge-right', () => this.actions.onNudgeZ(0.06))
    bind('#btn-nudge-in', () => this.actions.onNudge(0.06))
    bind('#btn-nudge-out', () => this.actions.onNudge(-0.06))

    for (const axis of ['yaw', 'pitch', 'roll'] as RotAxis[]) {
      this.rotInputs[axis].addEventListener('input', () => {
        this.actions.onRotate(axis, Number(this.rotInputs[axis].value))
      })
    }
  }

  private buildItems(): void {
    this.itemList.innerHTML = ''
    for (const item of ITEMS) {
      const card = document.createElement('button')
      card.type = 'button'
      card.className = 'item-card'
      card.dataset.id = item.id
      card.setAttribute('aria-pressed', 'false')
      card.innerHTML = `
        <canvas class="item-thumb" width="64" height="64"></canvas>
        <span class="item-name">${item.name}</span>
        <span class="item-cat">${item.categoryLabel}</span>
      `
      card.title = `${item.name}：${item.blurb}`
      card.addEventListener('click', () => this.actions.onSelect(item.id))
      this.itemList.appendChild(card)
      const canvas = card.querySelector('canvas')
      if (canvas) this.drawThumb(canvas, item)
    }
  }

  private drawThumb(canvas: HTMLCanvasElement, item: ItemDef): void {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const css = canvas.width && canvas.width > 64 ? canvas.width / dpr : 64
    canvas.width = css * dpr
    canvas.height = css * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, css, css)
    ctx.save()
    ctx.translate(css / 2, css / 2 + 2)
    const scale = css * 1.65
    ctx.scale(scale, scale)
    ctx.translate(-item.com.x, item.com.y)
    drawItemArt(ctx, item.id)
    ctx.restore()
  }

  setPhase(phase: Phase): void {
    this.phase = phase
    this.root.dataset.phase = phase
    for (const view of this.dockViews) {
      const target = view.dataset.view
      const show =
        target === 'select' ? phase === 'select'
        : target === 'place' ? phase === 'place'
        : target === 'race' ? phase === 'race' || phase === 'arm' || phase === 'result'
        : false
      view.hidden = !show
    }
    this.result.hidden = phase !== 'result'
    this.phaseTip.hidden = phase === 'race' || phase === 'result'
    if (phase === 'result') this.countdownEl.hidden = true
  }

  /** 本场已经放过的物品：置灰、不可再选 */
  setUsed(used: Set<ItemId>): void {
    for (const card of this.itemList.querySelectorAll<HTMLElement>('.item-card')) {
      const id = card.dataset.id as ItemId
      const on = used.has(id)
      card.classList.toggle('is-used', on)
      if (on) card.setAttribute('disabled', 'true')
      else card.removeAttribute('disabled')
    }
  }

  setSelection(item: ItemDef | null): void {
    for (const card of this.itemList.querySelectorAll<HTMLElement>('.item-card')) {
      const on = card.dataset.id === item?.id
      card.classList.toggle('is-selected', on)
      card.setAttribute('aria-pressed', on ? 'true' : 'false')
    }
    const nameEl = this.q('#place-item-name')
    const thumb = this.root.querySelector<HTMLCanvasElement>('#place-thumb')
    nameEl.textContent = item ? item.name : '—'
    if (item && thumb) this.drawThumb(thumb, item)
    const catEl = this.q('#place-item-cat')
    catEl.textContent = item ? item.categoryLabel : ''
    this.hint.textContent = item
      ? '越靠上落点越远。松手只靠重力，没有推。'
      : '先选一个物品。'
    this.q('#place-traits').innerHTML = item
      ? Object.entries(item.traits)
          .map(([k, v]) => `<span><i>${TRAIT_LABEL[k] ?? k}</i><b>${v}</b></span>`)
          .join('')
      : ''
    const startBtn = this.q<HTMLButtonElement>('#btn-start')
    startBtn.disabled = !item
  }

  /** 三轴朝向：朝向（绕竖轴 0–360）、俯仰 / 翻滚（±89） */
  setRotation(yawDeg: number, pitchDeg: number, rollDeg: number): void {
    const vals: Record<RotAxis, number> = {
      yaw: Math.round(Math.min(PLACEMENT.maxYaw, Math.max(0, yawDeg))),
      pitch: Math.round(Math.min(PLACEMENT.maxTilt, Math.max(-PLACEMENT.maxTilt, pitchDeg))),
      roll: Math.round(Math.min(PLACEMENT.maxTilt, Math.max(-PLACEMENT.maxTilt, rollDeg))),
    }
    for (const axis of ['yaw', 'pitch', 'roll'] as RotAxis[]) {
      if (document.activeElement !== this.rotInputs[axis]) this.rotInputs[axis].value = String(vals[axis])
      this.rotValues[axis].textContent = `${vals[axis]}°`
    }
  }

  /** 台面落点：x 沿赛道、z 横向（相对赛道中线） */
  setPlacement(x: number, z: number, yawDeg: number, pitchDeg: number, rollDeg: number): void {
    this.positionValue.textContent = `${x.toFixed(2)} · ${z >= 0 ? '+' : ''}${z.toFixed(2)}`
    this.setRotation(yawDeg, pitchDeg, rollDeg)
  }

  updateScore(
    ai: { distance: number; bounces: number; speed: number; out: boolean; item: string },
    player: { distance: number; bounces: number; speed: number; out: boolean; item: string },
  ): void {
    this.setScore('ai', ai)
    this.setScore('player', player)
  }

  private setScore(
    side: 'ai' | 'player',
    data: { distance: number; bounces: number; speed: number; out: boolean; item: string },
  ): void {
    const prefix = side === 'ai' ? '#ai' : '#player'
    const dist = this.root.querySelector<HTMLElement>(`${prefix}-distance`)
    const meta = this.root.querySelector<HTMLElement>(`${prefix}-meta`)
    const itemEl = this.root.querySelector<HTMLElement>(`${prefix}-item`)
    if (dist) {
      dist.textContent = `${data.distance.toFixed(2)} m`
      dist.classList.toggle('is-out', data.out)
    }
    if (meta) {
      const lane = side === 'ai' ? '远道' : '近道'
      if (data.item === '？？') {
        const state =
          this.phase === 'select' ? '等你先选' : this.phase === 'place' ? '等你松手' : '已放好'
        meta.textContent = `${lane} · ${state}`
      } else if (data.item === '—') meta.textContent = `${lane} · 选个物品`
      else if (data.out) meta.textContent = `${lane} · 出界`
      else meta.textContent = `${lane} · ${data.speed.toFixed(1)} m/s · ${data.bounces} 落`
    }
    if (itemEl) {
      itemEl.textContent = data.item
      // 还没选物品时别在卡里挂一根「—」
      itemEl.classList.toggle('is-empty', data.item === '—')
    }
  }

  /** line 形如「第 3 局 · 4 : 2」，拆开喂给 VS 中间那块 */
  setSeries(line: string): void {
    const [roundPart, scorePart] = line.split('·').map((s) => s.trim())
    const round = this.root.querySelector<HTMLElement>('#series-line')
    const score = this.root.querySelector<HTMLElement>('#series-score')
    const target = this.root.querySelector<HTMLElement>('#series-target')
    if (round) round.textContent = roundPart || line
    if (score && scorePart) score.textContent = scorePart
    if (target) target.textContent = `21局 ${SERIES.target} 胜`
  }

  setMatchesHidden(hidden: boolean): void {
    const card = this.root.querySelector<HTMLElement>('.score-card.ai')
    if (card) card.classList.toggle('is-hidden', hidden)
  }

  setCountdown(text: string | null): void {
    this.countdownEl.hidden = !text
    if (text) {
      this.countdownEl.textContent = text
      this.countdownEl.classList.remove('pop')
      void this.countdownEl.offsetWidth
      this.countdownEl.classList.add('pop')
    }
  }

  setSlowmo(on: boolean): void {
    this.slowmoEl.hidden = !on
  }

  toast(text: string, ms = 1600): void {
    this.toastEl.textContent = text
    this.toastEl.hidden = false
    this.toastEl.classList.add('show')
    window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('show')
      this.toastEl.hidden = true
    }, ms)
  }

  setSound(on: boolean): void {
    const btn = this.q('#btn-sound')
    btn.textContent = on ? '音效 · 开' : '音效 · 关'
    btn.classList.toggle('is-off', !on)
  }

  showResult(view: ResultView): void {
    renderResult(this.root, view)
    this.result.hidden = false
    this.setPhase('result')
  }

  hideResult(): void {
    this.result.hidden = true
  }

  openHelp(stats: GaotaiStats): void {
    refreshAchievements(this.root, stats)
    this.help.hidden = false
  }

  closeHelp(): void {
    this.help.hidden = true
  }

  setTip(text: string): void {
    this.phaseTip.textContent = text
  }

  /** 把 AI 这一手的「马」和心思摊在结算卡上（摆放时两边互相不可见，只有跑完才揭晓） */
  setAiMind(itemName: string | null, thought: string | null): void {
    const box = this.root.querySelector<HTMLElement>('#ai-mind')
    if (!box) return
    box.hidden = !itemName
    if (!itemName) return
    box.innerHTML = thought
      ? `<b>AI 这一手 · ${itemName}</b><span>${thought}</span>`
      : `<b>AI 这一手 · ${itemName}</b>`
  }

  /**
   * 顶栏的「对方已出 / 还剩」：只放已经揭晓过的牌，绝不提前露这一局的选择。
   * 还没出手时整条藏起来，别占一行只写「还没出手」。
   */
  setOpponentHand(used: ItemDef[], left: ItemDef[]): void {
    const usedBox = this.root.querySelector<HTMLElement>('#ai-hand-used')
    const leftBox = this.root.querySelector<HTMLElement>('#ai-hand-left')
    const usedLine = this.root.querySelector<HTMLElement>('#line-used')
    const countEl = this.root.querySelector<HTMLElement>('#ai-hand-count')
    if (!usedBox || !leftBox) return
    usedBox.innerHTML = used.map((i) => `<span class="hand-chip">${i.name}</span>`).join('')
    leftBox.innerHTML = left.length
      ? left.map((i) => `<span class="hand-chip">${i.name}</span>`).join('')
      : '<i class="hand-empty">用光了</i>'
    if (usedLine) usedLine.hidden = used.length === 0
    if (countEl) countEl.textContent = String(left.length)
  }
}
