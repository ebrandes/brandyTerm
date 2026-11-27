# Memória do projeto

## Projeto
- BrandyTerm (Electron + React/TS), 0.1.0, sem Releases. Só main; memoria.md versionado. ~1700 testes.
- Verificação: typecheck, build, npm test, scripts archive/compact/project-status/project-actions-check, proc-stop-check, codex-listen-check. engine-e2e/ask-e2e/restart-check quebram fora do Electron (settings.ts:3 importa app); adapter/process-smoke saem 0 mesmo falhando.
- Limite 400 linhas: engine.ts ~397 (extrair synthesis.ts); types.ts ~380.
- Dev: `electron-vite dev -w` (sem -w dá falsos bugs); mudança no main exige reiniciar.
- Mac e Windows: rótulos por plataforma. -webkit-app-region: drag engole clique direito.
- Context7: HTTP https://mcp.context7.com/mcp (`claude mcp add` dava -32001).
- TE: hook.py só após `npm run plugins`. Codex ≥0.171.0: TE/RTK por execução (`-c hooks.state`), sem tocar ~/.codex.
- Code Mode: via `env` do `--settings`; ferramenta `REPL`; desligar não remove variável já no ambiente. Ligado por padrão no Claude, não no Codex.
- Sandbox Codex só grava no projeto; 28 EPERM no npm test (sockets Unix). Worktrees/validação pré-push vão p/ thread Claude.
- Progresso: SDK sinaliza Bash a cada 30 s; 'Sem sinal' após 4 min; log ~/Library/Logs/brandyterm/runs.log.
- Fase de plano Claude barra comandos; servidor só na execução.
- settings.json: releitura compara texto; `window:set-theme` não grava no arquivo.
- Estilo conciso: `conciseOutput` (off), plugin resources/output-style/, nome obrigatório `brandyterm-style:conciso` (sem prefixo é ignorado sem erro). Só threads Claude; coordenador fora (JSON fixo). −12% tokens de saída, custo ~igual.
- Permitir tudo: `Project.allowAll` no estado dos projetos (fora de settings.json p/ export não liberar outra máquina).

## Decisões
- UI limpa; 'Permitindo tudo' sempre visível (segurança). Spinner = execução; âmbar = aguardando você.
- Retenção: 10 finalizadas + 'Mostrar mais'; >7 dias ou >50/projeto vão ao arquivo morto sem apagar (estado crescia).
- Repo público: README EN + pt-BR, dados fictícios; BMC `ebrandes`. Descrição/topics/push só com aprovação.
- Coordenador: limite 300k (custo), compacta antes; tasks só criam threads; answers só em aguardando; `forward` complementa thread (fila se ocupada); concluídas <30 min no contexto.
- Threads não reiniciam nem matam o app; worktree quando dev -w derrubaria.
- Fila de aplicação é a única via p/ main (usuário não confere à mão): thread commita e chama queue_apply; git apply um por vez; falha trava os de trás. Aprovação só p/ núcleo (src/main, preload, shared, package.json, lockfiles, configs). Patches excluem memoria.md (quebra git apply).
- 'Subir para produção' = commit na main + push origin/main (autorizado 2026-11-27 após fila aprovada). "Continue as threads" = retomar interrompidas.
- Menu direito em projetos: renomear (só exibição), arquivar, limpar contexto, Finder, copiar caminho, remover (nunca apaga pasta).
- Perguntas: `PERGUNTA:` + detecção sem modelo; recomendada primeiro; várias = stepper (usuário perdeu 4).
- Parar processos: confirmação, validado no main (recusa PIDs fora da lista, app e ancestrais).
- Tokens: hooks/config global intocados; poda só proposta. Atualização: checa ao abrir e a cada 6 h; só avisa.
- Permitir tudo (2026-11-27, pedido do usuário): ligado por padrão, desligável por projeto; concede todas as aprovações, inclusive conectores e internet no Codex (motivo: Codex bloqueado em api.github.com no caso Railway). Mantêm-se fila do núcleo, bloqueio Vivo, proteção do app, confirmação de processos e aviso visível. Com allowAll desligado, Codex segue rede só localhost (`network_access`+`network_proxy`+`allow_local_binding`, adapters/codex-net.ts).
- Navegador interno: logins do Chrome só por botão de importar cookies (safeStorage); expirou = login manual. Controlável pelas threads (MCP/ponte localhost com token), usuário vê ao vivo; Antigravity sem essas ferramentas.
- Performance: gravar estado com atraso ≤1,5 s; sem envio com janela oculta.
- Mensagem p/ thread ocupada: fila visível, cancelável, sem interromper.
- Antigravity: `gemini-pro-orchestrator-neon`, só leitura; recusa anexos, projetos com hooks/MCP/plugins e pastas que alcancem ~/notas/Vivo (burlava por maiúsculas; executa hooks/MCP do projeto).
- Brandy Flat: sem sombra/brilho, texto escuro no botão roxo (AA).
- Links no chat: só se existirem; viewer só p/ arquivos do projeto; executáveis nunca abrem.
- Configurações em tela própria. settings.json = só preferências (exporta Mac↔Windows); estado da máquina em local-state.json. Edição à mão vale ao focar a janela.
- Rust/Tauri: não — Agent SDK só TS/Python, navegador depende do Chromium, reescrita de ~1500 testes. Rust só como peça isolada se medição mostrar gargalo.
- Chat geral sem projeto: sem ferramentas, só responde ou roteia ao coordenador; abrir/clonar/cadastrar projeto exige confirmação.
- Ads/Analytics: híbrido API-first (MCPs oficiais GA4/Ads; navegador só p/ o que a API não mostra). Não trocar a ponte nem abrir porta de depuração.
- Remoto mobile (decisão do usuário): QR + código, web mobile sem app nativo, só LAN HTTP; desligado por padrão, tokens revogáveis, aprovações valem.
- Plugins/skills: instalar pela UI com revisão de segurança e confirmação.

## Mapa
- Fila: shared/apply-queue.ts, main/apply-*.ts, ApplyQueuePanel.tsx. Mensagens: main/message-queue.ts, thread-queue.ts, coordinator-queue.ts.
- Processos: Overview*.tsx, ProcessPanel.tsx, main/proc-*.ts. Versão: main/update-*.ts.
- Arquivo morto: main/archive(-ipc).ts. Contexto: shared/context-limit.ts; autocompact 120k (engine.ts:218).
- Perguntas: thread-report*.ts, shared/ask-*.ts, AskStepper.tsx. Menu: project-actions(-ipc).ts.
- Tema: shared/themes.ts, themes/*.css. Configurações: shared/settings-file.ts, main/settings-*.ts.
- Agentes: src/main/adapters/. Progresso: run-progress.ts, RunPanel.tsx. Aviso allowAll: ThreadMetaChips.
- Remoto: src/main/remote/. Ponte: src/main/browser/; conectores: src/main/connectors/.
- Pesquisa: docs/research/2026-11-27-navegador-agentes-ads-analytics.md.

## Pendências
- Fila p/ aprovação/teste: links, comando longo, forward, codex-localhost (63715f0), Configurações+export (dad337d), modal (9c9fc50), conciso (31467df), permitir tudo (06c7492), chat geral (8112208), remoto (309d663), redesign mobile (79202b5), plugins UI (92758aa), dev/tela de início (61f9f7d). Depois: thread Claude faz commit + push.
- allowAll por padrão + rede Codex: em andamento (worktree brandyTerm-wt-allowall-default).
- Testar no app (Mac/Windows): chat geral, import no Windows, conciso, permitir tudo, remoto em celular real (reiniciar dev antes), plugins. favicon.ico 404 no remoto.
- Coordenador aberto não pega troca de Code Mode/estilo na hora.
- Ponte navegador: sem defesa de prompt injection; Electron 33.4.11 sem suporte, atualizar.
- Remover worktrees brandyTerm-wt-*.
- Review 2026-11-24: allow-rules.ts:78, security.ts:55, engine.ts:326/terminal.ts:63/account-ipc.ts:61, coordinator.ts:244, restore.ts:10.
- Antigravity: links físicos de Vivo, custo não testado.
- README: GIF e TODO_BMC_USER. 1 falha intermitente. Grupo '60 ações' vazio. Chips arquivados não abrem.
- Ads/GA (vendas Moodverse): login Google no navegador embutido; OAuth Cloud; ligar MCPs GA4/Ads (sem assets/labels); roteiro.
- Ideias: icns, canUseTool, autocompletar @, badge no Dock, IPC por delta, SQLite.

## Recente
- Antes: coordenador, filas, conectores, processos, navegador, Code Mode, Antigravity, temas (4ae8140), Configurações; Rust descartado.
- 2026-11-27: chat geral rebaseado em 8112208 (1592/1592), na fila.
- 2026-11-27: pesquisa browser↔agente e Ads/GA concluída; sem código.
- 2026-11-27: remoto LAN (309d663), funcionou no celular.
- 2026-11-27: redesign mobile (79202b5; 1655/1655), na fila.
- 2026-11-27: plugins/skills pela UI (92758aa; 1679/1679), aguardando aprovação.
- 2026-11-27: página antiga no dev + instalar na tela de início (61f9f7d; 1696/1696), na fila.
- 2026-11-27: delegado allowAll por padrão + rede Codex liberada.
