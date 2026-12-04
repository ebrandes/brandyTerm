// The picture each project tile shows (its own image or its folder's logo), asked to the main once per
// project and look: the rail re-renders all the time and must not reach the disk each time. Pure.

type Fetch = (projectId: string) => Promise<string | null>

interface Entry {
  /** what the answer depends on (look and folder); another key asks again */
  key: string
  /** undefined while the main has not answered */
  url?: string | null
}

export interface ImageCache {
  /** the cached answer for this key; null while loading, when none, or when the key changed */
  peek(projectId: string, key: string): string | null
  /** asks the main unless this key is already cached or on its way */
  ensure(projectId: string, key: string): void
  /** asks again with the same key (the owner picked a new picture) */
  refresh(projectId: string): void
  subscribe(listener: () => void): () => void
}

export function createImageCache(fetch: Fetch): ImageCache {
  const entries = new Map<string, Entry>()
  const listeners = new Set<() => void>()
  const emit = () => listeners.forEach((l) => l())

  const load = (projectId: string, key: string) => {
    const entry: Entry = { key }
    entries.set(projectId, entry)
    const settle = (url: string | null) => {
      // a newer look (or a refresh) replaced this request: its answer is dropped
      if (entries.get(projectId) !== entry) return
      entry.url = url
      emit()
    }
    fetch(projectId).then(settle, () => settle(null))
  }

  return {
    peek: (projectId, key) => {
      const e = entries.get(projectId)
      return e?.key === key ? e.url ?? null : null
    },
    ensure: (projectId, key) => {
      if (entries.get(projectId)?.key !== key) load(projectId, key)
    },
    refresh: (projectId) => {
      const e = entries.get(projectId)
      if (e) load(projectId, e.key)
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
}
