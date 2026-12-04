import { randomUUID } from 'node:crypto'
import { backfillSent } from '../shared/thread-report-state.ts'
import type { Project } from '../shared/types.ts'
import { unescapeReply } from './coordinator.ts'
import { cleanSavedAsks } from './coordinator-asks.ts'
import { publishUnfinished } from './ask-complete.ts'
import { holdAll } from './message-queue.ts'
import { cleanLook } from './project-actions.ts'

/** Normalizes projects loaded from disk: nothing that was in flight when the app closed is still running. */
export function restoreProjects(projects: Project[]): void {
  for (const p of projects) {
    p.busy = false
    // a hand-edited or corrupt icon choice would break the rail: an invalid one falls back to automatic
    if (p.look !== undefined) p.look = cleanLook(p.look) ?? undefined
    // nothing queued goes out by itself after a restart: it stays visible, to be sent again
    holdAll(p)
    for (const t of p.threads) holdAll(t)
    // replies saved before the fix may hold literal "\n" instead of line breaks
    for (const m of [...p.messages, ...p.threads.flatMap((t) => t.messages)]) if (m.author !== 'user') m.text = unescapeReply(m.text)
    p.processes ??= []
    // child processes never survive the app
    for (const x of p.processes) if (x.state === 'running') x.state = 'exited'
    for (const t of p.threads) {
      t.todos ??= []
      t.steps ??= []
      // a pending approval or a report in progress belonged to a run that died with the app
      t.approval = undefined
      t.tool = undefined
      t.using = undefined
      t.activityAt = undefined
      t.reporting = undefined
      t.watch = undefined
      t.life = undefined
      // the reason a queued thread waited, and a pause to free memory, belonged to the closed app
      t.wait = undefined
      t.parked = undefined
      if (p.demo) continue
      if (t.state === 'running' || t.state === 'queued') {
        t.state = 'interrupted'
        t.note = 'Interrompida ao fechar o app. Envie uma mensagem para retomar.'
      }
    }
    if (!p.demo) {
      publishUnfinished(p, (author, text, extra) => ({ id: randomUUID(), author, time: new Date().toISOString(), text, ...extra }))
      cleanSavedAsks(p)
      backfillSent(p)
      // "Permitir tudo" is on unless the owner turned it off (an explicit false)
      p.allowAll ??= true
    }
  }
}
