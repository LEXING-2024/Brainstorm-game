/**
 * 第 04 期《洋流推演》游戏主控：关卡地图、摆位、释放推演、结算与存档。
 */

import { achievementById, efficiencyLine, reservedWords, resultComment, resultHeadline, type AchievementId } from './copy'
import { DIR_NAMES, MAP, POWER_NAMES, PROPS, STORAGE, TIME, WANT_COLORS } from './config'
import { LEVELS, isLevelUnlocked, levelById, nextLevelId, starsFor } from './levels'
import { OceanAudio } from './audio'
import { ClimateSim } from './climate'
import { Stage, drawMiniMap } from './render/stage'
import { buildTerrain, canPlace, pickProp } from './terrain'
import type { GhostState, LevelDef, LevelProgress, Phase, PlacedProp, PropKind, RunResult, YangliuSave } from './types'

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

interface DragState {
  id: number
  dx: number
  dy: number
  moved: boolean
  startX: number
  startY: number
}

const DEFAULT_SAVE = (): YangliuSave => ({ levels: {}, achievements: [], plays: 0 })

export class Game {
  private canvas: HTMLCanvasElement
  private stage: Stage
  private audio: OceanAudio
  private save: YangliuSave
  private level: LevelDef
  private props: PlacedProp[] = []
  private sim: ClimateSim | null = null
  private phase: Phase = 'select'
  private selected: PropKind | null = null
  private dir = 0
  private power = 1
  private mode = 0
  private preview = true
  private ghost: GhostState | null = null
  private drag: DragState | null = null
  private focusId: number | null = null
  private nextId = 1
  private acc = 0
  private lastTs = 0
  private liveAt = 0
  private countdownTimer: number | null = null
  private toastTimer: number | null = null
  private introVisible = false
  private unlocked: AchievementId[] = []
  private result: RunResult | null = null

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.stage = new Stage(canvas)
    this.audio = new OceanAudio()
    this.level = LEVELS[0]
    this.save = this.loadSave()
    this.preview = localStorage.getItem(STORAGE.preview) !== 'off'
    this.bind()
    this.rebuildScene()
    this.canvas.addEventListener('pointermove', (e) => this.onPointerMove(e))
    this.canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e))
    this.canvas.addEventListener('pointerup', (e) => this.onPointerUp(e))
    this.canvas.addEventListener('pointerleave', () => {
      if (this.phase === 'place' && this.selected) {
        this.ghost = null
      }
    })
    window.addEventListener('keydown', (e) => this.onKey(e))
    window.addEventListener('resize', () => this.stage.resize())
    const ro = new ResizeObserver(() => this.stage.resize())
    ro.observe(canvas.parentElement ?? canvas)
    this.openMap(true)
    this.showIntroForCurrent()
    requestAnimationFrame((ts) => this.loop(ts))
  }

  // ---------------------------------------------------------------- 存档

  private loadSave(): YangliuSave {
    try {
      const raw = localStorage.getItem(STORAGE.progress)
      if (!raw) return DEFAULT_SAVE()
      const parsed = JSON.parse(raw) as YangliuSave
      return {
        levels: parsed.levels ?? {},
        achievements: parsed.achievements ?? [],
        plays: parsed.plays ?? 0,
      }
    } catch {
      return DEFAULT_SAVE()
    }
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE.progress, JSON.stringify(this.save))
    } catch {
      /* ignore */
    }
  }

  private starsOf(id: number): number {
    return this.save.levels[id]?.stars ?? 0
  }

  private starMap(): Record<number, number> {
    const out: Record<number, number> = {}
    for (const lv of LEVELS) out[lv.id] = this.starsOf(lv.id)
    return out
  }

  // ---------------------------------------------------------------- 界面

  private bind(): void {
    $('btn-map').addEventListener('click', () => this.openMap())
    $('btn-help').addEventListener('click', () => this.toggleHelp(true))
    $('btn-sound').addEventListener('click', () => this.toggleSound())
    $('btn-preview').addEventListener('click', () => this.togglePreview())
    $('btn-rotate').addEventListener('click', () => this.rotate())
    $('btn-power').addEventListener('click', () => this.cyclePower())
    $('btn-undo').addEventListener('click', () => this.undo())
    $('btn-reset').addEventListener('click', () => this.clearProps())
    $('btn-release').addEventListener('click', () => this.release())
    $('btn-retry').addEventListener('click', () => this.retry())
    $('btn-next').addEventListener('click', () => this.next())
    $('btn-result-map').addEventListener('click', () => {
      $('result').classList.remove('show')
      this.openMap()
    })
    $('btn-map-close').addEventListener('click', () => this.closeMap())
    $('btn-help-close').addEventListener('click', () => this.toggleHelp(false))
    $('btn-intro-start').addEventListener('click', () => this.beginPlacement())
    $('intro').addEventListener('click', (e) => {
      if (e.target === $('intro')) this.beginPlacement()
    })
    const mapGrid = $('map-grid')
    mapGrid.addEventListener('click', (e) => {
      const card = (e.target as HTMLElement).closest('[data-level]') as HTMLElement | null
      if (!card) return
      const id = Number(card.dataset.level)
      if (!card.classList.contains('locked')) this.startLevel(id)
    })
  }

  private showToast(text: string, ms = 2200): void {
    const el = $('toast')
    el.textContent = text
    el.classList.add('show')
    if (this.toastTimer) window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => el.classList.remove('show'), ms)
  }

  private setPhase(phase: Phase): void {
    this.phase = phase
    document.body.dataset.phase = phase
  }

  private updateSoundButton(): void {
    const btn = $('btn-sound')
    btn.classList.toggle('off', !this.audio.enabled)
    btn.textContent = this.audio.enabled ? '♪' : '×'
  }

  private toggleSound(): void {
    this.audio.setEnabled(!this.audio.enabled)
    this.updateSoundButton()
  }

  private togglePreview(): void {
    this.preview = !this.preview
    this.stage.preview = this.preview
    $('btn-preview').classList.toggle('on', this.preview)
    const b = $('btn-preview').querySelector('b')
    if (b) b.textContent = this.preview ? '开' : '关'
    try {
      localStorage.setItem(STORAGE.preview, this.preview ? 'on' : 'off')
    } catch {
      /* ignore */
    }
  }

  private openMap(silent = false): void {
    if (!silent && this.phase === 'release') return
    this.closeOverlays()
    $('map').classList.add('show')
    this.renderMap()
    if (this.phase !== 'place' && this.phase !== 'countdown') this.setPhase('select')
  }

  private closeMap(): void {
    $('map').classList.remove('show')
    if (this.phase === 'select') {
      this.startLevel(this.level.id)
    }
  }

  private toggleHelp(show: boolean): void {
    $('help').classList.toggle('show', show)
  }

  private closeOverlays(): void {
    $('map').classList.remove('show')
    $('help').classList.remove('show')
    $('result').classList.remove('show')
    $('intro').classList.remove('show')
    this.introVisible = false
  }

  private renderMap(): void {
    const grid = $('map-grid')
    grid.innerHTML = ''
    const map = this.starMap()
    for (const lv of LEVELS) {
      const unlocked = isLevelUnlocked(lv.id, map)
      const stars = map[lv.id] ?? 0
      const card = document.createElement('button')
      card.className = `yl-map-card${unlocked ? '' : ' locked'}${lv.id === this.level.id ? ' current' : ''}`
      card.dataset.level = String(lv.id)
      card.type = 'button'
      const canvas = document.createElement('canvas')
      canvas.width = 190
      canvas.height = 86
      canvas.className = 'yl-map-mini'
      card.appendChild(canvas)
      drawMiniMap(canvas, lv)
      const body = document.createElement('div')
      body.className = 'yl-map-body'
      body.innerHTML = `
        <div class="yl-map-title"><b>${String(lv.id).padStart(2, '0')} · ${lv.name}</b><span>${unlocked ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '🔒'}</span></div>
        <small>${lv.difficulty ?? ''} · ${lv.tagline}</small>
      `
      card.appendChild(body)
      grid.appendChild(card)
    }
    const total = LEVELS.reduce((s, lv) => s + (map[lv.id] ?? 0), 0)
    $('map-total').textContent = `${total} / ${LEVELS.length * 3} 星`
  }

  private showIntroForCurrent(): void {
    if (this.phase === 'select') {
      this.introVisible = false
      return
    }
    const lv = this.level
    $('intro-num').textContent = String(lv.id).padStart(2, '0')
    $('intro-name').textContent = lv.name
    $('intro-tag').textContent = lv.tagline
    $('intro-brief').textContent = lv.brief
    $('intro-lesson').textContent = lv.lesson
    $('intro-grants').textContent = reservedWords(lv)
    $('intro').classList.add('show')
    this.introVisible = true
  }

  private beginPlacement(): void {
    if (!this.introVisible) return
    $('intro').classList.remove('show')
    this.introVisible = false
    this.setPhase('place')
    this.audio.unlock()
    this.updateHud()
  }

  // ---------------------------------------------------------------- 关卡

  private startLevel(id: number): void {
    this.stopCountdown()
    this.level = levelById(id)
    this.props = []
    this.nextId = 1
    this.selected = null
    this.dir = 0
    this.power = 1
    this.mode = 0
    this.focusId = null
    this.ghost = null
    this.drag = null
    this.sim = null
    this.result = null
    this.unlocked = []
    this.audio.stopAmbience()
    this.closeOverlays()
    document.body.classList.add('in-game')
    this.rebuildScene()
    this.setPhase('place')
    this.showIntroForCurrent()
    this.updateHud()
    this.updateSlots()
    this.updateTools()
    this.updateHint()
    this.audio.unlock()
    const url = new URL(window.location.href)
    url.searchParams.set('level', String(id))
    history.replaceState(null, '', url.toString())
  }

  private rebuildScene(): void {
    const terrain = buildTerrain(this.level, this.props)
    this.stage.setScene(this.level, terrain, this.props)
    this.stage.setProps(this.props)
    this.stage.preview = this.preview
    this.sim = new ClimateSim(this.level, this.props)
    this.stage.setSim(this.sim)
    const zr = this.sim.zoneResults()
    this.stage.setZoneResults(zr)
  }

  private topLevel(): void {
    this.sim = new ClimateSim(this.level, this.props)
    this.stage.setSim(this.sim)
    this.stage.setZoneResults(this.sim.zoneResults())
  }

  // ---------------------------------------------------------------- 摆位

  private onPointerMove(ev: PointerEvent): void {
    if (this.phase !== 'place') return
    const w = this.stage.screenToWorld(ev.clientX, ev.clientY)
    if (this.drag) {
      const p = this.props.find((x) => x.id === this.drag!.id)
      if (!p) return
      const nx = w.x - this.drag.dx
      const ny = w.y - this.drag.dy
      const snap = this.snapPos(p.kind, nx, ny, p)
      if (snap && snap.valid) {
        p.x = snap.x
        p.y = snap.y
        this.drag.moved = true
        this.rebuildDrag()
      }
      return
    }
    if (!this.selected) {
      this.ghost = null
      return
    }
    const snap = this.snapNew(w.x, w.y)
    this.ghost = snap
  }

  private snapPos(kind: PropKind, x: number, y: number, prop: PlacedProp): GhostState | null {
    let gx = x
    let gy = y
    if (kind === 'warm' || kind === 'cold') {
      gx = x
      gy = MAP.seaY
    } else if (kind === 'terra') {
      gx = x
      gy = buildTerrain(this.level, this.props.filter((p) => p.id !== prop.id)).surfaceYAt(x)
    }
    const valid = canPlace(this.level, buildTerrain(this.level, this.props.filter((p) => p.id !== prop.id)), this.props, kind, gx, gy, prop.dir, prop.power, prop.mode, prop.id)
    return { kind, x: gx, y: gy, dir: prop.dir, power: prop.power, mode: prop.mode, valid }
  }

  private snapNew(x: number, y: number): GhostState | null {
    if (!this.selected) return null
    const kind = this.selected
    let gx = x
    let gy = y
    if (kind === 'warm' || kind === 'cold') {
      gx = x
      gy = MAP.seaY
    } else if (kind === 'terra') {
      gx = x
      gy = buildTerrain(this.level, this.props).surfaceYAt(x)
    }
    const valid = canPlace(this.level, buildTerrain(this.level, this.props), this.props, kind, gx, gy, this.dir, this.power, this.mode)
    return { kind, x: gx, y: gy, dir: this.dir, power: this.power, mode: this.mode, valid }
  }

  private rebuildDrag(): void {
    const terrain = buildTerrain(this.level, this.props)
    this.stage.setScene(this.level, terrain, this.props)
    this.stage.setProps(this.props)
    this.sim = new ClimateSim(this.level, this.props)
    this.stage.setSim(this.sim)
  }

  private onPointerDown(ev: PointerEvent): void {
    if (this.phase !== 'place' || this.introVisible) return
    this.audio.unlock()
    const w = this.stage.screenToWorld(ev.clientX, ev.clientY)
    const hit = pickProp(this.props, w.x, w.y)
    if (hit) {
      this.focusId = hit.id
      this.selected = null
      this.ghost = null
      this.drag = { id: hit.id, dx: w.x - hit.x, dy: w.y - hit.y, moved: false, startX: w.x, startY: w.y }
      this.canvas.setPointerCapture(ev.pointerId)
      this.updateSlots()
      this.updateTools()
      this.updateHint()
      return
    }
    if (!this.selected) return
    const snap = this.snapNew(w.x, w.y)
    if (!snap) {
      this.showToast('这里放不下')
      return
    }
    if (!snap.valid) {
      this.toastInvalid(snap.kind)
      return
    }
    const prop: PlacedProp = {
      id: this.nextId++,
      kind: snap.kind,
      x: snap.x,
      y: snap.y,
      dir: snap.dir,
      power: snap.power,
      mode: snap.mode,
    }
    this.props.push(prop)
    this.audio.place(prop.kind)
    this.afterPropsChanged()
    this.selected = this.nextAvailable(prop.kind)
    this.ghost = null
    this.updateSlots()
    this.updateTools()
    this.updateHint()
  }

  private onPointerUp(ev: PointerEvent): void {
    if (this.drag) {
      const p = this.props.find((x) => x.id === this.drag!.id)
      if (p && this.drag.moved) {
        const legal = this.snapPos(p.kind, p.x, p.y, p)
        if (!legal || !legal.valid) {
          this.props = this.props.filter((x) => x.id !== p.id)
          this.showToast('位置不行，已收回')
          this.audio.place('cold')
        }
        this.afterPropsChanged()
        this.audio.place(p.kind)
        this.updateTools()
        this.updateHint()
      }
      this.drag = null
      try {
        this.canvas.releasePointerCapture(ev.pointerId)
      } catch {
        /* pointer already released */
      }
    }
  }

  private toastInvalid(kind: PropKind): void {
    const text =
      kind === 'warm' || kind === 'cold'
        ? '暖流 / 寒流只能放在海面上'
        : kind === 'terra'
          ? '地形微调器要放在陆地上、避开目标区'
          : '风机要放在空中，别插进山里'
    this.showToast(text)
  }

  private afterPropsChanged(): void {
    this.rebuildScene()
    this.updateSlots()
    this.updateTools()
    this.updateHint()
  }

  private nextAvailable(kind: PropKind): PropKind | null {
    const kinds: PropKind[] = ['warm', 'cold', 'wind', 'terra']
    for (const k of kinds) {
      const used = this.props.filter((p) => p.kind === k).length
      if (used < this.level.grants[k]) return k
    }
    void kind
    return null
  }

  private selectKind(kind: PropKind): void {
    if (this.phase !== 'place') return
    if (this.props.filter((p) => p.kind === kind).length >= this.level.grants[kind]) {
      this.showToast('这一类已经用完了')
      return
    }
    this.selected = this.selected === kind ? null : kind
    this.focusId = null
    this.ghost = null
    this.updateSlots()
    this.updateTools()
    this.updateHint()
  }

  private undo(): void {
    if (this.phase !== 'place' || this.props.length === 0) return
    this.props.pop()
    this.focusId = null
    this.afterPropsChanged()
    this.audio.place('cold')
  }

  private clearProps(): void {
    if (this.phase !== 'place' || this.props.length === 0) return
    this.props = []
    this.focusId = null
    this.selected = null
    this.afterPropsChanged()
  }

  private rotate(): void {
    if (this.phase !== 'place') return
    if (this.focusId) {
      const target = this.props.find((p) => p.id === this.focusId)
      if (target?.kind === 'wind') target.dir = (target.dir + 1) % 8
      else if (target?.kind === 'terra') target.mode = target.mode === 0 ? 1 : 0
      else return
      this.afterPropsChanged()
      this.updateTools()
      this.audio.tick()
      return
    }
    if (this.selected === 'wind') {
      this.dir = (this.dir + 1) % 8
      this.updateTools()
      this.audio.tick()
      return
    }
    if (this.selected === 'terra') {
      this.mode = this.mode === 0 ? 1 : 0
      this.updateTools()
      this.audio.tick()
    }
  }

  private cyclePower(): void {
    if (this.phase !== 'place') return
    const target = this.focusId ? this.props.find((p) => p.id === this.focusId) : null
    if (target && target.kind === 'wind') {
      target.power = (target.power + 1) % 3
      this.afterPropsChanged()
      this.audio.tick()
      return
    }
    this.power = (this.power + 1) % 3
    this.updateTools()
    this.audio.tick()
  }

  private onKey(ev: KeyboardEvent): void {
    if (this.phase !== 'place') return
    if (ev.key >= '1' && ev.key <= '4') {
      const kinds: PropKind[] = ['warm', 'cold', 'wind', 'terra']
      this.selectKind(kinds[Number(ev.key) - 1])
      return
    }
    if (ev.key === 'r' || ev.key === 'R') {
      this.rotate()
      return
    }
    if (ev.key === '[' || ev.key === ']') {
      this.cyclePower()
      return
    }
    if (ev.key === 'Delete' || ev.key === 'Backspace') {
      if (this.focusId) {
        this.props = this.props.filter((p) => p.id !== this.focusId)
        this.focusId = null
        this.afterPropsChanged()
      }
      return
    }
    if (ev.key === 'Escape') {
      this.selected = null
      this.ghost = null
      this.updateSlots()
    }
  }

  // ---------------------------------------------------------------- 面板

  private updateHud(): void {
    $('hud-num').textContent = String(this.level.id).padStart(2, '0')
    $('hud-name').textContent = this.level.name
    $('hud-tag').textContent = this.level.tagline
    $('hud-score').textContent = '0'
    $('hud-score-max').textContent = '/ 100'
  }

  private updateSlots(): void {
    const wrap = $('slots')
    wrap.innerHTML = ''
    const kinds: PropKind[] = ['warm', 'cold', 'wind', 'terra']
    for (let idx = 0; idx < kinds.length; idx++) {
      const kind = kinds[idx]
      const total = this.level.grants[kind]
      if (total <= 0) continue
      const used = this.props.filter((p) => p.kind === kind).length
      const left = total - used
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `yl-slot${this.selected === kind ? ' selected' : ''}${left <= 0 ? ' empty' : ''}`
      btn.dataset.kind = kind
      btn.innerHTML = `
        <span class="yl-slot-icon" style="--c:${PROPS[kind].color}">${PROPS[kind].short}</span>
        <span class="yl-slot-meta"><b>${PROPS[kind].name}</b><small>${PROPS[kind].desc.slice(0, 18)}…</small></span>
        <span class="yl-slot-count">${left}<em>/${total}</em></span>
        <kbd>${idx + 1}</kbd>
      `
      btn.addEventListener('click', () => this.selectKind(kind))
      wrap.appendChild(btn)
    }
  }

  private updateTools(): void {
    $('dir-label').textContent = this.selected === 'terra' ? (this.mode === 0 ? '拔高' : '压低') : DIR_NAMES[this.dir]
    $('power-label').textContent = POWER_NAMES[this.power]
    const rotate = $('btn-rotate')
    rotate.classList.toggle('disabled', !this.selected && !this.focusId)
    $('btn-preview').classList.toggle('on', this.preview)
    const pb = $('btn-preview').querySelector('b')
    if (pb) pb.textContent = this.preview ? '开' : '关'
  }

  private updateHint(): void {
    let text = this.level.hint
    if (this.selected) text = `${PROPS[this.selected].name}：${PROPS[this.selected].desc}`
    else if (this.focusId) {
      const p = this.props.find((x) => x.id === this.focusId)
      if (p) text = `已选中${PROPS[p.kind].name}。拖动改位置，R 旋转，Delete 收回。`
    }
    $('hintline').textContent = text
  }

  // ---------------------------------------------------------------- 释放

  private release(): void {
    if (this.phase !== 'place') return
    if (this.props.length === 0) {
      this.showToast('先至少放一件东西，再释放')
      return
    }
    this.selected = null
    this.ghost = null
    this.drag = null
    this.closeOverlays()
    this.setPhase('countdown')
    let n = 3
    const el = $('countdown')
    el.classList.add('show')
    const em = el.querySelector('em')!
    em.textContent = String(n)
    this.audio.tick()
    this.stopCountdown()
    this.countdownTimer = window.setInterval(() => {
      n -= 1
      if (n <= 0) {
        this.stopCountdown()
        el.classList.remove('show')
        this.startRelease()
        return
      }
      em.textContent = String(n)
      em.classList.remove('pop')
      void em.offsetWidth
      em.classList.add('pop')
      this.audio.tick()
    }, 900)
  }

  private stopCountdown(): void {
    if (this.countdownTimer !== null) {
      window.clearInterval(this.countdownTimer)
      this.countdownTimer = null
    }
    $('countdown').classList.remove('show')
  }

  private startRelease(): void {
    this.setPhase('release')
    this.sim = new ClimateSim(this.level, this.props)
    this.stage.setSim(this.sim)
    this.stage.setZoneResults(this.sim.zoneResults())
    this.acc = 0
    this.liveAt = 0
    this.result = null
    this.unlocked = []
    $('clock').classList.add('show')
    $('slowmo').classList.remove('show')
    this.audio.startRelease()
    this.updateHud()
  }

  private advance(dt: number): void {
    if (!this.sim || this.phase !== 'release') return
    const slow = this.sim.time >= TIME.slowmoAt
    if (slow && !$('slowmo').classList.contains('show')) $('slowmo').classList.add('show')
    this.acc += dt * (slow ? TIME.slowmoScale : 1)
    let steps = 0
    while (this.acc >= TIME.dt && steps < 4) {
      this.sim.step(TIME.dt)
      this.acc -= TIME.dt
      steps += 1
    }
    const pct = Math.min(1, this.sim.time / TIME.release)
    const fill = $('clock-fill')
    fill.style.width = `${(pct * 100).toFixed(1)}%`
    $('clock-label').textContent = `${Math.max(0, TIME.release - this.sim.time).toFixed(1)}s`
    if (this.sim.time - this.liveAt > 0.12) {
      this.liveAt = this.sim.time
      this.updateLive()
    }
    if (this.sim.time >= TIME.release) this.finishRelease()
  }

  private updateLive(): void {
    if (!this.sim) return
    const zr = this.sim.zoneResults()
    this.stage.setZoneResults(zr)
    const net = zr.reduce((s, z) => s + (z.zone.value * z.score) / 100, 0)
    $('hud-score').textContent = net.toFixed(0)
    let rain = 0
    for (let i = 0; i < MAP.cols; i++) rain += this.sim.rainNow[i]
    this.audio.setRain(rain / 40)
  }

  private finishRelease(): void {
    if (!this.sim) return
    this.sim.time = TIME.release
    const raw = this.sim.result()
    const stars = starsFor(this.level.thresholds, raw.net)
    const result: RunResult = { ...raw, stars }
    this.result = result
    this.stage.setZoneResults(result.zones)
    this.setPhase('result')
    $('clock').classList.remove('show')
    $('slowmo').classList.remove('show')
    $('hud-score').textContent = result.net.toFixed(0)
    this.audio.setRain(0)
    this.audio.result(stars)
    this.saveResult(result)
    this.renderResult(result)
    $('result').classList.add('show')
  }

  private saveResult(result: RunResult): void {
    const prev: LevelProgress = this.save.levels[this.level.id] ?? { stars: 0, best: 0, plays: 0 }
    this.save.levels[this.level.id] = {
      stars: Math.max(prev.stars, result.stars),
      best: Math.max(prev.best, Number(result.net.toFixed(1))),
      plays: prev.plays + 1,
    }
    this.save.plays += 1
    const unlocked: AchievementId[] = []
    const grant = (id: AchievementId) => {
      if (this.save.achievements.includes(id)) return
      this.save.achievements.push(id)
      unlocked.push(id)
    }
    if (result.targetRain > 0.8) grant('first-rain')
    if (result.stars > 0) grant('first-clear')
    if (result.stars === 3) grant('three-star')
    if (result.stars > 0 && !this.props.some((p) => p.kind === 'wind')) grant('no-wind')
    if (result.stars > 0 && this.props.some((p) => p.kind === 'cold')) grant('cold-touch')
    if (result.net >= this.level.thresholds.three - 2 && result.net < this.level.thresholds.three) grant('precision')
    if (result.flood >= 0.96) grant('flood')
    if (LEVELS.every((lv) => this.starsOf(lv.id) === 3)) grant('all-three')
    this.unlocked = unlocked
    this.persist()
  }

  private renderResult(result: RunResult): void {
    const stars = result.stars
    $('res-stars').innerHTML = [0, 1, 2]
      .map((i) => `<span class="yl-star${i < stars ? ' filled' : ''}">★</span>`)
      .join('')
    $('res-headline').textContent = resultHeadline(result)
    $('res-comment').textContent = resultComment(result, this.level)
    $('res-score').textContent = result.net.toFixed(1)
    $('res-score-max').textContent = `/ ${this.level.thresholds.three} ★`
    $('res-level').textContent = `${String(this.level.id).padStart(2, '0')} · ${this.level.name}`

    const zones = $('res-zones')
    zones.innerHTML = ''
    for (const z of result.zones) {
      const c = WANT_COLORS[z.zone.want]
      const val = z.zone.want === 'wet' ? z.moisture : z.zone.want === 'dry' ? 1 - z.moisture : z.zone.want === 'warm' ? z.warmth : 1 - z.warmth
      const row = document.createElement('div')
      row.className = 'yl-res-zone'
      row.innerHTML = `
        <div class="yl-res-zone-head"><b>${c.icon} ${z.zone.label}</b><span>${z.state} · ${Math.round(val * 100)}%</span><em>${Math.round(z.score)}</em></div>
        <div class="yl-res-bar"><i style="width:${Math.max(2, Math.min(100, val * 100)).toFixed(1)}%;--c:${c.main}"></i></div>
      `
      zones.appendChild(row)
    }
    const metrics = document.createElement('div')
    metrics.className = 'yl-res-metrics'
    metrics.innerHTML = `
      <div><small>总降雨</small><b>${Math.round(result.rainTotal)}</b></div>
      <div><small>落进目标</small><b>${Math.round(result.targetRain)}</b></div>
      <div><small>利用率</small><b>${Math.round(result.efficiency * 100)}%</b></div>
    `
    zones.appendChild(metrics)

    const tip = document.createElement('div')
    tip.className = 'yl-res-tip'
    tip.innerHTML = `<span>这一关的物理</span><p>${this.level.lesson}</p>`
    zones.appendChild(tip)

    $('res-eff').textContent = efficiencyLine(result)
    const badges = $('res-badges')
    badges.innerHTML = ''
    for (const id of this.unlocked) {
      const a = achievementById(id)
      if (!a) continue
      const b = document.createElement('span')
      b.className = 'yl-badge'
      b.innerHTML = `<em>${a.icon}</em><b>${a.name}</b>`
      badges.appendChild(b)
    }
    badges.classList.toggle('empty', this.unlocked.length === 0)

    const img = $<HTMLImageElement>('res-shot')
    img.src = this.stage.snapshot()

    const nextId = nextLevelId(this.level.id)
    const nextBtn = $<HTMLButtonElement>('btn-next')
    nextBtn.style.display = nextId ? '' : 'none'
    nextBtn.dataset.next = nextId ? String(nextId) : ''
    const map = this.starMap()
    if (nextId) nextBtn.disabled = !isLevelUnlocked(nextId, map)
  }

  private retry(): void {
    $('result').classList.remove('show')
    this.startLevel(this.level.id)
  }

  private next(): void {
    const id = Number($('btn-next').dataset.next)
    if (!id) return
    $('result').classList.remove('show')
    this.startLevel(id)
  }

  // ---------------------------------------------------------------- 主循环

  private loop(ts: number): void {
    if (!this.lastTs) this.lastTs = ts
    let dt = (ts - this.lastTs) / 1000
    if (dt > 0.1) dt = 0.1
    this.lastTs = ts
    if (this.phase === 'release') this.advance(dt)
    this.stage.draw(ts / 1000)
    requestAnimationFrame((t) => this.loop(t))
  }

  // ---------------------------------------------------------------- 初始化

  init(): void {
    this.updateSoundButton()
    $('btn-preview').classList.toggle('on', this.preview)
    const params = new URLSearchParams(window.location.search)
    const id = Number(params.get('level'))
    if (id && LEVELS.some((lv) => lv.id === id) && isLevelUnlocked(id, this.starMap())) {
      this.startLevel(id)
    }
  }
}

export function boot(): void {
  const canvas = document.getElementById('stage') as HTMLCanvasElement | null
  if (!canvas) return
  const game = new Game(canvas)
  game.init()
}
