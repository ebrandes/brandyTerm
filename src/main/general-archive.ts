// The general chat in the saved state: restored after a restart, and old messages go to
// <userData>/archive/general.json. Same retention as the threads; nothing is deleted.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { GeneralChatState, GeneralMessage } from '../shared/general-chat.ts'
import type { AgentId } from '../shared/types.ts'
import { KEEP_DAYS, KEEP_RECENT } from './archive.ts'

const DAY = 24 * 60 * 60 * 1000
export const KEEP_MESSAGES = KEEP_RECENT * 4

const note = (text: string): GeneralMessage => ({
  id: crypto.randomUUID(),
  author: 'system',
  time: new Date().toISOString(),
  text,
  isError: true
})

/** a restart ends whatever was running; proposals still waiting for the user stay */
export function restoreGeneral(saved: GeneralChatState | undefined, fallback: AgentId): GeneralChatState {
  if (!saved || !Array.isArray(saved.messages)) {
    return { agent: fallback, messages: [], sessions: {}, usage: { input: 0, output: 0, cached: 0, measured: false }, busy: false, waiting: 0 }
  }
  for (const m of saved.messages) {
    if (m.proposal?.state !== 'running') continue
    m.proposal.state = 'failed'
    m.text += '\nInterrompido ao fechar o app. Confira a pasta de destino e peça de novo.'
  }
  if (saved.busy || saved.waiting) saved.messages.push(note('A resposta foi interrompida; envie de novo.'))
  saved.busy = false
  saved.waiting = 0
  saved.sessions ??= {}
  return saved
}

/** the saved general chat, ready to use: restored, with old messages moved out */
export function loadGeneral(saved: GeneralChatState | undefined, dir: string): GeneralChatState {
  const g = restoreGeneral(saved, 'claude')
  archiveGeneral(g, dir)
  return g
}

const fileOf = (dir: string) => join(dir, 'general.json')

/** undefined: the file is there and cannot be read, so it must not be written over */
function load(dir: string): GeneralMessage[] | undefined {
  const f = fileOf(dir)
  if (!existsSync(f)) return []
  try {
    const data = JSON.parse(readFileSync(f, 'utf8'))
    return data.version === 1 && Array.isArray(data.messages) ? data.messages : undefined
  } catch {
    return undefined
  }
}

export const readGeneralArchive = (dir: string): GeneralMessage[] => load(dir) ?? []

/** writes the archive first and only then drops the messages from the state */
export function archiveGeneral(g: GeneralChatState, dir: string, now = Date.now()): void {
  const first = g.messages.length - KEEP_MESSAGES
  const out = g.messages.filter((m, i) => {
    const waiting = m.proposal?.state === 'pending' || m.proposal?.state === 'running'
    return !waiting && (i < first || now - (Date.parse(m.time) || 0) > KEEP_DAYS * DAY)
  })
  const old = load(dir)
  if (!old) return
  if (!out.length) {
    g.archived = old.length || undefined
    return
  }
  const ids = new Set(out.map((m) => m.id))
  const all = [...old.filter((m) => !ids.has(m.id)), ...out]
  try {
    mkdirSync(dir, { recursive: true })
    const tmp = `${fileOf(dir)}.${process.pid}.tmp`
    writeFileSync(tmp, JSON.stringify({ version: 1, messages: all }), 'utf8')
    renameSync(tmp, fileOf(dir))
  } catch {
    // stays in the state; the next turn tries again
    return
  }
  g.messages = g.messages.filter((m) => !ids.has(m.id))
  g.archived = all.length
}
