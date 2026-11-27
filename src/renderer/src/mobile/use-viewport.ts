// The part of the screen the phone keyboard leaves free. iOS does not shrink the page when the keyboard opens,
// so the layout follows the visual viewport and the message box stays right above the keys.
import { useEffect } from 'react'
import { keyboardOpen } from './scroll.ts'

export function useViewport(): void {
  useEffect(() => {
    const view = window.visualViewport
    if (!view) return
    const root = document.documentElement
    const apply = (): void => {
      // while the user pinches the whole page the layout stays as it was
      if (view.scale > 1.01) return
      root.style.setProperty('--vvh', `${view.height}px`)
      root.style.setProperty('--vvt', `${view.offsetTop}px`)
      root.dataset.keyboard = keyboardOpen(window.innerHeight, view.height) ? 'open' : 'closed'
    }
    apply()
    view.addEventListener('resize', apply)
    view.addEventListener('scroll', apply)
    return () => {
      view.removeEventListener('resize', apply)
      view.removeEventListener('scroll', apply)
    }
  }, [])
}
