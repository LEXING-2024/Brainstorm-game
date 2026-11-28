/**
 * 《高台一放》主控：状态机、物理循环、21局11胜制、结算与成就。
 * 一局 = 双方各放一次；松手零初速，只靠重力。
 */
import { RNG } from '../../core/math'
import { GameAudio } from '../../core/audio'
import { evaluateAchievements, loadStats, recordGame, saveStats, type GaotaiStats } from '../../core/storage'
import { ITEMS } from './items'
import type { ItemDef, ItemId, LaneRender, Phase, RenderState, RunSummary } from './types'
import { PHYSICS, PLACEMENT, PLATE, SCENE, TRACK } from './config'
import { clampPlace, clampPlaceFor, defaultPlace, type PlacePose } from './level3d'
import { buildLaneWorld, type LaneWorld3D } from './physics3d'
import type { RunBody3D } from './types'
import { isSoft } from './soft/body'
import { type AIPlan, planAi } from './ai'
import { applyResult, newSeries, seriesLine, seriesWinner, type SeriesState } from './series'
import { decide } from './outcome'
import { StageRenderer, makeLane } from './renderer'
import { GameUI } from './ui'
import { shareText } from './share'

const SOUND_KEY = 'bnd:gaotai:sound'

export class GaotaiGame {
  private canvas: HTMLCanvasElement
  private renderer: StageRenderer
  private ui: GameUI
  private audio = new GameAudio()
  private rng = new RNG(20261127)

  private phase: Phase = 'select'
  private selected: ItemDef | null = null
  private dragAxis: 'x' | 'z' | null = null
  private axisBase = { x: 0, z: 0 }
  private place: PlacePose = defaultPlace()
  private doorT = 0
  private aiPlan: AIPlan | null = null
  private series: SeriesState = newSeries()
  /** 21 件共用物品池：放一件少一件，剩不到两件就重摆一桌 */
  private used: Set<ItemId> = new Set()
  /** AI 自己用掉的：它的好马也不能无限复用，田忌才成立 */
  private aiUsed: Set<ItemId> = new Set()
  private matchOver = false
  private matchWinner: 'player' | 'ai' | null = null
  private lastResult: 'win' | 'loss' | 'tie' = 'tie'
  private lastMargin = 0

  private lanes: [LaneRender, LaneRender] = [makeLane(), makeLane()]
  private worlds: [LaneWorld3D | null, LaneWorld3D | null] = [null, null]
  private bodies: [RunBody3D | null, RunBody3D | null] = [null, null]
  private summaries: [RunSummary | null, RunSummary | null] = [null, null]

  private armTimer = 0
  private raceTime = 0
  private acc = 0
  private timeScale = 1
  private slowmoTimer = 0
  private slowmoCooldown = 0
  private restTimers: [number, number] = [0, 0]
  private lastGroundX: [number, number] = [0, 0]
  private topSpeed: [number, number] = [0, 0]
  private finished: [boolean, boolean] = [false, false]
  private trailTimer = 0
  private dragging = false

  private stats: GaotaiStats
  private soundOn = true
  private lastFrame = performance.now()
  private raf = 0
  private resizeObserver: ResizeObserver | null = null
  private abort = new AbortController()

  constructor(root: HTMLElement, canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.renderer = new StageRenderer(canvas)
    this.stats = loadStats()
    this.soundOn = localStorage.getItem(SOUND_KEY) !== '0'
    this.audio.setEnabled(this.soundOn)

    this.ui = new GameUI(root, {
      onSelect: (id) => this.selectItem(id),
      onStart: () => this.startRound(),
      onBackToSelect: () => this.backToSelect(),
      onAgain: () => this.again(),
      onShare: () => this.share(),
      onToggleSound: () => this.toggleSound(),
      onNudge: (ds) => this.nudge(ds),
      onNudgeZ: (dz) => this.nudgeZ(dz),
      onRotate: (axis, deg) => this.setRotate(axis, deg),
      onOpenHelp: () => {
        this.audio.init()
        this.ui.openHelp(this.stats)
      },
      onCloseHelp: () => this.ui.closeHelp(),
      onSkip: () => this.endSlowmo(),
      onRandom: () => this.randomItem(),
    })

    this.ui.setPhase('select')
    this.ui.setSelection(null)
    this.ui.setMatchesHidden(true)
    this.ui.setSeries(seriesLine(this.series))
    this.ui.setSound(this.soundOn)
    this.ui.setTip('先选一件生活物品 · 放上去不用推，重力说了算（放一件少一件）')
    this.ui.setOpponentHand([], ITEMS)
    this.lanes[0].hidden = true

    this.bindInput()
    const ro = new ResizeObserver(() => this.renderer.resize())
    ro.observe(canvas)
    this.resizeObserver = ro
    this.raf = requestAnimationFrame(this.tick)
    if (import.meta.env.DEV) {
      ;(window as unknown as Record<string, unknown>).__gaotai = this
    }
  }

  destroy(): void {
    cancelAnimationFrame(this.raf)
    this.resizeObserver?.disconnect()
    this.resizeObserver = null
    this.abort.abort()
    this.audio.stopRolling()
  }

  private bindInput(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      this.audio.init()
      if (this.phase !== 'place' || !this.selected) return
      const axis = this.renderer.axisHit(e.clientX, e.clientY)
      if (axis) {
        this.dragAxis = axis
        this.axisBase = { x: this.place.x, z: this.place.z }
        this.renderer.beginAxisDrag(axis, e.clientX, e.clientY)
        this.canvas.setPointerCapture(e.pointerId)
        this.canvas.classList.add('is-dragging')
        return
      }
      if (this.renderer.hitLane(e.clientX, e.clientY) !== 1) return
      this.dragging = true
      this.dragTo(e.clientX, e.clientY)
      this.canvas.setPointerCapture(e.pointerId)
      this.canvas.classList.add('is-dragging')
    }, { signal: this.abort.signal })

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.phase !== 'place') return
      if (this.dragAxis) {
        this.dragAxisTo(this.dragAxis, e.clientX, e.clientY)
        return
      }
      if (!this.dragging) return
      this.dragTo(e.clientX, e.clientY)
    }, { signal: this.abort.signal })

    const release = (e: PointerEvent) => {
      this.dragAxis = null
      if (!this.dragging) return
      this.dragging = false
      this.canvas.classList.remove('is-dragging')
      if (this.canvas.hasPointerCapture(e.pointerId)) this.canvas.releasePointerCapture(e.pointerId)
    }
    this.canvas.addEventListener('pointerup', release, { signal: this.abort.signal })
    this.canvas.addEventListener('pointercancel', release, { signal: this.abort.signal })

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        if (this.phase !== 'place') return
        if (this.renderer.hitLane(e.clientX, e.clientY) !== 1) return
        e.preventDefault()
        this.setRotate('yaw', this.place.yawDeg + e.deltaY * 0.25)
      },
      { passive: false, signal: this.abort.signal },
    )

    window.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (this.phase === 'place') {
        // 方向键跟画面走：左右 = 横向（z），上下 = 沿赛道（x，往上是往里）
        if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
          this.nudgeZ(e.shiftKey ? -0.12 : -0.04)
          e.preventDefault()
        } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
          this.nudgeZ(e.shiftKey ? 0.12 : 0.04)
          e.preventDefault()
        } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
          this.nudge(e.shiftKey ? 0.12 : 0.04)
          e.preventDefault()
        } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
          this.nudge(e.shiftKey ? -0.12 : -0.04)
          e.preventDefault()
        } else if (e.key === 'q' || e.key === 'Q') {
          this.setRotate('yaw', this.place.yawDeg - 5)
          e.preventDefault()
        } else if (e.key === 'e' || e.key === 'E') {
          this.setRotate('yaw', this.place.yawDeg + 5)
          e.preventDefault()
        } else if (e.key === 't' || e.key === 'T') {
          this.setRotate('pitch', this.place.pitchDeg - 5)
          e.preventDefault()
        } else if (e.key === 'g' || e.key === 'G') {
          this.setRotate('pitch', this.place.pitchDeg + 5)
          e.preventDefault()
        } else if (e.key === 'z' || e.key === 'Z') {
          this.setRotate('roll', this.place.rollDeg - 5)
          e.preventDefault()
        } else if (e.key === 'c' || e.key === 'C') {
          this.setRotate('roll', this.place.rollDeg + 5)
          e.preventDefault()
        } else if (e.key === ' ') {
          this.startRound()
          e.preventDefault()
        }
      } else if (e.key === ' ' && this.slowmoTimer > 0) {
        this.endSlowmo()
        e.preventDefault()
      }
    }, { signal: this.abort.signal })
  }

  /** 拖两根轴：X 沿赛道 / Z 横向（都以按下瞬间为基准，避免漂移） */
  private dragAxisTo(axis: 'x' | 'z', clientX: number, clientY: number): void {
    const d = this.renderer.axisDrag(axis, clientX, clientY)
    if (axis === 'x') {
      this.place = { ...this.place, x: clampPlace(this.axisBase.x + d, this.place.z).x }
    } else {
      this.place = { ...this.place, z: clampPlace(this.place.x, this.axisBase.z + d).z }
    }
    this.syncGhost()
  }

  /** 摆位收口：宽件贴边时整体要收进滑道内宽，别一出生就嵌进挡墙（转动后宽度会变，也要重算） */
  private fitPlace(): void {
    if (!this.selected) return
    const p = clampPlaceFor(this.selected, this.place)
    this.place.x = p.x
    this.place.z = p.z
  }

  private pushPlace(): void {
    this.fitPlace()
    this.ui.setPlacement(this.place.x, this.place.z, this.place.yawDeg, this.place.pitchDeg, this.place.rollDeg)
  }

  private dragTo(clientX: number, clientY: number): void {
    const world = this.renderer.screenToWorld(1, clientX, clientY)
    const p = clampPlace(world.x, world.z)
    this.place = { ...this.place, x: p.x, z: p.z }
    this.syncGhost()
  }

  private selectItem(id: ItemId): void {
    if (this.phase !== 'select' || this.used.has(id)) return
    const item = ITEMS.find((x) => x.id === id)
    if (!item) return
    this.selected = item
    this.place = defaultPlace()
    this.audio.init()
    this.audio.click()
    this.ui.setSelection(item)
    this.ui.setUsed(this.used)
    this.pushPlace()
    this.setPhase('place')
    this.ui.setMatchesHidden(true)
    // 手机上没有键盘，提示别写快捷键
    const coarse = window.matchMedia('(pointer: coarse)').matches
    const narrow = window.innerWidth < 620
    this.ui.setTip(
      coarse || narrow
        ? '拖台面摆位 · ◀▶ 左右 · ▲▼ 前后 · 三个滑块转角度'
        : '拖台面摆位 · ←→ 左右 ↑↓ 前后 · Q E 朝向 · T G 俯仰 · Z C 翻滚 · 空格松手',
    )
    this.syncGhost()
    // 你的摆位对 AI 不可见，AI 的也不给你看：进摆放时远道台面是空的，
    // 它按「你已经露过的牌」去猜、去出件，两边都到开赛才揭晓。
    this.aiPlan = null
    this.ui.setAiMind(null, null)
    this.lanes[0].hidden = true
    this.lanes[0].ghost = null
  }

  private randomItem(): void {
    if (this.phase !== 'select') return
    this.audio.init()
    this.selectItem(this.rng.pick(ITEMS).id)
  }

  private backToSelect(): void {
    if (this.phase === 'race' || this.phase === 'arm') return
    this.audio.click()
    this.cleanupRound()
    this.selected = null
    this.aiPlan = null
    this.series = newSeries()
    this.matchOver = false
    this.matchWinner = null
    this.used.clear()
    this.aiUsed.clear()
    this.ui.setUsed(this.used)
    this.ui.setOpponentHand([], ITEMS)
    this.ui.setSeries(seriesLine(this.series))
    this.ui.setSelection(null)
    this.setPhase('select')
    this.ui.setMatchesHidden(true)
    this.ui.setTip('先选一件生活物品 · 放上去不用推，重力说了算（放一件少一件）')
    this.lanes[0].ghost = null
    this.lanes[1].ghost = null
    this.lanes[0].hidden = true
  }

  private setRotate(axis: 'yaw' | 'pitch' | 'roll', deg: number): void {
    if (this.phase !== 'place') return
    const lim = PLACEMENT.maxTilt
    if (axis === 'yaw') {
      this.place = { ...this.place, yawDeg: Math.round(Math.min(PLACEMENT.maxYaw, Math.max(0, deg))) }
    } else if (axis === 'pitch') {
      this.place = { ...this.place, pitchDeg: Math.round(Math.min(lim, Math.max(-lim, deg))) }
    } else {
      this.place = { ...this.place, rollDeg: Math.round(Math.min(lim, Math.max(-lim, deg))) }
    }
    this.pushPlace()
    this.syncGhost()
  }

  private nudge(ds: number): void {
    if (this.phase !== 'place') return
    const p = clampPlace(this.place.x + ds, this.place.z)
    this.place = { ...this.place, x: p.x }
    this.pushPlace()
    this.syncGhost()
  }

  private nudgeZ(dz: number): void {
    if (this.phase !== 'place') return
    const p = clampPlace(this.place.x, this.place.z + dz)
    this.place = { ...this.place, z: p.z }
    this.pushPlace()
    this.syncGhost()
  }

  private syncGhost(): void {
    if (this.phase !== 'place' || !this.selected) return
    this.fitPlace()
    this.lanes[1].ghost = {
      item: this.selected,
      x: this.place.x,
      z: this.place.z,
      yawDeg: this.place.yawDeg,
      pitchDeg: this.place.pitchDeg,
      rollDeg: this.place.rollDeg,
    }
    this.pushPlace()
  }

  private setPhase(phase: Phase): void {
    this.phase = phase
    this.ui.setPhase(phase)
  }

  private startRound(): void {
    if (this.phase !== 'place' || !this.selected) return
    this.audio.init()
    this.audio.click()
    this.cleanupRound()
    this.used.add(this.selected.id)
    // 两边都是盲摆：直到这一刻才各自揭晓对方出了什么
    this.aiPlan = planAi(new RNG(Date.now() + Math.floor(Math.random() * 1e6)), [...this.aiUsed], {
      playerUsed: [...this.used].filter((x) => x !== this.selected?.id),
      aiWins: this.series.ai,
      playerWins: this.series.player,
      target: this.series.target,
    })
    this.aiUsed.add(this.aiPlan.item.id)
    this.ui.setOpponentHand(
      ITEMS.filter((i) => this.aiUsed.has(i.id)),
      ITEMS.filter((i) => !this.aiUsed.has(i.id)),
    )
    this.ui.setAiMind(null, null)
    this.ui.setMatchesHidden(false)
    this.ui.setSeries(seriesLine(this.series))
    this.ui.updateScore(
      { distance: 0, bounces: 0, speed: 0, out: false, item: this.aiPlan.item.name },
      { distance: 0, bounces: 0, speed: 0, out: false, item: this.selected.name },
    )

    this.buildWorlds()
    this.armTimer = 0.9
    this.doorT = 0
    this.raceTime = 0
    this.acc = 0
    this.timeScale = 1
    this.slowmoTimer = 0
    this.slowmoCooldown = 0
    this.restTimers = [0, 0]
    this.finished = [false, false]
    this.topSpeed = [0, 0]
    this.summaries = [null, null]
    for (const lane of this.lanes) {
      lane.bounces = 0
      lane.out = false
      lane.distance = 0
      lane.trail.length = 0
      lane.effects.clear()
      lane.ghost = null
    }
    this.lastGroundX = [0, 0]

    this.setPhase('arm')
    this.ui.setCountdown('预备')
    this.ui.setTip('')
    this.audio.tick()
  }

  private buildWorlds(): void {
    if (!this.selected || !this.aiPlan) return
    const setups = [
      { item: this.aiPlan.item, x: this.aiPlan.x, z: this.aiPlan.z, yaw: this.aiPlan.yawDeg, pitch: 0, roll: 0 },
      { item: this.selected, x: this.place.x, z: this.place.z, yaw: this.place.yawDeg, pitch: this.place.pitchDeg, roll: this.place.rollDeg },
    ]
    for (let i = 0; i < 2; i++) {
      const laneIndex = i as 0 | 1
      const world = buildLaneWorld(laneIndex)
      world.onImpact = (impact) => this.onImpact(laneIndex, impact)
      const setup = setups[i]
      const body = isSoft(setup.item)
        ? world.spawnSoft(setup.item, setup.x, setup.z, setup.yaw, setup.pitch, setup.roll)
        : world.spawn(setup.item, setup.x, setup.z, setup.yaw, setup.pitch, setup.roll)
      this.worlds[i] = world
      this.bodies[i] = body
      const lane = this.lanes[i]
      lane.world = world
      lane.body = body
      lane.item = setup.item
      lane.hidden = i === 0
      lane.speed = 0
    }
    this.ui.updateScore(
      { distance: 0, bounces: 0, speed: 0, out: false, item: '？？' },
      { distance: 0, bounces: 0, speed: 0, out: false, item: this.selected.name },
    )
  }

  private beginRace(): void {
    this.setPhase('race')
    this.lanes[0].hidden = false
    this.ui.setCountdown('放！')
    window.setTimeout(() => {
      if (this.phase === 'race') this.ui.setCountdown(null)
    }, 360)
    // 台板瞬间打开：物理上直接移走翻板，视觉上 0.12 s 翻开
    for (const world of this.worlds) world?.openDoor()
    for (const body of this.bodies) body?.wake()
    for (const lane of this.lanes) lane.trail.length = 0
    this.audio.startRolling()
  }

  private onImpact(index: 0 | 1, impact: { speed: number; point: { x: number; y: number }; material: string; tag: string }): void {
    const lane = this.lanes[index]
    if (impact.tag === 'curve' || impact.tag === 'ground' || impact.tag === 'bump' || impact.tag === 'mat') lane.bounces += 1
    if (impact.speed > 1.2) {
      lane.effects.spawnImpact(impact.point.x, impact.point.y, impact.speed, impact.material)
      this.renderer.shakeLane(index, Math.min(7, impact.speed * 0.8))
      this.audio.impact(impact.material, impact.speed)
      if (impact.speed > 3.2) this.audio.bounce(impact.speed)
      if (impact.speed > 5 && this.slowmoCooldown <= 0 && this.phase === 'race') this.triggerSlowmo()
    }
  }

  private triggerSlowmo(): void {
    this.timeScale = 0.22
    this.slowmoTimer = 0.55
    this.slowmoCooldown = 2.4
    this.ui.setSlowmo(true)
  }

  private endSlowmo(): void {
    if (this.slowmoTimer <= 0) return
    this.slowmoTimer = 0
    this.timeScale = 1
    this.ui.setSlowmo(false)
  }

  private tick = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000))
    this.lastFrame = now
    if (this.phase === 'arm') {
      this.armTimer -= dt
      if (this.armTimer <= 0) this.beginRace()
    } else if (this.phase === 'race') {
      this.doorT = Math.min(1, this.doorT + dt / PLATE.openSeconds)
      this.updateRace(dt)
    }
    this.updateVisuals(dt)
    this.renderer.render(this.renderState(), dt)
    this.pushScore()
    requestAnimationFrame(this.tick)
  }

  private updateRace(dt: number): void {
    if (this.slowmoTimer > 0) {
      this.slowmoTimer -= dt
      if (this.slowmoTimer <= 0) {
        this.timeScale = 1
        this.ui.setSlowmo(false)
      }
    }
    this.slowmoCooldown = Math.max(0, this.slowmoCooldown - dt)
    this.acc += dt * this.timeScale
    let steps = 0
    while (this.acc >= PHYSICS.fixedDt && steps < 10) {
      this.stepWorlds()
      this.acc -= PHYSICS.fixedDt
      steps += 1
      this.raceTime += PHYSICS.fixedDt
    }
    if (this.raceTime > PHYSICS.maxRoundSeconds) this.finished = [true, true]
    if (this.finished[0] && this.finished[1]) this.finishRound()
  }

  private stepWorlds(): void {
    for (let i = 0; i < 2; i++) {
      const world = this.worlds[i]
      const body = this.bodies[i]
      if (!world || !body || this.finished[i]) continue
      world.step(PHYSICS.fixedDt)
      const lane = this.lanes[i]
      // 距离取最远处：撞到尽头挡板弹回来，不扣分
      lane.distance = Math.max(lane.distance, Math.max(0, body.position.x))
      lane.speed = body.speed()
      this.topSpeed[i] = Math.max(this.topSpeed[i], lane.speed)
      if (body.contactCount > 0 && body.position.x >= 0) this.lastGroundX[i] = body.position.x
      if (body.position.y < TRACK.outY || body.position.x > TRACK.end + 0.6) {
        lane.out = true
        this.finished[i] = true
        continue
      }
      const slow = lane.speed < 0.22 && body.spin < 1.2
      if (slow) this.restTimers[i] += PHYSICS.fixedDt
      else this.restTimers[i] = 0
      if (body.sleeping || this.restTimers[i] > 0.9) this.finished[i] = true
    }

    this.trailTimer += PHYSICS.fixedDt
    if (this.trailTimer > 0.045) {
      this.trailTimer = 0
      for (let i = 0; i < 2; i++) {
        const body = this.bodies[i]
        if (!body) continue
        const trail = this.lanes[i].trail
        const last = trail[trail.length - 1]
        if (!last || Math.hypot(body.position.x - last.x, body.position.y - last.y) > 0.03) {
          trail.push({ x: body.position.x, y: body.position.y, z: body.position.z - SCENE.laneZ[i] })
          if (trail.length > 150) trail.shift()
        }
      }
    }
  }

  private finishRound(): void {
    const p = this.summariesFor(1)
    const a = this.summariesFor(0)
    if (!p || !a) return
    this.endSlowmo()
    this.audio.stopRolling()

    const outcome = decide(p, a, this.rng)
    this.lastResult = outcome.result
    this.lastMargin = outcome.margin
    const playedRound = this.series.round
    this.series = applyResult(this.series, outcome.result)
    this.matchWinner = seriesWinner(this.series)
    // 10-10 打满 21 局还没分出胜负：整场平局，不再补牌。
    const exhausted = this.series.player === 10 && this.series.ai === 10 && this.used.size >= ITEMS.length
    this.matchOver = this.matchWinner !== null || exhausted

    const prev = this.stats
    let next = recordGame({ result: outcome.result, distance: p.distance }, prev)
    const achievements = evaluateAchievements(
      {
        win: outcome.result === 'win',
        tie: outcome.result === 'tie',
        distance: p.distance,
        aiDistance: a.distance,
        margin: outcome.margin,
        bounces: p.bounces,
        playerItem: p.item.id,
        aiItem: a.item.id,
        playerOut: p.out,
        aiOut: a.out,
      },
      prev,
      next.streak,
    )
    next = { ...next, achievements }
    this.stats = next
    saveStats(next)
    const newAchievements = achievements.filter((id) => !prev.achievements.includes(id))

    this.summaries = [a, p]
    this.setPhase('result')
    this.ui.setMatchesHidden(false)
    this.ui.setSlowmo(false)
    this.ui.setCountdown(null)
    this.ui.setSeries(seriesLine(this.series))
    this.ui.updateScore(
      { distance: a.distance, bounces: a.bounces, speed: a.topSpeed, out: a.out, item: a.item.name },
      { distance: p.distance, bounces: p.bounces, speed: p.topSpeed, out: p.out, item: p.item.name },
    )
    this.ui.showResult({
      result: outcome.result,
      margin: outcome.margin,
      player: p,
      ai: a,
      commentary: outcome.commentary,
      newAchievements,
      series: { ...this.series, round: playedRound },
      matchOver: this.matchOver,
      matchWinner: this.matchWinner,
    })
    // 揭晓：这局它到底出的哪匹马、当时在想什么
    if (this.aiPlan) this.ui.setAiMind(this.aiPlan.item.name, this.aiPlan.thought)

    if (outcome.result === 'win') {
      this.audio.win()
      this.lanes[1].effects.spawnConfetti(p.distance > 0 ? p.distance : 1, 1.2)
    } else if (outcome.result === 'loss') {
      this.audio.lose()
    } else {
      this.audio.tie()
    }
  }

  private summariesFor(index: 0 | 1): RunSummary | null {
    const lane = this.lanes[index]
    const body = this.bodies[index]
    const item = lane.item
    if (!item || !body) return null
    const dist = lane.out
      ? Math.max(0, Math.min(this.lastGroundX[index], TRACK.end))
      : Math.max(0, body.position.x)
    return {
      item,
      distance: dist,
      bounces: lane.bounces,
      out: lane.out,
      time: this.raceTime,
      topSpeed: this.topSpeed[index],
    }
  }

  private again(): void {
    if (this.phase !== 'result') return
    this.audio.click()
    if (this.matchOver) {
      this.series = newSeries()
      this.matchOver = false
      this.matchWinner = null
      this.ui.setSeries(seriesLine(this.series))
      this.backToSelect()
      return
    }
    this.cleanupRound()
    // 21 件正好对应最多 21 局。10-10 时只剩最后一件，不补牌，
    // 让第 21 局由最后一张牌决定；其余比分仍按「剩不到 2 件补满」。
    const lastCard = this.series.player === 10 && this.series.ai === 10
    if (!lastCard && ITEMS.length - this.used.size < 2) {
      this.used.clear()
      this.aiUsed.clear()
    }
    this.ui.setUsed(this.used)
    this.ui.setOpponentHand(
      ITEMS.filter((i) => this.aiUsed.has(i.id)),
      ITEMS.filter((i) => !this.aiUsed.has(i.id)),
    )
    this.selected = null
    this.aiPlan = null
    this.setPhase('select')
    this.ui.setSelection(null)
    this.ui.setMatchesHidden(true)
    this.ui.setTip('下一局：再选一件 · 两边盲摆，开赛才揭晓')
    this.lanes[0].ghost = null
    this.lanes[1].ghost = null
    this.lanes[0].hidden = true
    this.ui.setSeries(seriesLine(this.series))
  }

  private cleanupRound(): void {
    for (const world of this.worlds) world?.dispose()
    this.worlds = [null, null]
    this.bodies = [null, null]
    this.summaries = [null, null]
    for (const lane of this.lanes) {
      lane.world = null
      lane.body = null
      lane.item = null
      lane.distance = 0
      lane.speed = 0
      lane.bounces = 0
      lane.out = false
      lane.trail.length = 0
      lane.effects.clear()
      lane.ghost = null
      lane.hidden = false
    }
    this.timeScale = 1
    this.slowmoTimer = 0
    this.doorT = 0
    this.ui.setSlowmo(false)
    this.ui.setCountdown(null)
    this.audio.stopRolling()
  }

  private updateVisuals(dt: number): void {
    this.lanes[0].effects.update(dt)
    this.lanes[1].effects.update(dt)
    if (this.phase === 'place' && this.selected) {
      this.lanes[1].ghost = {
        item: this.selected,
        x: this.place.x,
        z: this.place.z,
        yawDeg: this.place.yawDeg,
        pitchDeg: this.place.pitchDeg,
        rollDeg: this.place.rollDeg,
      }
    } else if (this.phase !== 'race' && this.phase !== 'arm') {
      this.lanes[1].ghost = null
    }
  }

  private renderState(): RenderState {
    return {
      phase: this.phase,
      ai: this.lanes[0],
      player: this.lanes[1],
      time: performance.now() / 1000,
      door: this.doorT,
    }
  }

  private pushScore(): void {
    if (this.phase === 'result') return
    const aiItem = this.lanes[0].item?.name ?? this.aiPlan?.item.name ?? '？？'
    this.ui.updateScore(
      {
        distance: this.lanes[0].distance,
        bounces: this.lanes[0].bounces,
        speed: this.lanes[0].speed,
        out: this.lanes[0].out,
        item: aiItem,
      },
      {
        distance: this.lanes[1].distance,
        bounces: this.lanes[1].bounces,
        speed: this.lanes[1].speed,
        out: this.lanes[1].out,
        item: this.selected?.name ?? '—',
      },
    )
  }

  private toggleSound(): void {
    this.soundOn = !this.soundOn
    this.audio.setEnabled(this.soundOn)
    this.ui.setSound(this.soundOn)
    localStorage.setItem(SOUND_KEY, this.soundOn ? '1' : '0')
    if (this.soundOn) {
      this.audio.init()
      this.audio.click()
    }
  }

  private share(): void {
    const p = this.summaries[1]
    const a = this.summaries[0]
    if (!p || !a) return
    const result = this.lastResult === 'win' ? '赢了' : this.lastResult === 'loss' ? '输了' : '平了'
    const text =
      `我在《脑洞大开小游戏 · 高台一放》用${p.item.name}滑了 ${p.distance.toFixed(2)} 米，` +
      `AI 用${a.item.name}滑了 ${a.distance.toFixed(2)} 米，这一局${result}；当前 ${this.series.player}:${this.series.ai}。`
    shareText(
      text,
      () => this.ui.toast('战绩已复制'),
      () => this.ui.toast('复制失败，请手动截图'),
    )
  }
}
