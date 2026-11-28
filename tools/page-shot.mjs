/** 通用页面截图（开发期用）：node tools/page-shot.mjs <url> <out.png> [宽] [高] [等待ms] [滚动到选择器] [依次点击选择器,分隔] */
import { writeFileSync } from 'node:fs'

const [url, out, w = '1920', h = '1080', wait = '1500', scroll = '', clicks = ''] = process.argv.slice(2)
if (!url || !out) throw new Error('用法: node tools/page-shot.mjs <url> <out.png> [宽] [高] [等待ms]')
const targets = await (await fetch('http://127.0.0.1:9222/json')).json()
const page = targets.find((t) => t.type === 'page')
if (!page) throw new Error('没有 page target')
const ws = new WebSocket(page.webSocketDebuggerUrl)
let seq = 0
const pending = new Map()
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id)
    pending.delete(m.id)
    m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result)
  }
})
await new Promise((r) => ws.addEventListener('open', r, { once: true }))
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: 1, mobile: false })
await send('Page.navigate', { url })
await new Promise((r) => setTimeout(r, +wait))
if (scroll) {
  await send('Runtime.evaluate', {
    expression: `document.querySelector(${JSON.stringify(scroll)})?.scrollIntoView({ block: 'start' }); true`,
    userGesture: true,
  })
  await new Promise((r) => setTimeout(r, 500))
}
for (const sel of clicks.split(',').filter(Boolean)) {
  await send('Runtime.evaluate', {
    expression: `document.querySelector(${JSON.stringify(sel)})?.click(); true`,
    userGesture: true,
  })
  await new Promise((r) => setTimeout(r, 350))
}
const res = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
writeFileSync(out, Buffer.from(res.data, 'base64'))
console.log('SHOT', out)
ws.close()
