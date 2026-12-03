/**
 * Screenshots of file links, from a hidden instance with synthetic data: the context menu in a chat
 * (out.png) and the preview opened from a summary (-md.png, -image.png, -pdf.png, -none.png), walking
 * its files and zooming. Usage: npm run build && node scripts/shot-file-link.ts [out.png]
 */
import { spawn } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { electronBinary } from './perf/electron-bin.ts'
import { writeSeed } from './perf/seed-state.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = resolve(process.argv[2] ?? join(root, 'docs/analise/file-link-menu.png'))
const PORT = 9333
const ICON = 'resources/icon.png'
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function seed(data: string): void {
  const state = join(data, 'brandyterm-state.json')
  writeSeed(state, { projects: 1, threads: 3, messages: 4 })
  const project = join(data, 'project-0')
  for (const dir of ['docs', 'capas']) mkdirSync(join(project, dir), { recursive: true })
  writeFileSync(join(project, 'docs/relatorio.md'), '# Relatório\n')
  writeFileSync(join(project, 'capas/capa.png'), Buffer.from(PNG, 'base64'))
  const saved = JSON.parse(readFileSync(state, 'utf8'))
  const chat = saved.projects[0].messages
  Object.assign(chat[chat.length - 1], {
    author: 'coordinator',
    time: new Date().toISOString(),
    text: [
      'Arquivos desta entrega:',
      '- relatório: `docs/relatorio.md`',
      `- capa: \`${join(project, 'capas', 'capa.png')}\``,
      `- pelo endereço: [capa](${pathToFileURL(join(project, 'capas/capa.png')).href})`,
      '- sumiu: `docs/nao-existe.txt`'
    ].join('\n'),
    summaries: [{ agent: 'claude', title: 'Resumo', text: ['Escrevi o plano.', ...seedOutside(data).map((f) => `- Onde: \`${f}\``)].join('\n') }]
  })
  writeFileSync(state, JSON.stringify(saved), 'utf8')
}

/** a one-page PDF with a line of text */
function pdf(line: string): string {
  const stream = `BT /F1 28 Tf 60 740 Td (${line}) Tj ET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ]
  let body = '%PDF-1.4\n'
  const at = objects.map((o, i) => {
    const offset = body.length
    body += `${i + 1} 0 obj\n${o}\nendobj\n`
    return `${String(offset).padStart(10, '0')} 00000 n \n`
  })
  return `${body}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`
}

/** the files a summary names, all outside the project folder */
function seedOutside(data: string): string[] {
  const dir = join(data, 'fora')
  mkdirSync(dir, { recursive: true })
  const files = ['PLANO-PIPELINE-3D.md', 'logo.png', 'manual.pdf', 'dados.bin'].map((f) => join(dir, f))
  writeFileSync(files[0], '# Plano do pipeline 3D\n\nTexto **formatado** na prévia.\n\n| etapa | estado |\n| --- | --- |\n| modelagem | feita |\n\n![logo](logo.png)\n')
  copyFileSync(join(root, ICON), files[1])
  writeFileSync(files[2], pdf('Manual em PDF dentro da previa'))
  writeFileSync(files[3], Buffer.from([0, 1, 2, 3]))
  return files
}

/** a minimal DevTools protocol client for the app's page */
async function connect() {
  let url: string | undefined
  for (let i = 0; i < 100 && !url; i++) {
    await sleep(300)
    const pages = (await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).catch(() => [])) as { type: string; webSocketDebuggerUrl: string }[]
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

/** how far Chromium's PDF viewer has zoomed: it lives in a target of its own */
async function viewerZoom(): Promise<string> {
  await sleep(2500)
  const targets = (await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json())) as { type: string; webSocketDebuggerUrl: string }[]
  const viewer = targets.find((t) => t.type === 'webview')
  if (!viewer) return 'visor não encontrado'
  const ws = new WebSocket(viewer.webSocketDebuggerUrl)
  await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail })
  const got = new Promise<string>((ok) => {
    const timer = setTimeout(() => ok('visor não respondeu'), 5000)
    ws.onmessage = (e) => (clearTimeout(timer), ok(JSON.parse(String(e.data)).result.result.value))
  })
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { returnByValue: true, expression: "Math.round(document.querySelector('pdf-viewer').viewport_.getZoom() * 100) + '%'" } }))
  const zoom = await got
  ws.close()
  return zoom
}

/** opens the first file of the summary and walks the others with the arrows, zooming on the way */
async function preview(page: Awaited<ReturnType<typeof connect>>): Promise<void> {
  const press = async (key: string, code: number, modifiers = 0) => {
    for (const type of ['rawKeyDown', 'keyUp']) await page.send('Input.dispatchKeyEvent', { type, key, windowsVirtualKeyCode: code, modifiers })
    await sleep(300)
  }
  const header = `[...document.querySelectorAll('.art-head .art-count')].map((c) => c.textContent).join(' · ') + ' | desligados: ' + [...document.querySelectorAll('.art-nav button:disabled')].map((b) => b.textContent.trim()).join(',')`
  const shoot = async (name: string, ready: string) => {
    await page.until(ready)
    await sleep(1500)
    console.log(name, await page.evaluate(header))
    await page.capture(out.replace(/\.png$/, `-${name}.png`))
  }
  // a window that never shows cannot finish a frame with a backdrop blur or a fade running
  await page.evaluate(`document.head.insertAdjacentHTML('beforeend', '<style>.art-back { backdrop-filter: none; animation: none }</style>')`)
  await page.evaluate(`(document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })), document.querySelector('.ctx-menu')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), document.querySelector('.summary a.file-link').click())`)
  await shoot('md', `!!document.querySelector('.art-content .rich h1') && document.querySelector('.art-content img')?.naturalWidth > 0`)
  await press('ArrowLeft', 37)
  console.log('antes do primeiro:', await page.evaluate(header))
  await press('ArrowRight', 39)
  await page.until(`document.querySelector('.art-zoombox img')?.naturalWidth > 0`)
  const width = `document.querySelector('.art-zoombox img').offsetWidth`
  console.log('imagem em 100%:', await page.evaluate(width))
  await press('=', 187, 2)
  await press('=', 187, 2)
  console.log('imagem após Ctrl+= duas vezes:', await page.evaluate(width))
  await shoot('image', `!!document.querySelector('.art-zoombox img')`)
  await press('ArrowRight', 39)
  await shoot('pdf', `!!document.querySelector('iframe.art-pdf')`)
  // a capture sizes the viewer to the whole window: its zoom is only true without that override
  await page.send('Emulation.clearDeviceMetricsOverride')
  const frame = `(() => { const f = document.querySelector('iframe.art-pdf'); return f.offsetWidth + ' de ' + f.parentElement.clientWidth })()`
  const measure = async (label: string) => console.log(label, 'quadro', await page.evaluate(frame), '| zoom do visor', await viewerZoom())
  await measure('PDF em 100%:')
  for (let notch = 0; notch < 3; notch++) await page.evaluate(`dispatchEvent(new WheelEvent('wheel', { ctrlKey: true, deltaY: -100, cancelable: true }))`)
  await measure('PDF após Ctrl+roda:')
  await press('0', 48, 2)
  await measure('PDF no tamanho original:')
  await press('ArrowRight', 39)
  await press('ArrowRight', 39)
  await page.until(`!!document.querySelector('.art-nopreview button')`)
  await page.evaluate(`document.querySelector('.art-nopreview button').click()`)
  await shoot('none', `!!document.querySelector('.art-nopreview .art-error')`)
}

const data = mkdtempSync(join(tmpdir(), 'brandy-shot-'))
seed(data)
const env = { ...process.env }
// a run started from inside the app must not inherit its switches
for (const key of Object.keys(env)) if (key.startsWith('BRANDY_') || key.startsWith('ELECTRON_')) delete env[key]
const child = spawn(electronBinary(root, true), ['.', `--remote-debugging-port=${PORT}`], {
  cwd: root, env: { ...env, BRANDY_HIDDEN: '1', BRANDY_USER_DATA: data }, stdio: 'ignore'
})
const exited = new Promise((r) => child.on('exit', r))
try {
  const page = await connect()
  await page.until(`!!document.querySelector('a.file-link.missing') && document.querySelectorAll('.bubble a.file-link:not(.missing)').length >= 3`)
  await sleep(800)
  await page.evaluate(`(() => {
    // the capture resizes the page for one frame, which would close the menu
    for (const name of ['resize', 'blur']) addEventListener(name, (e) => e.stopImmediatePropagation(), true)
    const links = [...document.querySelectorAll('.bubble a.file-link:not(.missing)')]
    const link = links[links.length - 3]
    link.scrollIntoView({ block: 'center' })
    const box = link.getBoundingClientRect()
    link.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: box.right + 360, clientY: box.top - 20 }))
  })()`)
  await page.until(`!!document.querySelector('.ctx-menu')`)
  console.log(await page.evaluate(`[...document.querySelectorAll('.ctx-item')].map((b) => b.textContent).join(' | ')`))
  // the missing link says so beside itself
  await page.evaluate(`[...document.querySelectorAll('.bubble a.file-link.missing')].pop().click()`)
  await page.until(`!!document.querySelector('.file-link-error')`)
  await page.capture(out)
  await preview(page)
  page.close()
} finally {
  // only ever this process: the user's own app keeps running
  child.kill()
  await exited
  rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
