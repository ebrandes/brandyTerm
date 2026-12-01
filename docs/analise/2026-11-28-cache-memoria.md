# Cache de prefixo e memória por partes: antes e depois

## Como foi medido

- Prompts: `node scripts/prompt-size.ts --memory <cópia da memória>`, com dois projetos fixos (6 threads, 2 processos, 10 mensagens) e a memória real do BrandyTerm em 28/11 (9229 caracteres). Mesma entrada antes (commit `3c1954f`) e depois.
- Tokens são **estimados** (caracteres / 3,5). Não incluem ferramentas, o system prompt do próprio CLI nem as respostas do modelo, então a redução no input real é menor que a das tabelas.
- A sessão de 20 turnos é simulada: o 1º leva a memória inteira, os outros 19 reaproveitam a parte estável, que não muda no meio. Cada nota nova em Projeto, Decisões ou Mapa faz a parte estável ir de novo no turno seguinte.

## Coordenador (tokens)

| medida | Claude antes | Claude depois | variação | Codex antes | Codex depois | variação |
|---|---|---|---|---|---|---|
| turno de sessão nova (system + mensagem) | 5483 | 5596 | +2% | 5483 | 5597 | +2% |
| turno retomado (só a mensagem nova) | 5183 | 1521 | -71% | 5183 | 3617 | -30% |
| 20 turnos: mensagens novas + system uma vez | 103957 | 34487 | -67% | 103957 | 74311 | -29% |
| 20 turnos: input reenviado com o histórico | 1094406 | 400829 | -63% | 1094406 | 799080 | -27% |
| média de input por turno na sessão | 54720 | 20041 | -63% | 54720 | 39954 | -27% |

No Claude as regras vão uma vez, no system prompt (`--append-system-prompt`, o único ponto de cache explícito que o adapter oferece). Codex continua recebendo as regras em todo turno, no começo da mensagem.

## Threads (tokens)

"Antes" soma o prompt e o arquivo de memória inteiro, que a thread tinha ordem de ler. "Depois" é o prompt, que já traz os trechos filtrados.

| thread | só o prompt, antes | prompt + memória, antes | depois | variação |
|---|---|---|---|---|
| Claude | 961 | 3598 | 2545 | -29% |
| Codex | 953 | 3590 | 2537 | -29% |
| Antigravity | 565 | 3201 | 2148 | -33% |
| fase de plano (Claude) | 656 | 3293 | 2240 | -32% |

- O prompt inicial ficou maior; a economia vem de não ler o arquivo. Se a thread ler o arquivo mesmo assim (o prompt só pede isso "se faltar contexto"), ela paga cerca de 2600 tokens a mais que o "depois" e sai mais cara que antes. Isso só se confirma no uso.
- Nessa memória, o objetivo usado na medição recebe 5352 dos 9229 caracteres.

## Prefixo comum entre dois estados diferentes (tokens)

| prompt | antes | depois |
|---|---|---|
| coordenador Claude (system + mensagem) | 9 | 2098 |
| coordenador Codex | 9 | 2099 |
| thread Claude | 16 | 947 |
| thread Codex | 16 | 940 |
| thread Antigravity | 16 | 551 |
| fase de plano | 18 | 643 |

Isso é o máximo que o cache do provedor pode reaproveitar entre conversas diferentes. O aproveitamento de fato depende do tamanho mínimo e da validade do cache de cada provedor.

## Regra do filtro de memória (`src/main/memory-parts.ts`)

- Projeto e Decisões: sempre inteiros.
- Mapa e Pendências: só as entradas com pelo menos um termo do objetivo (sem acento, minúsculas, 4+ caracteres, sem o plural em "s", sem palavras genéricas).
- Recente não vai para threads. Memória sem seções vai inteira.
- Ao **gravar** uma nota, Recente fica com as 8 linhas mais novas; ler nunca reescreve o arquivo. No arquivo medido, o corte leva de 9229 para 8935 caracteres.
- Limite do critério: é por palavra, então uma entrada relevante escrita com outras palavras fica de fora. O prompt aponta o arquivo para esse caso.

## Cache real (registro de uso)

`cache` = `cached / (input + cached)`. Linha de base, todo o registro de novembro antes da mudança:

| kind | agente | chamadas | input sem cache (média) | input total (média) | cache |
|---|---|---|---|---|---|
| coordinator | claude | 130 | 16581 | 47222 | 64.9% |
| general | claude | 4 | 6084 | 12130 | 49.8% |
| memory | claude | 81 | 8756 | 13328 | 34.3% |
| other | claude | 1 | 4953 | 5602 | 11.6% |
| plan | claude | 51 | 107899 | 483155 | 77.7% |
| report | claude | 47 | 3229 | 63252 | 94.9% |
| report | codex | 6 | 53116 | 780135 | 93.2% |
| work | claude | 166 | 224958 | 1513491 | 85.1% |
| work | codex | 11 | 53775 | 700501 | 92.3% |

**O "depois" real ainda não existe.** O patch precisa ser aplicado (o app reinicia) e usado. Depois de alguns dias, rode com a data e hora da aplicação em UTC:

```sh
node scripts/prompt-size.ts --ledger "$HOME/Library/Application Support/brandyterm/usage" --since <ISO da aplicação>
```

Compare as linhas `coordinator`, `plan` e `work`. Em `coordinator`, olhe primeiro o input total e o sem cache por chamada: a porcentagem sozinha pode cair mesmo gastando menos, porque o que deixou de ser reenviado era em boa parte lido do cache.

## Efeito colateral

O registro do que cada sessão do coordenador já recebeu fica só na memória do app. Depois de reiniciar, ou ao trocar o agente do coordenador, a primeira mensagem abre uma sessão nova (com a memória e a conversa recente) em vez de retomar a antiga, que pode não ter as regras no system prompt.
