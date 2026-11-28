/** 对外只暴露 3D 舞台与赛道数据结构，旧的 2D render/* 已不再参与渲染。 */
export { StageRenderer } from './three/stage3d'
import { ParticleField } from './effects'
import type { LaneRender } from './types'

export function makeLane(): LaneRender {
  return {
    world: null,
    body: null,
    item: null,
    distance: 0,
    speed: 0,
    bounces: 0,
    out: false,
    trail: [],
    effects: new ParticleField(),
    ghost: null,
    hidden: false,
  }
}
