/**
 * A "locked" codex run has no tools at all (the general chat). The read-only sandbox alone still lets
 * codex run commands and read any file, so every tool feature is switched off and the user's config
 * (MCP servers) and rules are not loaded. Nothing is written to ~/.codex. A codex that does not know
 * one of these names refuses to start, which fails closed. `web` turns codex's own web search back on;
 * code mode stays off, and its host must stay on, because a disabled host fails every tool closed.
 */
const OFF = [
  'shell_tool', 'unified_exec', 'unified_exec_tty', 'shell_snapshot', 'apps', 'browser_use',
  'browser_use_external', 'browser_use_full_cdp_access', 'computer_use', 'hooks', 'image_generation',
  'memories', 'multi_agent', 'plugins', 'view_image', 'in_app_browser', 'code_mode_host',
  'tool_suggest', 'skill_search', 'skill_mcp_dependency_install', 'goals', 'remote_plugin',
  'workspace_dependencies', 'code_mode'
]

export function codexLockArgs(web = false): string[] {
  return [
    ...OFF.filter((f) => !web || f !== 'code_mode_host').flatMap((f) => ['--disable', f]),
    '-c', `web_search="${web ? 'live' : 'disabled'}"`,
    '--ignore-user-config',
    '--ignore-rules'
  ]
}
