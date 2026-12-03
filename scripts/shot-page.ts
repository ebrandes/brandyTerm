// What the screenshot scripts share: driving the page of a hidden instance.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** a minimal DevTools protocol client for the app's page */
export async function connect(port: number) {
  let url: string | undefined
  for (let i = 0; i < 100 && !url; i++) {
    await sleep(300)
    const pages = (await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).catch(() => [])) as { type: string; webSocketDebuggerUrl: string }[]
    url = pages.find((p) => p.type === 'page')?.webSocketDebuggerUrl
  }
  if (!url) throw new Error('a instância não abriu a porta de depuração')
  const ws = new WebSocket(url)
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail })
  let id = 0
  const waiting = new Map<number, (m: any) => void>()
  ws.onmessage = (e) => { const m = JSON.parse(String(e.data)); waiting.get(m.id)?.(m) }
  const send = (method: string, params: object = {}, wait = 20_000) =>
    new Promise<any>((ok, fail) => {
      const timer = setTimeout(() => fail(new Error(`${method} não respondeu`)), wait)
      waiting.set(++id, (m) => (clearTimeout(timer), m.error ? fail(new Error(m.error.message)) : ok(m.result)))
      ws.send(JSON.stringify({ id, method, params }))
    })
  // a window that never shows only hands out a frame when asked beyond the viewport, and only a new one
  // after its size changes: each capture asks for a height of its own
  let height = 940
  const capture = async (file: string) => {
    let shot: { data: string } | undefined
    for (let tries = 1; !shot; tries++) {
      await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: ++height, deviceScaleFactor: 1, mobile: false })
      await sleep(600)
      shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }, 8000).catch((e) => {
        if (tries === 4) throw e
        console.log('captura repetida:', file)
        return undefined
      })
    }
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, Buffer.from(shot.data, 'base64'))
    console.log(file)
  }
  const evaluate = async (expression: string) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value
  const until = async (expression: string) => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(expression)) return
      await sleep(200)
    }
    throw new Error(`não apareceu: ${expression}`)
  }
  return { send, capture, evaluate, until, close: () => ws.close() }
}
