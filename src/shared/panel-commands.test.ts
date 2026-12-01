// "/plugins", "/skills" and "/mcps" open a window in the app; everything else goes on as before.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PANEL_COMMANDS, panelOfSuggestion, parsePanelCommand, withPanelCommands } from './panel-commands.ts'
import type { SlashCommand } from './types.ts'

test('only the bare commands open a window, with spaces around allowed', () => {
  assert.equal(parsePanelCommand('/plugins'), 'plugins')
  assert.equal(parsePanelCommand('/skills '), 'skills')
  assert.equal(parsePanelCommand('  /mcps\n'), 'mcps')
  assert.equal(parsePanelCommand('/MCPS'), 'mcps')
})

test('unknown commands, arguments and plain text are sent normally', () => {
  for (const text of ['/plugin', '/mcp', '/skill-init', '/plugins agora', '/pessoal:skills', 'veja /plugins', 'plugins', '//plugins', '/', ''])
    assert.equal(parsePanelCommand(text), null, text)
})

test('the three are offered by the "/" menu and replace a same-named command from a plugin or project', () => {
  const found: SlashCommand[] = [
    { name: 'clear', description: '', source: 'app' },
    { name: 'skills', description: 'do projeto', source: 'project' },
    { name: 'x:plugins', description: '', source: 'plugin' }
  ]
  const all = withPanelCommands(found)
  assert.deepEqual(all.map((c) => c.name), ['plugins', 'skills', 'mcps', 'clear', 'x:plugins'])
  assert.equal(all[1].source, 'app')
  assert.ok(PANEL_COMMANDS.every((c) => c.description))
})

test('a picked suggestion opens its window; another command is only completed', () => {
  assert.equal(panelOfSuggestion(PANEL_COMMANDS[2]), 'mcps')
  assert.equal(panelOfSuggestion({ name: 'help', description: '', source: 'app' }), null)
  assert.equal(panelOfSuggestion({ name: 'skills', description: '', source: 'project' }), null)
})
