// Long conversations render only their end. Every row parses markdown, so opening hundreds at once
// freezes the screen; the older ones come in when asked for.

/** rows shown when a conversation opens */
export const FIRST_ROWS = 60
/** rows added by each "Mostrar anteriores" */
export const MORE_ROWS = 120

/** how many of the oldest messages are left out when a conversation opens */
export const hiddenAtOpen = (total: number): number => Math.max(0, total - FIRST_ROWS)

/**
 * How many stay left out now. Messages that arrive later don't push older rows out from under the
 * reader; a shorter history (rewritten or trimmed) never leaves the window empty.
 */
export const hiddenNow = (hidden: number, total: number): number => Math.min(hidden, hiddenAtOpen(total))

export const showMore = (hidden: number): number => Math.max(0, hidden - MORE_ROWS)
