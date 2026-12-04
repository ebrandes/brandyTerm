import { contextBridge, ipcRenderer } from 'electron'
import type { BrandyApi } from '../shared/api'
import type { AppState } from '../shared/types'

function listen<T>(channel: string, cb: (e: T) => void): () => void {
  const h = (_: unknown, e: T) => cb(e)
  ipcRenderer.on(channel, h)
  return () => ipcRenderer.removeListener(channel, h)
}

const api: BrandyApi = {
  platform: process.platform,
  getState: () => ipcRenderer.invoke('state:get'),
  onState: (cb) => {
    const h = (_: unknown, s: AppState) => cb(s)
    ipcRenderer.on('state', h)
    return () => ipcRenderer.removeListener('state', h)
  },
  openFolder: () => ipcRenderer.invoke('project:open-folder'),
  removeProject: (id) => ipcRenderer.invoke('project:remove', id),
  renameProject: (a) => ipcRenderer.invoke('project:rename', a),
  setProjectArchived: (a) => ipcRenderer.invoke('project:archive', a),
  clearCoordinatorContext: (a) => ipcRenderer.invoke('project:clear-context', a),
  revealProject: (a) => ipcRenderer.invoke('project:reveal', a),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  settingsFile: {
    export: () => ipcRenderer.invoke('settings:export'),
    import: () => ipcRenderer.invoke('settings:import'),
    open: () => ipcRenderer.invoke('settings:open-file'),
    applyText: (text) => ipcRenderer.invoke('settings:apply-text', text)
  },
  setWindowTheme: (id) => ipcRenderer.invoke('window:set-theme', id),
  setRemoteHidden: (a) => ipcRenderer.invoke('project:set-remote-hidden', a),
  setProjectAllowAll: (a) => ipcRenderer.invoke('project:set-allow-all', a),
  send: (a) => ipcRenderer.invoke('chat:send', a),
  saveAttachment: (a) => ipcRenderer.invoke('attach:save', a),
  openAttachment: (p) => ipcRenderer.invoke('attach:open', p),
  readArtifact: (a) => ipcRenderer.invoke('artifact:read', a),
  diffArtifact: (a) => ipcRenderer.invoke('artifact:diff', a),
  openArtifact: (a) => ipcRenderer.invoke('artifact:open', a),
  listCommands: (id) => ipcRenderer.invoke('commands:list', id),
  listFiles: (a) => ipcRenderer.invoke('fs:list', a),
  cancelThread: (a) => ipcRenderer.invoke('thread:cancel', a),
  cancelCoordinator: (a) => ipcRenderer.invoke('coordinator:cancel', a),
  interruptThread: (a) => ipcRenderer.invoke('thread:interrupt', a),
  parkThread: (a) => ipcRenderer.invoke('thread:park', a),
  approveTool: (a) => ipcRenderer.invoke('thread:approve', a),
  reportThread: (a) => ipcRenderer.invoke('thread:report', a),
  resolveThread: (a) => ipcRenderer.invoke('thread:resolve', a),
  retireThread: (a) => ipcRenderer.invoke('thread:retire', a),
  cancelQueued: (a) => ipcRenderer.invoke('queue:cancel', a),
  editQueued: (a) => ipcRenderer.invoke('queue:edit', a),
  resendQueued: (a) => ipcRenderer.invoke('queue:resend', a),
  approveApply: (id) => ipcRenderer.invoke('apply:approve', id),
  cancelApply: (id) => ipcRenderer.invoke('apply:cancel', id),
  retryApply: (id) => ipcRenderer.invoke('apply:retry', id),
  deferApply: (id) => ipcRenderer.invoke('apply:defer', id),
  setAllowAll: (a) => ipcRenderer.invoke('thread:allowAll', a),
  usageReport: (month) => ipcRenderer.invoke('usage:report', month),
  listArchived: (ids) => ipcRenderer.invoke('archive:list', ids),
  reopenArchived: (a) => ipcRenderer.invoke('archive:reopen', a),
  startProcess: (a) => ipcRenderer.invoke('process:start', a),
  stopProcess: (a) => ipcRenderer.invoke('process:stop', a),
  removeProcess: (a) => ipcRenderer.invoke('process:remove', a),
  detectedProcesses: (id) => ipcRenderer.invoke('process:detected', id),
  stopDetected: (a) => ipcRenderer.invoke('process:stop-detected', a),
  openPort: (p) => ipcRenderer.invoke('process:open-port', p),
  installPlugin: (a) => ipcRenderer.invoke('plugin:install', a),
  openPluginReport: (id) => ipcRenderer.invoke('plugin:open-report', id),
  openLogs: () => ipcRenderer.invoke('logs:open'),
  readLogs: (area) => ipcRenderer.invoke('logs:read', area),
  summarizeLogs: (area) => ipcRenderer.invoke('logs:summarize', area),
  cancelLogSummary: (area) => ipcRenderer.invoke('logs:summarize-cancel', area),
  setUserPlugin: (a) => ipcRenderer.invoke('userPlugins:set', a),
  toggleSkill: (a) => ipcRenderer.invoke('skills:toggle', a),
  installMissingSkills: (a) => ipcRenderer.invoke('skills:installMissing', a),
  refreshSkills: () => ipcRenderer.invoke('skills:refresh'),
  setSkillsLibrary: (a) => ipcRenderer.invoke('skills:setLibrary', a),
  accounts: {
    activate: (id) => ipcRenderer.invoke('accounts:activate', id),
    setAuto: (on) => ipcRenderer.invoke('accounts:auto', on),
    rename: (a) => ipcRenderer.invoke('accounts:rename', a),
    remove: (id) => ipcRenderer.invoke('accounts:remove', id),
    probe: (id) => ipcRenderer.invoke('accounts:probe', id),
    addToken: (a) => ipcRenderer.invoke('accounts:add-token', a),
    loginStart: (a) => ipcRenderer.invoke('accounts:login-start', a),
    loginCode: (code) => ipcRenderer.invoke('accounts:login-code', code),
    loginCancel: () => ipcRenderer.invoke('accounts:login-cancel')
  },
  connectors: {
    presets: () => ipcRenderer.invoke('connectors:presets'),
    add: (a) => ipcRenderer.invoke('connectors:add', a),
    update: (a) => ipcRenderer.invoke('connectors:update', a),
    remove: (a) => ipcRenderer.invoke('connectors:remove', a),
    enable: (a) => ipcRenderer.invoke('connectors:enable', a),
    test: (a) => ipcRenderer.invoke('connectors:test', a),
    login: (a) => ipcRenderer.invoke('connectors:login', a),
    loginCancel: (a) => ipcRenderer.invoke('connectors:login-cancel', a),
    revokeAlways: (a) => ipcRenderer.invoke('connectors:revoke-always', a),
    importList: () => ipcRenderer.invoke('connectors:import-list'),
    import: (a) => ipcRenderer.invoke('connectors:import', a)
  },
  agentActions: {
    run: (agent, kind, expect) => ipcRenderer.invoke('agents:action-run', { agent, kind, expect }),
    cancel: () => ipcRenderer.invoke('agents:action-cancel'),
    recheck: () => ipcRenderer.invoke('agents:recheck'),
    onStatus: (cb) => listen('agents:action-status', cb)
  },
  update: {
    get: () => ipcRenderer.invoke('update:get'),
    onChange: (cb) => listen('update:status', cb),
    openRelease: () => ipcRenderer.invoke('update:open-release')
  },
  files: {
    resolve: (a) => ipcRenderer.invoke('files:resolve', a),
    preview: (path) => ipcRenderer.invoke('files:preview', path),
    open: (path) => ipcRenderer.invoke('files:open', path),
    reveal: (path) => ipcRenderer.invoke('files:reveal', path)
  },
  browser: {
    get: () => ipcRenderer.invoke('browser:get'),
    onChange: (cb) => listen('browser:changed', cb),
    onReveal: (cb) => listen('browser:reveal', cb),
    show: (rect) => ipcRenderer.invoke('browser:show', rect),
    setBounds: (rect) => ipcRenderer.invoke('browser:bounds', rect),
    hide: () => ipcRenderer.invoke('browser:hide'),
    open: () => ipcRenderer.invoke('browser:open'),
    close: () => ipcRenderer.invoke('browser:close'),
    newTab: () => ipcRenderer.invoke('browser:tab-new'),
    activateTab: (id) => ipcRenderer.invoke('browser:tab-activate', id),
    closeTab: (id) => ipcRenderer.invoke('browser:tab-close', id),
    setPanelOpen: (open) => ipcRenderer.invoke('browser:panel', open),
    navigate: (input) => ipcRenderer.invoke('browser:navigate', input),
    nav: (action) => ipcRenderer.invoke('browser:nav', action),
    setDevice: (device) => ipcRenderer.invoke('browser:device', device),
    importInfo: () => ipcRenderer.invoke('browser:import-info'),
    importChrome: (req) => ipcRenderer.invoke('browser:import', req),
    fill: (username) => ipcRenderer.invoke('browser:fill', username),
    clearData: () => ipcRenderer.invoke('browser:clear')
  },
  general: {
    send: (text) => ipcRenderer.invoke('general:send', text),
    setAgent: (agent) => ipcRenderer.invoke('general:set-agent', agent),
    confirm: (proposalId, option) => ipcRenderer.invoke('general:confirm', { proposalId, option }),
    cancel: (proposalId) => ipcRenderer.invoke('general:cancel', proposalId),
    stop: () => ipcRenderer.invoke('general:stop'),
    archived: () => ipcRenderer.invoke('general:archived')
  },
  notify: {
    setView: (view) => ipcRenderer.invoke('notify:view', view),
    takeTarget: () => ipcRenderer.invoke('notify:take-target'),
    onOpen: (cb) => listen('notify:open', cb)
  },
  remote: {
    hosts: () => ipcRenderer.invoke('remote:hosts'),
    onHosts: (cb) => listen('remote:hosts', cb),
    onState: (cb) => listen('remote:state', cb),
    states: () => ipcRenderer.invoke('remote:states'),
    call: (a) => ipcRenderer.invoke('remote:call', a),
    openBytes: (a) => ipcRenderer.invoke('remote:open-bytes', a),
    status: () => ipcRenderer.invoke('remote:status'),
    openPairing: () => ipcRenderer.invoke('remote:open-pairing'),
    openPhonePairing: () => ipcRenderer.invoke('remote:open-phone-pairing'),
    closePairing: () => ipcRenderer.invoke('remote:close-pairing'),
    devices: () => ipcRenderer.invoke('remote:devices'),
    revoke: (a) => ipcRenderer.invoke('remote:revoke', a),
    setTerminal: (a) => ipcRenderer.invoke('remote:set-terminal', a),
    setBrowser: (a) => ipcRenderer.invoke('remote:set-browser', a),
    discovered: () => ipcRenderer.invoke('remote:discovered'),
    discover: (on) => ipcRenderer.invoke('remote:discover', on),
    pair: (a) => ipcRenderer.invoke('remote:pair', a),
    rename: (name) => ipcRenderer.invoke('remote:rename', name),
    viewOpen: (a) => ipcRenderer.invoke('remote:view-open', a),
    grants: () => ipcRenderer.invoke('view:grants'),
    revokeGrant: (id) => ipcRenderer.invoke('view:revoke', id)
  },
  term: {
    open: (a) => ipcRenderer.invoke('term:open', a),
    write: (a) => ipcRenderer.invoke('term:write', a),
    resize: (a) => ipcRenderer.invoke('term:resize', a),
    kill: (id) => ipcRenderer.invoke('term:kill', id),
    onData: (cb) => listen('term:data', cb),
    onExit: (cb) => listen('term:exit', cb),
    readClipboard: () => ipcRenderer.invoke('clipboard:read'),
    writeClipboard: (text) => ipcRenderer.invoke('clipboard:write', text)
  },
  pluginAdd: {
    pickFolder: () => ipcRenderer.invoke('pluginAdd:pick-folder'),
    analyze: (a) => ipcRenderer.invoke('pluginAdd:analyze', a),
    inspect: (a) => ipcRenderer.invoke('pluginAdd:inspect', a),
    scan: (a) => ipcRenderer.invoke('pluginAdd:scan', a),
    install: (a) => ipcRenderer.invoke('pluginAdd:install', a),
    cancel: (token) => ipcRenderer.invoke('pluginAdd:cancel', token),
    remove: (id) => ipcRenderer.invoke('pluginAdd:remove', id)
  }
}

contextBridge.exposeInMainWorld('brandy', api)
