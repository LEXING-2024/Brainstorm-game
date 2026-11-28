import type { LevelDef, PlacedProp, RunResult } from './types'

export function verdict(stars: number, net: number): { title: string; line: string } {
  if (stars >= 3) {
    return { title: '三星，烟道通了', line: '烟走得像你画的一样。这一关可以收了。' }
  }
  if (stars === 2) {
    return { title: '两星，烟到了', line: '路线是对的，就是漏了一点。再动一块挡板就够三星。' }
  }
  if (stars === 1) {
    return { title: '一星，勉强通了', line: '分够了，但烟有一半在逛烟道。' }
  }
  if (net > 0) {
    return { title: '过了烟，没过线', line: '净得分是正的，离一星还差一口气。' }
  }
  return { title: '烟自己找路去了', line: '这一局，烟把分数也一起带走了。' }
}

export function commentary(result: RunResult, level: LevelDef, props: PlacedProp[]): string {
  const pos = result.zones.filter((z) => z.zone.value > 0)
  const neg = result.zones.filter((z) => z.zone.value < 0)
  const negScore = neg.reduce((s, z) => s + z.score, 0)
  const heat = props.filter((p) => p.kind === 'heat').length
  const cold = props.filter((p) => p.kind === 'cold').length

  if (result.lostFraction > 0.45) {
    return '快一半的烟从顶部出口跑了。热源很努力，方向不太对——它把烟送出了烟道，不是送进格子。'
  }
  if (negScore <= -3) {
    return '正分格吃到了，负分格也吃饱了。冷源多按下去的那一下，正好把烟按进了红色里。'
  }
  if (result.stars >= 3 && result.capturedFraction > 0.55) {
    return '烟几乎全进了正分格，这条道算是画明白了。'
  }
  if (result.stars >= 3) {
    return '烟走得像你画的一样。热源推、冷源压、挡板拐弯，各干各的活。'
  }
  if (heat === 0 && result.stars >= 1) {
    return '一个热源都没放，全靠冷源和挡板把烟挤过去。烟是自己走下去的。'
  }
  if (cold === 0) {
    return '没有冷源，烟一路往上飘。想让它落进格子，得有人在上面按一下。'
  }
  const best = pos.slice().sort((a, b) => b.score - a.score)[0]
  if (best && best.mean > 0.35) {
    return `「${best.zone.label}」吃到了 ${Math.round(best.mean * 100)}% 的烟，剩下的都飘去别处了。`
  }
  if (props.length === 0) {
    return '什么都没放，烟只靠自己慢慢升。每关的地形都比烟聪明。'
  }
  return '烟进了格子，但没吃满。热源和冷源的位置还能再靠近目标一点。'
}

export function shareText(level: LevelDef, result: RunResult): string {
  const stars = '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars)
  return [
    `我在《脑洞大开》第 03 期《对流烟道》`,
    `第 ${level.id} 关「${level.name}」拿了 ${stars}，净得分 ${result.net > 0 ? '+' : ''}${result.net.toFixed(1)}。`,
    '热源往上推，冷源往下压，烟往哪走看你布局。',
  ].join('')
}
