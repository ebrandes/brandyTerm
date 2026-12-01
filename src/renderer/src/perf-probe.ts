// Drives the page during a measuring run (scripts/perf/run.ts): opens threads and types, and reports
// the times as "[perf] " console lines. Loaded only when the page has ?perf=.
const report = (data: object) => console.log(`[perf] ${JSON.stringify(data)}`)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** resolves once the next frame is painted */
const painted = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)))

async function until<T>(what: string, find: () => T | null | undefined | false, ms = 60_000): Promise<T> {
  const end = performance.now() + ms
  for (;;) {
    const found = find()
    if (found) return found
    if (performance.now() > end) throw new Error(`perf probe: ${what} não apareceu`)
    await sleep(20)
  }
}

const card = (title: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('.tcard-open')].find((b) => b.textContent === title)

const rows = () => document.querySelectorAll('.chat-scroll .row').length

function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0
}

const LONG = 'Thread longa'

/** opens and closes the long thread a few times: click to painted frame */
async function longList() {
  const open: number[] = []
  const close: number[] = []
  let shown = 0
  let nodes = 0
  for (let i = 0; i < 6; i++) {
    const button = await until('thread longa', () => card(LONG))
    const before = rows()
    let start = performance.now()
    button.click()
    await painted()
    await until('mensagens', () => rows() !== before)
    await painted()
    open.push(performance.now() - start)
    await sleep(800)
    shown = rows()
    nodes = document.getElementsByTagName('*').length
    start = performance.now()
    card(LONG)!.click()
    await painted()
    close.push(performance.now() - start)
    await sleep(800)
  }
  return { openMs: quantile(open, 0.5), openMaxMs: quantile(open, 1), closeMs: quantile(close, 0.5), rows: shown, nodes }
}

/** types into the composer like a person: one character, wait, next */
async function type(chars: number) {
  const box = await until('composer', () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label^="Mensagem para"]'))
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
  const text = 'a leitura do estado precisa ficar rapida mesmo com muitas threads abertas. '
  const js: number[] = []
  const frame: number[] = []
  box.focus()
  for (let i = 0; i < chars; i++) {
    const next = box.value + text[i % text.length]
    const start = performance.now()
    setValue.call(box, next)
    box.dispatchEvent(new Event('input', { bubbles: true }))
    // React commits a typed character in a microtask; reading the layout adds what the paint will need
    await Promise.resolve()
    void box.scrollHeight
    js.push(performance.now() - start)
    await painted()
    frame.push(performance.now() - start)
    await sleep(40)
  }
  setValue.call(box, '')
  box.dispatchEvent(new Event('input', { bubbles: true }))
  return { jsP50: quantile(js, 0.5), jsP95: quantile(js, 0.95), frameP50: quantile(frame, 0.5), frameP95: quantile(frame, 0.95) }
}

async function openThread(title: string) {
  ;(await until(title, () => card(title))).click()
  await painted()
}

export async function runProbe(scenario: string): Promise<void> {
  await until('interface', () => document.querySelector('.sidebar'))
  await painted()
  report({ mark: 'renderer.ready' })
  try {
    // watching a running thread while the others stream
    if (scenario === 'load' || scenario === 'soak') await openThread('Carga sintética 1')
    if (scenario === 'longlist') {
      await sleep(3000)
      report({ probe: await longList(), done: true })
    }
    if (scenario === 'typing') {
      await sleep(3000)
      const chat = await type(150)
      await openThread(LONG)
      await sleep(1500)
      report({ probe: { chat, long: await type(150) }, done: true })
    }
    if (scenario === 'typing-load') {
      await openThread('Carga sintética 1')
      await sleep(5000)
      report({ probe: { load: await type(250) }, done: true })
    }
  } catch (e) {
    report({ error: String(e), done: true })
  }
}
