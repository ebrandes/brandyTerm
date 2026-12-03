import type { Project } from './types.ts'

export function projectTokens(p: Project): number {
  const all = [p.coordinator.usage, ...p.threads.map((t) => t.usage), ...(p.archived ? [p.archived.usage] : [])]
  return all.reduce((n, u) => n + u.input + u.output, 0)
}
