# Memória do projeto

## Projeto
- BrandyTerm (Electron + React/TS), 0.1.0, sem Releases. Só main; memoria.md versionado e público. ~2427 testes.
- Verificar: typecheck, build, npm test, scripts archive/compact/project-status/project-actions-check, proc-stop-check, codex-listen-check. engine-e2e/ask-e2e/restart-check quebram fora do Electron; adapter/process-smoke saem 0 mesmo falhando.
- Windows: 50 falhas antigas no npm test (34 EPERM de symlink); comparar com a main.
- Limite 400 linhas: engine.ts ~391, types.ts ~357, remote/hosts.ts 401 (dividir).
- Dev: `electron-vite dev -w`; mudar o main exige reiniciar. Só a barra do topo (38px) arrasta.
- Codex ≥0.171.0: TE/RTK por execução (`-c hooks.state`), sem mexer em ~/.codex; sandbox só grava no projeto, então worktrees e pré-push vão a thread Claude. TE hook.py só após `npm run plugins`. Code Mode/`conciseOutput` só no Claude.
- `Project.allowAll` fica no estado local. Contas: só Claude tem 2ª conta no app; Codex/Antigravity usam o CLI.
- Contexto: threads 160k, coordenador e chat geral 120k.
- Olheiro: sonda a cada 30 s após 2 min de silêncio; loop = 6 resultados iguais (18 com trabalho).
- Perf: `npm run perf -- --label X`, `perf:compare -- A B`; roda escondido (`--show`); capturas com `BRANDY_HIDDEN=1` + dados de teste.
- Selo 'Atualização' compara HEAD com origin/main; a fila não move o HEAD (contorno: `git reset --mixed origin/main`).
- Remoto: porta 47321, 0.0.0.0, mDNS _brandyterm._tcp, só IPs privados; local-state.json/remote-trust.json; log %APPDATA%\brandyterm\logs\remote.log; par discado no IP de origem.
- Links de arquivo: `/api/...` entre crases pode aparecer inexistente; caminho com espaços só entre crases ou link; máquina fora do ar = nada inexistente.
- Prefixo de modelo: com !codex-* e coordenador Claude só threads mudam; Codex aceita xhigh/max; troca relê sem cache no turno e no seguinte; na fila vale o último prefixo.
- Instaladores: Claude `npm i -g @anthropic-ai/claude-code@latest`, Codex `npm i -g @openai/codex` (Node); Antigravity install.sh/.ps1 de antigravity.google/cli; atualizar com `claude|codex|agy update`. CLI novo detectado sem reiniciar.
- .DS_Store está no .gitignore.

## Decisões
- UI limpa, sem toasts. 'Permitindo tudo' sempre visível (segurança). Spinner = executando; âmbar = aguarda você.
- Retenção: 10 finalizadas + 'Mostrar mais'; >7 dias ou >50/projeto vão ao arquivo morto, sem apagar.
- Repo público: README EN + pt-BR, dados fictícios. Push só com aprovação; 'Subir para produção' = commit + push.
- Coordenador é o centro; threads só trabalham. Limite 300k tokens (custo). Espera em segundo plano não ocupa vaga; erro de turno não trava a fila.
- Fila por memória, global (todos os projetos), sem teto fixo: thread começa se disponível ≥ reserva max(15% RAM, 2 GB) + 1 GB; uma por vez (aquecimento 30 s ou até a RSS parar de subir). Selo diz o motivo (memória cheia, iniciando outra). Reserva ajustável (5–50%). Mac lê `kern.memorystatus_level`, nunca os.freemem(). <8% = crítico: Gerente avisa e oferece "Interromper e retomar depois"; nada interrompe sozinho. Por turno segue 4 (plano e open_thread).
- Threads conversam: máx. 6 msgs/par e 3/turno, no limite PENDENTE; recusa destinos waiting/falha/cancelado/Antigravity.
- Perguntas: `PERGUNTA:`, recomendada primeiro, com contexto; várias = stepper; cartões mostram efeito de cada botão; de threads vão ao chat principal; incompleta volta uma vez, depois o app completa e avisa.
- Threads não reiniciam nem matam o app: worktree. Fila de apply é a única via para a main, um patch por vez, sem memoria.md (quebra git apply).
- Parar processos exige confirmação. Hooks/config global intocados. Permitir tudo por padrão; fila, bloqueio do Vivo e proteção do app valem.
- Antigravity: só leitura, sem anexos/hooks/MCP/Vivo.
- Sem Rust/Tauri, multiagente por arquivo ou RAG (custo > ganho).
- Chat geral: só pesquisa web, nunca arquivos/comandos; criar/clonar com confirmação; gh só leitura; pedido sem trabalho não vai ao coordenador.
- Performance é prioridade: medir antes/depois. Olheiro só avisa com indício real (usuário renderiza vídeos). Testes e capturas sem janela.
- Remoto bilateral: um código nos dois sentidos; celular só controla; removido só volta com novo pareamento; parear pelo Windows.
- Visualizador remoto: stream cifrado, 512 KB sem transcodar; HTML em sandbox. Só projetos visíveis e pastas liberadas; bloqueia Vivo, pastas com ponto, dados do app, AppData/Library, '..'. Celular fora.
- Chat só rola sozinho no fim; senão 'Novidades abaixo'.
- Barra lateral/painel remoto: título inteiro, número curto, detalhes no tooltip, ações nomeadas; ícone/cor determinísticos.
- Memória segue a versão do GitHub. mattpocock-skills ativas em todos os projetos.
- Caminho de arquivo abre sempre a modal de prévia; botão direito: Mostrar na pasta, Abrir, Copiar caminho.
- Biblioteca de skills baixa ao abrir; falha aparece no lugar do aviso e tenta depois.
- Prefixo `!<modelo>-<esforço>` usa a versão mais recente da família (Fable 5.2); threads abertas herdam.
- Seletor de modelo: mesma lista do prefixo; vale no próximo turno e encerra o plano; Neon só após Antigravity confirmar. Remoto: opções do dono; sem suporte = desabilitada com motivo. Aceito: thread esperando vaga planeja antes da escolha; cartões usam o modelo da thread.
- Painel Agentes: CLI ausente mostra 'Instalar' (oficial, confirmação com computador e comando); remoto instala no dono; celular não.
- 3D por código: evoluir grimly-biblioteca (Three.js) no estilo aprovado.
- Atualizar da main: alterações bloqueantes vão para stash; só fast-forward.

## Mapa
- Fila: shared/apply-queue.ts, main/apply-*.ts, ApplyQueuePanel.tsx. Mensagens: main/*-queue.ts.
- Processos: Overview*.tsx, ProcessPanel.tsx, main/proc-*.ts. Arquivo morto: main/archive(-ipc).ts.
- Perguntas: thread-report*.ts, shared/ask-*.ts, AskStepper.tsx. Config: settings-*.ts.
- main/adapters/, remote/ (mutual-peer, host-pairing, hosts, mdns, server, client-ipc); visualizador main/remote-view-*.ts.
- Contas: main/account-*.ts. Escondido: main/hidden.ts; perf: scripts/perf/.
- Markdown: Rich.tsx; rolagem: follow-scroll.ts, ChatScroll.tsx; ícone: project-look.ts.
- Threads: main/thread-pump.ts, thread-peer*.ts. Skills: skills/default-on.ts, library-boot.ts.
- Fila por memória: shared/memory-admit.ts (regra pura), main/memory-{gate,probe,parse}.ts, engine-memory.ts, engine-pump.ts, thread-pump.ts, thread-park.ts; MemoryMeter.tsx, memory-meter-view.ts, thread-state-label.ts. (main/memory.ts e memory-parts.ts = memória do projeto.)
- Chat geral: general-find.ts, general-repos.ts. Prefixo: shared/model-prefix.ts (atualizar a cada versão).

## Pendências
- Commit + push das alterações locais (aprovado, thread aberta); reabrir o app com a main atualizada.
- Fila: aprovar seletor (1e95fa3, 59ee7ce) e depois Instalar/Atualizar (2f11df2); testar no app e no Windows real (Neon/Codex/Fable, troca em thread planejando/rodando/fila, opções remotas, instalar/atualizar os 3, aviso de versão antiga).
- Testar no app: clone pelo nome, links (PNG, PDF, inexistente, celular), biblioteca (sem rede, /skill-init), !fable-high/!foo-high; base de perf, par autora/revisora; apagar worktrees brandyTerm-peer/-remoto.
- Capturar estados falhou/iniciando/skill faltando. Remoto com aparelhos reais.
- Restaurar stash@{0}. Fazer a fila mover o HEAD. Dividir remote/hosts.ts.
- Testar com modelos reais: perguntas, custo, 2ª conta.
- Auditoria do prompt: ask descarta ações/memória; rotação de sessão pode apagar conversa.
- Piloto 3D na grimly-biblioteca.
- Segurança: revogar token Claude exposto; token Telegram em plugin; Electron 33 sem suporte.
- Fila por memória: testar no Windows e com memória crítica real (aviso do Gerente e botão).
- Ads/GA: OAuth 403. README: GIF e TODO_BMC_USER.
- Seletor e Instalar/Atualizar já estão na main (push feito): falta só reabrir o app e testar no Mac e no Windows real; o commit/push e a aprovação na fila deixam de ser pendências.

## Recente
- 2026-12-03: caminhos de arquivo viraram links com menu; modal com anterior/próximo/zoom.
- 2026-12-03: biblioteca de skills baixa sozinha; atalho !modelo-esforço (sem teste no app).
- 2026-12-03: pesquisa da pipeline 3D entregue.
- 2026-12-03: seletor de agente/modelo/esforço aprovado na revisão; na fila.
- 2026-12-03: commit ae468af integra barra lateral, prévias, chat geral e prefixo.
- 2026-12-03: botão Instalar/Atualizar por agente feito, verificado no Mac; na fila.
- 2026-12-03: pedido commit + push de todas as alterações locais; thread aberta.
- 2026-12-03: commit + push feito; origin/main em 66d627b com seletor, Instalar/Atualizar, .DS_Store ignorado; 2427 testes ok; fila vazia.
- 2026-12-04: fila de threads por memória (feat/fila-memoria): 9 threads juntas no Mac, escalonadas; reserva 50% segurou com "memória cheia".
- 2026-12-03: pedido novo git pull completo da main (thread 'Git pull completo da main').
- 2026-12-04: git pull da main consultado e adiado a pedido; main 5 atrás, nada alterado.
- 2026-12-04: pedido commitar pendências + push da main (thread 'Commitar pendências e push da main').
- 2026-12-05: main do Mac atualizada com o GitHub (97551b7) e pendências locais (memoria.md, package-lock) commitadas e enviadas.
