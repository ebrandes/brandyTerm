// What the threads' browser tools need from the internal browser (BrowserPage satisfies it).
import type { NativeImage, WebContents } from 'electron'
import type { BrowserState } from '../../shared/browser-types.ts'

export interface AgentTab {
  readonly id: number
  error?: string
  contents(): WebContents | null
  url(): string
}

export interface AgentBrowser {
  state(): BrowserState
  openTab(): AgentTab | null
  tabList(): readonly AgentTab[]
  tabById(id: number): AgentTab | null
  activateTab(id: number): void
  closeTab(id: number): void
}

export interface ShotDeps {
  /** where the screenshot files go */
  dir: string
  /** nativeImage.createFromBuffer */
  imageFrom: (png: Buffer) => NativeImage
}

export type Args = Record<string, unknown>

/** a tab with a live page */
export interface Live {
  tab: AgentTab
  wc: WebContents
}
