import type { Thread } from '../../shared/types.ts'
import { retiredLabel } from '../../shared/thread-retire.ts'

/** Short state of a thread, auto-resolve included. */
export function threadStatus(t: Thread): { label: string; cls: string } {
  if (t.retired) return { label: retiredLabel(t), cls: 'st-queued' }
  if (t.approval) return { label: 'aprovar ação', cls: 'st-waiting' }
  if (t.state === 'running') return { label: 'rodando', cls: 'st-running' }
  if (t.state === 'queued') return { label: queuedLabel(t), cls: 'st-queued' }
  if (t.state === 'waiting') return { label: 'aguardando você', cls: 'st-waiting' }
  if (t.state === 'done') return t.pending ? { label: 'precisa de você', cls: 'st-waiting' } : { label: 'resolvida', cls: 'st-done' }
  if (t.state === 'cancelled') return { label: 'cancelada', cls: 'st-queued' }
  if (t.state === 'interrupted') return { label: 'interrompida', cls: 'st-failed' }
  return { label: 'falhou', cls: 'st-failed' }
}

/**
 * Why a queued thread is not running. The gate only judges a thread whose dependency is over, so a wait
 * reason wins over a stale `after`; a thread still held by `after` carries no reason.
 */
function queuedLabel(t: Thread): string {
  if (t.parked) return 'pausada · memória'
  if (t.wait === 'memory') return 'na fila · memória cheia'
  if (t.wait === 'warming') return 'na fila · iniciando outra'
  if (t.wait === 'unknown-cap') return 'na fila'
  if (t.after) return `espera “${t.after.title}”`
  return 'na fila'
}
