# Memória do projeto

## Projeto
- BrandyTerm (Electron + React/TS), 0.1.0, sem Releases. Só main; memoria.md versionado e público. ~2270 testes.
- Verificar: typecheck, build, npm test, scripts archive/compact/project-status/project-actions-check, proc-stop-check, codex-listen-check. engine-e2e/ask-e2e/restart-check quebram fora do Electron; adapter/process-smoke saem 0 mesmo falhando.
- Windows: 50 falhas antigas no npm test (34 EPERM de symlink); comparar com a main.
- Limite de 400 linhas: engine.ts ~397 (extrair synthesis.ts), types.ts ~380.
- Dev: `electron-vite dev -w`; mudar o main exige reiniciar. Só a barra do topo (38px) arrasta.
- TE: hook.py só após `npm run plugins`. Codex ≥0.171.0: TE/RTK por execução (`-c hooks.state`), sem mexer em ~/.codex. Sandbox do Codex só grava no projeto; worktrees e pré-push vão para thread Claude. Code Mode e `conciseOutput` só no Claude.
- `Project.allowAll` fica no estado local (export não libera outra máquina).
- Olheiro: sonda a cada 30 s após 2 min de silêncio; loop = 6 resultados iguais (18 com trabalho).
- Perf: `npm run perf -- --label X`, `perf:compare -- A B`; roda escondido (`--show` mostra); capturas com `BRANDY_HIDDEN=1` + dados de teste.
- Perguntas de threads vão ao chat principal; resposta incompleta volta uma vez, depois o app completa e avisa.
- Contas: só Claude tem 2ª conta no app (token criptografado); Codex/Antigravity usam o CLI.
- Contexto: threads 160k, coordenador e chat geral 120k.
- Selo 'Atualização' compara HEAD local com origin/main; a fila não move o HEAD (contorno: `git reset --mixed origin/main`).
- Remoto: porta 47321, bind 0.0.0.0, mDNS _brandyterm._tcp, só IPs privados; estado em local-state.json/remote-trust.json; log %APPDATA%\brandyterm\logs\remote.log. Par discado no IP de origem.
- Links de arquivo: `/api/...` entre crases pode aparecer inexistente; caminho com espaços só entre crases ou link; máquina fora do ar = nada marcado inexistente.
- Prefixo de modelo: com !codex-* e coordenador Claude só as threads mudam; Codex aceita xhigh/max; trocar modelo faz o turno e o seguinte reler sem cache; numa fila vale o último prefixo.

## Decisões
- UI limpa, sem toasts. 'Permitindo tudo' sempre visível (segurança). Spinner = executando; âmbar = aguarda você.
- Retenção: 10 finalizadas + 'Mostrar mais'; >7 dias ou >50/projeto vão ao arquivo morto, sem apagar.
- Repo público: README EN + pt-BR, dados fictícios. Push só com aprovação; 'Subir para produção' = commit + push origin/main.
- Coordenador é o centro; threads só trabalham. Limite 300k tokens (custo). Até 4 threads/projeto; espera em segundo plano não ocupa vaga; erro de turno não trava a fila.
- Threads conversam (read_thread/message_thread): máx. 6 msgs por par e 3 por turno; no limite encerra com PENDENTE; destinos waiting/falha/cancelado/Antigravity recusados.
- Perguntas: `PERGUNTA:`, recomendada primeiro, com contexto; várias viram stepper. Cartões mostram pergunta, o que será aplicado e efeito de cada botão.
- Threads não reiniciam nem matam o app: usar worktree. Fila de apply é a única via para a main, um patch por vez, sem memoria.md (quebra o git apply).
- Parar processos exige confirmação. Hooks e config global intocados. Permitir tudo por padrão; fila, bloqueio do Vivo e proteção do app seguem valendo.
- Antigravity: só leitura, sem anexos/hooks/MCP, sem ~/notas/Vivo.
- Sem Rust/Tauri, multiagente por arquivo ou RAG (custo > ganho).
- Chat geral: só pesquisa na web, nunca arquivos/comandos; criar/clonar exige confirmação; gh só leitura; pedido sem trabalho não vai ao coordenador.
- Performance é prioridade: medir antes e depois. Olheiro só avisa com indício real (usuário renderiza vídeos). Testes e capturas sem janela.
- Remoto bilateral: um código vale nos dois sentidos; celular só controla; removido só volta com novo pareamento; parear a partir do Windows (não aparece no Mac).
- Visualizador remoto: stream cifrado, pedaços de 512 KB sem transcodar; HTML em sandbox com origem própria. Só projetos visíveis e pastas liberadas por modal; bloqueia Vivo, pastas com ponto, dados do app, AppData/Library, '..'. Celular fora.
- Chat só rola sozinho se o usuário está no fim; senão 'Novidades abaixo'.
- Projeto com ícone/cor determinísticos. Barra lateral/painel remoto: título inteiro, número curto, detalhes no tooltip, ações como botões nomeados.
- Memória do projeto segue a versão do GitHub. mattpocock-skills ativas em todos os projetos (qualidade).
- Todo caminho de arquivo em chat é clicável e abre sempre a modal de prévia do app (anterior/próximo, zoom), nunca VS Code/pasta; botão direito: Mostrar na pasta, Abrir, Copiar caminho.
- Biblioteca de skills baixa sozinha ao abrir; falha aparece no lugar do aviso e tenta de novo depois.
- Prefixo `!<modelo>-<esforço>` (ex.: !fable-high) escolhe a versão mais recente da família; threads abertas herdam. Fable atual: 5.2.
- 3D por código: evoluir grimly-biblioteca (Three.js, VideoHub) com volume, mantendo estilo aprovado, em vez de trocar de ferramenta.

## Mapa
- Fila: shared/apply-queue.ts, main/apply-*.ts, ApplyQueuePanel.tsx. Mensagens: main/*-queue.ts.
- Processos: Overview*.tsx, ProcessPanel.tsx, main/proc-*.ts. Arquivo morto: main/archive(-ipc).ts.
- Perguntas: thread-report*.ts, shared/ask-*.ts, AskStepper.tsx. Config: settings-*.ts.
- main/adapters/, remote/ (mutual-peer, host-pairing, hosts, mdns, server, client-ipc); visualizador main/remote-view-*.ts.
- Contas: main/account-*.ts. Escondido: main/hidden.ts; perf: scripts/perf/.
- Markdown: Rich.tsx; rolagem: follow-scroll.ts, ChatScroll.tsx; ícone: project-look.ts.
- Threads: main/thread-pump.ts, thread-peer*.ts.
- Skills: skills/default-on.ts, .brandyterm/skills.json, %APPDATA%\brandyterm\thread-plugins.json; biblioteca skills/library-boot.ts.
- Chat geral: general-find.ts, general-repos.ts. Prefixo: shared/model-prefix.ts (atualizar a cada versão nova).

## Pendências
- Push dos commits locais (aprovado).
- Aprovar na fila: cartões de decisão, modo escondido, 4 threads, threads conversam, prévia de mídia, visualizador remoto, mattpocock, chat geral com clone (2f3d655), links de arquivo, biblioteca, !modelo-esforço. Depois: base de perf, testar 5 tarefas e par autora/revisora; apagar worktrees brandyTerm-peer/-remoto.
- Commitar barra lateral; capturar estados falhou/iniciando/skill faltando.
- Testar no app: clone pelo nome, links (PNG, PDF, inexistente, celular), biblioteca (sem rede, /skill-init), !fable-high e !foo-high.
- Remoto com aparelhos reais (Mac↔pc-brandes, HTML, mp4, .ssh bloqueado).
- Restaurar stash@{0}. Fazer a fila mover o HEAD.
- Testar com modelos reais: perguntas, custo, 2ª conta.
- Auditoria do prompt: ask descarta ações/memória; rotação de sessão pode apagar conversa.
- Piloto 3D na grimly-biblioteca.
- Segurança: revogar token Claude exposto; token Telegram em plugin; Electron 33 sem suporte.
- Ads/GA: OAuth 403. README: GIF e TODO_BMC_USER.

## Recente
- 2026-12-03: chat geral pesquisa na web (commitado).
- 2026-12-03: gerente de threads desata esperas e não perde nós (commitado).
- 2026-12-03: mattpocock por padrão na fila; barra lateral padronizada (sem commit).
- 2026-12-03: chat geral acha repos pelo nome e clona com confirmação; na fila.
- 2026-12-03: caminhos de arquivo viraram links com menu; modal sempre + anterior/próximo/zoom repassados.
- 2026-12-03: biblioteca de skills baixa sozinha; na fila, sem teste no app.
- 2026-12-03: atalho !modelo-esforço na fila (testes ok, sem teste no app).
- 2026-12-03: pesquisa da pipeline 3D entregue.
