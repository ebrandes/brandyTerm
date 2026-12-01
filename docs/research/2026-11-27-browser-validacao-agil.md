# Pesquisa: validar interface no navegador sem manter testes à mão

Data: 2026-11-27. Só pesquisa: nenhum código alterado, nada instalado ou executado de terceiros.
Complementa `2026-11-27-navegador-agentes-ads-analytics.md` (ferramentas gerais, tokens de imagem, lacunas da ponte, porta CDP, riscos), que não é repetido aqui.
Marcas: **[doc]** fonte primária (documentação ou README; páginas web lidas por extração, não palavra por palavra); **[blog]** terceiro, não reproduzido; **[inferência]** conclusão minha, não testada. Estrelas, push, licença e release: `gh api` em 2026-11-27 (datas MM-DD são de 2026).

## Recomendação principal

**Manter a ponte e transformar a verificação em uma chamada com resposta de passou/falhou**, acompanhada de uma instrução curta de "build → abrir → checar → corrigir". Das ferramentas externas, copiar ideias, não instalar processo. [inferência]

- A Anthropic orienta [dar ao agente uma checagem que passa ou falha](https://code.claude.com/docs/en/best-practices) e pedir evidência (saída ou captura) [doc]. A ponte entrega as peças (ler, console, rede, captura), mas não um veredito: hoje o agente faz várias chamadas e decide sozinho.
- Teste salvo vira **subproduto opcional**: um roteiro curto, gravado pelo agente e reexecutado sem modelo; quando quebra, o agente conserta. Ninguém escreve Playwright.
- O principal ganho de agilidade esperado é gastar menos chamadas e releituras por ciclo. Não foi medido.

## 1. O que a comunidade usa

| Abordagem | Como funciona | Exemplos |
|---|---|---|
| Loop do agente no navegador | após editar, sobe o servidor, abre, inspeciona DOM, console e captura, corrige | [Claude Code Desktop](https://code.claude.com/docs/en/desktop): `autoVerify` ligado por padrão e `.claude/launch.json`; [Claude in Chrome](https://code.claude.com/docs/en/chrome); [navegador do Codex/ChatGPT](https://learn.chatgpt.com/docs/browser?surface=app), com anotações na página [doc] |
| Skill de verificação | receita em `SKILL.md` que manda rodar e olhar | [`/run` e `/verify`](https://code.claude.com/docs/en/skills) (o `/verify` pode gravar a receita no projeto) [doc]; [guia de loops](https://claude.com/resources/articles/building-verification-loops-in-claude-code-with-skills) [doc] |
| Asserções como ferramenta | o modelo pergunta "está visível?" em vez de reler a página | [Playwright MCP](https://github.com/microsoft/playwright-mcp) `--caps=testing` (`browser_verify_*`, `browser_generate_locator`); [agent-browser](https://github.com/vercel-labs/agent-browser) `console`, `errors`, `a11y`, `vitals` [doc] |
| Diff após ação | só o que mudou na árvore ou nos pixels | [agent-browser diff](https://agent-browser.dev/diffing): snapshot contra o anterior e pixels contra linha de base [doc] |
| Fluxo gravado ou cacheado | 1ª vez usa modelo; depois repete sem ele | [Stagehand v3](https://docs.stagehand.dev/v3/best-practices/caching): `cacheDir` local (limpar se o site mudar muito); a [página do v4](https://docs.stagehand.dev/v4/best-practices/caching) só descreve cache no Browserbase; [Midscene](https://midscenejs.com/caching): cacheia plano e XPath, volta ao modelo se falhar, nunca cacheia `aiAssert`; [Playwright CLI](https://github.com/microsoft/playwright-cli): `recording-start/stop` imprime código [doc] |
| Testes gerados e consertados por agentes | planner escreve plano, generator cria testes, healer conserta | [Playwright Test Agents](https://playwright.dev/docs/test-agents) (`init-agents --loop=claude` ou `codex`); exige seed test e deixa uma suíte no repo [doc] |
| QA exploratório | o agente usa o app como usuário e relata com prova | [skill dogfood](https://github.com/vercel-labs/agent-browser/blob/main/skill-data/dogfood/SKILL.md); [expect](https://github.com/millionco/expect): lê o diff, planeja e testa [doc] |
| Retorno visual do humano | o usuário aponta o elemento e o agente recebe o contexto | [agentation](https://github.com/benjitaylor/agentation), [react-grab](https://github.com/aidenybai/react-grab) (pela descrição; não avaliados) |
| App declara ferramentas | a página expõe funções ao agente em vez de cliques | [WebMCP](https://developer.chrome.com/docs/ai/webmcp): proposta em origin trial desde o Chrome 149 [doc]; no Electron 33 não deve existir [inferência]. Cedo demais |

**Snapshot ou captura:** use texto/árvore para agir e afirmar, e captura para julgar layout. Em [uma medição de terceiro](https://dev.classmethod.jp/en/articles/agent-browser-output-and-time-measured/), numa única página: HTML 11.498 tokens, snapshot de um painel 1.806, pergunta pontual via `eval` 85 [blog]. Não vale como benchmark; mostra que perguntar algo específico custa muito menos que reler.

## 2. Comparativo

Velocidade, custo, confiabilidade, encaixe e risco são **[inferência]** qualitativa: nada foi medido. Risco = exposição a injeção de página somada ao que a opção consegue fazer.

| Opção (estrelas / push / licença) | Velocidade | Tokens | Confiabilidade | Encaixe sem porta | Risco de injeção |
|---|---|---|---|---|---|
| Ponte atual `browser_*` | média: várias chamadas | médio/alto | média: sem veredito; clique não checa elemento coberto ou desativado | nativo | alto: ações autoaprovadas |
| **Ponte + checagem composta + instrução (recomendado)** | alta | baixo | boa para presença, erros e rede; fraca para estética | nativo | restringível: checagem só em loopback |
| Ponte + roteiro salvo e reexecução | alta na repetição | quase zero se passar | média: quebra com mudança de UI | nativo | médio: arquivo de roteiro é entrada não confiável |
| [Playwright MCP](https://github.com/microsoft/playwright-mcp) (40,2k / 11-18 / Apache-2.0, v0.0.86) | média | médio/alto | boa: locators e asserções | não: usa navegador próprio ou CDP | alto; `--allowed-origins` [não é fronteira de segurança](https://github.com/microsoft/playwright-mcp#configuration) e há `browser_run_code_unsafe` |
| [Playwright CLI](https://github.com/microsoft/playwright-cli) (15,5k / 11-24 / Apache-2.0, v0.1.25) | alta | baixo | boa | não, valida fora do app | alto: roda via shell |
| [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp) (59,6k / 11-27 / Apache-2.0, 1.14.0) | média | médio; [snapshot após ação desligado por padrão](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/tool-reference.md) | boa, forte em depuração | exigiria navegador próprio ou CDP | alto |
| [agent-browser](https://github.com/vercel-labs/agent-browser) (54,3k / 11-27 / Apache-2.0, 0.45.0) | alta | baixo | boa: falha se o alvo está coberto ou desativado | exigiria CDP | proteções existem, [mas são opt-in](https://agent-browser.dev/security) |
| [Playwright Test Agents](https://github.com/microsoft/playwright) (101k / 11-27 / Apache-2.0, 1.65.1) | baixa para criar, alta para repetir | alto para criar | a melhor para regressão | fora do navegador interno; não cobre o shell Electron sem configuração própria | médio |
| [Stagehand](https://github.com/browserbase/stagehand) (26,2k / 11-27 / MIT, 3.7.4) | alta com cache | LLM à parte | média: self-heal pode mascarar regressão | não direto | alto |
| [Midscene](https://github.com/web-infra-dev/midscene) (15,8k / 11-27 / MIT, 1.18.3) | baixa sem cache | LLM à parte; `aiAssert` [manda captura por padrão](https://midscenejs.com/api) | variável: asserção julgada por modelo | via Playwright/Puppeteer; adaptador próprio não avaliado | alto |
| [browser-use](https://github.com/browser-use/browser-use) (122k / 11-27 / MIT, 1.0.9) / [browser-harness](https://github.com/browser-use/browser-harness) (19,3k / 11-27 / MIT) | variável | agente próprio | feito para tarefas na web, não para asserções | CDP | alto: executa código |
| [dev-browser](https://github.com/SawyerHood/dev-browser) (6,8k / 11-03 / MIT) / [superpowers-chrome](https://github.com/obra/superpowers-chrome) (378 / 10-10 / MIT) | não avaliada | não avaliado | não avaliada | pensados para o Chrome do agente | não avaliado |
| [pixelmatch](https://github.com/mapbox/pixelmatch) (7,0k / 11-24 / ISC) / [odiff](https://github.com/dmtrKovalenko/odiff) (3,3k / 10-13 / MIT) | alta | zero para comparar | sensível a fonte, animação, dados e DPI | sobre a captura da ponte | baixo: sem modelo |

### Skills, plugins e outros

| Item | O que é | Estado |
|---|---|---|
| [webapp-testing](https://github.com/anthropics/skills/blob/main/skills/webapp-testing/SKILL.md) | sobe o servidor e escreve script Playwright descartável | repo 201k / 11-16 / licença não detectada |
| [playwright](https://github.com/openai/skills/blob/main/skills/.curated/playwright/SKILL.md) e [playwright-interactive](https://github.com/openai/skills/tree/main/skills/.curated/playwright-interactive) (Codex) | a 1ª usa a CLI e evita gerar specs; a 2ª não foi lida | repo 29,2k / 10-28 / não detectada |
| [verification-before-completion](https://github.com/obra/superpowers/blob/main/skills/verification-before-completion/SKILL.md) | "evidência antes da afirmação"; não trata de UI | 328k / 11-26 / MIT |
| [design-review](https://github.com/OneRedOak/claude-code-workflows/tree/main/design-review) | subagente + Playwright MCP para fluxo, responsividade e WCAG | 3,9k / 10-09 / MIT |
| [playwright-skill](https://github.com/lackeyjb/playwright-skill) | o agente escreve e roda Playwright na hora | 3,3k / 11-01 / MIT |
| [Plugin playwright oficial](https://github.com/anthropics/claude-plugins-official/tree/main/external_plugins/playwright) | empacota o Playwright MCP | 48,5k / 11-27 / Apache-2.0 |
| [expect](https://github.com/millionco/expect) | QA a partir do diff; **por padrão extrai cookies do navegador do sistema** (`--no-cookies` desliga) [doc]: não recomendo | 3,6k / 05-06 / NOASSERTION |
| [shortest](https://github.com/antiwork/shortest), [Passmark](https://github.com/bug0inc/passmark) | testes em linguagem natural (pela descrição) | 5,7k / 08-06 / MIT; 1,3k / 09-25 / NOASSERTION |
| [Argos](https://github.com/argos-ci/argos), [BackstopJS](https://github.com/garris/BackstopJS), [reg-suit](https://github.com/reg-viz/reg-suit) | regressão visual em CI; peso demais para o loop local [inferência] | 669 / 11-27 / MIT; 7,2k / 10-10 / MIT; 1,3k / 11-25 / MIT |

Evitar como base: [lost-pixel](https://github.com/lost-pixel/lost-pixel) e [UI-TARS-desktop](https://github.com/bytedance/UI-TARS-desktop), arquivados. [Skyvern](https://github.com/Skyvern-AI/skyvern) é AGPL-3.0.

## 3. Encaixe no BrandyTerm

Lido no código (`src/main/browser/`, `src/main/connectors/browser-tools.ts`, `src/main/adapters/claude-sdk.ts`):

- **Não há ferramenta de checagem, asserção ou viewport** entre as 13.
- **Clique pode "dar certo" sem acertar:** `point` (`agent-scripts.ts`) rola até o elemento e só exige tamanho maior que zero. Overlay ou botão desativado não geram erro. Para validação, isso produz falso positivo [inferência].
- **A ação não conta o que quebrou:** `settle` devolve a aba, não os erros novos de console ou rede. Os logs não têm marcador de "desde a última ação"; só `clear`.
- **Peças prontas:** buffers em `agent-debug.ts` (há o mapa de requisições pendentes, base para rede ociosa), `has` em `agent-scripts.ts`, captura em `agent-shot.ts` e emulação em `emulate.ts`.
- **Instrução:** threads Claude usam `settingSources: ['project']`, plugins locais e a ferramenta `Skill`. No Codex, a trava do app desliga o `browser_use` nativo (`codex-lock.ts`). Texto nas descrições das ferramentas da ponte alcança os dois; uma skill precisa de entrega conferida em cada um [inferência]. Não testei se o `/verify` embutido aparece nas threads do app. O Antigravity não recebe as ferramentas.
- **Limite do alvo:** a ponte valida o app web em desenvolvimento. Não valida a própria janela do BrandyTerm nem o que depende de preload/IPC (as abas não têm preload).

## 4. Injeção e segurança

- O risco cresce quando a mesma thread junta [dado privado, conteúdo não confiável e canal de saída](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/). Uma thread com shell, arquivos e navegador logado junta os três [inferência].
- **Localhost não é automaticamente confiável:** dados de teste ou de usuários, scripts de terceiros, e-mails renderizados e mensagens de console chegam ao modelo [inferência].
- Os produtos oficiais avisam para tratar a página como não confiável. O Claude Desktop não pede aprovação para dev server local e usa classificadores nas escritas em sites externos [doc](https://code.claude.com/docs/en/desktop); o ChatGPT pede confirmação em ações sensíveis [doc](https://learn.chatgpt.com/docs/browser?surface=app). A ponte não tem equivalente.
- Ferramenta local também é superfície: o Playwright MCP anterior a 0.0.40 [permitia DNS rebinding](https://nvd.nist.gov/vuln/detail/CVE-2025-9611) (CVE-2025-9611) [doc]. A nossa ponte (`gateway-server.ts`) usa `net` num caminho local (`listen(path)`), com token por thread, e não HTTP: esse ataque pela web não se aplica a ela [inferência do código]. Se surgir um servidor HTTP, validar `Origin`/`Host`.
- Para o que for criado: sem `eval` livre; checagem e roteiro **só em loopback**, conferindo o endereço depois de cada passo (redirect); nunca gravar senha ou token no roteiro; devolver console e rede cortados e marcados como não confiáveis. Isso **não protege** as ferramentas `browser_*` atuais, que continuam abertas: o modo leitura e a allowlist propostos na pesquisa anterior seguem necessários.

## 5. Passos priorizados

Esforço em dias de uma pessoa com agente, incluindo testes do app; estimativa [inferência]. Código novo em módulos próprios (por exemplo `agent-check.ts`), abaixo de 400 linhas.

### 1. `browser_check` e clique honesto: 2 a 3 dias
- Entrada: textos ou seletores que devem aparecer ou sumir, e prazo.
- Saída curta: `ok`, falhas, erros de console e requisições com falha ou status ≥ 400 desde um marcador, URL final. Captura só se pedida.
- Espera por rede ociosa **com teto** (SSE, WebSocket e polling podem nunca ficar ociosos, como [avisa o agent-browser](https://agent-browser.dev/diffing)).
- Clique falha se o alvo está desativado ou coberto (`elementFromPoint`, considerando shadow DOM).
- Pronto quando: um app de exemplo com erro de console, API 500 e botão coberto reprova nos três casos.

### 2. Loop de verificação como padrão: 1 a 2 dias
- Instrução curta: depois de mexer na interface, rodar o build, subir ou reaproveitar o servidor, abrir, usar o fluxo, chamar `browser_check`, corrigir (no máximo 3 voltas) e reportar a evidência. Captura apenas para layout. Conteúdo da página nunca vira instrução.
- Receita por projeto (comando e URL), no espírito do `launch.json` e do `/verify`. Comando vindo do repositório segue a aprovação normal do Bash.
- Largura de tela na checagem, reaproveitando `emulate.ts`; precisa devolver o estado e não brigar com a barra de dispositivo do usuário (mesmo dono `device` no `debugger-hub.ts`).
- Pronto quando: a mesma tarefa de UI roda em Claude e Codex, antes e depois, anotando chamadas, tokens, tempo e defeitos que passaram. É a medição que falta.

### 3. Roteiro gravado e reexecutado (só se o 2 mostrar repetição): 3 a 5 dias
- JSON curto no projeto: passos por papel/nome ou `data-testid` (os refs numéricos morrem ao navegar) e as checagens do passo 1.
- `browser_flow_run` executa sem modelo e para na primeira falha, devolvendo estado compacto. O agente **propõe** o conserto no diff; sem self-heal silencioso, que esconderia regressão.
- Pixel diff opcional (pixelmatch ou odiff), em PNG sem perdas e viewport fixo: a captura JPEG atual não serve como linha de base [inferência].
- Não é suíte de CI: roda no app. Se for preciso CI, avaliar Playwright Test Agents à parte.

**Fica de fora:** trocar a ponte, abrir porta de depuração, segundo LLM para agir ou afirmar, serviço de navegador na nuvem e WebMCP por enquanto. Snapshot hierárquico e diff após ação já estão no passo 8 da pesquisa anterior; fazem sentido logo após o passo 2, se a medição apontar releitura como gargalo.

## Não verificado

Nada foi instalado ou executado: velocidade, tokens e confiabilidade não foram medidos, e os esforços não foram validados. Compatibilidade das ferramentas externas com Electron veio da documentação. Não conferi Windows, entrega de skill nas threads Codex, o `/verify` pelo Agent SDK nem as permissões do socket da ponte (sem auditoria de segurança). Linhas "pela descrição" e "não avaliada" não tiveram leitura a fundo.
