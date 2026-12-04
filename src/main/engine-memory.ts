import type { AppState, Message, Project } from '../shared/types.ts'
import type { MemoryView } from '../shared/memory-admit.ts'
import type { RunHandle } from './adapters/types.ts'
import { MemoryGate } from './memory-gate.ts'
import { createMemoryProbe, type MemoryProbe } from './memory-probe.ts'
import { runningCount } from './thread-pump.ts'
import { MANAGER_HEAD } from './thread-manager.ts'

/** What the memory gate needs from the engine. */
export interface GateHost {
  state: AppState
  handles: Map<string, RunHandle>
  /** `quiet`: no state write at the end, the caller makes one */
  pump(p: Project, quiet?: boolean): void
  emit(event: 'change'): boolean
  msg(author: Message['author'], text: string, extra?: Partial<Message>): Message
  touch(): void
}

export interface GateOptions {
  /** the reserve setting, already clamped */
  reservePct: () => number
  probe?: MemoryProbe
  now?: () => number
}

/** a thread waits for its turn or runs: memory is sampled and shown only then */
const live = (projects: Project[]): boolean => projects.some((p) => p.threads.some((t) => t.state === 'queued' || t.state === 'running'))

/** The engine's gate: one for the whole machine, so every project's threads count together. */
export function createThreadGate(host: GateHost, o: GateOptions): MemoryGate {
  // one warning per critical spell: a sample that cannot read memory does not end the spell
  let warned = false
  const gate: MemoryGate = new MemoryGate({
    probe: o.probe ?? createMemoryProbe(),
    reservePct: o.reservePct,
    now: o.now,
    onChange: () => {
      const level = gate.view().level
      if (level === 'ok' || level === 'tight') warned = false
      showMemory(host, gate)
      host.emit('change')
    },
    onCritical: (heaviest) => {
      if (!warned) warned = warnCritical(host, gate.view(), heaviest)
    },
    repumpAll: () => pumpAll(host),
    running: () => runningCount(host.handles, host.state.projects)
  })
  return gate
}

/**
 * The manager's warning, whatever its setting: in the chat of the heaviest thread's project, pointing
 * to the button that parks it. Only the user parks a thread.
 */
function warnCritical(host: GateHost, view: MemoryView, heaviest: { threadId: string; mb: number }): boolean {
  const p = host.state.projects.find((x) => x.threads.some((t) => t.id === heaviest.threadId))
  const t = p?.threads.find((x) => x.id === heaviest.threadId)
  if (!p || !t || !view.totalMB) return false
  const free = Math.round((view.availableMB / view.totalMB) * 100)
  const gb = (heaviest.mb / 1024).toFixed(1).replace('.', ',')
  const text = `Memória crítica (${free}% livre). A thread “${t.title}” usa ${gb} GB. Para aliviar, use “Interromper e retomar depois” no indicador de memória.`
  p.messages.push(host.msg('system', `${MANAGER_HEAD}\n${text}`, { threads: [t.id] }))
  host.touch()
  return true
}

/** after every change: sample while a thread is queued or running, and show what was read */
export function syncMemory(host: GateHost, gate: MemoryGate): void {
  gate.setLive(live(host.state.projects))
  showMemory(host, gate)
}

function showMemory(host: GateHost, gate: MemoryGate): void {
  host.state.memory = live(host.state.projects) ? gate.view() : undefined
}

/**
 * Pumps every project, the ones with fewer running threads first: a start warms the gate up,
 * so the project that just got one does not also take the next. One state write for them all.
 */
export function pumpAll(host: Pick<GateHost, 'state' | 'handles' | 'pump' | 'touch'>): void {
  const running = (p: Project) => runningCount(host.handles, [p])
  for (const p of [...host.state.projects].sort((a, b) => running(a) - running(b))) host.pump(p, true)
  host.touch()
}
