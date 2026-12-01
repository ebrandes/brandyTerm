# Perguntas das threads e acompanhamento: antes e depois (2026-11-29)

Objetivo: o usuário decidir e acompanhar tudo pelo coordenador, sem precisar responder "Não entendi".

Os textos de **antes** são reais, do estado local do app, no projeto BrandyTerm (alguns encurtados com "…").
Os **depois** são ilustrativos. Os campos das perguntas e as linhas por thread foram gerados pelas funções reais
(`extractQuestion`, `missingParts`, `enrichQuestion`, `threadLine`) sobre dados reconstruídos dos casos.
O que seria escrito por um modelo (a pergunta completada pela thread e a resposta do coordenador) foi escrito à mão:
nenhum modelo foi chamado.

## O que mudou no formato

- A thread passa a escrever `CONTEXTO:`, e por pergunta `MOTIVO:`, `PERGUNTA:`, `OPCOES:` e `EFEITOS:`. A recomendada continua com `*` e em primeiro; o passo a passo de várias perguntas continua.
- Se faltar algo, o app pede à thread, uma vez e em modo de leitura, que complete a pergunta. Só depois publica o cartão (limite de 90 s).
- Se ela não completar, o app preenche o contexto com o que sabe e avisa que o motivo não foi explicado. Efeito de opção nunca é inventado.
- Aprovações da fila e threads sem sessão não voltam para a thread: só são completadas pelo app.
- O cartão mostra: thread e objetivo, o que ela estava fazendo, pergunta, por que precisa de você e o efeito de cada opção.

## Exemplo 1: pergunta pobre, completada pelo app

Thread "Acesso remoto pelo celular (QR + código)".

**Antes** (real, o cartão trazia só isto):

> Quer acesso fora da rede local?
> 1. Tailscale (recomendada) · 2. Cloudflare Tunnel · 3. só LAN

Faltando, segundo a conferência: linha CONTEXTO, linha MOTIVO e linha EFEITOS.
Primeiro o pedido volta para a thread.

**Depois (ilustrativa, no pior caso: a thread não completou)**

> **Thread "Acesso remoto pelo celular (QR + código)"**
> Objetivo: Acompanhar e controlar o BrandyTerm pelo celular
> **O que ela estava fazendo:** Tarefa em andamento: Conferir a página no celular. Antes de perguntar, escreveu: O pareamento por QR e por código funciona na rede local. Fora dela o celular não alcança o computador.
> **Quer acesso fora da rede local?**
> **Por que precisa de você:** A thread não explicou o motivo. Ela parou e só continua depois da sua resposta.
> 1. Tailscale (recomendada) · 2. Cloudflare Tunnel · 3. só LAN
> A thread não disse o que muda em cada opção.

## Exemplo 2: pergunta de thread no formato completo

Thread "Antigravity: adaptador e instalar/atualizar".

**Antes** (real, o cartão):

> Posso copiar as mudanças sem commit da pasta principal para um commit-base na worktree ../brandyTerm-wt-agy-adapter?
> 1. Sim, copiar para um commit-base na worktree (recomendada) · 2. Não, eu faço commit na main antes

**Depois (ilustrativa, com a thread seguindo o novo formato)**

> **Thread "Antigravity: adaptador e instalar/atualizar"**
> Objetivo: fazer o BrandyTerm usar o Antigravity, que hoje aparece "sem adaptador"
> **O que ela estava fazendo:** Eu ia criar uma cópia separada do projeto para o adaptador do Antigravity, sem mexer na sua pasta.
> **Posso copiar para essa cópia as mudanças que ainda não têm commit na pasta principal?**
> **Por que precisa de você:** Uma cópia feita do último commit não teria o aviso "sem adaptador" que vou corrigir.
> 1. Sim, copiar para um commit-base na cópia (recomendada). *Começo já; sua pasta e a main ficam como estão*
> 2. Não, eu faço commit na main antes. *Fico parada até você fazer o commit*

## Exemplo 3: "como está?"

**Antes** (real): o usuário escreveu "esta meio confuso nosso brandyterm, nao consigo entender o que esta acontecendo nas threads exatamente, o coordenador nao me passa informacoes suficientes, as vezes vem perguntas que tenho que respond…".
Em outro pedido, a resposta real do coordenador sobre o trabalho era só um anúncio:

> Criei duas threads.
> 1. **Plano Gemini/Antigravity + orquestrador:** ela monta o plano completo, sem implementar nada ainda. …
> 2. **Botões na decisão pendente:** quando a pergunta da thread for uma aprovação da fila, o cartão vai mostrar …

**Depois** (cenário realista, não é uma conversa real). O coordenador passa a receber uma linha assim por thread (saída real de `threadLine`):

```text
- "Chat geral sem projeto" (Claude, AGUARDANDO O USUÁRIO) · objetivo: Um chat sem projeto que responde ou encaminha ao coordenador · fazendo agora: parada, esperando resposta. Antes: Escrevi e revisei o documento de design do chat geral. · pergunta: Aprova o design para eu implementar? (por quê: A implementação só começa com o design aprovado.) [opções: Aprovo, pode implementar (recomendada) → Faço o plano e implemento numa cópia separada | Quero ajustar (digo o quê) → Reviso o documento com o seu ajuste antes de programar] · precisa de você: responder
- "Instalar plugins pela interface" (Claude, running) · objetivo: Botão para instalar plugins, ferramentas e skills · fazendo agora: Criar a janela de adicionar por URL ou pasta · já mudou: tarefas concluídas: Ler como o app carrega plugins; arquivos alterados: src/main/plugins.ts · a seguir: Testar ligar, desligar e remover
(node:17420) [MODULE_TYPELESS_PACKAGE_JSON] Warning: Module type of file://<worktree>/src/shared/ask-question.ts is not specified and it doesn't parse as CommonJS.
Reparsing as ES module because module syntax was detected. This incurs a performance overhead.
To eliminate this warning, add "type": "module" to <worktree>/package.json.
(Use `node --trace-warnings ...` to show where the warning was created)
```

**Resposta ilustrativa ao "como está?"**

> **Chat geral sem projeto**
> - **Fazendo agora:** parada, esperando sua resposta.
> - **Já mudou:** escreveu e revisou o documento de design.
> - **A seguir:** com a aprovação, faz o plano e implementa numa cópia separada.
> - **Falta ou precisa de você:** aprovar o design (recomendado: aprovar, e ela começa a implementar) ou pedir ajuste, e ela revisa antes de programar.
>
> **Instalar plugins pela interface**
> - **Fazendo agora:** criando a janela de adicionar por URL ou pasta.
> - **Já mudou:** entendeu como o app carrega plugins; alterou o arquivo dos plugins.
> - **A seguir:** testar ligar, desligar e remover.
> - **Falta ou precisa de você:** nada de você agora.

## Tamanho dos prompts

Medido com `node scripts/prompt-size.ts --memory <memória do projeto>` (memória: 7740 caracteres nas duas medições). "Antes" é a base com os dois commits da fila.

| prompt | antes: chars | antes: tokens | depois: chars | depois: tokens | variação (chars) |
|---|---|---|---|---|---|
| coordenador Claude, sessão nova | 18097 | 5171 | 19389 | 5540 | +1292 |
| coordenador Claude, retomado | 4758 | 1359 | 5304 | 1515 | +546 |
| coordenador Claude, soma de 20 turnos | 108499 | 31000 | 120165 | 34333 | +11666 |
| coordenador Claude, reenviado total | 1265960 | 361703 | 1395540 | 398726 | +129580 |
| coordenador Claude, média | 63298 | 18085 | 69777 | 19936 | +6479 |
| coordenador Codex, sessão nova | 18099 | 5171 | 19391 | 5540 | +1292 |
| coordenador Codex, retomado | 12094 | 3455 | 13386 | 3825 | +1292 |
| coordenador Codex, soma de 20 turnos | 247885 | 70824 | 273725 | 78207 | +25840 |
| coordenador Codex, reenviado total | 2659840 | 759954 | 2931160 | 837474 | +271320 |
| coordenador Codex, média | 132992 | 37998 | 146558 | 41874 | +13566 |
| thread Claude | 8406 | 2402 | 8699 | 2485 | +293 |
| thread Codex | 8379 | 2394 | 8672 | 2478 | +293 |
| thread Antigravity | 7071 | 2020 | 7364 | 2104 | +293 |
| fase de plano | 7306 | 2087 | 7599 | 2171 | +293 |
| execução de plano | 8636 | 2467 | 8929 | 2551 | +293 |
| síntese, parte fixa | 1657 | 473 | 1657 | 473 | +0 |
| síntese de 3 threads | 7441 | 2126 | 7441 | 2126 | +0 |
| relatório curto | 421 | 120 | 421 | 120 | +0 |
| relatório completo | 450 | 129 | 450 | 129 | +0 |

| prefixo comum | antes: chars / tokens | depois: chars / tokens |
|---|---|---|
| coordenador Claude | 7344 / 2098 | 8090 / 2311 |
| coordenador Codex | 7346 / 2099 | 8092 / 2312 |
| thread Claude | 3410 / 974 | 3703 / 1058 |
| thread Codex | 3383 / 967 | 3676 / 1050 |
| thread Antigravity | 2075 / 593 | 2368 / 677 |
| fase de plano | 2310 / 660 | 2603 / 744 |

- O custo sobe: cerca de 1.290 caracteres numa sessão nova do coordenador e 550 por turno retomado no Claude (1.290 no Codex). Cada thread ganha 293.
- As regras do coordenador continuam em texto fixo; o prefixo comum cresceu junto, então segue reaproveitável pelo cache.
- Quando a pergunta vem incompleta há um turno extra da thread, que não aparece na tabela e não teve o custo medido.

## Limites

- Nada foi testado com modelos reais: não se sabe com que frequência as threads já mandam a pergunta completa, nem a qualidade do que reescrevem.
- Os cartões do computador e do celular não foram vistos na tela; o projeto não tem testes de renderização.
- A explicação das opções depende da thread. Sem ela, o cartão diz que não foi informado.
- O pedido de aprovação em threads de skill continua com o texto próprio e mais curto; o preenchimento pelo app cobre o que faltar.
