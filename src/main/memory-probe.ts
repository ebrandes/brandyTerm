import { execFile } from 'node:child_process'
import { readFile as readFileFs } from 'node:fs/promises'
import { freemem, totalmem } from 'node:os'
import { parseMeminfo, parseMemoryLevel, parsePsRss, parseWinRss, type ProcRss } from './memory-parse.ts'
import type { Run } from './proc-scan.ts'

/**
 * One reading of the machine's memory plus one process listing. It only reads, and runs only when
 * asked (nothing ticks here); a reading that cannot be made throws.
 */

export interface MemoryReading {
  totalMB: number
  availableMB: number
  procs: ProcRss[]
}

export type MemoryProbe = () => Promise<MemoryReading>

const MB = 1024 * 1024

const WINDOWS_SCRIPT = [
  "$ErrorActionPreference='Stop'",
  'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,WorkingSetSize | ConvertTo-Json -Compress'
].join(';')

function execRunFor(platform: string): Run {
  return (file, args) =>
    new Promise((resolve, reject) => {
      execFile(file, args, { timeout: platform === 'win32' ? 9_000 : 4_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C' } }, (err, stdout) =>
        err ? reject(err) : resolve(stdout)
      )
    })
}

export interface MemoryProbeDeps {
  os: { totalmem: () => number; freemem: () => number }
  readFile: (path: string) => Promise<string>
}

const realDeps: MemoryProbeDeps = { os: { totalmem, freemem }, readFile: (path) => readFileFs(path, 'utf8') }

export function createMemoryProbe(runIn?: Run, platform: string = process.platform, deps: MemoryProbeDeps = realDeps): MemoryProbe {
  const run = runIn ?? execRunFor(platform)
  const system = async (): Promise<{ totalMB: number; availableMB: number }> => {
    if (platform === 'darwin') {
      // os.freemem() counts reclaimable pages as used on macOS: the memorystatus level is what the OS itself acts on
      const level = parseMemoryLevel(await run('sysctl', ['-n', 'kern.memorystatus_level']))
      if (level === null) throw new Error('memory level unreadable')
      const totalMB = deps.os.totalmem() / MB
      return { totalMB, availableMB: (totalMB * level) / 100 }
    }
    if (platform === 'win32') return { totalMB: deps.os.totalmem() / MB, availableMB: deps.os.freemem() / MB }
    const info = parseMeminfo(await deps.readFile('/proc/meminfo'))
    if (!info) throw new Error('meminfo unreadable')
    return info
  }
  return async () => {
    const mem = await system()
    const out =
      platform === 'win32'
        ? await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_SCRIPT])
        : await run('ps', ['-axo', 'pid=,ppid=,rss='])
    return { ...mem, procs: platform === 'win32' ? parseWinRss(out) : parsePsRss(out) }
  }
}
