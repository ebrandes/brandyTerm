/** Something the composer offers after "/": an app command, a plugin skill/command or a project command. */
export interface SlashCommand {
  name: string
  description: string
  source: 'app' | 'plugin' | 'project'
  /** a skill (model-invoked through the Skill tool), not just a user command */
  skill?: boolean
}

/** A file or folder offered after "@" in the composer. */
export interface FsEntry {
  /** the text inserted after "@": relative to the project root, or as typed for "~/" and "/" paths; folders end with '/' */
  path: string
  kind: 'file' | 'dir'
}
