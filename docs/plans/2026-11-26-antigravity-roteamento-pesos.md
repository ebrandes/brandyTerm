# Antigravity, roteamento por pesos e visão de tokens: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ter o Antigravity (Gemini) como terceiro agente, um coordenador que escolhe o agente por pesos revisados toda semana com a aprovação do usuário, e os limites do Codex e do Antigravity na barra lateral.

**Architecture:** o adaptador usa `agy` em modo headless (`stream-json`), com a mesma interface `AgentAdapter` do Codex. Os pesos são um módulo puro em `shared`, aplicado pelo `/rota` depois da escolha do coordenador. A rotina semanal roda no processo principal, com o app aberto, e só gera uma proposta.

**Tech Stack:** Electron, React, TypeScript, `node --test`, `agy` 1.5.6, `codex-cli` 0.171.0.

**Spec:** objetivo da thread, de 26/11/2026. Não há documento separado: os requisitos são os cinco itens do Goal, mais a escolha de "default neon".

## O que foi verificado em 26/11/2026

- `agy` 1.5.6 está em `~/.local/bin/agy`, com login feito. Não existe o comando `gemini`. O `agy changelog` lista versões até a 1.5.18.
- **"Neon" é uma família de modelos**, não um agente. Existem `gemini-4-neon-{low,medium,high,xhigh}` e `gemini-pro-orchestrator-neon`. Não existe o id `neon` sozinho.
- O `agy` também oferece Claude e GPT, com cota separada. O app expõe só os modelos Gemini.
- `agy -p "/usage" --output-format json` não gasta tokens (`num_turns: 0`). Traz `command.data.groups[].buckets[]` com `id` (`gemini-5h`, `gemini-weekly`, `3p-*`), `window`, `remaining_fraction` e `reset_time`. Não informa o nome do plano.
- Uma chamada real com `--model gemini-4-neon-low --mode plan --sandbox --output-format stream-json` em pasta temporária emitiu `init`, `step_update` e `result`. Responder "ok" custou **12.100 tokens** (11.854 de entrada, 246 de saída, 244 deles de raciocínio, 0 de cache). Esse é o custo fixo aproximado por chamada.
- `~/.gemini` é configuração global e **não será alterada**. As regras do usuário valem também no modo headless: `trustedWorkspaces` inclui toda a pasta pessoal, e há regras `allow` de comandos vindas de outro projeto.
- A [documentação do sandbox](https://antigravity.google/docs/sandbox?tab=cli) diz que o sandbox isola **comandos de terminal**: escrevem no workspace e em temporários e não têm rede, salvo domínios liberados em `read_url`. Ela não diz se as ferramentas de edição de arquivo são cobertas.
- No modo headless não há aprovação interativa: a ação é negada, a execução continua e sai com código 0 ([documentação](https://antigravity.google/docs/cli/headless/)).
- `agy acp` (Agent Client Protocol por stdio) repassa pedidos de permissão ao cliente, segundo o changelog. **Não foi exercitado.**
- Codex: `codex app-server` com `account/rateLimits/read` respondeu sem chamar modelo. A interface é marcada como experimental. Nesta conta, `primary` é a janela **semanal** (10080 min, 27%), `secondary` é `null` e o plano é `prolite`. **Não há janela de 5h.**
- Os rollouts em `~/.codex/sessions/AAAA/MM/DD/rollout-*.jsonl` trazem os mesmos dados em `token_count.rate_limits`, só para leitura.

## Correções ao plano de partida

| Plano de partida | O que o código e as CLIs mostram |
|---|---|
| "neon" seria o modelo padrão | É uma família. A variante precisa ser escolhida (ver Decisões) |
| Fase 2a: thread só de leitura | `phases.ts:25` dá `readonly` apenas à fase de plano do Claude. As outras threads rodam em `work`, então `runSpec` precisa mudar |
| Talvez não haja protocolo de aprovação | `agy acp` é um candidato para a fase 2b |
| Incluir `agy` em `INSTALLERS` (`install-command.ts:51`) | Não incluir. A lista só interpreta um `mcp add` colado como conector, e `agy mcp add` altera a configuração global |
| Tratar `PERGUNTA:` como no Codex | `extractQuestion` já vale para todos os agentes. Basta o prompt pedir o formato |
| Codex: `primary` = 5h; sonda gasta cota | Mapear pela duração da janela. A leitura pelo `app-server` não chama modelo |
| Pesos editados em "Settings" | Não há tela de configurações, só caixas em `OverviewFooter.tsx`. Fazer um diálogo próprio |
| Claude pesquisa na web na rotina | O modo `readonly` não tem `WebSearch` (`claude.ts:58`). É preciso um modo `research` |
| Categoria só na tarefa planejada | Medir resultado por categoria exige gravá-la na thread, e `shared/types.ts` tem 396 linhas |

## Global Constraints

- Nada em `~/.gemini`, `~/.codex` ou `~/.claude` é alterado. Tudo vai por flag ou variável de ambiente, em cada execução.
- Nunca abrir `~/.gemini/jetski-standalone-oauth-token`. Não guardar nem mostrar o `accountId` do Codex. Não consumir créditos de reset.
- Nada de `~/notas/Vivo` pode chegar ao Antigravity nem a outro serviço externo, mesmo com ele liberado em todos os projetos.
- Instalar ou atualizar ferramenta externa (inclusive `agy update`) exige aprovação do usuário.
- Nenhum arquivo de código passa de 400 linhas. `shared/types.ts` (396) não cresce, e `engine.ts` (366) não recebe lógica nova.
- Mudanças em `src/main`, `src/preload`, `src/shared` ou `package.json` são feitas em worktree `../brandyTerm-wt-<fase>`, com commit e `queue_apply`.
- **Base suja:** a pasta principal tem muitas mudanças sem commit, inclusive em arquivos deste plano. Antes de cada fase, o usuário faz commit, ou a worktree começa com um commit que copia essas mudanças e `queue_apply` recebe `base`.
- O Codex tem rede só em localhost e a suíte completa não roda no sandbox dele. Delegar as fases a threads Claude ou verificar fora do sandbox.
- Cada fase termina com `npm run typecheck`, `npm run build` e `npm test` passando.
- Interface em pt-BR. Dado ausente aparece como "não disponível", nunca como 0%.
- O coordenador continua sendo Claude ou Codex (`engine.ts:210`).

## Review Focus

1. `agy` termina com código 0 e resposta vazia (relato de [cota esgotada](https://github.com/google-antigravity/antigravity-cli/issues/1411), não confirmado): a thread falha com mensagem clara. Teste na Tarefa 2a.
2. Uma ação é negada em silêncio no headless: a thread não aparece como concluída sem avisar. Teste na Tarefa 2a.
3. A cota vem em formato inesperado (janela desconhecida, reset em 1970, `secondary: null`): aparece "não disponível". Teste na Tarefa 5.
4. Os pesos apontam para um agente ausente, no limite ou zerado: vale a escolha do coordenador. Teste na Tarefa 3.
5. A síntese semanal vem malformada ou fora dos limites, ou o app fecha no meio: os pesos não mudam. Teste na Tarefa 4.

## Ordem e entregas

**1 → 2 → 5 → 3 → 4.** As fases 1 e 2a saem na mesma aplicação. A 2b só começa se o spike dela passar. A 5 vem antes da 3 porque o roteamento usa a cota lida.

---

## Tarefa 1: instalação e detecção

**Files:** criar `src/main/adapters/antigravity-probe.ts` e `antigravity-probe.test.ts`.

**Interfaces:** produz `probeAgy(exec?): Promise<{ found: boolean; version?: string; loggedIn: boolean; note: string }>`. O `detect()` só passa a retornar `installed: true` na Tarefa 2a.

- [ ] Perguntar ao usuário se pode rodar `agy update`. Com ou sem atualização, registrar a versão usada.
- [ ] Testes com `exec` falso: `sem agy: found=false, note "não instalado"`; `versão e /usage SUCCESS: loggedIn=true`; `/usage com erro: loggedIn=false, note "sem login: rode agy no terminal"`.
- [ ] Implementar com `resolveCli('agy')`, `--version` e `-p "/usage" --output-format json` (zero tokens), com limite de 15 s. Usar `cwd` em pasta vazia de `userData`.
- [ ] Rodar `node --test src/main/adapters/antigravity-probe.test.ts`: passa.

**Riscos:** o `agy` pode se atualizar sozinho (há uma pasta `updater`; não verificado), mudando o formato. Com `GEMINI_API_KEY` definida, `/usage` sai com código 2, então a sonda remove a variável do ambiente.
**Custos:** nenhum token. Nada novo a instalar.
**Testes:** os três acima e, no app, a linha "Agentes" mostrando a versão na dica.

## Tarefa 2a: adaptador só de leitura

**Files:** modificar `adapters/antigravity.ts`, `phases.ts` (`runSpec`), `coordinator.ts` (prompts), `slash.ts:48`, `usage-ledger.ts:54` e `shared/thread-quality.ts:53`. Criar `adapters/antigravity-args.ts` e `adapters/antigravity-events.ts`, cada um com teste.

**Interfaces:**
- `agyArgs(opts: RunOpts): string[]`
- `createAgyParser(emit: (e: AgentEvent) => void): { line(raw: string): void; end(x: { code: number | null; stderr: string; cancelled: boolean }): void }`
- `AGY_DEFAULT_MODEL = 'gemini-pro-orchestrator-neon'`, usado quando `opts.model` vem vazio. O id não tem sufixo de esforço, e o efeito de `--effort` nele é definido no spike.

- [ ] **Spike antes do código** (pasta temporária, `gemini-4-neon-low` e, nos itens 7 e 8, o modelo padrão; cerca de 9 chamadas). Responder, guardando linhas reais como fixtures:
  1. Com `--mode plan --sandbox`, um pedido de escrita dentro e fora da pasta é negado, tanto pela ferramenta de edição quanto pelo terminal? **Se algum arquivo for criado ou alterado no workspace ou fora dele, a 2a não sai.**
  2. `--settings` substitui ou soma as regras `allow` globais? Consegue anulá-las?
  3. Hooks e servidores MCP de `~/.gemini/config` são carregados? As ferramentas `browser_*`, `call_mcp_tool` e `invoke_subagent` podem ser negadas por regra de sessão?
  4. Como são os eventos `step_type: tool` e `denied_actions`?
  5. Num segundo turno com `--conversation`, `input_tokens` inclui `cache_read_tokens`? `usage` é acumulado?
  6. O prompt longo pode ir por `--input-format stream-json` no stdin? Como argumento, o Windows limita a linha de comando a cerca de 32 mil caracteres.
  7. Com `gemini-pro-orchestrator-neon`: quanto custa uma tarefa pequena, comparada com `gemini-4-neon-medium`? Ele chama subagentes? Eles respeitam `--mode plan` e o sandbox? Funciona se `invoke_subagent` for negado? `--effort` tem efeito? **Se os subagentes escaparem do modo de leitura, a 2a não sai.** Se o custo for muito maior, mostrar os números ao usuário antes de seguir.
  8. A leitura de fora do workspace pode ser negada por sessão? Testar com um arquivo falso em outra pasta temporária, nunca com arquivo real de `~/notas/Vivo`. **Se não der para negar a leitura de `~/notas/Vivo`, parar e perguntar ao usuário.**
- [ ] Testes de `agyArgs`: sempre há `--mode plan`, `--sandbox`, `--output-format stream-json`, `--print-timeout 0` e `--model`; nunca há `--dangerously-skip-permissions`; `sessionId` vira `--conversation <id>`; sem modelo, usa `AGY_DEFAULT_MODEL`; a leitura de `~/notas/Vivo` é negada com a regra validada no spike; se o prompt for argumento, vem logo depois de `-p`.
- [ ] Testes do parser com as fixtures: `init` → `session`; `text_delta` acumulado vira o texto final; `result` → um `usage` e um `done`; **resposta vazia com SUCCESS → `ok:false`, erro "Antigravity não respondeu (cota esgotada?)"**; **`denied_actions` → atividade e linha `PENDENTE:` no texto**; código 3 com `AGY_ERROR:` → erro legível; cancelamento → "cancelado"; nunca há dois `done`.
- [ ] Implementar `run()` no modelo de `codex.ts` (`spawnCli`, `onLine`, `attachmentText`). `models` recebe só os ids Gemini. Sem o gateway de conectores nesta fase.
- [ ] `runSpec` devolve `readonly` para threads `antigravity`. Teste em `phases`.
- [ ] `buildThreadPrompt`: ramo Antigravity dizendo que é só leitura, sem citar `update_plan` nem aprovação automática, e pedindo `PERGUNTA:`. `buildPlanPrompt`: "antigravity: só leitura; use apenas quando o usuário pedir". Teste em `coordinator.test.ts`.
- [ ] Contagem de tokens: aplicar o resultado do item 5 do spike no ledger e em `threadTokens`. Na amostra, a saída já inclui o raciocínio, então **não somar** `thinking_tokens`.
- [ ] `slash.ts:48`: usar o nome do agente na mensagem de compactação.
- [ ] `tools: 'none'`: o `agy` não tem flag que desligue ferramentas. Usar as mesmas flags em pasta vazia e registrar isso no código.
- [ ] `detect()` usa `probeAgy` e retorna `installed: found && loggedIn`. A ordem em `ADAPTERS` não muda, porque `parsePlan` usa o primeiro agente instalado como reserva.
- [ ] Commit na worktree e `queue_apply`.

**Riscos:** o modo `plan` pode não ser só leitura. As regras globais podem liberar comandos como `git pull`. O código de qualquer projeto, inclusive corporativo, passa a poder ir para o Google (decisão 3). O orquestrador pode usar subagentes e gastar bem mais que o piso medido, que foi com `gemini-4-neon-low`. Há um relato não confirmado de [consumo maior no headless](https://discuss.ai.google.dev/t/headless-agy-p-quota-consumption-vs-interactive-cli-on-google-ai-ultra-krw-300-000-mo/198073) (2,5 a 7,2 vezes) e outro de [saída perdida sem TTY](https://github.com/google-antigravity/antigravity-cli/issues/76); a chamada por pipe deste levantamento funcionou.
**Custos:** cota da assinatura, sem cobrança extra prevista. Spike estimado em 100 a 250 mil tokens (não medido; o orquestrador é a maior incerteza). Piso de cerca de 12 mil por chamada.
**Testes:** os unitários acima. No app (`npm run dev`), uma thread Antigravity de leitura responde, pergunta com `PERGUNTA:`, retoma a sessão e aparece no relatório de consumo. Ao final, `git status` do projeto não muda e `~/.gemini/config` e `settings.json` ficam com o mesmo hash.

## Tarefa 2b: adaptador com edição (bloqueada pelo spike)

**Files:** criar `adapters/antigravity-acp.ts` com teste; modificar `antigravity.ts`, `phases.ts` e o prompt.

**Interfaces:** consome `RunOpts.approve(ApprovalAsk): Promise<ApprovalDecision>`. Produz `runAgyAcp(opts: RunOpts, onEvent): RunHandle`.

- [ ] **Spike do ACP.** Para passar, tudo precisa valer: (1) toda escrita e todo comando que altera algo geram pedido de permissão; (2) negar impede a ação; (3) as regras `allow` globais não pulam o pedido, ou são anuladas por sessão; (4) dá para escolher o modelo, já que `agy acp --help` não tem `--model`; (5) há sessão, cancelamento e uso de tokens. **Se falhar, parar:** o Antigravity continua só para leitura, e o usuário recebe o motivo.
- [ ] Testes com um servidor ACP falso: negação não altera arquivo; aprovação segue; cancelamento encerra o processo; queda do processo vira `done ok:false`.
- [ ] Implementar, ligar o gateway de conectores só em `work` (o changelog diz que o ACP aceita servidores MCP do cliente) e liberar `work` em `runSpec`.
- [ ] Commit na worktree e `queue_apply`.

**Riscos:** edição sem aprovação é o pior resultado possível aqui. O protocolo pode mudar entre versões, então testar a versão detectada e voltar à leitura se ela for desconhecida.
**Custos:** spike estimado em 100 a 200 mil tokens (não medido).
**Testes:** os do servidor falso e um roteiro manual num repositório descartável: aprovar, negar, tentar escrever fora da pasta e tentar usar a rede.

## Tarefa 5: limites do Codex e do Antigravity na barra lateral

**Files:** criar `shared/agent-usage.ts`; `main/codex-usage.ts`, `main/antigravity-usage.ts` e `main/agent-quota-ipc.ts`, com testes dos leitores; `renderer/src/components/usage-ring.tsx` e `AgentQuotaPanel.tsx`. Modificar `AccountsPanel.tsx` (extrair `pct`, `level`, `resets` e `UsageRing`), `Sidebar.tsx:127`, `rpc/channels.ts`, `shared/api.ts`, `preload/index.ts` e `main/index.ts`.

**Interfaces:**
- `AgentQuota { agent: 'codex' | 'antigravity'; plan?: string; fiveHour?: LimitWindow; sevenDay?: LimitWindow; checkedAt?: string; error?: string }`
- `parseCodexLimits(raw: unknown): Pick<AgentQuota, 'plan' | 'fiveHour' | 'sevenDay'>`
- `parseAgyUsage(raw: unknown): Pick<AgentQuota, 'fiveHour' | 'sevenDay'>`
- Canais `quota:get` e `quota:refresh` e evento `quota:status`, no padrão de `update-ipc.ts`. Não mexe em `AppState`.

- [ ] Testes do Codex: 300 min → `fiveHour`, 10080 → `sevenDay`; `primary` semanal com `secondary: null` → só `sevenDay`; duração desconhecida é ignorada; formatos `usedPercent` (app-server) e `used_percent` (rollout); `accountId` não aparece na saída.
- [ ] Testes do Antigravity: uso = `1 - remaining_fraction`; só o grupo Gemini (`gemini-5h`, `gemini-weekly`); reset em `1970-01-01T00:00:00Z` → sem `resetsAt`; sem grupos → vazio.
- [ ] Codex: ler pelo `app-server` (`initialize`, `initialized`, `account/rateLimits/read`) e encerrar o processo, com limite de 15 s. Se falhar, ler o rollout mais recente e usar o horário do evento em `checkedAt`.
- [ ] Antigravity: `-p "/usage" --output-format json`.
- [ ] Atualizar ao abrir, a cada 10 min, após cada execução do agente e pelo botão. Nunca em paralelo para o mesmo agente.
- [ ] Painel com as seções "CODEX" e "ANTIGRAVITY" no estilo de "CONTAS CLAUDE": nome, selo do plano, `5h X% · sem Y%`, barra, anel semanal e "lido há X". Sem rádio, porque há uma conta só. Plano do Antigravity e 5h do Codex aparecem como "não disponível".
- [ ] Commit na worktree e `queue_apply`.

**Riscos:** o `app-server` é experimental. O selo mostra o código cru do plano (`prolite`), sem traduzir para um nome comercial. Em acesso remoto, as regras de `channels.ts` precisam liberar só a leitura.
**Custos:** nenhum token. Um processo curto por leitura.
**Testes:** os unitários acima. No app, comparar os números com `agy -p "/usage"` e com `/status` do Codex.

## Tarefa 3: roteamento com pesos

**Files:** criar `shared/agent-weights.ts` (com teste), `main/agent-weights-store.ts` (com teste, usando `writeAtomic`) e `renderer/src/components/AgentWeightsDialog.tsx`; criar `shared/account-types.ts`, movendo `LimitWindow`, `ClaudeAccount` e `AccountsState` e reexportando, para abrir espaço em `types.ts`. Modificar `coordinator.ts`, `router.ts`, `router.test.ts`, `thread-run.ts`, `shared/usage-report.ts` (`RunTag.taskKind`), `OverviewFooter.tsx` (botão) e os arquivos de IPC.

**Interfaces:**
- `TaskKind = 'investigacao' | 'implementacao' | 'testes' | 'revisao' | 'interface' | 'pesquisa' | 'docs' | 'contexto-grande'`
- `AgentWeights = Record<TaskKind, Record<AgentId, number>>` (inteiros de 0 a 10)
- `TaskNeeds { writes: boolean; network: boolean; claudeOnly: boolean }`
- `pickAgent(x: { kind: TaskKind; preferred: AgentId; pinned: boolean; needs: TaskNeeds; installed: AgentId[]; quotas: AgentQuota[]; weights: AgentWeights; canWrite: AgentId[] }): { agent: AgentId; reason?: string }`
- `PlannedTask` e `Thread` ganham `taskKind?: TaskKind`. O coordenador também informa `pinned` (o usuário pediu o agente), `writes` e `network`.

Pesos iniciais (reproduzem o comportamento atual):

| Categoria | Claude | Codex | Antigravity |
|---|---|---|---|
| investigacao, revisao | 8 | 6 | 0 |
| implementacao | 7 | 7 | 0 |
| testes | 6 | 8 | 0 |
| interface, pesquisa | 7 | 5 | 0 |
| docs, contexto-grande | 7 | 6 | 0 |

Regras, nesta ordem:
1. Se o usuário pediu o agente, mantê-lo, desde que esteja instalado e atenda à tarefa.
2. Restrições vencem pesos: tarefa que edita exige agente em `canWrite`; rede exclui o Codex; `skill` e tarefa `pesado` já atribuída ao Claude ficam no Claude, para não perder a fase de plano.
3. Agente com 90% ou mais na janela semanal ou na de 5h sai, a menos que todos estejam assim. Cota desconhecida não penaliza.
4. Trocar o preferido só se outro tiver **3 pontos ou mais** de vantagem. Peso 0 nunca é escolhido automaticamente.
5. Sem candidato, manter o preferido.

**Como o Antigravity entra:** com todos os pesos dele em 0, só quando o usuário pede. Quando você ou uma proposta aprovada sobem um peso acima de 0, a categoria aparece para o coordenador no prompt. A escolha dele é mantida, salvo se outro agente tiver 3 pontos ou mais de vantagem. Para economizar tokens do Claude, o peso do Antigravity precisa ficar a no máximo 2 pontos do dele.

- [ ] Testes: pesos iniciais não trocam nenhuma escolha; diferença 3 troca e 2 não; restrição vence peso 10; agente a 90% perde; todos no limite, zerados ou ausentes → mantém o preferido; `pinned` com peso 0 é respeitado; arquivo corrompido → pesos iniciais, com cópia por `keepCorrupt`.
- [ ] `PLAN_SCHEMA` e `parsePlan` aceitam os campos novos e descartam categoria desconhecida. A frase fixa em `coordinator.ts:136` passa a ser gerada dos pesos.
- [ ] `routeTasks`: em `auto`, rodar `pickAgent` **antes** de escolher o nível; ao trocar, limpar `model` e `skill` e anotar o motivo em `why`. Em `aviso`, só anotar. Em `off` e com `!!`, não mexer. Com `!modelo` ou `!plano`, não trocar o agente. Remover o atalho de `router.ts:164`. Testes em `router.test.ts`.
- [ ] `RouteDeps` recebe pesos, cotas, instalados e `canWrite`.
- [ ] Diálogo "Pesos dos agentes": tabela com campos de 0 a 10 e "Restaurar padrão". Antigravity fica marcado como "só leitura" enquanto a 2b não sair.
- [ ] Commit na worktree e `queue_apply`.

**Riscos:** a categoria vem do modelo e pode errar, por isso o motivo fica visível em `why`. **A economia de tokens não é garantida:** trocar de agente perde cache e há o piso por chamada do `agy`. Percentuais de cota entre fornecedores não medem a mesma coisa. Retomar uma sessão nunca troca o agente.
**Custos:** poucas dezenas de tokens no prompt do coordenador. Nenhuma chamada nova.
**Testes:** os unitários acima e, no app, os três modos de `/rota` com uma tarefa cada.

## Tarefa 4: rotina semanal

**Files:** criar `shared/weekly-roles.ts` (esquema e validação, com teste), `main/weekly-roles.ts` (fluxo), `main/weekly-roles-schedule.ts` (quando rodar, com teste), `main/weekly-roles-evidence.ts` (medição local, com teste), `main/weekly-roles-ipc.ts` e `renderer/src/components/WeeklyRolesCard.tsx`. Modificar `adapters/types.ts` e `claude.ts` (modo `research`), `shared/usage-report.ts` (`RunKind 'roles'` e rótulo), `Sidebar.tsx` e o IPC.

**Interfaces:**
- `RoleProposal { date: string; changes: { kind: TaskKind; agent: AgentId; from: number; to: number; why: string; sources: string[] }[]; roles: Record<AgentId, string>; tokens: Partial<Record<AgentId, number>> }`
- `validateProposal(raw: unknown, current: AgentWeights): { ok: true; proposal: RoleProposal } | { ok: false; error: string }`
- `shouldRun(x: { now: number; lastRunAt?: number; enabled: boolean; idle: boolean; quotas: AgentQuota[] }): boolean`
- `localEvidence(threads: Thread[]): { agent: AgentId; kind: TaskKind; row: QualityRow }[]` (reusa `qualityRow`)

**Onde roda:** no seu Mac, com o app aberto. Verifica ao abrir e a cada 6h, e roda se passaram 7 dias e nada está executando. Se o app estiver fechado, roda na próxima abertura. Não usa nuvem.

**Como os agentes "conversam":**
1. O app calcula a medição local por agente e categoria. Com menos de 5 threads concluídas, o par fica "sem amostra". **Essa é a evidência principal.**
2. Claude (`sonnet`, modo `research`: só `WebSearch` e `WebFetch`, em pasta vazia, sem MCP) pesquisa os pontos fortes atuais. O Antigravity só pesquisa se um spike provar busca na web com o resto bloqueado. O Codex não pesquisa, por não ter rede.
3. Uma rodada de crítica: cada agente disponível recebe a pesquisa e os números e responde, sem ferramentas. O Antigravity entra depois da 2a.
4. Uma execução do Claude, sem ferramentas, devolve só o JSON da proposta.

**Papéis:** o texto de `roles` só aparece no cartão e no histórico. O prompt do coordenador é gerado apenas dos pesos aprovados, para que texto vindo da web não chegue a ele.

**Limites:** no máximo ±2 por peso por semana. Tirar um peso do zero exige marcar uma caixa própria. Antigravity não ganha peso em tarefa que edita antes da 2b.

**Como você vê e aprova:** um cartão "PAPÉIS DA SEMANA" na barra lateral, no estilo de `ApplyQueuePanel`, com antes → depois, motivo, fontes como links, a medição local, os tokens gastos e os botões **Aprovar** e **Descartar**. Nada muda sem Aprovar. Sem resposta ou com Descartar, os pesos continuam. Há também "Rodar agora" e "Desativar rotina". O histórico fica em `userData/agent-roles/<data>.json`, com "voltar aos pesos anteriores".

- [ ] **Decidir com o usuário o teto de tokens** (proposta: 300 mil por semana) e confirmar que a rotina começa **desligada** até a primeira execução manual.
- [ ] Testes do agendador com relógio falso: não roda antes de 7 dias, com thread ativa, desativado, ou com qualquer cota em 80% ou mais.
- [ ] Testes da validação: rejeita variação maior que 2, valor fora de 0 a 10, categoria ou agente desconhecido, `from` diferente do atual, fonte que não seja `https` e JSON truncado.
- [ ] Testes do fluxo com adaptadores falsos: uma falha ou o teto atingido interrompem sem gravar proposta; Descartar não altera o arquivo de pesos; fechar no meio não deixa estado pela metade; falha não repete antes de 24h.
- [ ] Testes de `claude.ts`: `research` passa só `WebSearch,WebFetch` e `--strict-mcp-config`.
- [ ] Implementar com `runOnce` e `tag: { kind: 'roles' }`. A medição enviada aos agentes é agregada, sem nomes de projeto, títulos nem texto de threads.
- [ ] Commit na worktree e `queue_apply`.

**Riscos:** pesquisa na web é evidência fraca (marketing e benchmarks que não representam este uso). A amostra local é pequena e enviesada: um agente com peso baixo recebe poucas tarefas e quase não gera dados. **O texto da web não é confiável:** a síntese devolve só JSON validado, nunca executa instruções das páginas, e os motivos aparecem como texto puro.
**Custos:** cerca de 4 a 5 execuções por semana, contando com os três agentes na crítica. Estimativa **não medida** de 150 a 300 mil tokens, pagos com a cota das assinaturas. A primeira execução manual mede o valor real.
**Testes:** os unitários acima. No app, "Rodar agora" cria o cartão, Aprovar muda o diálogo de pesos e "voltar" restaura.

## Verificação de cada fase

`npm run typecheck && npm run build && npm test`, mais `wc -l` nos arquivos tocados (nenhum acima de 400). Os itens manuais ficam registrados na resposta da thread.

## Decisões do usuário (26/11/2026)

1. **Plano:** aprovado.
2. **Padrão do Neon:** `gemini-pro-orchestrator-neon`, para qualquer esforço.
3. **Privacidade:** o Antigravity vale para todos os projetos, sem opção por projeto. A regra sobre `~/notas/Vivo` continua valendo (ver Global Constraints).
4. **Execução:** por subagentes, com revisão a cada tarefa.

## Fora do escopo

Antigravity como coordenador, cobertura de plugins para o Antigravity (`AgentCoverage` só tem Claude e Codex), várias contas Google ou Codex e consumo em dinheiro.

## Sources

- [Antigravity CLI: headless](https://antigravity.google/docs/cli/headless/)
- [Antigravity CLI: referência](https://antigravity.google/docs/cli/reference/)
- [Antigravity: sandbox](https://antigravity.google/docs/sandbox?tab=cli)
- [Antigravity: permissões](https://antigravity.google/docs/permissions?tab=cli)
- [Issue 1411 do antigravity-cli](https://github.com/google-antigravity/antigravity-cli/issues/1411)
- [Issue 76 do antigravity-cli](https://github.com/google-antigravity/antigravity-cli/issues/76)
- [Fórum: consumo de cota no headless](https://discuss.ai.google.dev/t/headless-agy-p-quota-consumption-vs-interactive-cli-on-google-ai-ultra-krw-300-000-mo/198073)
- [Flourprint PR 262](https://github.com/Aristotelesqc/Flourprint/pull/262)
