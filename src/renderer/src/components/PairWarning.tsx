/** what pairing gives away, shown wherever a code is shown or typed */
const PAIR_WARNING =
  'O aparelho pareado pode mandar mensagens, rodar comandos e ler arquivos dos projetos visíveis desta máquina. Pareie só computadores seus.'

export function PairWarning() {
  return <p className="rp-warn" role="note">{PAIR_WARNING}</p>
}
