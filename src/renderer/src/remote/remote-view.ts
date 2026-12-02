// Opening a file of a paired machine by its path there: find it, ask before its folder is first allowed, then
// show it from its brandy-remote: address. No DOM.
import type { BrandyApi } from '../../../shared/api.ts'
import { viewUrl, type ViewFile, type ViewLocation } from '../../../shared/remote/view.ts'
import { errorText } from '../notice.ts'

export interface ViewRequest { machineId: string; path: string }

export type ViewState = ViewRequest & (
  | { step: 'locating' }
  | { step: 'grant'; dir: string; busy: boolean; error?: string }
  | { step: 'open'; file: ViewFile; url: string }
  | { step: 'error'; message: string }
)

/** Windows' "Copy as path" wraps the path in quotes */
export const typedPath = (text: string): string => text.trim().replace(/^(["'])(.*)\1$/, '$2').trim()

export function createRemoteView(api: Pick<BrandyApi, 'remote'>) {
  let state: ViewState | null = null
  /** one per open or close: answers that arrive after the next one are dropped */
  let turn = 0
  const subs = new Set<() => void>()
  const set = (next: ViewState | null): void => {
    state = next
    subs.forEach(f => f())
  }
  const ask = <T>(machineId: string, channel: string, arg: unknown): Promise<T> =>
    api.remote.call({ machineId, channel, arg }) as Promise<T>

  /** `granted`: the folder was just allowed, so being asked again is a failure, not another question */
  async function find(at: number, req: ViewRequest, granted: boolean): Promise<void> {
    const found = await ask<ViewLocation>(req.machineId, 'view:locate', { path: req.path })
    if (at !== turn) return
    if ('needsGrant' in found) {
      if (granted) throw new Error('A pasta foi liberada, mas este arquivo continua fora dela.')
      return set({ ...req, step: 'grant', dir: found.needsGrant, busy: false })
    }
    const url = viewUrl(await api.remote.viewOpen({ machineId: req.machineId, root: found.root }), found.rel)
    if (at === turn) set({ ...req, step: 'open', file: found, url })
  }

  const fail = (at: number, req: ViewRequest) => (e: unknown): void => {
    if (at === turn) set({ ...req, step: 'error', message: errorText(e) })
  }

  return {
    get: (): ViewState | null => state,
    subscribe(f: () => void): () => void {
      subs.add(f)
      return () => { subs.delete(f) }
    },
    open({ machineId, path }: ViewRequest): Promise<void> {
      const at = ++turn
      const req = { machineId, path: typedPath(path) }
      set({ ...req, step: 'locating' })
      return find(at, req, false).catch(fail(at, req))
    },
    /** the user's yes to the folder on screen; recorded on the machine that owns it */
    async confirm(): Promise<void> {
      if (state?.step !== 'grant' || state.busy) return
      const asking = state
      const at = turn
      const req = { machineId: asking.machineId, path: asking.path }
      set({ ...asking, busy: true, error: undefined })
      try {
        await ask(req.machineId, 'view:grant', { path: asking.dir })
      } catch (e) {
        if (at === turn) set({ ...asking, busy: false, error: errorText(e) })
        return
      }
      if (at !== turn) return
      set({ ...req, step: 'locating' })
      await find(at, req, true).catch(fail(at, req))
    },
    close(): void {
      turn++
      set(null)
    }
  }
}
