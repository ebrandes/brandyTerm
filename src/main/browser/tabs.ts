// The open tabs: their order, which one is active, and what happens when the last one goes. No Electron here.

interface Hooks<T> {
  /** frees what the tab holds; the tab is already out of the list */
  destroy: (tab: T) => void
  /** the last tab was closed */
  emptied: () => void
}

export class TabList<T extends { id: number }> {
  private list: T[] = []
  private activeId: number | null = null
  private readonly hooks: Hooks<T>

  constructor(hooks: Hooks<T>) {
    this.hooks = hooks
  }

  get items(): readonly T[] {
    return this.list
  }

  get active(): T | null {
    return this.list.find((t) => t.id === this.activeId) ?? null
  }

  open(tab: T): void {
    const at = this.list.findIndex((t) => t.id === this.activeId)
    this.list.splice(at < 0 ? this.list.length : at + 1, 0, tab)
    this.activeId = tab.id
  }

  activate(id: number): void {
    if (this.list.some((t) => t.id === id)) this.activeId = id
  }

  close(id: number): void {
    const at = this.list.findIndex((t) => t.id === id)
    if (at < 0) return
    const [tab] = this.list.splice(at, 1)
    if (this.activeId === id) this.activeId = (this.list[at] ?? this.list[at - 1])?.id ?? null
    this.hooks.destroy(tab)
    if (!this.list.length) this.hooks.emptied()
  }

  clear(): void {
    const all = this.list
    this.list = []
    this.activeId = null
    for (const tab of all) this.hooks.destroy(tab)
  }
}
