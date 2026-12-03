// Which of a message's paths exist on disk, asked of the main process.
import { createContext, useEffect, useMemo, useState } from 'react'
import type { ResolvedPath } from '../../shared/file-links.ts'
import { api } from './api'
import { missingPaths } from './file-link-actions'
import { extractPaths } from './path-detect'

export type FileTargets = { projectId: string; found: ReadonlyMap<string, ResolvedPath>; missing: ReadonlySet<string> } | null

export const FileTargetsContext = createContext<FileTargets>(null)

/** a short memory: reopening a chat mounts many messages at once, and files do come and go */
const TTL_MS = 5000
const MAX_ENTRIES = 200
const cache = new Map<string, { at: number; answer: Promise<(ResolvedPath | null)[]> }>()

function resolve(projectId: string, key: string, paths: string[]): Promise<(ResolvedPath | null)[]> {
  const id = `${projectId}\n${key}`
  const hit = cache.get(id)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.answer
  const answer = api.files.resolve({ projectId, paths }).catch(() => [])
  cache.delete(id)
  cache.set(id, { at: Date.now(), answer })
  if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!)
  return answer
}

export function useFileLinks(projectId: string | undefined, text: string): FileTargets {
  // paths never hold a newline, so the joined list identifies them
  const key = useMemo(() => (projectId ? extractPaths(text).join('\n') : ''), [projectId, text])
  const [targets, setTargets] = useState<FileTargets>(null)
  useEffect(() => {
    if (!projectId || !key) return setTargets(null)
    let alive = true
    const paths = key.split('\n')
    void resolve(projectId, key, paths).then((answers) => {
      if (!alive) return
      const found = new Map<string, ResolvedPath>()
      paths.forEach((path, i) => {
        const target = answers[i]
        if (target) found.set(path, target)
      })
      const missing = missingPaths(projectId, paths, answers)
      setTargets(found.size || missing.size ? { projectId, found, missing } : null)
    })
    return () => {
      alive = false
    }
  }, [projectId, key])
  return targets
}
