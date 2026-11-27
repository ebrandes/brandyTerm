// Sends the app state to the window, grouped, and only while someone can see it. Each send copies the
// whole state: a hidden or minimized window gets the latest one when it comes back.

export interface PushWindow {
  isDestroyed(): boolean
  isVisible(): boolean
  isMinimized(): boolean
}

export interface StatePushDeps<W extends PushWindow> {
  window: () => W | null
  send: (win: W) => void
  delayMs?: number
  /** how often a held push looks for the window again, in case no show/restore event came */
  retryMs?: number
}

export function createStatePush<W extends PushWindow>({ window, send, delayMs = 40, retryMs = 1000 }: StatePushDeps<W>) {
  let timer: NodeJS.Timeout | null = null
  let watch: NodeJS.Timeout | null = null
  /** a change happened that the window has not received */
  let held = false

  const stopWatch = (): void => {
    if (watch) clearInterval(watch)
    watch = null
  }

  const deliver = (): void => {
    timer = null
    const win = window()
    // a window created later asks for the state itself
    if (!win || win.isDestroyed()) {
      held = false
      return stopWatch()
    }
    if (!win.isVisible() || win.isMinimized()) {
      held = true
      watch ??= setInterval(resume, retryMs)
      return
    }
    held = false
    stopWatch()
    send(win)
  }

  function push(): void {
    const win = window()
    if (timer || !win || win.isDestroyed()) return
    timer = setTimeout(deliver, delayMs)
  }

  /** the window may be on screen again: sends right away what it missed */
  function resume(): void {
    const win = window()
    if (!held) return
    if (win && !win.isDestroyed() && (!win.isVisible() || win.isMinimized())) return
    if (timer) clearTimeout(timer)
    deliver()
  }

  return { push, resume }
}
