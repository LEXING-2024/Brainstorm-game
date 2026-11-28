/**
 * 21 件生活物品：按 1:1 真实尺寸建立物理档案。
 * 长度 m、质量 kg、密度 kg/m³；PHYSICAL 表覆盖旧的手感调参。
 * 摩擦是按材质配对取平均，滚动阻力按 T_rr = μ_rr·N·r 绕轮轴施加，
 * 不再用“把 μrr 当成刹车系数”的线速度冲量。
 */
import { Vec2, vec2 } from '../../core/math'
import { Shape, Circle, Polygon, roundedRect, shiftPoints } from '../../core/physics/shape'
import type { ItemDef, ItemId, ShapeSpec } from './types'

const boxPoints = (() => {
  const s = 0.17
  const c = 0.045
  return [
    { x: -s + c, y: -s },
    { x: s - c, y: -s },
    { x: s, y: -s + c },
    { x: s, y: s - c },
    { x: s - c, y: s },
    { x: -s + c, y: s },
    { x: -s, y: s - c },
    { x: -s, y: -s + c },
  ]
})()

/** 香蕉：两头逐渐收尖的弯月，厚度从中间 9 cm 收到尖上 1 cm（不是一块等厚的弯板） */
const bananaPoints = (() => {
  const pts: Vec2[] = []
  const N = 13
  const half = 0.24
  const arch = 0.12
  const mid = 0.038
  const tip = 0.006
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i <= N; i++) {
      const k = pass === 0 ? i : N - i
      const s = -1 + (2 * k) / N
      const t = mid * Math.pow(Math.max(0, 1 - s * s), 0.62) + tip
      const yc = 0.03 + arch * s * s
      pts.push({ x: s * half, y: pass === 0 ? yc + t : yc - t })
    }
  }
  return pts
})()

const bookPoints: Vec2[] = [
  { x: -0.11, y: -0.08 },
  { x: 0.11, y: -0.08 },
  { x: 0.11, y: 0.08 },
  { x: -0.11, y: 0.08 },
]

const canShape = roundedRect(0.115, 0.062, 0.03)
const diceShape = roundedRect(0.066, 0.066, 0.018)
/** 拖鞋：后跟窄、前掌宽，长度 26 cm、宽 12 cm，两端是圆的 */
const slipperPoints = (() => {
  const pts: Vec2[] = []
  const N = 30
  const half = 0.13
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2
    const c = Math.cos(a)
    const width = 0.042 + 0.018 * Math.pow((c + 1) / 2, 1.4)
    pts.push({ x: c * half, y: Math.sin(a) * width })
  }
  return pts
})()
const remoteShape = roundedRect(0.155, 0.04, 0.016)
const mouseShape = roundedRect(0.035, 0.06, 0.03)
const thermosShape = roundedRect(0.052, 0.13, 0.048)
const breadShape = roundedRect(0.11, 0.07, 0.06)
const bottleShape = roundedRect(0.145, 0.035, 0.035)

/** 玉米：一根穗轴，中间略粗、两头收圆，长度 20 cm */
const cornPoints = roundedRect(0.1, 0.04, 0.04)

/** 土豆：不规则椭球，一圈疙瘩，长度 18 cm */
const potatoPoints = (() => {
  const pts: Vec2[] = []
  const N = 14
  const rx = 0.095
  const ry = 0.055
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2
    const r = 1 + 0.09 * Math.sin(3 * a + 1) + 0.05 * Math.cos(5 * a + 2.2)
    pts.push({ x: Math.cos(a) * rx * r, y: Math.sin(a) * ry * r })
  }
  return pts
})()

/** 回旋镖：两条臂张成 V，尖端在左上/右上，拐点在正下方（y 向下为正） */
const boomerangPoints: Vec2[] = [
  { x: -0.218, y: -0.12 },
  { x: -0.036, y: 0.021 },
  { x: 0, y: 0.047 },
  { x: 0.036, y: 0.021 },
  { x: 0.218, y: -0.12 },
  { x: 0.185, y: -0.065 },
  { x: 0, y: 0.091 },
  { x: -0.185, y: -0.065 },
]

/** 弹簧：侧影像一截被压扁的线圈，落地靠弹性乱跳 */
const springPoints = (() => {
  const pts: Vec2[] = []
  const N = 32
  const half = 0.11
  const base = 0.042
  const amp = 0.012
  for (let i = 0; i <= N; i++) {
    const t = i / N
    pts.push({ x: -half + 2 * half * t, y: -base - amp * Math.sin(Math.PI * 12 * t) })
  }
  pts.push({ x: half + 0.022, y: 0 })
  for (let i = N; i >= 0; i--) {
    const t = i / N
    pts.push({ x: -half + 2 * half * t, y: base + amp * Math.sin(Math.PI * 12 * t) })
  }
  pts.push({ x: -half - 0.022, y: 0 })
  return pts
})()

/** 真实 1:1 轮廓：下面这些尺寸以米为单位，直接对应现实物体。 */
const realBoxPoints = roundedRect(0.15, 0.15, 0.012)
const realBananaPoints = (() => {
  const pts: Vec2[] = []
  const N = 13
  const half = 0.10
  const arch = 0.05
  const mid = 0.017
  const tip = 0.003
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i <= N; i++) {
      const k = pass === 0 ? i : N - i
      const s = -1 + (2 * k) / N
      const t = mid * Math.pow(Math.max(0, 1 - s * s), 0.62) + tip
      const yc = 0.012 + arch * s * s
      pts.push({ x: s * half, y: pass === 0 ? yc + t : yc - t })
    }
  }
  return pts
})()
const realSlipperPoints = (() => {
  const pts: Vec2[] = []
  const N = 30
  const half = 0.13
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2
    const c = Math.cos(a)
    const width = 0.035 + 0.015 * Math.pow((c + 1) / 2, 1.4)
    pts.push({ x: c * half, y: Math.sin(a) * width })
  }
  return pts
})()
const realBoomerangPoints = boomerangPoints.map((p) => ({ x: p.x * 0.688, y: p.y * 0.688 }))
const realPotatoPoints = (() => {
  const pts: Vec2[] = []
  const N = 14
  const rx = 0.05
  const ry = 0.035
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2
    const r = 1 + 0.09 * Math.sin(3 * a + 1) + 0.05 * Math.cos(5 * a + 2.2)
    pts.push({ x: Math.cos(a) * rx * r, y: Math.sin(a) * ry * r })
  }
  return pts
})()
const realSpringPoints = (() => {
  const pts: Vec2[] = []
  const N = 32
  const half = 0.05
  const base = 0.02
  const amp = 0.006
  for (let i = 0; i <= N; i++) {
    const t = i / N
    pts.push({ x: -half + 2 * half * t, y: -base - amp * Math.sin(Math.PI * 12 * t) })
  }
  pts.push({ x: half + 0.01, y: 0 })
  for (let i = N; i >= 0; i--) {
    const t = i / N
    pts.push({ x: -half + 2 * half * t, y: base + amp * Math.sin(Math.PI * 12 * t) })
  }
  pts.push({ x: -half - 0.01, y: 0 })
  return pts
})()

const circle = (radius: number): ShapeSpec => ({ kind: 'circle', radius })
const poly = (points: Vec2[]): ShapeSpec => ({ kind: 'polygon', points })

const RAW_ITEMS: Array<Omit<ItemDef, 'density' | 'collider'>> = [
  {
    id: 'wheel',
    name: '轮子',
    category: 'rolling',
    categoryLabel: '滚动型',
    material: 'rubber',
    materialLabel: '橡胶',
    mass: 2.2,
    friction: 0.9,
    restitution: 0.3,
    dragCoef: 0.006,
    rollingResistance: 0.135,
    angularDamping: 0.05,
    com: vec2(0, 0),
    shape: circle(0.17),
    traits: { roll: 5, bounce: 2, grip: 2, stable: 4, drag: 1 },
    blurb: '滚得直，最怕凸起和软垫。',
    flavor: '朴素但可靠，像通勤路上的自行车。',
  },
  {
    id: 'box',
    name: '方盒',
    category: 'tumbling',
    categoryLabel: '翻滚型',
    material: 'cardboard',
    materialLabel: '纸板',
    mass: 2.8,
    friction: 0.65,
    restitution: 0.12,
    dragCoef: 0.01,
    rollingResistance: 0.1,
    angularDamping: 0.2,
    com: vec2(0, -0.1),
    shape: poly(boxPoints),
    traits: { roll: 2, bounce: 1, grip: 4, stable: 5, drag: 1 },
    blurb: '重心低，稳，但容易在台阶前躺平。',
    flavor: '搬家时最信任的东西，也是最不争气的。',
  },
  {
    id: 'banana',
    name: '香蕉',
    category: 'long',
    categoryLabel: '长条型',
    material: 'fruit',
    materialLabel: '果皮',
    mass: 0.45,
    friction: 0.5,
    restitution: 0.1,
    dragCoef: 0.025,
    rollingResistance: 0.08,
    angularDamping: 0.3,
    com: vec2(0.11, -0.02),
    shape: poly(bananaPoints),
    soft: 'shell',
    traits: { roll: 2, bounce: 1, grip: 3, stable: 1, drag: 2 },
    blurb: '一头沉，走哪拐哪，横放必卡。',
    flavor: '水果界的即兴表演者。',
  },
  {
    id: 'ball',
    name: '橡皮球',
    category: 'bouncy',
    categoryLabel: '弹性型',
    material: 'rubber',
    materialLabel: '橡胶',
    mass: 0.4,
    friction: 0.7,
    restitution: 0.92,
    dragCoef: 0.012,
    rollingResistance: 0.16,
    angularDamping: 0.1,
    com: vec2(0, 0),
    shape: circle(0.15),
    traits: { roll: 4, bounce: 5, grip: 2, stable: 1, drag: 2 },
    blurb: '弹得高，方向看命。',
    flavor: '每次落地都在重新做人生选择。',
  },
  {
    id: 'slipper',
    name: '拖鞋',
    category: 'wobbly',
    categoryLabel: '不稳定型',
    material: 'fabric',
    materialLabel: '布面',
    mass: 0.2,
    friction: 0.35,
    restitution: 0.05,
    dragCoef: 0.04,
    rollingResistance: 0.1,
    angularDamping: 0.42,
    com: vec2(0, 0.005),
    shape: poly(slipperPoints),
    soft: 'shell',
    traits: { roll: 1, bounce: 1, grip: 2, stable: 1, drag: 3 },
    blurb: '打滑、翻转、戏剧性，一切皆有可能。',
    flavor: '出门前永远找不到另一只。',
  },
  {
    id: 'bottle',
    name: '瓶子',
    category: 'long',
    categoryLabel: '长条型',
    material: 'plastic',
    materialLabel: '塑料',
    mass: 0.75,
    friction: 0.5,
    restitution: 0.24,
    dragCoef: 0.015,
    rollingResistance: 0.08,
    angularDamping: 0.14,
    com: vec2(0, -0.01),
    shape: poly(bottleShape),
    traits: { roll: 3, bounce: 2, grip: 3, stable: 2, drag: 2 },
    blurb: '方向不稳，装水会更稳一点。',
    flavor: '半瓶水，晃荡着走。',
  },
  {
    id: 'book',
    name: '书本',
    category: 'tumbling',
    categoryLabel: '翻滚型',
    material: 'paper',
    materialLabel: '纸张',
    mass: 0.65,
    friction: 0.52,
    restitution: 0.04,
    dragCoef: 0.006,
    rollingResistance: 0.12,
    angularDamping: 0.18,
    com: vec2(-0.012, 0),
    shape: poly(bookPoints),
    traits: { roll: 1, bounce: 1, grip: 4, stable: 5, drag: 1 },
    blurb: '滑不远，但稳，趴下就不动了。',
    flavor: '知识改变命运，但不改变距离。',
  },
  {
    id: 'boomerang',
    name: '回旋镖',
    category: 'wobbly',
    categoryLabel: '不稳定型',
    material: 'wood',
    materialLabel: '木片',
    mass: 0.24,
    friction: 0.6,
    restitution: 0.22,
    dragCoef: 0.012,
    rollingResistance: 0.11,
    angularDamping: 0.22,
    com: vec2(0, -0.02),
    shape: poly(boomerangPoints),
    traits: { roll: 2, bounce: 2, grip: 3, stable: 1, drag: 2 },
    blurb: '两条翘起的臂，落地先转圈，永远不直着走。',
    flavor: '说是会飞回来，可惜这里只有下坡。',
  },
  {
    id: 'can',
    name: '易拉罐',
    category: 'rolling',
    categoryLabel: '滚动型',
    material: 'metal',
    materialLabel: '铝',
    mass: 0.32,
    friction: 0.35,
    restitution: 0.45,
    dragCoef: 0.02,
    rollingResistance: 0.14,
    angularDamping: 0.12,
    com: vec2(0, -0.008),
    shape: poly(canShape),
    traits: { roll: 3, bounce: 3, grip: 1, stable: 3, drag: 2 },
    blurb: '轻、滑，滚起来叮当响，一撞就改道。',
    flavor: '空罐子没有重量，也没有立场。',
  },
  {
    id: 'dice',
    name: '骰子',
    category: 'tumbling',
    categoryLabel: '翻滚型',
    material: 'plastic',
    materialLabel: '塑料',
    mass: 0.22,
    friction: 0.55,
    restitution: 0.2,
    dragCoef: 0.012,
    rollingResistance: 0.11,
    angularDamping: 0.24,
    com: vec2(0, 0),
    shape: poly(diceShape),
    traits: { roll: 1, bounce: 2, grip: 3, stable: 3, drag: 1 },
    blurb: '翻几下就停，停在哪面全看命。',
    flavor: '它自己也不知道会滚到几点。',
  },
  {
    id: 'roll',
    name: '卷纸',
    category: 'rolling',
    categoryLabel: '滚动型',
    material: 'paper',
    materialLabel: '纸卷',
    mass: 0.3,
    friction: 0.7,
    restitution: 0.14,
    dragCoef: 0.02,
    rollingResistance: 0.12,
    angularDamping: 0.3,
    com: vec2(0, 0),
    shape: circle(0.11),
    traits: { roll: 3, bounce: 1, grip: 4, stable: 2, drag: 2 },
    blurb: '滚得慢，还爱把纸边卷起来。',
    flavor: '关键时刻永远只剩最后一格。',
  },
  {
    id: 'mug',
    name: '马克杯',
    category: 'wobbly',
    categoryLabel: '不稳定型',
    material: 'ceramic',
    materialLabel: '陶瓷',
    mass: 0.32,
    friction: 0.52,
    restitution: 0.16,
    dragCoef: 0.012,
    rollingResistance: 0.1,
    angularDamping: 0.22,
    com: vec2(0.012, 0),
    shape: circle(0.045),
    traits: { roll: 2, bounce: 2, grip: 3, stable: 2, drag: 2 },
    blurb: '杯壁一圈加个把，滚起来总往把那边拐。',
    flavor: '早八的救命恩人，也是桌角的受害者。',
  },
  {
    id: 'remote',
    name: '遥控器',
    category: 'long',
    categoryLabel: '长条型',
    material: 'plastic',
    materialLabel: '塑料',
    mass: 0.34,
    friction: 0.4,
    restitution: 0.26,
    dragCoef: 0.008,
    rollingResistance: 0.1,
    angularDamping: 0.28,
    com: vec2(0, 0),
    shape: poly(remoteShape),
    traits: { roll: 1, bounce: 1, grip: 4, stable: 3, drag: 1 },
    blurb: '又薄又长，滑得挺远，一碰就翻面。',
    flavor: '永远在沙发缝里等你。',
  },
  {
    id: 'watermelon',
    name: '西瓜',
    category: 'rolling',
    categoryLabel: '滚动型',
    material: 'fruit',
    materialLabel: '瓜皮',
    mass: 4.6,
    friction: 0.5,
    restitution: 0.14,
    dragCoef: 0.006,
    rollingResistance: 0.155,
    angularDamping: 0.08,
    com: vec2(0, 0),
    shape: circle(0.19),
    traits: { roll: 5, bounce: 2, grip: 3, stable: 3, drag: 1 },
    blurb: '又重又圆，一旦滚起来谁也拦不住。',
    flavor: '夏天的重量，一刀两半。',
  },
  {
    id: 'corn',
    name: '玉米',
    category: 'long',
    categoryLabel: '长条型',
    material: 'fruit',
    materialLabel: '苞米',
    mass: 0.28,
    friction: 0.55,
    restitution: 0.1,
    dragCoef: 0.015,
    rollingResistance: 0.1,
    angularDamping: 0.22,
    com: vec2(0, -0.005),
    shape: poly(cornPoints),
    traits: { roll: 2, bounce: 1, grip: 3, stable: 2, drag: 2 },
    blurb: '中间粗两头细，走线一直在拐。',
    flavor: '掰下来那一声，才叫夏天。',
  },
  {
    id: 'mouse',
    name: '鼠标',
    category: 'tumbling',
    categoryLabel: '翻滚型',
    material: 'plastic',
    materialLabel: '塑料',
    mass: 0.1,
    friction: 0.45,
    restitution: 0.15,
    dragCoef: 0.01,
    rollingResistance: 0.11,
    angularDamping: 0.26,
    com: vec2(0, 0),
    shape: poly(mouseShape),
    traits: { roll: 1, bounce: 2, grip: 3, stable: 2, drag: 2 },
    blurb: '小、轻、滑，翻个身就迷路。',
    flavor: '它跑得比你快，方向归线管。',
  },
  {
    id: 'thermos',
    name: '保温杯',
    category: 'long',
    categoryLabel: '长条型',
    material: 'metal',
    materialLabel: '不锈钢',
    mass: 1.3,
    friction: 0.58,
    restitution: 0.16,
    dragCoef: 0.007,
    rollingResistance: 0.08,
    angularDamping: 0.12,
    com: vec2(0, -0.05),
    shape: poly(thermosShape),
    traits: { roll: 3, bounce: 2, grip: 3, stable: 3, drag: 1 },
    blurb: '重心压在下半截，倒了也不容易翻。',
    flavor: '里头有水，所以它比你沉得住气。',
  },
  {
    id: 'potato',
    name: '土豆',
    category: 'wobbly',
    categoryLabel: '不稳定型',
    material: 'fruit',
    materialLabel: '块茎',
    mass: 0.2,
    friction: 0.78,
    restitution: 0.04,
    dragCoef: 0.025,
    rollingResistance: 0.18,
    angularDamping: 0.4,
    com: vec2(0.008, -0.004),
    shape: poly(potatoPoints),
    traits: { roll: 2, bounce: 1, grip: 3, stable: 1, drag: 2 },
    blurb: '一身疙瘩，滚起来一跳一跳。',
    flavor: '土里来的，不讲武德。',
  },
  {
    id: 'football',
    name: '足球',
    category: 'bouncy',
    categoryLabel: '弹性型',
    material: 'rubber',
    materialLabel: '皮面',
    mass: 0.43,
    friction: 0.55,
    restitution: 0.5,
    dragCoef: 0.012,
    rollingResistance: 0.14,
    angularDamping: 0.1,
    com: vec2(0, 0),
    shape: circle(0.11),
    traits: { roll: 4, bounce: 4, grip: 3, stable: 3, drag: 2 },
    blurb: '标准球，弹跳和滚动都很规矩。',
    flavor: '踢出去的那一脚，比这一局更有盼头。',
  },
  {
    id: 'bread',
    name: '面包',
    category: 'light',
    categoryLabel: '轻飘型',
    material: 'fabric',
    materialLabel: '面包体',
    mass: 0.3,
    friction: 0.75,
    restitution: 0.03,
    dragCoef: 0.05,
    rollingResistance: 0.16,
    angularDamping: 0.44,
    com: vec2(0, 0),
    shape: poly(breadShape),
    soft: 'shell',
    traits: { roll: 1, bounce: 1, grip: 5, stable: 2, drag: 4 },
    blurb: '又轻又软，风都能把它往前推一段。',
    flavor: '掉地上，永远是有黄油那面朝下。',
  },
  {
    id: 'spring',
    name: '弹簧',
    category: 'springy',
    categoryLabel: '震颤型',
    material: 'metal',
    materialLabel: '弹簧钢',
    mass: 0.2,
    friction: 0.28,
    restitution: 0.78,
    dragCoef: 0.015,
    rollingResistance: 0.08,
    angularDamping: 0.05,
    com: vec2(0, 0),
    shape: poly(springPoints),
    traits: { roll: 1, bounce: 5, grip: 1, stable: 1, drag: 2 },
    blurb: '落地先抖三下，弹到哪算哪。',
    flavor: '看着像能弹很远，其实每次都换个方向。',
  },
]

/**
 * 1:1 真实物理档案。
 * 长度 m、质量 kg、密度 kg/m³、滚动阻力 μrr 无量纲。
 * 质量按真实物体量级给出；density 用来审计“体积 × 密度 ≈ 质量”。
 */
const PHYSICAL: Record<ItemId, Partial<ItemDef>> = {
  wheel: {
    mass: 1.4, density: 342, friction: 0.9, restitution: 0.25,
    dragCoef: 0.004, rollingResistance: 0.02, angularDamping: 0.03,
    com: vec2(0, 0), shape: circle(0.17), collider: 'roundCylinder',
  },
  box: {
    mass: 1.2, density: 44, friction: 0.6, restitution: 0.05,
    dragCoef: 0.008, rollingResistance: 0.01, angularDamping: 0.15,
    com: vec2(0, -0.01), shape: poly(realBoxPoints), collider: 'roundBox',
  },
  banana: {
    mass: 0.12, density: 816, friction: 0.5, restitution: 0.05,
    dragCoef: 0.025, rollingResistance: 0.03, angularDamping: 0.3,
    com: vec2(0.03, -0.01), shape: poly(realBananaPoints), collider: 'hull',
  },
  ball: {
    mass: 0.12, density: 133, friction: 0.7, restitution: 0.8,
    dragCoef: 0.012, rollingResistance: 0.02, angularDamping: 0.08,
    com: vec2(0, 0), shape: circle(0.06), collider: 'sphere',
  },
  slipper: {
    mass: 0.18, density: 231, friction: 0.4, restitution: 0.02,
    dragCoef: 0.04, rollingResistance: 0.02, angularDamping: 0.4,
    com: vec2(0, 0.003), shape: poly(realSlipperPoints), collider: 'hull',
  },
  bottle: {
    mass: 0.55, density: 753, friction: 0.35, restitution: 0.2,
    dragCoef: 0.015, rollingResistance: 0.01, angularDamping: 0.1,
    com: vec2(0, -0.02), shape: poly(roundedRect(0.11, 0.0325, 0.0325)), collider: 'capsule',
  },
  book: {
    mass: 0.45, density: 571, friction: 0.5, restitution: 0.02,
    dragCoef: 0.006, rollingResistance: 0.01, angularDamping: 0.15,
    com: vec2(-0.005, 0), shape: poly([{ x: -0.105, y: -0.075 }, { x: 0.105, y: -0.075 }, { x: 0.105, y: 0.075 }, { x: -0.105, y: 0.075 }]), collider: 'roundBox',
  },
  boomerang: {
    mass: 0.12, density: 667, friction: 0.5, restitution: 0.15,
    dragCoef: 0.012, rollingResistance: 0.02, angularDamping: 0.2,
    com: vec2(0, -0.012), shape: poly(realBoomerangPoints), collider: 'hull',
  },
  can: {
    mass: 0.35, density: 832, friction: 0.35, restitution: 0.25,
    dragCoef: 0.02, rollingResistance: 0.015, angularDamping: 0.08,
    com: vec2(0, -0.005), shape: circle(0.033), collider: 'roundCylinder',
  },
  dice: {
    mass: 0.005, density: 1220, friction: 0.5, restitution: 0.1,
    dragCoef: 0.012, rollingResistance: 0.01, angularDamping: 0.2,
    com: vec2(0, 0), shape: poly(roundedRect(0.008, 0.008, 0.002)), collider: 'roundBox',
  },
  roll: {
    mass: 0.2, density: 255, friction: 0.6, restitution: 0.05,
    dragCoef: 0.02, rollingResistance: 0.02, angularDamping: 0.25,
    com: vec2(0, 0), shape: circle(0.05), collider: 'roundCylinder',
  },
  mug: {
    mass: 0.3, density: 629, friction: 0.5, restitution: 0.05,
    dragCoef: 0.012, rollingResistance: 0.02, angularDamping: 0.2,
    com: vec2(0.003, -0.01), shape: circle(0.04), collider: 'roundCylinder',
  },
  remote: {
    mass: 0.12, density: 667, friction: 0.4, restitution: 0.1,
    dragCoef: 0.008, rollingResistance: 0.01, angularDamping: 0.2,
    com: vec2(0, 0), shape: poly(roundedRect(0.10, 0.0225, 0.008)), collider: 'roundBox',
  },
  watermelon: {
    mass: 4.6, density: 562, friction: 0.5, restitution: 0.05,
    dragCoef: 0.006, rollingResistance: 0.03, angularDamping: 0.06,
    com: vec2(0, 0), shape: circle(0.125), collider: 'sphere',
  },
  corn: {
    mass: 0.2, density: 509, friction: 0.5, restitution: 0.05,
    dragCoef: 0.015, rollingResistance: 0.015, angularDamping: 0.2,
    com: vec2(0, -0.002), shape: poly(roundedRect(0.10, 0.025, 0.025)), collider: 'capsule',
  },
  mouse: {
    mass: 0.08, density: 333, friction: 0.45, restitution: 0.05,
    dragCoef: 0.01, rollingResistance: 0.01, angularDamping: 0.2,
    com: vec2(0, 0), shape: poly(roundedRect(0.03, 0.05, 0.02)), collider: 'roundBox',
  },
  thermos: {
    mass: 0.7, density: 1054, friction: 0.5, restitution: 0.1,
    dragCoef: 0.007, rollingResistance: 0.01, angularDamping: 0.1,
    com: vec2(0, -0.04), shape: poly(roundedRect(0.0325, 0.10, 0.0325)), collider: 'roundCylinder',
  },
  potato: {
    mass: 0.15, density: 682, friction: 0.7, restitution: 0.02,
    dragCoef: 0.025, rollingResistance: 0.03, angularDamping: 0.35,
    com: vec2(0.005, -0.002), shape: poly(realPotatoPoints), collider: 'hull',
  },
  football: {
    mass: 0.43, density: 77, friction: 0.6, restitution: 0.55,
    dragCoef: 0.012, rollingResistance: 0.025, angularDamping: 0.1,
    com: vec2(0, 0), shape: circle(0.11), collider: 'sphere',
  },
  bread: {
    mass: 0.05, density: 250, friction: 0.7, restitution: 0.01,
    dragCoef: 0.05, rollingResistance: 0.03, angularDamping: 0.4,
    com: vec2(0, 0), shape: poly(roundedRect(0.05, 0.05, 0.02)), collider: 'roundBox',
  },
  spring: {
    mass: 0.06, density: 3000, friction: 0.3, restitution: 0.7,
    dragCoef: 0.015, rollingResistance: 0.01, angularDamping: 0.05,
    com: vec2(0, 0), shape: poly(realSpringPoints), collider: 'hull',
  },
}

export const ITEMS: ItemDef[] = RAW_ITEMS.map((item) => ({ ...item, ...PHYSICAL[item.id] } as ItemDef))

export const ITEM_BY_ID: Record<ItemId, ItemDef> = ITEMS.reduce(
  (acc, item) => {
    acc[item.id] = item
    return acc
  },
  {} as Record<ItemId, ItemDef>,
)

export function itemShape(item: ItemDef): Shape {
  if (item.shape.kind === 'circle') return new Circle(item.shape.radius)
  return new Polygon(shiftPoints(item.shape.points, item.com.x, item.com.y))
}


