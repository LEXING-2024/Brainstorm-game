/**
 * 第 04 期页面自检：无头 Chrome + CDP。
 * 用法：先启动 chrome --headless=new --remote-debugging-port=9222，
 * 再 npx tsx tools/yangliu-browser-check.mjs（本文件是 .mjs，直接 node 运行）。
 * 只用于开发期视觉/交互检查，不参与游戏运行。
 */
import { mkdirSync, writeFileSync } from 'node:fs'

const BASE = process.env.YL_BASE ?? 'http://127.0.0.1:5175'
const OUT = process.env.YL_OUT ?? 'C:/Users/28440/AppData/Local/Temp/yl-shots'
const VW = Number(process.env.YL_VW ?? 1920)
const VH = Number(process.env.YL_VH ?? 1080)
mkdirSync(OUT, { recursive: true })
const targets = await (await fetch('http://127.0.0.1:9222/json')).json()
const page = targets.find((t) => t.type === 'page')
if (!page) throw new Error('没有 page target')

const ws = new WebSocket(page.webSocketDebuggerUrl)
let seq = 0
const pending = new Map()
const events = []
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id)
    pending.delete(msg.id)
    if (msg.error) reject(new Error(JSON.stringify(msg.error)))
    else resolve(msg.result)
  } else if (msg.method) {
    events.push(msg)
    if (msg.method === 'Runtime.exceptionThrown') {
      console.log('EXCEPTION', JSON.stringify(msg.params.exceptionDetails).slice(0, 1200))
    }
    if (msg.method === 'Log.entryAdded') {
      console.log('LOG', msg.params.entry.level, msg.params.entry.text.slice(0, 800))
    }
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
  const res = await send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
    userGesture: true,
  })
    if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails))
  return res.result?.value
}
const shot = async (name) => {
  const res = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  const path = `${OUT}/${name}.png`
  writeFileSync(path, Buffer.from(res.data, 'base64'))
  console.log('SHOT', path)
}

await send('Page.enable')
await send('Runtime.enable')
await send('Log.enable')
await send('Emulation.setDeviceMetricsOverride', {
  width: VW,
  height: VH,
  deviceScaleFactor: 1,
  mobile: false,
})
await send('Page.navigate', { url: `${BASE}/games/yangliu/index.html?level=1` })
await sleep(1400)

console.log(
  'INIT',
  await evalJs(`({
    phase: document.body.dataset.phase,
    intro: document.getElementById('intro').className,
    canvas: [document.getElementById('stage').width, document.getElementById('stage').height],
    rect: document.getElementById('stage').getBoundingClientRect().toJSON(),
    slots: document.getElementById('slots').children.length,
    title: document.title,
  })`),
)
await shot('01-intro')

await evalJs(`document.getElementById('btn-intro-start').click()`)
await sleep(400)
console.log('PLACE', await evalJs(`({ phase: document.body.dataset.phase, intro: document.getElementById('intro').className })`))
await shot('02-empty-stage')

const canvasPixels = await evalJs(`(() => {
  const c = document.getElementById('stage');
  const x = c.getContext('2d');
  const pts = [[200, 100], [200, 380], [200, 500], [900, 120], [900, 300], [900, 500]];
  return { pts: pts.map(([a,b]) => Array.from(x.getImageData(a*2, b*2, 1, 1).data)), cw: c.width, ch: c.height };
})()`)
console.log('PIXELS', JSON.stringify(canvasPixels))

// 第一关参考解：暖流 (300, 420) + 风机 (620, 330) 朝东中风。
const ensureSlot = async (kind) => {
  const need = await evalJs(`!document.querySelector('.yl-slot[data-kind="${kind}"]')?.classList.contains('selected')`)
  if (need) await evalJs(`document.querySelector('.yl-slot[data-kind="${kind}"]').click()`)
  await sleep(120)
}
const slotState = async () =>
  evalJs(`({
    hint: document.getElementById('hintline').textContent,
    slots: [...document.querySelectorAll('.yl-slot')].map((s) => [s.dataset.kind, s.querySelector('.yl-slot-count')?.textContent, s.classList.contains('selected')]),
  })`)
const place = async (kind, x, y) => {
  await ensureSlot(kind)
  console.log(`PRE-${kind}`, await slotState())
  await evalJs(`(() => {
    const c = document.getElementById('stage');
    const r = c.getBoundingClientRect();
    const cx = r.left + ${x} / 1280 * r.width;
    const cy = r.top + ${y} / 640 * r.height;
    const opt = { bubbles: true, clientX: cx, clientY: cy, pointerId: 1, pointerType: 'mouse', buttons: 1 };
    c.dispatchEvent(new PointerEvent('pointermove', opt));
    c.dispatchEvent(new PointerEvent('pointerdown', opt));
    const up = { ...opt, buttons: 0 };
    c.dispatchEvent(new PointerEvent('pointerup', up));
    return true;
  })()`)
  await sleep(250)
  console.log(`POST-${kind}`, await slotState())
}
await place('warm', 300, 420)
await place('wind', 620, 330)
console.log(
  'PROPS',
  await evalJs(`({
    hint: document.getElementById('hintline').textContent,
    slots: [...document.querySelectorAll('.yl-slot')].map((s) => [s.dataset.kind, s.querySelector('.yl-slot-count')?.textContent, s.classList.contains('selected')]),
  })`),
)
await shot('03-placed')

await evalJs(`document.getElementById('btn-release').click()`)
let last = ''
for (let i = 0; i < 22; i++) {
  await sleep(1600)
  const st = await evalJs(`({
    phase: document.body.dataset.phase,
    clock: document.getElementById('clock-label').textContent,
    intro: document.getElementById('intro').classList.contains('show'),
    result: document.getElementById('result').classList.contains('show'),
    score: document.getElementById('hud-score').textContent,
    t: Math.round(performance.now()),
  })`)
  const line = JSON.stringify(st)
  if (line !== last) console.log('LOOP', line)
  last = line
  if (i === 2) await shot('04-releasing')
  if (i === 5) await shot('05-mid-release')
  if (st.result) break
}

console.log(
  'RESULT',
  await evalJs(`({
    phase: document.body.dataset.phase,
    result: document.getElementById('result').className,
    introClass: document.getElementById('intro').className,
    resultOpacity: getComputedStyle(document.getElementById('result')).opacity,
    introOpacity: getComputedStyle(document.getElementById('intro')).opacity,
    score: document.getElementById('res-score').textContent,
    headline: document.getElementById('res-headline').textContent,
    stars: document.getElementById('res-stars').textContent,
    zones: document.getElementById('res-zones').innerText,
    eff: document.getElementById('res-eff').textContent,
  })`),
)
await sleep(700)
// 无头 Chrome 在 backdrop-filter 覆盖层切换时偶发抓取旧合成帧，强制重绘一次再截图。
await evalJs(`(() => {
  const r = document.getElementById('result');
  r.classList.remove('show');
  void r.offsetWidth;
  r.classList.add('show');
  return true;
})()`)
await sleep(450)
await shot('06-result')

await evalJs(`document.getElementById('btn-result-map').click()`)
await sleep(400)
console.log(
  'MAP',
  await evalJs(`(() => {
    const c = document.querySelector('.yl-map-panel');
    const r = c.getBoundingClientRect();
    return { rect: r.toJSON(), scroll: [c.scrollHeight, c.clientHeight], total: document.getElementById('map-total').textContent };
  })()`),
)
await shot('07-map')

const save = await evalJs(`localStorage.getItem('bnd:yangliu:progress:v1')`)
console.log('SAVE', save)

ws.close()
