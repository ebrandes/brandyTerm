import { admit, levelOf, SAMPLE_MS, UNKNOWN_CAP, WARMUP_MS, type MemoryLevel, type MemoryView, type WaitReason } from '../shared/memory-admit.ts'
import { treeRssMB } from './memory-parse.ts'
import type { MemoryProbe, MemoryReading } from './memory-probe.ts'

/**
 * Decides whether the next thread may start, from the last memory sample. It samples every SAMPLE_MS
 * only while live (threads running); nothing here stops or interrupts a thread.
 */

export interface MemoryGateDeps {
  probe: MemoryProbe
  reservePct(): number
  now?(): number
  /** the view changed */
  onChange(): void
  /** memory is critical at this sample; the heaviest running thread */
  onCritical(heaviest: { threadId: string; mb: number }): void
  /** a start that was refused may go now */
  repumpAll(): void
  /** threads holding a slot now, all projects together (counted afresh at each sample) */
  running(): number
}

type Decision = { ok: true } | { ok: false; reason: WaitReason }

interface Tracked {
  start: number
  pid: () => number | undefined
  warming: boolean
  /** tree RSS at the last sample that could measure it */
  mb?: number
}

export class MemoryGate {
  private readonly deps: MemoryGateDeps
  private readonly now: () => number
  private readonly threads = new Map<string, Tracked>()
  private reading: MemoryReading | undefined
  /** sampling stopped since the reading was taken: admission ignores it, the view still shows it */
  private stale = false
  private timer: ReturnType<typeof setInterval> | undefined
  /** bumped by each sample and by going quiet: only the latest sample's result is used */
  private seq = 0
  /** the last request was refused: a sample that would admit one now repumps */
  private waiting = false
  private level: MemoryLevel = 'unknown'
  private shown = JSON.stringify(this.view())

  constructor(deps: MemoryGateDeps) {
    this.deps = deps
    this.now = deps.now ?? Date.now
  }

  /** `running`: threads holding a slot, all projects together */
  request(running: number): Decision {
    const d = this.decide(running)
    this.waiting = !d.ok
    return d
  }

  started(threadId: string, pid: () => number | undefined): void {
    this.threads.set(threadId, { start: this.now(), pid, warming: true })
    this.notify()
  }

  ended(threadId: string): void {
    if (this.threads.delete(threadId)) this.notify()
  }

  setLive(live: boolean): void {
    if (live === !!this.timer) return
    if (!live) {
      clearInterval(this.timer)
      this.timer = undefined
      this.seq++ // a sample still in flight lands after this and is dropped
      // nothing refreshes it now: a start after a quiet spell must not be held by an old reading
      this.stale = true
      return
    }
    this.timer = setInterval(() => void this.sample(), SAMPLE_MS)
    this.timer.unref?.()
    void this.sample()
  }

  view(): MemoryView {
    const r = this.reading
    const threads = [...this.threads]
      .map(([threadId, t]) => ({ threadId, mb: Math.round(t.mb ?? 0) }))
      .sort((a, b) => b.mb - a.mb)
    return { level: this.level, totalMB: Math.round(r?.totalMB ?? 0), availableMB: Math.round(r?.availableMB ?? 0), threads }
  }

  /** one sample: memory, each thread's tree, warmups, then whoever needs to hear about it */
  async sample(): Promise<void> {
    const id = ++this.seq
    let r: MemoryReading | undefined
    try {
      r = await this.deps.probe()
    } catch {
      r = undefined
    }
    // a newer sample started, or sampling stopped, while this one ran: its result is out of date
    if (id !== this.seq) return
    this.reading = r
    this.stale = false
    const now = this.now()
    for (const t of this.threads.values()) {
      const pid = t.pid()
      // a pid missing from the listing is not 0 MB: keep the last measurement
      if (r && pid !== undefined && r.procs.some((p) => p.pid === pid)) {
        const mb = treeRssMB(r.procs, pid)
        if (t.warming && t.mb !== undefined && mb <= t.mb) t.warming = false
        t.mb = mb
      }
      if (now - t.start >= WARMUP_MS) t.warming = false
    }
    this.level = r ? levelOf(r.totalMB, r.availableMB, this.deps.reservePct()) : 'unknown'
    // at every critical sample, not only the first: the listener keeps one warning per spell and
    // tries again while it has not got one out
    if (this.level === 'critical') {
      const heaviest = this.view().threads[0]
      if (heaviest) this.deps.onCritical(heaviest)
    }
    // the count saved at the refusal may be stale (threads ended since): count again
    if (this.waiting && this.decide(this.deps.running()).ok) {
      this.waiting = false
      this.deps.repumpAll()
    }
    this.notify()
  }

  private decide(running: number): Decision {
    const now = this.now()
    const warming = [...this.threads.values()].some((t) => t.warming && now - t.start < WARMUP_MS)
    const r = this.stale ? undefined : this.reading
    if (!r) return warming ? { ok: false, reason: 'warming' } : running < UNKNOWN_CAP ? { ok: true } : { ok: false, reason: 'unknown-cap' }
    return admit({ totalMB: r.totalMB, availableMB: r.availableMB, reservePct: this.deps.reservePct(), warming, running })
  }

  private notify(): void {
    const next = JSON.stringify(this.view())
    if (next === this.shown) return
    this.shown = next
    this.deps.onChange()
  }
}
