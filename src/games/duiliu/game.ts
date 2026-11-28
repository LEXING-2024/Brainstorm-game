/**
 * 第 03 期《对流烟道》控制器。
 *
 * 状态机：关卡地图（select）→ 布局（place）→ 倒数（countdown）→ 释放（release）→ 结算（result）。
 * 物理和渲染各在自己的模块里，这里只负责「谁能动、什么时候动」。
 */

import { PHYS, TIME, PROPS } from './config'
import {
  LEVELS,
  isLevelUnlocked,
  levelById,
  nextLevelId,
  pointInRect,
  propRect,
  starsFor,
} from './levels'
import { buildFlow, legalPlacement, nearestLegal } from './field'
import { SmokeSim, layoutSeed, previewNet } from './smoke'
import { DuiliuStage, drawSchematic } from './render/stage'
import { FlueAudio } from './audio'
import {
  ACHIEVEMENTS,
  evaluateAchievements,
  loadSave,
  loadSound,
  recordResult,
  saveProgress,
  saveSound,
  starsMap,
  totalStars,
} from './stats'
import { commentary, shareText, verdict } from './copy'
import type {
  BoardDir,
  DuiliuSave,
  FlowField,
  LevelDef,
  Phase,
  PlacedProp,
  PropKind,
  RunResult,
  ZoneResult,
} from './types'

const fmt1 = (n: number): string => `${n > 0 ? '+' : ''}${n.toFixed(1)}`
const pad2 = (n: number): string => String(n).padStart(2, '0')
const starsText = (n: number): string => '★'.repeat(Math.max(0, n)) + '☆'.repeat(Math.max(0, 3 - n))

interface GhostState {
  kind: PropKind
  x: number
  y: number
  dir: BoardDir
  valid: boolean
}

export class DuiliuGame {
  private root: HTMLElement
  private canvas: HTMLCanvasElement
  private stage: DuiliuStage
  private audio = new FlueAudio()

  private save: DuiliuSave
  private level: LevelDef
  private phase: Phase = 'select'
  private phaseBeforeMap: Phase = 'select'
  private props: PlacedProp[] = []
  private nextPropId = 1
  private flow: FlowField
  private smoke: SmokeSim | null = null

  private selectedKind: PropKind | null = null
  private selectedId: number | null = null
  private hoverId: number | null = null
  private ghost: GhostState | null = null
  private ghostDir: BoardDir = 'h'

  private dragId: number | null = null
  private dragStart: { x: number; y: number } | null = null
  private dragMoved = false

  private preview = true
  private simTime = 0
  private smokeAcc = 0
  private countdownLeft = 0
  private countdownNum = 3
  private lastFrame = 0
  private anim = 0
  private scoreTick = 0
  private liveZones: ZoneResult[] = []
  private finalZones: ZoneResult[] = []
  private finalResult: RunResult | null = null
  private freshAch: string[] = []

  private raf = 0
  private estimateTimer = 0
  private toastTimer = 0
  private tipTimer = 0
  private observer: ResizeObserver | null = null

  private el = {
    rail: this.must<HTMLElement>('rail'),
    stageWrap: this.must<HTMLElement>('stage-wrap'),
    hudLevelNo: this.must<HTMLElement>('hud-level-no'),
    hudLevelName: this.must<HTMLElement>('hud-level-name'),
    hudScore: this.must<HTMLElement>('hud-score'),
    hudClock: this.must<HTMLElement>('hud-clock'),
    hudBar: this.must<HTMLElement>('hud-bar'),
    hudTime: this.must<HTMLElement>('hud-time'),
    tip: this.must<HTMLElement>('tip'),
    countdown: this.must<HTMLElement>('countdown'),
    countdownNum: this.must<HTMLElement>('countdown-num'),
    slowmo: this.must<HTMLElement>('slowmo'),
    toast: this.must<HTMLElement>('toast'),
    dockPlace: this.must<HTMLElement>('dock-place'),
    dockRelease: this.must<HTMLElement>('dock-release'),
    releaseText: this.must<HTMLElement>('release-text'),
    slots: this.must<HTMLElement>('slot-row'),
    expect: this.must<HTMLElement>('expect'),
    note: this.must<HTMLElement>('dock-note'),
    thresholds: this.must<HTMLElement>('thresholds'),
    btnRelease: this.must<HTMLButtonElement>('btn-release'),
    btnPreview: this.must<HTMLButtonElement>('btn-preview'),
    btnUndo: this.must<HTMLButtonElement>('btn-undo'),
    btnReset: this.must<HTMLButtonElement>('btn-reset'),
    btnSkip: this.must<HTMLButtonElement>('btn-skip'),
    btnMap: this.must<HTMLButtonElement>('btn-map'),
    btnHelp: this.must<HTMLButtonElement>('btn-help'),
    btnSound: this.must<HTMLButtonElement>('btn-sound'),
    levelmap: this.must<HTMLElement>('levelmap'),
    mapGrid: this.must<HTMLElement>('map-grid'),
    mapTotal: this.must<HTMLElement>('map-total'),
    btnMapClose: this.must<HTMLButtonElement>('btn-map-close'),
    help: this.must<HTMLElement>('help'),
    btnHelpClose: this.must<HTMLButtonElement>('btn-help-close'),
    helpAch: this.must<HTMLElement>('help-ach'),
    result: this.must<HTMLElement>('result'),
    resultLevelNo: this.must<HTMLElement>('result-level-no'),
    resultNet: this.must<HTMLElement>('result-net'),
    resultStars: this.must<HTMLElement>('result-stars'),
    resultTitle: this.must<HTMLElement>('result-title'),
    resultSub: this.must<HTMLElement>('result-sub'),
    resultZones: this.must<HTMLElement>('result-zones'),
    resultThumb: this.must<HTMLCanvasElement>('result-thumb'),
    resultMeta: this.must<HTMLElement>('result-meta'),
    resultComment: this.must<HTMLElement>('result-comment'),
    resultAch: this.must<HTMLElement>('result-ach'),
    resultFoot: this.must<HTMLElement>('result-foot'),
    btnAgain: this.must<HTMLButtonElement>('btn-again'),
    btnNext: this.must<HTMLButtonElement>('btn-next'),
    btnResultMap: this.must<HTMLButtonElement>('btn-result-map'),
    btnShare: this.must<HTMLButtonElement>('btn-share'),
  }

  constructor(root: HTMLElement, canvas: HTMLCanvasElement) {
    this.root = root
    this.canvas = canvas
    this.stage = new DuiliuStage(canvas)
    this.save = loadSave()
    this.audio.enabled = loadSound()
    this.level = this.suggestedLevel()
    this.flow = buildFlow(this.level, [])
    this.stage.setLevel(this.level, [], this.flow)

    this.bind()
    this.syncPhase()
    this.renderAll()
    this.el.btnSound.textContent = `音效 · ${this.audio.enabled ? '开' : '关'}`
    this.el.btnSound.classList.toggle('is-off', !this.audio.enabled)
    this.openMap('init')

    this.lastFrame = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  /** 首页深链：直接进某一关；没解锁就留在关卡地图上 */
  enterLevel(id: number): void {
    this.startLevel(id)
  }

  private must<T extends HTMLElement>(id: string): T {
    const el = document.getElementById(id)
    if (!el) throw new Error(`缺少 DOM 节点 #${id}`)
    return el as T
  }

  private suggestedLevel(): LevelDef {
    const stars = starsMap(this.save)
    const unlocked = LEVELS.filter((lv) => isLevelUnlocked(lv.id, stars))
    const unfinished = unlocked.find((lv) => (stars[lv.id] ?? 0) === 0)
    return unfinished ?? unlocked[unlocked.length - 1] ?? LEVELS[0]
  }

  // ---------------------------------------------------------------- 绑定

  private bind(): void {
    this.el.slots.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-kind]')
      if (!btn) return
      const kind = btn.dataset.kind as PropKind
      if (this.phase !== 'place') return
      if (this.remaining(kind) <= 0) {
        this.toast(`${PROPS[kind].name}用完了`)
        return
      }
      this.selectedKind = this.selectedKind === kind ? null : kind
      this.selectedId = null
      if (this.selectedKind === 'board') this.ghostDir = this.ghostDir || 'h'
      this.ghost = null
      this.audio.click()
      this.renderSlots()
    })

    this.el.rail.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-level]')
      if (!btn) return
      const id = Number(btn.dataset.level)
      if (!Number.isFinite(id)) return
      if (this.phase === 'release' || this.phase === 'countdown') {
        this.toast('烟还在走，等它走完')
        return
      }
      this.tryStartLevel(id)
    })

    this.el.mapGrid.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest<HTMLElement>('[data-level]')
      if (!card) return
      const id = Number(card.dataset.level)
      if (!Number.isFinite(id)) return
      if (!isLevelUnlocked(id, starsMap(this.save))) {
        this.toast(`先通第 ${id - 1} 关，这门才开`)
        this.audio.undo()
        return
      }
      this.startLevel(id)
      this.audio.click()
    })

    this.canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e))
    this.canvas.addEventListener('pointerleave', () => {
      if (this.phase === 'place' && this.dragId === null) {
        this.ghost = null
        this.hoverId = null
        this.canvas.style.cursor = 'default'
      }
    })
    window.addEventListener('pointermove', (e) => this.onPointerMove(e))
    window.addEventListener('pointerup', () => this.onPointerUp())

    this.el.btnRelease.addEventListener('click', () => this.startCountdown())
    this.el.btnPreview.addEventListener('click', () => {
      this.preview = !this.preview
      this.el.btnPreview.classList.toggle('is-on', this.preview)
      this.el.btnPreview.textContent = `气流预览 · ${this.preview ? '开' : '关'}`
      this.audio.click()
    })
    this.el.btnUndo.addEventListener('click', () => this.undo())
    this.el.btnReset.addEventListener('click', () => this.resetLayout())
    this.el.btnSkip.addEventListener('click', () => this.skip())
    this.el.btnMap.addEventListener('click', () => this.openMap('top'))
    this.el.btnHelp.addEventListener('click', () => this.openHelp())
    this.el.btnSound.addEventListener('click', () => this.toggleSound())
    this.el.btnMapClose.addEventListener('click', () => this.closeMap())
    this.el.btnHelpClose.addEventListener('click', () => this.closeHelp())
    this.el.btnAgain.addEventListener('click', () => {
      this.startLevel(this.level.id)
      this.audio.click()
    })
    this.el.btnNext.addEventListener('click', () => {
      const next = nextLevelId(this.level.id)
      if (next && (this.save.levels[this.level.id]?.stars ?? 0) > 0) {
        this.startLevel(next)
        this.audio.click()
      }
    })
    this.el.btnResultMap.addEventListener('click', () => {
      this.el.result.hidden = true
      this.openMap('result')
    })
    this.el.btnShare.addEventListener('click', () => this.share())
    this.el.levelmap.addEventListener('click', (e) => {
      if (e.target === this.el.levelmap) this.closeMap()
    })
    this.el.help.addEventListener('click', (e) => {
      if (e.target === this.el.help) this.closeHelp()
    })

    window.addEventListener('keydown', (e) => this.onKey(e))
    this.observer = new ResizeObserver(() => {
      this.stage.resize()
    })
    this.observer.observe(this.el.stageWrap)
  }

  // ---------------------------------------------------------------- 状态

  private syncPhase(): void {
    this.root.dataset.phase = this.phase
    this.el.dockPlace.hidden = !(this.phase === 'place' || this.phase === 'countdown')
    this.el.dockRelease.hidden = !(this.phase === 'release')
    this.el.hudClock.hidden = this.phase !== 'release'
    this.el.countdown.hidden = this.phase !== 'countdown'
    this.el.slowmo.hidden = !(this.phase === 'release' && this.simTime >= TIME.slowmoAt)
    this.el.tip.classList.toggle('is-gone', this.phase !== 'place')
    this.el.btnMap.disabled = this.phase === 'release' || this.phase === 'countdown'
    this.el.btnHelp.disabled = this.phase === 'release' || this.phase === 'countdown'
    this.el.btnRelease.disabled = this.phase !== 'place'
  }

  private startLevel(id: number): void {
    const level = levelById(id)
    const stars = starsMap(this.save)
    if (!isLevelUnlocked(id, stars)) {
      this.toast(`先通第 ${id - 1} 关，这门才开`)
      return
    }
    this.level = level
    this.phase = 'place'
    this.phaseBeforeMap = 'place'
    this.props = []
    this.nextPropId = 1
    this.selectedKind = null
    this.selectedId = null
    this.hoverId = null
    this.ghost = null
    this.ghostDir = 'h'
    this.dragId = null
    this.dragMoved = false
    this.smoke = null
    this.simTime = 0
    this.smokeAcc = 0
    this.liveZones = []
    this.finalZones = []
    this.finalResult = null
    this.freshAch = []
    this.stage.clearSmoke()
    this.stage.resize()
    this.rebuildLayout(false)
    this.el.result.hidden = true
    this.el.levelmap.hidden = true
    this.el.help.hidden = true
    this.el.slowmo.hidden = true
    this.el.expect.innerHTML = '<span>预计净得分</span><b>—</b>'
    this.renderAll()
    this.syncPhase()
    this.showTip()
    this.audio.stopBed()
  }

  private tryStartLevel(id: number): void {
    if (id === this.level.id && this.phase === 'place') {
      this.toast('现在就在这一关')
      return
    }
    this.startLevel(id)
    this.audio.click()
  }

  private renderAll(): void {
    this.el.hudLevelNo.textContent = `第 ${pad2(this.level.id)} 关`
    this.el.hudLevelName.textContent = this.level.name
    this.el.hudScore.textContent = '0.0'
    this.el.thresholds.innerHTML = `
      <span><i>★</i>${this.level.thresholds.one}</span>
      <span><i>★★</i>${this.level.thresholds.two}</span>
      <span><i>★★★</i>${this.level.thresholds.three}</span>
    `
    this.el.note.textContent = this.level.lesson
    this.renderSlots()
    this.renderRail()
    this.renderMap()
  }

  private renderSlots(): void {
    const placed = this.placedCount()
    const kinds: PropKind[] = ['heat', 'cold', 'board']
    this.el.slots.innerHTML = kinds
      .map((kind, i) => {
        const spec = PROPS[kind]
        const total = this.level.grants[kind]
        const left = total - (placed[kind] ?? 0)
        const disabled = left <= 0 || this.phase !== 'place'
        const active = this.selectedKind === kind
        return `
          <button class="prop-slot ${active ? 'is-selected' : ''} ${left <= 0 ? 'is-empty' : ''}"
            data-kind="${kind}" type="button" ${disabled ? 'disabled' : ''}>
            <span class="p-ico ${kind}" aria-hidden="true"><i></i></span>
            <span class="p-text"><b>${spec.name}</b><em>${left} / ${total}</em></span>
            <span class="p-key">${i + 1}</span>
          </button>
        `
      })
      .join('')
  }

  private placedCount(): Record<PropKind, number> {
    const out: Record<PropKind, number> = { heat: 0, cold: 0, board: 0 }
    for (const p of this.props) out[p.kind]++
    return out
  }

  private remaining(kind: PropKind): number {
    return this.level.grants[kind] - this.placedCount()[kind]
  }

  private renderRail(): void {
    const stars = starsMap(this.save)
    this.el.rail.innerHTML = LEVELS.map((lv) => {
      const n = stars[lv.id] ?? 0
      const locked = !isLevelUnlocked(lv.id, stars)
      const current = lv.id === this.level.id && this.phase !== 'select'
      return `
        <button class="rail-node ${current ? 'is-current' : ''} ${locked ? 'is-locked' : ''} ${n > 0 ? 'is-done' : ''}"
          data-level="${lv.id}" type="button" ${locked ? 'disabled' : ''}>
          <span class="rail-no">${pad2(lv.id)}</span>
          <span class="rail-name">${lv.name}</span>
          <span class="rail-stars">${starsText(n)}</span>
        </button>
      `
    }).join('')
  }

  private renderMap(): void {
    const stars = starsMap(this.save)
    this.el.mapGrid.innerHTML = LEVELS.map((lv) => {
      const n = stars[lv.id] ?? 0
      const best = this.save.levels[lv.id]?.best ?? 0
      const locked = !isLevelUnlocked(lv.id, stars)
      return `
        <button class="lv-card ${locked ? 'is-locked' : ''} ${n > 0 ? 'is-done' : ''}"
          data-level="${lv.id}" type="button">
          <span class="lv-head">
            <b>${pad2(lv.id)}</b>
            <span class="lv-diff">${lv.difficulty ?? ''}</span>
            <span class="lv-stars">${starsText(n)}</span>
          </span>
          <canvas class="lv-thumb" width="300" height="150" aria-hidden="true"></canvas>
          <span class="lv-name">${lv.name}</span>
          <span class="lv-line">${lv.tagline}</span>
          <span class="lv-meta">${best > 0 ? `最佳 ${fmt1(best)}` : '还没通过'}${locked ? ' · 上一关先通' : ''}</span>
          ${locked ? '<span class="lv-lock" aria-hidden="true">锁</span>' : ''}
        </button>
      `
    }).join('')
    this.el.mapTotal.textContent = `${totalStars(this.save)} / ${LEVELS.length * 3} 星`
    const canvases = this.el.mapGrid.querySelectorAll<HTMLCanvasElement>('canvas.lv-thumb')
    canvases.forEach((cv) => {
      const card = cv.closest<HTMLElement>('[data-level]')
      const id = Number(card?.dataset.level)
      const lv = levelById(Number.isFinite(id) ? id : 1)
      drawSchematic(cv, lv)
    })
  }

  // ---------------------------------------------------------------- 地图 / 帮助

  private openMap(from: 'init' | 'top' | 'result'): void {
    if (this.phase === 'release' || this.phase === 'countdown') {
      this.toast('释放中，等烟走完')
      return
    }
    if (from !== 'init') this.phaseBeforeMap = this.phase
    this.phase = 'select'
    this.el.levelmap.hidden = false
    this.el.result.hidden = true
    this.el.help.hidden = true
    this.renderMap()
    this.renderRail()
    this.syncPhase()
    this.el.tip.classList.add('is-gone')
    if (from !== 'init') this.audio.click()
  }

  private closeMap(): void {
    this.el.levelmap.hidden = true
    if (this.phaseBeforeMap === 'place') {
      this.phase = 'place'
      this.syncPhase()
      this.renderRail()
      this.scheduleEstimate()
      return
    }
    const id = isLevelUnlocked(this.level.id, starsMap(this.save)) ? this.level.id : 1
    this.startLevel(id)
  }

  private openHelp(): void {
    if (this.phase === 'release' || this.phase === 'countdown') {
      this.toast('释放中，先看烟')
      return
    }
    this.renderHelpAchievements()
    this.el.help.hidden = false
    this.audio.click()
  }

  private closeHelp(): void {
    this.el.help.hidden = true
  }

  private renderHelpAchievements(): void {
    const unlocked = new Set(this.save.achievements)
    this.el.helpAch.innerHTML = ACHIEVEMENTS.map(
      (a) => `<li class="${unlocked.has(a.id) ? 'is-done' : ''}"><b>${a.icon} ${a.name}</b><span>${a.desc}</span></li>`,
    ).join('')
  }

  // ---------------------------------------------------------------- 布局交互

  private onPointerDown(e: PointerEvent): void {
    if (this.phase !== 'place') return
    const world = this.stage.screenToWorld(e.clientX, e.clientY)
    if (!world) return
    e.preventDefault()
    const hit = this.pickProp(world.x, world.y)
    if (hit) {
      this.selectedId = hit.id
      this.selectedKind = null
      this.ghost = null
      this.dragId = hit.id
      this.dragStart = { x: world.x, y: world.y }
      this.dragMoved = false
      this.audio.click()
      this.renderSlots()
      this.canvas.style.cursor = 'grabbing'
      return
    }
    if (this.selectedKind) {
      this.tryPlace(this.selectedKind, world.x, world.y)
      return
    }
    this.selectedId = null
    this.canvas.style.cursor = 'default'
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.phase !== 'place' && this.dragId === null) return
    const world = this.stage.screenToWorld(e.clientX, e.clientY)
    if (!world) {
      if (this.dragId === null) this.ghost = null
      return
    }

    if (this.dragId !== null) {
      const p = this.props.find((q) => q.id === this.dragId)
      if (!p || !this.dragStart) return
      if (Math.hypot(world.x - this.dragStart.x, world.y - this.dragStart.y) > 3) this.dragMoved = true
      if (legalPlacement(this.level, this.props, p.kind, world.x, world.y, p.dir, p.id)) {
        p.x = world.x
        p.y = world.y
      }
      this.canvas.style.cursor = 'grabbing'
      return
    }

    if (this.selectedKind) {
      const valid = legalPlacement(this.level, this.props, this.selectedKind, world.x, world.y, this.ghostDir)
      this.ghost = { kind: this.selectedKind, x: world.x, y: world.y, dir: this.ghostDir, valid }
      this.hoverId = null
      this.canvas.style.cursor = valid ? 'crosshair' : 'not-allowed'
      return
    }

    const hit = this.pickProp(world.x, world.y)
    this.hoverId = hit ? hit.id : null
    this.canvas.style.cursor = hit ? 'grab' : 'default'
  }

  private onPointerUp(): void {
    if (this.dragId === null) return
    if (this.dragMoved) {
      this.rebuildLayout(false)
      this.audio.place()
    }
    this.dragId = null
    this.dragStart = null
    this.dragMoved = false
    this.canvas.style.cursor = this.selectedKind ? 'crosshair' : 'default'
  }

  private pickProp(x: number, y: number): PlacedProp | null {
    for (let i = this.props.length - 1; i >= 0; i--) {
      const p = this.props[i]
      if (p.kind === 'board') {
        if (pointInRect(x, y, propRect(p), 4)) return p
      } else if (Math.hypot(x - p.x, y - p.y) <= PROPS[p.kind].radius + 8) {
        return p
      }
    }
    return null
  }

  private tryPlace(kind: PropKind, x: number, y: number): void {
    if (this.remaining(kind) <= 0) return
    if (!legalPlacement(this.level, this.props, kind, x, y, this.ghostDir)) {
      this.toast('这里放不下：别压墙、格子或烟源')
      this.audio.undo()
      return
    }
    this.props.push({ id: this.nextPropId++, kind, x, y, dir: this.ghostDir })
    this.audio.place()
    this.ghost = null
    if (this.remaining(kind) <= 0) this.selectedKind = null
    this.rebuildLayout(true)
  }

  private undo(): void {
    if (this.phase !== 'place') return
    const last = this.props.pop()
    if (!last) {
      this.toast('还没放东西')
      return
    }
    if (this.selectedId === last.id) this.selectedId = null
    this.audio.undo()
    this.rebuildLayout(true)
  }

  private removeSelected(): void {
    if (this.phase !== 'place' || this.selectedId === null) return
    this.props = this.props.filter((p) => p.id !== this.selectedId)
    this.selectedId = null
    this.audio.undo()
    this.rebuildLayout(true)
  }

  private resetLayout(): void {
    if (this.phase !== 'place') return
    if (this.props.length === 0) return
    this.props = []
    this.selectedId = null
    this.selectedKind = null
    this.ghost = null
    this.audio.undo()
    this.rebuildLayout(true)
    this.el.expect.innerHTML = '<span>预计净得分</span><b>—</b>'
  }

  private rotate(): void {
    if (this.phase !== 'place') return
    if (this.selectedId !== null) {
      const p = this.props.find((q) => q.id === this.selectedId)
      if (!p || p.kind !== 'board') {
        this.toast('只有挡板能转向')
        return
      }
      const next: BoardDir = p.dir === 'h' ? 'v' : 'h'
      if (legalPlacement(this.level, this.props, 'board', p.x, p.y, next, p.id)) {
        p.dir = next
        this.audio.rotate()
        this.rebuildLayout(false)
        return
      }
      const spot = nearestLegal(this.level, this.props, 'board', p.x, p.y, next, p.id)
      if (spot) {
        p.x = spot.x
        p.y = spot.y
        p.dir = next
        this.audio.rotate()
        this.rebuildLayout(false)
        return
      }
      this.toast('这里转不开，先挪个位置')
      return
    }
    if (this.selectedKind === 'board') {
      this.ghostDir = this.ghostDir === 'h' ? 'v' : 'h'
      this.ghost = null
      this.audio.rotate()
    }
  }

  private rebuildLayout(withEstimate: boolean): void {
    this.flow = buildFlow(this.level, this.props)
    this.stage.setLevel(this.level, this.props, this.flow)
    this.renderSlots()
    if (withEstimate) this.scheduleEstimate()
  }

  private scheduleEstimate(): void {
    if (this.estimateTimer) window.clearTimeout(this.estimateTimer)
    if (this.phase !== 'place') return
    this.el.expect.innerHTML = '<span>预计净得分</span><b>计算中…</b>'
    this.estimateTimer = window.setTimeout(() => {
      if (this.phase !== 'place') return
      const net = previewNet(this.level, this.flow, TIME.release)
      const band = Math.max(1.5, Math.round(Math.abs(net) * 0.12 * 10) / 10)
      this.el.expect.innerHTML = `<span>预计净得分</span><b>约 ${fmt1(net)}</b><em>±${band.toFixed(1)}</em>`
    }, 260)
  }

  private showTip(): void {
    if (this.tipTimer) window.clearTimeout(this.tipTimer)
    this.el.tip.textContent = `第 ${pad2(this.level.id)} 关 · ${this.level.lesson}`
    this.el.tip.classList.remove('is-gone')
    this.tipTimer = window.setTimeout(() => this.el.tip.classList.add('is-gone'), 5200)
  }

  // ---------------------------------------------------------------- 释放

  private startCountdown(): void {
    if (this.phase !== 'place') return
    // 拖动中的最后一格也要算进去
    if (this.dragMoved) this.rebuildLayout(false)
    this.ghost = null
    this.selectedKind = null
    this.selectedId = null
    this.dragId = null
    this.phase = 'countdown'
    this.countdownLeft = TIME.countdown
    this.countdownNum = TIME.countdown
    this.el.countdownNum.textContent = String(TIME.countdown)
    this.el.countdown.hidden = false
    this.el.slowmo.hidden = true
    this.syncPhase()
    this.audio.tick()
  }

  private beginRelease(): void {
    const seed = layoutSeed(this.level.id, this.props)
    this.smoke = new SmokeSim(this.level, this.flow, seed, TIME.dt)
    this.simTime = 0
    this.smokeAcc = 0
    this.scoreTick = 0
    this.liveZones = []
    this.phase = 'release'
    this.countdownLeft = 0
    this.el.countdown.hidden = true
    this.el.slowmo.hidden = true
    this.el.releaseText.textContent = '烟从烟源冒出来了。'
    this.stage.startRelease(this.smoke)
    this.syncPhase()
    this.audio.release()
    this.audio.startBed()
    this.renderRail()
  }

  private skip(): void {
    if (this.phase !== 'release' || !this.smoke) return
    const remain = Math.max(0, TIME.release - this.simTime)
    this.smoke.run(remain)
    this.simTime = TIME.release
    this.finish()
  }

  private finish(): void {
    if (this.phase !== 'release' || !this.smoke) return
    const stars = starsFor(this.level.thresholds, this.smoke.result().net)
    const result = this.smoke.result(stars)
    this.finalResult = result
    this.finalZones = result.zones
    this.liveZones = result.zones
    this.simTime = TIME.release
    this.phase = 'result'
    this.audio.stopBed()
    this.stage.clearSmoke()
    // 保留最后一帧的烟层：重新绑定同一个 sim，但不再推进
    this.stage.startRelease(this.smoke)
    this.syncPhase()
    this.renderRail()

    const rec = recordResult(this.save, this.level.id, stars, result.net)
    this.save = rec.save
    const ctx = {
      levelId: this.level.id,
      stars,
      net: result.net,
      props: this.props,
      zones: result.zones,
      capturedFraction: result.capturedFraction,
      thresholdThree: this.level.thresholds.three,
    }
    const ach = evaluateAchievements(ctx, this.save)
    this.save.achievements = ach.unlocked
    saveProgress(this.save)
    this.freshAch = ach.fresh

    this.renderResult(result, stars)
    this.el.result.hidden = false
    this.renderMap()
    if (stars >= 1) this.audio.star(stars)
    else this.audio.fail()
  }

  private renderResult(result: RunResult, stars: number): void {
    const v = verdict(stars, result.net)
    this.el.resultLevelNo.textContent = `第 ${pad2(this.level.id)} 关 · ${this.level.name}`
    this.el.resultNet.textContent = fmt1(result.net)
    this.el.resultTitle.textContent = v.title
    this.el.resultSub.textContent = v.line
    const starEls = this.el.resultStars.querySelectorAll<HTMLElement>('i')
    starEls.forEach((s, i) => s.classList.toggle('is-on', i < stars))

    this.el.resultZones.innerHTML = result.zones
      .map((zr) => {
        const good = zr.zone.value > 0
        const pct = Math.min(100, (zr.mean / PHYS.cap) * 100)
        return `
          <div class="zone-row ${good ? 'good' : 'bad'}">
            <span class="zone-label">${zr.zone.label}</span>
            <span class="zone-value">${zr.zone.value > 0 ? '+' : ''}${zr.zone.value}</span>
            <div class="zone-bar"><i style="width:${pct.toFixed(1)}%"></i></div>
            <span class="zone-num">浓度 ${Math.round(zr.mean * 100)} · ${fmt1(zr.score)}</span>
          </div>
        `
      })
      .join('')

    const heat = this.props.filter((p) => p.kind === 'heat').length
    const cold = this.props.filter((p) => p.kind === 'cold').length
    const board = this.props.filter((p) => p.kind === 'board').length
    this.el.resultMeta.textContent = `放了 ${this.props.length} 件 · 热源 ${heat} / 冷源 ${cold} / 挡板 ${board} · 抓进正分格 ${Math.round(
      result.capturedFraction * 100,
    )}% · 顶部漏走 ${Math.round(result.lostFraction * 100)}%`

    drawSchematic(this.el.resultThumb, this.level, this.props)
    this.el.resultComment.textContent = commentary(result, this.level, this.props)

    if (this.freshAch.length > 0) {
      this.el.resultAch.hidden = false
      this.el.resultAch.innerHTML =
        '<span class="ach-title">新成就</span>' +
        this.freshAch
          .map((id) => {
            const a = ACHIEVEMENTS.find((x) => x.id === id)
            return a ? `<span class="ach-chip">${a.icon} ${a.name}</span>` : ''
          })
          .join('')
    } else {
      this.el.resultAch.hidden = true
      this.el.resultAch.innerHTML = ''
    }

    const best = this.save.levels[this.level.id]?.best ?? result.net
    this.el.resultFoot.textContent = `三星门槛 ${fmt1(this.level.thresholds.three)} · 本关最佳 ${fmt1(best)} · ${
      stars >= 3 ? '这一关可以收了。' : '再试一次也许就是三星。'
    }`

    const next = nextLevelId(this.level.id)
    if (!next) {
      this.el.btnNext.disabled = true
      this.el.btnNext.textContent = '已是最后一关'
    } else if (stars <= 0) {
      this.el.btnNext.disabled = true
      this.el.btnNext.textContent = '先拿 1 星'
    } else {
      this.el.btnNext.disabled = false
      this.el.btnNext.textContent = `下一关 · ${levelById(next).name}`
    }
  }

  private share(): void {
    if (!this.finalResult) return
    const text = shareText(this.level, this.finalResult)
    const done = (): void => this.toast('分享文案已复制，去粘贴吧')
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => this.fallbackCopy(text, done))
    } else {
      this.fallbackCopy(text, done)
    }
  }

  private fallbackCopy(text: string, done: () => void): void {
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      document.execCommand('copy')
      ta.remove()
      done()
    } catch {
      this.toast('复制失败，手动截图吧')
    }
  }

  private toggleSound(): void {
    this.audio.setEnabled(!this.audio.enabled)
    saveSound(this.audio.enabled)
    this.el.btnSound.textContent = `音效 · ${this.audio.enabled ? '开' : '关'}`
    this.el.btnSound.classList.toggle('is-off', !this.audio.enabled)
    if (this.audio.enabled) this.audio.click()
  }

  // ---------------------------------------------------------------- 键盘

  private onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      if (!this.el.help.hidden) {
        this.closeHelp()
        return
      }
      if (!this.el.levelmap.hidden) {
        this.closeMap()
        return
      }
      this.ghost = null
      this.selectedKind = null
      this.selectedId = null
      return
    }
    if (!this.el.levelmap.hidden || !this.el.help.hidden) return

    if (this.phase === 'result') {
      if (e.key === 'Enter') {
        this.startLevel(this.level.id)
        this.audio.click()
      }
      return
    }
    if (this.phase !== 'place') return

    if (e.key === 'r' || e.key === 'R') {
      this.rotate()
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      this.removeSelected()
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      this.startCountdown()
      return
    }
    if (e.key === '1' || e.key === '2' || e.key === '3') {
      const kind = (['heat', 'cold', 'board'] as PropKind[])[Number(e.key) - 1]
      if (this.remaining(kind) > 0) {
        this.selectedKind = this.selectedKind === kind ? null : kind
        this.selectedId = null
        this.ghost = null
        this.renderSlots()
        this.audio.click()
      }
    }
  }

  // ---------------------------------------------------------------- 循环

  private frame = (now: number): void => {
    const raw = this.lastFrame > 0 ? Math.min(0.05, (now - this.lastFrame) / 1000) : 0.016
    this.lastFrame = now
    this.anim += raw

    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdownLeft)
      this.countdownLeft -= raw
      const after = Math.max(0, Math.ceil(this.countdownLeft))
      if (after !== before && after > 0) {
        this.audio.tick()
      }
      this.countdownNum = after
      this.el.countdownNum.textContent = String(Math.max(1, after))
      if (this.countdownLeft <= 0) this.beginRelease()
    }

    if (this.phase === 'release' && this.smoke) {
      const scale = this.simTime >= TIME.slowmoAt ? TIME.slowmoScale : 1
      const dt = raw * scale
      this.simTime += dt
      this.smokeAcc += dt
      let steps = 0
      while (this.smokeAcc >= TIME.dt && steps < 8) {
        this.smoke.step(TIME.dt)
        this.smokeAcc -= TIME.dt
        steps++
      }
      if (this.smokeAcc > TIME.dt * 20) this.smokeAcc = TIME.dt * 20
      this.scoreTick += dt
      if (this.scoreTick >= 0.12) {
        this.scoreTick = 0
        this.liveZones = this.smoke.zones()
        const net = this.liveZones.reduce((s, z) => s + z.score, 0)
        this.el.hudScore.textContent = fmt1(net)
      }
      const left = Math.max(0, TIME.release - this.simTime)
      this.el.hudTime.textContent = left.toFixed(1)
      this.el.hudBar.style.width = `${(this.simTime / TIME.release) * 100}%`
      const slow = this.simTime >= TIME.slowmoAt
      this.el.slowmo.hidden = !slow
      if (slow) {
        this.el.releaseText.textContent = '最后 3 秒，烟走得很慢，正好看清楚。'
        this.audio.setBed(0.05)
      } else {
        this.el.releaseText.textContent = this.simTime > 7 ? '烟已经过半，看看往哪边偏。' : '烟从烟源冒出来了。'
        this.audio.setBed(0.028)
      }
      if (this.simTime >= 11.45) {
        this.el.slowmo.hidden = false
      }
      if (this.simTime >= TIME.release) this.finish()
    }

    this.stage.draw(raw, {
      phase: this.phase,
      selectedId: this.selectedId,
      ghost: this.ghost,
      preview: this.preview,
      hoverId: this.hoverId,
      zoneScores: this.phase === 'result' ? this.finalZones : this.liveZones,
      heatmap: this.phase === 'result',
      elapsed: this.simTime,
    })

    this.raf = requestAnimationFrame(this.frame)
  }

  // ---------------------------------------------------------------- 杂项

  private toast(text: string): void {
    if (this.toastTimer) window.clearTimeout(this.toastTimer)
    this.el.toast.textContent = text
    this.el.toast.hidden = false
    this.el.toast.classList.remove('is-in')
    // 强制重排让动画重播
    void this.el.toast.offsetWidth
    this.el.toast.classList.add('is-in')
    this.toastTimer = window.setTimeout(() => {
      this.el.toast.hidden = true
    }, 2400)
  }

  destroy(): void {
    cancelAnimationFrame(this.raf)
    this.observer?.disconnect()
    this.audio.stopBed()
  }
}
