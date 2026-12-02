// Does a thread's last answer leave it waiting to go on by itself ("quando acabar, continuo")?
// Nothing wakes it up once the run ends, so such a turn is not a finished one.
// Heuristic on purpose (pt-BR and English); when in doubt it does not fire.

/** word edges that work with accented letters, which \b does not */
const words = (source: string): RegExp => new RegExp(`(?<![\\p{L}])(?:${source})(?![\\p{L}])`, 'iu')

const WHEN = 'quando|assim que|depois que|logo que|ap[oó]s'
const ENDS = '(?:acabar|terminar|conclu|finalizar|sair|chegar|ficar pront|passar)\\p{L}*'
const I_DO = '(?:eu )?(?:continuo|continuarei|retomo|retomarei|sigo|seguirei|volto|voltarei|rodo|fa[cç]o|me[cç]o|verifico|confiro|commito|aplico|coloco|termino|concluo|aviso|trago)|vou \\p{L}+r'
const WHEN_EN = 'when|once|after|as soon as'
const ENDS_EN = '(?:finish|complet|end|done|return|pass)\\p{L}*'
const I_DO_EN = "(?:I'll|I will|I'm going to) \\p{L}+(?: \\p{L}+)?"

const PROMISES = [
  // "quando X acabar, continuo", in either order
  words(`(?:${WHEN}) .*?${ENDS}.*?(?:${I_DO})`),
  words(`(?:${I_DO}) .*?(?:${WHEN}) .*?${ENDS}`),
  words('(?:continuo|continuarei|retomo|retomarei|sigo|seguirei) sozinh[oa]'),
  // "aguardando o build terminar", opening a line or sentence
  /^\W*(?:falta:\W*)?(?:(?:estou|sigo|agora) )?(?:aguardando|esperando) .*?(?:terminar|acabar|concluir|finalizar|segundo plano|resultado)/iu,
  words(`(?:${WHEN_EN}) .*?${ENDS_EN}.*?(?:${I_DO_EN})`),
  words(`(?:${I_DO_EN}) .*?(?:${WHEN_EN}) .*?${ENDS_EN}`),
  /^\W*(?:(?:I'm|I am|still|now) )?waiting (?:for|on) .*?(?:to (?:finish|complete|end)|background|results?)/iu
]

/** conditions that wait for the user, and negations */
const NOT_A_PROMISE = [
  words('voc[eê]s?|usu[aá]rio|se (?:quiser|preferir|precisar)|caso|me (?:diga|avise|confirme)|seu ok|sua (?:resposta|aprova[cç][aã]o|confirma[cç][aã]o)|posso'),
  words('(?:n[aã]o|nunca|nem) (?:\\p{L}+ )?(?:continuo|retomo|sigo|volto|vou)'),
  words('you|your|if|let me know')
]

/** code and quoted text are mentions, not promises */
const unquoted = (text: string): string => text.replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/`[^`\n]*`|"[^"\n]*"|“[^”\n]*”/g, ' ')

export function promisesContinuation(text: string): boolean {
  return unquoted(text)
    .split(/(?<=[.!?])\s+|\n+/)
    .some((sentence) => {
      const plain = sentence.replace(/\*/g, '').trim()
      return !plain.endsWith('?') && PROMISES.some((re) => re.test(plain)) && !NOT_A_PROMISE.some((re) => re.test(plain))
    })
}
