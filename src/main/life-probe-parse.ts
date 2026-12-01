/** Reads the process listings of the life probe: who is whose child and the CPU used so far (pure). */

export interface ProcCpu {
  pid: number
  ppid: number
  cpuMs: number
  /** only Windows says it here: it tells a reused pid apart */
  startedAt?: number
}

/** `[dd-]hh:mm:ss` (Linux) or `m:ss.ss` (macOS, minutes without limit) */
function cpuTime(text: string): number {
  const [clock, days = '0'] = text.split('-').reverse()
  const seconds = clock.split(':').reduce((total, part) => total * 60 + Number(part), 0)
  return Math.round((Number(days) * 86_400 + seconds) * 1000)
}

/** `ps -axo pid=,ppid=,time=` */
export function parsePsCpu(out: string): ProcCpu[] {
  return out.split('\n').flatMap((line) => {
    const m = /^\s*(\d+)\s+(\d+)\s+((?:\d+-)?[\d:.]+)\s*$/.exec(line)
    return m ? [{ pid: Number(m[1]), ppid: Number(m[2]), cpuMs: cpuTime(m[3]) }] : []
  })
}

/** JSON of Win32_Process; its kernel and user times come in units of 100 ns */
export function parseWinCpu(out: string): ProcCpu[] {
  const rows: any[] = [JSON.parse(out)].flat()
  return rows.map((r) => ({
    pid: Number(r.ProcessId),
    ppid: Number(r.ParentProcessId),
    cpuMs: Math.round((Number(r.KernelModeTime ?? 0) + Number(r.UserModeTime ?? 0)) / 10_000),
    ...(r.Started ? { startedAt: Number(r.Started) } : {})
  }))
}
