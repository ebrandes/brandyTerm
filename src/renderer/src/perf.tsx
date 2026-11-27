// Render counters, on only when main opens the page with ?perf=1 (BRANDY_PERF=1). Off: no Profiler, no timer.
import { Profiler, type ProfilerOnRenderCallback, type ReactNode } from 'react'

const on = typeof location !== 'undefined' && new URLSearchParams(location.search).has('perf')

let renders: Record<string, number> = {}
let commits: Record<string, { n: number; ms: number }> = {}

export function countRender(name: string): void {
  if (on) renders[name] = (renders[name] ?? 0) + 1
}

const onRender: ProfilerOnRenderCallback = (id, _phase, actual) => {
  const c = (commits[id] ??= { n: 0, ms: 0 })
  c.n++
  c.ms = Math.round((c.ms + actual) * 10) / 10
}

export function Perf({ id, children }: { id: string; children: ReactNode }) {
  return on ? <Profiler id={id} onRender={onRender}>{children}</Profiler> : <>{children}</>
}

if (on)
  setInterval(() => {
    console.log(`[perf] ${JSON.stringify({ renders, commits })}`)
    renders = {}
    commits = {}
  }, 10_000)
