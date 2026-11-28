/**
 * 九个关卡。坐标全部是 1280 × 640 逻辑画布，海平面 y = 420。
 *
 * 教学顺序：平地下雨 → 暖流解冻 → 迎风坡 / 背风坡 → 岛屿两侧 →
 * 内陆盆地 → 寒流刹车 → 背风谷倒灌 → 无风带 → 三气候终局。
 */

import type { ClimateZone, LevelDef, PropKind } from './types'

const GRANTS = (warm: number, cold: number, wind: number, terra: number): Record<PropKind, number> => ({
  warm,
  cold,
  wind,
  terra,
})

export const LEVELS: LevelDef[] = [
  {
    id: 1,
    name: '让沙漠哭泣',
    difficulty: '入门',
    tagline: '海在东边，雨在岸上，中间什么都没有。',
    brief: '一块平坦的旱地，西边是海。暖流把水汽送上天，风机把云推上岸。第一次玩，先看云在哪里生、在哪里下。',
    lesson: '暖流负责生云，风机负责送云；平地上也会下雨，只是慢。',
    hint: '暖流放在海面、离岸不要太远；风机放在暖流东侧，朝东吹。',
    coast: 440,
    terrain: [
      { x: 440, h: 4 },
      { x: 620, h: 14 },
      { x: 820, h: 8 },
      { x: 1050, h: 20 },
      { x: 1280, h: 10 },
    ],
    baseWind: { vx: 46, vy: 0 },
    seaTemp: 0.52,
    initial: { moisture: 0.13, warmth: 0.56 },
    zones: [{ id: 'plain', label: '旱地', x: 760, w: 360, want: 'wet', value: 50, band: [0.52, 0.86] }],
    grants: GRANTS(1, 0, 1, 0),
    thresholds: { one: 15, two: 32, three: 46 },
  },
  {
    id: 2,
    name: '不冻港的奇迹',
    difficulty: '简单',
    tagline: '极北的海岸，港口冻了三个月。',
    brief: '冷海里给两个暖流，没有风机。暖流必须贴着港口放：放远了，暖的是外海；放偏了，暖的是礁石。',
    lesson: '暖流不只生云，也暖海水和近地空气；港口要的是温度，不是雨。',
    hint: '两个暖流一近一远夹住港口外的海面，让暖水贴着岸走。',
    coast: 360,
    terrain: [
      { x: 360, h: 0 },
      { x: 470, h: 62 },
      { x: 555, h: 8 },
      { x: 700, h: 18 },
      { x: 860, h: 40 },
      { x: 960, h: 168 },
      { x: 1100, h: 96 },
      { x: 1280, h: 120 },
    ],
    baseWind: { vx: 52, vy: 0 },
    seaTemp: 0.16,
    initial: { moisture: 0.3, warmth: 0.26 },
    zones: [{ id: 'port', label: '港口', x: 560, w: 210, want: 'warm', value: 60, band: [0.48, 1] }],
    grants: GRANTS(2, 0, 0, 0),
    thresholds: { one: 20, two: 40, three: 56 },
  },
  {
    id: 3,
    name: '葡萄园的焚风',
    difficulty: '简单',
    tagline: '山那边要干燥，山这边要下雨。一座山全办了。',
    brief: '暖流在迎风坡生云，山把雨卸在迎风面；翻过去的空气又干又热，背风坡自然是葡萄园。地形微调器可以把山再拔高一点。',
    lesson: '迎风坡抬升降雨，背风坡下沉增温——同一团云，过山就变脸。',
    hint: '暖流放山前海面，地形微调器把主峰拔高，让云在迎风坡把水卸干净。',
    coast: 400,
    terrain: [
      { x: 400, h: 8 },
      { x: 520, h: 44 },
      { x: 640, h: 206 },
      { x: 760, h: 92 },
      { x: 900, h: 26 },
      { x: 1120, h: 24 },
      { x: 1280, h: 58 },
    ],
    baseWind: { vx: 64, vy: 0 },
    seaTemp: 0.46,
    initial: { moisture: 0.18, warmth: 0.55 },
    zones: [
      { id: 'windward', label: '迎风坡', x: 468, w: 132, want: 'wet', value: 25, band: [0.48, 0.9] },
      { id: 'lee', label: '背风坡', x: 860, w: 300, want: 'dry', value: 50, band: [0, 0.3] },
    ],
    grants: GRANTS(1, 0, 0, 1),
    thresholds: { one: 30, two: 55, three: 70 },
  },
  {
    id: 4,
    name: '冰火两重天',
    difficulty: '进阶',
    tagline: '一座岛，西边要雨林，东边要沙漠。',
    brief: '岛西侧朝海，东侧也朝海。暖流在西岸造云，中央山脊把雨拦在西坡；寒流守在东岸，用逆温盖压住东侧的水汽。',
    lesson: '山脊分气候，寒流是盖子；同一座岛，两边可以完全不一样。',
    hint: '暖流放西侧海面，风机在山脊前朝东吹；寒流贴东岸海面放，别让它飘到西边。',
    coast: 300,
    rightSea: 1090,
    terrain: [
      { x: 300, h: 0 },
      { x: 420, h: 16 },
      { x: 600, h: 12 },
      { x: 730, h: 148 },
      { x: 820, h: 110 },
      { x: 900, h: 32 },
      { x: 1010, h: 14 },
      { x: 1090, h: 0 },
    ],
    baseWind: { vx: 54, vy: 0 },
    seaTemp: 0.46,
    initial: { moisture: 0.2, warmth: 0.58 },
    zones: [
      { id: 'west', label: '西岸', x: 360, w: 230, want: 'wet', value: 45, band: [0.5, 0.86] },
      { id: 'east', label: '东岸', x: 900, w: 150, want: 'dry', value: 45, band: [0, 0.3] },
    ],
    grants: GRANTS(1, 1, 1, 0),
    thresholds: { one: 30, two: 55, three: 75 },
    moistureGain: 0.5,
  },
  {
    id: 5,
    name: '内陆盆地',
    difficulty: '进阶',
    tagline: '云翻过第一道山，就再也抬不起来了。',
    brief: '海在最西边，盆地夹在两道山之间。第一台风机把云送过前山；云下沉进盆地就散了，第二台风机得在盆地里把它重新抬起来。',
    lesson: '背风坡是云的坟墓；要让盆地下雨，必须在盆地里再造一次抬升。',
    hint: '暖流放海上；风机一在前山山腰朝东，二在盆地上空朝东北（斜向上）把云抬起来。',
    coast: 320,
    terrain: [
      { x: 320, h: 0 },
      { x: 410, h: 28 },
      { x: 500, h: 92 },
      { x: 590, h: 58 },
      { x: 690, h: 34 },
      { x: 870, h: 28 },
      { x: 960, h: 118 },
      { x: 1050, h: 232 },
      { x: 1150, h: 86 },
      { x: 1280, h: 42 },
    ],
    baseWind: { vx: 50, vy: 0 },
    seaTemp: 0.48,
    initial: { moisture: 0.14, warmth: 0.58 },
    zones: [{ id: 'basin', label: '盆地', x: 690, w: 200, want: 'wet', value: 60, band: [0.5, 0.84] }],
    grants: GRANTS(1, 0, 2, 0),
    thresholds: { one: 16, two: 36, three: 52 },
    moistureGain: 1.5,
  },
  {
    id: 6,
    name: '寒流刹车',
    difficulty: '困难',
    tagline: '雨够了是雨林，雨多了是沼泽。',
    brief: '热带海面，暖流一开就停不下来。目标是一条很窄的湿润带：少了是旱地，多了会淹。寒流确实能把蒸发量压下来，但这片海的逆温盖太灵，踩狠一点就把雨整片刹死。',
    lesson: '寒流是刹车，不是越多越好；先学会只靠暖流把雨量捏进区间，再判断什么时候不该踩。',
    hint: '先只放暖流，让雨量落进窄带；寒流贴着暖流下风侧试一小步，如果目标区掉到 0.5 以下，就是刹死了。',
    coast: 400,
    terrain: [
      { x: 400, h: 3 },
      { x: 620, h: 10 },
      { x: 860, h: 6 },
      { x: 1080, h: 14 },
      { x: 1280, h: 6 },
    ],
    baseWind: { vx: 68, vy: 0 },
    seaTemp: 0.62,
    initial: { moisture: 0.16, warmth: 0.66 },
    zones: [{ id: 'belt', label: '湿润带', x: 740, w: 160, want: 'wet', value: 60, band: [0.58, 0.78] }],
    grants: GRANTS(2, 1, 0, 0),
    thresholds: { one: 18, two: 34, three: 56 },
    moistureGain: 0.85,
  },
  {
    id: 7,
    name: '背风谷的回马枪',
    difficulty: '困难',
    tagline: '云翻过山脊就认输？谷底再抬它一把。',
    brief: '一道高脊把云挡在迎风坡，翻过去的云又在谷里下沉、增温、变干。谷底没有山坡替它抬升，只能靠风机把低层云重新抬起来——这是背风谷唯一的翻盘手段。',
    lesson: '背风坡不是终点：已经下沉变干的云，只要再被抬升一次，仍有机会下雨；风机就是谷底那只手。',
    hint: '暖流放海上；两台风机都放谷内，朝东北斜着吹，把贴着谷底走的云重新抬起来。别放寒流，逆温盖会把谷口封死。',
    coast: 380,
    terrain: [
      { x: 380, h: 0 },
      { x: 480, h: 38 },
      { x: 620, h: 72 },
      { x: 700, h: 100 },
      { x: 735, h: 54 },
      { x: 790, h: 38 },
      { x: 850, h: 33 },
      { x: 960, h: 36 },
      { x: 1040, h: 92 },
      { x: 1120, h: 190 },
      { x: 1200, h: 96 },
      { x: 1280, h: 58 },
    ],
    baseWind: { vx: 62, vy: 0 },
    seaTemp: 0.48,
    initial: { moisture: 0.13, warmth: 0.56 },
    zones: [{ id: 'valley', label: '背风谷', x: 800, w: 160, want: 'wet', value: 60, band: [0.5, 0.84] }],
    grants: GRANTS(1, 1, 2, 0),
    thresholds: { one: 14, two: 30, three: 48 },
    moistureGain: 1.35,
  },
  {
    id: 8,
    name: '无风带',
    difficulty: '特殊',
    tagline: '海面一丝风都没有，云就在头顶下雨。',
    brief: '这一关没有背景风。暖流生出的云会原地落雨，全下回海里。两台风机得自己造出一条从海面到内陆的风道。',
    lesson: '没有风，云不会自己上岸；风机是唯一的输送带，也是唯一的抬升源。',
    hint: '暖流放海面；第一台风机低空朝东推云上岸，第二台在目标区前斜向上抬一把。',
    coast: 360,
    terrain: [
      { x: 360, h: 0 },
      { x: 480, h: 18 },
      { x: 640, h: 10 },
      { x: 820, h: 26 },
      { x: 980, h: 18 },
      { x: 1120, h: 34 },
      { x: 1280, h: 20 },
    ],
    baseWind: { vx: 0, vy: 0 },
    seaTemp: 0.5,
    initial: { moisture: 0.12, warmth: 0.58 },
    zones: [{ id: 'plain', label: '内陆', x: 660, w: 380, want: 'wet', value: 55, band: [0.5, 0.86] }],
    grants: GRANTS(1, 0, 2, 0),
    thresholds: { one: 12, two: 28, three: 42 },
    moistureGain: 2.2,
  },
  {
    id: 9,
    name: '终局·三气候',
    difficulty: '极难',
    tagline: '西岸雨林、东岸沙漠、山顶终年积雪，一手全要。',
    brief: '岛屿剖面，三个目标。暖流和风机负责西岸的雨，寒流守东岸的旱，地形微调器决定主峰是高到留雪、还是低到放云。四件东西，没有一件是多余的。',
    lesson: '温度、湿度、地形三件事一起算：山脊的高度同时决定西岸的雨、东岸的旱和山顶的雪。',
    hint: '先保西岸：暖流贴西海岸，风机在山脊前朝东。寒流放东岸海上；微调器看情况拔高主峰，把云拦在西坡。',
    coast: 280,
    rightSea: 1120,
    terrain: [
      { x: 280, h: 2 },
      { x: 400, h: 14 },
      { x: 560, h: 10 },
      { x: 700, h: 246 },
      { x: 820, h: 132 },
      { x: 940, h: 12 },
      { x: 1040, h: 18 },
      { x: 1120, h: 0 },
    ],
    baseWind: { vx: 56, vy: 0 },
    seaTemp: 0.48,
    initial: { moisture: 0.2, warmth: 0.52 },
    zones: [
      { id: 'west', label: '西岸雨林', x: 320, w: 230, want: 'wet', value: 40, band: [0.5, 0.86] },
      { id: 'east', label: '东岸沙漠', x: 930, w: 150, want: 'dry', value: 35, band: [0, 0.3] },
      { id: 'peak', label: '雪顶', x: 655, w: 110, want: 'cold', value: 25, band: [0, 0.3] },
    ],
    grants: GRANTS(1, 1, 1, 1),
    thresholds: { one: 35, two: 65, three: 92 },
  },
]

export function levelById(id: number): LevelDef {
  return LEVELS.find((lv) => lv.id === id) ?? LEVELS[0]
}

export function nextLevelId(id: number): number | null {
  return LEVELS.some((lv) => lv.id === id + 1) ? id + 1 : null
}

export function isLevelUnlocked(id: number, stars: Record<number, number>): boolean {
  if (id <= 1) return true
  return (stars[id - 1] ?? 0) > 0
}

export function starsFor(thresholds: LevelDef['thresholds'], net: number): number {
  if (net >= thresholds.three) return 3
  if (net >= thresholds.two) return 2
  if (net >= thresholds.one) return 1
  return 0
}

/** 单区评分：落在理想区间里满分，越远衰减越快 */
export function zoneScore(zone: ClimateZone, moisture: number, warmth: number): number {
  const tol = zone.want === 'wet' || zone.want === 'dry' ? 0.32 : 0.3
  if (zone.want === 'wet') {
    if (moisture >= zone.band[0] && moisture <= zone.band[1]) return 100
    if (moisture > zone.band[1]) return Math.max(0, 100 * (1 - (moisture - zone.band[1]) / tol))
    return Math.max(0, 100 * (1 - (zone.band[0] - moisture) / tol))
  }
  if (zone.want === 'dry') {
    if (moisture <= zone.band[1]) return 100
    return Math.max(0, 100 * (1 - (moisture - zone.band[1]) / tol))
  }
  if (zone.want === 'warm') {
    if (warmth >= zone.band[0]) return 100
    return Math.max(0, 100 * (1 - (zone.band[0] - warmth) / tol))
  }
  if (warmth <= zone.band[1]) return 100
  return Math.max(0, 100 * (1 - (warmth - zone.band[1]) / tol))
}

/** 目标区在画面上、贴着地表的一条带 */
export function zoneBandPath(
  zone: ClimateZone,
  surfaceYAt: (x: number) => number,
  lift = 82,
): Array<{ x: number; yTop: number; yBottom: number }> {
  const pts: Array<{ x: number; yTop: number; yBottom: number }> = []
  const step = 8
  for (let x = zone.x; x <= zone.x + zone.w; x += step) {
    const bottom = surfaceYAt(x)
    pts.push({ x, yTop: bottom - lift, yBottom: bottom })
  }
  return pts
}



