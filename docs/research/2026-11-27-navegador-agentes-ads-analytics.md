# Pesquisa: agentes, navegador interno e Google Ads/Analytics

Data: 2026-11-27. Só pesquisa: nenhum código alterado, nada instalado. Estrelas, último push, licença e release vieram de `gh api` nesta data.
Marcas: **[doc]** fonte primária lida; **[blog]** terceiro, não verificado; **[inferência]** conclusão minha, não testada.

## Recomendação

- **Combinação, API primeiro.** Os números e o histórico vêm dos MCP oficiais do GA4 e do Google Ads. O navegador interno fica para o que a API não mostra: telas e avisos do painel, o site e o checkout, console e rede.
- **Dá para começar sem código [inferência].** O app já tem conectores MCP sob demanda (`docs/superpowers/specs/2026-11-25-mcp-connectors-design.md`): os schemas de um conector só entram no contexto quando a thread pede. Falta o teste real com esses dois servidores. Eles exigem Python/pipx e credenciais criadas por você.
- **Não trocar a ponte** por um servidor de navegador externo. Melhorar a atual sobre `webContents.debugger`.

## 1. Comparativo

| Opção | Estrelas / push / licença | O que o modelo lê (tokens) | Console / rede | Chromium do Electron | Mac/Win |
|---|---|---|---|---|---|
| Ponte atual `browser_*` | do app | texto (padrão 20 mil caracteres) ou lista plana de clicáveis; JPEG | sim / sem headers e corpos | nativa, sem porta | sim (teste no Windows não conferido) |
| [Playwright MCP](https://github.com/microsoft/playwright-mcp) | 40,2k / 11-18 / Apache-2.0 | árvore de acessibilidade, completa por padrão ou desligada; `depth`, `browser_find` | sim / com detalhe de requisição | `--cdp-endpoint`, exige porta | sim |
| [Playwright CLI](https://github.com/microsoft/playwright-cli) | 15,5k / 11-24 / Apache-2.0 | snapshot sob demanda, `find`, `--depth`; sem schemas MCP | sim / headers e corpos | `attach --cdp` | sim (Node 20+) |
| [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp) | 59,6k / 11-27 / Apache-2.0 | snapshot; `--slim` só navega, avalia JS e fotografa | o mais forte, com performance | `--browserUrl`/`--wsEndpoint`; suporte oficial só a Chrome | sim |
| [agent-browser](https://github.com/vercel-labs/agent-browser) | 54,3k / 11-27 / Apache-2.0 | `snapshot -i` (só interativos), teto de saída | sim | `--cdp`; cita apps Electron | sim (binários) |
| [browser-use](https://github.com/browser-use/browser-use) 1.0 | 122k / 11-27 / MIT | agente próprio que escreve Python sobre CDP | via CDP | CDP; o padrão do README é navegador na nuvem | Python 3.11+; Windows não conferido |
| [Stagehand](https://github.com/browserbase/stagehand) | 26,2k / 11-26 / MIT | `act`/`observe` usam um LLM à parte (gasto extra) | não conferido | v4 roda como extensão no navegador; encaixe duvidoso [inferência] | não conferido |
| [Browserbase MCP](https://github.com/browserbase/mcp-server-browserbase) | 3,4k / **arquivado** / Apache-2.0 | nuvem | n/a | não: o login iria para terceiro | n/a |
| [playwriter](https://github.com/remorses/playwriter) / [mcp-chrome](https://github.com/hangwin/mcp-chrome) / [Browser MCP](https://github.com/BrowserMCP/mcp) | 4,1k MIT / 12,6k MIT (parado desde 01) / 7,4k Apache-2.0 | controlam o Chrome do usuário (pelos nomes e descrições; não avaliados a fundo) | n/a | não é o alvo | n/a |
| [GA MCP oficial](https://github.com/googleanalytics/google-analytics-mcp) | 3,9k / 11-24 / Apache-2.0 | linhas de relatório | n/a | n/a | Python 3.10+ |
| [Google Ads MCP oficial](https://github.com/googleads/google-ads-mcp) | 1,2k / 11-17 / Apache-2.0 | resultado de consulta GAQL | n/a | n/a | Python 3.11+ |

Também vistos: [lightpanda](https://github.com/lightpanda-io/browser) (42,7k, AGPL-3.0; é outro navegador, não serve ao login no app), [google/mcp](https://github.com/google/mcp) (4,7k, Apache-2.0) e [cohnen/mcp-google-ads](https://github.com/cohnen/mcp-google-ads) (727, MIT, parado desde 2025-10; dispensável com o oficial).

### Tokens e velocidade

- Não achei benchmark independente e controlado. Os números publicados divergem: [um blog](https://morphllm.com/playwright-mcp) cita ~114 mil por tarefa no MCP contra 27 mil no CLI; [a Checkly](https://www.checklyhq.com/blog/mcp-vs-cli-token-efficiency/) mediu quase empate [blog]. A Microsoft [recomenda CLI para agentes de código](https://github.com/microsoft/playwright-cli#playwright-cli-vs-playwright-mcp) pelo custo de schemas e árvores [doc].
- Imagem no Claude: blocos de 28×28 px ([doc](https://platform.claude.com/docs/en/build-with-claude/vision)). 1280×800 ≈ 1.334 tokens. Uma página inteira de 1280×8000 é reduzida e custa parecido, mas fica ilegível [inferência].
- Ponte: 20 mil caracteres ≈ 5–6 mil tokens; no teto de 90 mil, ≈ 22–28 mil [inferência]. Os 13 schemas são ≈ 1,5 mil tokens (arquivo de 5,9 KB) e entram desde o 1º turno (`alwaysLoad`).
- Conectores: cada resultado é cortado só em 100 mil caracteres (`MAX_RESULT` em `gateway-protocol.ts`), ≈ 25 mil tokens ou mais [inferência]. Por isso as consultas precisam agregar e limitar linhas. Imagens vindas de conectores hoje chegam só como marcador.
- Velocidade não foi medida. Por desenho, uma consulta à API substitui várias navegações, esperas e leituras [inferência].

## 2. APIs oficiais

**Google Analytics** ([guia](https://developers.google.com/analytics/devguides/MCP), [README](https://github.com/googleanalytics/google-analytics-mcp)) [doc]
- Local (pipx/uvx). Exige projeto Google Cloud com Admin API e Data API, ADC com escopo `analytics.readonly` (o gcloud pede também `cloud-platform`) e papel Viewer na propriedade.
- Ferramentas: relatórios, funil, conversões, tempo real, anotações, eventos-chave, vínculos com Ads. O README tem escrita atrás de `--allow-write` (o guia ainda diz só leitura): não ligar.
- [Cota padrão](https://developers.google.com/analytics/devguides/reporting/data/v1/quotas): 200 mil tokens de cota por dia e 40 mil por hora, por propriedade (não são tokens de LLM).

**Google Ads** ([guia do MCP](https://developers.google.com/google-ads/api/docs/developer-toolkit/mcp-server)) [doc]
- **Developer token não é mais exigido** (encerrado em 2026-09-09) e **MCC não é necessária** para uso básico ([doc](https://developers.google.com/google-ads/api/docs/api-policy/developer-token)). O nível de acesso é do projeto Cloud. Conta administrada por MCC usa `login_customer_id`.
- [Níveis](https://developers.google.com/google-ads/api/docs/api-policy/access-levels): Test só vê contas de teste; para a conta real é preciso pedir **Explorer** (2.880 operações/dia, revisão automática na maioria dos casos) ou Basic (15 mil, com verificação de marca).
- OAuth escopo `adwords`; stdio com ADC ou HTTP em container/Cloud Run.
- **Não é só leitura:** há criação de assets, envio de vídeo e gestão de labels, em duas etapas (propor e confirmar). Desligar os namespaces `assets` e `labels` em `tools_config.yaml`.
- O escopo `adwords` em si permite escrita [inferência]: a restrição precisa estar no servidor e na aprovação.

**OAuth:** app externo em status Testing recebe [refresh token de 7 dias](https://developers.google.com/identity/protocols/oauth2). Para uso pessoal, a verificação [pode ser dispensada](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification) (tela de app não verificado, limite de usuários). Fazer o login no navegador do sistema.

**Consultas para "vendas despencaram":** GA: série diária por canal, origem, dispositivo e página de entrada; funil de compra; eventos-chave; anotações. Ads: custo, cliques, conversões e [parcela de impressões](https://developers.google.com/google-ads/api/fields/v22/campaign) por dia e campanha, `primary_status`, ações de conversão e [change_event](https://developers.google.com/google-ads/api/docs/change-event) (**só 30 dias**, `LIMIT` até 10 mil). Checkout e servidor ficam fora dessas APIs (site no navegador, logs no conector Railway).

## 3. Lacunas da ponte

Base: `src/main/connectors/browser-tools.ts`, `src/main/browser/agent*.ts`, `debugger-hub.ts`, `guards.ts`.

| Lacuna | Efeito em Ads/Analytics | Prioridade |
|---|---|---|
| Todas as `browser_*` são autoaprovadas (`claude-sdk.ts`, `codex.ts`); sem modo leitura nem limite de domínios | uma injeção pode clicar em conta logada | alta |
| Sem "esperar o usuário logar"; `browser_wait` vai até 120 s | a thread precisa encerrar com PERGUNTA e retomar (funciona, a sessão fica) | alta |
| Leitura sem hierarquia, tabelas, busca ou diff | caro e impreciso em painéis densos | alta |
| Só o frame principal (shadow DOM aberto entra; iframes não) | partes de painéis e checkouts ficam invisíveis | alta |
| Rede sem corpo de resposta | não explica erro de API no checkout (liberar só sob pedido e com redação) | média |
| Console/rede só registram após o primeiro uso da aba por uma thread (200 itens) | perde erros anteriores; recarregar a página | média |
| Sem select, hover, drag, upload, diálogos, formulário em lote | filtros e seletores de data travam | média |
| Espera pós-ação de 400 ms + load, sem rede ociosa | leituras prematuras em SPA | média |
| Sem download (não achei `will-download` em `src/main`) | não exporta CSV de forma controlada | baixa |

O que já é bom: nenhuma porta aberta, cliques e teclas via CDP, mesma sessão que o usuário vê, valores de senha não saem da página, rede sem cookies, página marcada como não confiável. No Claude, o Code Mode pode agrupar chamadas quando está ligado [inferência: não testei com a ponte].

## Plugar ferramentas externas no Electron

- `webContents.debugger` é um [transporte CDP no processo principal](https://www.electronjs.org/docs/latest/api/debugger), sem porta; solta quando o DevTools abre no mesmo alvo.
- Playwright MCP/CLI, Chrome DevTools MCP e agent-browser precisam de endpoint CDP: [`--remote-debugging-port`](https://www.electronjs.org/docs/latest/api/command-line-switches). **Não recomendo.** A porta exporia a processos locais os alvos do app, inclusive os cookies e, provavelmente, a interface do BrandyTerm com acesso a IPC e terminais [inferência]. O Chrome [restringiu essa flag por roubo de cookies](https://developer.chrome.com/blog/remote-debugging-port). Não testei o anexo a `WebContentsView`.
- Aproveitar as ideias, não o processo: refs e snapshot compacto, `find`, teto de saída, [allowlist, confirmação e delimitadores](https://agent-browser.dev/security).

## Riscos

- **Login Google no app pode ser bloqueado.** O Google diz que pode [recusar navegadores embutidos ou controlados por automação](https://support.google.com/accounts/answer/7675428). Trocar o user agent não garante nada. Só um teste no app, no Mac e no Windows, resolve. É o maior risco do cenário por navegador; o caminho por API não depende dele.
- **Prompt injection:** a Anthropic diz que [nenhum agente de navegador é imune](https://www.anthropic.com/research/prompt-injection-defenses) (1,4% de sucesso do ataque no melhor caso publicado ali, Opus 4.5 com defesas daquele produto; não vale como número para o BrandyTerm). Textos de anúncio, termos de busca e nomes de campanha vindos pela API também são dados não confiáveis [inferência]. A thread junta dado privado, conteúdo externo e rede.
- **Electron desatualizado:** instalado 33.4.11; o 33 [saiu de suporte em 2025-04-28](https://releases.electronjs.org/schedule) e já existe o 45. Um Chromium sem correções abre páginas na sessão logada.
- **Privacidade:** dados das contas vão para o provedor do modelo. O Chrome DevTools MCP [coleta estatísticas por padrão](https://github.com/ChromeDevTools/chrome-devtools-mcp#usage-statistics); o MCP do Ads envia telemetria de uso ao Google.

## Estimativa por investigação (ordem de grandeza, [inferência], não medida)

| Caminho | Tokens de resultados de ferramentas | Observação |
|---|---|---|
| API/MCP, 8–15 consultas agregadas | 15–50 mil, mais schemas e metadados | depende de agregar, filtrar e usar `LIMIT` |
| Navegador atual, 25–50 passos | 100–300 mil ou mais | painéis densos, releituras; o histórico acumulado é reenviado a cada turno |
| Híbrido (API + 3–8 telas) | 30–90 mil | recomendado |

## 4. Próximos passos (não executados)

1. **Testar o login Google** no navegador interno (Mac e Windows), abrindo Analytics e Ads.
2. **Criar o acesso:** projeto Cloud, APIs, cliente OAuth, ADC com os dois escopos; pedir Explorer no Ads.
3. **Instalar os dois MCP como conectores** pelo painel, com versão fixa, sem `--allow-write` e sem `assets`/`labels`. Liberar "sempre" só as ferramentas de leitura. Medir tamanho das respostas.
4. **Roteiro "queda de vendas"** (skill): consultas agregadas, comparação de períodos, depois navegador e Railway. Testar no caso Moodverse e medir tokens.
5. **Segurança da ponte:** modo leitura/observação, allowlist de domínios por tarefa, aprovação para clicar e digitar em contas logadas.
6. **Atualizar o Electron** para uma versão suportada (pode subir de prioridade antes do passo 1).
7. **`browser_wait_user`:** cartão "Faça login e clique em Continuar", espera bloqueante abaixo do timeout de 960 s, sem gastar tokens enquanto espera.
8. **Leitura econômica:** snapshot compacto com hierarquia e tabelas, `find`, diff após ação, iframes.
9. **Completar ações e depuração:** select, hover, diálogos, rede ociosa, corpo de resposta sob aprovação com redação.

## Não verificado

Login Google no app; MCPs oficiais rodando pelo painel de conectores; relatos de `AUTHORIZATION_ERROR` em projetos recém-aprovados no Ads; anexo de ferramentas externas a `WebContentsView`; tempos e tokens reais.
