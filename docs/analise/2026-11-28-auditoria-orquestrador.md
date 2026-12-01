# Auditoria do orquestrador: tier, plano, skills e subida de nível (2026-11-28)

## Resumo

1. **Tier → modelo:** acontece. No registro de uso, 79 threads Claude com tier somam 217 execuções de plano e trabalho; só 1 saiu do modelo esperado (um plano em `claude-opus-4-8`).
2. **Plano nas pesadas:** acontece. 48 de 48 pesadas do registro tiveram plano antes do trabalho; nas 46 do estado vivo o plano foi `fable` e chegou inteiro.
3. **Skills:** o campo `skill` chega só à execução e foi carregado em 8 de 8 casos mensuráveis. O plano não recebe skill. As do Matt Pocock não apareciam para o coordenador (corrigido aqui).
4. **Subida de nível:** o código existe, mas não há nenhum caso no estado vivo (100 threads) nem no arquivo (43). Não está comprovada na prática.
5. **Plano leve em `padrao`:** os dados não pedem um plano para toda `padrao`.

## Fontes e limites

- Código lido na pasta principal, com mudanças não commitadas; as linhas citadas valem para ela.
- `~/Library/Application Support/brandyterm/brandyterm-state.json`, o `archive/` e o registro `usage/2026-11.jsonl` (506 linhas, de 2026-11-26T12:13Z a 2026-11-29T02:31Z), que grava o modelo de cada execução.
- `~/Library/Logs/brandyterm/runs*.log` cobre só de 2026-11-28T20:50:32Z a 2026-11-29T02:33Z. Ele não grava modelo, tier nem nome da skill.
- O nome das skills carregadas só existe no campo `used` da thread; a primeira thread com ele é de 2026-11-27T19:02Z.
- Modo do `/rota` durante a auditoria: `auto`. O histórico do modo não é gravado.
- Das conversas só foram extraídos metadados, tamanhos e contagens.

## Amostras reais

"Modelo usado" vem do registro de uso. "Plano" informa o modelo e o tamanho de `plan.text` em caracteres.

| Thread | Projeto | Tier | Modelo usado | Plano (modelo) | Skill pedida | Skill carregada | Resultado |
|---|---|---|---|---|---|---|---|
| 59e4584e | PedacinhoDePao | pesado | sonnet-5-5 | sim (fable-5-2, 8581) | nenhuma | sim, por conta própria: executing-plans, instalar-com-seguranca, mesa-de-direcao | concluída; 1 execução falhou e foi refeita na mesma thread |
| 637cea60 | PedacinhoDePao | pesado | sonnet-5-5 | sim (fable-5-2, 9275) | nenhuma | sim: executing-plans | concluída |
| 425ebf4d | ATTYWTW | pesado | sonnet-5-5 | sim (fable-5-2, 11112) | nenhuma | sim: using-superpowers | concluída |
| fe97b408 | BrandyTerm | pesado | sonnet-5-5 | sim (fable-5-2, 9739) | nenhuma | sim: executing-plans | concluída |
| e348a39b | BrandyTerm | pesado | sonnet-5-5 (execução; esta auditoria) | sim (fable-5-2, 10901) | superpowers:systematic-debugging | sim: systematic-debugging | em execução na coleta |
| 34c75837 | BrandyTerm | padrao | sonnet-5-5 | não | superpowers:requesting-code-review | sim: requesting-code-review | concluída |
| cb0dfb1b | BrandyTerm | pesado | sonnet-5-5 | sim (fable-5-2) | superpowers:systematic-debugging | sim: systematic-debugging | concluída |
| 6ab216e8 | FixEverything | pesado | sonnet-5-5 | sim (fable-5-2) | impeccable:impeccable | sim: impeccable | concluída |
| 06ce82e3 | BrandyTerm | padrao | sonnet-5-5 | não | nenhuma | sim: research (mattpocock-skills) | concluída |
| ed0b485d | BrandyTerm | padrao | sonnet-5-5 | não | nenhuma | sim: dispatching-parallel-agents, research (mattpocock-skills) | concluída |
| c079f086 | BrandyTerm | pesado | sonnet-5-5 | sim, 2 execuções: **opus-4-8** e depois fable-5-2 | nenhuma | não medido | concluída |

Trechos do `runs.log`:

- 59e4584e: execução com `ok:false` de 21:52:44 a 21:53:10 (25767 ms), refeita de 21:53:18 a 21:54:01 com `ok:true`.
- 637cea60: plano de 21:58:27 a 22:00:41 (134021 ms); `Skill` às 22:00:44.
- fe97b408: plano de 02:13:38 a 02:17:33 (235091 ms); `Skill` às 02:17:36.
- e348a39b: plano de 02:27:32 a 02:31:19 (226827 ms); `Skill` às 02:31:21.
- 34c75837: `Skill` às 02:13:40.
- Nenhuma chamada de `Skill` em fase de plano na janela dos logs (7 inícios de plano).

## Como funciona hoje

### Tier e modelo

- Tabela em `src/main/router.ts:21-28`: `leve` = haiku/low; `padrao` = sonnet/medium; `pesado` = plano fable/medium e execução sonnet/medium; `pesado+` = execução opus/high.
- No modo `auto`, `apply` (`router.ts:141`) **sobrescreve** o `model` e o `effort` do coordenador nas tasks Claude. Está confirmado: nenhuma thread com tier no estado vivo diverge da tabela (46 pesadas, 32 padrão).
- Fora do Claude o modelo fica como veio e só o esforço muda (`router.ts:142`). Antigravity não é tocado (`router.ts:164`). Os modos `off` (`router.ts:161`) e `aviso` (`router.ts:170`) não aplicam nada.
- Task sem tier é classificada pelo haiku, com limite de 20 s; sem resposta, vale a escolha do coordenador. Não houve Claude `leve` no estado vivo. As 14 Claude sem tier são em geral antigas.
- `pesado` e `padrao` executam com o mesmo modelo e esforço. A diferença é só o plano.
- Registro de uso: 3 execuções `pesado` com `ok:false` aparecem como `sonnet` (o apelido, sem o modelo completo). Em c079f086, a primeira execução de plano (2026-11-26T19:52Z) ficou registrada como `claude-opus-4-8`; a segunda, às 19:58Z, como `fable`. A causa não foi verificada. O cabeçalho do plano mostra o modelo pedido (`thread-run.ts:137`), não o que respondeu.

### Plano das pesadas

- A fase de plano é só leitura e a execução abre sessão nova (`src/main/phases.ts:24-28`, `:43-64`).
- No estado vivo: 46 de 46 com `plan.done` e mensagem de plano; modelo pedido `fable` nas 46; tamanho de 5676 a 12275 caracteres; **0 cortados** pelo limite de 16000 (`phases.ts:14`, `:61`); 0 quedas em "Plano indisponível" (`thread-run.ts:141`).
- A mensagem guardada tem o tamanho de `plan.text` mais 18 ou 19 caracteres de cabeçalho, e `execPrompt` embute `plan.text` inteiro (`phases.ts:94-99`). Logo, o plano chegou inteiro a quem executou.
- Custo gravado do plano: média de US$ 2,91 nas 46.
- As 46 têm uma seção de passos em algum formato, mas só 14 usam o `**Passos**` exato que `phases.ts:56` procura.
- Se o plano falhar, a thread vira fase única em opus/high (`phases.ts:16`, `:46`). Se o texto tiver linha `RESUMO:` sem `**Passos**`, a thread encerra sem execução (`phases.ts:56`).

### Skills

- O coordenador recebe a lista de `engine.ts:260` e pode devolver `skill` (`coordinator.ts:84`, `:168-169`). `parsePlan` aceita qualquer nome que passe no regex, sem conferir a lista (`coordinator.ts:259`). A linha do formato JSON não cita `skill` (`coordinator.ts:149`).
- A instrução "Comece carregando a skill" entra só em `buildThreadPrompt`, para Claude (`coordinator.ts:276-286`). `planPrompt` usa o objetivo e ignora `t.skill` (`phases.ts:67`).
- A ferramenta `Skill` está liberada (`claude-sdk.ts:25-27`; `claude.ts:51`, `:57`).
- **Mensurável:** 30 threads Claude do estado vivo têm `skill`; 8 têm `used`, e as 8 carregaram a skill pedida. As outras 22 não permitem afirmar nada.
- **`superpowers:writing-plans`:** não aparece no `used` de nenhuma das 23 threads que têm o campo. Os planos das pesadas não são guiados por ela. Já `executing-plans` (3 threads) foi carregada por conta própria.
- **Matt Pocock:** o coordenador nunca pediu uma. Duas threads carregaram `research` por conta própria (06ce82e3, ed0b485d), então o plugin estava instalado e visível para as threads.
- Contagem em `used` (23 threads): systematic-debugging 7, executing-plans 3, using-superpowers 3, research 2, impeccable 2, mesa-de-direcao 2; as demais, 1.

### Subida de nível

- `escalate` (`router.ts:133`) só sobe quando a task traz `replaces` apontando para uma thread `failed` ou `interrupted` ainda não aposentada (`router.ts:125`, `plan-dispatch.ts:17`).
- Nenhuma thread tem "substitui falha" no `why` nem `boost`, no estado vivo ou no arquivo; no vivo, `qualityByTier` dá 0 substituídas e 0 escaladas. Há 2 aposentadas no vivo e 7 no arquivo; o motivo das arquivadas não foi conferido. Se o coordenador já pede um tier acima, `escalate` não deixa marca, mas isso também não aparece como substituição no vivo.
- Não sobe: thread `done` com resultado errado (depende de o coordenador escolher um tier acima, `coordinator.ts:164`); execução que falha e é refeita na mesma thread (59e4584e).
- `interrupted` (o app reiniciou) conta como falha. Depois de `pesado+` não há outro degrau.
- O texto que o coordenador lê promete que "se falhar, a próxima tentativa sobe sozinha" (`coordinator.ts:164`). Isso só vale com `replaces`.

## Problemas

1. **Corrigido aqui: skills do Matt Pocock invisíveis.** `src/main/commands.ts` só lia `skills/<nome>/SKILL.md`. O plugin declara 25 skills em `skills/<categoria>/<nome>` no `plugin.json`. O contador de instalação já lia o manifesto (`src/main/skills/count.ts:7-15`, `:35-37`). Em `skills.log`, a lista do BrandyTerm de 2026-11-29T01:53:48Z tem 30 skills e nenhuma `mattpocock-skills:*`, com o plugin em `pluginDirs`; às 00:50:56Z há "pasta de skill sem SKILL.md legível" para as categorias.
   - Correção: `commands.ts` lê `skills` do manifesto (texto ou lista), somado a `skills/<nome>`, e não avisa sobre pasta que só agrupa skills declaradas. Testes em `src/main/commands.test.ts`.
   - 14 das 25 têm `disable-model-invocation: true` (entre elas `grill-me`, `to-spec`, `to-tickets`, `implement` e `wayfinder`). Continuam no `/` e ficam fora da lista do coordenador e do painel `/skills`, usando o campo `skill` que já existia.
   - Rodando a função corrigida com os mesmos `pluginDirs`: 30 → 41 skills, nenhuma some, e entram 11 `mattpocock-skills:*`, o mesmo total que uma sessão do Claude desta thread lista. A lista do prompt do coordenador cresce de 1018 para 1371 caracteres.
2. A skill não alcança a fase de plano, então `writing-plans` não guia nenhum plano `pesado`.
3. O nome da skill não é validado, e a linha do formato JSON omite o campo.
4. `open_thread` não aceita `skill` nem `replaces` (`thread-open.ts:38-43`).
5. A subida de nível depende de `replaces` e não tem caso real.
6. O `runs.log` não grava modelo, tier nem nome da skill (`run-log.ts:33`).
7. A guarda de `phases.ts:56` exige um formato que 32 dos 46 planos guardados não usam.

## Recomendações

| Prioridade | Recomendação |
|---|---|
| P0 | Matt Pocock na lista do coordenador: **feito aqui**. Depois de aplicar e reiniciar, conferir `mattpocock-skills:*` em "skills descobertas" no `skills.log`. |
| P1 | Fazer a skill chegar ao plano: `planPrompt` carregar a skill da task quando for de processo e, sem skill, `superpowers:writing-plans`. Adaptar o fim da skill: o plano precisa voltar como texto, sem gravar arquivo. É da thread que cuida dos prompts. |
| P1 | `parsePlan` descartar `skill` que não esteja na lista descoberta, e a linha do formato JSON incluir `"skill"?`. |
| P1 | Citar no texto do coordenador quando usar `mattpocock-skills:*`; hoje os exemplos são só `superpowers` (`coordinator.ts:169`). |
| P2 | `runs.log` gravar modelo, tier e nome da skill em cada execução. |
| P2 | Subida de nível: contar `replaced` e escaladas por algumas semanas; trocar a promessa de `coordinator.ts:164` pela condição real; não subir quando a causa foi só o reinício do app. |
| P2 | `open_thread` aceitar `skill` e `replaces`. |
| P3 | Aceitar qualquer cabeçalho "Passos" em `phases.ts:56`. |
| P3 | Mostrar no cabeçalho do plano o modelo que respondeu e descobrir por que c079f086 teve um plano em `opus-4-8`. |
| P3 | Decisão de custo: a execução `pesado` usar o mesmo sonnet/medium da `padrao`. |
| P3 | Manter o limite de 16000: o maior plano teve 12275. |

## Threads `padrao` devem ter um plano leve?

Métricas de `src/shared/thread-quality.ts`, só Claude, estado vivo:

| Tier | Concluídas | Resolvidas | Limpas | Correções | Substituídas | Escaladas | Tokens por resolvida |
|---|---|---|---|---|---|---|---|
| padrao | 32 | 31 | 87,5% | 4 | 0 | 0 | 256898 |
| pesado | 44 | 44 | 70,5% | 16 | 0 | 0 | 936068 |
| sem tier | 14 | 13 | 71,4% | 12 | 0 | 0 | 268781 |

A comparação não controla a dificuldade: `pesado` recebe os trabalhos mais difíceis, então ela não diz que o plano piora o resultado. Ela diz que a `padrao` não mostra retrabalho alto: 4 correções em 32.

**Recomendação:** não pôr plano em toda `padrao`. Para `padrao` que mexe em vários arquivos, o coordenador pode indicar `superpowers:writing-plans` ou uma `mattpocock-skills:*` no campo `skill`. Quem quiser o plano separado já tem o `!plano`, que transforma a task em `pesado`. Reavaliar se as limpas da `padrao` caírem.
