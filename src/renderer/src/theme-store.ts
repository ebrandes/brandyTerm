import { themeOf, type ThemeId } from '../../shared/themes.ts'

const KEY = 'brandy.theme'

export interface ThemeStore {
  get(): ThemeId
  set(id: ThemeId): void
  subscribe(cb: (id: ThemeId) => void): () => void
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
