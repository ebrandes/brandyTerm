import { useCallback, type Dispatch, type SetStateAction } from 'react'
import { api } from './api'

type Selected = Record<string, string | undefined>

/** Thread callbacks of the project in view, stable across pushes so memoized cards and messages hold. */
export function useThreadActions(projectId: string, setSelected: Dispatch<SetStateAction<Selected>>) {
  const open = useCallback((id: string) => setSelected((s) => ({ ...s, [projectId]: id })), [projectId, setSelected])
  const toggle = useCallback(
    (id: string) => setSelected((s) => ({ ...s, [projectId]: s[projectId] === id ? undefined : id })),
    [projectId, setSelected]
  )
  const cancel = useCallback((id: string) => void api.cancelThread({ projectId, threadId: id }), [projectId])
  return { open, toggle, cancel }
}
