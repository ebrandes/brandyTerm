// The answer to "show me this file" for a path outside the project folder (the project's own go by artifact:read).
import type { ArtifactContent } from './artifact-types.ts'

export interface FilePreview {
  /** absolute, with symbolic links followed */
  path: string
  content: ArtifactContent
  /** brandy-art:// address of the file's bytes; '' for a folder */
  url: string
  /** the default app may open it */
  canOpen: boolean
}
