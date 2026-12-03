// What clicking a file link shows, and its menu. Pure.
import { NO_PROJECT, type ResolvedPath } from '../../shared/file-links.ts'
import { surePath } from '../../shared/path-detect.ts'
import type { ArtifactTarget } from './artifacts.ts'

/** what a click on a file link shows in the preview: always the preview, for any type */
export function linkTarget(projectId: string, target: ResolvedPath): ArtifactTarget {
  return target.kind === 'file' && target.rel && projectId !== NO_PROJECT ? { projectId, path: target.rel } : { disk: target.path }
}

export const revealLabel = 'Mostrar na pasta'
export const NOT_FOUND = 'Arquivo não encontrado'
const NOT_OPENED = 'Programas, scripts e tipos desconhecidos não são abertos pelo app.'

export interface FileMenuEntry {
  id: 'view' | 'reveal' | 'open' | 'copy'
  label: string
  disabled?: string | null
  separated?: boolean
}

/** The context menu of a file link, in order; a null target is a file that is not there. */
export function fileMenu(target: ResolvedPath | null): FileMenuEntry[] {
  return [
    ...(target ? [{ id: 'view' as const, label: 'Abrir prévia' }] : []),
    { id: 'reveal', label: revealLabel, disabled: target ? null : NOT_FOUND },
    { id: 'open', label: 'Abrir', disabled: !target ? NOT_FOUND : target.canOpen ? null : NOT_OPENED },
    { id: 'copy', label: 'Copiar caminho', separated: true }
  ]
}

/** the paths to mark as missing: unmistakable ones the disk answered "nothing" to (no answer at all marks nothing) */
export function missingPaths(projectId: string, paths: string[], answers: (ResolvedPath | null)[]): Set<string> {
  const absolute = /^(?:\/|~[\\/]|[a-z]:[\\/])/i
  return new Set(paths.filter((p, i) => answers[i] === null && surePath(p) && (projectId !== NO_PROJECT || absolute.test(p))))
}

/** under which id a project's texts look for files */
export const linkRoot = (p: { id: string; path?: string | null; demo?: boolean }): string => (!p.demo && p.path ? p.id : NO_PROJECT)
