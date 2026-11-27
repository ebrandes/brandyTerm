// The desktop's themes on the phone: same store, same CSS files. Before any computer answers it is Brandy Flat.
import { useEffect } from 'react'
import { createThemeStore } from '../theme-store.ts'
import { readVar } from '../themes/read-var.ts'
import type { HostLink } from './link.ts'
import { pickTheme } from './phone-theme.ts'

const storage = {
  getItem: (key: string): string => localStorage.getItem(key) ?? 'brandy-flat',
  setItem: (key: string, value: string): void => localStorage.setItem(key, value)
}

export const phoneTheme = createThemeStore({ storage, root: document.documentElement })

/** the browser bar of the phone follows the page */
const paintBar = (): void => {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', readVar('--bg'))
}

export function usePhoneTheme(links: HostLink[], viewed?: string): void {
  useEffect(() => {
    const adopt = (): void => {
      const next = pickTheme(links.map(l => ({ id: l.host.machine.id, theme: l.state?.settings?.theme })), viewed)
      if (next && next !== phoneTheme.get()) phoneTheme.set(next)
      paintBar()
    }
    adopt()
    const offs = links.map(l => l.subscribe(adopt))
    return () => offs.forEach(off => off())
  }, [links, viewed])
}
