/**
 * 《高台一放》数值配置。改手感只动这里，再跑 npm run sim3d。
 * 剖面：**水平台板** → **竖直滑道**（平台与弯道之间的垂直连接）→ **弯道**（拐成水平）→ **长直道**。
 * 松手后台板瞬间对开，物品自由落体，贴着竖直滑道砸进弯道，再在直道上滑远。
 */
import type { ItemId } from './types'

/** 水平台板（两块对开的翻板） */
export const PLATE = {
  /** 台面 x 范围（世界坐标，0 = 落点中线） */
  x0: -0.55,
  x1: 0.55,
  /** 台面高度 */
  y: 5.0,
  /** z 方向宽度（等于赛道宽） */
  width: 2.1,
  thickness: 0.1,
  /** 翻板打开用时（秒）：瞬间打开 */
  openSeconds: 0.12,
}

/**
 * 滑道剖面：台板底面先竖直往下 `shaftY` 这一段（纯垂直的「连接轨」），
 * 再接一段**曲率连续**的弯（起止两端曲率都是 0，所以跟竖直段、跟直道都是平滑相切，不会有一个折点），
 * 拐成水平后出口接直道。
 */
export const CURVE = {
  /** 顶端 x：正好是台板后缘（近端）—— 板上任何落点都落在滑道上，靠里摆的会贴着竖直段滑下去 */
  x0: PLATE.x0,
  /** 顶端 y：台板底面 */
  y0: PLATE.y - PLATE.thickness,
  /** 竖直段底端：y0 → shaftY 是纯垂直的一段（弯从这里开始） */
  shaftY: 3.5,
  /** 弯道出口 x（从这里开始水平） */
  x1: 4.7,
  /** 采样段数（物理与渲染共用同一组点） */
  samples: 150,
  /** 侧墙高度（= 渲染里那圈挡边的高度，跟直道护栏同高） */
  wall: 0.16,
}

/** 直道 */
export const TRACK = {
  from: CURVE.x1,
  end: 15.4,
  /** 地面起点（台子下面也铺，给塔腿站） */
  back: -1.35,
  outY: -1.9,
}


export const MATERIALS = {
  /** 地面：橡胶跑道 / 抛光台板混合，按干橡胶-木的中间值取 */
  earth: { friction: 0.55, restitution: 0.25, rollRes: 0.025 },
  /** 弯道与台板：上蜡木滑道 */
  wood: { friction: 0.25, restitution: 0.2, rollRes: 0.012 },
  stone: { friction: 0.55, restitution: 0.6, rollRes: 0.008 },
  foam: { friction: 0.8, restitution: 0.03, rollRes: 0.08 },
}

export const PHYSICS = {
  fixedDt: 1 / 120,
  gravity: 9.8,
  maxRoundSeconds: 16,
}

/** 台面上的放置范围：任意摆，只要在板子里 */
export const PLACEMENT = {
  /** 离板边的最小内缩 */
  inset: 0.05,
  defaultX: 0,
  defaultZ: 0,
  /** 绕竖轴转多少（0–360 归一化） */
  maxYaw: 720,
  /** 俯仰 / 翻滚的上下限（度） */
  maxTilt: 89,
  /** 离台面的间隙 */
  clearance: 0.006,
}

export const SERIES = {
  /** 21局11胜赢下整场 */
  target: 11,
}

/** 3D 场景：两条赛道沿 Z 排开，靠近镜头的是玩家 */
export const SCENE = {
  laneZ: [-2.3, 2.3] as [number, number],
  laneWidth: 2.4,
}

export const VIEW = {
  bottom: -0.85,
  height: 3.05,
}

export const AI = {
  /**
   * AI 心里那本「通识」账：只凭形状、材质、是不是个会滚的玩意儿来估强弱，
   * **没有任何实测距离数字**（它没跑过 sim3d）。0.9 = 一看就知道能滚很远，0.3 = 一看就知道滚不动。
   * 值故意做得粗，别跟九档表对齐。
   */
  instinct: {
    wheel: 0.92,
    ball: 0.9,
    football: 0.86,
    watermelon: 0.84,
    roll: 0.66,
    bottle: 0.6,
    can: 0.55,
    boomerang: 0.52,
    dice: 0.5,
    mug: 0.46,
    box: 0.44,
    book: 0.42,
    mouse: 0.4,
    banana: 0.38,
    thermos: 0.36,
    slipper: 0.34,
    potato: 0.33,
    bread: 0.32,
    corn: 0.3,
    remote: 0.28,
    spring: 0.68,
  } as Record<ItemId, number>,
  /** 常识也会看走眼：会飞的回旋镖被高估，圆溜的玉米被高估，遥控器被低估 */
  misread: {
    boomerang: 0.18,
    corn: 0.1,
    remote: -0.06,
    spring: 0.08,
  } as Partial<Record<ItemId, number>>,
  /** 每局临时估分的误差：同一件东西，它也拿不准到底多能滚 */
  beliefNoise: 0.11,
  /** 落点手感：没有「最优列」，凭感觉摆在台面中段，偶尔伸手贴边试手气 */
  place: {
    noise: 0.17,
    edgeChance: 0.25,
    edgeX: 0.34,
  },
  /** 朝向：只按常识摆（瓶子横躺），其余随手歪一点，偶尔歪得明显 */
  yawNoiseDeg: 14,
  yawWideChance: 0.18,
  zNoise: 0.12,
  whimsyChance: 0.2,
}
export const COPIES = {
  win: ['这一放，牛顿都点头。', '重力今天站你这边。', '台子一开，脸面还长。'],
  lose: ['AI 掉得挺直，你拐进了自尊心。', '它比你多滚了那么一点点。', '别灰心，物理不记仇。'],
  tie: ['一模一样，连物理都懒得区分你们。', '平局，建议再放一次。'],
  zero: ['它选择了原地不动，很有原则。', '零点几米，稳稳的幸福。'],
  out: ['它冲出了赛道，去追求自由了。', '出界，物理替你做了决定。'],
}
