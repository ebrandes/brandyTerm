import { useEffect, type RefObject } from 'react'
import { api } from '../../api'

/** what the app may draw over the window while the browser is open (the native page would hide it) */
const OVERLAYS = '.modal-back, .board-back, .art-back, .markup-backdrop, .ctx-menu, [role="dialog"], [role="menu"], [role="alertdialog"], .toast'

/** keeps the native page over `ref`: attached while mounted, detached when covered, minimized or unmounted */
export function useBrowserStage(ref: RefObject<HTMLDivElement | null>, covered: boolean): void {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let shown = false
    let last = ''
    let frame = 0
    const sync = () => {
      frame = 0
      const r = el.getBoundingClientRect()
      const hidden = covered || r.width < 1 || r.height < 1 || !!document.querySelector(OVERLAYS)
      if (hidden) {
        if (shown) void api.browser.hide()
        shown = false
        last = ''
        return
      }
      const rect = { x: r.x, y: r.y, width: r.width, height: r.height }
      const key = JSON.stringify(rect)
      if (!shown) void api.browser.show(rect)
      else if (key !== last) void api.browser.setBounds(rect)
      shown = true
      last = key
    }
    const later = () => { frame ||= requestAnimationFrame(sync) }
    const size = new ResizeObserver(later)
    size.observe(el)
    const dom = new MutationObserver(later)
    dom.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('resize', later)
    sync()
    return () => {
      cancelAnimationFrame(frame)
      size.disconnect()
      dom.disconnect()
      window.removeEventListener('resize', later)
      void api.browser.hide()
    }
  }, [ref, covered])
}
