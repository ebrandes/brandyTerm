# Layout: trilho de projetos, menu compacto e fim do navegador interno

Data: 2026-12-04 · Branch: `claude/goofy-lamarr-9969eb`

## Por quê

A barra lateral (272 px por padrão, até 380 px) ocupa espaço útil que o chat e
a visão do projeto precisam. Ela mistura navegação (Chat geral, projetos) com
configuração e catálogo (Agentes, Plugins, Ferramentas, Conectores, Skills,
Acesso remoto, Contas, Relatório de uso). Esses catálogos ficam espalhados e
empurram uns aos outros pela rolagem.

O navegador interno não tem mais uso: por segurança não dá para importar
cookies nele, então o usuário vai usar um navegador externo pelo MCP
(browser-tools / Playwright).

## Objetivos

- Liberar a maior parte da largura da barra lateral para o conteúdo.
- Manter de relance o que pede atenção: qual projeto tem thread rodando,
  esperando resposta ou com erro (a bolinha de status de hoje).
- Dar a Agentes, Conectores, Skills, Plugins e Ferramentas um lugar fixo e
  previsível, cada um no seu, em vez de seções empilhadas na barra.
- Remover o navegador interno de ponta a ponta: tela, processo principal, IPC,
  ferramentas dadas aos agentes, espelho no celular e os testes só dele.

## Não-objetivos

- Não redesenhar o chat, a visão do projeto (Overview), o quadro (Board) nem as
  configurações (SettingsModal).
- Não mudar o que cada painel de catálogo faz: Agentes, Conectores, Skills,
  Plugins, Ferramentas, Acesso remoto e Contas mantêm comportamento e ações.
- Não criar substituto para o navegador interno: o navegador externo via MCP é
  configurado como qualquer conector, fora deste trabalho.

## Anti-objetivos (seria fracasso mesmo funcionando)

- Esconder o status dos projetos: se for preciso abrir algo para saber que uma
  thread está esperando, o layout piorou.
- Deixar algum recurso só no menu nativo: no Windows a janela usa
  `titleBarStyle: 'hidden'` e a barra de menu nativa não aparece, então o menu
  nativo é atalho, nunca o único caminho.
- Quebrar a navegação por teclado que existe hoje nas linhas de projeto (menu
  de contexto por Shift+F10/tecla de menu, F2 para renomear).

## Restrições

- Nenhum arquivo de código acima de 400 linhas (código, testes, CSS).
- Interface em pt-BR.
- macOS e Windows: no macOS os semáforos ficam em `x: 6, y: 16`,
  centralizados no trilho de 64 px, como no mockup aprovado; no Windows o
  `titleBarOverlay` ocupa a faixa de 40 px no canto direito, e a faixa
  `.titlebar` (38 px) é área de arrastar — botões ali precisam de `no-drag`.
- `npm run typecheck`, `npm test` e `npm run build` passam.
- A branch `feat/fila-memoria` (ainda não mesclada) vai trazer um medidor de
  memória (`MemoryMeter`) que seria posto na barra lateral; o layout novo
  reserva lugar para ele (ver abaixo).

## Abordagens consideradas

1. **Trilho fino de ícones + gaveta (escolhida).** Coluna de ~56 px com um
   ícone por projeto e a bolinha de status; os catálogos vão para uma gaveta
   que abre por cima do conteúdo. Ganha ~215 px e mantém o status à vista.
2. **Sem barra lateral, seletor de projeto na barra de título.** Ganha a
   largura toda, mas o status de todos os projetos some de vista — fere o
   primeiro anti-objetivo.
3. **Barra só com projetos, recolhível.** Menos mudança, mas ganha pouco
   espaço enquanto aberta e esconde o status quando fechada.

O usuário deixou a escolha comigo; fiquei com a 1, por ser a que mais organiza
visualmente sem perder o status dos projetos.

## O design

Mockup aprovado pelo usuário em 2026-12-04:
https://claude.ai/artifact/YETCoJE7WvedF3HKGYFWFf (privado). Onde o texto abaixo
e o mockup divergirem, vale o mockup.

Resumo visual do mockup: trilho de 64 px no tom `--side` mais escuro; cada
projeto num quadrado arredondado tingido com a cor do projeto (contorno mais
forte e barrinha clara na borda esquerda no ativo); conteúdo (chat + visão do
projeto) num painel com canto superior esquerdo arredondado encostado no
trilho; gaveta flutuante (~520 px, cantos 16 px, sombra) com coluna de seções
agrupadas em **Catálogo** (Agentes, Conectores, Skills, Plugins, Ferramentas),
**Trabalho** (Fila de aplicar, Arquivados) e **Sistema** (Acesso remoto,
Conta e uso), cada seção com ícone, busca no topo do conteúdo, itens com
avatar e o que pede atenção em laranja.

Atalhos: ⌘B (Ctrl+B no Windows) mostra/esconde a gaveta; ⌥⌘1…⌥⌘5 abrem
Agentes, Conectores, Skills, Plugins e Ferramentas.

### Visão geral

```
┌──┬───────────────────────────────┬──────────────┐
│●●│                               │              │  ← semáforos (macOS)
│💬│                               │              │  Chat geral
│──│                               │              │
│🚀•│          Chat                 │   Overview   │  projetos: ícone + status
│🐱 │                               │              │
│🌙•│                               │              │
│ +│                               │              │  abrir pasta
│  │                               │              │
│▤ │                               │              │  memória (reservado)
│⇅3│                               │              │  fila de aplicar (só com itens)
│☰ │                               │              │  menu (gaveta)
│⚙ │                               │              │  configurações
└──┴───────────────────────────────┴──────────────┘
```

A grade de `.app` passa de `side-w | 1px | chat | 1px | panel-w` para
`64px | chat | 1px | panel-w`. Some o `ResizeHandle` da barra lateral e a
chave `brandy:sidebar-width` deixa de ser lida.

### O trilho (`Rail`)

De cima para baixo:

- **Espaço dos semáforos** no macOS (~40 px de altura); no Windows o trilho
  começa logo abaixo da faixa de arrastar.
- **Chat geral**: ícone de balão; ativo com o mesmo realce do projeto ativo.
- **Projetos**: um botão por projeto não arquivado com o `ProjectIcon` (ícone e
  cor derivados do id) e o `ProjectStatusDot` no canto. Tooltip com o nome do
  projeto e, quando houver mais de uma máquina, o nome da máquina. Projetos
  de outra máquina ficam agrupados com um divisor fino entre máquinas; máquina
  offline fica esmaecida (como hoje). A lista rola se não couber.
- **Ações do projeto**: o mesmo menu de contexto de hoje (Renomear, Arquivar,
  Permitir tudo, Limpar contexto, Abrir pasta, Remover…), por clique direito,
  Shift+F10 ou tecla de menu. Renomear abre um campo em popover ao lado do
  ícone, em vez de edição na linha (F2 continua).
- **Abrir pasta** (`+`): mesmo que o botão de hoje; com máquinas pareadas abre
  o mesmo seletor de máquina que o cabeçalho do grupo oferece hoje.
- **Pé do trilho**, de baixo para cima: Configurações (engrenagem), Menu
  (abre a gaveta), Fila de aplicar (ícone com contador, só quando há itens;
  abre a gaveta na seção Fila) e o lugar reservado do medidor de memória.

Projetos arquivados saem do trilho e vão para a gaveta (seção Projetos).

Outros sinais que hoje ficam à vista na barra (decisões minhas, para conferir):

- **Permitir tudo**: o escudo vira um segundo selo no canto do ícone do
  projeto (oposto à bolinha de status), porque marca um projeto sem pedidos de
  aprovação e não pode sumir num tooltip.
- **Demo**: só no tooltip. O botão de remover que hoje fica sempre visível
  passa a existir só no menu de contexto, que já tem o item Remover.
- **Máquina**: o divisor entre grupos tem tooltip com o nome da máquina e,
  offline, "offline desde HH:MM". "Abrir pasta em <máquina>" fica no botão `+`.
- **Identidade do projeto**: ícone e cor continuam derivados do id, e o nome
  fica no tooltip. Se dois projetos ficarem parecidos, o tooltip desfaz a
  dúvida. Escolher o ícone fica para depois.
- **Atenção dentro da gaveta**: o botão de menu ganha uma bolinha quando
  alguma seção pede atenção (login de conector pendente, CLI de agente
  faltando, porta do acesso remoto falhou, conta bloqueada). A coluna de seções
  da gaveta marca qual é. Um resumo único (`drawer-attention.ts`) calcula isso
  a partir do estado.
- **Conta**: o anel de uso semanal da conta atual (o `peek` de hoje) fica no pé
  do trilho, acima da engrenagem, e abre a gaveta na seção Conta.
- **Login pendente** de conector abre a gaveta na seção Conectores, como hoje
  o painel se abre sozinho.

### A gaveta (o "menu compacto")

Painel de ~360 px que abre por cima do chat, colado ao trilho, com sombra e um
véu leve atrás. Fecha com Esc, clique no véu ou no próprio botão de menu.
Lembra a última seção aberta (`localStorage`).

Coluna estreita de seções à esquerda da gaveta, cada uma com ícone e nome; o
conteúdo da seção ocupa o resto:

| Seção | Conteúdo (componente de hoje, reaproveitado) |
|---|---|
| Agentes | `AgentsSection` |
| Conectores | `ConnectorsSection` |
| Skills | `ProjectSkillsPanel` do projeto aberto; sem projeto local, `UserPluginsPanel` (como hoje) |
| Plugins | `PluginSection` kind `plugin` com as `PluginRow` |
| Ferramentas | `PluginSection` kind `tool` |
| Fila de aplicar | `ApplyQueuePanel` |
| Projetos | `ArchivedProjects` |
| Acesso remoto | `RemotePanel` |
| Conta | `AccountsPanel` e o botão de Relatório de uso |

Os painéis de hoje são seções recolhíveis (`SideSection`). Dentro da gaveta
cada seção mostra um painel só, já aberto: o cabeçalho recolhível dá lugar ao
título da seção da gaveta, mantendo resumo e ações do cabeçalho.

Logo e versão (`Logo`, `VersionBadge`) vão para o topo da coluna de seções da
gaveta.

### Menu nativo (`src/main/app-menu.ts`)

Hoje o app usa o menu padrão do Electron. Passa a ter menu próprio:

- **BrandyTerm** (macOS): Sobre, Configurações… (⌘,), serviços, ocultar, sair.
- **Arquivo**: Abrir pasta… (⌘O), Chat geral.
- **Editar**: papéis padrão (desfazer, refazer, recortar, copiar, colar,
  selecionar tudo) — sem eles copiar/colar para de funcionar no macOS.
- **Ver**: Agentes, Conectores, Skills, Plugins, Ferramentas, Acesso remoto,
  Conta — cada item abre a gaveta na seção certa; recarregar e
  ferramentas de desenvolvedor só em desenvolvimento; zoom e tela cheia.
- **Janela**: papéis padrão.

Os itens mandam um evento ao renderer (canal novo `menu:open`, push do main
para a janela, com a seção ou a ação). No Windows o menu continua definido
para os atalhos funcionarem, mesmo sem a barra visível.

### Medidor de memória

O trilho reserva um slot acima do botão de menu (`<RailSlot id="memory">`
vazio nesta branch). Quando `feat/fila-memoria` entrar, o `MemoryMeter` vai
nesse slot em versão compacta (barra vertical ou anel com a porcentagem, e o
detalhe no tooltip). Fica anotado para quem mesclar a outra branch.

### Remoção do navegador interno

Sai tudo o que só existe para ele:

- **Processo principal**: a pasta `src/main/browser/` inteira (visão das abas,
  importação de senhas e cookies do Chrome, preenchimento, emulação, espelho
  para o celular, ferramentas dos agentes e seus testes) e a fiação em
  `src/main/index.ts`, incluindo a chave
  `disable-backgrounding-occluded-windows`, que existe só para o espelho.
- **Ferramentas dos agentes**: as 13 ferramentas `browser_*` do gateway
  "brandy" (`connectors/browser-tools.ts` e testes), a operação `browser` do
  gateway, e as referências nos adaptadores Claude e Codex e no texto de
  atividade ("Navegador:").
- **IPC**: os canais `browser:*`, `browser:mirror-*` e `remote:set-browser`, a
  regra remota `browser`, a API `browser` do preload e `setBrowser`.
- **Shared**: `browser-types`, `browser-devices`, `browser-emulation`,
  `browser-shortcuts`, `remote/mirror` e testes.
- **Renderer**: `components/browser/` e o `BrowserDock` no Overview;
  `browser-links.ts`. Links web nas mensagens passam a abrir sempre no
  navegador externo; some o item "Abrir no navegador interno".
- **Celular**: a tela de espelho e seus helpers, a rota `browser`, os botões
  "Navegador" e o banner que fala dele.
- **Permissão por dispositivo**: o campo `browser` do dispositivo confiável e o
  interruptor "Navegador" na lista de dispositivos. Arquivos `trusted.json`
  antigos com esse campo continuam carregando (o campo é ignorado).
- **Dados já salvos (decisão do usuário: apagar na atualização)**: na
  primeira abertura depois da atualização, um passo de limpeza no main apaga
  `userData/browser-passwords.json`, os dados da partição de sessão do
  navegador (cookies, armazenamento, cache — `session.fromPartition(<PARTITION>)
  .clearStorageData()` e `clearCache()`, depois a pasta da partição em
  `userData/Partitions/`) e a pasta de capturas de tela das ferramentas do
  navegador. O passo roda de novo enquanto algo restar e não quebra a
  abertura se falhar (só registra no log). O nome da partição e o caminho das
  capturas ficam como constantes nesse módulo de limpeza, com teste.
- **Docs**: as notas de pesquisa sobre o navegador ficam como histórico; o
  `docs/remote-mobile.md` perde a parte do espelho.

## Adendo: ícone do projeto (aprovado no mockup, quadro "Ícone do projeto")

O ícone sorteado de uma lista fixa sai. Cada projeto mostra o primeiro que
existir, nesta ordem:

1. **O que o dono escolheu** em "Mudar ícone…" (menu de contexto do projeto):
   iniciais (texto editável, até 2 caracteres), logo da pasta, uma imagem
   própria (PNG, SVG, JPG, WebP, ICO) ou um ícone da lista atual, mais a cor
   (as 8 `--proj-N`). "Voltar ao automático" apaga a escolha.
2. **Logo achado na pasta do projeto**, na ordem: `logo.svg`, `logo.png`,
   `icon.svg`, `icon.png`, `public/logo.svg`, `public/logo.png`,
   `public/favicon.svg`, `public/favicon.png`, `public/favicon.ico`,
   `assets/logo.svg`, `assets/logo.png`, `assets/icon.svg`, `assets/icon.png`,
   `build/icon.png`, `resources/icon.png`. Fundo neutro, para o logo manter as
   cores dele.
3. **Iniciais com cor** (padrão). Duas letras: com separador (espaço, `-`,
   `_`, `.`), a primeira letra das duas primeiras palavras em maiúscula
   ("vivo-p3" → "VP"); sem separador, a primeira em maiúscula e a segunda em
   minúscula ("brandyTerm" → "Br"). A cor continua a mesma de hoje
   (`projectLook(id).color`).

Ponto de status, escudo de "Permitir tudo", pílula do ativo e esmaecido de
máquina offline não mudam. Projetos de outra máquina usam iniciais e não
oferecem "Mudar ícone…" (o logo remoto fica para depois). A imagem própria é
copiada para os dados do app (sobrevive se a pasta mudar). O renderer nunca lê
arquivo do disco: o main devolve a imagem pronta para exibir.

## Deixado para quem implementar

- Medidas finas (largura exata do trilho entre 52 e 60 px, tamanho dos ícones,
  sombra e animação da gaveta), seguindo as variáveis de tema existentes.
- Como dividir arquivos para ficar abaixo de 400 linhas (`Rail.tsx`,
  `RailProject.tsx`, `Drawer.tsx`, `drawer-sections.ts`, CSS próprio).
- O que fazer com componentes e CSS da barra que ficarem sem uso: remover.
- O breakpoint estreito (`max-width: 1150px`) passa a ser trilho + chat.
