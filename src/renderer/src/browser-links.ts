// A web link clicked in a message opens in the internal browser. The panel's owner (BrowserDock)
// says when it is on screen; without it the link goes to the default browser. No DOM.
import type { BrowserApi } from '../../shared/browser-types.ts'

let show: (() => void) | null = null

export function onShowBrowser(cb: () => void): () => void {
  show = cb
  return () => {
    if (show === cb) show = null
  }
}

type Browser = Pick<BrowserApi, 'open' | 'get' | 'newTab' | 'navigate'>

export async function openInBrowser(url: string, browser: Browser, outside: (url: string) => void): Promise<void> {
  if (!show) return outside(url)
  await browser.open()
  // the page the user already has stays in its tab
  if ((await browser.get()).url) await browser.newTab()
  show?.()
  await browser.navigate(url)
}
