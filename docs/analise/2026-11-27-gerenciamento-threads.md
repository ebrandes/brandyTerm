# Gerenciamento de threads e coordenador (2026-11-27)

Pedido: a gestão thread ↔ coordenador "está perdendo muito" para o Claude Code. Evidência: uma thread
mostrava "Em execução · última atividade há 0 s · 60 ações", sem botão de cancelar na conversa, e
continuou rodando depois que o usuário colou `Error 403: access_denied`.

Base: leitura do código em `src/main`, `src/shared` e `src/renderer`, e testes. Os caminhos são
relativos a `src/`. As telas novas **não foram vistas no app**.

## 1. Como funciona

### Ciclo de vida
- Estados: `queued`, `running`, `waiting` (pergunta ao usuário), `done`, `failed`, `interrupted`, `cancelled`.
- `engine.pump` inicia as `queued` até `MAX_ACTIVE_THREADS`; `thread-run.ts` roda um turno.
- Tarefa `pesado` planeja primeiro (somente leitura) e segue sozinha para a execução.
- No fim, `settle.ts` decide o estado e `engine.finished` gera o relatório direto ou a síntese.

### Cancelamento
- `engine.cancelThread`: marca `cancelled`, nega aprovações pendentes, mata a execução, deixa a fila
  como "não enviada" (`held`) e dispara a síntese do pedido, se for o caso. Não pede confirmação.
- Antes: só o card lateral e o quadro cancelavam. A conversa não tinha botão nem tecla.

### Retomada
- Mensagem para thread parada abre novo turno na mesma sessão (`thread-queue.ts`). Sem sessão, o
  prompt original e os anexos vão de novo.
- Ao reabrir o app (`restore.ts`), o que estava `running` ou `queued` vira `interrupted` e as filas
  viram `held`. Nada é reenviado sozinho.

### Filas e mensagens durante a execução
- Mensagem para thread ocupada entra na fila (`message-queue.ts`), fora do chat.
- Entrega no meio do turno só acontece num `tool-end`, fora da fase de plano, em ordem, sem
  comandos `/`, e só se o adaptador tiver `push`. Hoje só o Claude tem (`claude-sdk.ts`), e só aceita
  anexos em pastas que a sessão já lê.
- O que foi entregue e não foi lido volta para a fila. O resto sai junto no fim de um turno que deu certo.
- Consequência: no caso do print, "entregue" não significa "obedecida". E não havia como dizer
  "pare e leia agora" sem cancelar a thread.

### Travamento e loop
- Antes: só a interface avisava "Sem sinal" após 4 min de silêncio. Uma thread repetindo ações manda
  sinal o tempo todo, então nunca era marcada. O coordenador não ficava sabendo.

### Sínteses
- `synthesis.ts` agrupa por `requestId` e escreve uma resposta quando todas terminam. Thread
  `waiting` segura a síntese. Pedido todo cancelado não gera síntese. Uma síntese por pedido.

### Perguntas e espera
- Pergunta leva a `waiting`, com cartão na thread e no chat principal; a segunda resposta à mesma
  pergunta é descartada. Aprovação pendente é outra coisa: a thread segue `running` e a promessa
  espera o clique.

### O que o usuário vê
- Card (estado e nota), painel da conversa (última ação, ferramenta em curso, tempo desde a última
  atividade, passos do plano, lista de ações), fila acima da caixa e quadro com "Atividade recente".

## 2. Comparação com o Claude Code

Baseada no comportamento conhecido do CLI, não testado nesta análise.

| Tema | Claude Code | BrandyTerm antes | Depois desta mudança |
|---|---|---|---|
| Interromper | Esc para o turno e a sessão continua | só "Cancelar" no card/quadro | botão na conversa; Esc 2x cancela; "Interromper e enviar" mantém a thread viva |
| Redirecionar | interrompe e digita | enfileirar e esperar | enfileirar (padrão) ou interromper e entregar já |
| Linha de status | tempo, tokens, "esc to interrupt" | tempo e última ação, sem saída | mesma linha, com Cancelar e dica do Esc no botão |
| Lista de tarefas | sempre visível, atualiza ao vivo | passos do plano no painel | igual; o plano parado agora conta como "sem progresso" |
| Percepção de travamento | o usuário acompanha a única conversa | com várias threads, ninguém acompanha todas | olheiro automático e nota no chat do coordenador |

## 3. Problemas por gravidade

### Alta
1. **Sem cancelar na conversa** (botão ou tecla). Corrigido.
2. **Sem como interromper e redirecionar.** Mensagem enviada podia esperar o turno inteiro. Corrigido.
3. **Loop e falta de progresso invisíveis.** Corrigido com o olheiro.
4. **Coordenador não sabe de thread presa.** Parcial: recebe uma nota no chat, mas ela não entra no
   prompt dele (ver pendências).

### Média
5. **Turno do coordenador não pode ser cancelado** (`coordinator-queue.ts` não guarda um handle). Pendente.
6. **Codex não recebe mensagem no meio do turno.** Pendente; o olheiro avisa após 90 s e oferece interromper.
7. **Lista de ações fechava sozinha** quando o painel mudava de linha na conversa (a cada mensagem
   nova e no fim da execução). Corrigido: o estado aberto fica no `Chat`.
8. **Contagem de ações travava em 60**, o limite guardado. Corrigido: "últimas 60 de N ações".

### Baixa
9. O app no celular não tem os botões novos. Pendente.

### Sobre o grupo "60 ações" vazio
O defeito de CSS que esvaziava a lista já tinha correção no commit `23cee9b`. Com o `styles.css` atual,
num Electron oculto e separado, os 60 itens apareceram (lista de 220 px, 1183 px de rolagem, linhas de
16,67 px). **Não reproduzi a lista vazia.** Os defeitos que restavam são os itens 7 e 8, achados lendo o
código. Se ela voltar a aparecer vazia no app atualizado, é um caso novo, e um print ajuda.

## 4. O que foi feito

### Cancelar e interromper
- Botão **Cancelar** no painel da conversa (`running`, `queued`, `waiting`): a mesma chamada do card.
- **Esc duas vezes em até 2 s** na caixa de mensagem, só com a thread rodando, rascunho vazio e menus
  `/` e `@` fechados. Ignora composição de teclado (IME) e tecla segurada.
- **Interromper e enviar** na mensagem da fila (só por clique; o padrão continua sendo enfileirar):
  encerra o turno e abre outro na mesma sessão com as mensagens que esperavam. Não gera síntese nem
  segura a fila. Mensagens que já estavam como "não enviada" continuam assim. Um comando `/` vai
  sozinho, como no fim de um turno. A execução antiga, ao fechar, é ignorada.
- Na fase de plano, interromper retoma o plano, ainda somente leitura, com a mensagem.

### Olheiro (`shared/thread-watch.ts`, `main/thread-watchdog.ts`)
Verifica a cada 30 s todas as threads `running`, inclusive em fase de plano.

| Aviso | Critério |
|---|---|
| Sem sinal | 4 min sem nenhum sinal do agente |
| Loop | a mesma chamada, com os mesmos argumentos, 6 vezes seguidas |
| Mensagem ignorada | mensagem na fila há mais de 90 s |
| Sem progresso | 10 min e 5 ações ou mais, sem texto nem mudança no plano |

- Aprovação pendente nunca conta. Um comando longo e único não é "sem progresso".
- Mostra o aviso na conversa com **Retomar** (ou **Interromper e enviar**) e **Cancelar**. Registra em
  `runs.log` e escreve uma nota no chat do coordenador por episódio. Não cancela nada, não gasta modelo
  e a nota não acorda o coordenador.
- A assinatura da chamada é um hash (`adapters/call-signature.ts`), para que 6 edições diferentes no
  mesmo arquivo não pareçam loop. Os argumentos não são guardados nem registrados.

### Limites conhecidos
- Mensagem já entregue no meio do turno e ignorada pelo modelo **não é detectada** (o caso exato do
  print, se o 403 foi entregue). Nesse caso a saída é cancelar, ou enviar outra mensagem e interromper.
- No Codex, qualquer mensagem na fila é marcada após 90 s, mesmo com a thread saudável.
- Loop que alterna entre ações diferentes (A, B, A, B) não é pego como loop; só como "sem progresso",
  e apenas se não houver texto nem mudança no plano.
- No Antigravity e em comandos do Codex, a comparação continua sendo pelo texto curto (até 140 caracteres).
- Uma consulta legítima repetida de forma idêntica (ex.: checar o mesmo estado 6 vezes) gera aviso.

## 5. Pendências e recomendações

| Item | Recomendação |
|---|---|
| Cancelar o turno do coordenador | **Fazer em seguida**: guardar o handle por projeto, com botão e Esc no chat principal |
| Coordenador saber das threads presas | Incluir `t.watch.detail` em `threadLine` (`coordinator.ts`, usado por `buildPlanPrompt`); mudança pequena |
| Coordenador reagir sozinho com um turno de modelo | **Não fazer** por ora: custo por alarme e risco de agir sobre falso positivo |
| `push` no Codex | Depende do que o CLI oferecer; investigar antes |
| Detectar mensagem entregue e ignorada | Exigiria julgar a resposta com um modelo; não recomendo agora |
| Botões no celular | Repetir Cancelar e o aviso em `mobile/ThreadView.tsx` |

## 6. Como testar no app
1. Com uma thread rodando, clicar **Cancelar** na conversa: mesmo efeito do card.
2. Em outra, caixa vazia, **Esc** (aparece a dica) e **Esc** de novo: cancela.
3. Durante a execução, enviar uma mensagem e clicar **Interromper e enviar**: a thread responde a ela.
4. Pedir a uma thread que rode o mesmo comando 6 vezes: em até 30 s aparecem o aviso e a nota no
   chat do coordenador (se ela ainda estiver rodando).
5. Abrir o grupo de ações e deixar chegar mensagens: continua aberto; acima de 60, "últimas 60 de N ações".
