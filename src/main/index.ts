import { app, BrowserWindow, Menu, nativeImage, powerSaveBlocker, protocol, session, shell } from 'electron'
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { Engine } from './engine.ts'
import { JsonStore } from './store.ts'
import { killAll } from './adapters/proc.ts'
import { closeSdkSessions } from './adapters/claude-sdk.ts'
import { killAllTerminals, registerTerminalIpc } from './terminal.ts'
import { ARTIFACT_SCHEME, registerArtifactIpc } from './artifact-ipc.ts'
import { configureThreadMedia, resolveCited } from './thread-media.ts'
import { registerRemoteCalls } from './remote/remote-calls.ts'
import { registerViewIpc } from './remote/view-ipc.ts'
import { createViewSessions, leavesViewOrigin, serve, VIEW_PROTOCOL, VIEW_SCHEME } from './remote-view-protocol.ts'
import { ATTACHMENT_SCHEME, attachmentsRoot, registerAttachmentIpc } from './attachments.ts'
import { registerFsIpc } from './fs-list.ts'
import { Accounts } from './accounts.ts'
import { registerAccountIpc } from './account-ipc.ts'
import { registerArchiveIpc } from './archive-ipc.ts'
import { registerProcScanIpc } from './proc-scan-ipc.ts'
import { archiveDirFor } from './archive.ts'
import { registerUsageIpc } from './usage-ipc.ts'
import { registerProjectActionsIpc } from './project-actions-ipc.ts'
import { registerGeneralIpc } from './general-ipc.ts'
import { setClaudeAuth } from './adapters/auth.ts'
import { setCodeMode } from './adapters/claude-env.ts'
import { setConciseOutput } from './adapters/claude-style.ts'
import { appSettings } from './settings.ts'
import { refreshSettings, registerSettingsIpc } from './settings-ipc.ts'
import { loadIdentity } from './remote/identity.ts'
import { startBackground } from './background.ts'
import { startRemote, type Remote } from './remote/index.ts'
import { terminalAccess } from './remote/terminal-access.ts'
import { startClient } from './remote/client-ipc.ts'
import type { RemoteHosts } from './remote/hosts.ts'
import { registerAppIpc } from './app-ipc.ts'
import { registerUpdateIpc } from './update-ipc.ts'
import { registerAgentLatest } from './agent-latest-ipc.ts'
import { registerAgentActionsIpc } from './agent-actions-ipc.ts'
import { registry } from './rpc/registry.ts'
import { bindIpc } from './rpc/ipc.ts'
import { configureDiagLog, diagLog } from './diag-log.ts'
import { cleanBrowserData, OLD_PARTITION } from './browser-cleanup.ts'
import { configureLedger } from './usage-ledger.ts'
import { startConnectors } from './connectors/index.ts'
import { registerConnectorsIpc } from './connectors/connectors-ipc.ts'
import { rereadSkills, startSkills } from './skills/wiring.ts'
import { ApplyQueue } from './apply-queue.ts'
import { appGateway } from './apply-gateway.ts'
import { bindApplyPending } from './apply-pending.ts'
import { maybeSynthesize } from './synthesis.ts'
import { registerApplyIpc } from './apply-ipc.ts'
import { registerLogsIpc } from './logs-ipc.ts'
import { startNotifications } from './notify/index.ts'
import { perfFlush, perfMark, perfOn, perfPush, perfScenario, perfSwitches, perfWindow, startPerf } from './perf.ts'
import { startPerfLoad } from './perf-load.ts'
import { hiddenOn, hideApp, keepHidden } from './hidden.ts'
import { createStatePush } from './state-push.ts'
import { loadWindowTheme } from './window-theme.ts'
import { registerWindowThemeIpc } from './window-theme-ipc.ts'
import { menuTemplate } from './app-menu.ts'

const isMac = process.platform === 'darwin'

/** app icon: resources/ in dev, the packaged resources folder in a build */
function iconPath(): string | undefined {
  const res = (process as { resourcesPath?: string }).resourcesPath
  return [join(__dirname, '../../resources/icon.png'), res && join(res, 'icon.png')].find((f): f is string => !!f && existsSync(f))
}
let engine: Engine
let win: BrowserWindow | null = null

let stopBackground = (): void => {}
let remote: Remote | null = null
let hosts: RemoteHosts | null = null
const viewSessions = createViewSessions()

const statePush = createStatePush({
  window: () => win,
  send: (w) => perfPush(() => w.webContents.send('state', engine.state))
})
const pushState = statePush.push

perfSwitches()
hideApp(app, powerSaveBlocker)

/** the renderer's theme, kept for the colors the window has before the page paints */
const themeFile = (): string => join(app.getPath('userData'), 'window-theme.json')

function createWindow(): void {
  const colors = loadWindowTheme(themeFile()).window
  win = new BrowserWindow({
    width: 1672,
    height: 941,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: colors.background,
    show: false,
    title: 'BrandyTerm',
    icon: iconPath(),
    titleBarStyle: 'hidden',
    ...(isMac
      ? { trafficLightPosition: { x: 6, y: 16 } }
      : { titleBarOverlay: { color: colors.background, symbolColor: colors.symbol, height: 40 } }),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Chromium's PDF viewer, for PDFs in the file preview
      plugins: true,
      ...(hiddenOn ? { backgroundThrottling: false } : {})
    }
  })

  if (hiddenOn) keepHidden(win)
  perfWindow(win)
  win.once('ready-to-show', () => {
    perfMark('ready-to-show')
    // a measuring window does not take the keyboard from whoever is working
    if (perfOn) win?.showInactive()
    else win?.show()
  })
  // skills, plugins, a skills.json or settings.json changed outside the app show when the user comes back
  win.on('focus', () => {
    refreshSettings(engine)
    rereadSkills()
    pushState()
  })
  // pushes are held while the window is out of sight
  win.on('show', statePush.resume)
  win.on('restore', statePush.resume)
  win.on('closed', () => {
    win = null
  })
  win.webContents.on('will-frame-navigate', (e) => {
    if (!e.isMainFrame && e.frame && leavesViewOrigin(e.frame.url, e.url)) e.preventDefault()
  })
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'] + (perfOn ? `?perf=${perfScenario}` : ''))
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'), perfOn ? { query: { perf: perfScenario } } : undefined)
  }
}

// Electron keeps only the last call: every privileged scheme goes in this one
protocol.registerSchemesAsPrivileged([ATTACHMENT_SCHEME, ARTIFACT_SCHEME, VIEW_SCHEME])

// A second dev instance on the same Mac: its own data folder and no single-instance lock (nothing reads
// userData at import time, so setting it here, before whenReady, is early enough)
const dataOverride = process.env.BRANDY_USER_DATA ? resolve(process.env.BRANDY_USER_DATA) : null
if (dataOverride) {
  mkdirSync(dataOverride, { recursive: true })
  app.setPath('userData', dataOverride)
  // a measuring run leaves nothing in the real log folder
  if (perfOn) app.setAppLogsPath(join(dataOverride, 'logs'))
}

if (!dataOverride && !app.requestSingleInstanceLock()) app.quit()

app.whenReady().then(async () => {
  perfMark('start')
  const debugLogs = !app.isPackaged || process.env.BRANDYTERM_DEBUG === '1'
  configureDiagLog({ dir: app.getPath('logs'), debug: debugLogs })
  // leftovers of the removed built-in browser; fire and forget, never delays the window
  void cleanBrowserData(app.getPath('userData'), {
    list: (dir) => { try { return readdirSync(dir) } catch { return [] } },
    remove: (p) => rmSync(p, { recursive: true, force: true }),
    clearPartition: async () => {
      const ses = session.fromPartition(OLD_PARTITION)
      await ses.clearStorageData()
      await ses.clearCache()
    },
    log: (msg) => diagLog('update', 'warn', msg),
  }).catch((e) => diagLog('update', 'warn', `browser cleanup: ${String(e)}`))
  const stateFile = join(app.getPath('userData'), 'brandyterm-state.json')
  const usageDir = join(app.getPath('userData'), 'usage')
  // before the engine starts: it may resume queued threads
  configureLedger(usageDir)
  const store = new JsonStore(stateFile)
  if (perfOn) store.onFlush = perfFlush
  engine = new Engine(store)
  engine.on('change', pushState)
  startPerf(engine)
  // accounts first: every Claude run (even the ones init may start) bills the active account
  const accounts = new Accounts()
  accounts.init()
  setClaudeAuth(accounts.auth())
  setCodeMode(() => appSettings().codeMode !== false)
  setConciseOutput(() => appSettings().conciseOutput === true)
  engine.state.accounts = accounts.state
  accounts.on('change', pushState)
  await engine.init()
  perfMark('engine.init')
  startPerfLoad(engine, () => win)
  engine.state.machine = loadIdentity()
  engine.state.accounts = accounts.state
  registerAccountIpc(accounts)
  registerArchiveIpc(engine, archiveDirFor(stateFile))
  registerUsageIpc(engine, usageDir, archiveDirFor(stateFile))
  registerProjectActionsIpc(engine, archiveDirFor(stateFile))
  const general = registerGeneralIpc(engine, app.getPath('userData'), archiveDirFor(stateFile))
  // before the engine saves for the last time: what was running is flagged on the next start
  app.prependOnceListener('before-quit', () => general.dispose())
  stopBackground = startBackground(engine)
  remote = startRemote(engine)
  const client = startClient({ engine, remote, getWin: () => win })
  hosts = client
  protocol.handle(VIEW_PROTOCOL, (request) =>
    serve(request, { sessions: viewSessions, call: (m, channel, arg) => client.call(m, channel, arg) }))
  registerViewIpc({
    projects: () => engine.state.projects, trust: remote.trust, userData: () => app.getPath('userData'),
    sessions: viewSessions, machines: () => client.list().map((h) => h.machine.id)
  })
  // a measuring run must not spend tokens
  if (!perfOn) void accounts.keepFresh()
  registerAppIpc({ engine, getWin: () => win, pushState })
  registerAttachmentIpc()
  registerLogsIpc()
  registerSettingsIpc(engine, () => win)
  registerWindowThemeIpc({ file: themeFile(), getWin: () => win })
  registerUpdateIpc(() => win)
  registerAgentActionsIpc(() => win, engine)
  registerAgentLatest(engine)
  const projectRoot = (id: string) => {
    const p = engine.state.projects.find((x) => x.id === id)
    return p && !p.demo ? p.path : null
  }
  registerTerminalIpc(projectRoot, remote ? terminalAccess({
    enabled: () => appSettings().remote?.enabled === true, trust: remote.trust,
    state: () => engine.state, onState: (cb) => void engine.on('change', cb),
    push: (id, topic, payload) => void remote?.server()?.pushTo(id, topic, payload)
  }) : undefined)
  registerProcScanIpc(engine)
  registerFsIpc(projectRoot)
  configureThreadMedia(app.getPath('userData'))
  registerArtifactIpc(projectRoot, (projectId, threadId, id) =>
    resolveCited(projectId, engine.state.projects.find((p) => p.id === projectId)?.threads.find((t) => t.id === threadId), id))
  registerRemoteCalls({
    engine, attachmentsRoot, rootOf: projectRoot, userData: () => app.getPath('userData'),
    hiddenRoots: () => engine.state.projects.filter((p) => p.remoteHidden && p.path).map((p) => p.path as string)
  })
  const skills = startSkills(engine)
  // worktrees waiting to be applied, only while nothing runs; what restarts this app (from source) also waits for approval
  const applyQueue = new ApplyQueue(engine, app.getPath('userData'), Date.now, app.isPackaged ? undefined : app.getAppPath())
  await applyQueue.start().catch((e) => console.error('[apply]', e))
  perfMark('applyQueue.start')
  app.once('before-quit', () => applyQueue.stop())
  registerApplyIpc(applyQueue)
  // an approval decided in the queue also resolves the thread that waited for it
  app.once('before-quit', bindApplyPending(engine, applyQueue, {
    reporter: engine.reporter, synthesize: (p, id) => maybeSynthesize(engine, p, id),
    pump: (p) => engine.pump(p), touch: () => engine.touch()
  }))
  const connectors = await startConnectors({
    engine, userData: app.getPath('userData'), hosts: hosts ?? undefined, getWin: () => win?.webContents,
    app: appGateway(applyQueue, engine), ...skills
  })
  perfMark('startConnectors')
  app.once('before-quit', () => void connectors.stop())
  registerConnectorsIpc(connectors.deps)
  const icon = iconPath()
  startNotifications({ engine, hosts, getWin: () => win, createWindow, icon })
  bindIpc(registry)
  if (isMac && icon && !hiddenOn) app.dock?.setIcon(nativeImage.createFromPath(icon))
  createWindow()
  perfMark('createWindow')
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate({
    mac: isMac,
    dev: !app.isPackaged,
    send: (c) => {
      if (win && !win.isDestroyed()) win.webContents.send('menu:command', c)
    }
  })))
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  stopBackground()
  hosts?.stop()
  void remote?.stop()
  engine?.shutdown()
  killAllTerminals()
  closeSdkSessions()
  killAll()
})

app.on('window-all-closed', () => {
  if (!isMac) app.quit()
})
