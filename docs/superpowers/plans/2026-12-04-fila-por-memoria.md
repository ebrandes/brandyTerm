# Fila de threads por memória — Plano de implementação (Fase 1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** trocar o limite fixo de 4 threads por projeto por uma admissão global pela memória da máquina, com início escalonado, motivo da espera na tela e pausa manual em memória crítica.

**Architecture:** leitura de memória em funções puras (parsers) + um `MemoryGate` no main que amostra a cada 10 s enquanto houver thread viva. `pumpThreads` pergunta ao gate em vez de contar vagas. O estado do gate vai ao renderer como `AppState.memory`.

**Tech Stack:** Electron main (Node, `child_process.execFile`), React, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-04-fila-por-memoria-design.md`

## Global Constraints

- Nenhum arquivo de código acima de 400 linhas (`shared/types.ts` 399 e `main/engine.ts` 397: o Task 1 abre espaço).
- Mac: `sysctl -n kern.memorystatus_level`. Nunca `os.freemem()` no Mac. Windows: `os.freemem()/os.totalmem()`. Linux: `MemAvailable` de `/proc/meminfo`.
- Reserva = max(15% da RAM, 2048 MB); `memoryReservePct` configurável (padrão 15). Peso estimado por thread nova: 1024 MB.
- Aquecimento: 30 s após o início, ou antes se o RSS da thread não subir entre duas amostras (10 s).
- Crítico: disponível < 8%.
- Nada interrompe thread sozinho; só o botão do usuário.
- Por turno continuam 4: coordenador cria até 4 tasks; uma thread abre até 4.
- UI sem toasts; textos em pt-BR.
- Testes sem janela; nada roda `ps`/PowerShell nos testes (injetar o executor).

## Review Focus

- Leitura de memória falha (sysctl/PowerShell ausente, timeout): o gate admite como hoje com teto de segurança 4 globais e mostra "memória: sem leitura" — teste no Task 3.
- Duas filas paradas em projetos diferentes: quando a memória libera, ambas andam (re-pump de todos os projetos) — teste no Task 4.
- Thread que termina durante o aquecimento: o aquecimento acaba na hora, a próxima pode começar — teste no Task 3.
- Thread "estacionada" pelo botão com o app fechado em seguida: no restore vira `interrupted` como as outras, sem flag sobrando — teste no Task 5.
- Pid ausente (`handle.pid?.()` undefined, ex.: Antigravity): conta só o peso estimado e o aquecimento por tempo — teste no Task 3.

---

### Task 1: Abrir espaço em `types.ts` e `engine.ts`

**Files:**
- Create: `src/shared/plugin-types.ts` (move `PluginInfo`, `AgentCoverage` e afins de `types.ts`, re-exportados de `types.ts`)
- Create: `src/main/engine-pump.ts` (move o corpo de `Engine.pump` para `pumpProject(host: EnginePumpHost, p: Project): void`)
- Modify: `src/shared/types.ts`, `src/main/engine.ts:307-318`

**Interfaces:**
- Produces: `pumpProject(host, p)` em `engine-pump.ts`; `EnginePumpHost` com `handles`, `startThread`, `msg`, `touch`. `Engine.pump(p)` passa a chamar `pumpProject(this, p)`.

- [ ] Mover; nenhum import externo muda (re-export).
- [ ] `npm run typecheck && npm test` — tudo passa, sem teste novo (refatoração pura).
- [ ] `wc -l src/shared/types.ts src/main/engine.ts` — ambos ≤ 380.
- [ ] Commit `refactor: abre espaço em types.ts e engine.ts para a fila por memória`.

### Task 2: Leitura de memória (parsers puros + sonda)

**Files:**
- Create: `src/main/memory-parse.ts`, `src/main/memory-parse.test.ts`
- Create: `src/main/memory-probe.ts`

**Interfaces:**
- Produces (em `memory-parse.ts`):
  - `parseMemoryLevel(out: string): number | null` — `"42\n"` → 42; lixo → null.
  - `parseMeminfo(out: string): { totalMB: number; availableMB: number } | null`
  - `parsePsRss(out: string): ProcRss[]` para `ps -axo pid=,ppid=,rss=` (rss em KB).
  - `parseWinRss(out: string): ProcRss[]` para JSON de `Win32_Process` com `ProcessId,ParentProcessId,WorkingSetSize` (bytes; aceita objeto único ou array).
  - `treeRssMB(procs: ProcRss[], pid: number): number` — soma o RSS de `pid` e descendentes via `descendants()` de `shared/proc-tree.ts` (montar `ProcSnapshot` com `command: ''`, `ports: new Map()`).
  - `interface ProcRss { pid: number; ppid: number; rssKB: number }`
- Produces (em `memory-probe.ts`): `type MemoryProbe = () => Promise<MemoryReading>`; `interface MemoryReading { totalMB: number; availableMB: number; procs: ProcRss[] }`; `createMemoryProbe(run: Run = execRun, platform = process.platform): MemoryProbe`. Uma chamada = uma leitura do sistema + uma listagem de processos. Timeouts 4 s (unix) / 9 s (win), como `life-probe.ts`. Lança em falha.

- [ ] Testes: `parseMemoryLevel('42\n') === 42`, `parseMemoryLevel('x') === null`; `parseMeminfo` com amostra real (`MemTotal: 16384000 kB`, `MemAvailable: 8192000 kB`) → `{ totalMB: 16000, availableMB: 8000 }`; `parsePsRss` com 3 linhas, uma malformada, → 2 entradas; `parseWinRss` com objeto único → 1 entrada com `rssKB = WorkingSetSize/1024`; `treeRssMB` de árvore pai(100 MB)→filho(50 MB)→neto(25 MB) + processo alheio → 175.
- [ ] `node --test src/main/memory-parse.test.ts` — falha (módulo não existe).
- [ ] Implementar; rodar de novo — passa.
- [ ] Commit `feat: leitura de memória do sistema e por árvore de processos`.

### Task 3: Regra de admissão e `MemoryGate`

**Files:**
- Create: `src/shared/memory-admit.ts`, `src/shared/memory-admit.test.ts`
- Create: `src/main/memory-gate.ts`, `src/main/memory-gate.test.ts`
- Modify: `src/shared/app-settings.ts` (`memoryReservePct?: number`), `src/shared/settings-file.ts`, `src/main/settings-store.ts` (número 5–50, padrão 15)

**Interfaces:**
- Produces (`memory-admit.ts`, puro):
  - `type WaitReason = 'memory' | 'warming' | 'unknown-cap'`
  - `type MemoryLevel = 'ok' | 'tight' | 'critical' | 'unknown'`
  - `admit(i: { totalMB: number; availableMB: number; reservePct: number; warming: boolean }): { ok: true } | { ok: false; reason: WaitReason }` — `warming` → `'warming'`; senão ok se `availableMB - 1024 >= max(totalMB*reservePct/100, 2048)`.
  - `levelOf(totalMB, availableMB, reservePct): MemoryLevel` — `< 8%` critical; abaixo da reserva tight; senão ok.
  - Constantes exportadas: `THREAD_WEIGHT_MB = 1024`, `MIN_RESERVE_MB = 2048`, `CRITICAL_PCT = 8`, `WARMUP_MS = 30_000`, `SAMPLE_MS = 10_000`, `UNKNOWN_CAP = 4`.
- Produces (`memory-gate.ts`):
  - `class MemoryGate { constructor(deps: { probe: MemoryProbe; reservePct(): number; now?(): number; onChange(): void; onCritical(heaviest: { threadId: string; mb: number }): void; repumpAll(): void }) }`
  - `request(running: number): { ok: true } | { ok: false; reason: WaitReason }` — síncrono, usa a última leitura; sem leitura válida admite enquanto `running < UNKNOWN_CAP` (global).
  - `started(threadId: string, pid: () => number | undefined): void` — marca aquecimento.
  - `ended(threadId: string): void` — encerra aquecimento e remove da lista.
  - `setLive(live: boolean): void` — liga/desliga a amostragem de 10 s (nada roda com zero threads vivas).
  - `view(): MemoryView` — `{ level: MemoryLevel; totalMB; availableMB; threads: { threadId: string; mb: number }[] }`, ordenado por mb desc. `MemoryView` declarado em `memory-admit.ts`.
  - A cada amostra: atualiza RSS por thread; aquecimento acaba se `now - start >= WARMUP_MS` ou se o RSS não subiu desde a amostra anterior; chama `repumpAll()` se havia espera; chama `onCritical` só na transição para `critical`; `onChange()` se a view mudou.

- [ ] Testes de `admit`/`levelOf`: 16 GB total, 8 GB livre, 15% → ok; 16 GB total, 3 GB livre → `memory`; warming → `warming`; 8 GB total e 1 GB livre → critical; reserva mínima 2048 vale em máquina de 8 GB (15% = 1229).
- [ ] Testes do gate (probe e relógio falsos): sem leitura → admite 4, recusa a 5ª com `unknown-cap`; `started` → `request` dá `warming`; após 30 s → ok; RSS estável entre duas amostras → ok antes de 30 s; `ended` durante aquecimento → ok na hora; pid undefined → aquece só por tempo; transição ok→critical chama `onCritical` uma vez com a thread mais pesada; critical→critical não chama de novo; espera + memória liberada → `repumpAll` chamado.
- [ ] Rodar — falha; implementar; rodar — passa.
- [ ] Commit `feat: MemoryGate decide início de threads pela memória`.

### Task 4: Ligar o gate na fila

**Files:**
- Modify: `src/main/thread-pump.ts`, `src/main/thread-pump.test.ts`, `src/main/thread-peer.ts` (`wakeIdle` sem `max`, recebe `admit`), `src/main/thread-peer.test.ts`, `src/main/engine-pump.ts`, `src/main/engine.ts` (cria o gate; `pumpAll()`; `ended` ao fim de run; `setLive` em cada `touch`), `src/shared/types.ts` (`Thread.wait?: WaitReason`; `AppState.memory?: MemoryView`; `MAX_ACTIVE_THREADS` → `MAX_TASKS_PER_TURN = 4`)
- Modify textos: `src/main/coordinator-rules.ts:24`, `src/main/connectors/gateway-protocol.ts:85`, `src/main/thread-open.ts:19,49`, `src/main/coordinator.ts:197`

**Interfaces:**
- Consumes: `MemoryGate.request/started/ended/setLive/view`.
- Produces: `PumpHost.admit(running: number): { ok: true } | { ok: false; reason: WaitReason }` substitui a conta de `MAX_ACTIVE_THREADS`; `PumpHost.started(t: Thread): void`. `pumpThreads` grava `t.wait = reason` nas threads `queued` que não começaram e apaga `t.wait` ao iniciar. `running` passado ao gate = threads que ocupam vaga em **todos** os projetos (mesma regra `takesSlot`).
- Textos novos: coordenador — "As threads rodam em paralelo enquanto a máquina tiver memória; as demais esperam na fila e começam sozinhas." Ferramenta `open_thread` — "(rodam em paralelo enquanto houver memória; as demais esperam na fila)". `thread-open` status — `na fila (espera memória livre); começa sozinha`.

- [ ] Testes em `thread-pump.test.ts`: com `admit` sempre ok, 6 threads na fila começam todas; com `admit` recusando a 3ª com `memory`, 2 começam e as outras ficam com `wait === 'memory'`; thread bloqueada por `after` não chama `admit`; ao iniciar, `wait` some. Em `thread-peer.test.ts`: `wakeIdle` respeita `admit`.
- [ ] Teste de dois projetos: fila parada nos dois, `pumpAll` com admissão liberada inicia uma de cada (gate em aquecimento entre elas — a segunda só na próxima amostra).
- [ ] Ajustar testes que importam `MAX_ACTIVE_THREADS`.
- [ ] `npm run typecheck && npm test` — passa.
- [ ] Commit `feat: fila de threads pela memória da máquina, sem teto fixo`.

### Task 5: Memória crítica — aviso do Gerente e "Interromper e retomar depois"

**Files:**
- Create: `src/main/thread-park.ts`, `src/main/thread-park.test.ts`
- Modify: `src/main/engine.ts` (wire `onCritical` e IPC), `src/main/restore.ts` (limpa `parked`), `src/shared/types.ts` (`Thread.parked?: boolean`), `src/preload/*` + IPC (`thread:park`)

**Interfaces:**
- Produces: `parkThread(host: InterruptHost, projectId: string, threadId: string): void` — mesmo corte de `interruptAndSend` (dropa aprovações, cancela o handle), mas não reinicia: `t.state = 'queued'`, `t.parked = true`, `t.wait = 'memory'`. `pumpProject` inicia thread `parked` com `startThread(p, t, RESUME_TEXT, false)` e limpa `parked`.
- `onCritical(heaviest)`: mensagem no projeto da thread mais pesada, com o cabeçalho do Gerente (`MANAGER_HEAD`): `Memória crítica (X% livre). A thread “T” usa N GB. Para aliviar, use “Interromper e retomar depois” no indicador de memória.` — independe da configuração do Gerente.

- [ ] Testes: park de thread rodando → `queued`, `parked`, handle cancelado, aprovações dropadas; park de thread não `running` → nada muda; pump inicia a estacionada com `RESUME_TEXT` na mesma sessão; restore de thread `parked` → `interrupted` e `parked` undefined.
- [ ] Rodar — falha; implementar; rodar — passa.
- [ ] Commit `feat: aviso de memória crítica e pausa manual de thread`.

### Task 6: Tela — motivo na fila, indicador de memória, configuração

**Files:**
- Modify: `src/renderer/src/components/ThreadChip.tsx` (`threadStatus`), `src/renderer/src/components/Sidebar.tsx` (indicador)
- Create: `src/renderer/src/components/MemoryMeter.tsx`
- Modify: painel de configurações existente (campo "Reserva de memória (%)")

**Interfaces:**
- Consumes: `AppState.memory`, `Thread.wait`, `Thread.after`, IPC `thread:park`.
- `threadStatus` para `queued`: `after` vivo → `espera “<título>”`; `wait === 'memory'` → `na fila · memória cheia`; `'warming'` → `na fila · iniciando outra`; `'unknown-cap'` → `na fila`; `parked` → `pausada · memória`.
- `MemoryMeter`: barra pequena com `% livre`, cor por `level` (ok neutra, tight âmbar, critical vermelha, unknown cinza "sem leitura"). Tooltip/popover lista threads (título, projeto, GB). Em `critical`, a thread mais pesada tem o botão "Interromper e retomar depois". Some quando `memory` está ausente (sem threads vivas).

- [ ] Teste puro de `threadStatus` para os cinco casos acima (arquivo de teste existente do chip ou novo `thread-chip-status.test.ts`).
- [ ] `npm run typecheck && npm test && npm run build` — passa.
- [ ] Captura sem janela (`BRANDY_HIDDEN=1`, dados de teste) do indicador nos níveis ok/tight/critical e do selo com motivo.
- [ ] Commit `feat: indicador de memória e motivo da espera na fila`.

### Task 7: Verificação final

- [ ] `npm run typecheck && npm test && npm run build` — tudo passa.
- [ ] `wc -l` dos arquivos tocados — nenhum acima de 400.
- [ ] No app (Mac): abrir 6+ threads leves num projeto e confirmar que começam escalonadas (~uma a cada amostra) e passam de 4; abrir um processo pesado (ex.: build) e ver threads seguintas em `memória cheia`; conferir o indicador.
- [ ] Atualizar `.brandyterm/memoria.md` (decisão: fila por memória global, sem teto; reserva 15%/2 GB) e o mapa (`memory-*.ts`).
- [ ] Commit `docs: memória do projeto — fila por memória`.
