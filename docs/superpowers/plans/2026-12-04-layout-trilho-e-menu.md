# Layout com trilho, gaveta e fim do navegador interno — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar a barra lateral por um trilho de ícones de 64 px + uma gaveta flutuante com as seções de catálogo, criar o menu nativo do app e remover o navegador interno de ponta a ponta (inclusive os dados dele no disco).

**Architecture:** Primeiro sai o navegador (ferramentas dos agentes, depois tela/IPC/espelho, depois limpeza dos dados). Depois entram modelos puros testáveis (itens do trilho, seções da gaveta, sinais de atenção), os componentes `Rail` e `Drawer` reaproveitando os painéis de hoje dentro da gaveta, e o menu nativo que manda `menu:open` para a janela.

**Tech Stack:** Electron, React + TypeScript, electron-vite, testes `node --test` em `src/**/*.test.ts`, ícones `lucide-react`.

**Spec:** `docs/superpowers/specs/2026-12-04-layout-trilho-e-menu-design.md` (mockup aprovado: https://claude.ai/artifact/YETCoJE7WvedF3HKGYFWFf — onde divergir do texto, vale o mockup).

## Global Constraints

- Nenhum arquivo de código (inclui testes e CSS) acima de 400 linhas; linhas longas não valem como atalho.
- Textos de interface em pt-BR.
- macOS: semáforos em `x: 6, y: 16` (centralizados no trilho de 64 px, como no mockup aprovado); Windows: `titleBarOverlay` de 40 px e faixa `.titlebar` (38 px) arrastável — todo botão nessa faixa precisa de `-webkit-app-region: no-drag`.
- Cores só por variáveis de tema (`themes/no-fixed-colors.test.ts` falha com cor fixa).
- Commit a cada tarefa; nada de push.
- `npm run typecheck`, `npm test`, `npm run build` passam ao fim de cada tarefa.

## Review Focus

1. Usuário com 15+ projetos em duas máquinas: o trilho rola sem empurrar o pé (memória, fila, menu, configurações, conta) para fora da tela.
2. Atalho ⌘B / ⌥⌘N com foco no campo de mensagem: abre a gaveta sem inserir caractere no rascunho.
3. Primeira abertura depois da atualização sem nenhum dado do navegador no disco: a limpeza não lança erro nem atrasa a janela.
4. Projeto arquivado aberto por notificação (`goTo` revela arquivado): o trilho mostra o projeto enquanto ele estiver aberto, como a barra faz hoje.
5. Janela estreita (≤ 1150 px): trilho + chat, a gaveta continua abrindo por cima e cabe na largura.

---

### Task 1: Tirar as ferramentas `browser_*` dos agentes

**Files:**
- Delete: `src/main/connectors/browser-tools.ts`, `src/main/connectors/browser-tools.test.ts`, `src/main/connectors/gateway-browser.test.ts`, `src/main/browser/agent*.ts` (incl. `agent.test.ts`, `agent-fake.ts`), `src/main/browser/shots-dir.ts`, `src/main/browser/shots-dir.test.ts`
- Modify: `src/main/connectors/gateway.ts` (import l.8, `BASE_TOOLS` l.110, fallback `browserRequest` l.119 → `null`, caso `browser_screenshot`/`imageReply` l.134 — remova `imageReply` se ficar sem uso), `src/main/connectors/gateway-protocol.ts` (import l.7, `'browser'` no `op` l.13, `GATEWAY_TOOL_NAMES` l.160), `src/main/connectors/boot.ts` (opção `browser` l.47-48, dispatch l.141), `src/main/connectors/index.ts` l.12, `src/main/connectors/gateway.test.ts` (l.10, 50, 60), `src/main/adapters/claude-sdk.ts` (l.13, 32), `codex-approval.ts` (l.1, 11), `codex-events.ts` (l.3; tirar `!isBrowserTool` l.44), `claude-events.ts` (l.98-99), `codex-allow-all.test.ts`, `codex-args.test.ts`, `src/shared/plain-activity.ts` l.41 + teste l.35, `src/main/index.ts` (`agentBrowser` l.257 e seu import)
- Não tocar: `adapters/codex-lock.ts` (desliga recursos do próprio Codex), `connectors/safe-cipher.ts`, `secrets.ts`, `socket-sweep.ts`, `thread-events.ts`.

**Interfaces:** Produces: gateway sem a operação `browser`; `GwOp` passa a não incluir `'browser'`.

- [ ] **Step 1: Ajustar os testes que listam ferramentas** — em `gateway.test.ts` a lista esperada de `BASE_TOOLS`/`GATEWAY_TOOL_NAMES` não tem nenhum nome começando com `browser_`; acrescente `assert.ok(!GATEWAY_TOOL_NAMES.some((n) => n.startsWith('browser_')))`.
- [ ] **Step 2: Rodar** `node --test src/main/connectors/gateway.test.ts` — Expected: FAIL (ainda há `browser_*`).
- [ ] **Step 3: Apagar e editar os arquivos listados.** Uma chamada `mcp__brandy__browser_*` vinda de sessão antiga cai no caminho de ferramenta desconhecida que o gateway já tem.
- [ ] **Step 4: Rodar** `npm run typecheck && npm test` — Expected: PASS.
- [ ] **Step 5: Commit** `git commit -m "refactor: agentes deixam de ter as ferramentas do navegador interno"`

### Task 2: Tirar o navegador interno, o espelho no celular e o IPC dele

**Files:**
- Delete: o resto de `src/main/browser/` (a pasta inteira), `src/shared/browser-types.ts`, `browser-devices.ts`(+test), `browser-emulation.ts`(+test), `browser-shortcuts.ts`(+test), `src/shared/remote/mirror.ts`, `src/renderer/src/components/browser/` (pasta), `src/renderer/src/browser-links.ts`(+test), `src/renderer/src/mobile/{BrowserMirror.tsx,MirrorScreen.tsx,MirrorKeyboard.tsx,use-mirror.ts,use-zoom.ts,mirror-gestures.ts,mirror-zoom.ts,mirror-zoom.test.ts}`
- Modify:
  - Main: `src/main/index.ts` (imports l.59-61, chave `disable-backgrounding-occluded-windows` l.84-86, `registerBrowserIpc`/`registerMirrorIpc` l.222-223), `src/main/rpc/channels.ts` (canais `browser:*` l.128-153, `remote:set-browser` l.157, `REMOTE_ONLY` l.178), `src/main/rpc/registry.ts` (regra `'browser'` l.4, 9, 29)
  - Remoto: `remote/trust.ts` (l.29 mantém o spread, tira o campo; l.63, 70; `setBrowser` l.105-108), `remote/host-pairing.ts:42`, `remote/hosts.ts:207`, `remote/server.ts` (l.162, 282), `remote/client-ipc.ts:95`; testes `server-phone.test.ts:70-79`, `host-filter.test.ts:110-112`, `view-ipc.test.ts:39`, `hosts-mutual.test.ts:66`
  - Preload e shared: `src/preload/index.ts` (objeto `browser` l.119-139, `setBrowser` l.167), `src/shared/api.ts` (l.6, 183-184, 210), `src/shared/remote/scope.ts` l.35-36, `src/shared/remote/machine.ts` l.41-42
  - Renderer: `components/Overview.tsx` (l.6, 43-45 `BrowserDock`), `components/MessageLinks.tsx` (l.6; `WebLink` l.125-136 abre sempre por `window.open`; some "Abrir no navegador interno"), `components/RemoteDevices.tsx` l.43-47, `components/RemoteDeviceRow.tsx` l.11, 20, 33
  - Celular: `mobile/App.tsx` (l.5, 27), `mobile/nav.ts:11`, botões "Navegador" em `mobile/Projects.tsx:31`, `ProjectView.tsx:35`, `ThreadView.tsx:49` e banner l.57, `mobile/screens.css` (.m-mirror), `mobile/mobile-core.test.ts` (testes de `mirror-gestures`), comentário `mobile/link.ts:83`
  - Docs: tirar a parte do espelho de `docs/remote-mobile.md`.

**Interfaces:** Produces: `TrustedDevice` sem `browser`; `BrandyApi` sem `browser` e `setBrowser`; `RemoteRule` sem `'browser'`.

- [ ] **Step 1: Teste de compatibilidade do `trusted.json`** em `remote/trust.test.ts` (crie se não houver): `loadTrust` de um arquivo com `{"devices":[{…,"browser":true}]}` carrega o dispositivo sem erro e o objeto resultante não precisa do campo.
- [ ] **Step 2: Rodar** e ver passar já (garante que a remoção não quebra); manter.
- [ ] **Step 3: Apagar e editar o listado.** `registry.test.ts` exige preload e `RULES` em sincronia: tire os dois juntos.
- [ ] **Step 4: Link web** — `WebLink` fica sem lógica própria (só `window.open`); não ganha teste unitário, é conferido no app na Task 8.
- [ ] **Step 5: Rodar** `npm run typecheck && npm test && npm run build` — Expected: PASS; `grep -rn "browser:" src/main/rpc src/preload` vazio.
- [ ] **Step 6: Commit** `git commit -m "refactor: remove o navegador interno, o espelho no celular e o IPC dele"`

### Task 3: Apagar os dados antigos do navegador na abertura

**Files:**
- Create: `src/main/browser-cleanup.ts`, `src/main/browser-cleanup.test.ts`
- Modify: `src/main/index.ts` (chamar depois de `app.whenReady`, sem `await` bloqueando a janela)

**Interfaces:**
- Produces: `export const OLD_PARTITION = 'persist:brandy-browser'`; `export function leftovers(userData: string, names: string[]): string[]` (caminhos absolutos a apagar: `browser-passwords.json`, `Partitions/brandy-browser`, toda entrada `browser-shots-<n>`); `export async function cleanBrowserData(userData: string, deps: { list(dir: string): string[]; remove(path: string): void; clearPartition(): Promise<void>; log(msg: string): void }): Promise<void>`

- [ ] **Step 1: Testes** — `leftovers('/u', ['browser-passwords.json','browser-shots-12','browser-shots-99','settings.json','Partitions'])` contém `/u/browser-passwords.json`, `/u/browser-shots-12`, `/u/browser-shots-99`, `/u/Partitions/brandy-browser` e não contém `/u/settings.json`; `cleanBrowserData` com `remove` que lança: não rejeita e chama `log` uma vez por falha; com lista vazia: não chama `clearPartition` nem `remove`.
- [ ] **Step 2: Rodar** `node --test src/main/browser-cleanup.test.ts` — FAIL.
- [ ] **Step 3: Implementar.** `clearPartition` em `index.ts` = `session.fromPartition(OLD_PARTITION).clearStorageData()` + `.clearCache()`, chamado só se a pasta `Partitions/brandy-browser` existe (antes de removê-la). `remove` = `rmSync(p, { recursive: true, force: true })`. Roda a cada abertura; quando nada sobra, não faz nada.
- [ ] **Step 4: Rodar** os testes — PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** `git commit -m "feat: apaga senhas, cookies e capturas do navegador interno antigo"`

### Task 4: Modelos puros do trilho e da gaveta

**Files:**
- Create: `src/renderer/src/rail-items.ts`(+test), `src/renderer/src/drawer-sections.ts`(+test), `src/renderer/src/drawer-attention.ts`(+test)

**Interfaces:**
- Consumes: `MachineGroup` de `machine-groups.ts`, `showGroups`; `AppState`.
- Produces:
  - `type RailItem = { kind: 'project'; project: Project; tip: string } | { kind: 'machine'; id: string; tip: string }`; `export function railItems(groups: MachineGroup[], revealedId?: string): RailItem[]` — um `machine` antes de cada grupo só quando `showGroups(groups)`; `tip` do projeto = nome, + ` · <máquina>` quando agrupado, + ` · demo` se demo; tip da máquina offline = `<nome> — offline desde HH:MM` (mesmo texto que `MachineGroupHead` usa hoje); arquivados fora, exceto `revealedId`.
  - `export type SectionId = 'agentes'|'conectores'|'skills'|'plugins'|'ferramentas'|'fila'|'arquivados'|'remoto'|'conta'`; `export const SECTIONS: { id: SectionId; label: string; group: 'Catálogo'|'Trabalho'|'Sistema'; accel?: string }[]` na ordem do mockup, rótulos `Agentes, Conectores, Skills, Plugins, Ferramentas, Fila de aplicar, Arquivados, Acesso remoto, Conta e uso`, `accel` `Alt+CmdOrCtrl+1…5` nas cinco primeiras; `export function isSection(x: unknown): x is SectionId`.
  - `export function attention(s: AppState): SectionId[]` — usa as MESMAS condições que os painéis usam hoje para avisar: login pendente (`ConnectorsSection` `logins.length > 0`), agente com aviso no cabeçalho (`AgentsSection` / `side-summary.ts` `readyLabel`), falha do acesso remoto (`RemotePanel`), conta bloqueada (`AccountsPanel`). Extraia cada condição para uma função exportada no arquivo de lógica do painel (ou em `drawer-attention.ts`) e faça o painel usar a mesma função.
- [ ] **Step 1: Testes** — `railItems` com 2 grupos (um offline) devolve `machine, p, p, machine, p` e o tip offline; com 1 grupo, nenhum `machine`; arquivado só aparece quando `revealedId` bate. `SECTIONS.map(s => s.id)` igual à ordem acima; `isSection('fila')` true, `isSection('browser')` false. `attention` com estado que tem login pendente contém `'conectores'`; estado limpo devolve `[]`.
- [ ] **Step 2: Rodar** — FAIL. **Step 3: Implementar.** **Step 4: Rodar** — PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: modelos do trilho, das seções da gaveta e dos avisos"`

### Task 5: Gaveta (`Drawer`) com os painéis de hoje

**Files:**
- Create: `src/renderer/src/components/Drawer.tsx`, `DrawerNav.tsx`, `drawer.css`, `src/renderer/src/useDrawer.ts`(+ `drawer-state.ts` puro com teste)
- Modify: `components/SideSection.tsx` (modo plano por contexto), `plugins/PluginSection.tsx` se precisar

**Interfaces:**
- Consumes: `SECTIONS`, `attention` (Task 4); painéis `AgentsSection`, `ConnectorsSection`, `ProjectSkillsPanel`/`UserPluginsPanel`, `PluginSection`+`PluginRow` (mover `PluginRow` de `Sidebar.tsx` para `plugins/PluginRow.tsx`), `ApplyQueuePanel`, `ArchivedProjects`, `RemotePanel`, `AccountsPanel`, `UsageReportButton`, `Logo`, `VersionBadge`.
- Produces: `export const SideFlat = createContext(false)` em `SideSection.tsx` — com `true` o cabeçalho não recolhe, o corpo fica sempre aberto e o título some (a gaveta mostra o seu); resumo, `actions` e `tools` continuam. `useDrawer(): { section: SectionId | null; open(id?: SectionId): void; close(): void; toggle(): void }` — lembra a última seção em `localStorage['brandy:drawer-section']`, padrão `agentes`. `<Drawer state={AppState} project={Project|undefined} general={boolean} drawer={ReturnType<typeof useDrawer>} />`.
- Comportamento: painel flutuante 520 px à direita do trilho (top/bottom 12 px, raio 16, sombra), véu atrás que fecha no clique; Esc fecha (listener só enquanto aberta, ignora Esc com modal aberto); foco vai para a seção ao abrir e volta ao botão de menu ao fechar; coluna de seções 180 px agrupada (Catálogo/Trabalho/Sistema), com ícone lucide (`Bot, Plug, Sparkles, Puzzle, Wrench, GitMerge, Archive, Smartphone, User`), bolinha laranja (`--amber`) nas seções de `attention`, contador na Fila; busca no topo do conteúdo filtra as linhas por texto (filtro por DOM `textContent` dentro do corpo; esconde `[data-row]` sem a palavra — marque as linhas de cada painel com `data-row`) — se custar mais de 30 linhas, deixe a busca para depois e anote no relatório.
- [ ] **Step 1: Teste de `drawer-state.ts`** (`next(state, action)` puro): `toggle` de fechado abre na última seção; `open('fila')` grava `fila` como última; `close` mantém a última.
- [ ] **Step 2: Rodar** — FAIL. **Step 3: Implementar** estado, hook e componentes. **Step 4:** `npm run typecheck && npm test` — PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: gaveta com as seções de catálogo, trabalho e sistema"`

### Task 6: Trilho (`Rail`) no lugar da barra lateral

**Files:**
- Create: `components/Rail.tsx`, `components/RailProject.tsx`, `components/RailFoot.tsx`, `components/rail.css`, `components/project-menu-items.ts` (itens do menu de contexto extraídos de `ProjectRow.tsx`)
- Modify: `App.tsx` (trocar `<Sidebar>` e o `ResizeHandle` do lado por `<Rail>` + `<Drawer>`; tirar `SIDE`/`useResizablePanel(SIDE)`), `styles.css` (grade `.app`: `64px minmax(0,1fr) 1px var(--panel-w)`; breakpoint 1150 px: `64px minmax(0,1fr)`), `general-chat.css`/`version-badge.css` se ficarem com regra morta
- Delete: `components/Sidebar.tsx`, `ProjectRow.tsx`, `MachineGroupHead.tsx` e CSS que só eles usavam (confira com grep antes)

**Interfaces:**
- Consumes: `railItems` (Task 4), `useDrawer`/`Drawer` (Task 5), `ProjectIcon`, `ProjectStatusDot`, `UsageRing` (`AccountsPanel.tsx`), `ProjectDialogs`/`onAsk`, `openFolder(machineId?)`.
- Produces: `projectMenuItems(p: Project, h: { rename(): void; ask(kind: ProjectAsk): void }): MenuItem[]` (mesmos itens e textos de hoje, incl. Remover); `<Rail items generalActive activeId lastSeen onGeneral onSelect onOpen onAsk onSettings drawer attention applyCount account />`.
- Trilho, de cima para baixo: espaço dos semáforos (macOS 44 px; Windows começa abaixo da faixa de 38 px), Chat geral, divisor, itens (projeto: quadrado 40 px raio 12 tingido com a cor do projeto via `projectLook`, contorno + barrinha 4 px à esquerda no ativo, `ProjectStatusDot` no canto superior direito, escudo `--amber` no inferior esquerdo se `allowAll`; máquina: divisor com ícone `Laptop` e `title`), botão `+` tracejado; a lista rola (`overflow-y:auto`) e o pé fica fixo: slot vazio `<div data-slot="memory" />` (lugar do `MemoryMeter` da `feat/fila-memoria`), Fila de aplicar (só com itens, contador), Menu (bolinha se `attention.length`), Configurações, anel da conta (`UsageRing`, abre `conta`). Tooltip próprio à direita do ícone (CSS, `role="tooltip"` + `aria-describedby`), não só `title`.
- Renomear: F2 ou item Renomear abre um popover com campo ao lado do ícone (Enter salva, Esc cancela, vazio marca inválido) — mesma lógica de `saveRename` de hoje.
- Login de conector pendente abre a gaveta em `conectores` uma vez por login novo (efeito que observa a contagem).
- [ ] **Step 1: Teste de `projectMenuItems`**: projeto remoto → `allow-all` desabilitado com texto `Só dá para mudar em <máquina>.`; demo → `clear` desabilitado; contém `remove`.
- [ ] **Step 2: Rodar** — FAIL. **Step 3: Implementar.** **Step 4:** `npm run typecheck && npm test && npm run build` — PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: trilho de projetos no lugar da barra lateral"`

### Task 7: Menu nativo e atalhos

**Files:**
- Create: `src/main/app-menu.ts`, `src/main/app-menu.test.ts`
- Modify: `src/main/index.ts` (montar o menu depois de criar a janela), `src/preload/index.ts` + `src/shared/api.ts` (`onMenu`), `App.tsx` (ouvir `onMenu`)

**Interfaces:**
- Consumes: `SECTIONS` (mova para `src/shared/drawer-sections.ts` se o main precisar importar; o renderer reexporta).
- Produces: `type MenuCommand = { open: SectionId } | { toggle: true } | { general: true } | { openFolder: true } | { settings: true }`; `export function menuTemplate(o: { mac: boolean; dev: boolean; send(c: MenuCommand): void }): MenuItemConstructorOptions[]` (sem importar `Menu`, para testar sem Electron — tipos via `import type`); push `menu:command` main → janela; `api.onMenu(cb: (c: MenuCommand) => void): () => void`.
- Menus: (macOS) BrandyTerm: `about`, Configurações… `CmdOrCtrl+,`, `services`, `hide`, `hideOthers`, `unhide`, `quit`; Arquivo: Abrir pasta… `CmdOrCtrl+O`, Chat geral; Editar: `undo redo cut copy paste pasteAndMatchStyle delete selectAll`; Ver: as nove seções (cinco primeiras com `Alt+CmdOrCtrl+1…5`), separador, Mostrar/ocultar menu `CmdOrCtrl+B`, separador, `reload`/`toggleDevTools` só com `dev`, `resetZoom zoomIn zoomOut`, `togglefullscreen`; Janela: `minimize zoom` (+ `front` no mac). No Windows sem o menu BrandyTerm; Configurações vai para Arquivo.
- [ ] **Step 1: Testes** — `menuTemplate({mac:true,dev:false,send})`: existe item `Conectores` com `accelerator 'Alt+CmdOrCtrl+2'` e clicar chama `send({open:'conectores'})`; Editar tem `role: 'paste'`; sem `toggleDevTools` quando `dev:false`; com `mac:false` o primeiro menu é Arquivo.
- [ ] **Step 2: Rodar** — FAIL. **Step 3: Implementar** (`Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate(...)))` em `index.ts`). Atalho com foco no campo de mensagem: o accelerator do menu consome a tecla antes do campo — confirmar na Task 8.
- [ ] **Step 4:** `npm run typecheck && npm test` — PASS.
- [ ] **Step 5: Commit** `git commit -m "feat: menu nativo com as seções da gaveta e atalhos"`

### Task 8: Verificação final

- [ ] `npm run typecheck && npm test && npm run build` — PASS.
- [ ] `git ls-files 'src/**' | grep -E '\.(ts|tsx|css)$' | xargs wc -l | awk '$1>400 && $2!="total"'` — vazio.
- [ ] `grep -rni "browser" src --include=*.ts --include=*.tsx | grep -vi "remote/browse\|hosts\|address-search\|codex-lock\|openExternal\|browser-cleanup\|BrowserWindow\|media-events.test"` — só sobras justificadas.
- [ ] Rodar o app (`npm run dev`) e conferir com print: trilho, gaveta em cada seção, Esc, ⌘B com foco no campo, ⌥⌘2, menu Ver, link web numa mensagem abre fora, Review Focus 1, 4 e 5.
- [ ] Atualizar a memória do projeto em `docs/` se o repositório tiver uma (commit `docs:`), e anotar na pasta de notas da sessão o slot `data-slot="memory"` para quem mesclar a `feat/fila-memoria`.

### Task 9: Ícone do projeto (iniciais, logo da pasta ou escolha própria)

Spec: "Adendo: ícone do projeto". Mockup: quadro `Icones.dc.html`.

**Files:**
- Modify: `src/renderer/src/project-look.ts` (+test) — `initials(name: string): string`; `PROJECT_ICONS` fica (vira a lista de "Ícone da lista").
- Modify: `src/shared/types.ts` — `Project.look?: ProjectLookChoice`, `type ProjectLookChoice = { kind: 'initials'; text?: string; color?: number } | { kind: 'logo'; color?: number } | { kind: 'image'; color?: number } | { kind: 'set'; icon: ProjectIconName; color?: number }` (mova `PROJECT_ICONS`/`ProjectIconName` para `src/shared/` se o main precisar validar).
- Create: `src/main/project-logo.ts` (+test) — `LOGO_CANDIDATES` (a lista do spec, nessa ordem), `findLogo(dir, deps?): string | null` (primeiro que existe, é arquivo e tem até 512 KB), `iconDataUrl(file): string | null` (data URL com o MIME pela extensão; nada acima de 512 KB).
- Modify: `src/main/project-actions.ts` + `project-actions-ipc.ts` — `setProjectLook(p, choice: unknown): ActionResult` valida (kind conhecido, `text` limpo com até 2 caracteres, `color` inteiro 1..8, `icon` da lista; `undefined` apaga); IPC `project:look`. IPC `project:pickIcon` abre o diálogo de arquivo, copia para `userData/project-icons/<projectId>.<ext>` (até 1 MB, tipos do spec), grava `look = {kind:'image'}`. IPC `project:iconImage(projectId) → string | null`: data URL da imagem própria (se `look.kind==='image'`) ou do logo achado (se automático ou `kind==='logo'`), com cache por caminho+mtime. Projeto removido apaga a imagem própria. Mantenha `RULES` do registry em sincronia com o preload.
- Modify: `src/renderer/src/components/ProjectIcon.tsx` — recebe o `Project` (ou `{id,name,path,look,remote}`) e desenha imagem, ícone da lista ou iniciais com a cor; usado no trilho e onde mais `ProjectIcon` aparece.
- Create: `src/renderer/src/components/ProjectIconPicker.tsx` (+ CSS) — popover como no mockup, aberto por "Mudar ícone…" no menu do projeto (`project-menu-items.ts`, só para projeto local, mesmo critério de "Renomear"). Enter/Salvar grava, Esc fecha com `preventDefault`, foco volta ao botão do projeto.

- [ ] **Step 1: Testes** — `initials('brandyTerm')==='Br'`, `initials('vivo-p3')==='VP'`, `initials('dedeti zap')==='DZ'`, `initials('a')==='A'`, `initials('  ')==='?'`; `findLogo` acha `public/favicon.svg` quando só ele existe, prefere `logo.svg` a `public/favicon.svg`, ignora pasta chamada `logo.png` e arquivo acima de 512 KB; `setProjectLook` recusa `color: 9`, `kind:'x'`, `icon:'naoexiste'`, corta `text` em 2 caracteres e apaga com `undefined`; `project-menu-items` tem "Mudar ícone…" para local e não para remoto.
- [ ] **Step 2: Rodar** — FAIL. **Step 3: Implementar.**
- [ ] **Step 4:** `npm run typecheck && npm test && npm run build` — PASS; nenhum arquivo acima de 400 linhas; cores só por variáveis de tema.
- [ ] **Step 5: Ver no app** (build de produção numa cópia dos dados, como na Task 8): iniciais, um projeto com `public/favicon.svg`, escolher imagem, escolher ícone da lista e cor, voltar ao automático; print.
- [ ] **Step 6: Commit** `feat: ícone do projeto com iniciais, logo da pasta ou escolha própria`
