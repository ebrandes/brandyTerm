/** Recognizes a run that died because the conversation no longer fits, and says it in the user's language. */
export type ContextFailure = 'thrash' | 'overflow'

/** Claude CLI: it compacted again and again and the context filled right back */
const THRASH = /autocompact is thrashing/i
/** Claude ("Prompt is too long") and Codex ("ran out of room in the model's context window") */
const OVERFLOW = /prompt is too long|context[_ ](window|length)|context_length_exceeded|maximum context/i

export function contextFailure(error?: string): ContextFailure | undefined {
  if (!error) return undefined
  if (THRASH.test(error)) return 'thrash'
  return OVERFLOW.test(error) ? 'overflow' : undefined
}

const TEXT = {
  thrash: {
    note: 'Contexto esgotado: a conversa encheu mais rápido do que o agente conseguia resumir',
    what: 'O agente tentou resumir a conversa várias vezes seguidas, mas ela voltava a encher logo depois (leituras e saídas grandes), e a execução foi interrompida.'
  },
  overflow: {
    note: 'Contexto esgotado: a conversa não cabe mais no limite do modelo',
    what: 'A conversa passou do que o modelo consegue ler de uma vez, e a execução foi interrompida.'
  }
}

const RESUME =
  'use “Continuar em sessão nova” ou escreva nesta thread. A sessão nova recebe as tarefas e os arquivos alterados e é instruída a conferir o que já está pronto antes de editar.'
const SPLIT = ' Como é a segunda vez seguida, vale dividir o que falta em threads menores.'

/** `again`: the session that picked up after the same failure ran out too. */
export function contextFailText(kind: ContextFailure, again: boolean): { note: string; what: string; next: string } {
  return { ...TEXT[kind], next: `Como continuar: ${RESUME}${again ? SPLIT : ''}` }
}
