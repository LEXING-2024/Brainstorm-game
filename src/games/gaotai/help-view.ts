/** 帮助弹窗的内容渲染：规则、21 件物品、成就。 */
import { ACHIEVEMENTS, type GaotaiStats } from '../../core/storage'
import { ITEMS } from './items'
import { CURVE, PLACEMENT, PLATE, SERIES, TRACK } from './config'

const TRAIT_LABEL: Record<string, string> = {
  roll: '滚',
  bounce: '弹',
  grip: '摩',
  stable: '稳',
  drag: '风',
}

export function buildHelp(root: HTMLElement): void {
  const rules = root.querySelector<HTMLElement>('#help-rules')
  if (rules) {
    rules.innerHTML = `
      <ol>
        <li><strong>两边各有一箱 21 件</strong>：自己和对手的箱子互不相干，放一件少一件，剩不到两件自动补满；10-10 不补，最后一件打第 21 局；第 21 局若平局，整场平局。</li>
        <li><strong>盲摆</strong>：你摆的时候看不到 AI 放的是什么；AI 也看不到你的。它靠「你已经露过哪些牌」猜你这一手，再决定抬上马硬碰、还是用中马「够赢就行」、还是干脆送掉这局把好马留给赛点 —— 开赛瞬间才互相揭晓。</li>
        <li>台板是<strong>平的</strong>，离地 ${PLATE.y} m。摆好之后松手，台板翻开并<strong>淡出消失</strong>，物品零初速自由落体。</li>
        <li>落点任意摆：板上任一点都能放。3D 里有两根轴可拖 —— <strong>X 沿赛道</strong>、<strong>Z 横向</strong>；方向键也是同向（←→ 横向、↑↓ 前后）。高度不能调，永远贴着台面。<strong>摆在哪一列、歪多少，都会实打实改变滚出来的距离</strong>，同一件物品两次出手差个一两米很正常。</li>
        <li>朝向、俯仰、翻滚三个角度都能转（俯仰 / 翻滚各 ±${PLACEMENT.maxTilt}°）：翻过来、侧着放、倒着放都行，形状不同，落地后的脾气也不同。<strong>AI 跟你一样只能凭手感摆</strong>，它手里没有「哪一列最远」这种答案，别指望它每次都摆得准。转完物品按最低点贴回台面，贴边摆的宽件会收进滑道内宽里，擦着挡墙滑出去。</li>
        <li>掉下来先落进贴着台板后缘的<strong>竖直连接段</strong>，再由曲率连续的弯道拐成水平，最后沿 ${TRACK.end} m 直道滑出去；尽头有<strong>挡板</strong>封着，轻而滚得远的件撞上去弹回来属于正常表现，距离按最远处算。停在哪儿，距离就是分数。</li>
        <li>21 局 11 胜赢下整场：先到 ${SERIES.target} 胜，最多 21 局；平局不计分。冲过 ${TRACK.end} m 或从侧面飞出去算岀界，判负。记分板上（AI 卡片下方）能看到 AI 已经出过什么、还剩什么。</li>
      </ol>
      <p class="help-note">
        物理：Rapier3D 刚体世界，1/120 固定步长；重力 9.8 m/s²、Coulomb 摩擦、恢复系数、滚动阻力、
        空气阻力、CCD 连续碰撞全部参与计算。弯道与台板共用同一组几何，粒子只做视觉，不干扰结果。
      </p>
    `
  }

  const list = root.querySelector<HTMLElement>('#help-items')
  if (list) {
    list.innerHTML = ITEMS.map(
      (item) => `
      <div class="help-item">
        <span class="hi-name">${item.name}</span>
        <span class="hi-cat">${item.categoryLabel}</span>
        <span class="hi-traits">${Object.entries(item.traits)
          .map(([k, v]) => `${TRAIT_LABEL[k] ?? k}${v}`)
          .join(' · ')}</span>
        <span class="hi-blurb">${item.blurb}</span>
      </div>`,
    ).join('')
  }

  const ach = root.querySelector<HTMLElement>('#help-achievements')
  if (ach) {
    ach.innerHTML = ACHIEVEMENTS.map(
      (a) => `<li data-id="${a.id}"><b>${a.icon}</b><span>${a.name}</span><i>${a.desc}</i></li>`,
    ).join('')
  }
}

export function refreshAchievements(root: HTMLElement, stats: GaotaiStats): void {
  const unlocked = new Set(stats.achievements ?? [])
  for (const li of root.querySelectorAll<HTMLElement>('#help-achievements li')) {
    li.classList.toggle('unlocked', unlocked.has(li.dataset.id ?? ''))
  }
}
