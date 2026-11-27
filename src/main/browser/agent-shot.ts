// The screenshot the agent sees: a JPEG file the gateway reads (an image would not fit on a socket line).
import type { NativeImage } from 'electron'
import { chmodSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describeTab } from './agent-tabs.ts'
import type { Args, Live, ShotDeps } from './agent-types.ts'
import { within } from './agent-wait.ts'
import { acquire, send } from './debugger-hub.ts'

const MAX_WIDTH = 1280
const MAX_BYTES = 700_000
/** a very tall page is cut here, in CSS pixels */
const MAX_HEIGHT = 8000
const KEEP = 20

/** shrinks until the file is small enough to hand to a model */
export function encode(image: NativeImage): { jpeg: Buffer; width: number; height: number } {
  let width = Math.min(image.getSize().width, MAX_WIDTH)
  for (;;) {
    const sized = width < image.getSize().width ? image.resize({ width, quality: 'good' }) : image
    for (const quality of [80, 65, 50]) {
      const jpeg = sized.toJPEG(quality)
      if (jpeg.length <= MAX_BYTES || (quality === 50 && width <= 480)) return { jpeg, ...sized.getSize() }
    }
    width = Math.round(width * 0.75)
  }
}

async function protocolShot(live: Live, deps: ShotDeps, full: boolean, signal: AbortSignal): Promise<NativeImage> {
  await acquire(live.wc, 'agent')
  let params: Record<string, unknown> = { format: 'png' }
  if (full) {
    const m = (await within(send(live.wc, 'Page.getLayoutMetrics'), 10_000, signal)) as { cssContentSize: { width: number; height: number } }
    const { width, height } = m.cssContentSize
    params = { ...params, captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.min(height, MAX_HEIGHT), scale: 1 } }
  }
  const out = (await within(send(live.wc, 'Page.captureScreenshot', params), 20_000, signal, 'A captura não respondeu a tempo.')) as { data: string }
  return deps.imageFrom(Buffer.from(out.data, 'base64'))
}

const files = new Map<string, string[]>()
let counter = 0

function save(dir: string, jpeg: Buffer): string {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const path = join(dir, `shot-${Date.now()}-${++counter}.jpg`)
  writeFileSync(path, jpeg, { mode: 0o600 })
  chmodSync(path, 0o600)
  const kept = files.get(dir) ?? []
  files.set(dir, kept)
  kept.push(path)
  while (kept.length > KEEP) rmSync(kept.shift() as string, { force: true })
  return path
}

export async function screenshot(live: Live, args: Args, deps: ShotDeps, signal: AbortSignal): Promise<unknown> {
  const full = args.full_page === true
  let image: NativeImage | null = null
  // a page that is not on screen may give nothing here: the protocol still renders it
  if (!full) image = await within(live.wc.capturePage(), 5000, signal).catch(() => null)
  if (!image || image.isEmpty()) image = await protocolShot(live, deps, full, signal)
  if (image.isEmpty()) throw new Error('A captura veio vazia. Tente de novo depois de browser_wait.')
  const { jpeg, width, height } = encode(image)
  return { image: save(deps.dir, jpeg), width, height, ...describeTab(live.tab) }
}
