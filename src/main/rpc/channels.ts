import type { RemoteRule } from './registry.ts'

/** remote rule of every IPC channel; registrations take theirs from here */
export const RULES = {
  'state:get': 'pass',
  'chat:send': 'pass',
  'commands:list': 'pass',
  'fs:list': 'pass',
  'thread:cancel': 'pass',
  'coordinator:cancel': 'pass',
  'thread:interrupt': 'pass',
  'thread:park': 'pass',
  'thread:approve': 'pass',
  'thread:resolve': 'pass',
  'thread:report': 'pass',
  'thread:retire': 'pass',
  'queue:cancel': 'pass',
  'queue:edit': 'pass',
  'queue:resend': 'pass',
  'thread:allowAll': 'pass',
  'archive:list': 'pass',
  'archive:reopen': 'pass',
  'artifact:read': 'pass',
  'artifact:diff': 'pass',
  'process:start': 'pass',
  'process:stop': 'pass',
  'process:remove': 'pass',
  'attach:save': 'pass',
  'userPlugins:set': 'pass',
  'project:remove': 'pass',
  'project:rename': 'pass',
  'project:archive': 'pass',
  'project:clear-context': 'pass',
  // local disk only on the host: a remote client reaches these through their remote variants (remote-calls.ts)
  'fs:browse': 'pass',
  'project:add-path': 'pass',
  'attach:read': 'pass',
  'artifact:bytes': 'pass',
  // local-only: the remote variant arrives with the remote file/open work
  'project:open-folder': 'local-only',
  'project:reveal': 'local-only',
  'attach:open': 'local-only',
  'artifact:open': 'local-only',
  'process:open-port': 'local-only',
  'process:detected': 'local-only',
  'process:stop-detected': 'local-only',
  'term:open': 'terminal',
  'term:write': 'terminal',
  'term:resize': 'terminal',
  'term:kill': 'terminal',
  'settings:set': 'deny', 'window:set-theme': 'deny',
  // dialogs and files of this machine
  'settings:export': 'deny', 'settings:import': 'deny', 'settings:open-file': 'deny', 'settings:apply-text': 'deny',
  // approving changes this machine's project folders: only its own user does it
  'apply:approve': 'deny',
  'apply:cancel': 'deny',
  'apply:retry': 'deny',
  'apply:defer': 'deny',
  // the switch can install a plugin, and the library is this machine's
  'skills:toggle': 'deny',
  'skills:installMissing': 'deny',
  'skills:setLibrary': 'deny',
  'skills:refresh': 'deny',
  // only the owner decides which projects other machines may see
  'project:set-remote-hidden': 'deny',
  // only the owner unlocks a project on this machine
  'project:set-allow-all': 'deny',
  'plugin:install': 'deny',
  'plugin:open-report': 'deny',
  // installing brings code that runs here, from folders and repositories this machine can reach
  'pluginAdd:pick-folder': 'deny', 'pluginAdd:analyze': 'deny', 'pluginAdd:inspect': 'deny', 'pluginAdd:scan': 'deny',
  'pluginAdd:install': 'deny', 'pluginAdd:cancel': 'deny', 'pluginAdd:remove': 'deny',
  // the diagnostic logs folder of this machine
  'logs:open': 'deny',
  // reading and summarizing them: the summary spends this machine's account
  'logs:read': 'deny',
  'logs:summarize': 'deny',
  'logs:summarize-cancel': 'deny',
  // spend of every project of this machine, hidden ones included
  'usage:report': 'deny',
  'accounts:activate': 'deny',
  'accounts:auto': 'deny',
  'accounts:rename': 'deny',
  'accounts:remove': 'deny',
  'accounts:probe': 'deny',
  'accounts:add-token': 'deny',
  'accounts:login-start': 'deny',
  'accounts:login-code': 'deny',
  'accounts:login-cancel': 'deny',
  // connectors are installed, configured and logged in only on the machine they belong to
  'connectors:presets': 'deny',
  'connectors:add': 'deny',
  'connectors:update': 'deny',
  'connectors:remove': 'deny',
  'connectors:enable': 'deny',
  'connectors:test': 'deny',
  'connectors:login': 'deny',
  'connectors:login-cancel': 'deny',
  'connectors:revoke-always': 'deny',
  'connectors:import-list': 'deny',
  'connectors:import': 'deny',
  'clipboard:read': 'deny',
  'clipboard:write': 'deny',
  // pairing and device management never run on behalf of a remote
  'remote:hosts': 'deny',
  'remote:states': 'deny',
  'remote:call': 'deny',
  'remote:open-pairing': 'deny',
  'remote:close-pairing': 'deny',
  'remote:devices': 'deny',
  'remote:revoke': 'deny',
  'remote:set-terminal': 'deny',
  'remote:discovered': 'deny',
  'remote:discover': 'deny',
  'remote:pair': 'deny',
  'remote:rename': 'deny',
  'remote:open-bytes': 'deny',
  'remote:status': 'deny',
  // notifications are about this machine's window
  // the version and update notice of this machine's app
  'update:get': 'deny',
  'update:open-release': 'deny',
  // a paired computer asks; this machine runs its own table's command (a phone is refused)
  'agents:action-run': 'pass',
  'agents:action-cancel': 'pass',
  'agents:recheck': 'pass',
  'notify:view': 'deny',
  'notify:take-target': 'deny',
  // the internal browser holds this user's logins: only this machine's window drives it
  'browser:get': 'deny',
  'browser:show': 'deny',
  'browser:bounds': 'deny',
  'browser:hide': 'deny',
  'browser:open': 'deny',
  'browser:close': 'deny',
  'browser:tab-new': 'deny',
  'browser:tab-activate': 'deny',
  'browser:tab-close': 'deny',
  'browser:panel': 'deny',
  'browser:navigate': 'deny',
  'browser:nav': 'deny',
  'browser:device': 'deny',
  'browser:import-info': 'deny',
  'browser:import': 'deny',
  'browser:fill': 'deny',
  'browser:clear': 'deny',
  // the live mirror a paired device drives, only with the per-device browser permission
  'browser:mirror-tabs': 'browser',
  'browser:mirror-start': 'browser',
  'browser:mirror-stop': 'browser',
  'browser:mirror-input': 'browser',
  'browser:mirror-activate': 'browser',
  'browser:mirror-nav': 'browser',
  'browser:mirror-navigate': 'browser',
  // for the phone page: the other computers this one sees on the network
  'remote:peers': 'pass',
  'remote:open-phone-pairing': 'deny',
  'remote:set-browser': 'deny',
  // the general chat spends this machine's account and clones or opens its folders
  'general:send': 'deny',
  'general:set-agent': 'deny',
  'general:confirm': 'deny',
  'general:cancel': 'deny',
  'general:stop': 'deny',
  'general:archived': 'deny',
  // viewing a file of another machine: paired computers ask, view-access decides per device and per call
  'view:resolve': 'pass', 'view:locate': 'pass', 'view:grant': 'pass', 'view:stat': 'pass', 'view:read': 'pass',
  // the granted folders are managed, and viewers opened, only on this machine
  'view:grants': 'deny', 'view:revoke': 'deny', 'remote:view-open': 'deny',
  // paths named in chat: they look at, open and reveal files anywhere on this machine's disk
  'files:resolve': 'deny', 'files:preview': 'deny', 'files:open': 'deny', 'files:reveal': 'deny'
} as const satisfies Record<string, RemoteRule>

export type Channel = keyof typeof RULES

/** registered on the host but reached only through remote:call, so the preload never invokes them */
export const REMOTE_ONLY: string[] = [
  'fs:browse', 'project:add-path', 'attach:read', 'artifact:bytes', 'remote:peers',
  'browser:mirror-tabs', 'browser:mirror-start', 'browser:mirror-stop', 'browser:mirror-input', 'browser:mirror-activate', 'browser:mirror-nav', 'browser:mirror-navigate',
  'view:resolve', 'view:locate', 'view:grant', 'view:stat', 'view:read'
]

export const EXPECTED_CHANNELS: string[] = Object.keys(RULES)

export const ruleOf = (c: Channel): RemoteRule => RULES[c]
