// Esc in the message box: the first press arms, a second one soon after cancels the running thread. Pure.

export const ESC_WINDOW_MS = 2_000

export interface EscArmed {
  target: string
  at: number
}

export interface EscInput {
  key: string
  /** an input method is composing: Esc belongs to it */
  composing: boolean
  /** the key is being held down */
  repeat: boolean
  now: number
  /** the running thread Esc would cancel; undefined when there is none */
  target?: string
  armed?: EscArmed
}

export type EscResult = { action: 'none' } | { action: 'cancel' } | { action: 'arm'; armed: EscArmed }

export function escPress({ key, composing, repeat, now, target, armed }: EscInput): EscResult {
  if (key !== 'Escape' || composing || repeat || !target) return { action: 'none' }
  if (armed?.target === target && now - armed.at <= ESC_WINDOW_MS) return { action: 'cancel' }
  return { action: 'arm', armed: { target, at: now } }
}
