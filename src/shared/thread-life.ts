/**
 * Signs of life of a quiet run (pure): from two readings of what the thread's processes used,
 * says whether something is still working. The readings come from main/life-probe.ts.
 */

/** silent for this long, a running thread starts being probed (the warning comes at STALL_MS) */
export const PROBE_AFTER_MS = 120_000
/** CPU per 30 s by processes under the agent that counts as work */
export const CPU_ACTIVE_MS = 500
/** the same for the agent counted with its children: idle, it alone used up to ~370 ms */
export const AGENT_CPU_ACTIVE_MS = 1000
/** the interval the two thresholds above refer to */
export const SAMPLE_EVERY_MS = 30_000
/** a sign of life holds this long: work comes in bursts */
export const LIFE_FRESH_MS = 75_000
/** an older previous reading says nothing about now */
export const SAMPLE_MAX_AGE_MS = 90_000

export interface ThreadLife {
  /** some sign lately: CPU of the agent or of what it started, or files being written */
  active: boolean
  /** a sign from outside the agent itself: a process it started, or files */
  work: boolean
}

export interface LifeSample {
  at: number
  /** the agent's pid */
  root: number
  /** CPU used so far by each process of the agent's tree, by pid */
  cpu: Map<number, number>
}

export interface LifeTrack {
  prev: LifeSample
  activeAt?: number
  workAt?: number
}

/** What the CPU did between two readings. Per pid: a process that exited must not subtract. */
export function cpuSigns(prev: LifeSample, cur: LifeSample): ThreadLife {
  let all = 0
  let under = 0
  for (const [pid, ms] of cur.cpu) {
    // a pid not seen before was born since: all it used counts
    const spent = Math.max(0, ms - (prev.cpu.get(pid) ?? 0))
    all += spent
    if (pid !== cur.root) under += spent
  }
  const scale = Math.max(1, (cur.at - prev.at) / SAMPLE_EVERY_MS)
  const work = under >= CPU_ACTIVE_MS * scale
  return { work, active: work || all >= AGENT_CPU_ACTIVE_MS * scale }
}

export const isComparable = (track: LifeTrack | undefined, sample: LifeSample): track is LifeTrack =>
  !!track && track.prev.root === sample.root && sample.at - track.prev.at <= SAMPLE_MAX_AGE_MS

/** `wrote`: files changed since the previous reading. No `life` while there is nothing to compare. */
export function judgeLife(track: LifeTrack | undefined, sample: LifeSample, wrote: boolean): { track: LifeTrack; life?: ThreadLife } {
  if (!isComparable(track, sample)) return { track: { prev: sample } }
  const signs = cpuSigns(track.prev, sample)
  const activeAt = signs.active || wrote ? sample.at : track.activeAt
  const workAt = signs.work || wrote ? sample.at : track.workAt
  const fresh = (at: number | undefined) => at !== undefined && sample.at - at <= LIFE_FRESH_MS
  return { track: { prev: sample, activeAt, workAt }, life: { active: fresh(activeAt), work: fresh(workAt) } }
}
