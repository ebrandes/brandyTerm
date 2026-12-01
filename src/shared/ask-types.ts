/** One decision a thread needs from the user. */
export interface AskQuestion {
  text: string
  options?: string[]
  /** options[0] is the option the agent recommends */
  recommended?: boolean
  /** what the thread was doing (its CONTEXTO: line); only the first question of a turn has it */
  context?: string
  /** why it needs this decision (MOTIVO:) */
  why?: string
  /** what each option leads to, in the order of `options` (EFEITOS:) */
  effects?: string[]
  /** the thread is rewriting a poor question: nothing shows it to the user yet */
  preparing?: boolean
}

/** A question answered without a reply to the thread, and what its closed card says. */
export interface AskClosed {
  question: string
  label: string
}

/** A question card in a chat: it routes the answer back to the thread. */
export interface AskRef {
  threadId: string
  /** the first question: the key that tells whether the card can still be answered */
  question: string
  options?: string[]
  recommended?: boolean
  context?: string
  why?: string
  effects?: string[]
  /** the thread that asks and what it is for, as they were when it asked */
  title?: string
  objective?: string
  /** the other questions of the same turn, answered together with the first */
  more?: AskQuestion[]
}
