// What the button at the corner of the message box does. Pure.

/** a double click on send must not cancel what it has just sent */
export const STOP_GUARD_MS = 500

export type SendMode = 'stop' | 'send'

export interface SendModeInput {
  /** there is a run this box can cancel */
  stoppable: boolean
  draft: string
  /** pending attachments */
  files: number
}

export const sendMode = ({ stoppable, draft, files }: SendModeInput): SendMode => (stoppable && !draft.trim() && !files ? 'stop' : 'send')

/** true while a click on a button that has just turned into stop is ignored */
export const stopGuarded = (since: number, now: number): boolean => now - since < STOP_GUARD_MS
