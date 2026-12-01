# Dois agentes em paralelo (Claude + Codex) no BrandyTerm

Pesquisa de 2026-11-27. Nenhum código foi alterado. Estrelas, último push, licença e release vieram de `gh api repos/...` nesse dia. Páginas web foram lidas com uma ferramenta que resume o conteúdo; confira o original antes de citar literalmente. "Inferência" marca o que é conclusão minha e não foi testado.

## 1. Conclusão

- **Dá para fazer, mas a evidência não garante a parte "mais rápido".** O ganho medido de multiagente em código é principalmente de qualidade, e só em alguns arranjos. O CAID, com gerente, dependências e worktrees, subiu a nota, mas foi mais lento e mais caro nas seis comparações ([arXiv 2603.21489](https://arxiv.org/html/2603.21489v1)). Era outro arranjo (2 a 4 executores, benchmarks longos), então não prevê o nosso número.
- **Agentes que escrevem juntos e conversam vão pior.** No [CooperBench](https://arxiv.org/html/2601.13295), cooperar teve cerca de 30% menos sucesso que um agente só (o texto também fala em ~50%), e a comunicação não mudou o sucesso de forma significativa.
- **O que tem melhor apoio:** um escritor e um revisor de contexto limpo ([Cognition](https://cognition.com/blog/multi-agents-working), [boas práticas do Claude Code](https://code.claude.com/docs/en/best-practices)). A fonte da Cognition é um fornecedor falando do próprio produto.
- **Proposta:** paralelismo opcional e com porteiro. O plano propõe duas raias, o **app** confere por código se são independentes e, se não forem, executa em série como hoje. Antes de construir a execução paralela, medir quantos planos passariam no porteiro.

## 2. O que a comunidade usa

### Orquestradores

| Projeto | Estrelas | Último push | Licença | Release | O que aproveitar |
|---|---|---|---|---|---|
| [openai/codex-plugin-cc](https://github.com/openai/codex-plugin-cc) | 35493 | 07-08 | Apache-2.0 | v1.0.6 | Oficial: `/codex:review` (só leitura), `/codex:adversarial-review`, `/codex:rescue`. O "review gate" avisa que pode gerar loop longo e gastar o limite rápido |
| [BloopAI/vibe-kanban](https://github.com/BloopAI/vibe-kanban) | 28841 | 11-27 | Apache-2.0 | v0.1.46 | Quadro + worktrees. README diz que está encerrando; a [empresa anunciou o fim](https://www.vibekanban.com/blog/shutdown) e o código segue com a comunidade |
| [getpaseo/paseo](https://github.com/getpaseo/paseo) | 25958 | 11-27 | Apache-2.0 (arquivo) | v0.18.1 | Agente cria worktree e lança agente de outro fornecedor |
| [ParadevAI/Paradev](https://github.com/ParadevAI/Paradev) (ex-superset) | 16837 | 11-27 | MIT (API) | desktop-v2.0.12 | App de agentes paralelos |
| [OrchestratorInc/agent-orchestrator](https://github.com/OrchestratorInc/agent-orchestrator) | 15217 | 11-27 | Apache-2.0 | v0.15.6 | Orquestrador de frota |
| [max-sixty/worktrunk](https://github.com/max-sixty/worktrunk) | 12793 | 11-27 | Apache-2.0 (API; README aponta MIT) | v0.83.0 | CLI de ciclo de vida de worktrees |
| [smtg-ai/claude-squad](https://github.com/smtg-ai/claude-squad) | 8876 | 11-13 | **AGPL-3.0** | v1.0.20 | Workspace git isolado por tarefa, revisar antes de aplicar |
| [generalaction/emdash](https://github.com/generalaction/emdash) | 6314 | 11-23 | Apache-2.0 | v1.2.13 | App multi-provedor |
| [dagger/container-use](https://github.com/dagger/container-use) | 4108 | 11-14 | Apache-2.0 | v0.4.2 (2025-08) | Via MCP: um contêiner e uma branch por agente |
| [raine/workmux](https://github.com/raine/workmux) | 3095 | 11-26 | MIT | — | Worktrees + tmux |
| [coder/xum](https://github.com/coder/xum) (ex-mux) | 2082 | 11-26 | **AGPL-3.0** | v0.32.5 | App de agentes paralelos |
| [awslabs/cli-agent-orchestrator](https://github.com/awslabs/cli-agent-orchestrator) | 1719 | 11-27 | Apache-2.0 | v2.5.5 | Supervisor delega em paralelo ou em sequência (tmux) |
| [kbwo/ccmanager](https://github.com/kbwo/ccmanager) | 1281 | 10-27 | MIT | v4.4.11 | Gerencia sessões de vários CLIs em worktrees |
| [johannesjo/parallel-code](https://github.com/johannesjo/parallel-code) | 1106 | 11-27 | MIT | v5.1.0 | App de agentes em paralelo |
| [manaflow-ai/manaflow](https://github.com/manaflow-ai/manaflow) | 1117 | 11-24 | MIT | v1.0.269 | Vários agentes em paralelo |
| [devflowinc/uzi](https://github.com/devflowinc/uzi) | 582 | **2025-06** | MIT | v0.0.2 | Worktrees + tmux; parado |
| [stravu/crystal](https://github.com/stravu/crystal) | 3129 | 02-26 | MIT | — | Descontinuado em 02/2026 (virou Nimbalyst) |
| [coderabbitai/git-worktree-runner](https://github.com/coderabbitai/git-worktree-runner) | 1818 | arquivado | Apache-2.0 | — | Script de worktrees |
| [Conductor](https://www.conductor.build/) | — | — | a página não informa | — | App de Mac: Claude Code, Codex e Cursor em workspaces isolados, com revisão e merge |

Datas sem ano são de 2026.

### Planejamento, divisão e coordenação

| Projeto | Estrelas | Último push | Licença | Ideia |
|---|---|---|---|---|
| [obra/superpowers](https://github.com/obra/superpowers) | 328180 | 11-26 | MIT | Plano com `Files` e `Interfaces` por tarefa (v7.0.2, já embutido no app) |
| [github/spec-kit](https://github.com/github/spec-kit) | 152181 | 11-26 | MIT | No [modelo de tarefas](https://github.com/github/spec-kit/blob/main/templates/tasks-template.md), `[P]` = arquivos diferentes e sem dependência |
| [ruvnet/ruflo](https://github.com/ruvnet/ruflo) (ex-claude-flow) | 82551 | 11-27 | MIT | Enxames; muito maior do que precisamos |
| [Fission-AI/OpenSpec](https://github.com/Fission-AI/OpenSpec) | 75889 | 11-27 | MIT | Spec-driven leve |
| [bmad-code-org/BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD) | 55837 | 11-27 | MIT | Processo por papéis |
| [wshobson/agents](https://github.com/wshobson/agents) | 42985 | 11-24 | MIT | Coleção de subagentes e plugins |
| [Yeachan-Heo/oh-my-claudecode](https://github.com/Yeachan-Heo/oh-my-claudecode) | 41097 | 11-27 | MIT | Camada multiagente sobre o Claude Code |
| [gastownhall/beads](https://github.com/gastownhall/beads) · [gastown](https://github.com/gastownhall/gastown) | 29159 · 18924 | 11-27 · 11-14 | MIT | Estado de trabalho em git, caixas de mensagem, 20-30 agentes |
| [eyaltoledano/claude-task-master](https://github.com/eyaltoledano/claude-task-master) | 28563 | 04-28 | própria ("Task Master License"; API: NOASSERTION). **Cláusulas não conferidas** | PRD em tarefas com dependências |
| [BeehiveInnovations/pal-mcp-server](https://github.com/BeehiveInnovations/pal-mcp-server) (ex-zen) | 11863 | 11-23 | Apache-2.0 | `clink`: um CLI chama o outro |
| [automazeio/ccpm](https://github.com/automazeio/ccpm) | 8475 | 11-04 | MIT | [Análise de raias](https://github.com/automazeio/ccpm/blob/main/skill/ccpm/references/execute.md): arquivos, dependências, arquivos compartilhados, "trabalhe só nos seus" |
| [Dicklesworthstone/mcp_agent_mail](https://github.com/Dicklesworthstone/mcp_agent_mail) | 2244 | 11-22 | MIT **com ressalva sobre OpenAI/Anthropic** | Reserva consultiva de arquivos; versão Python substituída pela de Rust |
| [agentsmd/agents.md](https://github.com/agentsmd/agents.md) | 25735 | 09-10 | MIT | Formato de instruções comum a vários agentes |
| [nwiizo/ccswarm](https://github.com/nwiizo/ccswarm) | 157 | 11-07 | MIT | Experimento pequeno com worktrees |
| [catlog22/Claude-Code-Workflow](https://github.com/catlog22/Claude-Code-Workflow) | 2112 | arquivado | MIT | — |

Nas buscas "claude codex orchestrator" e "claude code codex review" do `gh`, só apareceram repositórios muito pequenos (até 13 estrelas). Um exemplo é o `ecomvessel/claude-codex-crosscheck`, em que um revisa o plano arriscado do outro antes do código.

**Leitura:** nada disso vale a pena embutir. O BrandyTerm já tem threads, adaptadores, aprovações e fila. Falta uma peça pequena (divisão verificável, worktrees e integração), e vale copiar as ideias. Em AGPL, nem trechos.

### Recursos nativos

- [Agent teams do Claude Code](https://code.claude.com/docs/en/agent-teams): experimental, só Claude e, pela documentação, **não cria colegas em modo não interativo, incluindo sessões do Agent SDK**. Não serve ao app. A própria página desaconselha para tarefas sequenciais, mesmo arquivo ou muitas dependências.
- [Subagentes do Codex](https://learn.chatgpt.com/docs/agent-configuration/subagents): gastam mais tokens, e a documentação pede cuidado com várias escritas em paralelo; recomenda paralelo sobretudo para leitura, testes e triagem.
- [Worktrees no Claude Code](https://code.claude.com/docs/en/worktrees): isolam edições. A nova worktree parte da branch padrão, salvo `worktree.baseRef: "head"`, e não traz dependências nem arquivos ignorados.
- Superpowers embutido: `subagent-driven-development` diz "Never dispatch multiple implementation subagents in parallel (conflicts)". `dispatching-parallel-agents` só vale sem estado compartilhado.

## 3. Padrões e o que a evidência diz

| Padrão | Evidência | Decisão |
|---|---|---|
| Planejador separado de executores | [Cursor, scaling agents](https://cursor.com/blog/scaling-agents): coordenação plana com travas falhou. [Economia de modelos](https://cursor.com/blog/agent-swarm-model-economics): planejador forte, executores baratos | Já temos (fase de plano) |
| Dependências + worktree por executor | CAID: no Commit0-Lite 53,1% (um agente), 56,1% (pasta compartilhada), 59,1% (worktrees); no PaperBench 57,2 / 55,5 / 63,3 | Worktree obrigatória; divisão mal inferida em pasta compartilhada piora |
| Arquivos disjuntos + contrato antes | `[P]` do spec-kit, raias do ccpm, `Interfaces` do superpowers. Cognition: [ações carregam decisões implícitas](https://cognition.com/blog/dont-build-multi-agents) | Contrato commitado antes das raias |
| Conversa entre agentes | CooperBench: sem ganho significativo de sucesso. [ParallACT](https://arxiv.org/abs/2611.00314): paralelo pior que um agente, e o canal recupera pouco | Sem chat entre raias; só contrato e barreira |
| Verificador forte | [Compilador C da Anthropic](https://www.anthropic.com/engineering/building-c-compiler): 16 agentes dependeram de testes; quando todos atacavam o mesmo bug, sobrescreviam uns aos outros | Cada raia tem comando de verificação |
| Revisão cruzada | Revisor sem o histórico do autor (Cognition, boas práticas). As boas práticas avisam que revisor sempre acha algo | Um revisor, uma rodada, só correção e requisito |
| Contexto compartilhado em arquivo | [AGENTS.md no Codex](https://learn.chatgpt.com/docs/agent-configuration/agents-md): concatenado da raiz para baixo, limite padrão de 32 KiB. Anthropic: subagente precisa de objetivo, formato de saída, ferramentas e [limites claros](https://www.anthropic.com/engineering/multi-agent-research-system) | Prompt de raia completo. O repo não tem AGENTS.md nem CLAUDE.md na raiz: as regras que as duas raias precisam seguir vão no prompt |
| Regra obrigatória em código, não em prompt | Boas práticas: prompt não garante; use hook | O app confere os arquivos de cada raia |

**Roteamento por força:** não achei medição confiável de que Claude ou Codex seja melhor por tipo de tarefa. O que existe é a regra atual do coordenador (`src/main/coordinator.ts`): Claude investiga, raciocina sobre regras e revisa; Codex roda e descobre testes e faz verificação prática. Tratar como ponto de partida e medir.

## 4. Como o BrandyTerm planeja hoje

- Coordenador (`src/main/coordinator.ts`): JSON com até 3 tarefas, sem campo de dependência nem de posse de arquivos.
- `src/main/router.ts`: só thread Claude `pesado` ganha fase de plano. Codex recebe apenas nível e esforço.
- `src/main/phases.ts`: plano só leitura (Entendimento, Arquivos, Passos, Armadilhas, Como verificar; corte em 16000 caracteres), depois execução em sessão nova. **É o ponto de encaixe.**
- `src/main/thread-run.ts`: toda thread roda com `cwd: p.path`.
- `src/shared/types.ts`: `MAX_ACTIVE_THREADS = 2`.
- Fila (`src/main/apply-queue.ts`, `src/shared/apply-queue.ts`, `src/main/apply-git.ts`): um item por vez; `git apply` tudo ou nada, sem `--3way` e **sem commit**; espera não haver thread rodando em nenhum projeto; item que falha trava os de trás; não há grupo nem etapa de teste.
- Como a fila não commita, o `HEAD` pode estar atrás da pasta (hoje há 102 linhas no `git status --short`). Uma worktree criada do `HEAD` não vê essas mudanças. O `queue_apply` já aceita `base` para esse caso.
- Codex (`src/main/adapters/codex.ts`): `codex exec` com sandbox `workspace-write` na `cwd`. A memória do projeto registra que o sandbox só grava no projeto e que 28 testes dão `EPERM` (sockets Unix).

## 5. Proposta de desenho

### 5.1 Como o plano marca o que é paralelo

Só na thread Claude `pesado`. O coordenador continua criando uma tarefa. O `planPrompt` passa a permitir, depois de **Passos**, um bloco opcional:

```json brandy-lanes
{
  "reason": "por que as duas partes não dependem uma da outra",
  "contract": { "files": ["src/shared/x.ts"], "summary": "tipos e assinaturas fechados antes" },
  "lanes": [
    { "id": "A", "agent": "claude", "goal": "...", "steps": [1, 2],
      "owns": ["src/main/x.ts", "src/main/x.test.ts"], "consumes": ["contract"],
      "verify": "node --test src/main/x.test.ts", "minutes": 15 },
    { "id": "B", "agent": "codex", "goal": "...", "steps": [3, 4],
      "owns": ["src/renderer/Y.tsx", "src/renderer/y.test.ts"], "consumes": ["contract"],
      "verify": "node --test src/renderer/y.test.ts", "minutes": 12 }
  ],
  "integration": { "owns": ["src/main/index.ts"], "verify": ["npm run typecheck", "npm test"] }
}
```

Sem bloco, JSON torto ou reprovação no porteiro: execução em série, como hoje. O bloco precisa ser extraído antes do corte de 16000 caracteres.

Para planos do `writing-plans`, os mesmos campos saem dos blocos de cada tarefa: `owns` vem de `Files` (Create, Modify, Test) e `consumes` vem de `Interfaces`. Duas tarefas ficam em raias diferentes só se os arquivos forem disjuntos e uma não consumir o que a outra produz fora do contrato. Isso entra pelo prompt do app, sem editar o plugin embutido.

### 5.2 Porteiro (código do app, determinístico)

Todas as condições:

1. Exatamente 2 raias, cada uma com caminhos explícitos (sem glob) em `owns` e um `verify`.
2. Interseção de `owns` vazia, inclusive com `contract.files` e `integration.owns`.
3. Arquivos quentes (`package.json`, lockfiles, configs, `src/shared/types.ts`, índices e registros) só no contrato ou na integração.
4. Nenhuma raia consome saída da outra, só o contrato.
5. Cada raia estimada em 8 minutos ou mais, e a menor com ao menos 30% do total. Os números são um chute inicial para calibrar no passo 1, e `minutes` é estimativa do modelo.
6. Projeto git, Codex instalado e atualizado, 2 vagas livres. Sem isso, série.
7. Comandos de `verify` vêm do modelo: o app **não** os executa por conta própria fora das aprovações normais.

Disjunção de arquivos não prova independência: duas raias podem mudar um comportamento que a outra assume. Por isso a integração testa tudo.

### 5.3 Qual agente pega cada raia

| Vai para Claude | Vai para Codex |
|---|---|
| Decisão de desenho, regra de negócio, vários módulos | Trecho bem especificado pelo contrato |
| Interface (React) que depende de convenção do projeto | Testes, scripts, mudança mecânica ampla |
| Contrato, integração, núcleo (`src/main`, `preload`) | Tarefa que se verifica por um comando que roda no sandbox |

O plano sugere e o app pode trocar. Teste que usa socket Unix não fica sob responsabilidade da raia Codex. A raia Codex precisa de modelo e esforço explícitos, porque hoje o roteador só define esforço.

### 5.4 Sincronização

1. **Foto da base.** O app cria um commit com o estado atual da pasta usando índice temporário (`GIT_INDEX_FILE`, `write-tree`, `commit-tree`), sem tocar no índice nem na branch do usuário. O commit precisa de uma ref temporária para não ser coletado.
2. **Contrato.** Em uma worktree de integração criada dessa foto, o Claude escreve só os tipos, assinaturas e stubs. O app commita.
3. **Duas worktrees de raia** a partir do commit do contrato, fora da pasta do projeto (ex.: `userData`), para testes e busca não as enxergarem. `node_modules` precisa de link ou instalação (testar com o Electron).
4. **Execução em paralelo**, cada uma com prompt próprio (objetivo, contrato, seus arquivos, verificação, "precisou de outro arquivo: pare e diga"). Sem conversa entre elas.
5. **Barreira.** O app commita cada raia. Inferência: o sandbox do Codex provavelmente não grava os metadados git de uma worktree ligada, que ficam no `.git` principal, então o commit não deve depender dele. Depois confere se os arquivos mudados estão em `owns`, inclusive os não rastreados.
6. **Integração** (sessão nova do Claude na worktree de integração). Primeiro [`git merge-tree --write-tree`](https://git-scm.com/docs/git-merge-tree), que simula o merge sem tocar em worktree nem índice (saída 1 = conflito). Depois merge de A e B, passos de integração, typecheck e testes.
7. **Revisão cruzada.** Codex, só leitura e contexto limpo, revisa o diff integrado com o plano em mãos e atenção à raia do Claude. O integrador Claude, que não escreveu a raia B, revisa a parte do Codex. Uma rodada de correção; o que sobrar vai no resumo para o usuário.

**Falhas:** violação de `owns`, conflito ou raia que falhou não abrem nova rodada paralela. O integrador assume o restante em série. Pergunta de uma raia deixa a thread em espera; a outra termina. Cancelar a thread cancela as duas.

### 5.5 Como a fila integra

- **Um único `queue_apply` por thread**, da worktree de integração, com `base` = foto do passo 1. Raias nunca entram na fila; assim uma não trava a outra.
- Antes de enfileirar, rodar `git apply --check` contra a pasta atual. Se falhar porque outra thread mudou a pasta, tirar nova foto, levar o trabalho para cima dela com merge de três vias na worktree, retestar e só então enfileirar. Sem `--3way` na pasta principal, pois ele pode deixar [marcadores de conflito](https://git-scm.com/docs/git-apply).
- A checagem não elimina a corrida: a pasta ainda pode mudar antes de a fila aplicar. Aí vale o comportamento atual de falha.
- As regras de aprovação continuam (núcleo pede, o resto é automático). A fila não muda no primeiro corte.
- As worktrees só são apagadas depois de o item ficar `applied`.

### 5.6 Onde entra no código

Um cartão de thread com duas sub-raias, como a fase de plano de hoje, e não duas threads soltas. Lógica em módulos novos (`lanes.ts`, `lane-gate.ts`, `lane-git.ts`): `engine.ts` tem 366 linhas e o limite é 400. O `pump` precisa contar cada raia como uma vaga e reservar as duas de uma vez, para não travar com o limite de 2. Uso, custo, aprovações e eventos de arquivo precisam ser somados por raia.

## 6. Riscos

| Risco | Detalhe | Mitigação |
|---|---|---|
| Conflito na fila | Em 747 pares reproduzidos, conflito em 41,7% entre agentes diferentes e 19,8% no mesmo agente ([arXiv 2607.04697](https://arxiv.org/abs/2607.04697)). Outro estudo mediu 27,67% em PRs de agentes simulados ([AgenticFlict](https://arxiv.org/abs/2604.03551)). São PRs, não raias com posse de arquivos | Posse disjunta conferida pelo app, arquivos quentes fora das raias, um só item, checagem antes de enfileirar |
| Fila mais lenta | Ela espera zerar as threads em todos os projetos; duas raias, integração e revisão mantêm o app ocupado | Medir tempo na fila antes e depois |
| Conflito sem aviso do git | Merge limpo, comportamento quebrado | Contrato antes; typecheck, testes e revisão no resultado integrado |
| Custo | CAID custou de 1,7 a 4,3 vezes mais. A Anthropic mediu cerca de [15 vezes os tokens de um chat no sistema de pesquisa](https://www.anthropic.com/engineering/multi-agent-research-system) (um agente: cerca de 4) e diz que código tem menos partes paralelizáveis. Aqui o Codex consome também o limite dele | Só `pesado` aprovado no porteiro; opção por projeto, desligada por padrão; uma rodada de revisão; custo no cartão |
| Duplicação | Duas sessões relendo o mesmo código e criando o mesmo helper | Plano com `caminho:linha`, helper comum vai no contrato, revisão procura duplicata |
| Sem ganho de tempo | Contrato, integração e revisão são sequenciais. Conta ilustrativa: tempo relativo = 1 − f/2 + o (f = fração paralelizável, raias iguais; o = sobrecarga). f=0,6 e o=0,2 dá ganho de 1,11x; f=0,8 e o=0,15 dá 1,33x. Com o ≥ f/2 não há ganho | Medir antes (passo 1); cortar se a mediana não melhorar |
| Sandbox do Codex | Testes com EPERM; commit na worktree (inferência) | App commita; suíte completa na integração |
| Contradiz o superpowers | A regra contra implementadores paralelos | Aqui há worktrees separadas e porteiro, o que reduz conflito de texto, mas não decisões incompatíveis. É um desvio consciente |
| Loop de revisão | Aviso do `codex-plugin-cc` sobre loop e limite | Uma rodada fixa, sem hook que bloqueie o fim |

## 7. Três passos, em ordem

Esforço em dias de trabalho com threads; são estimativas.

1. **Marcar e medir, sem paralelizar (1 a 2 dias).** O plano emite `brandy-lanes`, o porteiro roda em modo sombra e registra aprovado ou reprovado, motivo, f estimado, tempo e custo da execução em série e arquivos realmente mudados (para saber se `owns` acertou). Critério para ir ao passo 3, depois de cerca de 20 planos `pesado`: ao menos 30% aprovados, ganho estimado mediano de 25% ou mais e poucos arquivos fora de `owns`. São limites sugeridos.
2. **Revisão cruzada (2 a 3 dias).** Depois da execução do Claude e antes do `queue_apply`, uma revisão Codex só leitura do diff, com contexto limpo e uma rodada. Opcional por projeto. Não depende do paralelismo, é onde há melhor apoio para qualidade e vira a etapa 7 depois. Em thread que edita direto na pasta, o diff precisa ser isolado das mudanças já existentes (foto da base antes de executar). Medir achados reais, ruído, tempo e custo.
3. **Duas raias em paralelo (6 a 10 dias, só se o passo 1 passar).** Foto da base, worktrees, contrato, barreira, integração, um `queue_apply` e sub-raias no cartão, como opção experimental. Comparar 10 tarefas parecidas em série e em paralelo: tempo até aplicar, custo, falhas na fila e correções posteriores. Manter só se for mais rápido sem aumentar as correções. Mexe em `src/main` e `src/shared`: usar worktree e fila.

**Atalho sem código:** pedir ao coordenador duas threads com arquivos disjuntos já roda Claude e Codex juntos, mas na mesma pasta, sem contrato, porteiro nem integração. No CAID, pasta compartilhada ficou abaixo de worktrees e, no PaperBench, abaixo de um agente só. Não recomendo como padrão para escrita; para um que implementa e outro que só lê, serve.

## 8. O que não foi verificado

- Nenhuma ferramenta foi instalada ou executada; o que fazem vem de README e páginas.
- Não testei o Codex commitando em worktree ligada, nem `node_modules` por link com o Electron.
- As cláusulas completas da licença do Task Master não foram lidas.
- Não medi quanto tempo as threads `pesado` levam hoje nem quantas seriam divisíveis.
- Os artigos do arXiv são preprints, com modelos e benchmarks diferentes dos nossos.
- Outras leituras vindas só da busca, não conferidas: [grite](https://arxiv.org/abs/2606.19616), [Codex revisando diffs do Claude](https://zackproser.com/blog/codex-reviews-claudes-diffs).
