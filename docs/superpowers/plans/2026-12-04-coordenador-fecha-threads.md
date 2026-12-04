# Coordenador fecha threads concluídas — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** threads com trabalho pronto fecham; só o que precisa do usuário fica em "Precisa de você".
**Architecture:** linha `CONFERIR:` não bloqueante na thread; a síntese do coordenador devolve `close`/`keep` para threads com PENDENTE; UI separa "Precisa de você" de "Concluída · conferir".
**Tech Stack:** Electron, React, TypeScript, vitest (`npm test`), `npm run typecheck`, `npm run build`.
**Spec:** `docs/superpowers/specs/2026-12-04-coordenador-fecha-threads-design.md`

## Global Constraints
- Nenhum arquivo de código acima de 400 linhas.
- Texto para o usuário em pt-BR.
- Sem commit/push sem aprovação do usuário.

## Review Focus
- Síntese que não cita uma thread pendente: ela continua pendente (teste em Task 3).
- Título no `close` que não bate com nenhuma thread: ignorado, vira nota (Task 3).
- `close` para thread em `waiting`/com aprovação: ignorado (Task 3).
- Thread fechada recebe `forward`: roda de novo e limpa `review` (Task 4).
- "validar a decisão do usuário" continua sendo pergunta; "o usuário precisa validar no app" não (Task 1).

---

### Task 1: thread termina com CONFERIR e "validar" deixa de ser pergunta
**Files:** `src/main/coordinator.ts` (threadEnding, `extractReview`), `src/main/settle.ts`, `src/shared/types.ts` (Thread.review?: string, Thread.kept?: string), `src/shared/ask-detect.ts` (ACT sem `validar`), testes em `src/main/coordinator.test.ts`, `src/main/settle.test.ts` (ou o teste existente de settle), `src/shared/ask-detect.test.ts`.
- [ ] Teste: `extractReview('...\nCONFERIR: abrir o app e ver a lista')` → `'abrir o app e ver a lista'`; `'CONFERIR: nada'` → undefined.
- [ ] Teste: settle com texto "RESUMO: x\nCONFERIR: y" → state done, resolved true, review 'y', pending undefined.
- [ ] Teste: `pendingDecision('o usuário precisa validar no app')` → undefined; `pendingDecision('aguardando sua decisão')` continua achando.
- [ ] Implementar; prompt: PENDENTE só para bloqueio real; revisar/testar/conferir vão em `CONFERIR:`. Thread no turno novo (thread-run.ts) limpa `review` e `kept`.
- [ ] `npm test` passa.

### Task 2: síntese devolve close/keep
**Files:** `src/main/coordinator.ts` (Plan.close, Plan.keep: Answer[]; PLAN_SCHEMA; parsePlan; buildSynthesisPrompt pede decisão para threads com PENDENTE).
- [ ] Teste: `parsePlan({reply:'r', close:[{threadTitle:'A',text:'olhar X'}], keep:[{threadTitle:'B',text:'falta acesso'}]}, '', installed)` → close/keep preenchidos; ausentes → `[]`.
- [ ] Teste: `buildSynthesisPrompt` de uma thread com pending contém `"close"` e `"keep"`.
- [ ] Implementar (reusa REPLY_LIST/replyList).

### Task 3: aplicar close/keep
**Files:** criar `src/main/thread-close.ts` com `applyClosings(group: Thread[], plan: Pick<Plan,'close'|'keep'>): string[]` (retorna notas); chamar em `synthesis.ts` antes de postar a mensagem; teste `src/main/thread-close.test.ts`.
- [ ] Testes: close numa thread done+pending → resolved true, pending undefined, review = text, note 'Fechada pelo coordenador'; keep → pending fica, kept = text; thread não citada inalterada; título inexistente → nota; close em thread waiting ignorado.
- [ ] Implementar com `matchThread` restrito ao grupo e a `done && pending`.

### Task 4: lista e reabrir
**Files:** `src/renderer/src/components/ThreadCard.tsx` (status), `Overview.tsx` (contagem "precisam de você"), `src/main/coordinator-rules.ts` (forward cita threads fechadas), `src/main/coordinator.ts` linha da thread mostra "fechada pelo coordenador, pode reabrir com forward" e "conferir".
- [ ] ThreadCard: done+pending → "Precisa de você" (tone wait); done+review → "Concluída · conferir"; waiting continua como está.
- [ ] Teste de rules/plan-dispatch: forward para thread done+resolved chega (já coberto por `complementable`; adicionar caso).
- [ ] `npm run typecheck && npm test && npm run build`; conferir no app.
