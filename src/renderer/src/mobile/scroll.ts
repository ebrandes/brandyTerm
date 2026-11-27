// Following output that keeps arriving, and telling whether the phone keyboard is up. Pure.

/** how far from the end still counts as being at the end */
const SLACK = 40
/** the browser bars move by less than this; the keyboard takes more */
const KEYBOARD_MIN = 150

export const atBottom = (top: number, height: number, total: number): boolean => total - top - height <= SLACK

export const keyboardOpen = (page: number, visible: number): boolean => page - visible > KEYBOARD_MIN
