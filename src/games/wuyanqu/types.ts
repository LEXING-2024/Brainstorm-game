import type { Difficulty, PersonaId, PropKind } from './config'

export type Side = 'player' | 'ai'

export type Phase = 'place' | 'release' | 'result'

export interface Prop {
  id: string
  kind: PropKind
  /** 房间本地坐标，0～ROOM；x 从背墙指向隔墙 */
  x: number
  y: number
  /** 0～7，见 config.DIRS */
  dir: number
  /** 挡板是否竖放 */
  vertical: boolean
  placed: boolean
  /** 烟源喷口数：玩家合并成一件「双烟源」，AI 仍是两个单喷口 */
  power?: number
}

export interface AiPlan {
  persona: PersonaId
  doorBet: 0 | 1
  props: Prop[]
  mind: string
}

export interface RoundResult {
  player: number
  ai: number
  /** 全屋平均烟量，平局用 */
  playerRoom: number
  aiRoom: number
  win: boolean
  tie: boolean
  loss: boolean
  margin: number
  /** 玩家门洞区平均浓度 ×100 */
  playerDoor: number
  aiDoor: number
  /** 无烟区末段峰值 ×100 */
  playerPeak: number
  aiPeak: number
  /** 玩家 9 格浓度，0～4（行优先） */
  playerCells: number[]
  aiCells: number[]
  /** 被吸风机滤掉的烟（浓度·格·秒） */
  filtered: { player: number; ai: number }
  /** 玩家挡板是否封住自己主烟囱 */
  selfSealed: boolean
  /** 玩家挡板是否在任一门上 */
  playerBoardDoor: number
  aiBoardDoor: number
  /** 玩家 / AI 挡板是否堵在无烟区主入口 */
  playerBoardZone: boolean
  aiBoardZone: boolean
  /** 双方挡板都贴门 */
  doubleSealed: boolean
  /** 玩家主烟囱门（0/1，-1 无） */
  playerChimney: number
  /** 玩家是否把烟主要推进某个门 */
  playerPushing: boolean
  /** 胜负靠什么判的 */
  breaker: 'score' | 'peak' | 'room' | 'door' | 'draw'
  /** AI 这局的心里话（由它的布置与历史生成） */
  aiMind: string
  aiPersona: PersonaId
  difficulty: Difficulty
  mapId: string
  mapName: string
  mapSize: number
}

export interface FrameState {
  phase: Phase
  player: Prop[]
  ai: Prop[]
  showAi: boolean
  activeId: string | null
  ghost: { kind: PropKind; x: number; y: number; valid: boolean; vertical: boolean; dir: number } | null
  wheelPropId: string | null
  smoke: SmokeView | null
  releaseT: number
  timeScale: number
  playerScore: number
  aiScore: number
  showScores: boolean
  reduced: boolean
}

/** 渲染只需要看的烟场切片 */
export interface SmokeView {
  c: Float32Array
  u: Float32Array
  v: Float32Array
  solid: Uint8Array
  at(side: Side, localX: number, localY: number): number
}
