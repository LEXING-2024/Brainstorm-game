/**
 * 《无烟区》主控：自由布置 → 立即释放 → 结算。
 * 一局只算一次气流，烟场逐帧推进；AI 的布置在释放前不揭晓，释放时全场亮牌。
 */
import { RNG } from '../../core/math'
import { GameAudio } from '../../core/audio'
import { DIFFICULTY, DIR_NAMES, PHYS, STORAGE, TIME, type Difficulty } from './config'
import { MAPS } from './maps'
import { emptyHistory, planAi, type AiHistory } from './ai'
import { applyMap, boardDoor, boardZone, buildSolid, canPlace, chimneyDoor, currentMap, emptyPlayerProps, repairPlacement, snap } from './map'
import { Smoke } from './smoke'
import { Stage } from './render/stage'
import { GameUI } from './ui'
import { loadStats, recordRound, saveStats, type WuyanquStats } from './stats'
import { shareText as makeShareText } from './copy'
import type { AiPlan, FrameState, Phase, Prop, RoundResult } from './types'

const DIFF_ORDER: Difficulty[] = ['easy', 'normal', 'hard']

export class WuyanquGame {
  private root: HTMLElement
  private canvas: HTMLCanvasElement
  private stage: Stage
  private ui: GameUI
  private audio = new GameAudio()
  private rng: RNG

  private phase: Phase = 'place'
  private difficulty: Difficulty = 'normal'
  private mapId = MAPS[0].id
  private soundOn = true
  private stats: WuyanquStats
  private history: AiHistory = emptyHistory()

  private playerProps: Prop[] = emptyPlayerProps()
  private aiPlan: AiPlan | null = null
  private smoke: Smoke | null = null
  private showAi = false

  private releaseT = 0
  private timeScale = 1
  private simAcc = 0
  private slowmo = false
  private scoreAcc = 0

  private activeId: string | null = null
  private ghost: FrameState['ghost'] = null
  private wheelId: string | null = null
  private dragging: Prop | null = null
  private dragOffset = { x: 0, y: 0 }

  private result: RoundResult | null = null
  private lastFrame = performance.now()
  private raf = 0
  private resizeObserver: ResizeObserver | null = null
  private abort = new AbortController()

  constructor(root: HTMLElement, canvas: HTMLCanvasElement) {
    this.root = root
    this.canvas = canvas
    this.mapId = this.loadMap()
    applyMap(this.mapId)
    this.stage = new Stage(canvas)
    this.stats = loadStats()
    this.difficulty = this.loadDiff()
    this.soundOn = localStorage.getItem(STORAGE.sound) !== '0'
    this.audio.setEnabled(this.soundOn)
    this.rng = new RNG((Date.now() ^ 0x9e3779b9) >>> 0)

    this.ui = new GameUI(root, {
      onSelectSlot: (kind) => this.selectSlot(kind),
      onConfirm: () => this.confirm(),
      onSetMap: (id) => this.setMap(id),
      onAgain: () => this.startRound(),
      onCycleDiff: () => this.cycleDifficulty(true),
      onShare: () => void this.share(),
      onToggleSound: () => this.toggleSound(),
      onSetDiff: (d) => this.setDifficulty(d),
      onOpenHelp: () => {
        this.audio.init()
        this.ui.openHelp(this.stats)
      },
      onCloseHelp: () => this.ui.closeHelp(),
      onSkip: () => this.skipSlowmo(),
    })

    this.ui.setDifficulty(this.difficulty)
    this.ui.setMap(this.mapId)
    this.ui.setSound(this.soundOn)
    this.bindInput()
    const ro = new ResizeObserver(() => this.stage.resize())
    ro.observe(canvas)
    this.resizeObserver = ro
    this.startRound()
    this.raf = requestAnimationFrame(this.tick)
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__wuyanqu = this
    if (import.meta.env.DEV) {
      // 浏览器 WebView 偶尔会挂起 rAF；开发态留一个手动步进口，方便验收动画
      document.addEventListener(
        'wy:step',
        (ev) => {
          const frames = Math.max(1, Math.min(1200, Number((ev as CustomEvent).detail?.frames) || 1))
          for (let i = 0; i < frames; i++) this.update(1 / 60)
          this.render(1 / 60)
        },
        { signal: this.abort.signal },
      )
      document.addEventListener(
        'wy:finish',
        () => {
          if (this.phase === 'release') this.skipSlowmo()
          this.render(1 / 60)
        },
        { signal: this.abort.signal },
      )
      document.addEventListener(
        'wy:auto',
        () => {
          if (this.phase !== 'place') return
          const props = emptyPlayerProps()
          for (const p of props) {
            p.placed = true
            if (!canPlace(props, p, p.id)) {
              const fixed = repairPlacement(props.filter((q) => q.id !== p.id), p)
              Object.assign(p, fixed, { placed: true })
            }
          }
          this.playerProps = props
          this.ui.renderSlots(this.playerProps, null)
          this.ui.setConfirm(0)
          this.startRelease()
          this.render(1 / 60)
        },
        { signal: this.abort.signal },
      )
    }
  }

  destroy(): void {
    cancelAnimationFrame(this.raf)
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    this.abort.abort()
    this.audio.stopRolling()
  }

  private loadMap(): string {
    // 支持 ?map=zigzag 这类直链，方便分享单张图 / 验收；不写存档。
    const linked = new URLSearchParams(location.search).get('map')
    if (MAPS.some((m) => m.id === linked)) return linked!
    const raw = localStorage.getItem(STORAGE.map)
    return MAPS.some((m) => m.id === raw) ? raw! : 'standard'
  }

  private loadDiff(): Difficulty {
    const raw = localStorage.getItem(STORAGE.diff)
    return raw === 'easy' || raw === 'hard' || raw === 'normal' ? raw : 'normal'
  }

  private setMap(id: string): void {
    if (!MAPS.some((m) => m.id === id)) return
    if (this.mapId === id && this.phase === 'place') return
    this.mapId = id
    localStorage.setItem(STORAGE.map, id)
    applyMap(id)
    this.stage.resize()
    this.startRound()
    this.audio.click()
    this.ui.toast(`已换成「${currentMap().name}」 · ${currentMap().room}×${currentMap().room}`)
  }

  private startRound(): void {
    this.playerProps = emptyPlayerProps()
    this.aiPlan = planAi({ difficulty: this.difficulty, history: this.history, rng: this.rng })
    this.smoke = null
    this.result = null
    this.showAi = false
    this.phase = 'place'
    this.releaseT = 0
    this.timeScale = 1
    this.simAcc = 0
    this.slowmo = false
    this.scoreAcc = 0
    this.activeId = null
    this.ghost = null
    this.wheelId = null
    this.dragging = null
    this.ui.setPhase('place')
    this.ui.setDifficulty(this.difficulty)
    this.ui.setMap(this.mapId)
    this.ui.renderSlots(this.playerProps, null)
    this.ui.setConfirm(this.playerProps.filter((p) => !p.placed).length)
    this.ui.setScores(null, null)
    this.ui.setReleaseProgress(0)
    this.ui.setPhaseLabel('布置')
    this.ui.setTip(`当前地图 · ${currentMap().name}（${currentMap().room}×${currentMap().room}） · 放完 4 件再释放`)
    this.ui.showSlowmo(false)
    this.render(0)
  }

  private bindInput(): void {
    this.canvas.addEventListener(
      'pointerdown',
      (e) => {
        this.audio.init()
        if (this.phase !== 'place') return
        const local = this.stage.toPlayerLocal(e.clientX, e.clientY)
        if (!local) return
        this.canvas.setPointerCapture(e.pointerId)
        this.canvas.classList.add('is-dragging')

        // 方向轮盘优先
        if (this.wheelId) {
          const wp = this.playerProps.find((p) => p.id === this.wheelId)
          if (wp && wp.placed) {
            const dir = this.stage.hitDirection(wp, local.x, local.y)
            if (dir >= 0) {
              wp.dir = dir
              this.audio.click()
              this.ui.setTip(`朝向改成${DIR_NAMES[wp.dir]}。`)
              return
            }
          }
        }

        const active = this.playerProps.find((p) => p.id === this.activeId)
        if (active && active.placed && active.kind === 'board') {
          if (this.stage.hitBoardToggle(active, local.x, local.y)) {
            const next = !active.vertical
            const test = { ...active, vertical: next }
            if (canPlace(this.playerProps, test, active.id)) {
              active.vertical = next
              this.audio.click()
            } else {
              this.ui.toast('这里转不开：横放会伸出房间，或压到别的道具')
            }
            return
          }
        }

        const hit = this.stage.pickProp(this.playerProps, local.x, local.y)
        if (hit) {
          this.activeId = hit.id
          this.dragging = hit
          this.dragOffset = { x: local.x - hit.x, y: local.y - hit.y }
          this.wheelId = hit.kind === 'fan' || hit.kind === 'exhaust' ? hit.id : null
          this.ghost = null
          this.ui.renderSlots(this.playerProps, this.activeId)
          this.audio.click()
          return
        }

        if (active && !active.placed) {
          if (this.placeAt(active, local.x, local.y)) {
            this.dragging = active
            this.dragOffset = { x: 0, y: 0 }
          }
        }
      },
      { signal: this.abort.signal },
    )

    this.canvas.addEventListener(
      'pointermove',
      (e) => {
        if (this.phase !== 'place') return
        const local = this.stage.toPlayerLocal(e.clientX, e.clientY)
        if (!local) {
          this.ghost = null
          return
        }
        if (this.dragging) {
          const s = this.propRadius(this.dragging)
          const x = snap(local.x - this.dragOffset.x)
          const y = snap(local.y - this.dragOffset.y)
          const test: Prop = { ...this.dragging, x, y }
          if (canPlace(this.playerProps, test, this.dragging.id)) {
            this.dragging.x = x
            this.dragging.y = y
          }
          return
        }
        const active = this.playerProps.find((p) => p.id === this.activeId)
        if (active && !active.placed) {
          const x = snap(local.x)
          const y = snap(local.y)
          const test: Prop = { ...active, x, y, placed: true }
          this.ghost = { kind: active.kind, x, y, valid: canPlace(this.playerProps, test, active.id), vertical: active.vertical, dir: active.dir }
        }
      },
      { signal: this.abort.signal },
    )

    const endDrag = (e: PointerEvent) => {
      this.dragging = null
      this.canvas.classList.remove('is-dragging')
      if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId)
      if (this.phase === 'place') {
        const active = this.playerProps.find((p) => p.id === this.activeId)
        if (active && active.placed && (active.kind === 'fan' || active.kind === 'exhaust')) this.wheelId = active.id
        this.ui.setConfirm(this.playerProps.filter((p) => !p.placed).length)
      }
    }
    this.canvas.addEventListener('pointerup', endDrag, { signal: this.abort.signal })
    this.canvas.addEventListener('pointercancel', endDrag, { signal: this.abort.signal })
    this.canvas.addEventListener('pointerleave', () => {
      if (!this.dragging) this.ghost = null
    })

    window.addEventListener(
      'keydown',
      (e) => {
        const tag = (e.target as HTMLElement | null)?.tagName
        if (tag && ['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return
        if (this.phase === 'result' && e.key === 'Enter') {
          this.startRound()
          return
        }
        if (this.phase !== 'place') return
        if (e.key === 'Enter') {
          e.preventDefault()
          this.confirm()
          return
        }
        if (e.key === 'Escape') {
          this.activeId = null
          this.wheelId = null
          this.ghost = null
          this.ui.renderSlots(this.playerProps, null)
          return
        }
        if (e.key === 'r' || e.key === 'R') {
          const active = this.playerProps.find((p) => p.id === this.activeId)
          if (!active || !active.placed) return
          if (active.kind === 'fan' || active.kind === 'exhaust') {
            active.dir = (active.dir + 1) % 8
          } else if (active.kind === 'board') {
            const test = { ...active, vertical: !active.vertical }
            if (canPlace(this.playerProps, test, active.id)) active.vertical = !active.vertical
          }
          return
        }
        const nudge: Record<string, [number, number]> = {
          ArrowLeft: [-4, 0],
          ArrowRight: [4, 0],
          ArrowUp: [0, -4],
          ArrowDown: [0, 4],
        }
        const d = nudge[e.key]
        if (d) {
          e.preventDefault()
          const active = this.playerProps.find((p) => p.id === this.activeId)
          if (active && active.placed) {
            const test = { ...active, x: active.x + d[0], y: active.y + d[1] }
            if (canPlace(this.playerProps, test, active.id)) {
              active.x = test.x
              active.y = test.y
            }
          }
        }
      },
      { signal: this.abort.signal },
    )
  }

  private propRadius(p: Prop): number {
    return p.kind === 'board' ? 40 : 20
  }

  private selectSlot(kind: string): void {
    if (this.phase !== 'place') return
    this.audio.init()
    const p = this.playerProps.find((q) => q.kind === kind)
    if (!p) return
    this.activeId = p.id
    this.dragging = null
    if (p.placed) {
      this.wheelId = p.kind === 'fan' || p.kind === 'exhaust' ? p.id : null
      this.ghost = null
      this.ui.setTip(
        p.kind === 'fan'
          ? '风扇已经放好。点轮盘换方向；放无烟区里朝入口吹，可以当风帘。'
          : p.kind === 'exhaust'
            ? '吸风机已经放好。点轮盘换吸口方向；放无烟区里过滤，放门口拦截。'
            : p.kind === 'board'
              ? '挡板已经放好。点它上方的「横 / 竖」切换；竖着贴门封门，竖着塞进无烟区入口也能堵。'
              : '双烟源已经放好。拖到门边，两股烟会一起被吹出去；不能放进无烟区。',
      )
    } else {
      this.wheelId = null
      this.ghost = { kind: p.kind, x: p.x, y: p.y, valid: canPlace(this.playerProps, { ...p, placed: true }, p.id), vertical: p.vertical, dir: p.dir }
      this.ui.setTip(
        p.kind === 'source'
          ? '双烟源是同一件道具，两个喷口一起走，不能放进左边薄荷色的无烟区；贴着门放才容易被吹出去。'
          : p.kind === 'fan'
            ? '风扇朝门吹，烟才出得去；放无烟区里朝入口吹，可以当风帘。'
            : p.kind === 'board'
              ? '竖着贴门是封门；竖着塞进无烟区主入口，是护区。回风缝太窄，挡板塞不进去。'
              : '吸风机放无烟区里是过滤，放门口是接对面的烟。',
      )
    }
    this.ui.renderSlots(this.playerProps, p.id)
    this.audio.click()
  }

  private placeAt(p: Prop, localX: number, localY: number): boolean {
    const test: Prop = { ...p, x: snap(localX), y: snap(localY), placed: true }
    if (!canPlace(this.playerProps, test, p.id)) {
      this.ui.toast('这里放不下：压到柱子、玻璃隔断、别的道具，或烟源放进了无烟区')
      return false
    }
    p.x = test.x
    p.y = test.y
    p.placed = true
    this.activeId = p.id
    this.wheelId = p.kind === 'fan' || p.kind === 'exhaust' ? p.id : null
    this.ghost = null
    this.ui.renderSlots(this.playerProps, p.id)
    this.ui.setConfirm(this.playerProps.filter((q) => !q.placed).length)
    this.audio.click()
    this.ui.setTip(p.kind === 'fan' || p.kind === 'exhaust' ? '放好了，点轮盘选朝向。' : '放好了，可以继续拖，或选下一件。')
    return true
  }

  private confirm(): void {
    if (this.phase !== 'place') return
    const left = this.playerProps.filter((p) => !p.placed).length
    if (left > 0) {
      this.ui.toast(`还有 ${left} 件没放。把双烟源、风扇、挡板、吸风机都摆上再释放。`)
      return
    }
    this.activeId = null
    this.wheelId = null
    this.ghost = null
    this.dragging = null
    this.startRelease()
    this.audio.click()
  }

  private tick = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0, (now - this.lastFrame) / 1000))
    this.lastFrame = now
    this.update(dt)
    this.render(dt)
    this.raf = requestAnimationFrame(this.tick)
  }

  private update(dt: number): void {
    if (this.phase === 'place') return
    if (this.phase === 'release') {
      if (!this.smoke) return
      if (this.releaseT >= TIME.slowmoAt && !this.slowmo) {
        this.slowmo = true
        this.timeScale = TIME.slowmoScale
        this.ui.showSlowmo(true)
        this.audio.tick(true)
      }
      this.simAcc += dt * this.timeScale
      let guard = 0
      while (this.simAcc >= PHYS.dt && this.releaseT < TIME.release && guard < 12) {
        this.releaseT += PHYS.dt
        this.smoke.step()
        this.simAcc -= PHYS.dt
        guard++
      }
      this.ui.setReleaseProgress(this.releaseT / TIME.release)
      this.scoreAcc += dt
      if (this.scoreAcc > 0.12) {
        this.scoreAcc = 0
        this.ui.setScores(this.smoke.score('player'), this.smoke.score('ai'))
      }
      if (this.releaseT >= TIME.release) this.finishRelease()
    }
  }

  private startRelease(): void {
    if (!this.aiPlan) return
    this.phase = 'release'
    this.showAi = true
    this.releaseT = 0
    this.timeScale = 1
    this.simAcc = 0
    this.slowmo = false
    this.scoreAcc = 0
    this.smoke = new Smoke(this.playerProps, this.aiPlan.props, buildSolid(this.playerProps, this.aiPlan.props))
    this.ui.setPhase('release')
    this.ui.setPhaseLabel('释放')
    this.ui.setReleaseProgress(0)
    this.ui.setScores(0, 0)
    this.ui.setTip(`释放中 · AI 就摆在右边（${this.aiPlan.mind}） · 盯住无烟区怎么被灌`)
    this.ui.showSlowmo(false)
  }

  private finishRelease(): void {
    if (this.phase !== 'release' || !this.smoke || !this.aiPlan) return
    const p = this.smoke.score('player')
    const a = this.smoke.score('ai')
    const roomP = this.smoke.roomScore('player')
    const roomA = this.smoke.roomScore('ai')
    const doorP = this.smoke.doorScore('player')
    const doorA = this.smoke.doorScore('ai')
    const peakP = this.smoke.peak.player * 100
    const peakA = this.smoke.peak.ai * 100
    let win = p < a - 0.05
    let tie = Math.abs(p - a) <= 0.05
    let breaker: RoundResult['breaker'] = 'score'
    if (tie) {
      if (Math.abs(peakP - peakA) > 0.05) {
        win = peakP < peakA
        tie = false
        breaker = 'peak'
      } else if (Math.abs(roomP - roomA) > 0.05) {
        win = roomP < roomA
        tie = false
        breaker = 'room'
      } else if (Math.abs(doorP - doorA) > 0.05) {
        win = doorP < doorA
        tie = false
        breaker = 'door'
      } else {
        breaker = 'draw'
      }
    }

    const playerBoard = this.playerProps.find((q) => q.kind === 'board')
    const aiBoard = this.aiPlan.props.find((q) => q.kind === 'board')
    const playerBoardDoor = playerBoard ? boardDoor(playerBoard) : -1
    const aiBoardDoor = aiBoard ? boardDoor(aiBoard) : -1
    const playerBoardZone = playerBoard ? boardZone(playerBoard) : false
    const aiBoardZone = aiBoard ? boardZone(aiBoard) : false
    const chimney = chimneyDoor(this.playerProps)
    const selfSealed = playerBoardDoor >= 0 && chimney.door >= 0 && playerBoardDoor === chimney.door
    const doubleSealed = playerBoardDoor >= 0 && aiBoardDoor >= 0 && playerBoardDoor !== aiBoardDoor

    const result: RoundResult = {
      player: p,
      ai: a,
      playerRoom: roomP,
      aiRoom: roomA,
      win,
      tie,
      loss: !win && !tie,
      margin: tie ? 0 : Math.abs(p - a),
      playerDoor: doorP,
      aiDoor: doorA,
      playerPeak: peakP,
      aiPeak: peakA,
      playerCells: this.smoke.nineCells('player'),
      aiCells: this.smoke.nineCells('ai'),
      filtered: { ...this.smoke.filtered },
      selfSealed,
      playerBoardDoor,
      aiBoardDoor,
      playerBoardZone,
      aiBoardZone,
      doubleSealed,
      playerChimney: chimney.door,
      playerPushing: chimney.pushing,
      breaker,
      aiMind: this.aiPlan.mind,
      aiPersona: this.aiPlan.persona,
      difficulty: this.difficulty,
      mapId: currentMap().id,
      mapName: currentMap().name,
      mapSize: currentMap().room,
    }
    this.result = result
    this.phase = 'result'
    this.history.lastDoor = chimney.door
    this.history.lastBoardDoor = playerBoardDoor
    if (chimney.door >= 0) {
      this.history.doors.push(chimney.door)
      if (this.history.doors.length > 4) this.history.doors.shift()
    }
    this.history.rounds++
    const { next, unlocked } = recordRound(result, this.stats)
    this.stats = next
    saveStats(this.stats)

    this.ui.setScores(p, a)
    this.ui.setReleaseProgress(1)
    this.ui.setPhaseLabel('结算')
    this.ui.setTip(tie ? '完全打平。连无烟区都懒得偏心。' : win ? '你的无烟区更淡。' : '你的无烟区被灌穿了。')
    this.ui.showSlowmo(false)
    this.ui.setPhase('result')
    this.ui.showResult({
      result,
      unlocked,
      stats: this.stats,
      drawMini: (side, canvas) => {
        if (this.smoke) this.stage.drawMini(canvas, side, side === 'player' ? this.playerProps : this.aiPlan?.props ?? [], this.smoke)
      },
    })
    if (tie) this.audio.tie()
    else if (win) this.audio.win()
    else this.audio.lose()
  }

  private skipSlowmo(): void {
    if (this.phase !== 'release' || !this.smoke) return
    this.ui.showSlowmo(false)
    let guard = 0
    while (this.releaseT < TIME.release && guard < 1200) {
      this.releaseT += PHYS.dt
      this.smoke.step()
      guard++
    }
    this.finishRelease()
  }

  private render(dt: number): void {
    const frame: FrameState = {
      phase: this.phase,
      player: this.playerProps,
      ai: this.aiPlan?.props ?? [],
      showAi: this.showAi,
      activeId: this.activeId,
      ghost: this.ghost,
      wheelPropId: this.wheelId,
      smoke: this.smoke,
      releaseT: this.releaseT,
      timeScale: this.timeScale,
      playerScore: this.smoke?.score('player') ?? 0,
      aiScore: this.smoke?.score('ai') ?? 0,
      showScores: this.phase === 'release' || this.phase === 'result',
      reduced: window.innerWidth < 820,
    }
    this.stage.render(frame, dt)
  }

  private cycleDifficulty(start: boolean): void {
    const i = DIFF_ORDER.indexOf(this.difficulty)
    this.setDifficulty(DIFF_ORDER[(i + 1) % DIFF_ORDER.length], false)
    if (start && this.phase === 'result') this.startRound()
    else this.ui.toast(`难度换成「${DIFFICULTY[this.difficulty].name}」，下一局生效`)
  }

  private setDifficulty(d: Difficulty, toast = true): void {
    this.difficulty = d
    localStorage.setItem(STORAGE.diff, d)
    this.ui.setDifficulty(d)
    if (toast) {
      this.ui.toast(`难度：「${DIFFICULTY[d].name}」· ${DIFFICULTY[d].hint}`)
      if (this.phase === 'place' && this.playerProps.every((p) => !p.placed)) {
        // 还没动手，直接按新难度重排 AI
        this.aiPlan = planAi({ difficulty: d, history: this.history, rng: this.rng })
      }
    }
  }

  private toggleSound(): void {
    this.soundOn = !this.soundOn
    localStorage.setItem(STORAGE.sound, this.soundOn ? '1' : '0')
    this.audio.setEnabled(this.soundOn)
    this.ui.setSound(this.soundOn)
    if (this.soundOn) this.audio.click()
  }

  private async share(): Promise<void> {
    if (!this.result) return
    const text = makeShareText(this.result)
    try {
      if (navigator.share) {
        await navigator.share({ title: '无烟区', text })
        return
      }
    } catch {
      /* 用户取消，继续复制 */
    }
    try {
      await navigator.clipboard.writeText(text)
      this.ui.toast('战绩已复制，去粘贴吧')
    } catch {
      this.ui.toast(text, 4200)
    }
  }
}
