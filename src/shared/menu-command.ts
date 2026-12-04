import type { SectionId } from './drawer-sections.ts'

/** What a native menu item asks the window to do. */
export type MenuCommand =
  | { open: SectionId }
  | { toggle: true }
  | { general: true }
  | { openFolder: true }
  | { settings: true }
