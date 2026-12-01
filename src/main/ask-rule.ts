/** How a thread asks the user for decisions: the same words in every prompt that teaches it. */
export const ASK_RULE =
  'escreva a pergunta para quem não acompanhou o seu trabalho, em linguagem concreta e sem jargão interno. ' +
  'Primeiro uma linha "CONTEXTO: <o que você estava fazendo e para quê>"; depois, para cada decisão, uma linha "PERGUNTA: <pergunta curta>" ' +
  'seguida de "MOTIVO: <por que a decisão é necessária>" e, se houver alternativas, a linha "OPCOES: *a | b | c" dela, ' +
  'com * no início a opção que você recomenda (no máximo uma por pergunta; sem recomendação, não marque nenhuma), ' +
  'e a linha "EFEITOS: <o que acontece com a> | <com b> | <com c>", na mesma ordem. ' +
  'Nunca faça perguntas em lista numerada nem com alternativas (a)/(b) em texto livre. Depois das perguntas, pare.'

/** For threads whose prompt goes as typed (slash commands), which get no thread prompt. */
export const ASK_SYSTEM = `Se terminar a resposta precisando de decisões do usuário, ${ASK_RULE}`
