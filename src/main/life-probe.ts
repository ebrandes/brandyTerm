import { execFile } from 'node:child_process'
import { isComparable, judgeLife, cpuSigns, type LifeSample, type LifeTrack, type ThreadLife } from '../shared/thread-life.ts'
import { descendants } from '../shared/proc-tree.ts'
import { wroteSince } from './life-files.ts'
import { parsePsCpu, parseWinCpu, type ProcCpu } from './life-probe-parse.ts'

/**
 * Samples whether quiet runs are still working: one process listing per pass for all of them,
 * and a look at the project's files only when their processes are quiet. It only reads, and
 * runs only when the watcher has a candidate (nothing ticks here).
 */

export interface LifeTarget {
  key: string
  /** the agent's process */
  pid: number
  /** the project folder */
  root: string
  now: number
}

/** judgements by target key; a target it cannot judge yet (or at all) is left out */
export type LifeProbe = (targets: LifeTarget[]) => Promise<Map<string, ThreadLife>>

const WINDOWS_SCRIPT = [
  "$ErrorActionPreference='Stop'",
  "$started=@{n='Started';e={if($_.CreationDate){[DateTimeOffset]::new($_.CreationDate).ToUnixTimeMilliseconds()}else{$null}}}",
  'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,KernelModeTime,UserModeTime,$started | ConvertTo-Json -Compress'
].join(';')

type List = (platform: string) => Promise<string>

const listProcesses: List = (platform) => {
  const [file, args] =
    platform === 'win32' ? ['powershell', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_SCRIPT]] : ['ps', ['-axo', 'pid=,ppid=,time=']]
  return new Promise((resolve, reject) => {
    execFile(file as string, args as string[], { timeout: platform === 'win32' ? 9_000 : 4_000, windowsHide: true, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C' } }, (err, stdout) =>
      err ? reject(err) : resolve(stdout)
    )
  })
}

function sampleOf(procs: ProcCpu[], target: LifeTarget): LifeSample | undefined {
  const byPid = new Map(procs.map((p) => [p.pid, p]))
  if (!byPid.has(target.pid)) return undefined
  const tree = descendants({ procs: procs.map((p) => ({ ...p, command: '' })), ports: new Map() }, target.pid)
  return { at: target.now, root: target.pid, cpu: new Map(tree.map((pid) => [pid, byPid.get(pid)?.cpuMs ?? 0])) }
}

export function createLifeProbe(platform: string = process.platform, list: List = listProcesses, wrote = wroteSince): LifeProbe {
  let tracks = new Map<string, LifeTrack>()
  return async (targets) => {
    const lives = new Map<string, ThreadLife>()
    const kept = new Map<string, LifeTrack>()
    if (targets.length) {
      let procs: ProcCpu[] = []
      try {
        const out = await list(platform)
        procs = platform === 'win32' ? parseWinCpu(out) : parsePsCpu(out)
      } catch {
        // nothing to say this time: the watcher falls back to silence alone
      }
      for (const target of targets) {
        const sample = sampleOf(procs, target)
        if (!sample) continue
        const track = tracks.get(target.key)
        // the walk is the dearer half: only when no process under the agent explains the silence
        const files = isComparable(track, sample) && !cpuSigns(track.prev, sample).work && wrote(target.root, track.prev.at, target.now)
        const judged = judgeLife(track, sample, files)
        kept.set(target.key, judged.track)
        if (judged.life) lives.set(target.key, judged.life)
      }
    }
    tracks = kept
    return lives
  }
}
