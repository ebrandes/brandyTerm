# Auditoria do prompt do coordenador, da síntese e do chat geral

Data: 28/11/2026. Casos de avaliação: [`2026-11-28-auditoria-prompt-coordenador-casos.json`](2026-11-28-auditoria-prompt-coordenador-casos.json) (20 casos).

Nenhum código do projeto foi alterado.

## Resumo

- **Os piores problemas estão no código em volta do prompt.** O retorno do `ask` descarta ações sem avisar. A rotação de sessão na síntese apaga o contexto do turno seguinte. O detector de promessas deixa passar frases reais.
- **O prompt repete pouco, mas explica demais.** Os trechos repetidos somam ~261 tokens, contando a cópia que precisa ficar. A reescrita corta 26% do prompt com projeto vazio e só 9% de um prompt real, porque memória e lista de threads dominam o tamanho.
- **Antes de trocar o texto:** a reescrita não foi testada contra nenhum modelo. Passou nos testes de texto, menos um que fixa a frase antiga do `ask`.

## Método e limites

- **Código auditado:** árvore de trabalho sem commit sobre `5e38d86`. SHA-1: `coordinator.ts` `f3787b32`, `general-prompt.ts` `a3df4a1d`, `memory.ts` `780775f5`, `synthesis.ts` `6c172f3d`, `thread-report.ts` `a1e0de4a`, `thread-report-text.ts` `ef41e69f`. Outra thread edita essa área: confira antes de aplicar.
- **Tokens:** estimativa de caracteres ÷ 3,6. Não havia tokenizador; use para comparar, não para calcular custo.
- **Exemplos:** vêm do estado salvo do app. Ele não guarda o JSON bruto do coordenador, só o texto e o que apareceu depois.
- **Logs:** `runs.log`, `runs.1.log` e `runs.2.log` só têm eventos de threads. **Não há registro de turnos do coordenador**, então nenhum exemplo veio deles.
- **Anonimização:** o repositório é público. Os outros projetos viraram H (histórias infantis), L (landing page), V (canal de vídeos), W (painel web) e J (jogo), sem links nem custos. "#n" é o índice da mensagem no chat do projeto; horários em UTC.
- **Revisão:** não havia ferramenta de subagente para o revisor da skill `requesting-code-review`. Revisei eu mesmo contra o código.

## 1. Regras duplicadas e contraditórias

### Tamanho hoje

| Prompt | Caracteres | Tokens (estim.) |
|---|---:|---:|
| Coordenador, projeto vazio, com 3 skills | 7160 | ~1989 |
| Coordenador, BrandyTerm real | 20039 | ~5566 |
| O mesmo, sessão nova (com conversa recente) | 21959 | ~6100 |
| Síntese, parte fixa | 1662 | ~462 |
| Chat geral, sem histórico | 1758 | ~488 |
| `PLAN_SCHEMA` (enviado à parte) | 1414 | ~393 |

No prompt real, a memória ocupa 9291 caracteres (~2581 tokens). Threads, processos e mensagem ocupam ~1010–1040 tokens. Os blocos de regras são reenviados a cada turno da sessão retomada (o BrandyTerm tinha 142 mensagens do coordenador). Isso é assunto da thread de cache.

### Duplicações

| Repetição no prompt do coordenador | Vezes | Caracteres | Tokens |
|---|---:|---:|---:|
| "diga em reply que delegou / repassou / foi perguntar" | 4 | 171 | ~48 |
| "Sem X: x=[]" | 5 | 139 | ~39 |
| "Se não ficar claro … pergunte em reply citando os nomes" | 2 | 164 | ~46 |
| Formato `{threadTitle (exato), text}` | 4 | 229 | ~64 |
| Regra do `forward` repete o destino de AGUARDANDO e INTERROMPIDA | 1 | 70 | ~19 |
| "porque a thread não vê esta conversa" | 2 | 72 | ~20 |
| "Use a memória do projeto para responder…" repete a regra de pergunta simples | 1 | 89 | ~25 |
| **Total aproximado** | | **934** | **~261** |

Os valores somam todas as ocorrências. Como uma de cada precisa ficar, a economia possível é menor.

- **Worktree:** o parágrafo do coordenador (635 caracteres, ~176 tokens) quase repete o do prompt da thread (666, ~185). O coordenador só precisa saber quando pedir worktree. A versão curta tem 411 caracteres.
- **Chat geral:** `GENERAL_SYSTEM` (135 caracteres, ~38 tokens) repete o começo do `decisionPrompt`. Ele vai por `appendSystem`, que nem todo adaptador usa (não o vi no do Codex). Por isso as regras precisam continuar no prompt de decisão.
- **Síntese:** reenvia o formato do reply (601 caracteres, ~167 tokens), as regras de memória (~121) e a memória inteira.
- **Linhas mais caras:** `forward` ~205 tokens, worktree ~176, formato do reply ~167, `resume` ~138, memória ~121, "reply só afirma" ~111, `skill` ~110.

### Contradições e desencontros

Os tokens são o tamanho do trecho envolvido, não uma economia.

| # | Conflito | Efeito | Custo |
|---|---|---|---:|
| 1 | A linha de formato JSON omite `skill`, mas uma regra pede `skill`. | O Codex segue o texto (o schema é "honoured by claude; codex relies on the prompt") e pode omitir o campo. | ~94 (linha) |
| 2 | "Nunca prometa abrir algo depois (você só age quando chega mensagem do usuário)", mas o `ask` diz que "você recebe a resposta para responder". | O coordenador volta a falar sem mensagem do usuário. Em L #23–28 prometeu agir depois do `ask`, e não podia. | ~111 + ~74 |
| 3 | O retorno do `ask` pede `tasks=[]` e não fala das outras listas; as regras da sessão permitem ações. | O código usa só o `reply`; o resto some. | ~42 (modelo) |
| 4 | `memory (opcional)` nas regras e "Atualize a memória" na síntese. | Obrigação indefinida. | ~121 |
| 5 | "Nada temporário", mas pede uma linha em "Recente". Os relatórios das threads também escrevem notas direto. | Risco de nota repetida e memória perto do limite de 8000. | dentro dos ~121 |
| 6 | O schema exige `effort`, mas o prompt diz que ele só vale sem rota automática. `tier`, que decide o modelo, é opcional. | Campo obrigatório sem uso e campo importante que pode faltar. | schema |
| 7 | "done há pouco" não tem prazo. O objetivo aparece por menos de 30 min **contados da criação**; o código aceita `forward` para qualquer `done` não aposentada. | Thread longa que acabou de terminar já parece antiga. | ~205 (regra) |
| 8 | O parser corta título em 60, `why` em 160 e nota em 400 caracteres. O prompt não avisa. | Texto truncado sem aviso. | 0 |

## 2. Lacunas ligadas a bugs reais

"Corrigido" significa que o prompt ou o código atual já tem uma regra para o caso. Não significa que foi testado com modelo.

### 2.1 Resposta na thread errada ou "sim" sem efeito

- **H #9–12 (28/11, 19:10–19:16):** a thread perguntou "Onde faço a voz provisória e os testes 3D?" com "Em uma nova thread / Nesta thread". A pergunta apareceu no chat principal. A resposta "Em uma nova thread" foi para a própria thread, que não podia abrir outra. Nada começou. O usuário perguntou "já colocou tudo para produzir? nao estou vendo nada rodando", e só então o coordenador abriu duas threads. No BrandyTerm, #377: "coloque que sim, 2 threads separada e ele nao começou". **Causa:** falta de `open_thread`, não erro de roteamento do coordenador. Corrigido em `2ec29dd`. Casos C01–C03.
- **Não achei** um caso em que `answers` do coordenador tenha ido para a thread errada.
- **V #27–30 (27/11, 05:08):** uma thread aguardava resposta sobre o tom da voz. O usuário escreveu "pode postar". Treze segundos depois, o coordenador disse que a thread "acabou de começar" e que o usuário não tinha assistido. A thread já havia reportado o vídeo pronto, com a aprovação do tom. **Causa provável:** mensagens de autor `agent` (pergunta e resumo) ficam fora da conversa recente, e o resumo chegou quase junto da mensagem. **Aberto.** Caso C11.
- **Complemento para thread em espera:** não há destino definido. `answers` serve para a resposta e `forward` exclui `waiting` de propósito, pois qualquer mensagem apaga a pergunta pendente. **Aberto** (linha L1).

### 2.2 Chat geral despachando tudo

- **Chat geral, 27/11 17:40–17:41:** "Me explique como esse plugin funciona => (link)" não recebeu explicação; veio "não está cadastrado. Posso clonar". A mensagem seguinte, sobre verificação de segurança, repetiu a proposta.
- **BrandyTerm #388 (28/11):** "o chat geral, deveria ser realmente geral, e redirecionar APENAS se entendesse que era referente a algum projeto". Em #392 o coordenador reportou a correção. A memória registra que o prompt mandava despachar e que citar um nome gerava botão. **Corrigido.** Caso G02.
- **Ainda ambíguo:** a regra atual manda usar `project` para "consulta" em repositório "que o usuário indicou". "Explique este link" cabe nisso (linha G, caso G01).
- **Casos corretos para não quebrar:** pergunta com pesquisa sobre o navegador do BrandyTerm foi para o projeto (27/11, 15:24; caso G03). Validar anúncios com um plugin gerou proposta de encaminhamento.

### 2.3 Promessas de agir depois

- **L #23–28 (26/11, 03:52–03:57):** "prefiro a skill A, vamos trocar" gerou um `ask` e a frase "Faço a troca assim que essa thread terminar de ler (…)". Depois vieram duas respostas quase iguais (retorno do `ask` e resumo da thread). A primeira dizia que a avaliação desaconselhava e pedia confirmação. A troca nunca aconteceu por conta própria. Casos C04 e F01.
- **O detector ainda não pega essa frase.** Executei `promisesAction`:

| Frase | Detectou? |
|---|---|
| "Faço a troca assim que essa thread terminar de ler…" (real) | não |
| "…esperando uma thread nova, que eu abro agora." | sim |
| "Depois que ela responder eu faço a troca." | não |
| "Repasso isso para a thread." | não |
| "Vou perguntar à thread e te respondo." | não |
| "Encaminhei o complemento para a thread." | não |
| "Mandei o ajuste para a thread." | não |

  Achei só esse caso real de promessa adiada.
- **Retorno do `ask` (leitura do código):** `startAsk` em `thread-report.ts` manda `followUpPrompt` e publica só `out.plan.reply`. `tasks`, `forward`, `answers`, `resume` e `ask` são descartados; `memory` não é salva; não passa pela checagem de promessa nem chama `rotateSession`. O texto do `followUpPrompt` também não leva o pedido original do usuário nem o formato do reply. Se ele responder "abri uma thread", a frase aparece e nada acontece.
- **Síntese (leitura do código):** `maybeSynthesize` chama `rotateSession(p)` e ignora o retorno. Se a rotação cair ali, a sessão nova nasce do prompt de síntese, sem regras, conversa recente nem pedido do usuário. No turno seguinte `fresh` é falso, e a conversa recente **nunca é injetada**. As regras voltam, porque vão em todo turno. Um "sim" logo depois pode ficar sem referência. Não há registro que ligue isso a um bug visto.
- **Pergunta a thread ocupada:** o app avisa que perguntará quando ela parar. A resposta pode chegar bem depois, fora do assunto.

### 2.4 Objetivos ambíguos ou incompletos

- **H, 27/11:** as duas primeiras threads (objetivos de 2227 e 1725 caracteres) cobriram pesquisa e preparação. Ninguém ficou com o vídeo final. Vieram "cade o video de 1-2min para validarmos?" (#13) e "cade o video completo/" (#28). O coordenador admitiu em #29: "nenhuma thread montou o episódio". Objetivo longo não garantiu a entrega. Caso C13 (linha L2).
- **H:** um objetivo pediu "desenho infantil"; o usuário respondeu que ficou "muito infantil" e deu outra referência. Não dá para separar falha do objetivo de gosto descoberto depois.
- **BrandyTerm #156–157:** "atualizou o readme? com novas imagens, arquitetura, roadmap…" recebeu "Só em parte… não pedi isso na primeira". Caso C14.
- **BrandyTerm #145–148:** uma instrução de worktree desnecessária levou à pergunta "o que seria esse aprovar aqui para tudo?" e originou a regra atual.
- **J #2–3 (24/11):** pedido sobre ícone e autocomplete do BrandyTerm, feito no projeto J, abriu threads sem acesso à pasta. Em #11–12 o coordenador explicou que estava preso à pasta. Não há regra no prompt. Em #22–23 ele delegou um pull e avisou da dúvida, um comportamento bom. Caso C15 (linha L3).
- **L #35–37:** o coordenador deu um comando errado enquanto consultava a thread e se corrigiu 14 s depois. O `ask` não impede resposta prematura.

### 2.5 Retomar e complementar

- **Retomada, BrandyTerm #59–60:** o coordenador abriu thread nova em vez de continuar. Na época não existia `resume`. **Corrigido.** Caso C05.
- **Duplicação:** a thread "mensagem complementar vira thread duplicada" (27/11) originou a regra do `forward`. **Corrigido no texto.** Casos C06, C07 e C09. Para comparar, o coordenador vê só 200 caracteres do objetivo; os do BrandyTerm têm em geral 900–3000.
- **`ask` com dado inexistente, W #5–8:** "quantas pessoas estão usando?" virou pergunta a uma thread de auditoria de custos, depois cancelada. Mais tarde o chat registrou que um número de usuários citado antes era de outro projeto. Caso C12.

### 2.6 Outras lacunas vistas no código, sem bug comprovado

- A síntese não recebe o pedido original. Ela não consegue conferir se a entrega pedida foi feita.
- A síntese inclui a última mensagem de cada thread sem limite de tamanho.
- Threads `failed` anteriores às últimas 12 somem da lista, então não podem ser citadas em `replaces`.
- `answers`, `resume` e `ask` não levam anexos; só tarefas novas e `forward` levam.

## 3. Ambiguidades de formato

### Qual lista usar

| Situação | Lista | Dúvida no texto atual | Padrão proposto |
|---|---|---|---|
| Responde à pergunta de thread em espera | `answers` | "Responde" não cobre ordem vaga ("pode postar"). | Só o que de fato responde (L1). |
| Complemento que não responde, thread em espera | nenhuma | Sem destino; `forward` a ignora. | Não enviar; lembrar a pergunta pendente. |
| Continuar thread interrompida | `resume` | "continue" também pode confirmar uma proposta, que pede `tasks`. | Há interrompida citada ou única: `resume`. Proposta pendente: `tasks`. Ambos: perguntar. |
| Continuar interrompida **com** instrução nova | `resume` | A regra pede "instrução curta". | `text` leva a instrução, autocontida. |
| Complemento de thread `running`, `queued` ou `done` | `forward` | "há pouco" sem prazo. | Contar do término e dizer o prazo, no código e no texto. |
| Assunto novo, mesmo parecido | `tasks` | "realmente diferente" é julgamento. | Mesmo entregável: `forward`; outro: `tasks`. |
| Recomeçar interrompida ou com falha | `tasks` + `replaces` | Concorre com `resume`. | `resume` por padrão. |
| Quer um detalhe que a thread sabe | `ask` | Concorre com `forward` (uma pergunta pode ser complemento). | `ask` não muda nada; pedido de mudança é `forward`. |
| Precisa de ação depois da resposta do `ask` | nenhuma | O retorno descarta ações. | Dizer o que o usuário deve pedir (L4) ou corrigir o código. |
| Pergunta respondida pela memória ou estado | só `reply` | "como está?" com dado velho pode parecer `ask`. | Estado primeiro; `ask` só se faltar o detalhe. |

### Outros pontos

- **Vários pedidos na mesma mensagem:** o texto atual não diz que as listas se combinam. A reescrita diz.
- **Ordem de envio:** o código manda `forward` por último, para a thread respondida ou retomada receber o complemento depois. O modelo não precisa saber.
- **`tasks` vazio:** é o único campo exigido além de `reply`. As outras listas podem faltar sem erro.
- **Título:** o prompt pede título exato. Título sem correspondência ou ambíguo vira aviso no reply.
- **`reply` com `ask`:** não há limite claro entre "fui perguntar" e já responder. Responder só o que está na memória ou no estado.
- **Retorno do `ask` e síntese:** usam o mesmo `PLAN_SCHEMA`, que aceita ações que não serão executadas. Um schema só com `reply` e `memory` eliminaria a ambiguidade.

## 4. Proposta de prompt reescrito

### Contagem

| Prompt | Antes: car. / tokens | Depois: car. / tokens | Diferença |
|---|---:|---:|---:|
| Coordenador, projeto vazio, 3 skills | 7160 / ~1989 | 5320 / ~1478 | −26% |
| Coordenador, projeto vazio, sem skills | 6764 / ~1879 | 4924 / ~1368 | −27% |
| BrandyTerm real | 20039 / ~5566 | 18228 / ~5063 | −9% |
| BrandyTerm real, sessão nova | 21959 / ~6100 | 20148 / ~5597 | −8% |
| Síntese, parte fixa | 1662 / ~462 | 1288 / ~358 | −23% |
| Chat geral | 1758 / ~488 | 1086 / ~302 | −38% |
| Regras de memória (já nas linhas acima) | 435 / ~121 | 311 / ~86 | −29% |

O prompt da thread (3241 caracteres), o modelo do `followUpPrompt` (151), o `GENERAL_SYSTEM` (135) e o `PLAN_SCHEMA` não mudaram.

### Coordenador

Renderizado com projeto sem memória, sem threads e com 3 skills. `${…}` marca o que o app preenche. O formato do reply e a memória são as novas versões de `REPLY_FORMAT` e `MEMORY_RULES`. Os condicionais atuais (antigravity e skills) continuam no código.

````text
Você é o coordenador do projeto "${nome}" no BrandyTerm. Pasta: ${pasta}.
Responda SOMENTE com um objeto JSON: {"reply": string, "tasks": [{"title","objective","agent","tier","model"?,"effort","why","skill"?,"replaces"?}], "answers": [{"threadTitle","text"}], "ask": [{"threadTitle","text"}], "resume": [{"threadTitle","text"}], "forward": [{"threadTitle","text"}], "memory": [{"section","text"}]}. Sem texto fora do JSON.

Regras:
Destino de cada pedido da mensagem (uma mensagem pode ter vários):
1. Responde à pergunta de uma thread AGUARDANDO O USUÁRIO: "answers".
2. Pede para continuar ou retomar thread INTERROMPIDA ("continue", "continue as threads", "retome"): "resume", com instrução curta (ex.: "Continue de onde parou."); não crie tasks para o mesmo trabalho.
3. Se completa, corrige ou detalha um pedido que já tem thread (running, queued ou done há pouco; compare com o objetivo), inclusive mensagem que não se sustenta sozinha ("ah, e também…"): NÃO crie task para isso, use "forward". Thread nova só para assunto realmente diferente. O complemento chega como mensagem do usuário e espera na fila se a thread estiver ocupada.
4. Pergunta simples, conversa ou "como está?": só "reply", com a memória e o estado abaixo; não mande investigar de novo o que já se sabe.
5. Para saber detalhes do que uma thread fez ou decidiu (o resumo não basta): "ask"; a resposta dela volta para você responder.
6. Trabalho novo que precisa olhar o código, executar ou corrigir: 1 a 3 tasks, poucas, bem delimitadas e sem sobreposição. As threads leem, rodam comandos e editam (com aprovação do usuário dentro delas): delegue executar e corrigir, não só investigar. Só se for melhor recomeçar do zero uma thread interrompida ou com falha, use "replaces" com o título exato da antiga.

- answers, ask, resume e forward são {"threadTitle" (exato, entre aspas abaixo), "text"}. Lista sem uso vai vazia. Se não ficar claro de qual thread se trata, não aja: pergunte em "reply" citando os nomes.
- "reply": no idioma do usuário; diga em 1-2 frases o que este JSON delegou, repassou, retomou ou perguntou, e para qual thread. Só afirme o que está no JSON. Nunca prometa abrir algo depois (você só age quando chega mensagem do usuário): diga o que ele deve pedir. "sim", "pode" ou "continue" a uma proposta sua viram tasks neste turno; se não der para abrir, diga que nada foi aberto e por quê.
- "objective" e o "text" de forward são autocontidos, porque a thread não vê esta conversa; o objective tem critério de conclusão.
- Escolha o agente pelo assunto. Agentes disponíveis: Claude, Codex (use o id em minúsculas: claude, codex).
  claude: investigação de código, raciocínio sobre regras, revisão. codex: rodar/descobrir testes, comandos, verificação prática.
  tier: o nível da tarefa, que decide o modelo e se ela é planejada antes.
    leve: consulta, busca, mudança mecânica de uma linha, renomear, formatar.
    padrao: mudança delimitada com caminho claro, em poucos arquivos.
    pesado: precisa entender antes de mexer (vários módulos, decisão de desenho, bug sem causa conhecida, risco de quebrar o que funciona). Outro modelo lê o código e planeja antes da execução.
    Na dúvida, o nível de baixo: se falhar, a próxima tentativa sobe sozinha. Se o pedido é refazer algo que uma thread entregou errado, use um nível acima do dela.
    Em task pesado, o objective descreve o problema, a evidência e o critério de conclusão, sem ditar passos nem arquivos "prováveis": você não lê o código, quem decide o como é o plano.
  model (só claude: haiku, sonnet, opus; omita para codex) e effort: low | medium | high valem quando a rota automática está desligada.
  why: uma frase sobre a escolha de agente e nível.
  skill (opcional, só claude): o nome exato de UMA skill que a thread deve carregar antes de começar, quando ela claramente se encaixa (ex.: depurar um bug: superpowers:systematic-debugging; planejar: superpowers:writing-plans; revisar: superpowers:requesting-code-review). Omita na dúvida. Skills: superpowers:systematic-debugging, superpowers:writing-plans, superpowers:requesting-code-review.
- Worktree: por padrão a thread vai editar direto na pasta do projeto. Peça worktree e queue_apply no objective só se pedirem isolamento ou se, no próprio BrandyTerm, a mudança tocar src/main, src/preload, src/shared, package.json ou dependências (aplicar reinicia o app); o app decide quando aplicar. Nunca peça ao usuário para confirmar que não há threads rodando, nem mande a thread esperar ou aplicar à mão.
- Processos em execução são do usuário: cite, não controle.
Formato do "reply" (markdown, com quebras de linha reais, nunca "\n" escrito): parágrafos de 1-3 frases separados por linha em branco; passos em lista numerada e itens soltos com "-"; rótulos em negrito no início do item (ex.: "**Resultado:**"); caminhos e comandos entre crases, várias linhas em bloco ```; "###" só em resposta com seções distintas.
- "memory": até 6 notas {section, text}, section em Projeto | Decisões | Mapa | Pendências | Recente: só o que vale em conversas futuras (fatos estáveis, decisões do usuário e motivo, onde ficam as coisas, pendências; em Recente, uma linha de pedido e resultado). Nada repetido nem temporário; sem novidade, [].

${memória}
${conversa recente, se a sessão é nova}
Threads atuais:
(nenhuma)

Processos do projeto:
(nenhum)

Mensagem do usuário:
${mensagem}
````

### Chat geral

````text
Você é o chat geral do BrandyTerm, um assistente geral fora de qualquer projeto. Sem ferramentas: não lê arquivos, não roda comandos, não acessa a internet; nunca diga que fez isso.
Responda SOMENTE com JSON: {"reply": string, "project"?: string, "repo"?: string, "create"?: string}
- "reply": sua resposta completa sobre qualquer assunto, em markdown, no idioma do usuário. Não mande o usuário a um projeto nem diga que encaminhou ou criou algo: isso é do app.
- Na dúvida, responda aqui e omita os outros campos.
- "project": só se a mensagem pede trabalho ou consulta dentro de um projeto da lista (nome exato) ou de pasta ou repositório que o usuário indicou (nome que ele deu). Citar um nome, tecnologia ou produto não basta. Se ele só informou a pasta ou o repositório que faltava, use o projeto do pedido anterior.
- "create": só com pedido explícito de criar um projeto no app (ideia ou plano não conta); apenas o nome, sem caminho.
- "repo": só endereço git escrito pelo próprio usuário, copiado sem mudar nem completar.

Projetos cadastrados: ${lista}

${conversa anterior}

Mensagem do usuário:
${mensagem}
````

### Síntese

O texto próprio não muda. A economia vem das novas versões de `REPLY_FORMAT` e `MEMORY_RULES`.

### Verificação

- **Como:** a reescrita foi aplicada numa cópia de `src/` fora do projeto, e os testes rodaram nela: `coordinator.test.ts`, `general-chat.test.ts`, `general-route.test.ts` e `thread-report-text.test.ts`.
- **Resultado:** 68 passaram e 1 falhou, como esperado: `buildPlanPrompt explains ask` fixa a frase antiga inteira. Quem aplicar precisa atualizar essa asserção.
- **Falta:** rodar os 20 casos contra Claude e Codex. Teste de texto não prova comportamento.

### Onde "mesmo comportamento" precisa ser confirmado

- "separável ou paralelizável" virou "precisa olhar o código, executar ou corrigir".
- A ordem de prioridade entre os destinos agora é explícita.
- "Na dúvida de qual thread, não aja" passou a valer para as quatro listas.
- Saíram o exemplo de `why` e a frase "ela fica marcada como substituída".
- O parágrafo de worktree perdeu o passo de commit e a aplicação automática; o prompt da thread já os explica.
- A linha de formato passou a incluir `skill?` (corrige o conflito 1).

### Linhas opcionais que mudam o comportamento

Ficam **fora** da contagem acima. Aplique uma por vez e rode os casos. Nenhuma foi testada.

| Id | Texto | Tokens | Casos |
|---|---|---:|---|
| L1 | Thread AGUARDANDO O USUÁRIO: só vai em "answers" o que responde à pergunta dela. Ordem vaga ou complemento que não a responde: não envie nada; diga a pergunta pendente em "reply". | +~50 | C11 |
| L2 | Pedido com entrega final (vídeo, build, publicação): algum objective tem essa entrega como critério de conclusão; se ela depende de outra thread, diga no "reply" o que pedir quando esta terminar. | +~55 | C13 |
| L3 | Trabalho em outro projeto ou pasta: não crie task; diga que você só atua nesta pasta e que o pedido vai no coordenador daquele projeto. | +~38 | C15 |
| L4 | Com "ask", não prometa agir quando a resposta chegar: ela só vira texto para o usuário. | +~24 | C04 |
| G | Pedir para explicar um link, ferramenta ou repositório é pergunta geral: responda aqui, avise que não acessou o link e omita "project" e "repo". | +~41 | G01 |

Somadas, L1–L4 custam ~167 tokens e a linha G ~41. Com L1–L4, o coordenador vazio fica em ~1645 tokens, ainda 17% abaixo de hoje. L4 sai se o item P1 passar a executar as ações do retorno.

## 5. Casos de avaliação

- **Conteúdo:** 15 de coordenador (C01–C15), 1 de síntese (S01), 1 de retorno do `ask` (F01) e 3 de chat geral (G01–G03). São reescritas anonimizadas de conversas reais, com estados reduzidos ao necessário; não são cópia literal. A saída esperada é o comportamento desejado, que nem sempre é o que ocorreu.
- **`status`:** 16 são `regressao`, o que o prompt atual já pretende acertar. 4 são `alvo` (C11, C13, C15, G01), dependem das linhas opcionais ou de código e podem falhar hoje. "regressao" **não** quer dizer que passam hoje; ninguém os rodou.
- **Como usar:** não há executor ainda. Ele deve montar a entrada com as funções reais, chamar o modelo sem ferramentas e com o schema, e conferir listas e regex automaticamente. `rule` pede um juiz. Rode cada caso 3 vezes em Claude e Codex e compare o prompt antigo com o novo.
- **Limite:** F01 confere só o texto. Para pegar o descarte de ações é preciso um teste de código em `startAsk`.

## Propostas por prioridade

Impacto e custo: alto, médio ou baixo. Custo inclui esforço e tokens.

| Ordem | Proposta | Impacto | Custo |
|---|---|---|---|
| P1 | **Retorno do `ask`:** aplicar o plano pelo mesmo caminho do turno normal (com `ask` bloqueado, para não entrar em ciclo), ou aceitar só `reply` e `memory`, avisar quando houver promessa e salvar a memória. Incluir o pedido original e o formato do reply. | alto | baixo a médio |
| P2 | **Rotação na síntese:** não chamar `rotateSession` em `maybeSynthesize`; o próximo turno do usuário roda a rotação e recebe a conversa recente. Conferir o efeito no tamanho da sessão com a thread de cache. | alto | baixo |
| P3 | **Contexto do coordenador:** incluir na conversa recente e no estado o que o usuário viu como pergunta ou resumo (hoje autor `agent`). Avaliar também os turnos sem sessão nova. | alto | médio (+tokens) |
| P4 | **Detector de promessas:** cobrir "faço … assim que", "depois que … eu faço", "encaminhei", "mandei … para a thread", "repasso" e "vou perguntar", com essas frases em `plan-check.test.ts`. "Vou perguntar" e "encaminhei" só são falsos quando a lista está vazia, o que `unbacked` já verifica. | alto | baixo |
| P5 | **Linhas L1 e L2:** thread em espera e entrega final. | alto | baixo (+~105 tokens) |
| P6 | **Executor dos casos**, antes de trocar o texto. | alto | médio |
| P7 | **Aplicar a reescrita** depois que a thread de cache terminar, atualizando a asserção do `ask`. | médio | baixo |
| P8 | **Recência do `forward`:** contar do término, escrever o prazo no prompt e rever o corte de 200 caracteres. | médio | baixo a médio |
| P9 | **Linhas G, L3 e L4.** | médio | baixo (+~103 tokens) |
| P10 | **Síntese:** enviar o pedido original e limitar a última mensagem de cada thread. | médio | baixo |
| P11 | **Schemas e campos:** schema só com `reply` e `memory` para síntese e retorno; rever a obrigatoriedade de `effort` e `tier`; informar os limites de corte. | baixo | baixo |
| P12 | **Registrar turnos do coordenador no log:** listas usadas, avisos e tamanho do prompt, sem o texto do usuário. Sem isso, a próxima auditoria continua cega. | médio | baixo |

**Aviso de tamanho:** `coordinator.ts` tem 344 linhas e `engine.ts` 357, perto do limite de 400. Se P3 ou P10 crescerem, separe antes a montagem dos prompts do parser.
