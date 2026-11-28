/**
 * 结算文案：一句主吐槽 + 一句 AI 心理。
 * 梗必须长在物理上：封错门、回风、闷罐、吸风机白给。
 */
import type { RoundResult } from './types'

export function resultTitle(r: RoundResult): string {
  if (r.tie) return '平局'
  return r.win ? '你赢了' : '你输了'
}

export function resultSub(r: RoundResult): string {
  if (r.breaker === 'peak') {
    return `无烟区都是 ${r.player.toFixed(1)}，看末段峰值：你 ${r.playerPeak.toFixed(1)}，AI ${r.aiPeak.toFixed(1)}。`
  }
  if (r.breaker === 'room') {
    return `无烟区和峰值都打平，看全屋烟量：你 ${r.playerRoom.toFixed(1)}，AI ${r.aiRoom.toFixed(1)}。`
  }
  if (r.breaker === 'door') {
    return `无烟区、峰值、全屋都打平，看门洞区：你 ${r.playerDoor.toFixed(1)}，AI ${r.aiDoor.toFixed(1)}。`
  }
  if (r.breaker === 'draw') {
    return `无烟区、峰值、全屋、门洞区全部打平。这局连烟都懒得偏心。`
  }
  return r.win
    ? `你的无烟区 ${r.player.toFixed(1)}，AI ${r.ai.toFixed(1)}，赢了 ${r.margin.toFixed(1)} 分。`
    : `AI 的无烟区 ${r.ai.toFixed(1)}，你的 ${r.player.toFixed(1)}，差了 ${r.margin.toFixed(1)} 分。`
}

/** 主吐槽。按优先级挑一句，别每次都「再接再厉」。 */
export function commentary(r: RoundResult): string {
  const bothSealed =
    r.playerBoardDoor >= 0 &&
    r.aiBoardDoor >= 0 &&
    r.playerBoardDoor !== r.aiBoardDoor &&
    r.playerRoom > 35 &&
    r.aiRoom > 35
  if (bothSealed) {
    return '两个门都被封死，两间房先后变成闷罐——无烟区还没事，缓冲区先成了烟灰缸。'
  }
  if (r.selfSealed && !r.win) {
    return '你保护得很好，就是保护的是烟。挡板封的是自己的烟囱，不是无烟区。'
  }
  if (r.selfSealed && r.win) {
    return '你把自家烟囱封了，烟全回屋里；无烟区居然还赢，说明对面更惨。'
  }
  if (r.win && r.player < 3) {
    return '无烟区几乎没烟。你把烟全赶进缓冲区，入口和回风缝都守住了。'
  }
  if (r.win && r.filtered.player > 18) {
    return '吸风机今天不白给：它守在无烟区里，滤芯真吃掉了一大口。'
  }
  if (r.win && r.margin <= 2) {
    return '就差一口烟。你赢在无烟区，不是赢在肺活量。'
  }
  if (r.win && r.playerRoom > 70) {
    return '无烟区赢了，但整间房已经成桑拿房。奖杯上全是烟味。'
  }
  if (!r.win && !r.tie && r.ai < 3) {
    return '对面的无烟区几乎没烟，你输得没脾气。'
  }
  if (!r.win && !r.tie && r.player > 3) {
    return '无烟区被灌穿了。门没守住，入口也没堵，烟全进去开派对。'
  }
  if (!r.win && !r.tie && r.playerPushing && r.playerChimney >= 0) {
    return `${r.playerChimney + 1} 号门是你自己选的主烟囱，对面一封，烟就回头灌进无烟区了。`
  }
  if (r.tie) {
    return '无烟区一样，只能看峰值和全屋。谁把烟摊得更开，谁输。'
  }
  if (r.win) {
    return r.margin > 5
      ? '这不是险胜，这是把对面按在烟灰缸里，自己的无烟区还干干净净。'
      : '你赢在把烟挡在无烟区外，而不是留在屋里慢慢吸。'
  }
  return '你输在烟走的路太短：还没到门，就先钻进无烟区了。'
}

/** AI 心理独白：用它自己的布置解释它为什么这么打 */
export function aiMind(r: RoundResult): string {
  return r.aiMind
}

export function shareText(r: RoundResult): string {
  const head = r.tie ? '我和 AI 打平了' : r.win ? '我赢了 AI' : '我输给了 AI'
  return `《无烟区》${head}：无烟区 ${r.player.toFixed(1)} : ${r.ai.toFixed(1)}（${r.difficulty === 'easy' ? '简单' : r.difficulty === 'normal' ? '普通' : '困难'}）\n你保护得很好，就是保护的是烟。`
}
