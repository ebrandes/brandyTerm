// The folder scan of one thread run, tied to its thread.
import type { Project, Thread } from '../shared/types.ts'
import { mediaScanner } from './media-scan.ts'
import { addScanned, stepOf } from './thread-media.ts'

/** `changed` runs only when a scan listed something new. */
export function runScanner(p: Project, t: Thread, changed: () => void) {
  const root = p.path!
  return mediaScanner({
    root,
    since: Date.parse(t.runAt!),
    step: () => stepOf(t),
    apply: (paths, step) => {
      if (addScanned(t, root, paths, new Date().toISOString(), step)) changed()
    }
  })
}
