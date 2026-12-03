// The files linked in the same message, summary or block as a clicked link.
import type { ArtifactTarget } from './artifacts.ts'

const BLOCKS = '.summary, .bubble, .notice, .ask, .tcard, .board-detail, .art-content'

export function blockTargets(anchor: Element | null): ArtifactTarget[] {
  const block = anchor?.closest(BLOCKS) ?? anchor?.closest('.rich')
  return [...(block?.querySelectorAll<HTMLElement>('a[data-view]') ?? [])].map((a) => JSON.parse(a.dataset.view!) as ArtifactTarget)
}
