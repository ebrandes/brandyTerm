import { themeOf, type ThemeId } from '../../shared/themes.ts'

const KEY = 'brandy.theme'

export interface ThemeStore {
  get(): ThemeId
  set(id: ThemeId): void
  subscribe(cb: (id: ThemeId) => void): () => void
}

/**
 * Keeps the screen and the settings file on the same theme. Only a change in the file moves the
 * screen, so a state sent before the main got a new pick does not undo it.
 */
export function createThemeSync(store: ThemeStore, adopt: (id: ThemeId) => void): (saved: ThemeId | undefined) => void {
  let last: ThemeId | undefined
  return (saved) => {
    // the file has no theme yet (first run): the one in use goes to it
    if (saved === undefined) return adopt(store.get())
    if (saved === last) return
    last = saved
    if (saved !== store.get()) store.set(saved)
  }
}

interface Deps {
  storage?: Pick<Storage, 'getItem' | 'setItem'>
  root: { dataset: Record<string, string | undefined> }
}

export function createThemeStore({ storage, root }: Deps): ThemeStore {
  const read = (): unknown => {
    try {
      return storage?.getItem(KEY)
    } catch {
      return undefined
    }
  }
  let current = themeOf(read()).id
  root.dataset.theme = current
  const listeners = new Set<(id: ThemeId) => void>()
  return {
    get: () => current,
    set(id) {
      current = id
      try {
        storage?.setItem(KEY, id)
      } catch {
        // sem onde gravar, o tema vale só até fechar o app
      }
      root.dataset.theme = id
      for (const cb of listeners) cb(id)
    },
    subscribe(cb) {
      listeners.add(cb)
      return () => void listeners.delete(cb)
    },
  }
}
