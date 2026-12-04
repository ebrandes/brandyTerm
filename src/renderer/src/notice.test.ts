import { test } from 'node:test'
import assert from 'node:assert/strict'
import { onNotice, reportRefusal } from './notice.ts'

test('reportRefusal mostra o motivo de uma ação recusada e ignora o sucesso', () => {
  const seen: (string | null)[] = []
  const off = onNotice((m) => seen.push(m))
  reportRefusal({ ok: true })
  reportRefusal(undefined)
  reportRefusal({ ok: false, error: 'Pasta sumiu.' })
  reportRefusal({ ok: false })
  off()
  assert.deepEqual(seen, ['Pasta sumiu.', 'Não deu para concluir a ação.'])
})
