import { test } from 'node:test'
import assert from 'node:assert/strict'
import { liveLine, liveNote, plainActivity, plainStep } from './plain-activity.ts'

const SCREEN = ["Bash cd '.-wt-stop'; git diff HEAD~1 > /tmp/stop-exec.patch; cd '.'; git apply", 'mcp__brandy__queue_apply']

test('the raw commands of the card become one human sentence', () => {
  assert.equal(plainActivity(SCREEN), 'Por último, preparou as alterações e pediu para aplicar as alterações.')
})

test('shell commands are named by what they do', () => {
  const cases: [string, string][] = [
    ['Bash git status --short', 'conferiu as alterações'],
    ['$ git -C ../wt log --oneline', 'conferiu as alterações'],
    ['Bash cd x && git commit -m "a; b"', 'preparou as alterações'],
    ['Bash cd x && npm test 2>&1 | tail -20', 'rodou os testes'],
    ['$ node --test src/a.test.ts', 'rodou os testes'],
    ['Bash npm run typecheck', 'verificou os tipos'],
    ['Bash npm run build', 'gerou o build'],
    ['Bash rg -n "build" src', 'procurou no código'],
    ['run_command python3 x.py', 'rodou comandos no terminal']
  ]
  for (const [step, said] of cases) assert.equal(plainStep(step, 'past'), said, step)
})

test('files, connectors and subagents keep only what a person reads', () => {
  assert.equal(plainStep('Read ./src/main/settle.ts', 'past'), 'leu settle.ts')
  assert.equal(plainStep('↳ Explore · Edit ./src/a.css', 'past'), 'editou a.css')
  assert.equal(plainStep('Grep foo|bar', 'past'), 'procurou no código')
  assert.equal(plainStep('mcp__railway__list_projects', 'past'), 'usou o conector railway')
  assert.equal(plainStep('MCP brandy · queue_apply', 'past'), 'pediu para aplicar as alterações')
  assert.equal(plainStep('MCP github · get_issue', 'now'), 'Usando o conector github')
  assert.equal(plainStep('REPL: Conferir os testes', 'past'), 'Conferir os testes')
  assert.equal(plainStep('Agente Explore: Mapear o cartão', 'past'), 'Mapear o cartão')
  assert.equal(plainStep('Navegador: abrir http://localhost:3000/x', 'past'), 'usou o navegador')
  assert.equal(plainStep('file_change', 'past'), 'editou arquivos')
  assert.equal(plainStep('Bash npm test', 'now'), 'Rodando os testes')
})

test('plan tools and unreadable labels are hidden', () => {
  for (const step of ['TaskCreate', 'TaskUpdate 3', 'TodoWrite', 'REPL', 'Estranho /a/b', 'x__y', 'a; b | c'])
    assert.equal(plainStep(step, 'past'), undefined, step)
})

test('sentences the app wrote stay as they are', () => {
  for (const note of ['Aguardando sua resposta', 'Preparando a pergunta…', 'Limite da conta atingido; continuando na conta B'])
    assert.equal(plainStep(note, 'now'), note)
})

test('activity skips repeats and says nothing when nothing is readable', () => {
  assert.equal(plainActivity(['Read a.ts', 'Bash npm test', 'Bash npm test', 'TaskUpdate']), 'Por último, leu a.ts e rodou os testes.')
  assert.equal(plainActivity(['REPL: Conferir os testes']), 'Por último, conferir os testes.')
  assert.equal(plainActivity(['TaskCreate']), undefined)
  assert.equal(plainActivity([]), undefined)
})

test('the line of a running thread never falls back to a raw command', () => {
  assert.equal(liveLine('Estranho /a/b'), 'Trabalhando…')
  assert.equal(liveLine('Bash npm run build'), 'Gerando o build')
  const t = { state: 'running', steps: ['Bash npm test'], note: 'Bash npm test' }
  assert.equal(liveNote(t), 'Rodando os testes')
  assert.equal(liveNote({ ...t, note: 'Rodar typecheck/build' }), 'Rodar typecheck/build')
  assert.equal(liveNote({ ...t, state: 'failed' }), 'Bash npm test')
})
