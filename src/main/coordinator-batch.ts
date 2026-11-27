/** What the coordinator reads when the user's queued messages reach it together. */
export function batchText(items: { text: string }[]): string {
  if (items.length === 1) return items[0].text
  const list = items.map((item, i) => `${i + 1}. ${(item.text || '(veja os anexos)').replace(/\n/g, '\n   ')}`)
  return [
    'O usuário mandou estas mensagens em sequência; uma posterior pode completar ou corrigir uma anterior, e nesse caso trate as duas como um pedido só (não abra uma thread para cada).',
    ...list
  ].join('\n')
}
