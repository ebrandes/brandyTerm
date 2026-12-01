import type { AskQuestion } from './ask-types.ts'

/** A thread's question shows at most this many options. */
export const MAX_ASK_OPTIONS = 6

const MAX_TEXT = 240
const LEADING = /^[*★]\s*/
const TRAILING = /\s*\((recomendad[oa])\)\s*$/i

/**
 * Parses the `OPCOES:` line of a thread question ("a | *b | c"). The agent marks the
 * option it recommends with a leading `*` (or a trailing "(recomendada)"): that option
 * moves to the top and `recommended` is true. Without a marker the original order stays.
 * Only the first marked option counts; markers on the others are dropped.
 * `rawEffects` (the `EFEITOS:` line) pairs with the options by position and moves with them;
 * it is dropped unless there is exactly one effect per option.
 */
export function parseOptions(raw: string, rawEffects?: string): Choices {
  const parts = raw.split('|')
  const effects = rawEffects?.split('|').map((e) => e.trim().replace(LEADING, ''))
  const paired = effects?.length === parts.length && effects.every(Boolean)
  const items: Choice[] = []
  for (const [i, part] of parts.entries()) {
    const t = part.trim()
    const marked = LEADING.test(t) || TRAILING.test(t)
    const label = t.replace(LEADING, '').replace(TRAILING, '').trim()
    if (label) items.push({ label, marked, effect: paired ? effects[i] : undefined })
  }
  return rankOptions(items)
}

export interface Choice {
  label: string
  marked: boolean
  effect?: string
}

export interface Choices {
  options: string[]
  recommended: boolean
  effects?: string[]
}

/** Puts the first marked option on top and caps the list. */
export function rankOptions(items: Choice[]): Choices {
  const ranked = [...items]
  const pick = ranked.findIndex((i) => i.marked)
  if (pick >= 0) ranked.unshift(...ranked.splice(pick, 1))
  const shown = ranked.slice(0, MAX_ASK_OPTIONS)
  const effects = shown.every((i) => i.effect) ? shown.map((i) => i.effect!) : undefined
  return { options: shown.map((i) => i.label), recommended: pick >= 0, ...(effects ? { effects } : {}) }
}

export function cap(text: string): string {
  return text.length > MAX_TEXT ? text.slice(0, MAX_TEXT - 1) + '…' : text
}

/** A question with its texts capped; the keys of absent choices are left out or undefined. */
export function question(text: string, choices?: Choices): AskQuestion {
  const options = choices?.options.length ? choices.options.map(cap) : undefined
  return {
    text: cap(text.trim()),
    options,
    ...(options && choices?.recommended ? { recommended: true } : {}),
    ...(options && choices?.effects ? { effects: choices.effects.map(cap) } : {})
  }
}
