import { useCallback, type Dispatch, type SetStateAction } from 'react'
import { api } from './api'
import { showThread, toggleThread, type Opened } from './thread-selection.ts'

/** Thread callbacks of the project in view, stable across pushes so memoized cards and messages hold. */
export function useThreadActions(projectId: string, setOpened: Dispatch<SetStateAction<Opened>>) {
  const open = useCallback((id: string) => setOpened(showThread(projectId, id)), [projectId, setOpened])
  const toggle = useCallback((id: string) => setOpened((o) => toggleThread(o, projectId, id)), [projectId, setOpened])
  const cancel = useCallback((id: string) => void api.cancelThread({ projectId, threadId: id }), [projectId])
  return { open, toggle, cancel }
}
