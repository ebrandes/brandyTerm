// Render counters, on only when main opens the page with ?perf=... (BRANDY_PERF=1). Off: no Profiler, no timer.
import { Profiler, type ProfilerOnRenderCallback, type ReactNode } from 'react'

const scenario = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('perf') : null
const on = scenario !== null

let renders: Record<string, number> = {}
let commits: Record<string, { n: number; ms: number }> = {}
let longTasks = { n: 0, ms: 0 }

export function countRender(name: string): void {
  if (on) renders[name] = (renders[name] ?? 0) + 1
}

const onRender: ProfilerOnRenderCallback = (id, _phase, actual) => {
  const c = (commits[id] ??= { n: 0, ms: 0 })
  c.n++
  c.ms += actual
}

export function Perf({ id, children }: { id: string; children: ReactNode }) {
  return on ? <Profiler id={id} onRender={onRender}>{children}</Profiler> : <>{children}</>
}

type Measured = { memory?: { usedJSHeapSize: number } }

if (on) {
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      longTasks.n++
      longTasks.ms += e.duration
    }
  }).observe({ type: 'longtask' })
  setInterval(() => {
    // only the soak run exposes gc: a settled heap is what shows a leak
    ;(window as { gc?: () => void }).gc?.()
    const heapMB = ((performance as Measured).memory?.usedJSHeapSize ?? 0) / 1e6
    const nodes = document.getElementsByTagName('*').length
    console.log(`[perf] ${JSON.stringify({ renders, commits, longTasks, heapMB, nodes })}`)
    renders = {}
    commits = {}
    longTasks = { n: 0, ms: 0 }
  }, 10_000)
  void import('./perf-probe.ts').then((m) => m.runProbe(scenario))
}
