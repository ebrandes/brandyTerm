// Threads talking to each other: the limits and the text of a message from one thread to another.
import type { Thread } from './types.ts'

/** messages one pair of threads may exchange, both ways together (3 round trips) */
export const MAX_PEER_MESSAGES = 6
/** messages one turn of a thread may send */
export const PEER_PER_TURN = 3
export const PEER_TEXT_MAX = 4000

const HEAD = /^\[Mensagem da thread “([^”\n]{1,80})”\]/

/** what the receiving thread reads: who wrote, the text, and how to answer */
export function peerText(fromTitle: string, text: string, left: number): string {
  const body = text.trim().slice(0, PEER_TEXT_MAX)
  const reply = left > 0
    ? `Para responder, use message_thread com to="${fromTitle}" (restam ${left} mensagens neste par). Responda só com conteúdo e depois encerre o turno.`
    : 'Este par de threads esgotou as mensagens: não há como responder por aqui. Encerre com PENDENTE: dizendo o que ficou sem acordo.'
  return `[Mensagem da thread “${fromTitle}”]\n${body}\n\n(${reply})`
}

/** the title of the thread that wrote a peer message, or undefined for any other text */
export const peerSender = (text: string): string | undefined => HEAD.exec(text)?.[1]

/** messages already exchanged between two threads (both ways) */
export function pairCount(a: Thread, b: Thread): number {
  return (a.peers?.[b.id]?.sent ?? 0) + (b.peers?.[a.id]?.sent ?? 0)
}
