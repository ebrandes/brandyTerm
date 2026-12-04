import type { MemoryLevel, MemoryView } from '../../shared/memory-admit.ts'
import type { Project } from '../../shared/types.ts'

export interface MeterRow {
  threadId: string
  projectId: string
  title: string
  project: string
  gb: string
}

export interface MeterView {
  level: MemoryLevel
  /** whole percent of the RAM available: the same numbers the manager's warning uses */
  free: number | null
  label: string
  rows: MeterRow[]
  /** the heaviest running thread, only while the memory is critical: the one the park button offers */
  parkable?: MeterRow
}

/** a paired machine's memory, with the projects that own its threads */
export interface RemoteMeter {
  id: string
  name: string
  memory: MemoryView
  projects: Project[]
}

/**
 * One meter per paired machine that is online and reports memory: each machine runs its own queue,
 * and its critical warning points to the park button on its meter.
 */
export function remoteMeters(projects: Project[]): RemoteMeter[] {
  const out: RemoteMeter[] = []
  for (const p of projects) {
    const m = p.machine
    if (!m?.remote || !m.online || !m.memory) continue
    const have = out.find((x) => x.id === m.id)
    if (have) have.projects.push(p)
    else out.push({ id: m.id, name: m.name, memory: m.memory, projects: [p] })
  }
  return out
}

const gbText = (mb: number) => `${(mb / 1024).toFixed(1).replace('.', ',')} GB`

/** What the memory indicator shows, from the machine's reading and the projects that own the threads. */
export function meterView(memory: MemoryView, projects: Project[]): MeterView {
  const rows: MeterRow[] = []
  for (const r of memory.threads) {
    const p = projects.find((x) => x.threads.some((t) => t.id === r.threadId))
    const t = p?.threads.find((x) => x.id === r.threadId)
    if (p && t) rows.push({ threadId: t.id, projectId: p.id, title: t.title, project: p.name, gb: gbText(r.mb) })
  }
  const read = memory.level !== 'unknown' && memory.totalMB > 0
  const free = read ? Math.round((memory.availableMB / memory.totalMB) * 100) : null
  const heaviest = rows.find((r) => projects.some((p) => p.threads.some((t) => t.id === r.threadId && t.state === 'running')))
  return {
    level: memory.level,
    free,
    label: free === null ? 'sem leitura' : `${free}% livre`,
    rows,
    parkable: memory.level === 'critical' ? heaviest : undefined
  }
}
