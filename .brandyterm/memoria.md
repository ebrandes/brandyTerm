# Memória do projeto

## Projeto
- BrandyTerm (Electron + React/TS) 0.1.0, sem Releases, só main; memoria.md versionado; ~2000 testes, sem testes de tela.
- Verificar: typecheck, build, npm test, scripts archive/compact/project-status/project-actions-check, proc-stop-check, codex-listen-check. engine-e2e/ask-e2e/restart-check quebram fora do Electron (settings.ts importa app); adapter/process-smoke saem 0 mesmo falhando.
- Windows: 50 falhas antigas no npm test (34 EPERM de symlink); comparar com a main.
- Máx. 400 linhas/arquivo (engine.ts ~397 → extrair p/ synthesis.ts; types.ts ~380).
- Dev: `electron-vite dev -w` (sem -w surgem falsos bugs); mudar o main exige reiniciar.
- Usuário usa Mac e Windows ('pc-brandes'), um controlando o outro via remoto.
- Codex ≥0.171.0: TE/RTK por execução (`-c hooks.state`), sem tocar ~/.codex; sandbox só grava no projeto, então worktrees e pré-push vão a thread Claude. Code Mode, conciseOutput, 2ª conta e 2º plano: só Claude.
- `Project.allowAll` fica no estado dos projetos, não no settings.json, para o export não liberar outra máquina.
- Olheiro: sonda a cada 30 s após 2 min de silêncio; ativo = CPU filhos ≥500 ms/30 s, escrita no projeto ou CPU total ≥1000 ms.
- Aviso de thread: loop = mesma ação 6x (18 com comando rodando) ou, após 10 min sem avanço, 12 ações entre ≤3; parada = 4 min sem sinal. Ler arquivos distintos é progresso.
- Medir: `npm run perf -- --label X`, `perf:compare -- A B`. Base 2026-11-27: abrir 578 ms, 600 msgs 126 ms, 30 threads 5,45% CPU.
- Limites de contexto (evita thrashing do autocompact): threads 160k, coordenador/chat geral 120k.
- package-lock.json: manter marcações de variante Linux que `npm install` no Windows apaga.
- 2º plano: app espera (até 30 min, 90 s se resposta parece final); senão 'Parou no meio' + Retomar.
- Mídia: fora do projeto só citadas ou de ferramentas (segurança).
- Visualizador remoto: stream pela conexão cifrada existente (sem porta nova), partes de 512 KB; HTML em sandbox; só pastas liberadas com confirmação; recusa pastas com ponto, dados do app, AppData, Library.
- Paralelismo: MAX_ACTIVE_THREADS=4; esperando 2º plano não ocupa vaga, aguardando aprovação ocupa.
- Threads se falam: read_thread e message_thread (6 msgs/par, 3/turno, 4000 chars; estouro encerra com PENDENTE:). Task com "after" espera; ciclos recusados.

## Decisões
- UI limpa. 'Permitindo tudo' sempre visível (segurança); ligado por padrão, desligável por projeto. Spinner = executando; âmbar = aguarda você.
- Retenção: 10 finalizadas + 'Mostrar mais'; >7 dias ou >50/projeto vão ao arquivo morto, sem apagar.
- Repo público: README EN + pt-BR, dados fictícios. Commit/push só com pedido. 'Subir para produção' = commit + push origin/main. "Continue as threads" = retomar interrompidas.
- Coordenador é o centro; threads só trabalham e se comunicam visivelmente nele. Limite 300k tokens (custo); 4 threads paralelas por projeto (pedido 2026-12-01).
- Perguntas: `PERGUNTA:`, recomendada primeiro, com contexto; várias viram stepper.
- Threads não reiniciam/matam o app: usar worktree. Antigravity só leitura.
- Fila de apply é a única via para a main: um patch por vez, falha trava os seguintes; exclui memoria.md.
- Parar processos exige confirmação. Hooks e config global intocados. Atualização só avisa.
- Sem Rust/Tauri, multiagente por arquivo ou RAG; aprovados cache do prefixo e memória por partes.
- Chat geral sem ferramentas; criar/clonar exige confirmação.
- Performance é prioridade: medir antes/depois. Olheiro/Retomar só com indício real (usuário renderiza vídeos).
- Uso das contas: a cada 5 min, só leitura gratuita.
- “Threads se comunicam entre si”: - Cada par de threads troca no máximo 6 mensagens, e uma thread envia no máximo 3 por turno. - Ao bater o limite, a thread encerra com `PENDENTE:` para o usuário decidir. - A mensagem a uma thread já terminada espera vaga de paralelismo (`MAX_ACTIVE_THREADS`, não alterado). - Destinos `waiting`, com falha, cancelados, interrompidos, descartados e Antigravity são re
- Remoto bilateral: um código de pareamento vale nos dois sentidos; cada computador vê e comanda os projetos visíveis do outro, e o Acesso remoto liga também em quem digita o código. Celular só controla; versões antigas seguem num sentido só.
- Estado: store.ts grava com fsync e move cópias ilegíveis para .corrupt-<data>; nunca rodar por cima do .bak bom (queda de luz em 01/12 apagou todos os projetos).
- Conector fal.ai: MCP oficial https://mcp.fal.ai/mcp-relay com login OAuth, sem FAL_KEY; o endpoint antigo mcp.fal.ai/mcp, que usa chave, foi evitado.

## Mapa
- Fila: shared/apply-queue.ts, main/apply-*.ts, ApplyQueuePanel.tsx. Mensagens: main/*-queue.ts.
- Processos: Overview*.tsx, ProcessPanel.tsx, main/proc-*.ts. Arquivo morto: main/archive*.ts. Autocompact: shared/context-limit.ts.
- Perguntas: thread-report*.ts, shared/ask-*.ts, AskStepper.tsx. Config: settings-*.ts.
- Contas: main/account-*.ts, AccountLogin.tsx. Aviso: shared/thread-watch.ts, WatchBanner.tsx.
- Mídia: main/artifact-*.ts, Artifact*.tsx. Remoto: remote/view-*.ts, RemoteView.tsx.
- Vagas: main/thread-pump.ts. Comunicação: shared/thread-peer.ts, main/thread-peer*.ts.
- Conectores prontos do modal: src/main/connectors/presets.ts (+ presets.test.ts); ícones em PresetIcon.tsx.

## Pendências
- Main local: ~113 arquivos sem commit (mídia, 2º plano, visualizador remoto, autocompact, 'sem avançar'); 2 commits atrás de origin/main. Integrar, compilar, testar; commitar só quando pedido.
- Patch 'Threads se comunicam' falhou na fila (base desatualizada); thread refazendo para reenfileirar.
- Testar no app (Mac/Windows): coordenador, mídia, 2º plano ('sleep 60' + Retomar), 5 tasks (4 rodam), olheiro com render, visualizador remoto entre máquinas.
- Com modelos reais: cache, perguntas, custo, login 2ª conta Windows, voltas, par autora/revisora.
- Prompt: ask descarta ações e memória; rotação de sessão na síntese pode apagar conversa recente; rota ignora model/effort.
- Segurança: revogar token Claude exposto; apagar possível token Telegram em kit-router_*.json; ponte sem defesa contra prompt injection; Electron 33 sem suporte.
- Remoto: o Mac não lista o Windows em 'Computadores na rede' (o Windows lista o Mac); thread 'Remoto bilateral' investiga.
- README: GIF e TODO_BMC_USER. Limpar worktree prunable fix/login-segunda-conta.
- Fila: descartar o patch antigo 'Threads conversam entre si' (falhou) para o refeito (22 arquivos) aplicar; depois remover a worktree brandyTerm-peer.
- fal.ai: aprovar na fila (branch feat/conector-fal, worktree brandyTerm-wt-fal, reinicia o app); testar login, visual e ferramentas; ícone provisório, não é o logo oficial.

## Recente
- 2026-12-01: stream remoto em modal e visualizador remoto concluídos, sem commit.
- 2026-12-01: conferência da main: 4 mudanças commitadas, 2 em parte, 3 sem commit.
- ae934b5: etapas no coordenador.
- 39b7e94: clique no projeto abre o coordenador.
- 7273880: login 2ª conta, uso das contas, voltas, contexto.
- “Threads se comunicam entre si”: as threads agora conversam entre si. Uma thread lê o trabalho de outra e envia mensagens a ela, e a resposta volta. Um caso típico é uma revisora que vê o resultado e o diff da autora, manda apontamentos, e a autora corrige e responde. O coordenador recebe no prompt as instruções para criar pares autora/revisora e encadear dependências. Uma thread pode esperar outr
- 2026-12-01: pedido conector fal.ai pronto no modal 'Adicionar conector' (clicar e logar); thread aberta.
- 2026-12-01: cartão fal.ai (OAuth) no modal de conectores pronto e na fila; typecheck, build e testes de conectores ok; não testado no app.
- 2026-12-01: remoto bilateral publicado em origin/main (38adbdf).
- 2026-12-02: falta de luz às 21:45 de 01/12 zerou o estado; correção do store (fsync + .corrupt) e trabalho aplicado de 01/12 commitados e publicados.
