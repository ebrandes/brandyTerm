import { lazy, Suspense, useSyncExternalStore } from 'react'
import { remoteView } from '../remote/remote-view-store'

// nothing of the viewer is loaded until a file of another machine is opened
const RemoteView = lazy(() => import('./RemoteView'))

export function RemoteViewHost() {
  const state = useSyncExternalStore(remoteView.subscribe, remoteView.get)
  return state && (
    <Suspense fallback={null}>
      <RemoteView state={state} />
    </Suspense>
  )
}
