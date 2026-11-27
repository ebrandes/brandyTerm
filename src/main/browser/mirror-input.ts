// Turns what the phone sends (tap, scroll, typing, key) into DevTools input commands. Nothing here is logged: typed
// text may be a password. Pure.
import type { CdpCommand } from '../../shared/browser-emulation.ts'
import { MIRROR_KEYS, type MirrorKey } from '../../shared/remote/mirror.ts'

const MAX_COORD = 20_000
const MAX_DELTA = 4000
export const MAX_TEXT = 4000

const KEY_CODES: Record<MirrorKey, number> = {
  Enter: 13, Backspace: 8, Tab: 9, Escape: 27, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39
}

const bad = (): never => { throw new Error('Entrada inválida') }
const num = (v: unknown, min: number, max: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : bad()

const mouse = (type: string, x: number, y: number, extra: Record<string, unknown> = {}): CdpCommand =>
  ['Input.dispatchMouseEvent', { type, x, y, ...extra }]

export function inputCommands(input: unknown): CdpCommand[] {
  if (typeof input !== 'object' || input === null) return bad()
  const i = input as Record<string, unknown>
  if (i.type === 'text') {
    if (typeof i.text !== 'string' || !i.text || i.text.length > MAX_TEXT) return bad()
    return [['Input.insertText', { text: i.text }]]
  }
  if (i.type === 'key') {
    const key = MIRROR_KEYS.find(k => k === i.key) ?? bad()
    const code = KEY_CODES[key]
    const base = { key, code: key, windowsVirtualKeyCode: code, nativeVirtualKeyCode: code }
    // Enter needs its character, or forms are not submitted
    const down = key === 'Enter' ? { type: 'keyDown', ...base, text: '\r' } : { type: 'rawKeyDown', ...base }
    return [['Input.dispatchKeyEvent', down], ['Input.dispatchKeyEvent', { type: 'keyUp', ...base }]]
  }
  const x = num(i.x, 0, MAX_COORD)
  const y = num(i.y, 0, MAX_COORD)
  if (i.type === 'tap') {
    const click = { button: 'left', clickCount: 1 }
    return [mouse('mouseMoved', x, y), mouse('mousePressed', x, y, click), mouse('mouseReleased', x, y, click)]
  }
  if (i.type === 'scroll') {
    return [mouse('mouseWheel', x, y, { deltaX: num(i.dx, -MAX_DELTA, MAX_DELTA), deltaY: num(i.dy, -MAX_DELTA, MAX_DELTA) })]
  }
  return bad()
}
