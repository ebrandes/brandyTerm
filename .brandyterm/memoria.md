# Memória do projeto

## Projeto
- BrandyTerm (Electron + React/TS), 0.1.0, sem Releases. Só main; memoria.md versionado e público. ~2267 testes.
- Verificar: typecheck, build, npm test, scripts archive/compact/project-status/project-actions-check, proc-stop-check, codex-listen-check. engine-e2e/ask-e2e/restart-check quebram fora do Electron; adapter/process-smoke saem 0 mesmo falhando.
- Windows: 50 falhas antigas no npm test (34 EPERM de symlink); comparar com a main.
- Limite 400 linhas: engine.ts ~397 (extrair synthesis.ts), types.ts ~380.
- Dev: `electron-vite dev -w`; mudar o main exige reiniciar. Só a barra do topo (38px) arrasta.
- TE: hook.py só após `npm run plugins`. Codex ≥0.171.0: TE/RTK por execução (`-c hooks.state`), sem tocar ~/.codex. Sandbox do Codex só grava no projeto; worktrees/pré-push vão para thread Claude. Code Mode e `conciseOutput` só Claude.
- `Project.allowAll` fica no estado dos projetos (export não libera outra máquina).
- Olheiro: sonda a cada 30 s após 2 min de silêncio; loop = 6 resultados iguais (18 com trabalho). Log ~/Library/Logs/brandyterm/runs.log.
- Perf: `npm run perf -- --label X`, `perf:compare -- A B`. Roda escondido (sem janela/foco/Dock; `--show` mostra); capturas com `BRANDY_HIDDEN=1` + pasta de dados de teste; no macOS usa cópia local do Electron. Base antiga (com janela, 2026-11-27: abrir 578 ms, 600 msgs 126 ms, 30 threads 5,45% CPU) não se compara com tempos escondidos.
- Perguntas de threads vão ao chat principal e a resposta volta à thread; incompleta volta uma vez, depois o app completa e avisa.
- Contas: só Claude tem 2ª conta no app (token criptografado); Codex/Antigravity usam o CLI.
- Limites de contexto: threads 160k, coordenador e chat geral 120k.
- Selo 'Atualização' compara HEAD local com origin/main; a fila não move o HEAD. Contorno: `git reset --mixed origin/main`.
- Remoto: porta 47321, bind 0.0.0.0, mDNS _brandyterm._tcp, só IPs privados; estado em local-state.json e remote-trust.json; log %APPDATA%\brandyterm\logs\remote.log. Par é discado no IP de onde se conecta.

## Decisões
- UI limpa. 'Permitindo tudo' sempre visível (segurança). Spinner = executando; âmbar = aguarda você.
- Retenção: 10 finalizadas + 'Mostrar mais'; >7 dias ou >50/projeto vão ao arquivo morto, sem apagar.
- Repo público: README EN + pt-BR, dados fictícios. Push só com aprovação. 'Subir para produção' = commit + push origin/main.
- Coordenador é o centro; threads só trabalham. Limite 300k tokens (custo); até 3 threads paralelas.
- Perguntas: `PERGUNTA:`, recomendada primeiro, com contexto; várias viram stepper.
- Threads não reiniciam/matam o app: usar worktree.
- Fila de apply é a única via para a main: um patch por vez; patches excluem memoria.md (quebra o git apply).
- Parar processos exige confirmação. Hooks e config global intocados.
- Permitir tudo ligado por padrão; fila, bloqueio do Vivo e proteção do app seguem valendo.
- Antigravity: só leitura, sem anexos/hooks/MCP, sem ~/notas/Vivo.
- Sem Rust/Tauri, sem multiagente por arquivo, sem RAG (custo > ganho).
- Chat geral só com pesquisa na web (Claude e Codex; Antigravity sem nada), nunca arquivos ou comandos; criar/clonar exige confirmação.
- Performance é prioridade: medir antes e depois. Olheiro só avisa com indício real (usuário renderiza vídeos).
- Remoto bilateral: um código vale nos dois sentidos; celular só controla. Por segurança, computador removido só volta com novo pareamento (chave exigida). Windows não aparece na lista do Mac: parear a partir do Windows.
- Testes e capturas rodam sem mostrar janela (não atrapalhar o usuário).
- Cartões de decisão: 'Decisão pendente' + pergunta no topo, depois o que será aplicado e efeito de cada botão; objetivo e atividade em português no fim; campos vazios somem; passo sem tradução mostra 'Trabalhando…'. Registros técnicos seguem com comandos.
- Chat só rola sozinho se o usuário está no fim; senão 'Ir para o fim'/'Novidades abaixo'.
- Cada projeto tem ícone e cor fixos (24×8, determinísticos pelo id/nome, sem estado salvo; podem repetir). Contas Claude: rodapé recolhível, uma linha por conta, detalhes no tooltip.
- Painel Acesso remoto: cabeçalho com estado e chave liga/desliga, um botão 'Parear', explicação no '?', listas com contagem e um item por linha, detalhes no tooltip.

## Mapa
- Fila: shared/apply-queue.ts, main/apply-*.ts, ApplyQueuePanel.tsx. Mensagens: main/*-queue.ts.
- Processos: Overview*.tsx, ProcessPanel.tsx, main/proc-*.ts. Arquivo morto: main/archive(-ipc).ts.
- Perguntas: thread-report*.ts, shared/ask-*.ts, AskStepper.tsx. Config: settings-*.ts.
- main/adapters/, remote/ (mutual-peer, host-pairing, hosts, mdns, browse, address-search, server, client-ipc).
- Contas: main/account-*.ts, AccountLogin.tsx, AccountsPanel.tsx, AccountTip.tsx, accounts.css, account-view.ts. Clique no projeto: App.tsx, useThreadActions.ts.
- Modo escondido: src/main/hidden.ts; perf em scripts/perf/.
- Markdown das respostas: components/markdown.css, Rich.tsx, rich-base.tsx.
- Rolagem: follow-scroll.ts, useFollowScroll.ts, conversation-news.ts, ChatScroll.tsx, chat-scroll.css.
- Ícone/cor: project-look.ts, ProjectIcon.tsx, themes/project-colors.css.
- Painel Acesso remoto (interface): components/RemotePanel.tsx, RemotePairing.tsx, RemoteMachineName.tsx, RemoteNetwork.tsx, RemoteList.tsx, RemoteDeviceRow.tsx, PairWarning.tsx, use-remote-hosts.ts, remote-panel.css; machine-groups.ts.

## Pendências
- Conferir no app/celular a leva publicada em 2026-12-03 (fonte OpenMono, leitura das respostas, rolagem, barra lateral, acesso remoto).
- Aprovar na fila: redesenho dos cartões de decisão e modo escondido (reiniciam o app); depois nova base de perf escondida e testar `--show`.
- Remoto: confirmar no Mac projetos do Windows; testar 'Computadores na rede' e 'sem sinal'.
- Restaurar stash@{0} (memoria.md, package-lock.json) e revisar.
- Fila de apply mover o HEAD (selo 'Atualização').
- Testar com modelos reais: perguntas de thread, custo, login 2ª conta no Windows.
- Bug: coordenador aceitou 2 threads e nada começou.
- Auditoria do prompt: ask descarta ações/memória; rotação de sessão pode apagar conversa recente; orquestrador ignora model/effort.
- Segurança: revogar token Claude exposto; token Telegram em plugin de terceiros; Electron 33 sem suporte.
- Ads/GA: OAuth 403. README: GIF e TODO_BMC_USER.
- Testar no app o novo painel remoto com aparelho real: parear, remover, liberar navegador/terminal, salvar o nome.

## Recente
- 2026-12-03: leitura das respostas melhorada (títulos, espaço, rótulos em negrito com cor, código); 2250 testes; sem commit.
- 2026-12-03: rolagem corrigida (causa: rolar a cada atualização e foco do botão Permitir); 2260 testes; sem commit.
- 2026-12-03: ícones/cores por projeto e contas Claude enxutas no rodapé (2267 testes); sem commit.
- 2026-12-03: demo projects sempre removíveis; teste do projeto ocupado ganhou flag demo.
- 2026-12-03: fonte OpenMono aplicada; sem commit.
- 2026-12-03: usuário achou o painel 'Acesso remoto' da barra lateral desorganizado; thread aberta para refazer só o visual (cabeçalho compacto, explicação em dica, parear agrupado, listas enxutas).
- 2026-12-03: painel Acesso remoto reorganizado só na interface (vazio de 554 para ~230 px); 2270 testes, build ok, capturas; sem commit.
- 2026-12-03: usuário aprovou commit + push para origin/main de toda a leva local; thread 'Commit e push de tudo na main' aberta.
