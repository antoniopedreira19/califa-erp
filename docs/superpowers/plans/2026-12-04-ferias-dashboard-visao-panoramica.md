# Férias Dashboard — Visão Panorâmica Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Adicionar três seções novas à aba Dashboard de `/rh/ferias` — Programação por mês (acordeão), Por regional, Por líder — para responder perguntas de planejamento que hoje só a aba Colaboradores responde manualmente.

**Architecture:** Lógica de agregação em funções puras testáveis em `lib/ferias/dashboard-agregacoes.ts`; três componentes novos em `app/(app)/rh/ferias/` (um client pro acordeão, dois server); três queries novas entram no `Promise.all` que já existe em `aba-painel.tsx`. Filtros parametrizados (`regional:<id>`, `lider:<id>`, `mes:<N>`) são adicionados ao enum `FiltroKey` da aba Colaboradores.

**Tech Stack:** Next.js App Router, React Server Components, TypeScript, Supabase client (`@/lib/supabase/server`), `node:test` + `node:assert/strict` pros testes unitários (padrão já usado em `lib/ferias/*.test.ts`).

**Spec:** [docs/superpowers/specs/2026-12-04-ferias-dashboard-visao-panoramica-design.md](docs/superpowers/specs/2026-12-04-ferias-dashboard-visao-panoramica-design.md)

## Global Constraints

- **Janela:** ano vigente = `new Date().getFullYear()`.
- **Mês de atribuição:** mês (1..12) da `data_inicio` do lançamento. Lançamento que atravessa mês aparece só no mês de início.
- **Status considerados:** `pendente_aprovacao`, `aprovado`, `nf_anexada`, `enviado_financeiro`, `concluido`. Excluir `rascunho` e `reprovado`.
- **Tipos considerados:** todos (`usufruto`, `abono_combinado`, `abono_avulso`).
- **`lancado_direto_por_rh = true` entra na contagem.**
- **Regional do colaborador:** dominante = item da alocação vigente com maior `percentual_regional`; empate resolvido por `regional_nome ASC`; sem alocação → `regional_id = null`, label `"Sem regional"`.
- **Líder do colaborador:** `colaboradores.lider_id`; null → label `"Sem líder"`.
- **Performance:** queries novas entram na mesma `Promise.all` de `aba-painel.tsx`, nunca em série. Agregação roda no Node após o await (dataset ≤ ~500 linhas no horizonte previsto).
- **Linguagem:** strings visíveis ao usuário em pt-BR com acentos. Identificadores podem ficar sem acento.
- **Visual:** reutilizar padrão das seções existentes em `aba-painel.tsx` (título `text-[11px] font-bold uppercase tracking-[0.1em]`, pill colorida à esquerda, cards `shadow-soft`).
- **Links:** `<Link prefetch={false}>` em listas com 5+ itens (regra do `docs/PERFORMANCE.md`).

## Review Focus

Entradas e cenários implícitos pela spec que precisam de teste explícito:

1. **Colaborador sem alocação vigente** cai em grupo "Sem regional", não some do total. (Testado em Task 1.)
2. **Empate de alocação 50/50 entre duas regionais** resolve por `regional_nome ASC` determinístico. (Testado em Task 1.)
3. **Lançamento que atravessa mês** (`data_inicio` em julho, `data_fim` em agosto) conta só em julho. (Testado em Task 1.)
4. **Lançamento `rascunho` ou `reprovado`** nunca entra em nenhuma das três agregações. (Testado em Task 1.)
5. **Colaborador sem `lider_id`** cai em grupo "Sem líder"; contagem total bate com `agruparPorLider`. (Testado em Task 1.)

---

### Task 1: Funções puras de agregação

**Files:**
- Create: `lib/ferias/dashboard-agregacoes.ts`
- Test: `lib/ferias/dashboard-agregacoes.test.ts`

**Interfaces:**
- Consumes: tipos de `lib/types.ts` — `ColaboradorFeriasLancamento`, `ColaboradorAlocacaoItemRegional`.
- Produces:
  - `type LancamentoAgregado = Pick<ColaboradorFeriasLancamento, "id" | "colaborador_id" | "tipo" | "data_inicio" | "data_fim" | "dias" | "status">`
  - `type AgregacaoMes = { mes: number; total: number; concluidos: number; programados: number; colaboradores: Set<string>; lancamentos: LancamentoAgregado[] }`
  - `type AgregacaoRegional = { regional_id: string | null; regional_nome: string; colaboradores: number }`
  - `type AgregacaoLider = { lider_id: string | null; lider_nome: string; lider_funcao: string | null; colaboradores: number }`
  - `type AlocacaoRegionalItem = { regional_id: string; regional_nome: string; percentual: number }`
  - `function regionalDominante(itens: AlocacaoRegionalItem[]): { id: string; nome: string } | null`
  - `function agruparPorMes(lancamentos: LancamentoAgregado[], anoVigente: number): AgregacaoMes[]` — retorna 12 posições, índice `mes - 1`.
  - `function agruparPorRegional(lancamentos: LancamentoAgregado[], regionalPorColaborador: Map<string, { id: string; nome: string } | null>): AgregacaoRegional[]` — ordem por `colaboradores` desc.
  - `function agruparPorLider(lancamentos: LancamentoAgregado[], liderPorColaborador: Map<string, { id: string; nome: string; funcao: string | null } | null>): AgregacaoLider[]` — ordem por `colaboradores` desc.
  - `function filtrarLancamentosElegiveis<T extends Pick<ColaboradorFeriasLancamento, "status" | "data_inicio">>(lancamentos: T[], anoVigente: number): T[]` — filtro de status e ano.

- [ ] **Step 1: Escrever testes falhos**

```ts
// lib/ferias/dashboard-agregacoes.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  regionalDominante,
  agruparPorMes,
  agruparPorRegional,
  agruparPorLider,
  filtrarLancamentosElegiveis,
  type LancamentoAgregado,
} from "./dashboard-agregacoes";

function l(partial: Partial<LancamentoAgregado>): LancamentoAgregado {
  return {
    id: "lanc-1",
    colaborador_id: "c-1",
    tipo: "usufruto",
    data_inicio: "2026-03-10",
    data_fim: "2026-03-20",
    dias: 10,
    status: "aprovado",
    ...partial,
  };
}

test("regionalDominante — maior percentual vence", () => {
  const r = regionalDominante([
    { regional_id: "r-sp", regional_nome: "SP", percentual: 70 },
    { regional_id: "r-rj", regional_nome: "RJ", percentual: 30 },
  ]);
  assert.deepEqual(r, { id: "r-sp", nome: "SP" });
});

test("regionalDominante — empate 50/50 vence por nome ASC", () => {
  const r = regionalDominante([
    { regional_id: "r-sp", regional_nome: "SP", percentual: 50 },
    { regional_id: "r-rj", regional_nome: "RJ", percentual: 50 },
  ]);
  assert.deepEqual(r, { id: "r-rj", nome: "RJ" });
});

test("regionalDominante — lista vazia → null", () => {
  assert.equal(regionalDominante([]), null);
});

test("filtrarLancamentosElegiveis — ignora rascunho e reprovado", () => {
  const entrada: LancamentoAgregado[] = [
    l({ id: "a", status: "aprovado" }),
    l({ id: "b", status: "rascunho" }),
    l({ id: "c", status: "reprovado" }),
    l({ id: "d", status: "concluido" }),
  ];
  const r = filtrarLancamentosElegiveis(entrada, 2026);
  assert.deepEqual(r.map((x) => x.id), ["a", "d"]);
});

test("filtrarLancamentosElegiveis — fora do ano vigente sai", () => {
  const entrada: LancamentoAgregado[] = [
    l({ id: "a", data_inicio: "2025-12-31" }),
    l({ id: "b", data_inicio: "2026-01-01" }),
    l({ id: "c", data_inicio: "2026-12-31" }),
    l({ id: "d", data_inicio: "2027-01-01" }),
  ];
  const r = filtrarLancamentosElegiveis(entrada, 2026);
  assert.deepEqual(r.map((x) => x.id), ["b", "c"]);
});

test("agruparPorMes — retorna 12 posições, lançamento conta pelo mês de data_inicio", () => {
  const lanc = [
    l({ id: "a", data_inicio: "2026-03-10", data_fim: "2026-03-20" }),
    l({ id: "b", data_inicio: "2026-07-28", data_fim: "2026-08-10" }), // atravessa
    l({ id: "c", data_inicio: "2026-07-01", data_fim: "2026-07-15" }),
  ];
  const r = agruparPorMes(lanc, 2026);
  assert.equal(r.length, 12);
  assert.equal(r[2].total, 1); // março
  assert.equal(r[6].total, 2); // julho (b e c)
  assert.equal(r[7].total, 0); // agosto (b não aparece aqui)
});

test("agruparPorMes — separa concluídos de programados", () => {
  const lanc = [
    l({ id: "a", data_inicio: "2026-04-01", status: "concluido" }),
    l({ id: "b", data_inicio: "2026-04-10", status: "aprovado" }),
    l({ id: "c", data_inicio: "2026-04-20", status: "pendente_aprovacao" }),
  ];
  const r = agruparPorMes(lanc, 2026);
  assert.equal(r[3].concluidos, 1);
  assert.equal(r[3].programados, 2);
});

test("agruparPorRegional — colaborador sem alocação cai em Sem regional", () => {
  const lanc = [l({ colaborador_id: "c-1" }), l({ id: "l-2", colaborador_id: "c-2" })];
  const mapa = new Map<string, { id: string; nome: string } | null>([
    ["c-1", { id: "r-sp", nome: "SP" }],
    ["c-2", null],
  ]);
  const r = agruparPorRegional(lanc, mapa);
  const semRegional = r.find((x) => x.regional_id === null);
  assert.ok(semRegional);
  assert.equal(semRegional!.regional_nome, "Sem regional");
  assert.equal(semRegional!.colaboradores, 1);
});

test("agruparPorRegional — dedup de colaborador com dois lançamentos", () => {
  const lanc = [
    l({ id: "l1", colaborador_id: "c-1", data_inicio: "2026-03-01" }),
    l({ id: "l2", colaborador_id: "c-1", data_inicio: "2026-08-01" }),
  ];
  const mapa = new Map([["c-1", { id: "r-sp", nome: "SP" }]]);
  const r = agruparPorRegional(lanc, mapa);
  assert.equal(r[0].colaboradores, 1);
});

test("agruparPorLider — colaborador sem líder cai em Sem líder", () => {
  const lanc = [l({ colaborador_id: "c-1" })];
  const mapa = new Map<
    string,
    { id: string; nome: string; funcao: string | null } | null
  >([["c-1", null]]);
  const r = agruparPorLider(lanc, mapa);
  assert.equal(r[0].lider_id, null);
  assert.equal(r[0].lider_nome, "Sem líder");
});

test("agruparPorLider — ordenação por quantidade desc", () => {
  const lanc = [
    l({ id: "l1", colaborador_id: "c-1" }),
    l({ id: "l2", colaborador_id: "c-2" }),
    l({ id: "l3", colaborador_id: "c-3" }),
  ];
  const mapa = new Map<
    string,
    { id: string; nome: string; funcao: string | null } | null
  >([
    ["c-1", { id: "p-a", nome: "Alice", funcao: "Diretora" }],
    ["c-2", { id: "p-a", nome: "Alice", funcao: "Diretora" }],
    ["c-3", { id: "p-b", nome: "Bob", funcao: "Gerente" }],
  ]);
  const r = agruparPorLider(lanc, mapa);
  assert.equal(r[0].lider_nome, "Alice");
  assert.equal(r[0].colaboradores, 2);
  assert.equal(r[1].lider_nome, "Bob");
});
```

- [ ] **Step 2: Rodar os testes pra confirmar que falham**

Run: `npx tsx --test lib/ferias/dashboard-agregacoes.test.ts`
Expected: FAIL — módulo não existe.

- [ ] **Step 3: Implementar as funções em `lib/ferias/dashboard-agregacoes.ts`**

Implementar as 5 funções conforme os tipos do bloco Interfaces. `agruparPorMes` monta 12 posições iniciais e preenche. `agruparPorRegional`/`agruparPorLider` usam `Set<colaborador_id>` por grupo pra deduplicar e depois converte pra contagem. "Sem regional" / "Sem líder" sempre aparecem no retorno se houver pelo menos um colaborador nessa condição. Status "concluído" do mês é o lançamento com `status === "concluido"`; "programado" = restantes.

- [ ] **Step 4: Rodar testes e confirmar que passam**

Run: `npx tsx --test lib/ferias/dashboard-agregacoes.test.ts`
Expected: PASS em todos os testes.

- [ ] **Step 5: Commit**

```bash
git add lib/ferias/dashboard-agregacoes.ts lib/ferias/dashboard-agregacoes.test.ts
git commit -m "feat(ferias): funções puras de agregação do dashboard por mês/regional/líder"
```

---

### Task 2: Seção "Por regional" (server component)

**Files:**
- Create: `app/(app)/rh/ferias/secao-por-regional.tsx`
- Modify: `app/(app)/rh/ferias/aba-painel.tsx` (adicionar query + render; demais seções entram nas próximas tasks)

**Interfaces:**
- Consumes: `agruparPorRegional` e `regionalDominante` de Task 1.
- Produces:
  - `export function SecaoPorRegional({ agregacoes }: { agregacoes: AgregacaoRegional[] }): JSX.Element`
  - O componente é server. Barra horizontal por CSS (largura `%` em div).

- [ ] **Step 1: Escrever o componente visual em `app/(app)/rh/ferias/secao-por-regional.tsx`**

Receber `agregacoes: AgregacaoRegional[]` já prontas (ordem desc). Render:
- Título "POR REGIONAL" seguindo o padrão das seções existentes de `aba-painel.tsx` (linha 361, pill neutra `bg-muted-foreground/40`).
- Tabela densa — uma linha por regional. Cada linha: nome (coluna esquerda, `text-sm font-medium`), barra horizontal (`h-2 rounded-full bg-muted` com child `bg-california-red/70` largura `${pct}%`), número absoluto (`text-sm tabular-nums`), chevron à direita.
- Linha é `<Link prefetch={false} href={`/rh/ferias?tab=colaboradores&filtro=regional:${id}`}>` — para `id = null`, usa `filtro=sem_regional`.
- Se mais de 10 linhas, mostra as 10 primeiras e uma linha final "+ N outras regionais" sem link.
- Se lista vazia, renderiza `<p className="text-sm text-muted-foreground">Nenhuma férias registrada no ano vigente.</p>`.

- [ ] **Step 2: Adicionar a query e o render em `aba-painel.tsx`**

Na `Promise.all` existente (linha 102), adicionar:

```ts
supabase
  .from("colaboradores_ferias_lancamentos")
  .select("id, colaborador_id, tipo, data_inicio, data_fim, dias, status")
  .eq("tenant_id", tenantId)
  .gte("data_inicio", `${anoVigente}-01-01`)
  .lte("data_inicio", `${anoVigente}-12-31`)
  .in("status", ["pendente_aprovacao", "aprovado", "nf_anexada", "enviado_financeiro", "concluido"]),
```

e

```ts
supabase
  .from("colaboradores")
  .select("id, lider_id, funcao, lider:profiles!lider_id(id, nome, funcao)")
  .eq("tenant_id", tenantId)
  .eq("status", "ativo")
  .neq("tipo_contratacao", "socio"),
```

e um fetch da alocação dominante dos colaboradores ativos (via `colaboradores_alocacao` vigente → `colaboradores_alocacao_itens` → `colaboradores_alocacao_itens_regionais` com nome da regional). Usa a query mais simples possível — se não houver RPC, roda SELECT direto com JOINs; se o shape não bater, para e peça ajuda em vez de inventar.

Depois do await, monta `regionalPorColaborador: Map<string, { id, nome } | null>` usando `regionalDominante` por colaborador e chama `agruparPorRegional(lancamentosDoAno, regionalPorColaborador)`. Renderiza `<SecaoPorRegional agregacoes={...} />` entre a seção "Esta semana" e o fim do fragment (linha 449).

- [ ] **Step 3: Rodar `npm run build` pra confirmar type-check limpo**

Run: `npm run build`
Expected: build passa, sem erro de tipo.

- [ ] **Step 4: Verificação visual manual**

Abrir `/rh/ferias?tab=dashboard` com o dev server e confirmar:
- A seção "POR REGIONAL" aparece abaixo de "ESTA SEMANA".
- Tem pelo menos uma linha (há 206 colaboradores ativos no tenant).
- O chevron linka pra `/rh/ferias?tab=colaboradores&filtro=regional:<id>` (ainda não funciona — filtro é implementado em Task 5; ok por enquanto).

- [ ] **Step 5: Commit**

```bash
git add app/\(app\)/rh/ferias/secao-por-regional.tsx app/\(app\)/rh/ferias/aba-painel.tsx
git commit -m "feat(ferias): dashboard ganha seção Por regional"
```

---

### Task 3: Seção "Por líder" (server component)

**Files:**
- Create: `app/(app)/rh/ferias/secao-por-lider.tsx`
- Modify: `app/(app)/rh/ferias/aba-painel.tsx` (adicionar o render; o fetch dos colaboradores com `lider:profiles!lider_id` já foi incluído em Task 2)

**Interfaces:**
- Consumes: `agruparPorLider` de Task 1, dado já carregado em Task 2.
- Produces:
  - `export function SecaoPorLider({ agregacoes }: { agregacoes: AgregacaoLider[] }): JSX.Element`

- [ ] **Step 1: Escrever o componente em `secao-por-lider.tsx`**

Mesma estrutura visual de Task 2. Diferenças:
- Título "POR LÍDER".
- Cada linha mostra nome do líder (`text-sm font-medium`) + função do líder abaixo (`text-xs text-muted-foreground`) quando houver.
- Teto 15 linhas; "+ N outros líderes" na última.
- Link para `/rh/ferias?tab=colaboradores&filtro=lider:${id}` ou `filtro=sem_lider` para `id = null`.

- [ ] **Step 2: No `aba-painel.tsx`, montar `liderPorColaborador: Map<string, { id, nome, funcao } | null>` e chamar `agruparPorLider(lancamentosDoAno, liderPorColaborador)`. Renderizar `<SecaoPorLider agregacoes={...} />` logo depois da seção Por regional.**

- [ ] **Step 3: Rodar `npm run build`**

Run: `npm run build`
Expected: build passa.

- [ ] **Step 4: Verificação visual**

Abrir Dashboard, confirmar que "POR LÍDER" aparece após "POR REGIONAL" e mostra nomes dos profiles-líderes.

- [ ] **Step 5: Commit**

```bash
git add app/\(app\)/rh/ferias/secao-por-lider.tsx app/\(app\)/rh/ferias/aba-painel.tsx
git commit -m "feat(ferias): dashboard ganha seção Por líder"
```

---

### Task 4: Seção "Programação por mês" (client — acordeão)

**Files:**
- Create: `app/(app)/rh/ferias/secao-programacao-mes.tsx` (client component)
- Modify: `app/(app)/rh/ferias/aba-painel.tsx` (adicionar o render; lançamentos do ano já foram carregados em Task 2)

**Interfaces:**
- Consumes: `agruparPorMes` de Task 1, lançamentos já carregados em Task 2.
- Produces:
  - `export function SecaoProgramacaoMes({ agregacoes, ano, nomesColaboradores }: { agregacoes: AgregacaoMes[]; ano: number; nomesColaboradores: Map<string, string> }): JSX.Element`
  - Recebe nomes já resolvidos num Map (server component monta) pra não precisar de outra query.

- [ ] **Step 1: Escrever o componente client em `secao-programacao-mes.tsx`**

`"use client"`. Estado local: `abertos: Set<number>` (mês = 1..12). Render:
- Título "PROGRAMAÇÃO {ano}" (pill `bg-sky-500`).
- Container `<div className="rounded-xl border bg-card">` com 12 filhos, um por mês.
- Linha do mês: botão `<button>` largura total, grid 4 colunas (nome do mês, mini-barra, contagem, chevron). Clicar alterna o `Set`.
- Mês sem lançamento (`total === 0`): `text-muted-foreground`, sem chevron, botão `disabled`.
- Mini-barra: `h-1.5 rounded-full bg-muted` com dois segmentos lado a lado — cinza-escuro pra concluídos, `bg-sky-500` pra programados.
- Painel expandido: tabela densa com cabeçalho `Colaborador | Tipo | Início | Fim | Dias | Status`. Formatar datas como `dd/MM`. `tipo` e `status` com labels em pt-BR via função util (seguir padrão de `aba-fluxo.tsx` se já houver mapeamento; se não, inline curto).
- Nome do colaborador é `<Link href={`/rh/ferias/${id}`} prefetch={false}>`.

- [ ] **Step 2: No `aba-painel.tsx`, chamar `agruparPorMes(lancamentosDoAno, anoVigente)`, montar `nomesColaboradores` a partir do fetch de colaboradores de Task 2, e renderizar `<SecaoProgramacaoMes ... />` entre "ESTA SEMANA" e "POR REGIONAL".**

- [ ] **Step 3: Rodar `npm run build`**

Run: `npm run build`
Expected: build passa.

- [ ] **Step 4: Verificação visual**

Abrir Dashboard:
- Todos os 12 meses começam fechados.
- Clicar num mês com lançamentos expande inline.
- Clicar novamente colapsa.
- Mês sem lançamento não expande.

- [ ] **Step 5: Commit**

```bash
git add app/\(app\)/rh/ferias/secao-programacao-mes.tsx app/\(app\)/rh/ferias/aba-painel.tsx
git commit -m "feat(ferias): dashboard ganha seção Programação por mês (acordeão)"
```

---

### Task 5: Filtros parametrizados na aba Colaboradores

**Files:**
- Modify: `app/(app)/rh/ferias/aba-quadro.tsx` (enriquecer row com `lider_id`, `lider_nome`, `regional_id`, `regional_nome`, `meses_programados: number[]`)
- Modify: `app/(app)/rh/ferias/quadro-lista-cliente.tsx` (aceitar filtros parametrizados)

**Interfaces:**
- Consumes: `regionalDominante` de Task 1; alocação dos colaboradores já carregada em Task 2 (duplicar ou extrair pra função compartilhada — ver Step 1).
- Produces:
  - `QuadroColaboradorRow` ganha: `lider_id: string | null; lider_nome: string | null; regional_id: string | null; regional_nome: string | null; meses_programados: number[]`.
  - `FiltroKey` em `quadro-lista-cliente.tsx` ganha três formatos parametrizados: `` `regional:${id}` ``, `` `lider:${id}` ``, `` `mes:${1..12}` ``, mais `sem_regional` e `sem_lider`.

- [ ] **Step 1: Extrair fetch de alocação dominante pra `lib/ferias/alocacao-dominante.ts`**

Função `carregarRegionalDominantePorColaborador(supabase, tenantId): Promise<Map<string, { id: string; nome: string } | null>>`. Faz o SELECT que Task 2 já tinha inline e retorna o Map pronto (chamando `regionalDominante` de `dashboard-agregacoes.ts` por colaborador). Task 2 e Task 5 usam essa função.

Atualizar `aba-painel.tsx` pra usar a função extraída (substituindo o inline).

- [ ] **Step 2: Enriquecer `QuadroColaboradorRow`**

Em `aba-quadro.tsx`: adicionar aos 4 campos novos (`lider_id`, `lider_nome`, `regional_id`, `regional_nome`, `meses_programados`). Ampliar o SELECT dos colaboradores com `lider:profiles!lider_id(id, nome)`. Carregar alocação com a função nova. Para `meses_programados`, usar os `lancamentosFluxoRes` que a função já carrega — extrair os meses (1..12) de `data_inicio` de cada lançamento ativo do ano vigente, dedup por colaborador.

- [ ] **Step 3: Estender `FiltroKey` e `parseFiltro` em `quadro-lista-cliente.tsx`**

Trocar o tipo `FiltroKey` de union fechado pra `string` e reimplementar `parseFiltro` pra aceitar os valores do enum atual **mais** os 3 formatos parametrizados (`regional:...`, `lider:...`, `mes:1..12`) e os 2 novos literais (`sem_regional`, `sem_lider`). Função `aplicarFiltro(row, filtro)` concentra a decisão por tipo; adiciona casos pros parametrizados.

Os chips visuais na UI continuam exatamente iguais — os filtros parametrizados não ganham chip, aparecem só como estado ativo "tag" acima da lista com botão X pra limpar (ex: "Filtrando por regional: SP ×").

- [ ] **Step 4: Rodar `npm run build`**

Run: `npm run build`
Expected: build passa.

- [ ] **Step 5: Verificação funcional**

- Abrir Dashboard, clicar na primeira linha de "Por regional" — deve levar pra Colaboradores com a tag "Filtrando por regional: X" ativa, mostrando só as pessoas daquela regional.
- Mesmo pra Por líder.
- Clicar num mês expandido no Programação não precisa linkar (o acordeão já mostra os lançamentos inline); mas os cabeçalhos do mês em si podem ter um `<Link>` final tipo "Ver em Colaboradores" linkando pra `filtro=mes:${N}` — opcional no MVP, pular se demora.

- [ ] **Step 6: Commit**

```bash
git add lib/ferias/alocacao-dominante.ts app/\(app\)/rh/ferias/aba-quadro.tsx app/\(app\)/rh/ferias/quadro-lista-cliente.tsx app/\(app\)/rh/ferias/aba-painel.tsx
git commit -m "feat(ferias): Colaboradores aceita filtro por regional, líder e mês"
```

---

## Notas pro executor

- **Sobre o shape da alocação:** a spec e o tipo `ColaboradorAlocacao` falam de "alocação vigente". Esse conceito já existe no projeto (ver migrations `20261028100001_alocacao_itens_tabelas.sql`, `20261117300002_minha_alocacao_vigente.sql`, `20261118800001_backfill_alocacao_ferias_e_13.sql`). **Antes de montar o SELECT da alocação, ler essas migrations pra entender o shape real das tabelas** e, se houver RPC/view (`minha_alocacao_vigente`), preferir. Se o shape divergir do descrito aqui, **parar e perguntar** em vez de inventar.

- **Sobre o nome do profile como "líder":** a memória do projeto diz `lider_id` aponta pra `profiles(id)`. O JOIN correto é `profiles!lider_id(id, nome, funcao)`. Se `profiles.funcao` não existir, pular o campo — não inventar.

- **Sobre o filtro `mes:N`:** aplicar pelo campo `meses_programados` que o row ganha em Task 5. Se vazio, não entra.

- **Cores:** barras de "Por regional" e "Por líder" em `bg-california-red/70`; barra de Programação em `bg-sky-500` pra programados e `bg-neutral-400` pra concluídos. Pills de status seguem o padrão já usado em `aba-fluxo.tsx` ou `quadro-lista-cliente.tsx`.
