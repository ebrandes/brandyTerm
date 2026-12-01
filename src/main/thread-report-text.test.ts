import test from 'node:test'
import assert from 'node:assert/strict'
import { askPrompt, followUpPrompt, parseReport, reportBody, reportNotes, reportPrompt, reportShort, summaryDecisions } from './thread-report-text.ts'

test('reportPrompt pede as linhas certas', () => {
  const c = reportPrompt('curto')
  for (const s of [c, reportPrompt('completo')]) {
    for (const l of ['O QUE MUDOU:', 'ONDE:', 'VERIFICADO:', 'FALTA:', 'PRECISA DE VOCÊ:', 'PRÓXIMO PASSO:', 'DECIDIDO:']) assert.ok(s.includes(l), l)
    assert.match(s, /só vai ler o coordenador[\s\S]*sem jargão interno, IDs/)
    assert.doesNotMatch(s, /FEITO|ARQUIVOS|PENDENTE/)
  }
  assert.match(reportPrompt('completo'), /conversa inteira/)
  for (const s of [c, reportPrompt('completo'), askPrompt('x')]) {
    assert.ok(s.includes('Não altere arquivos nem rode comandos nesta resposta.'))
  }
})
test('parseReport lê as linhas, multilinha até a próxima etiqueta', () => {
  const r = parseReport('FEITO: a\nb\nDECIDIDO: c\nARQUIVOS: x.ts, y.ts\nPENDENTE: nada')
  assert.deepEqual(r, {
    feito: 'a b', decidido: 'c', arquivos: 'x.ts, y.ts', pendente: undefined, verificado: undefined, precisa: undefined, proximo: undefined,
    texto: 'FEITO: a\nb\nDECIDIDO: c\nARQUIVOS: x.ts, y.ts\nPENDENTE: nada'
  })
})
test('parseReport lê as etiquetas novas, com e sem acento', () => {
  const r = parseReport('O QUE MUDOU: m\nONDE: a.ts\n- **Verificado:** npm test\nFALTA: nada\nPrecisa de você: testar no app\nPROXIMO PASSO: pedir commit\nRESUMO: r')
  assert.deepEqual(
    [r.feito, r.arquivos, r.verificado, r.pendente, r.precisa, r.proximo],
    ['m', 'a.ts', 'npm test', undefined, 'testar no app', 'pedir commit']
  )
  assert.equal(parseReport('PRECISA DE VOCE: x\nPRÓXIMO PASSO: y').precisa, 'x')
})
test('o que o usuário faz no app não deixa a thread esperando; a decisão dele entra na checagem', () => {
  assert.match(summaryDecisions(parseReport('O QUE MUDOU: m\nPRECISA DE VOCÊ: o usuário precisa decidir o nome')), /decidir o nome/)
})
test('parseReport sem etiquetas guarda só o texto, inteiro', () => {
  const r = parseReport('x'.repeat(2500))
  assert.equal(r.feito, undefined)
  assert.equal(r.texto.length, 2500)
})
test('parseReport: RESUMO, PERGUNTA e OPCOES encerram a etiqueta e não entram no valor', () => {
  const r = parseReport('FEITO: a\nDECIDIDO: c\nRESUMO: tudo pronto\nsolta')
  assert.equal(r.decidido, 'c')
  assert.equal(r.feito, 'a')
  assert.equal(parseReport('FEITO: a\n- **PERGUNTA:** qual?\n  opcoes: x | y').feito, 'a')
  assert.equal(parseReport('FEITO: a\n**Resumo**: r\nPENDENTE: p').pendente, 'p')
  assert.deepEqual(reportNotes('T', parseReport('DECIDIDO: c\nRESUMO: r'), 'curto'), [{ section: 'Decisões', text: '“T”: c' }])
})
test('reportBody: lista markdown com os campos presentes, na ordem de quem lê', () => {
  const r = parseReport('FEITO: f\nDECIDIDO: d\nARQUIVOS: a.ts\nPENDENTE: p\nPRECISA DE VOCÊ: u\nVERIFICADO: v\nPRÓXIMO PASSO: n')
  const body = '- **O que mudou:** f\n- **Onde:** a.ts\n- **Verificado:** v\n- **Falta:** p\n- **Precisa de você:** u\n- **Próximo passo:** n\n- **Decidido:** d'
  assert.equal(reportBody(r, 'curto'), body)
  assert.equal(reportBody(r, 'completo'), body)
  assert.equal(reportBody(parseReport('O QUE MUDOU: f\nFALTA: nada'), 'curto'), '- **O que mudou:** f')
  const long = 'y'.repeat(800)
  assert.equal(reportBody(parseReport(`FEITO: ${long}`), 'completo'), `- **O que mudou:** ${long}`)
})
test('reportBody sem etiquetas: o texto, cortado em 600 (curto) ou 2000 (completo) com "…"', () => {
  assert.equal(reportBody(parseReport('  linha 1\nlinha 2  '), 'curto'), 'linha 1\nlinha 2')
  const r = parseReport('x'.repeat(2500))
  assert.equal(reportBody(r, 'curto'), 'x'.repeat(600) + '…')
  assert.equal(reportBody(r, 'completo'), 'x'.repeat(2000) + '…')
  assert.equal(reportBody(parseReport('x'.repeat(2000)), 'completo'), 'x'.repeat(2000))
})
test('reportShort: o que mudou, ou os primeiros 200 caracteres do texto com "…"', () => {
  assert.equal(reportShort(parseReport('FEITO: f\nDECIDIDO: d')), 'f')
  assert.equal(reportShort(parseReport('solto')), 'solto')
  assert.equal(reportShort(parseReport('z'.repeat(300))), 'z'.repeat(200) + '…')
})
test('reportNotes', () => {
  const r = parseReport('FEITO: f\nDECIDIDO: d\nARQUIVOS: a\nPENDENTE: p')
  assert.deepEqual(reportNotes('T', r, 'completo'), [
    { section: 'Recente', text: '“T”: f' },
    { section: 'Decisões', text: '“T”: d' },
    { section: 'Pendências', text: '“T”: p' }
  ])
  assert.deepEqual(reportNotes('T', r, 'curto').map((n) => n.section), ['Recente', 'Decisões'])
  assert.deepEqual(reportNotes('T', parseReport('solto'), 'curto'), [])
})
test('askPrompt e followUpPrompt carregam pergunta e resposta', () => {
  assert.ok(askPrompt('por que X?').includes('por que X?'))
  const f = followUpPrompt('T', 'por que X?', 'porque Y')
  for (const s of ['“T”', 'por que X?', 'porque Y', '"reply"']) assert.ok(f.includes(s))
})
test('parseReport aceita etiquetas em negrito, com marcador e em minúsculas', () => {
  assert.equal(parseReport('**FEITO:** a').feito, 'a')
  assert.equal(parseReport('- **DECIDIDO**: b').decidido, 'b')
  assert.equal(parseReport('feito: c').feito, 'c')
  assert.equal(parseReport('  * ARQUIVOS: x.ts').arquivos, 'x.ts')
})
test('parseReport trata "Nada." e "nenhum." como vazio', () => {
  const r = parseReport('FEITO: f\nPENDENTE: Nada.\nDECIDIDO: nenhum.')
  assert.equal(r.pendente, undefined)
  assert.equal(r.decidido, undefined)
  assert.equal(r.feito, 'f')
})
