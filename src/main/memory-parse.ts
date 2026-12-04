import { descendants } from '../shared/proc-tree.ts'

/** Reads memory listings for the memory gate: system memory and per-process resident size (pure). */

export interface ProcRss {
  pid: number
  ppid: number
  rssKB: number
}

/** `sysctl -n kern.memorystatus_level` (macOS): the percentage of memory still free */
export function parseMemoryLevel(out: string): number | null {
  const m = /^\s*(\d{1,3})\s*$/.exec(out)
  return m ? Number(m[1]) : null
}

/** `/proc/meminfo` (Linux); MB means 1024 * 1024 bytes */
export function parseMeminfo(out: string): { totalMB: number; availableMB: number } | null {
  const kb = (key: string): number | null => {
    const m = new RegExp(`^${key}:\\s+(\\d+)\\s*kB`, 'm').exec(out)
    return m ? Number(m[1]) : null
  }
  const total = kb('MemTotal')
  const available = kb('MemAvailable')
  if (total === null || available === null) return null
  return { totalMB: Math.round(total / 1024), availableMB: Math.round(available / 1024) }
}

/** `ps -axo pid=,ppid=,rss=` (rss in KB) */
export function parsePsRss(out: string): ProcRss[] {
  return out.split('\n').flatMap((line) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s*$/.exec(line)
    return m ? [{ pid: Number(m[1]), ppid: Number(m[2]), rssKB: Number(m[3]) }] : []
  })
}

/** JSON of Win32_Process; WorkingSetSize comes in bytes, and a single process arrives as an object */
export function parseWinRss(out: string): ProcRss[] {
  const rows: any[] = [JSON.parse(out)].flat()
  return rows.map((r) => ({
    pid: Number(r.ProcessId),
    ppid: Number(r.ParentProcessId),
    rssKB: Math.round(Number(r.WorkingSetSize ?? 0) / 1024)
  }))
}

/** resident MB of a process and everything under it (0 when the pid is not listed) */
export function treeRssMB(procs: ProcRss[], pid: number): number {
  const byPid = new Map(procs.map((p) => [p.pid, p]))
  const tree = descendants({ procs: procs.map((p) => ({ ...p, command: '' })), ports: new Map() }, pid)
  return tree.reduce((sum, id) => sum + (byPid.get(id)?.rssKB ?? 0), 0) / 1024
}
