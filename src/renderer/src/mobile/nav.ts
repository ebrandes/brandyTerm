// Which screen the phone is on. Each step is a history entry, so the phone's back button works.
import { useCallback, useEffect, useState } from 'react'

export type Route =
  | { at: 'home' }
  | { at: 'add' }
  | { at: 'machine'; id: string }
  | { at: 'project'; id: string; projectId: string }
  | { at: 'thread'; id: string; projectId: string; threadId: string }
  | { at: 'terminal'; id: string; projectId: string }
  | { at: 'browser'; id: string }

/** replace: the new screen takes the place of this one, so "back" does not walk through every computer visited */
export type Go = (route: Route, options?: { replace?: boolean }) => void

const routeOf = (state: unknown): Route => (state as { route?: Route } | null)?.route ?? { at: 'home' }

export function useRoute(): [Route, Go] {
  const [route, setRoute] = useState<Route>(() => routeOf(history.state))
  useEffect(() => {
    const onPop = (e: PopStateEvent): void => setRoute(routeOf(e.state))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const go = useCallback<Go>((next, options) => {
    if (options?.replace) history.replaceState({ route: next }, '')
    else history.pushState({ route: next }, '')
    setRoute(next)
    window.scrollTo(0, 0)
  }, [])
  return [route, go]
}
