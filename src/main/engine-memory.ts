import type { AppState, Project } from '../shared/types.ts'
import type { RunHandle } from './adapters/types.ts'
import { MemoryGate } from './memory-gate.ts'
import { createMemoryProbe, type MemoryProbe } from './memory-probe.ts'
import { runningCount } from './thread-pump.ts'

/** What the memory gate needs from the engine. */
export interface GateHost {
  state: AppState
  handles: Map<string, RunHandle>
  pump(p: Project): void
  emit(event: 'change'): boolean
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
  const gate: MemoryGate = new MemoryGate({
    probe: o.probe ?? createMemoryProbe(),
    reservePct: o.reservePct,
    now: o.now,
    onChange: () => {
      showMemory(host, gate)
      host.emit('change')
    },
    onCritical: () => {},
    repumpAll: () => pumpAll(host),
    running: () => runningCount(host.handles, host.state.projects)
  })
  return gate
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
 * so the project that just got one does not also take the next.
 */
export function pumpAll(host: Pick<GateHost, 'state' | 'handles' | 'pump'>): void {
  const running = (p: Project) => runningCount(host.handles, [p])
  for (const p of [...host.state.projects].sort((a, b) => running(a) - running(b))) host.pump(p)
}
