// The expandable action list under the run panel. Pure.

/** only the latest actions are kept: above the cap the label says so instead of passing the cap off as the total */
export function stepsView(steps: string[], stepCount?: number): { label: string; items: string[] } {
  const total = Math.max(stepCount ?? 0, steps.length)
  const word = total === 1 ? 'ação' : 'ações'
  const label = total > steps.length ? `últimas ${steps.length} de ${total} ${word}` : `${total} ${word}`
  return { label, items: steps }
}
