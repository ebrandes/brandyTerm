// Hidden mode for test instances (perf runs, screenshots): the window is never put on screen, nothing
// takes the focus and, on macOS, no Dock icon shows up. Set with BRANDY_HIDDEN=1.
import type { App, PowerSaveBlocker } from 'electron'

/** BRANDY_USER_DATA is required too: the user's own app can't be made invisible by a stray variable */
export const hiddenMode = (env: NodeJS.ProcessEnv): boolean => env.BRANDY_HIDDEN === '1' && !!env.BRANDY_USER_DATA

export const hiddenOn = hiddenMode(process.env)

/** Must run before the app is ready: the activation policy decides whether a Dock icon ever appears. */
export function hideApp(app: App, blocker: PowerSaveBlocker): void {
  if (!hiddenOn) return
  if (process.platform === 'darwin') {
    app.setActivationPolicy('accessory')
    app.dock?.hide()
  }
  // a page nobody sees must keep its normal pace, or the numbers measure the throttling
  app.commandLine.appendSwitch('disable-renderer-backgrounding')
  app.commandLine.appendSwitch('disable-background-timer-throttling')
  // macOS App Nap would slow down the timers of an app without windows on screen
  void app.whenReady().then(() => blocker.start('prevent-app-suspension'))
}

export interface HideableWindow {
  show(): void
  showInactive(): void
  hide(): void
  focus(): void
  moveTop(): void
  restore(): void
  isVisible(): boolean
  emit(event: string): boolean
}

/**
 * Replaces what would put the window on screen. isVisible() answers as if it were there, otherwise the
 * state pushes would be held; hide() and show() still switch that answer (BRANDY_PERF_HIDE_AFTER).
 */
export function keepHidden(win: HideableWindow): void {
  let inSight = true
  win.isVisible = () => inSight
  win.show = win.showInactive = () => {
    inSight = true
    win.emit('show')
  }
  win.hide = () => {
    inSight = false
  }
  win.focus = win.moveTop = win.restore = () => {}
}
