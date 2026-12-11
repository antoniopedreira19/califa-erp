# Escopo por projetos no membro do Comitê — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membro do Comitê de Aprovações ganha escopo — ou `'todos'` (como hoje) ou `'projetos'` específicos. Seletor pré-marca os projetos onde o usuário faz parte da Equipe; Financeiro ajusta à vontade. Membro restrito só vê/decide pedidos dos projetos do escopo. Admin segue vendo tudo.

**Architecture:** `comite_membros` ganha coluna `escopo text`. Nova tabela `comite_membros_projetos` lista os projetos quando `escopo='projetos'`. `comite_pedidos` ganha coluna denormalizada `projeto_id` setada por trigger (performance). As funções `pode_decidir_no_comite` e `is_comite_membro` passam a aceitar `pedido_id` opcional. Policy `comite_pedidos_select` filtra por escopo. Backfill: membros atuais viram `'todos'`; pedidos atuais recebem `projeto_id` por UPDATE em uma passada.

**Tech Stack:** Supabase (Postgres + RLS + triggers), Next.js App Router (Server Actions), TypeScript, shadcn/ui, lucide-react.

**Spec:** [docs/superpowers/specs/2026-12-11-comite-escopo-por-projetos-design.md](../specs/2026-12-11-comite-escopo-por-projetos-design.md)

## Global Constraints

- Migration aditiva; nunca destrutiva. Aplicada pelo MCP (`mcp__supabase-write__apply_migration`) e commitada junto do código que depende dela (regra do `docs/FLUXO-BANCO.md`).
- `tenant_id` em toda tabela operacional; RLS ligada desde o nascimento; GRANT explícito para `authenticated`, nada para `anon`.
- Strings visíveis ao usuário em pt-BR correto (acentos, cedilha, til).
- Nenhum dado pessoal real em código, teste, fixture ou commit (`scripts/check-pii.sh` no pre-commit).
- `lib/types.ts` escrito à mão — toda coluna nova usada na UI entra no tipo correspondente no mesmo commit da migration.
- Policies RLS usam `(select auth.uid())`, não `auth.uid()` direto.
- `<Link>` em lista com 5+ itens → `prefetch={false}`.
- Commits pequenos, 1 por task. Nunca push sem autorização explícita.
- Nunca criar branch sem autorização explícita — trabalha direto em `main`.

## Review Focus

Entradas e falhas que a spec implica, nenhuma task exercita por si, e que vão morder:

1. **Membro restrito tenta aprovar pedido fora do escopo via RPC direta.** O banco precisa barrar (42501), não só a tela. Coberto em Task 1, step `test-rls-aprovar-fora-do-escopo`.
2. **Projeto excluído com linhas em `comite_membros_projetos`.** FK `on delete cascade` precisa limpar. Coberto em Task 1, step `test-cascade-projeto-deletado`.
3. **Pedido tipo `versao` sem `orcamento_id` ou `pp` sem `job_id`.** Trigger `comite_pedidos_set_projeto` deve rejeitar ou lançar erro claro. Coberto em Task 1, step `test-trigger-projeto-nulo`.
4. **Membro troca `escopo` de `'projetos'` para `'todos'` com linhas filhas.** Trigger ou server action precisa apagar linhas filhas na mesma transação. Coberto em Task 1, step `test-trigger-troca-escopo` + Task 3, step `test-editar-escopo-limpa-filhas`.
5. **Dois membros concorrentes alterando o mesmo escopo.** Server action usa transação; conflito gera erro de serialização (`40001`) e devolve mensagem. Coberto em Task 3, step `test-concorrencia-escopo`.

---

## File Structure

**Criar:**
- `supabase/migrations/20261211010001_comite_membro_escopo_por_projetos.sql` — schema (coluna escopo, tabela comite_membros_projetos, coluna projeto_id denormalizada), funções (equipe_do_usuario, comite_pedidos_set_projeto, pode_decidir_no_comite nova, is_comite_membro nova), trigger (comite_pedidos_set_projeto), policies (comite_pedidos_select reescrita, comite_membros_projetos novas), GRANTs, backfill
- `app/(app)/comite/_componentes/editor-escopo-membro.tsx` — componente compartilhado: radio todos/projetos + dois grupos de checkbox (Equipe / Outros)
- `app/(app)/comite/_componentes/dialog-editar-escopo.tsx` — diálogo que embrulha o editor pra editar escopo de membro existente
- `docs/decisions/306-escopo-por-projetos-no-membro-do-comite.md` — ADR nova

**Modificar:**
- `lib/types.ts` — adicionar `EscopoComite`, atualizar `MembroDoComite`, novo tipo `ProjetoDoEscopo`
- `lib/data/comite.ts` — adicionar `carregarProjetosParaEscopo(supabase, userId, tenantId)` e `carregarEscopoDoMembro(supabase, membroId)`
- `app/(app)/comite/tipos.ts` — `MembroDoComite` ganha `escopo` + `projetoIds`
- `app/(app)/comite/page.tsx` — carrega escopo e projetos da Equipe pra passar ao `ModuloComite`
- `app/(app)/comite/actions.ts` — `adicionarMembroDoComite` aceita `escopo` + `projetoIds`; novo `editarEscopoMembroComite`
- `app/(app)/comite/configuracoes.tsx` — "Adicionar" vira botão que abre diálogo; cada linha de membro ganha etiqueta clicável de escopo
- `docs/decisions/223-comite-de-aprovacoes.md` — aviso "Regra nova pela 306" no topo + parágrafo em "Quem decide"
- `docs/decisions/README.md` — nova linha 306

---

## Task 1: Migração + tipos de domínio

Fundação de banco. Nada funciona sem ela. Termina com a migração aplicada no projeto dev + tipos TS alinhados.

**Files:**
- Create: `supabase/migrations/20261211010001_comite_membro_escopo_por_projetos.sql`
- Modify: `lib/types.ts`

**Interfaces:**
- Produces:
  - Coluna `comite_membros.escopo text not null default 'todos' check (escopo in ('todos','projetos'))`
  - Tabela `comite_membros_projetos (membro_id uuid, projeto_id uuid, tenant_id uuid, created_at timestamptz, primary key (membro_id, projeto_id))`
  - Coluna `comite_pedidos.projeto_id uuid references projetos(id)`
  - Função `public.equipe_do_usuario(p_user_id uuid, p_tenant_id uuid) returns setof uuid` — projetos onde o user é criador, GP, acréscimo de equipe ou produtor de orçamento
  - Função `public.pode_decidir_no_comite(p_tenant_id uuid, p_pedido_id uuid default null) returns boolean` — admin OR membro todos OR membro projetos com cobertura
  - Função `public.is_comite_membro(p_tenant_id uuid, p_pedido_id uuid default null) returns boolean` — idem, sem a parte admin
  - Trigger `trg_comite_pedidos_set_projeto` before insert on `comite_pedidos` — preenche `projeto_id` lendo `orcamentos.projeto_id` (tipo versao) ou `jobs.projeto_id` (tipo pp)
  - TS em `lib/types.ts`: `type EscopoComite = 'todos' | 'projetos'`

- [ ] **Step 1.1: Ler o estado atual do banco pelo MCP**

Confirmar: colunas de `comite_membros`, de `comite_pedidos`, e assinaturas atuais de `pode_decidir_no_comite` e `is_comite_membro`. Objetivo é não inventar estrutura que já existe.

Run (através do MCP):
```
mcp__supabase__list_tables → schema public, filter comite_%
mcp__supabase__execute_sql → \df+ public.pode_decidir_no_comite
mcp__supabase__execute_sql → \df+ public.is_comite_membro
```

Expected: `comite_membros` com `(id, tenant_id, user_id, adicionado_por, created_at)`; `comite_pedidos` sem coluna `projeto_id`; as duas funções com assinatura `(uuid) returns boolean`.

- [ ] **Step 1.2: Escrever a migração**

Em `supabase/migrations/20261211010001_comite_membro_escopo_por_projetos.sql`:

1. Cabeçalho explicando o racional: decisão 306, refina a 223, aditivo, lista as peças.
2. `alter table comite_membros add column escopo text not null default 'todos' check (escopo in ('todos','projetos'));`
3. `create index idx_comite_membros_escopo on comite_membros(tenant_id, escopo);`
4. `create table comite_membros_projetos (...)`, PK composta, FKs `on delete cascade` para `comite_membros`, `projetos`, `tenants`.
5. Índices: `(tenant_id, projeto_id)` e `(projeto_id)`.
6. RLS + policies em `comite_membros_projetos`:
   - SELECT: `is_tenant_member(tenant_id)`
   - INSERT: `pode_decidir_no_comite(tenant_id)` (sem pedido — é configuração)
   - DELETE: `pode_decidir_no_comite(tenant_id)`
   - Sem UPDATE (lista é delete/insert).
7. GRANTs: `select, insert, delete` a `authenticated`; nada a `anon`.
8. `alter table comite_pedidos add column projeto_id uuid references projetos(id);`
9. `create index idx_comite_pedidos_projeto on comite_pedidos(projeto_id);`
10. Função `comite_pedidos_resolve_projeto(p_pedido comite_pedidos) returns uuid` em SQL (resolve do `orcamento_id` ou `job_id`, lança exceção se não achar e `tipo` exige).
11. Trigger `trg_comite_pedidos_set_projeto before insert on comite_pedidos for each row` chamando a função.
12. Backfill: `update comite_pedidos set projeto_id = comite_pedidos_resolve_projeto(comite_pedidos.*) where projeto_id is null;` depois `alter table ... alter column projeto_id set not null;`
13. Função `equipe_do_usuario(p_user_id uuid, p_tenant_id uuid) returns setof uuid` como `stable security definer set search_path = public, pg_temp` — union de criador, GP, equipe (projeto_responsaveis), produtor de orçamento. Guard de tenant_members.
14. Drop/recreate `pode_decidir_no_comite` com assinatura `(p_tenant_id uuid, p_pedido_id uuid default null)`. Corpo: admin → true; membro todos → true; membro projetos + pedido_id com linha em `comite_membros_projetos` cujo `projeto_id = comite_pedidos.projeto_id` → true; caso contrário false. Se `p_pedido_id is null`, basta ser membro (vê o módulo).
15. Idem `is_comite_membro(p_tenant_id, p_pedido_id default null)`.
16. Reescrever policy `comite_pedidos_select` usando a coluna denormalizada `comite_pedidos.projeto_id`.
17. Trigger `comite_pedido_guarda` (migration 20261027970001 linha 466) — update: chamada muda de `pode_decidir_no_comite(old.tenant_id)` para `pode_decidir_no_comite(old.tenant_id, old.id)`. Bypass de `auth.uid() is null` permanece.
18. REVOKE/GRANT das funções novas: revoke all from public, anon; grant execute para authenticated.
19. Audit action strings: `'comite.membro.escopo_alterado'` — se houver CHECK/enum em `audit_log`, estender.

- [ ] **Step 1.3: Aplicar a migração pelo MCP**

Run: `mcp__supabase-write__apply_migration` com o conteúdo da Step 1.2.

Expected: sem erro; mensagem de sucesso.

- [ ] **Step 1.4: Conferir aplicação pelo MCP**

Run via `mcp__supabase__execute_sql`:
```sql
-- Coluna escopo
select column_name, data_type, column_default, is_nullable
  from information_schema.columns
 where table_name = 'comite_membros' and column_name = 'escopo';
-- Tabela projetos
select column_name from information_schema.columns where table_name = 'comite_membros_projetos';
-- Coluna projeto_id denormalizada + backfill
select count(*) filter (where projeto_id is null) as faltando,
       count(*) as total
  from comite_pedidos;
-- Policies
select polname from pg_policies where tablename in ('comite_membros_projetos','comite_pedidos');
-- Funções
select proname, pg_get_function_arguments(oid) from pg_proc
 where proname in ('pode_decidir_no_comite','is_comite_membro','equipe_do_usuario');
```

Expected: `escopo` com default `'todos'`; tabela com 4 colunas + FKs; `faltando = 0`; policies presentes; `pode_decidir_no_comite` com 2 args, `equipe_do_usuario` existe.

- [ ] **Step 1.5: Testes de invariantes no banco (RLS + trigger)**

`test-rls-aprovar-fora-do-escopo`: num tenant com pedido de projeto X, membro restrito a projeto Y tenta `update comite_pedidos set status='aprovado' where id=...`. Expected: erro `42501`.

`test-cascade-projeto-deletado`: insere linha em `comite_membros_projetos` apontando pra projeto Z; deleta projeto Z; verifica que a linha sumiu.

`test-trigger-projeto-nulo`: tenta inserir pedido tipo `versao` sem `orcamento_id`. Expected: erro claro ("pedido sem orcamento nem job").

`test-trigger-troca-escopo`: cria membro com `escopo='projetos'` e 3 linhas em `comite_membros_projetos`; `update comite_membros set escopo='todos'`; confere que as 3 linhas sumiram.

Run via `mcp__supabase__execute_sql` em bloco `do $$ begin ... end $$` com `raise notice` ou `assert`. Alternativa: pgTAP se configurado. Padrão do projeto: bloco DO com `assert` + `raise notice 'PASS: test-name'`.

Expected: todos os blocos imprimem `PASS`.

- [ ] **Step 1.6: Atualizar `lib/types.ts`**

Adicionar:
```ts
export type EscopoComite = 'todos' | 'projetos';
```

Localizar `MembroDoComite` (se existir) e ampliar — ou criar se não existe. Pelo `app/(app)/comite/tipos.ts` atual, o tipo de UI vive lá — mas os *tipos de domínio* das tabelas vivem em `lib/types.ts`. Adicionar os tipos de row das tabelas que faltam, se não estiverem.

- [ ] **Step 1.7: `tsc` + `lint` + `build`**

Run: `npm run typecheck && npm run lint && npm run build`

Expected: tudo limpo.

- [ ] **Step 1.8: Commit**

```bash
git add supabase/migrations/20261211010001_comite_membro_escopo_por_projetos.sql lib/types.ts
git commit -m "feat(comite): escopo por projetos — schema, policies e tipos"
```

---

## Task 2: Camada de leitura — projetos pro seletor e escopo do membro

**Files:**
- Modify: `lib/data/comite.ts`
- Modify: `app/(app)/comite/tipos.ts`

**Interfaces:**
- Consumes (Task 1): coluna `comite_membros.escopo`, tabela `comite_membros_projetos`, função `equipe_do_usuario(user_id, tenant_id)`.
- Produces:
  - `carregarProjetosParaEscopo(supabase, userId, tenantId) → Promise<{ daEquipe: ProjetoDoEscopo[]; outros: ProjetoDoEscopo[] }>` — a Equipe pré-marcada e os demais projetos do tenant para busca.
  - `carregarEscopoDoMembro(supabase, membroId) → Promise<{ escopo: EscopoComite; projetoIds: string[] }>`.
  - Tipo `ProjetoDoEscopo = { id: string; nome: string; codigo: string }` em `app/(app)/comite/tipos.ts`.

- [ ] **Step 2.1: Teste — carregarProjetosParaEscopo retorna Equipe separada**

Em `lib/data/comite.test.ts`:
```ts
test("carregarProjetosParaEscopo separa Equipe e Outros, sem duplicatas", async () => {
  // Setup: user X criou projeto A, é produtor de orçamento em B; tenant tem A, B, C.
  const r = await carregarProjetosParaEscopo(supa, userX.id, tenant.id);
  assert.deepEqual(r.daEquipe.map(p => p.id).sort(), [A.id, B.id].sort());
  assert.deepEqual(r.outros.map(p => p.id), [C.id]);
});
```

- [ ] **Step 2.2: Rodar e ver falhar**

Run: `npm test -- lib/data/comite.test.ts`

Expected: FAIL com "function not defined" (ou equivalente).

- [ ] **Step 2.3: Implementar `carregarProjetosParaEscopo(supabase, userId, tenantId)` em `lib/data/comite.ts`**

Chama `supabase.rpc('equipe_do_usuario', { p_user_id, p_tenant_id })` → obtém `daEquipe`. Query `from('projetos').select('id, nome, codigo').eq('tenant_id', tenantId)` → todos os projetos. `outros` = todos menos `daEquipe`. Ambos ordenados por `nome`.

- [ ] **Step 2.4: Teste — carregarEscopoDoMembro**

```ts
test("carregarEscopoDoMembro devolve todos quando escopo='todos'", async () => {
  const r = await carregarEscopoDoMembro(supa, membroTodos.id);
  assert.equal(r.escopo, 'todos');
  assert.deepEqual(r.projetoIds, []);
});
test("carregarEscopoDoMembro devolve lista quando escopo='projetos'", async () => {
  const r = await carregarEscopoDoMembro(supa, membroRestrito.id);
  assert.equal(r.escopo, 'projetos');
  assert.deepEqual(r.projetoIds.sort(), [projA.id, projB.id].sort());
});
```

- [ ] **Step 2.5: Rodar e falhar**

Run: `npm test -- lib/data/comite.test.ts`

Expected: FAIL.

- [ ] **Step 2.6: Implementar `carregarEscopoDoMembro(supabase, membroId)`**

Em `lib/data/comite.ts`. Lê `comite_membros.escopo` e, se `'projetos'`, `comite_membros_projetos.projeto_id`.

- [ ] **Step 2.7: Rodar testes e passar + build check**

Run: `npm test -- lib/data/comite.test.ts && npm run typecheck`

Expected: PASS + sem erros.

- [ ] **Step 2.8: Commit**

```bash
git add lib/data/comite.ts lib/data/comite.test.ts app/\(app\)/comite/tipos.ts
git commit -m "feat(comite): leitura — projetos da Equipe e escopo do membro"
```

---

## Task 3: Server actions — adicionar com escopo + editar escopo

**Files:**
- Modify: `app/(app)/comite/actions.ts`

**Interfaces:**
- Consumes (Task 2): `carregarEscopoDoMembro`; (Task 1): coluna escopo e tabela filha.
- Produces:
  - `adicionarMembroDoComite(userId: string, escopo: EscopoComite, projetoIds: string[]): Promise<Result>` — assinatura ampliada (hoje recebe só `userId`).
  - `editarEscopoMembroComite(membroId: string, escopo: EscopoComite, projetoIds: string[]): Promise<Result>` — nova.
  - Audit actions: `'comite.membro_adicionado'` (ganha `metadata.escopo` + `metadata.projetos_count`), `'comite.membro.escopo_alterado'` (nova, com before/after).

- [ ] **Step 3.1: Teste — adicionar com escopo='projetos' cria linhas filhas**

Em `app/(app)/comite/actions.test.ts` (criar se não existir):
```ts
test("adicionarMembroDoComite com escopo='projetos' persiste a lista", async () => {
  const r = await adicionarMembroDoComite(userId, 'projetos', [projA.id, projB.id]);
  assert.ok(r.ok);
  const { data } = await supa.from('comite_membros_projetos').select('projeto_id').eq(...);
  assert.deepEqual(data.map(x => x.projeto_id).sort(), [projA.id, projB.id].sort());
});
```

- [ ] **Step 3.2: Teste — adicionar com escopo='todos' + projetoIds não vazio devolve erro**

```ts
test("adicionar com escopo='todos' mas com projetoIds devolve erro", async () => {
  const r = await adicionarMembroDoComite(userId, 'todos', [projA.id]);
  assert.deepEqual(r, { ok: false, message: /inconsistente|todos/ });
});
```

- [ ] **Step 3.3: Teste — adicionar com escopo='projetos' e lista vazia devolve erro**

```ts
test("adicionar com escopo='projetos' sem nenhum projeto devolve erro", async () => {
  const r = await adicionarMembroDoComite(userId, 'projetos', []);
  assert.deepEqual(r, { ok: false, message: /ao menos um projeto/ });
});
```

- [ ] **Step 3.4: Teste — editar escopo limpa filhas ao voltar pra 'todos'**

`test-editar-escopo-limpa-filhas`:
```ts
test("editarEscopoMembroComite de 'projetos' para 'todos' apaga filhas", async () => {
  await editarEscopoMembroComite(membro.id, 'todos', []);
  const { count } = await supa.from('comite_membros_projetos')...
  assert.equal(count, 0);
});
```

- [ ] **Step 3.5: Teste — concorrência**

`test-concorrencia-escopo`: dispara duas chamadas concorrentes de `editarEscopoMembroComite` do mesmo membro; uma passa, outra devolve `{ ok: false, message: /conflito|tente novamente/ }`.

Padrão: `supabase.rpc` com `on_conflict` ou envolver a mudança em RPC transacional. Se o schema não tiver serialização automática, usar `select ... for update` no membro antes do delete/insert.

- [ ] **Step 3.6: Rodar os testes e ver falhar**

Run: `npm test -- app/\(app\)/comite/actions.test.ts`

Expected: FAIL em todos.

- [ ] **Step 3.7: Implementar `adicionarMembroDoComite(userId, escopo, projetoIds)` em `app/(app)/comite/actions.ts`**

Ampliação da função existente (linha 262). Mantém validações atuais (podeDecidir, não é freelancer, usuário ativo). Adiciona:
- Valida coerência: `escopo='todos' && projetoIds.length>0` → erro; `escopo='projetos' && projetoIds.length===0` → erro.
- Insert em `comite_membros` com `escopo`. Captura `id` retornado.
- Se `escopo='projetos'`: insert em `comite_membros_projetos` em um `insert` só com as N linhas (`.insert(projetoIds.map(id => ({ membro_id, projeto_id: id, tenant_id })))`).
- Audit metadata: `{ escopo, projetos_count: projetoIds.length }`.

- [ ] **Step 3.8: Implementar `editarEscopoMembroComite(membroId, escopo, projetoIds)`**

- Valida `podeDecidir`. Carrega estado anterior via `carregarEscopoDoMembro` pra audit.
- Em transação lógica (função RPC `editar_escopo_membro_comite(uuid, text, uuid[])` no banco seria o ideal — padrão deste codebase). Se preferir TS puro:
  - `select ... for update` em `comite_membros`
  - `update comite_membros set escopo = ?` (trigger pode ou não limpar filhas; mesmo assim, server action faz explícito)
  - `delete from comite_membros_projetos where membro_id = ?`
  - Se `escopo='projetos'`, insert das novas linhas
  - Captura `40001` como "conflito, tente de novo"
- Audit `'comite.membro.escopo_alterado'` com `metadata: { antes, depois }`.

Decisão: usar RPC transacional (`editar_escopo_membro_comite`) criada na migration da Task 1 — adicionar à migration se não estiver. Server action só chama a RPC.

- [ ] **Step 3.9: Rodar testes + tsc + lint**

Run: `npm test -- app/\(app\)/comite/actions.test.ts && npm run typecheck && npm run lint`

Expected: PASS em todos; sem erros.

- [ ] **Step 3.10: Commit**

```bash
git add app/\(app\)/comite/actions.ts app/\(app\)/comite/actions.test.ts
git commit -m "feat(comite): server actions com escopo (adicionar + editar)"
```

---

## Task 4: Componente editor de escopo (radio + dois grupos)

Componente puro, usado por adicionar e editar. Recebe estado controlado, emite onChange.

**Files:**
- Create: `app/(app)/comite/_componentes/editor-escopo-membro.tsx`

**Interfaces:**
- Consumes (Task 2): tipos `ProjetoDoEscopo`, `EscopoComite`.
- Produces: componente `EditorEscopoMembro` com props:
  - `escopo: EscopoComite`
  - `projetoIds: string[]`
  - `daEquipe: ProjetoDoEscopo[]`
  - `outros: ProjetoDoEscopo[]`
  - `onChange: (escopo: EscopoComite, projetoIds: string[]) => void`

- [ ] **Step 4.1: Esqueleto do componente**

Em `app/(app)/comite/_componentes/editor-escopo-membro.tsx` (`"use client"`):
- Radio group "Em todos os projetos" / "Em projetos específicos" (usando `<label><input type="radio">` ou primitiva do shadcn, conforme padrão do codebase — ver outros usos de radio em `app/(app)/comite/`).
- Quando `escopo === 'projetos'`:
  - Seção "Da Equipe dele (N)" com os checkboxes de `daEquipe`, cabeçalho com link `[todos]` / `[nenhum]`.
  - Seção "Outros projetos" com campo de busca (debounce 250ms) e lista filtrada de `outros` com checkbox.
- Checkbox marcado = projeto no `projetoIds`. Mudança dispara `onChange(escopo, novaLista)`.
- Troca do radio pra `'todos'` → `onChange('todos', [])`. De `'todos'` pra `'projetos'` → `onChange('projetos', daEquipe.map(p => p.id))` (pré-marca Equipe por default, conforme design).

- [ ] **Step 4.2: Teste visual manual via Storybook ou dev server**

Rodar o dev server (`npm run dev`), abrir `/comite?aba=config`, usar no diálogo (depois que Task 5 e Task 6 estiverem integradas). Alternativa: criar um story se Storybook está no projeto (verificar com `ls .storybook/`).

- [ ] **Step 4.3: tsc + lint + build**

Run: `npm run typecheck && npm run lint && npm run build`

Expected: limpo.

- [ ] **Step 4.4: Commit**

```bash
git add app/\(app\)/comite/_componentes/editor-escopo-membro.tsx
git commit -m "feat(comite): componente editor de escopo"
```

---

## Task 5: Lista de membros com etiqueta + diálogo de editar

**Files:**
- Modify: `app/(app)/comite/configuracoes.tsx`
- Create: `app/(app)/comite/_componentes/dialog-editar-escopo.tsx`
- Modify: `app/(app)/comite/page.tsx`
- Modify: `app/(app)/comite/tipos.ts`

**Interfaces:**
- Consumes (Task 2): `carregarProjetosParaEscopo`, `carregarEscopoDoMembro`; (Task 3): `adicionarMembroDoComite`, `editarEscopoMembroComite`; (Task 4): `EditorEscopoMembro`.
- Produces: `DialogEditarEscopo({ membro, aberto, onFechar })` que carrega escopo e projetos sob demanda e salva.
  - `MembroDoComite` em `tipos.ts` ganha `escopo: EscopoComite` + `projetosCount: number`.

- [ ] **Step 5.1: Ampliar carregamento em `page.tsx`**

A query da linha 67-70 (membros) passa a trazer `escopo` e um count de projetos. Fazer via embed Supabase no `.select`: `"user_id, escopo, perfil:profiles!comite_membros_user_id_fkey(nome, role), projetos:comite_membros_projetos(count)"` — devolve `projetos` como array com um objeto `{ count: N }`. O mapeamento pra `MembroDoComite` lê `escopo` direto e `projetosCount = data.projetos?.[0]?.count ?? 0`.

- [ ] **Step 5.2: Etiqueta de escopo na linha do membro**

Em `configuracoes.tsx`, na renderização da lista "Membros · N":
- Ao lado do nome/papel, mostrar etiqueta:
  - Admin: `Todos os projetos` (neutra, não-clicável).
  - Membro `escopo='todos'`: `Todos os projetos` (neutra, não-clicável).
  - Membro `escopo='projetos'`: `N projetos` (clicável, abre `DialogEditarEscopo`).

- [ ] **Step 5.3: Implementar `DialogEditarEscopo`**

Em `app/(app)/comite/_componentes/dialog-editar-escopo.tsx` (`"use client"`):
- Props: `{ membroId, membroNome, aberto, onFechar }`.
- Ao abrir: `useEffect` chama rota/action que devolve `{ escopo, projetoIds, daEquipe, outros }` — precisa de uma Server Action de leitura (`carregarEstadoParaEditor(membroId): Promise<...>`) em `actions.ts` que combina `carregarEscopoDoMembro` + `carregarProjetosParaEscopo(member.user_id, tenant.id)`.
- Dentro: `<EditorEscopoMembro>` com estado local.
- Botões: Cancelar / Salvar. Salvar chama `editarEscopoMembroComite(membroId, escopo, projetoIds)` + fecha + `router.refresh()`.

- [ ] **Step 5.4: Adicionar Server Action `carregarEstadoParaEditor(membroId)`**

Em `actions.ts`. Lê user_id e tenant_id do membro, chama as duas funções de `lib/data/comite.ts`, devolve objeto. Checa `podeDecidir` antes.

- [ ] **Step 5.5: Teste manual — editar escopo**

Rodar `npm run dev`. Em `/comite?aba=config`:
- Como admin, adicionar membro (fluxo da Task 6 ainda nova; usar um SQL direto se Task 6 não estiver pronta: `insert into comite_membros ... escopo='projetos'; insert into comite_membros_projetos ...`).
- Clicar na etiqueta "N projetos" do membro restrito.
- Confirmar que o diálogo abre com Equipe pré-marcada, projetos salvos marcados.
- Alterar, salvar, confirmar que lista atualiza e etiqueta reflete.

Expected: tudo funcional, sem erros no console.

- [ ] **Step 5.6: tsc + lint + build**

Run: `npm run typecheck && npm run lint && npm run build`

Expected: limpo.

- [ ] **Step 5.7: Commit**

```bash
git add app/\(app\)/comite/configuracoes.tsx app/\(app\)/comite/_componentes/dialog-editar-escopo.tsx app/\(app\)/comite/page.tsx app/\(app\)/comite/tipos.ts app/\(app\)/comite/actions.ts
git commit -m "feat(comite): lista de membros com etiqueta e editor de escopo"
```

---

## Task 6: Diálogo de adicionar membro com escopo

**Files:**
- Create: `app/(app)/comite/_componentes/dialog-adicionar-membro.tsx`
- Modify: `app/(app)/comite/configuracoes.tsx`

**Interfaces:**
- Consumes (Task 2): `carregarProjetosParaEscopo` via Server Action; (Task 3): `adicionarMembroDoComite(userId, escopo, projetoIds)`; (Task 4): `EditorEscopoMembro`.
- Produces: `DialogAdicionarMembro({ usuarios, aberto, onFechar })`.

- [ ] **Step 6.1: Implementar o diálogo**

`app/(app)/comite/_componentes/dialog-adicionar-membro.tsx` (`"use client"`):
- Seletor de usuário (reusa o `Combobox` que já está em `configuracoes.tsx` linhas ~190-210).
- Quando usuário escolhido: chama `carregarProjetosParaEscopoDoUsuario(userId)` (Server Action que embrulha `carregarProjetosParaEscopo` com a sessão do chamador).
- `EditorEscopoMembro` com default `escopo='todos'`.
- Botão "Adicionar" desabilita se:
  - `escopo='todos'` → nunca desabilita (basta ter usuário).
  - `escopo='projetos'` e `projetoIds.length === 0` → desabilita.
- Salvar chama `adicionarMembroDoComite(userId, escopo, projetoIds)` + fecha + `router.refresh()`.

- [ ] **Step 6.2: Trocar o botão "Adicionar" atual por abrir o diálogo**

Em `configuracoes.tsx` linha ~204, onde hoje chama `adicionarMembroDoComite(id)` diretamente ao escolher no combobox, passar a abrir o `DialogAdicionarMembro` em vez.

- [ ] **Step 6.3: Teste manual — adicionar restrito e todos**

- Como admin, "Adicionar" → escolher usuário → escolher "Em projetos específicos" → Equipe pré-marcada → ajustar → "Adicionar".
- Confirma que entrou na lista com etiqueta "N projetos" clicável.
- "Adicionar" outro usuário → "Em todos os projetos" (default) → "Adicionar" → aparece com "Todos os projetos".

Expected: ambos entram, caixa do membro restrito só mostra pedidos dos projetos dele (testar via `?aba=jobs` abrindo com sessão do membro ou simulando).

- [ ] **Step 6.4: tsc + lint + build**

Run: `npm run typecheck && npm run lint && npm run build`

Expected: limpo.

- [ ] **Step 6.5: Commit**

```bash
git add app/\(app\)/comite/_componentes/dialog-adicionar-membro.tsx app/\(app\)/comite/configuracoes.tsx
git commit -m "feat(comite): dialogo de adicionar membro com escopo"
```

---

## Task 7: Documentação — ADR 306 + updates

Última task: tudo que o resto do sistema precisa saber sobre o modelo novo.

**Files:**
- Create: `docs/decisions/306-escopo-por-projetos-no-membro-do-comite.md`
- Modify: `docs/decisions/223-comite-de-aprovacoes.md`
- Modify: `docs/decisions/README.md`

**Interfaces:**
- Consumes: as decisões já tomadas (spec + plano) e o código implementado nas Tasks 1-6.

- [ ] **Step 7.1: Escrever ADR 306**

`docs/decisions/306-escopo-por-projetos-no-membro-do-comite.md`, no padrão das outras:
- Cabeçalho: `# 306 — Escopo por projetos no membro do Comitê de Aprovações`
- `**Data:** 2026-12-11`
- `**Status:** implementada em 2026-12-11.`
- `**Quem decidiu:** Antonio. Pedido em 2026-12-11.`
- `**Revê:** a [223](223-comite-de-aprovacoes.md): "quem é membro decide em tudo" vira "quem é membro decide no escopo dele".`
- `**Migration:** 20261211010001_comite_membro_escopo_por_projetos.sql`.
- Corpo:
  - "O problema" — hoje membro vê a caixa inteira; Felipe Berber deveria decidir só nos projetos que participa.
  - "As três opções" — derivado da Equipe / lista escolhida / híbrido. Escolhido híbrido e por quê.
  - "O que mudou" — coluna `escopo`, tabela `comite_membros_projetos`, coluna denormalizada `projeto_id` em `comite_pedidos`, funções com `pedido_id` opcional.
  - "Regras invariantes" — bypass de service role mantido; projeto arquivado continua no escopo até ser tirado na mão; linhas do Comitê não espelham Equipe em runtime, só no default do seletor.
  - "Interações" — admin vê tudo; pedido sem membro no escopo cai só pros admins, sem aviso.

- [ ] **Step 7.2: Atualizar ADR 223**

Em `docs/decisions/223-comite-de-aprovacoes.md`:
- Logo depois da linha `**Migrations:**`, adicionar aviso no padrão da 225:
  ```
  > ⚠️ **Regra nova pela [306](306-escopo-por-projetos-no-membro-do-comite.md)
  > (2026-12-11):** membro pode ter escopo restrito a projetos específicos.
  > O comportamento de todos os membros atuais é equivalente ao de hoje
  > (escopo `'todos'`).
  ```
- Na seção "Quem decide" (linhas ~38-46), adicionar um parágrafo no fim: "Desde a 306, um membro pode ter escopo `'todos'` (como antes) ou `'projetos'`. A trava do acesso sai da função `pode_decidir_no_comite(tenant_id, pedido_id)`, que cruza o escopo com o projeto do pedido (coluna denormalizada `comite_pedidos.projeto_id`)."

- [ ] **Step 7.3: Atualizar índice de decisões**

Em `docs/decisions/README.md`, acrescentar uma linha na tabela em ordem numérica:
```
| 306 | [Escopo por projetos no membro do Comitê de Aprovações](306-escopo-por-projetos-no-membro-do-comite.md) | 2026-12-11 |
```

- [ ] **Step 7.4: Commit**

```bash
git add docs/decisions/306-escopo-por-projetos-no-membro-do-comite.md docs/decisions/223-comite-de-aprovacoes.md docs/decisions/README.md
git commit -m "docs(comite): ADR 306 — escopo por projetos no membro"
```

---

## Depois das Tasks

- **Nunca pushar sem autorização explícita.** Commits ficam locais; avisar o Antonio que estão prontos.
- Se durante a execução surgir decisão destrutiva (ex: migração precisar alterar tipo de coluna já populada), parar e perguntar — regra do `docs/FLUXO-BANCO.md`.
- Se uma UI mudar e não for testada em navegador, dizer explicitamente no fim ("não validei em browser").
