/**
 * 《无烟区》地图表。
 *
 * 地图不再只是「房间变大、柱子变多」。每张图有自己的：
 * - 内隔墙（axis-aligned 矩形，局部坐标）；
 * - 两个门洞的起始位置（按房间边长比例）；
 * - 柱子与隔墙组合出的路线。
 *
 * 无烟区、玻璃隔断、主入口、回风缝仍按房间尺寸统一推导；
 * 这样计分、AI 与界面都只说一套坐标。房间始终保持正方形。
 */

export interface WallDef {
  /** 房间本地坐标：x 从背墙指向中间隔墙，y 从上到下 */
  x: number
  y: number
  w: number
  h: number
}

export interface GameMapDef {
  id: string
  name: string
  /** 选择器 / 帮助里的一行说明 */
  tag: string
  /** 房间边长，px；同时决定烟场网格 */
  room: number
  /** 柱子（房间本地坐标） */
  pillars: Array<[number, number]>
  pillarR: number
  /** 内隔墙（房间本地坐标） */
  walls: WallDef[]
  /**
   * 两个门洞的起始 y，按房间边长比例（0～1）。
   * 门洞高度固定 100 px；两个门必须不重叠。
   */
  doorYs: [number, number]
  /** 给帮助页的一句话 */
  feature: string
}

export const MAPS: GameMapDef[] = [
  {
    id: 'matchbox',
    name: '火柴盒',
    tag: '320 · 无墙 · 两步到门口',
    room: 320,
    pillars: [],
    pillarR: 0,
    walls: [],
    doorYs: [0.2, 0.62],
    feature: '教学局。没有墙也没有柱，烟几乎是直线冲进无烟区；先学会看门和回风缝。',
  },
  {
    id: 'compact',
    name: '折角间',
    tag: '420 · L 形隔墙 · 门位错开',
    room: 420,
    pillars: [],
    pillarR: 0,
    walls: [
      { x: 190, y: 110, w: 130, h: 26 },
      { x: 190, y: 136, w: 26, h: 100 },
    ],
    doorYs: [0.16, 0.6],
    feature: '一道 L 形隔墙把门口掰成两段。想直着把烟送进去会撞墙，必须选上绕还是下绕。',
  },
  {
    id: 'standard',
    name: '标准间',
    tag: '560 · 三柱 + 双鳍 · 经典图',
    room: 560,
    pillars: [
      [186.67, 186.67],
      [186.67, 373.33],
      [373.33, 373.33],
    ],
    pillarR: 40,
    walls: [
      { x: 310, y: 120, w: 26, h: 110 },
      { x: 310, y: 330, w: 26, h: 110 },
    ],
    doorYs: [0.26, 0.64],
    feature: '三根柱加两片短鳍。上下门各被一片鳍挡半截，中间留一条缝；适合练挡板和风帘。',
  },
  {
    id: 'zigzag',
    name: '折返廊',
    tag: '640 · S 形隔墙 · 绕墙走',
    room: 640,
    pillars: [[320, 320]],
    pillarR: 36,
    walls: [
      { x: 230, y: 0, w: 28, h: 250 },
      { x: 420, y: 390, w: 28, h: 250 },
    ],
    doorYs: [0.16, 0.62],
    feature: '上下两片长墙从房间边界伸进来，形成 S 形折返。烟要绕过墙头，直线距离不再是实际距离。',
  },
  {
    id: 'split',
    name: '双子间',
    tag: '720 · 横墙分层 · 两端绕行',
    room: 720,
    pillars: [],
    pillarR: 0,
    walls: [{ x: 300, y: 350, w: 320, h: 28 }],
    doorYs: [0.16, 0.7],
    feature: '一道横墙把房间分成上下两个独立半区，两个门各进一半；想串门，只能从墙的两端绕。',
  },
  {
    id: 'courtyard',
    name: '回字院',
    tag: '820 · 回字院 · 内外双环',
    room: 820,
    pillars: [],
    pillarR: 0,
    walls: [
      { x: 310, y: 260, w: 300, h: 26 },
      { x: 310, y: 534, w: 300, h: 26 },
      { x: 310, y: 286, w: 26, h: 90 },
      { x: 310, y: 466, w: 26, h: 68 },
      { x: 584, y: 286, w: 26, h: 90 },
      { x: 584, y: 466, w: 26, h: 68 },
    ],
    doorYs: [0.22, 0.66],
    feature: '中央围出一座回字院，左右各留一个缺口。烟可以走外环，也可以穿内院；走哪边，挡板就得选哪边。',
  },
  {
    id: 'workshop',
    name: '长车间',
    tag: '900 · 三车道 · 长距离',
    room: 900,
    pillars: [],
    pillarR: 0,
    walls: [
      { x: 320, y: 220, w: 360, h: 28 },
      { x: 320, y: 620, w: 360, h: 28 },
      { x: 480, y: 330, w: 28, h: 180 },
    ],
    doorYs: [0.18, 0.58],
    feature: '两片长墙切出上、中、下三条车道，中间再插一截竖墙。距离长、路线多，风扇不能只朝一个方向傻吹。',
  },
  {
    id: 'atrium',
    name: '空旷大厅',
    tag: '1000 · 最大空场 · 两条长鳍',
    room: 1000,
    pillars: [],
    pillarR: 0,
    walls: [
      { x: 360, y: 200, w: 30, h: 200 },
      { x: 360, y: 600, w: 30, h: 200 },
      { x: 600, y: 420, w: 160, h: 30 },
    ],
    doorYs: [0.28, 0.68],
    feature: '最大的空场，只放两条长鳍和一块中央岛。烟场拉得极长，路线仍要提前想，不然烟会在半路散掉。',
  },
]
