import { join } from 'node:path'
import { app } from 'electron'
import type { AppSettings, Project, SettingsPatch } from '../shared/types.ts'
import { createSettingsStore } from './settings-store.ts'

/** App-wide settings, kept in userData so they survive restarts (the logic: settings-store.ts). */

let store: ReturnType<typeof createSettingsStore> | undefined

/** made on first use: userData is only final after the app set it up */
export function settingsStore(): ReturnType<typeof createSettingsStore> {
  const dir = () => app.getPath('userData')
  return (store ??= createSettingsStore({
    settingsFile: join(dir(), 'settings.json'),
    localFile: join(dir(), 'local-state.json'),
    themeFile: join(dir(), 'window-theme.json')
  }))
}

/** `projects` carries the old per-project "permitir tudo" switch into the app setting once. */
export const loadSettings = (projects: Project[]): AppSettings => settingsStore().load(projects)

export const appSettings = (): AppSettings => store?.get() ?? {}

export const updateSettings = (patch: SettingsPatch): AppSettings => settingsStore().update(patch)

/** The skills library repo (unset: the default). Only skills:setLibrary calls it, after checking the repo and moving the clone. */
export const setSkillsLibrary = (repo: string | undefined): AppSettings => settingsStore().setSkillsLibrary(repo)

/** a project removed from the app: its lastSeen entry goes, and it is no longer the one reopened at startup */
export const forgetProjectSettings = (projectId: string, lastSeen: Record<string, string>): AppSettings =>
  settingsStore().forgetProject(projectId, lastSeen)
