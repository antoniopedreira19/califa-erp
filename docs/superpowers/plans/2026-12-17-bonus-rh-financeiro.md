# Bônus de Pessoal — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar o fluxo "Bônus" no módulo People/RH — criação por competência, importação xlsx, edição e envio (um a um ou em lote) pro Financeiro, aparecendo na tab People do Contas a Pagar com badge "BÔNUS" e caindo em conta DRE "Bonificação".

**Architecture:** Espelha o padrão de 13º/rescisão. Duas tabelas RH (`bonus_folhas` + `bonus_linhas`) com snapshot congelado; envio vira linha em `folhas_pagamento` com `tipo='bonus'` discriminando; triggers propagam pagamento e devolução. `vw_people_aprovar_financeiro` recebe branch novo. Badge "BÔNUS" variante `amarelo` em people-list. DRE recebe conta nova "Bonificação" dentro de "Despesa com Pessoal".

**Tech Stack:** Next.js App Router (server components), Supabase Postgres + RLS, React Hook Form + Zod, shadcn/ui, Tailwind, lucide-react, ExcelJS para parser xlsx, `node --test` + tsx para testes de lib pura.

**Spec:** `docs/superpowers/specs/2026-12-17-bonus-rh-financeiro-design.md`

## Global Constraints

- **Fluxo de banco (CLAUDE.md § FLUXO-BANCO):** toda migration numerada, aplicada pelo MCP; `authenticated` recebe GRANT, `anon` nunca; policies usam helpers `is_tenant_admin`/`is_tenant_rh`; cada `ALTER TYPE ADD VALUE` é migration isolada.
- **Multi-tenant:** toda query/policy filtra `tenant_id`.
- **PII (CLAUDE.md § PII):** testes/fixtures usam `COLABORADOR NNN EXEMPLO` + CPF `190.000.NNN-00` — nenhum nome real.
- **Performance (CLAUDE.md § PERFORMANCE):** `prefetch={false}` em Links de lista 5+; `Promise.all` em queries independentes; índice em FK nova; policies RLS com `(select auth.uid())` quando couber.
- **Ortografia pt-BR:** toda string visível com acentos corretos.
- **Elegibilidade:** apenas `tipo_contratacao in ('pj','mei')`. CLT/estagio/sócio não entram no MVP (bloqueio em server action + UI).
- **Valor cheio:** sem desconto de INSS/IRRF (regra PJ idêntica à 13º-PJ).
- **Identidade visual:** cores/variantes de badge seguem a decisão de 14/12/2026 em people-list; nova variante `amarelo` = `bg-amber-100 text-amber-800`.
- **Tipos à mão (CLAUDE.md):** `lib/types.ts` recebe `BonusFolha`, `BonusLinha` manualmente no mesmo commit da migration que usa.
- **Teste de lib pura:** `node --import tsx --test <arquivo>`. Registrar script em `package.json`.

## Review Focus

Entradas que o spec implica mas que nenhuma task cobre diretamente — cada uma tem teste atribuído à task-dona na lista abaixo:

1. **Nome do xlsx com acento diferente do cadastro** ("Álezis" vs "Alezis"). Esperado: match depois de NFD + lower + trim; preview mostra match. — **Task 3**.
2. **Colaborador PJ muda pra CLT entre criar linha e enviar.** Esperado: envio rejeita a linha com mensagem clara; folha fica `parcial_enviada`. — **Task 8**.
3. **Multiplicador = 0 ou negativo no xlsx.** Esperado: linha vai pra "não importada" com motivo "valor inválido"; CHECK no banco também barra. — **Task 3**.
4. **Dois usuários criam folha do mesmo mês simultaneamente.** Esperado: UNIQUE constraint explode no 2º com mensagem "Folha de MM/YYYY já existe". — **Task 5**.
5. **Devolução pelo Financeiro depois do envio.** Esperado: linha volta pra `rascunho`, `observacao_financeiro` preenchida, folha reavaliada. — **Task 10**.
6. **Bônus aparece no quadro de NFs do colaborador antes do RH enviar.** Esperado: pré-envio, nada em `vw_nf_pendentes_colaborador` (bônus só vive em `bonus_linhas` com RLS admin+rh); pós-envio, aparece rotulado "Bônus · Mês/Ano" distinto da folha mensal. — **Task 8** (migration 8 + teste da trava).

---

### Task 1: Fundação de banco (tabelas RH + integração folhas_pagamento + triggers)

Entrega a estrutura toda do lado banco. Sem UI, sem lib. Validação: `apply_migration` pelo MCP + conferência das colunas/policies/triggers.

**Files:**
- Create: `supabase/migrations/20261217100001_folha_tipo_add_bonus.sql`
- Create: `supabase/migrations/20261217100002_nf_anexo_escopo_add_bonus.sql`
- Create: `supabase/migrations/20261217100003_bonus_fundacao.sql`
- Create: `supabase/migrations/20261217100004_folhas_pagamento_bonus_linha_id.sql`
- Create: `supabase/migrations/20261217100005_bonus_triggers.sql`

**Interfaces:**
- Produces:
  - Enums `bonus_folha_status` (`rascunho | parcial_enviada | enviada | concluida`) e `bonus_linha_status` (`rascunho | enviada | aprovada | paga | devolvida`).
  - Valores novos em `folha_tipo` e `nf_anexo_escopo`: `'bonus'`.
  - Tabelas `bonus_folhas` (`id, tenant_id, competencia_ano smallint, competencia_mes smallint, nome text, status, criada_em, criada_por, created_at, updated_at`, UNIQUE `(tenant_id, competencia_ano, competencia_mes)`).
  - Tabela `bonus_linhas` (`id, tenant_id, folha_id, colaborador_id, snapshot_nome, snapshot_cpf, snapshot_tipo_contratacao, snapshot_funcao, snapshot_salario numeric(14,2), multiplicador numeric(10,4) null, valor_bruto numeric(14,2) not null check (valor_bruto > 0), observacao, status, enviada_em, enviada_por, observacao_financeiro, created_at, updated_at`, UNIQUE `(folha_id, colaborador_id)`, CHECK `multiplicador is null or multiplicador > 0`).
  - Coluna `folhas_pagamento.bonus_linha_id uuid references bonus_linhas(id) on delete set null` + índice parcial.
  - Triggers:
    - `trg_bonus_linhas_imutabilidade_pos_envio` em `bonus_linhas` — BEFORE UPDATE barra edição de `multiplicador`/`valor_bruto`/`colaborador_id` quando `status != 'rascunho'`.
    - `trg_folha_bonus_propaga_pagamento` em `folhas_pagamento` AFTER UPDATE OF status — quando `tipo='bonus'` e `status→'paga'`, atualiza `bonus_linhas.status='paga'` via `bonus_linha_id`.
    - `trg_folha_bonus_propaga_devolucao` em `folhas_pagamento` AFTER UPDATE OF status — quando `tipo='bonus'` e `status→'pendente_correcao'`, volta `bonus_linhas.status='rascunho'`.

- [ ] **Step 1: Escrever migration 1 (folha_tipo add bonus)**

Conteúdo: comentário com motivo, `alter type public.folha_tipo add value if not exists 'bonus';`. Isolada (regra FLUXO-BANCO).

- [ ] **Step 2: Escrever migration 2 (nf_anexo_escopo add bonus)**

Mesmo padrão, enum `nf_anexo_escopo`.

- [ ] **Step 3: Escrever migration 3 (bonus fundação)**

Cria enums `bonus_folha_status` e `bonus_linha_status`, as duas tabelas (`bonus_folhas` + `bonus_linhas`) com todos os campos do Interfaces acima, RLS habilitada, duas policies (`bonus_folhas_rh_admin_all` e `bonus_linhas_rh_admin_all`) usando `public.is_tenant_admin(tenant_id) or public.is_tenant_rh(tenant_id)`, GRANT select/insert/update/delete pra `authenticated`, triggers `updated_at` reaproveitando `fn_set_updated_at`, índices (`idx_bonus_linhas_colaborador`, `idx_bonus_linhas_status (folha_id, status)`, `idx_bonus_folhas_tenant_comp`).

- [ ] **Step 4: Escrever migration 4 (folhas_pagamento.bonus_linha_id)**

`alter table folhas_pagamento add column if not exists bonus_linha_id uuid references bonus_linhas(id) on delete set null;` + índice parcial `where bonus_linha_id is not null`.

- [ ] **Step 5: Escrever migration 5 (triggers)**

Três triggers acima. O de imutabilidade em `bonus_linhas` é BEFORE UPDATE e levanta `exception 'Linha de bônus em status % não pode ser editada', old.status` quando `old.status != 'rascunho'` e algum campo monitorado mudou. Os outros dois são AFTER UPDATE OF status em `folhas_pagamento`, lendo `bonus_linha_id`.

- [ ] **Step 6: Aplicar as 5 migrations pelo MCP, em ordem**

Cada uma via `apply_migration` do MCP Supabase. Entre migration 1-2 e as outras, o Postgres pode exigir que a transação do ALTER TYPE feche; aplicar em chamadas separadas.

- [ ] **Step 7: Verificar pelo MCP**

Consultar via `execute_sql`:
- `select enum_range(null::folha_tipo)` — deve conter `'bonus'`.
- `select enum_range(null::nf_anexo_escopo)` — deve conter `'bonus'`.
- `select column_name, data_type from information_schema.columns where table_name='bonus_linhas'` — todas as colunas esperadas.
- `select policyname from pg_policies where tablename in ('bonus_folhas','bonus_linhas')` — duas policies.
- `select grantee, privilege_type from information_schema.table_privileges where table_name in ('bonus_folhas','bonus_linhas')` — `authenticated` com 4 privilégios, `anon` sem nada.
- `select tgname from pg_trigger where tgrelid::regclass::text in ('bonus_linhas','folhas_pagamento') and tgname like 'trg_bonus%' or tgname like 'trg_folha_bonus%'` — 3 triggers.

- [ ] **Step 8: Teste SQL de smoke (manual, sandbox)**

Via `execute_sql` no tenant sandbox:
```sql
-- cria folha
insert into bonus_folhas (tenant_id, competencia_ano, competencia_mes)
values ('<tenant_sandbox>', 2026, 12) returning id;
-- cria linha fake
insert into bonus_linhas (tenant_id, folha_id, colaborador_id, snapshot_nome, snapshot_tipo_contratacao, snapshot_funcao, snapshot_salario, valor_bruto)
values ('<tenant>','<folha_id>','<colab_pj_id>','COLABORADOR TESTE','pj','Dev',5000,2500) returning id;
-- confirma que NÃO consegue updateat valor_bruto depois de passar pra 'enviada':
update bonus_linhas set status='enviada' where id='<linha>';
update bonus_linhas set valor_bruto=9999 where id='<linha>'; -- deve dar exception
-- limpeza:
delete from bonus_folhas where id='<folha_id>';
```

Esperado: último `update` do `valor_bruto` falha com a exception; delete em cascata limpa linhas.

- [ ] **Step 9: Commit**

```bash
git add supabase/migrations/20261217100001_folha_tipo_add_bonus.sql \
        supabase/migrations/20261217100002_nf_anexo_escopo_add_bonus.sql \
        supabase/migrations/20261217100003_bonus_fundacao.sql \
        supabase/migrations/20261217100004_folhas_pagamento_bonus_linha_id.sql \
        supabase/migrations/20261217100005_bonus_triggers.sql
git commit -m "feat(rh/bonus): fundação de banco — tabelas, enums, integração com folhas_pagamento, triggers"
```

---

### Task 2: Lib pura — cálculo de valor do bônus

Função pura testada que o UI e o importador reutilizam.

**Files:**
- Create: `lib/bonus/calc.ts`
- Test: `lib/bonus/calc.test.ts`
- Modify: `package.json` (adicionar script `test:bonus-calc`)

**Interfaces:**
- Produces:
  - `calcularValorBonus({ salario: number, multiplicador: number | null, valorManual: number | null }): { valor: number, origem: 'multiplicador' | 'manual' }`.
  - Regra: se `multiplicador != null && multiplicador > 0`, `valor = round2(salario * multiplicador)`, `origem = 'multiplicador'`. Senão, `valor = valorManual`, `origem = 'manual'`.
  - Lança `Error('Multiplicador e valor manual ambos inválidos')` se `multiplicador == null && (valorManual == null || valorManual <= 0)`.
  - `round2(n: number): number` exposto como helper interno (não exportado) — usa `Math.round(n * 100) / 100`.

- [ ] **Step 1: Escrever os testes failing**

```typescript
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcularValorBonus } from './calc';

test('multiplicador preenchido: valor = salario * multiplicador', () => {
  const r = calcularValorBonus({ salario: 5000, multiplicador: 0.5, valorManual: null });
  assert.equal(r.valor, 2500);
  assert.equal(r.origem, 'multiplicador');
});

test('multiplicador 1,5 em salario 12000: 18000', () => {
  const r = calcularValorBonus({ salario: 12000, multiplicador: 1.5, valorManual: null });
  assert.equal(r.valor, 18000);
});

test('sem multiplicador: usa valor manual', () => {
  const r = calcularValorBonus({ salario: 5000, multiplicador: null, valorManual: 1234.56 });
  assert.equal(r.valor, 1234.56);
  assert.equal(r.origem, 'manual');
});

test('round de 2 casas: 3333.333 vira 3333.33', () => {
  const r = calcularValorBonus({ salario: 6666.666, multiplicador: 0.5, valorManual: null });
  assert.equal(r.valor, 3333.33);
});

test('ambos vazios: lança erro', () => {
  assert.throws(() => calcularValorBonus({ salario: 5000, multiplicador: null, valorManual: null }));
});

test('multiplicador = 0: trata como ausente, usa valorManual se existir', () => {
  const r = calcularValorBonus({ salario: 5000, multiplicador: 0, valorManual: 100 });
  assert.equal(r.valor, 100);
  assert.equal(r.origem, 'manual');
});
```

- [ ] **Step 2: Rodar os testes (devem falhar)**

Run: `node --import tsx --test lib/bonus/calc.test.ts`
Expected: FAIL — `calcularValorBonus` não existe.

- [ ] **Step 3: Implementar `calcularValorBonus` em `lib/bonus/calc.ts`**

Assinatura e regra conforme Interfaces. Nada além do que os testes pedem.

- [ ] **Step 4: Rodar os testes (devem passar)**

Run: `node --import tsx --test lib/bonus/calc.test.ts`
Expected: PASS em todos.

- [ ] **Step 5: Adicionar script em `package.json`**

Em `scripts`: `"test:bonus-calc": "node --import tsx --test lib/bonus/calc.test.ts"`.

- [ ] **Step 6: Commit**

```bash
git add lib/bonus/calc.ts lib/bonus/calc.test.ts package.json
git commit -m "feat(rh/bonus): lib pura de cálculo de valor do bônus"
```

---

### Task 3: Lib pura — importador xlsx

Parser do xlsx + normalização de nome + match contra lista de colaboradores. Não toca banco; retorna o preview que a UI vai renderizar.

**Files:**
- Create: `lib/bonus/importador.ts`
- Test: `lib/bonus/importador.test.ts`
- Create: `lib/bonus/fixtures/bonus-exemplo.xlsx` (gerado por script fixture, nomes `COLABORADOR 001 EXEMPLO`, `COLABORADOR 002 EXEMPLO` etc.)
- Create: `lib/bonus/fixtures/gerar-fixture.ts` (gera o xlsx, roda manualmente uma vez)
- Modify: `package.json` (`test:bonus-importador`)

**Interfaces:**
- Consumes: `calcularValorBonus` da Task 2.
- Produces:
  - `normalizarNome(nome: string): string` — NFD + remove diacríticos + lower + trim + colapsa whitespace.
  - `parseBonusXlsx(buffer: ArrayBuffer): { nome: string, salario: number | null, multiplicador: number | null, valorBruto: number | null }[]` — lê 1ª aba, header linha 1 (`URSO | SALÁRIO ATUAL | % | BÔNUS`), linhas 2+. Ignora linhas em branco. Não valida nada aqui.
  - `type ColaboradorElegivel = { id: string, nome: string, tipo_contratacao: 'pj'|'mei', salario: number, ativo: boolean }`.
  - `type LinhaImportada = { nome_xlsx: string, colaborador_id: string, snapshot_salario: number, multiplicador: number | null, valor_bruto: number }`.
  - `type LinhaRejeitada = { nome_xlsx: string, motivo: 'nao_encontrado' | 'nao_elegivel' | 'duplicada' | 'valor_invalido' | 'inativo' }`.
  - `casarImportacao({ linhasXlsx, elegiveis, jaNaFolha }: { linhasXlsx: ReturnType<parseBonusXlsx>, elegiveis: ColaboradorElegivel[], jaNaFolha: Set<string> }): { importadas: LinhaImportada[], rejeitadas: LinhaRejeitada[] }` — para cada linha xlsx: normaliza nome, procura em `elegiveis`; aplica regras de rejeição; pra importadas, calcula `valor_bruto` usando `calcularValorBonus`.

- [ ] **Step 1: Criar fixture xlsx**

`lib/bonus/fixtures/gerar-fixture.ts` com ExcelJS cria arquivo com 6 linhas usando `COLABORADOR 001 EXEMPLO`...`COLABORADOR 006 EXEMPLO`. Cobre casos: acento no header, linha em branco, multiplicador sem bônus, bônus sem multiplicador, multiplicador negativo. Rodar `tsx lib/bonus/fixtures/gerar-fixture.ts` gera `bonus-exemplo.xlsx`. Commitar o xlsx gerado também.

- [ ] **Step 2: Escrever testes failing**

Pelo menos:
- `normalizarNome("Álezis Mateus")` === `"alezis mateus"`.
- `normalizarNome("  COLABORADOR  001  EXEMPLO  ")` === `"colaborador 001 exemplo"`.
- `parseBonusXlsx(buffer)` retorna 5 linhas (6 dados menos 1 em branco).
- **(cobre Review Focus #1)** `casarImportacao` casa `"ÁLEZIS"` com colaborador cadastrado como `"Alezis"` (match normalizado).
- `casarImportacao` rejeita com `nao_encontrado` quando nome não existe.
- `casarImportacao` rejeita com `nao_elegivel` quando colaborador é CLT.
- `casarImportacao` rejeita com `duplicada` quando já tem na folha.
- `casarImportacao` rejeita com `inativo` quando `ativo=false`.
- **(cobre Review Focus #3)** `casarImportacao` rejeita com `valor_invalido` quando multiplicador=-1 e sem valor manual.
- `casarImportacao` com multiplicador preenchido usa `snapshot_salario` (não o salário do xlsx) — testar com `salario_xlsx=9999` e `salario_cadastro=5000`, `multiplicador=0.5` ⇒ `valor_bruto=2500`.

- [ ] **Step 3: Rodar (devem falhar)**

Run: `node --import tsx --test lib/bonus/importador.test.ts`
Expected: FAIL.

- [ ] **Step 4: Implementar**

`normalizarNome`, `parseBonusXlsx` (usa ExcelJS, já é dep do projeto — conferir), `casarImportacao` com ordem de rejeição: `duplicada > inativo > nao_elegivel > nao_encontrado > valor_invalido`.

- [ ] **Step 5: Rodar (devem passar)**

- [ ] **Step 6: Script + commit**

Em `package.json`: `"test:bonus-importador": "node --import tsx --test lib/bonus/importador.test.ts"`.

```bash
git add lib/bonus/importador.ts lib/bonus/importador.test.ts \
        lib/bonus/fixtures/bonus-exemplo.xlsx lib/bonus/fixtures/gerar-fixture.ts \
        package.json
git commit -m "feat(rh/bonus): parser xlsx + normalização de nome + regras de match"
```

---

### Task 4: Permissões + types TypeScript

Permissões no sistema de autorização + tipos à mão em `lib/types.ts`. Conforme CLAUDE.md, types manuais são coescritos com a migration que os usa — como a migration já rodou na Task 1, agora é atualizar.

**Files:**
- Create: `supabase/migrations/20261217100006_permissoes_bonus.sql`
- Modify: `lib/permissoes.ts` (três permissões novas — padrão de `rh.decimo_terceiro.*`)
- Modify: `lib/types.ts` (adicionar `BonusFolha`, `BonusLinha`, extender `PeopleAprovarItem['escopo_tipo']` para incluir `'bonus'`)

**Interfaces:**
- Produces:
  - Permissões `rh.bonus.ver` (admin, rh, financeiro), `rh.bonus.editar` (admin, rh), `rh.bonus.enviar` (admin, rh).
  - Tipo `BonusFolha = { id, tenant_id, competencia_ano, competencia_mes, nome, status, criada_em, criada_por, total_linhas?, total_bruto? }`.
  - Tipo `BonusLinha = { id, folha_id, colaborador_id, snapshot_nome, snapshot_cpf, snapshot_tipo_contratacao, snapshot_funcao, snapshot_salario, multiplicador, valor_bruto, status, enviada_em, observacao, observacao_financeiro }`.
  - `NfAnexoEscopo` (ou enum equivalente usado) com `'bonus'` incluído.

- [ ] **Step 1: Escrever migration de permissões**

Se o projeto tem tabela `permissoes_papeis` ou similar, inserir as linhas. Se é só em `lib/permissoes.ts` (Grep sugere que sim — linhas 322-347), a migration pode ser só comentário documentando ou ser omitida. Ler `lib/permissoes.ts` e confirmar onde mora a verdade: se é TypeScript puro, pular a migration SQL e manter só a modificação em `lib/permissoes.ts`. Se tiver tabela, ambos.

- [ ] **Step 2: Adicionar as 3 permissões em `lib/permissoes.ts`**

Mesmo padrão de `rh.decimo_terceiro.*` (linhas 346-347):
```ts
"rh.bonus.ver":    ["administrador", "rh", "financeiro"],
"rh.bonus.editar": ["administrador", "rh"],
"rh.bonus.enviar": ["administrador", "rh"],
```

- [ ] **Step 3: Rodar `test:permissoes` pra garantir que não quebrou**

Run: `npm run test:permissoes`
Expected: PASS (permissões novas podem exigir atualização do teste; se sim, adicionar casos simples).

- [ ] **Step 4: Adicionar tipos em `lib/types.ts`**

`BonusFolha`, `BonusLinha` com todos os campos refletindo as colunas das tabelas da Task 1. Adicionar `'bonus'` em `NfAnexoEscopo` (tipo que tipa `PeopleAprovarItem['escopo_tipo']`).

- [ ] **Step 5: Rodar `typecheck`**

Run: `npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261217100006_permissoes_bonus.sql lib/permissoes.ts lib/types.ts
git commit -m "feat(rh/bonus): permissões + types"
```

---

### Task 5: Página `/rh/bonus` (lista de folhas) + card no `/rh`

Primeira tela: lista as folhas de bônus (cards por competência). Botão "Nova folha de bônus" cria a folha vazia e redireciona. Card no dashboard `/rh`.

**Files:**
- Create: `app/(app)/rh/bonus/page.tsx` (server component, lista)
- Create: `app/(app)/rh/bonus/_components/criar-folha-button.tsx` (client, dialog "Nova folha" — competência ano/mês + nome opcional)
- Create: `app/(app)/rh/bonus/_components/folha-card.tsx` (card individual)
- Create: `app/(app)/rh/bonus/actions.ts` (server action `criarFolhaBonus({ competencia_ano, competencia_mes, nome })`)
- Modify: `app/(app)/rh/page.tsx` (adicionar card "Bônus")
- Modify: `app/(app)/rh/dashboard/page.tsx` (se houver card aggregator, opcional; skip se não tiver)

**Interfaces:**
- Consumes: permissões da Task 4, tipos da Task 4.
- Produces:
  - Rota `/rh/bonus` renderiza grid de `FolhaCard` + header + botão "Nova folha".
  - Server action `criarFolhaBonus` retorna `{ ok: true, id } | { ok: false, message }`. Em caso de UNIQUE violation, mensagem clara (Review Focus #4).

- [ ] **Step 1: Escrever `/rh/bonus/page.tsx`**

Server component. `requireSession()` + check `pode(session.activeRole, "rh.bonus.ver")` → redirect. Query:
```ts
const [folhasRes, agregadosRes] = await Promise.all([
  supabase.from("bonus_folhas").select("id, competencia_ano, competencia_mes, nome, status, criada_em")
    .eq("tenant_id", session.activeTenant.id).order("competencia_ano", { ascending: false }).order("competencia_mes", { ascending: false }),
  supabase.from("bonus_linhas").select("folha_id, valor_bruto").eq("tenant_id", session.activeTenant.id),
]);
```
Agrega `total_linhas` e `total_bruto` por folha no server. Renderiza grid `md:grid-cols-2 xl:grid-cols-3` com `FolhaCard`. `EmptyState` quando vazio. Botão "Nova folha" só se `pode(role, "rh.bonus.editar")`.

- [ ] **Step 2: Escrever `FolhaCard`**

`Link` com `prefetch={false}` (CLAUDE.md § PERFORMANCE) pra `/rh/bonus/[id]`. Design igual ao card de 13º (ícone `Sparkles` lucide, badge de status, grid de 2 colunas com total de colaboradores e total bruto). Classe de hover `hover:border-california-red/30 hover:shadow-elevated`.

- [ ] **Step 3: Escrever `criar-folha-button.tsx`**

Client component. Dialog shadcn com form (React Hook Form + Zod): `competencia_ano`, `competencia_mes` (1-12), `nome` opcional. Botão "Criar" chama `criarFolhaBonus`, em sucesso `router.push("/rh/bonus/{id}")`.

- [ ] **Step 4: Escrever `actions.ts`**

```ts
"use server";
export async function criarFolhaBonus(input: { competencia_ano: number; competencia_mes: number; nome?: string }): Promise<{ ok: true; id: string } | { ok: false; message: string }> { /* ... */ }
```
Valida permissão `rh.bonus.editar`. Insert em `bonus_folhas`. Trata UNIQUE violation (código Postgres `23505`) com mensagem: `"Folha de ${MM}/${YYYY} já existe. Abra a folha existente para adicionar colaboradores."` (**Review Focus #4**). Audit log `rh.bonus.folha.criada`.

- [ ] **Step 5: Atualizar `/rh/page.tsx`**

Adicionar `RhCard` novo após 13º: `href="/rh/bonus"`, `icon={Sparkles}`, `title="Bônus"`, `description="Bônus de pessoal por competência, com envio em lote ao financeiro."`, `count = folhas_do_ano_corrente` (query nova adicionada ao `Promise.all` existente).

- [ ] **Step 6: Teste manual E2E**

- Abrir `/rh`, ver card "Bônus" com count 0.
- Abrir `/rh/bonus`, empty state aparece.
- Criar folha dez/2026 → redireciona pra `/rh/bonus/<id>` (página ainda não existe, OK — ver Task 6).
- Voltar pra `/rh/bonus`, card aparece com 0 colaboradores.
- Tentar criar folha dez/2026 de novo → mensagem de UNIQUE.

- [ ] **Step 7: `lint` + `typecheck` + `build`**

Run: `npm run lint && npm run typecheck && npm run build`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add app/(app)/rh/bonus/ app/(app)/rh/page.tsx
git commit -m "feat(rh/bonus): página de lista de folhas + card no dashboard RH"
```

---

### Task 6: Página `/rh/bonus/[id]` — planilha, adicionar colaborador manual, editar multiplicador

Tela de detalhe. Planilha com linhas da folha, ações de edição inline, adicionar colaborador PJ/MEI, excluir linha rascunho. Sem envio ainda (Task 8) e sem importador (Task 7).

**Files:**
- Create: `app/(app)/rh/bonus/[id]/page.tsx` (server component)
- Create: `app/(app)/rh/bonus/[id]/planilha-bonus.tsx` (client, tabela)
- Create: `app/(app)/rh/bonus/[id]/adicionar-colaborador-dialog.tsx` (client, combobox)
- Create: `app/(app)/rh/bonus/[id]/actions.ts` (server actions da folha detalhada)

**Interfaces:**
- Consumes: tipos Task 4, calc Task 2.
- Produces:
  - Rota `/rh/bonus/[id]` com header (competência, status, totais), botões (adicionar colaborador, importar — desabilitado por ora, enviar — desabilitado por ora), tabela.
  - Server actions:
    - `adicionarColaboradorNaFolha({ folhaId, colaboradorId, multiplicador?, valorManual? })`: cria `bonus_linhas` com snapshot. Valida PJ/MEI ativo, não-duplicado, `calcularValorBonus`.
    - `editarLinhaBonus({ linhaId, multiplicador?, valorManual?, observacao? })`: só se `status='rascunho'`. Recalcula `valor_bruto`.
    - `removerLinhaBonus({ linhaId })`: só se `status='rascunho'`.

- [ ] **Step 1: Server component `page.tsx`**

Busca folha + linhas em `Promise.all`:
```ts
const [folhaRes, linhasRes] = await Promise.all([
  supabase.from("bonus_folhas").select("*").eq("id", params.id).single(),
  supabase.from("bonus_linhas").select("*").eq("folha_id", params.id).order("snapshot_nome"),
]);
```
Checa permissão `rh.bonus.ver`. Passa `editavel = pode(role, "rh.bonus.editar") && folha.status !== 'concluida'` pra planilha. Header: `Bônus · ${nomeMes}/${ano}` + badge status + totais (linhas, bruto, por status).

- [ ] **Step 2: `planilha-bonus.tsx`**

Client. `<table className="table-fixed w-full">` + `<colgroup>` com larguras pensadas (CLAUDE.md § Planilhas). Colunas: checkbox | Colaborador | Tipo | Salário snapshot | Multiplicador | Valor bruto | Status | Ação. Edição inline do multiplicador (input numérico) via `editarLinhaBonus` com debounce ou `onBlur`. Linhas `!rascunho` são read-only. `TruncateTooltip linhas={2}` no nome. Rodapé usa mesmo `colgroup`.

- [ ] **Step 3: `adicionar-colaborador-dialog.tsx`**

Combobox shadcn que busca `colaboradores` ativos PJ/MEI do tenant NÃO presentes já na folha. Form: colaborador, multiplicador OU valor manual (um dos dois obrigatório — validação Zod). Submete `adicionarColaboradorNaFolha`.

- [ ] **Step 4: `actions.ts`**

Três actions. Validações:
- `adicionarColaboradorNaFolha`: lê `colaboradores` pelo id, checa `tenant_id`, `status='ativo'`, `tipo_contratacao in ('pj','mei')`. Lê `colaboradores_salarios` ou `salario_atual` (confirmar onde salário vive — usar a mesma fonte que 13º usa). Monta snapshot. Chama `calcularValorBonus`. Insert em transação. Audit `rh.bonus.linha.criada`.
- `editarLinhaBonus`: UPDATE só se `status='rascunho'` (trigger também barra, mas erro mais limpo no server). Recalcula `valor_bruto`. Audit `rh.bonus.linha.editada`.
- `removerLinhaBonus`: DELETE só se `status='rascunho'`. Audit `rh.bonus.linha.removida`.

- [ ] **Step 5: Teste manual**

Criar folha (Task 5) → entra em `/rh/bonus/<id>` → adiciona colaborador PJ com multiplicador 0.5 → vê linha com valor calculado → edita multiplicador pra 1.0 → valor atualiza → remove → linha some.

- [ ] **Step 6: `lint` + `typecheck` + `build`**

- [ ] **Step 7: Commit**

```bash
git add app/(app)/rh/bonus/\[id\]/
git commit -m "feat(rh/bonus): planilha da folha — adicionar colaborador, editar multiplicador, remover"
```

---

### Task 7: Dialog de importação xlsx

Usa a lib da Task 3 pra oferecer importação em lote. Preview mostra o que vai ser importado e o que foi rejeitado (com motivo).

**Files:**
- Create: `app/(app)/rh/bonus/[id]/importar-xlsx-dialog.tsx` (client, dialog com upload + preview + confirm)
- Modify: `app/(app)/rh/bonus/[id]/actions.ts` (adicionar `importarBonusXlsxEmLote({ folhaId, linhas: LinhaImportada[] })`)
- Modify: `app/(app)/rh/bonus/[id]/planilha-bonus.tsx` ou `page.tsx` (ligar o botão "Importar xlsx")

**Interfaces:**
- Consumes: `parseBonusXlsx`, `casarImportacao` (Task 3).
- Produces:
  - Dialog com 3 estados: upload → preview → sucesso.
  - Server action `importarBonusXlsxEmLote` cria N linhas em uma RPC ou transação Supabase (`.insert([...])`). Audit `rh.bonus.linha.criada` pra cada.

- [ ] **Step 1: Dialog em 3 estados**

Estado 1: `<input type="file" accept=".xlsx">`. Ao selecionar, lê como ArrayBuffer, chama `parseBonusXlsx` no client.
Estado 2: preview. No server (via action que faz o match), chama `casarImportacao` passando `elegiveis` (query ao banco) e `jaNaFolha` (set de `colaborador_id` já na folha). Mostra duas tabelas: "Serão importadas (N)" e "Não importadas (N)" com motivo por linha.
Estado 3: botão "Confirmar importação" chama `importarBonusXlsxEmLote` → fecha dialog → `router.refresh()`.

- [ ] **Step 2: Server action de preview**

`previewImportacaoBonus({ folhaId, linhasXlsx }): Promise<{ importadas, rejeitadas }>`. Lê colaboradores elegíveis + linhas já existentes, chama `casarImportacao`.

- [ ] **Step 3: Server action de importação**

`importarBonusXlsxEmLote({ folhaId, linhasParaImportar }): Promise<{ ok, criadas, message? }>`. Valida permissão. Para cada linha, monta snapshot completo do colaborador (nome, cpf, tipo, funcao, salario). Insert em uma transação. Se falhar no meio, desfaz tudo. Audit log em lote.

- [ ] **Step 4: Teste manual com fixture**

Usar `lib/bonus/fixtures/bonus-exemplo.xlsx` (gerado em Task 3). Fazer upload, conferir preview, confirmar.

- [ ] **Step 5: Commit**

```bash
git add app/(app)/rh/bonus/\[id\]/importar-xlsx-dialog.tsx app/(app)/rh/bonus/\[id\]/actions.ts app/(app)/rh/bonus/\[id\]/page.tsx app/(app)/rh/bonus/\[id\]/planilha-bonus.tsx
git commit -m "feat(rh/bonus): importação xlsx em lote com preview de match"
```

---

### Task 8: Envio pro Financeiro (um a um e em lote) + atualização people-list

Gera `folhas_pagamento` com `tipo='bonus'` pra cada linha enviada. Atualiza `vw_people_aprovar_financeiro`. Atualiza people-list com badge "BÔNUS" amarelo + filtro.

**Files:**
- Create: `supabase/migrations/20261217100007_vw_people_aprovar_financeiro_com_bonus.sql` (recria view do financeiro)
- Create: `supabase/migrations/20261217100008_vw_nf_pendentes_colaborador_com_bonus.sql` (recria view do quadro do colaborador + corrige filtro de tipo da CTE `folhas`)
- Modify: `app/(app)/rh/bonus/[id]/actions.ts` (adicionar `enviarLinhasBonus({ folhaId, linhaIds: string[] })`)
- Modify: `app/(app)/rh/bonus/[id]/planilha-bonus.tsx` (seleção por checkbox + botão "Enviar selecionados" + confirmação)
- Modify: `app/(app)/financeiro/contas-a-pagar/people-list.tsx` (badge + label + filtro)

**Interfaces:**
- Consumes: Task 1 (coluna `bonus_linha_id`, enum `folha_tipo`).
- Produces:
  - Server action `enviarLinhasBonus(input)`: para cada linha:
    - Re-valida `snapshot_tipo_contratacao in ('pj','mei')` **lendo cadastro atual** (Review Focus #2). Se mudou pra CLT, rejeita essa linha, segue o lote.
    - Insert em `folhas_pagamento` com `tipo='bonus'`, `origem='california'`, `bonus_linha_id`, `salario_base=valor_bruto`, `status='enviada'`.
    - `UPDATE bonus_linhas SET status='enviada', enviada_em=now(), enviada_por=auth.uid() WHERE id=...`.
    - Audit `rh.bonus.linha.enviada`.
  - Retorna `{ enviadas: [{ linhaId, folhaPagamentoId }], rejeitadas: [{ linhaId, motivo }] }`.
  - View `vw_people_aprovar_financeiro` com CTE `bonus_pend` incluída.
  - View `vw_nf_pendentes_colaborador` com CTE `bonus` nova + CTE `folhas` existente corrigida pra filtrar `tipo='salario'` (hoje ela pega qualquer `folha_tipo` e rotula como "folha_mensal" — bug latente que o bônus exporia). Com isso, pré-envio o bônus é invisível pro colaborador (não existe row em `folhas_pagamento` nem em `bonus_linhas` que a RLS dele alcance); pós-envio ele vê a linha corretamente rotulada "Bônus · Dez/2026" pra subir a NF.
  - people-list com badge "BÔNUS" variante `amarelo`, filtro "Bônus" no `ESCOPO_OPCOES`.

**Trava de visibilidade pro colaborador:**
- **Pré-envio:** bônus só existe em `bonus_folhas`/`bonus_linhas`, com RLS `admin OR rh`. Colaborador nem faz SELECT. Lock automático.
- **Pós-envio:** bônus aparece em `folhas_pagamento` com `tipo='bonus'`, `status='enviada'`, e a view corrigida mostra pro colaborador no quadro de NFs. Esse é o comportamento desejado — PJ precisa emitir NF do bônus pra receber.

- [ ] **Step 1: Escrever migration 7 (view do financeiro)**

Recria `vw_people_aprovar_financeiro` com CREATE OR REPLACE. Adiciona CTE `bonus_pend` conforme design §8.4. Preserva as CTEs existentes. Atenção: Postgres pode exigir DROP + CREATE se a shape mudou — se mudou, migrar como DROP/CREATE em transação.

- [ ] **Step 2: Escrever migration 8 (view do colaborador — trava de visibilidade)**

Recria `vw_nf_pendentes_colaborador` com DROP+CREATE (fica em transação). Duas mudanças:
1. **Corrige a CTE `folhas` existente** pra filtrar `WHERE f.tipo = 'salario'` — hoje ela não filtra por `tipo` e rotula tudo como "folha_mensal", o que faria o bônus aparecer com rótulo errado.
2. **Adiciona CTE nova `bonus`:**
```sql
bonus AS (
  SELECT
    fp.tenant_id,
    fp.colaborador_id,
    'bonus'::nf_anexo_escopo                                            AS escopo_tipo,
    fp.id                                                               AS escopo_id,
    'Bônus · ' || to_char(
      make_date(fp.competencia_ano::int, fp.competencia_mes::int, 1),
      'TMMonth/YYYY'
    )                                                                   AS label,
    fp.competencia_ano::int                                             AS competencia_ano,
    fp.competencia_mes::int                                             AS competencia_mes,
    fp.salario_base                                                     AS valor,
    make_date(fp.competencia_ano::int, fp.competencia_mes::int, 3)      AS prazo_anexo,
    fp.status::text                                                     AS _folha_status,
    NULL::uuid                                                          AS _conta_avulsa_id
  FROM public.folhas_pagamento fp
  WHERE fp.tipo = 'bonus'
    AND fp.status NOT IN ('paga')
    AND (fp.competencia_ano * 100 + fp.competencia_mes) >= 202610
)
```
Inclui `bonus` no UNION ALL final da view (`folhas UNION ALL ferias UNION ALL decimo UNION ALL bonus`).

- [ ] **Step 3: Aplicar migrations pelo MCP + verificar**

`apply_migration` nas duas, em ordem. Depois `execute_sql`:
- `SELECT escopo_tipo, count(*) FROM vw_people_aprovar_financeiro GROUP BY 1` — `'bonus'` aparece quando houver linha em `folhas_pagamento` com `tipo='bonus'`.
- **Teste da trava pré-envio:** pegar um `colaborador_id` PJ, criar `bonus_folhas` + `bonus_linhas` em `rascunho`, rodar `SELECT * FROM vw_nf_pendentes_colaborador WHERE colaborador_id='<id>'`. Resultado deve **não conter** nenhuma linha de bônus (porque não há `folhas_pagamento` pra ele ainda).
- **Teste do pós-envio:** inserir `folhas_pagamento` com `tipo='bonus'` manualmente, re-rodar a mesma query — agora linha aparece com `escopo_tipo='bonus'` e `label='Bônus · <Mês>/<Ano>'`.
- **Teste anti-regressão:** confirmar que `folhas_pagamento` com `tipo='decimo_terceiro_1a_parcela'` NÃO aparece mais como "folha_mensal" (a correção do filtro corrige esse bug latente de tabela).

- [ ] **Step 4: Server action `enviarLinhasBonus`**

Lógica no interfaces acima. Em transação por linha (não aborta o lote se uma falhar). Depois do lote, recalcula `bonus_folhas.status`:
- todas as linhas da folha em `enviada/aprovada/paga` → `'enviada'`.
- mistura com `rascunho` → `'parcial_enviada'`.
- todas em `paga` → `'concluida'`.

Já cobre **Review Focus #2** (recheck de tipo).

- [ ] **Step 5: UI de seleção + envio**

Checkbox no header da tabela (seleciona todos rascunho) + checkbox por linha. Botão "Enviar selecionados (N)" habilitado se N≥1. Confirmação: `AlertDialog` com "Enviar N linhas? Depois disso elas ficam imutáveis."

- [ ] **Step 6: people-list — badge "BÔNUS"**

Em [people-list.tsx](app/(app)/financeiro/contas-a-pagar/people-list.tsx):
- `BadgeVariant` adiciona `| "amarelo"`.
- `cls` dentro de `BadgeTipo` adiciona `amarelo: "bg-amber-100 text-amber-800"`.
- `badgeVariantParaEscopo`: `case 'bonus': return "amarelo"`.
- `labelEscopoTipo`: `case 'bonus': return "BÔNUS"`.
- `ESCOPO_OPCOES`: adicionar `{ valor: 'bonus', label: 'Bônus' }`.

- [ ] **Step 7: Teste manual E2E**

1. Criar folha dez/2026, adicionar 2 colaboradores PJ, importar mais 3 do fixture.
2. Selecionar 2 → Enviar → confirmar.
3. Abrir `/financeiro/contas-a-pagar` → tab People → ver 2 linhas BÔNUS amarelas com "Bônus · Dezembro/2026".
4. Voltar pra folha → status "parcial_enviada" no header, 3 linhas rascunho restantes.
5. Enviar as 3 → status "enviada".
6. **Review Focus #2:** mudar tipo_contratacao de um dos colaboradores pra CLT no cadastro, criar nova folha com ele PJ (ou voltar 1 pra rascunho via devolução), tentar enviar → vê rejeição explícita.

- [ ] **Step 8: `lint` + `typecheck` + `build`**

- [ ] **Step 9: Commit**

```bash
git add supabase/migrations/20261217100007_vw_people_aprovar_financeiro_com_bonus.sql \
        supabase/migrations/20261217100008_vw_nf_pendentes_colaborador_com_bonus.sql \
        app/(app)/rh/bonus/\[id\]/ app/(app)/financeiro/contas-a-pagar/people-list.tsx
git commit -m "feat(rh/bonus): envio pro financeiro + trava no quadro do colaborador + badge BÔNUS"
```

---

### Task 9: Conta DRE "Bonificação" + atualização da view DRE

Insere conta nova no plano + atualiza `vw_dre_despesa_pessoal_ajustada_mensal` pra somar bônus pagos na conta certa.

**Files:**
- Create: `supabase/migrations/20261217100009_dre_plano_contas_bonificacao.sql`
- Create: `supabase/migrations/20261217100010_vw_dre_despesa_pessoal_inclui_bonus.sql`

**Interfaces:**
- Consumes: Task 1 (folhas_pagamento com tipo='bonus').
- Produces:
  - Linha em `plano_contas_subtipos` com código novo (verificar livre) + nome "Bonificação" por tenant.
  - `vw_dre_despesa_pessoal_ajustada_mensal` incluindo bonus na conta "Bonificação".

- [ ] **Step 1: Descobrir próximo código livre via MCP**

`SELECT codigo FROM plano_contas_subtipos WHERE codigo LIKE '05.%' ORDER BY codigo DESC LIMIT 20;`. Identifica próximo em sequência (provavelmente `05.016`, ajusta se conflitar).

- [ ] **Step 2: Escrever migration 9**

Lê `tipo_id` do subtipo "Despesa com Pessoal" (SELECT estático) + INSERT por tenant ativo. Padrão de `20260827000006_plano_contas_subtipos_despesa_pessoal.sql`.

- [ ] **Step 3: Escrever migration 10 (view DRE)**

Ler a view atual, adicionar branch pra somar `SUM(fp.salario_base) FROM folhas_pagamento fp WHERE fp.tipo='bonus' AND fp.status='paga'` agrupando por competência + atribuindo à conta "Bonificação". `CREATE OR REPLACE VIEW` (ou DROP+CREATE se shape mudou).

- [ ] **Step 4: Aplicar pelo MCP + conferir**

`apply_migration` nas 2. Depois `execute_sql`:
- `SELECT codigo, nome FROM plano_contas_subtipos WHERE nome='Bonificação'` — aparece.
- `SELECT * FROM vw_dre_despesa_pessoal_ajustada_mensal WHERE conta_nome='Bonificação' LIMIT 5` — query roda sem erro (pode estar vazio, ok).

- [ ] **Step 5: Teste manual**

Marcar uma linha `folhas_pagamento` com `tipo='bonus'` como `status='paga'` (via UI do Financeiro ou SQL direto no sandbox). Rodar a view, confirmar que o valor aparece em "Bonificação" na competência certa.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261217100009_dre_plano_contas_bonificacao.sql \
        supabase/migrations/20261217100010_vw_dre_despesa_pessoal_inclui_bonus.sql
git commit -m "feat(rh/bonus): conta DRE Bonificação + agregação na view de despesa com pessoal"
```

---

### Task 10: Devolução pelo Financeiro (UI + fluxo end-to-end)

Trigger de devolução já existe (Task 1). Falta ligar a UI: Financeiro devolve pelo mesmo caminho das outras verbas, vê a `observacao_financeiro` do RH, e a linha volta pra rascunho automaticamente.

**Files:**
- Modify: `app/(app)/financeiro/contas-a-pagar/devolver-folha-dialog.tsx` (se precisa adicionar `bonus` à lista de tipos aceitos)
- Modify: `app/(app)/financeiro/contas-a-pagar/revisar-folha-drawer.tsx` (idem, se filtra tipo)
- Modify: `app/(app)/rh/bonus/[id]/planilha-bonus.tsx` (mostrar `observacao_financeiro` nas linhas devolvidas)

**Interfaces:**
- Consumes: trigger `trg_folha_bonus_propaga_devolucao` (Task 1).
- Produces:
  - UI do Financeiro aceita devolver linha de bônus da mesma forma que folha mensal.
  - Linha devolvida na UI do RH mostra badge "Devolvida" + motivo em tooltip ou expand.

- [ ] **Step 1: Mapear fluxo de devolução existente**

Ler `devolver-folha-dialog.tsx` e `revisar-folha-drawer.tsx` pra entender o filtro por `tipo`. Se já aceita qualquer `folha_tipo`, não precisa mudar nada no Financeiro. Se filtra explicitamente (ex.: `in ('salario', 'ferias_usufruto', ...)`), adicionar `'bonus'`.

- [ ] **Step 2: Mostrar `observacao_financeiro` no RH**

Em `planilha-bonus.tsx`, pra linhas com `status='rascunho'` que têm `observacao_financeiro != null`, mostrar ícone de alerta ao lado do status com tooltip do motivo. Opcional: cor de linha sutilmente diferente.

- [ ] **Step 3: Teste E2E — Review Focus #5**

1. Criar folha, adicionar linha, enviar.
2. Como `financeiro`, abrir CP → ver linha BÔNUS → clicar devolver → escrever motivo "teste de devolução" → confirmar.
3. Voltar como `rh` em `/rh/bonus/[id]`: linha deve estar em `rascunho` com badge/aviso de devolução e o motivo "teste de devolução".
4. Editar multiplicador → funciona (voltou a ser rascunho).
5. Reenviar → funciona normalmente.

- [ ] **Step 4: Commit**

```bash
git add app/(app)/financeiro/contas-a-pagar/devolver-folha-dialog.tsx \
        app/(app)/financeiro/contas-a-pagar/revisar-folha-drawer.tsx \
        app/(app)/rh/bonus/\[id\]/planilha-bonus.tsx
git commit -m "feat(rh/bonus): fluxo de devolução pelo financeiro + exibição do motivo no RH"
```

---

## Notas pra quem executar

- **Aplicar migrations:** sempre pelo MCP Supabase (`apply_migration`), nunca pelo painel. Ler colunas/policies/triggers de volta pelo MCP antes de dar a task por pronta (CLAUDE.md § FLUXO-BANCO).
- **PII:** fixtures em `lib/bonus/fixtures/` usam `COLABORADOR NNN EXEMPLO` + CPF `190.000.NNN-00`. Script de gerar fixture **não** usa Faker com dados BR — gera determinístico.
- **Prod vs sandbox:** testes manuais rodam no sandbox a não ser que o Daniel autorize produção explicitamente (memory `feedback_prod_vs_sandbox.md`).
- **Branch:** trabalhar em `main` direto; só criar branch se Daniel autorizar (memory `feedback_branches.md`).
- **Push:** nunca empurrar automaticamente (memory `feedback_push.md`).
- **Para cada task:** rode `npm run lint && npm run typecheck && npm run build` antes de commit se tocou código TS/React. Lib pura: roda o `test:*` correspondente.
