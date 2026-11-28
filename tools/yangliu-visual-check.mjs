/**
 * 第 04 期关卡剖面巡检：逐关截图，检查地形、目标区、海面与道具槽。
 * 用法：先启动 5175 端口的 Vite 和 9222 端口的无头 Chrome，
 * 再 node tools/yangliu-visual-check.mjs [关卡编号，逗号分隔]。
 * 只用于开发期视觉检查，不参与游戏运行。
 */
import { mkdirSync, writeFileSync } from 'node:fs'

const BASE = process.env.YL_BASE ?? 'http://127.0.0.1:5175'
const OUT = process.env.YL_OUT ?? 'C:/Users/28440/AppData/Local/Temp/yl-shots/levels'
const levels = (process.argv[2] ?? '1,2,3,4,5,6,7,8,9').split(',').map(Number).filter(Boolean)
mkdirSync(OUT, { recursive: true })

const targets = await (await fetch('http://127.0.0.1:9222/json')).json()
const page = targets.find((t) => t.type === 'page')
if (!page) throw new Error('没有 page target')

const ws = new WebSocket(page.webSocketDebuggerUrl)
let seq = 0
const pending = new Map()
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id)
    pending.delete(msg.id)
    if (msg.error) reject(new Error(JSON.stringify(msg.error)))
    else resolve(msg.result)
  } else if (msg.method === 'Runtime.exceptionThrown') {
    console.log('EXCEPTION', JSON.stringify(msg.params.exceptionDetails).slice(0, 800))
  }
})
await new Promise((r) => ws.addEventListener('open', r, { once: true }))

const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const evalJs = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
  if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails))
  return res.result?.value
}
const shot = async (name) => {
  const res = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(res.data, 'base64'))
}

await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
await send('Page.navigate', { url: `${BASE}/games/yangliu/index.html?level=1` })
await sleep(1300)

// 开发期直接铺满存档，跳过解锁链，逐关检查剖面。
await evalJs(`(() => {
  const levels = {};
  for (let i = 1; i <= 9; i++) levels[i] = { stars: 3, best: 100, plays: 1 };
  localStorage.setItem('bnd:yangliu:progress:v1', JSON.stringify({ levels, achievements: [], plays: 9 }));
  return true;
})()`)

for (const id of levels) {
  await send('Page.navigate', { url: `${BASE}/games/yangliu/index.html?level=${id}` })
  await sleep(1300)
  await evalJs(`document.getElementById('btn-intro-start').click()`)
  await sleep(500)
  const info = await evalJs(`({
    title: document.getElementById('intro-name').textContent,
    phase: document.body.dataset.phase,
    zone: document.getElementById('hud-zone')?.textContent ?? '',
    slots: [...document.querySelectorAll('.yl-slot')].map((s) => s.dataset.kind),
  })`)
  console.log('LEVEL', id, JSON.stringify(info))
  await shot(`level-${String(id).padStart(2, '0')}`)
}

ws.close()
console.log('DONE', OUT)
