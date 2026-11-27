// Keeps a filmed tab painting while it is out of sight. A view never attached to the window has a 0×0 viewport, and
// one entirely outside it too: a parked tab stays attached with one pixel of it inside the left edge.
interface Bounds { x: number; y: number; width: number; height: number }

export interface ParkView {
  getBounds(): Bounds
  setBounds(bounds: Bounds): void
}

export interface ParkHost<V> {
  addChildView(view: V): void
  removeChildView(view: V): void
}

export class Parking<V extends ParkView> {
  private readonly holds = new Map<V, number>()
  private readonly parked = new Set<V>()
  private readonly host: () => ParkHost<V> | null
  private readonly onScreen: () => V | null

  constructor(host: () => ParkHost<V> | null, onScreen: () => V | null) {
    this.host = host
    this.onScreen = onScreen
  }

  /** keeps the view painting until the returned function is called; each holder lets go on its own */
  hold(view: V): () => void {
    this.holds.set(view, (this.holds.get(view) ?? 0) + 1)
    this.sync()
    let held = true
    return () => {
      const left = this.holds.get(view)
      if (!held || left === undefined) return
      held = false
      if (left > 1) this.holds.set(view, left - 1)
      else this.holds.delete(view)
      this.sync()
    }
  }

  /** to be called whenever what is on screen changes */
  sync(): void {
    const host = this.host()
    const shown = this.onScreen()
    // the one on screen belongs to the panel again
    if (shown) this.parked.delete(shown)
    for (const view of this.parked) if (!this.holds.has(view)) this.unpark(view)
    if (!host) return
    for (const view of this.holds.keys()) {
      if (view === shown || this.parked.has(view)) continue
      const { width, height } = view.getBounds()
      host.addChildView(view)
      view.setBounds({ x: 1 - width, y: 0, width, height })
      this.parked.add(view)
    }
  }

  /** the tab is going away */
  forget(view: V): void {
    this.holds.delete(view)
    if (this.parked.has(view)) this.unpark(view)
  }

  private unpark(view: V): void {
    this.parked.delete(view)
    this.host()?.removeChildView(view)
    view.setBounds({ ...view.getBounds(), x: 0 })
  }
}
