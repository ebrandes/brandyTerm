# Chat geral: plano de implementação

> Execução nativa (inline), test-first. Passos em `- [ ]`.

**Goal:** chat fora de projeto que responde, encaminha ao coordenador e propõe abrir/clonar com confirmação.
**Architecture:** o modelo roda sem ferramentas e devolve `{reply, project?, repo?}`; código puro decide a rota; o main executa propostas guardadas no estado.
**Tech Stack:** Electron, React, TypeScript, `node --test`.
**Spec:** `docs/superpowers/specs/2026-11-27-chat-geral-design.md`

## Global Constraints
- Nenhum arquivo de código acima de 400 linhas. Tema Brandy Flat. Não tocar `~/.claude` nem `~/.codex`.
- O renderer manda só id da proposta e índice; caminho, URL e destino vêm do estado do main.
- Canais `general:*` são `deny` para máquinas pareadas. Módulos `general-*` não importam `settings.ts` nem `electron`.

## Review Focus
URL inventada ou parecida com a escrita; clique duplo em Confirmar; Parar durante o clone; arquivo morto ilegível (não sobrescrever); nome de projeto citado sem intenção.

- [ ] **1. Codex travado:** `RunOpts.locked`; `codexArgs` acrescenta as flags verificadas e ignora ganchos. Teste em `codex-args.test.ts`.
- [ ] **2. Tipos e rota:** `shared/general-chat.ts`; `general-route.ts` (`parseDecision`, `validRepoUrl`, `mentioned`, `decideRoute`) + teste.
- [ ] **3. Disco:** `general-actions.ts` (`findFolders`, `cloneDest`, `cloneRepo`) e `general-archive.ts` + testes.
- [ ] **4. Orquestração:** `general-prompt.ts`, `general-chat.ts` (`createGeneralChat(host)`, `generalRunOpts`) + teste.
- [ ] **5. Fiação:** store, engine, IPC, canais, preload, api; testes de canais.
- [ ] **6. Tela:** `GeneralChat.tsx`, `GeneralCards.tsx`, `general-chat.css`, item na barra lateral, `App.tsx`.
- [ ] **7. Verificar:** `npm run typecheck && npm run build && npm test`; limite de 400 linhas.

## Desvio do spec
Antigravity não retoma sessão (cada execução nasce numa pasta temporária nova): recebe as últimas linhas em toda mensagem.
