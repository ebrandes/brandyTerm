// What the phone and the computer say about the mirrored browser. Pure.

/** the push topic of the live frames */
export const MIRROR_TOPIC = 'mirror'

/** one picture of the mirrored tab; width and height are the page's viewport in CSS pixels, the space of taps */
export type MirrorPush =
  | { t: 'frame'; tabId: number; data: string; width: number; height: number }
  | { t: 'end'; reason: string }

export const MIRROR_KEYS = ['Enter', 'Backspace', 'Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] as const
export type MirrorKey = (typeof MIRROR_KEYS)[number]

export type MirrorInput =
  | { type: 'tap'; x: number; y: number }
  | { type: 'scroll'; x: number; y: number; dx: number; dy: number }
  | { type: 'text'; text: string }
  | { type: 'key'; key: MirrorKey }

export interface MirrorTabs {
  tabs: { id: number; url: string; title: string; loading: boolean }[]
  activeId: number | null
  /** the tab this device is watching */
  watching: number | null
  canGoBack: boolean
  canGoForward: boolean
}
