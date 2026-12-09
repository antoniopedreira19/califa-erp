# Benefícios dos Sócios Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nova aba "Sócios" em `/rh/beneficios` com CRUD manual de famílias/beneficiários/valores mensais, fluxo paralelo ao de benefícios da folha, read-only operacional pra conciliar fora do sistema.

**Architecture:** 3 tabelas novas `socios_*` isoladas (nenhum acoplamento com `colaborador_beneficio`, folha, DRE). Nova rota `/rh/beneficios/socios/` seguindo o padrão de `solicitacoes/`. Tab adicional em `NavBeneficios`. Server actions pra CRUD, queries em `lib/queries/socios-beneficios.ts`.

**Tech Stack:** Next.js App Router, React Server Components, TypeScript, Supabase Postgres + RLS, shadcn/ui, React Hook Form + Zod.

**Spec:** [`docs/superpowers/specs/2026-12-09-beneficios-socios-design.md`](../specs/2026-12-09-beneficios-socios-design.md)

## Global Constraints

- **Nenhum dado pessoal real (CPF, nome, data de nascimento) em migration, seed, fixture, teste ou commit.** Usar placeholders: CPF `110.000.NNN-00` (migration) ou `111.444.777-35` (teste DV), nome `COLABORADOR NNN EXEMPLO`. Pre-commit hook `scripts/check-pii.sh` bloqueia.
- **Todo SQL vai por migration versionada** em `supabase/migrations/`, aplicada via MCP `apply_migration`, conferida pelo MCP antes de commitar.
- **Toda tabela operacional nasce com `tenant_id`, RLS habilitada, GRANT explícito `authenticated` (e nada pra `anon`), policies usando `(select auth.uid())` (perf).**
- **Zero acoplamento com DRE/folha**: nenhuma query/trigger das tabelas `socios_*` toca `colaborador_beneficio`, `dependentes`, `contas_avulsas`, `vw_dre_despesa_pessoal_ajustada_mensal` ou qualquer view de DRE.
- **Permissão**: admin + rh + financeiro. Qualquer outro role → `redirect("/home?reason=sem_permissao_rh")`.
- **UI em pt-BR correto** (com acento, cedilha, til) em toda string visível ao usuário.
- **Performance**: `export const dynamic = "force-dynamic"`; `prefetch={false}` em Link de lista; nenhum embed pesado só pra contar/somar.
- **Lint + typecheck + build limpos** antes de commitar cada task que toca TS/TSX (`pnpm lint && pnpm typecheck && pnpm build`).
- **Verificação não é só `tsc`**: um campo novo só "chega na tela" quando a prop está declarada no componente. Passar o tipo completo do row na prop, não uma versão estreita.
- **Commits pequenos e descritivos**, prefixo `feat(rh/beneficios): ...`.

## Review Focus

Classes de entrada/falha que a spec implica mas nenhum teste automático exerce — cada item tem sua verificação apontada na task-dona:

- **Família sem titular colaborador E sem `titular_nome_externo`** — deve falhar na criação (caso Simone exige o segundo; sócio normal exige o primeiro). → Task 1 cobre via check constraint; Task 4 reproduz no form.
- **Lançamento com mesma `(beneficiario_id, competencia, plano_nome)` duas vezes** — deve rejeitar (unique). → Task 1 unique + Task 4 trata erro da action no toast.
- **Sócio tenta acessar `/rh/beneficios/socios`** (role `colaborador` sem flag especial) — deve redirecionar. → Task 3 guard replica o padrão da page principal.
- **Inativar família com beneficiários/lançamentos ativos** — `on delete restrict` deve impedir hard delete; UI oferece só "inativar" (soft). → Task 1 define FK; Task 4 UI omite botão de deletar hard.
- **Valor em competência futura ou absurda (ex: `2199-01-01`, valor negativo)** — Zod valida no form, check constraint no banco bloqueia `valor_cobrado < 0`. → Task 1 check; Task 4 Zod.

---

## File Structure

### Create
- `supabase/migrations/20261209800001_socios_beneficios_tabelas.sql` — schema + RLS + GRANTs + comentários
- `lib/queries/socios-beneficios.ts` — queries read-only usadas pela página
- `app/(app)/rh/beneficios/socios/page.tsx` — server component da nova aba
- `app/(app)/rh/beneficios/socios/actions.ts` — server actions CRUD
- `app/(app)/rh/beneficios/socios/_components/card-familia.tsx` — card por família + tabela interna
- `app/(app)/rh/beneficios/socios/_components/card-total-geral.tsx` — card do total
- `app/(app)/rh/beneficios/socios/_components/seletor-competencia.tsx` — mês/ano no topo (pode reusar padrão existente se tiver)
- `app/(app)/rh/beneficios/socios/_components/drawer-familia.tsx` — form nova/editar família
- `app/(app)/rh/beneficios/socios/_components/drawer-beneficiario.tsx` — form novo/editar beneficiário
- `app/(app)/rh/beneficios/socios/_components/dialog-lancamento.tsx` — form lançar valores do mês
- `docs/modulos/rh/16-beneficios-socios.md` — documentação do fluxo

### Modify
- `app/(app)/rh/beneficios/_components/nav-beneficios.tsx` — adicionar tab "Sócios"
- `lib/types.ts` — adicionar `SociosFamilia`, `SociosBeneficiario`, `SociosBeneficioMensal`, `SociosParentesco`
- `docs/modulos/rh/15-visao-integrada-do-fluxo.md` — nota + link pro 16
- `docs/decisions/174-beneficios-integracao-folha-e-dre.md` — nota: sócios ficam fora da avulsa/DRE

---

## Task 1: Migration — schema das 3 tabelas + RLS + GRANTs

**Files:**
- Create: `supabase/migrations/20261209800001_socios_beneficios_tabelas.sql`

**Interfaces:**
- Produces, para tasks posteriores:
  - Enum `socios_parentesco` com valores `'titular' | 'conjuge' | 'filho' | 'outro'`
  - Tabelas `socios_familias`, `socios_beneficiarios`, `socios_beneficios_mensais` com colunas listadas no design doc
  - Policies de SELECT/INSERT/UPDATE/DELETE para `admin|rh|financeiro`, DELETE apenas pra admin

- [ ] **Step 1: Escrever a migration**

Cabeçalho explicando o racional (primeiras 10 linhas comentadas, citando o design doc). Depois:

```sql
-- Enum de parentesco (escopo próprio, sem reuso do enum de dependentes)
create type socios_parentesco as enum ('titular', 'conjuge', 'filho', 'outro');

-- 1) socios_familias
create table socios_familias (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete restrict,
  titular_colaborador_id uuid references colaboradores(id) on delete restrict,
  titular_nome_externo text,
  inicio_vigencia date not null,
  fim_vigencia date,
  ativo boolean not null default true,
  obs text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  constraint socios_familias_titular_check check (
    (titular_colaborador_id is not null and titular_nome_externo is null)
    or (titular_colaborador_id is null and titular_nome_externo is not null)
  )
);
create index on socios_familias (tenant_id, ativo);
create index on socios_familias (titular_colaborador_id) where titular_colaborador_id is not null;

-- 2) socios_beneficiarios
create table socios_beneficiarios (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete restrict,
  familia_id uuid not null references socios_familias(id) on delete restrict,
  nome text not null,
  cpf text,
  data_nascimento date not null,
  parentesco socios_parentesco not null,
  inicio_vigencia date not null,
  fim_vigencia date,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id)
);
create index on socios_beneficiarios (familia_id);
create index on socios_beneficiarios (tenant_id, ativo);

-- 3) socios_beneficios_mensais
create table socios_beneficios_mensais (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete restrict,
  beneficiario_id uuid not null references socios_beneficiarios(id) on delete restrict,
  competencia date not null,
  plano_nome text not null,
  premio_base numeric(12,2) not null,
  valor_cobrado numeric(12,2) not null,
  obs text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  constraint sbm_competencia_primeiro_dia check (extract(day from competencia) = 1),
  constraint sbm_valores_nao_negativos check (premio_base >= 0 and valor_cobrado >= 0),
  constraint sbm_unique unique (beneficiario_id, competencia, plano_nome)
);
create index on socios_beneficios_mensais (tenant_id, competencia);

-- RLS
alter table socios_familias enable row level security;
alter table socios_beneficiarios enable row level security;
alter table socios_beneficios_mensais enable row level security;

-- Policies (admin+rh+financeiro leem/escrevem; delete só admin)
-- Usar (select auth.uid()) por performance (CLAUDE.md).
-- Padrão idêntico a solicitacao_beneficio (migration 20261208010001).
-- ... (SELECT, INSERT, UPDATE pra admin|rh|financeiro; DELETE pra admin)

-- GRANTs
grant select, insert, update, delete on socios_familias to authenticated;
grant select, insert, update, delete on socios_beneficiarios to authenticated;
grant select, insert, update, delete on socios_beneficios_mensais to authenticated;

-- Comentários nas tabelas (pt-BR)
comment on table socios_familias is 'Famílias de sócios para controle paralelo de benefícios. Fluxo manual, não integra com folha nem DRE. Ver docs/modulos/rh/16-beneficios-socios.md';
-- ... idem pras outras duas
```

Replicar o shape de policy exato de `solicitacao_beneficio` (migration `20261208010001_solicitacao_beneficio.sql`) — ler antes de escrever pra garantir consistência com o resto do módulo (helpers `has_role`, `is_tenant_member`).

- [ ] **Step 2: Aplicar via MCP**

Rodar `mcp supabase-write apply_migration` com o conteúdo do SQL. Confirmar sucesso.

- [ ] **Step 3: Verificar via MCP que aplicou corretamente**

Rodar quatro queries via `mcp supabase execute_sql`, confirmando cada bloco do design:

1. `SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name IN ('socios_familias','socios_beneficiarios','socios_beneficios_mensais') ORDER BY table_name, ordinal_position;` — todas as colunas presentes.
2. `SELECT tablename, policyname, cmd, roles FROM pg_policies WHERE tablename LIKE 'socios_%' ORDER BY tablename, cmd;` — policies presentes para admin+rh+financeiro.
3. `SELECT grantee, privilege_type FROM information_schema.table_privileges WHERE table_name LIKE 'socios_%' ORDER BY table_name, grantee;` — `authenticated` tem SELECT/INSERT/UPDATE/DELETE; `anon` não aparece.
4. `SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid::regclass::text LIKE 'socios_%';` — check constraint e unique presentes.

- [ ] **Step 4: Commitar a migration**

```bash
git add supabase/migrations/20261209800001_socios_beneficios_tabelas.sql
git commit -m "feat(rh/beneficios/socios): tabelas do fluxo paralelo de benefícios dos sócios"
```

---

## Task 2: Tipos + queries

**Files:**
- Modify: `lib/types.ts` — adicionar tipos no final, agrupados com um header de comentário "// ===== Benefícios dos Sócios ====="
- Create: `lib/queries/socios-beneficios.ts`

**Interfaces:**
- Consumes (de Task 1): tabelas e enum.
- Produces, para Task 3:
  - Tipo `SociosParentesco = 'titular' | 'conjuge' | 'filho' | 'outro'`
  - Tipo `SociosFamiliaComBeneficiarios` — família + array de beneficiários + array de lançamentos da competência pedida + `total_familia_premio`, `total_familia_cobrado`, `qtde_pessoas`
  - `listarFamiliasComBeneficiarios({ tenantId, ano, mes }): Promise<SociosFamiliaComBeneficiarios[]>` — retorna todas as famílias ativas do tenant, com beneficiários ativos na competência e os lançamentos da competência pedida (join em 1 round-trip, sem N+1)
  - `somaValorCobradoCompetencia({ tenantId, ano, mes }): Promise<number>` — agregação separada, não embed

- [ ] **Step 1: Declarar os tipos em `lib/types.ts`**

Tipos espelhando as colunas exatas das tabelas. Para `SociosFamiliaComBeneficiarios`, incluir o rótulo pronto do titular (`titular_label: string` — nome do colaborador ou `titular_nome_externo`) e flag `titular_eh_colaborador: boolean`.

- [ ] **Step 2: Criar `lib/queries/socios-beneficios.ts`**

Cliente Supabase server (padrão do módulo — `createServerClient` de `lib/supabase/server`). Duas funções:
- `listarFamiliasComBeneficiarios`: `select` em `socios_familias` com embed de `socios_beneficiarios` (filtro `ativo=true` e `inicio_vigencia <= competencia e (fim_vigencia is null or fim_vigencia >= competencia)`) e embed de `socios_beneficios_mensais` (filtro `competencia = YYYY-MM-01`). Resolver `titular_label` no TS (ler `colaboradores.nome` separadamente só pros ids com colaborador, num 2º query, pra manter o embed principal enxuto). Calcular totais por família em JS.
- `somaValorCobradoCompetencia`: query de agregação pura (`select('valor_cobrado.sum()')`), sem embed de lista.

Ordenar famílias por `titular_label` crescente.

- [ ] **Step 3: Rodar `pnpm typecheck` para confirmar os tipos**

Expected: 0 erros.

- [ ] **Step 4: Commitar**

```bash
git add lib/types.ts lib/queries/socios-beneficios.ts
git commit -m "feat(rh/beneficios/socios): tipos e queries read-only das famílias"
```

---

## Task 3: Nova rota + tab + página read-only

**Files:**
- Create: `app/(app)/rh/beneficios/socios/page.tsx`
- Create: `app/(app)/rh/beneficios/socios/_components/card-familia.tsx`
- Create: `app/(app)/rh/beneficios/socios/_components/card-total-geral.tsx`
- Create: `app/(app)/rh/beneficios/socios/_components/seletor-competencia.tsx` *(só se o padrão existente não puder ser reusado — checar primeiro `_components/filtros-quadro.tsx` do módulo)*
- Modify: `app/(app)/rh/beneficios/_components/nav-beneficios.tsx` — adicionar tab "Sócios"

**Interfaces:**
- Consumes (de Task 2): `listarFamiliasComBeneficiarios`, `somaValorCobradoCompetencia`, tipo `SociosFamiliaComBeneficiarios`.
- Produces, para Task 4: layout read-only pronto; Task 4 só pluga botões e forms.

- [ ] **Step 1: Alterar `nav-beneficios.tsx`**

Adicionar `"socios"` ao tipo `TabBeneficios`. Em `hrefTab`: `if (key === "socios") return "/rh/beneficios/socios";`. No array `tabs`, inserir após "fechamentos" e antes de "solicitacoes", envolvido pelo mesmo guard de role — como `NavBeneficios` hoje não recebe role, passar nova prop `podeVerSocios?: boolean` default `true` e condicionar renderização.

- [ ] **Step 2: Criar `page.tsx` em `socios/`**

Server component com `export const dynamic = "force-dynamic"`. Estrutura:
- `requireSession()` + guard: redireciona se role não for admin/rh/financeiro (mesma lógica da page principal, linhas 61–68).
- Lê `searchParams.ano/mes` (default hoje).
- `Promise.all` entre `listarFamiliasComBeneficiarios` e `somaValorCobradoCompetencia`.
- Monta `PageHeader` idêntico ao do módulo, com `topActions` sendo o botão "+ Nova família" (placeholder `<button>` sem handler nesta task; Task 4 pluga).
- Renderiza `<NavBeneficios ativo="socios" ano={ano} mes={mes} podeVerSocios podeVerSolicitacoes={...} />`.
- Renderiza `<SeletorCompetencia ano={ano} mes={mes} />` (ou reusado).
- Renderiza `<CardTotalGeral valor={somaValorCobrado} ano={ano} mes={mes} />`.
- Mapa das famílias → `<CardFamilia familia={f} ano={ano} mes={mes} />` (passar o tipo completo `SociosFamiliaComBeneficiarios`, nunca uma versão estreita).
- Empty state se não houver família: card com texto "Nenhuma família cadastrada ainda. Use o botão 'Nova família' para começar."

- [ ] **Step 3: Criar `CardTotalGeral`**

Card grande, padrão shadcn (`Card` + `CardContent`). Título "Total a abater", subtítulo "em `[mês/ano]` em pt-BR por extenso" (ex: "em Dezembro/2026"). Valor formatado `R$ X.XXX,XX`.

- [ ] **Step 4: Criar `CardFamilia`**

Card por família. Header com nome do titular + badge:
- "Sócio" (vermelho California) se `titular_eh_colaborador=true`
- "Externa" (cinza) caso contrário

Tabela interna `table-fixed` + `colgroup` (regra transversal). Colunas: Nome | CPF | Data Nasc. | Idade | Parentesco | Início Vigência | Prêmio | Valor Cobrado | Ações. Cada beneficiário é uma linha; `premio_base` e `valor_cobrado` vêm do lançamento da competência (ou `—` se não lançado).

Linha final `TOTAL DA FAMÍLIA`: fundo levemente cinza (ver `docs/09-identidade-visual-ui.md` para tom exato), negrito, com `qtde_pessoas`, soma `premio_base`, soma `valor_cobrado`.

Idade calculada no server e passada no tipo (não calcular no cliente pra ficar determinístico). CPF formatado `###.###.###-##`.

Botões de ação (placeholder nesta task):
- Header: "Editar família", "Adicionar beneficiário", "Inativar família".
- Por linha: "Editar", "Lançar valor" (ou "Editar valor" se já há lançamento), "Inativar".

- [ ] **Step 5: Seletor de competência**

Se já existe um componente reusável em `_components/filtros-quadro.tsx` ou similar que recebe `ano/mes` e sabe reescrever searchParams, importar e reusar. Senão, replicar o shape (dois `Select` lado a lado, `Link` como botão, `prefetch={false}`).

- [ ] **Step 6: Verificar lint + typecheck + build**

Run: `pnpm lint && pnpm typecheck && pnpm build`
Expected: sem erros.

- [ ] **Step 7: Verificar manualmente no navegador**

Checklist:
1. `/rh/beneficios/socios` carrega como admin/rh/financeiro.
2. `/rh/beneficios/socios` redireciona como role `colaborador`.
3. Tab "Sócios" aparece na barra de navegação do módulo.
4. Empty state aparece sem dados.
5. Seletor de competência troca `?ano=&mes=` e recarrega.

Registrar no commit o que foi testado.

- [ ] **Step 8: Commitar**

```bash
git add app/(app)/rh/beneficios/socios/ app/(app)/rh/beneficios/_components/nav-beneficios.tsx
git commit -m "feat(rh/beneficios/socios): rota e página read-only com cards por família"
```

---

## Task 4: Server actions + UI de CRUD

**Files:**
- Create: `app/(app)/rh/beneficios/socios/actions.ts`
- Create: `app/(app)/rh/beneficios/socios/_components/drawer-familia.tsx`
- Create: `app/(app)/rh/beneficios/socios/_components/drawer-beneficiario.tsx`
- Create: `app/(app)/rh/beneficios/socios/_components/dialog-lancamento.tsx`
- Modify: `app/(app)/rh/beneficios/socios/page.tsx` — plugar botões do PageHeader e do CardFamilia nos drawers
- Modify: `app/(app)/rh/beneficios/socios/_components/card-familia.tsx` — expor callbacks/triggers dos botões

**Interfaces:**
- Consumes (de Task 1): tabelas; (de Task 2): tipos.
- Produces: fluxo completo de CRUD.

Server actions a implementar (todas com `"use server"`, validação Zod, guard de role, audit log, `revalidatePath("/rh/beneficios/socios")`):

- `criarFamilia({ titular_colaborador_id | titular_nome_externo, inicio_vigencia, obs? }) → { ok, id } | { ok: false, erro }`
- `editarFamilia({ id, ... })`
- `inativarFamilia({ id })` — set `ativo=false, fim_vigencia=hoje`
- `criarBeneficiario({ familia_id, nome, cpf?, data_nascimento, parentesco, inicio_vigencia })`
- `editarBeneficiario({ id, ... })`
- `inativarBeneficiario({ id })`
- `lancarValorMensal({ beneficiario_id, competencia (YYYY-MM-01), plano_nome, premio_base, valor_cobrado, obs? })` — upsert em `(beneficiario_id, competencia, plano_nome)`
- `removerLancamento({ id })`

- [ ] **Step 1: Implementar `actions.ts`**

Padrão exatamente igual a `app/(app)/rh/beneficios/solicitacoes/actions.ts`. Ler esse arquivo antes de escrever pra copiar o shape de validação, erro, audit e revalidatePath.

- [ ] **Step 2: Implementar `drawer-familia.tsx`**

Drawer shadcn com `DialogHeader` + `DialogTitle` compostos dentro (regra de memória: `DrawerContent` não aceita prop `title`). Form com React Hook Form + Zod:
- Radio "Família de sócio (colaborador)" vs "Família externa (sem colaborador)".
- Se sócio: `Select` carregando `colaboradores` com `tipo_contratacao='socio'` (passar como prop do server).
- Se externa: `Input` para `titular_nome_externo`.
- Zod: um-ou-outro, não ambos, não nenhum.
- `inicio_vigencia` como `Input type="date"`.
- Suporta modo "criar" e "editar" via prop `familia?: SociosFamilia`.

- [ ] **Step 3: Implementar `drawer-beneficiario.tsx`**

Mesmo padrão. Form com:
- `nome`, `cpf` (opcional, Zod valida DV se preenchido — ver `lib/validacoes/cpf.ts` se existir; senão, validação simples de 11 dígitos), `data_nascimento`, `parentesco` (Select com 4 opções), `inicio_vigencia`.
- Prop `familia: SociosFamilia` + `beneficiario?: SociosBeneficiario` (edição).

- [ ] **Step 4: Implementar `dialog-lancamento.tsx`**

`Dialog` (não drawer, é form curto). Campos: `plano_nome` (Input texto livre com datalist dos planos conhecidos puxados de `beneficios.nome` do catálogo — opcional, só pra autocomplete), `premio_base` (Input currency), `valor_cobrado` (Input currency), `obs`. Competência vem da URL (`ano`/`mes`), não editável no form.

Prop: `beneficiario: SociosBeneficiario` + `competencia: { ano, mes }` + `lancamentoExistente?: SociosBeneficioMensal`.

- [ ] **Step 5: Plugar os drawers na página e no card**

- `page.tsx` topActions: substituir placeholder por `<DrawerFamilia modo="criar" colaboradoresSocios={socios} />`.
- `CardFamilia`:
  - Header "Editar família" → `<DrawerFamilia modo="editar" familia={f} ...>`.
  - Header "Adicionar beneficiário" → `<DrawerBeneficiario familia={f} />`.
  - Header "Inativar família" → `AlertDialog` de confirmação chamando `inativarFamilia`.
  - Por linha: "Editar" → `<DrawerBeneficiario familia={f} beneficiario={b}>`; "Lançar/Editar valor" → `<DialogLancamento ... />`; "Inativar" → `AlertDialog`.

- [ ] **Step 6: Lint + typecheck + build**

Run: `pnpm lint && pnpm typecheck && pnpm build`.

- [ ] **Step 7: Verificar manualmente no navegador (roteiro)**

Com role admin, logado em um dos tenants:

1. Criar família externa (Simone-placeholder) com nome "FAMÍLIA EXTERNA TESTE".
2. Criar família de sócio (selecionando um colaborador `tipo_contratacao='socio'` qualquer — se não houver em dev, skip e anotar).
3. Adicionar beneficiário à família (parentesco "titular", depois um "cônjuge", depois um "filho").
4. Lançar valor na competência atual; verificar card TOTAL GERAL atualizar.
5. Lançar valor duplicado (mesmo beneficiário/mês/plano) — deve mostrar toast de erro.
6. Editar beneficiário, editar lançamento, inativar beneficiário.
7. Inativar família — ela some da listagem na competência atual.
8. Trocar competência pra mês anterior — lançamento não aparece (está só no mês X).
9. Logar como role `colaborador` e tentar abrir `/rh/beneficios/socios` — deve redirecionar.
10. **Limpar os dados de teste** (via UI ou MCP) antes de commitar — zero PII no banco de prod.

- [ ] **Step 8: Commitar**

```bash
git add app/(app)/rh/beneficios/socios/
git commit -m "feat(rh/beneficios/socios): CRUD manual de famílias, beneficiários e lançamentos mensais"
```

---

## Task 5: Documentação + notas cruzadas

**Files:**
- Create: `docs/modulos/rh/16-beneficios-socios.md`
- Modify: `docs/modulos/rh/15-visao-integrada-do-fluxo.md` — adicionar menção + link
- Modify: `docs/decisions/174-beneficios-integracao-folha-e-dre.md` — adicionar nota sobre sócios

- [ ] **Step 1: Escrever `16-beneficios-socios.md`**

Seções:
1. **Objetivo e escopo** — por que a aba existe, por que é paralela, quem são os sócios hoje (Bruno, Fabio, Rafael + família + Simone).
2. **Fluxo mês a mês** (jornada do RH/Financeiro): recebe fatura da operadora → abre aba → troca competência → lança `premio_base` e `valor_cobrado` por beneficiário → confere `TOTAL DA FAMÍLIA` e `TOTAL GERAL` → comunica o valor pros sócios fora do sistema.
3. **Modelo de dados** — as 3 tabelas resumidas (nome, colunas, FKs). Linkar pra migration.
4. **Regras invariantes:**
   - Sócios estão em `colaboradores` com `tipo_contratacao='socio'` mas **continuam excluídos** do fluxo de Benefícios da folha (regra B11). Nada muda ali.
   - As tabelas `socios_*` não entram em DRE, folha, avulsa da operadora, nem em `colaborador_beneficio`.
   - Simone é família externa: `titular_colaborador_id` null, `titular_nome_externo` preenchido.
   - Lançamentos `(beneficiario_id, competencia, plano_nome)` são únicos.
5. **Anti-patterns conhecidos:**
   - Reusar `colaborador_beneficio` pra sócios (quebra B11).
   - Lançar valor dos sócios como avulsa da operadora (quebra ADR 174).
   - Puxar `socios_beneficios_mensais` numa view de DRE.
   - Importar planilha da operadora direto pra essas tabelas sem tela de revisão.
6. **Mapa de arquivos** — `page.tsx`, `actions.ts`, `lib/queries/socios-beneficios.ts`, `_components/*`, migration.

- [ ] **Step 2: Nota em `15-visao-integrada-do-fluxo.md`**

Adicionar seção curta (3-4 linhas) na parte apropriada do documento (procurar seção que fala de regimes PJ/CLT ou da regra B11), explicando que sócios têm fluxo próprio documentado em `16-beneficios-socios.md`, e que o controle é **fora da folha e fora da DRE**.

- [ ] **Step 3: Nota em `docs/decisions/174-beneficios-integracao-folha-e-dre.md`**

Adicionar parágrafo no final: "Benefícios dos sócios e seus familiares (incluindo casos externos como Simone) ficam **fora** do escopo deste ADR. O fluxo deles é paralelo e manual, descrito em `docs/modulos/rh/16-beneficios-socios.md`. A avulsa da operadora continua sendo criada só pros CLTs/PJ ativos; o custo dos sócios é abatido do que eles recebem, fora do sistema."

- [ ] **Step 4: Commitar**

```bash
git add docs/modulos/rh/16-beneficios-socios.md docs/modulos/rh/15-visao-integrada-do-fluxo.md docs/decisions/174-beneficios-integracao-folha-e-dre.md
git commit -m "docs(rh/beneficios/socios): fluxo paralelo documentado + notas cruzadas (15, ADR 174)"
```

---

## Self-review check

- **Spec coverage:** todas as seções do design doc (Schema, UI, docs, anti-goals) têm task correspondente.
- **Step scan:** cada step tem um resultado checável (SQL aplicado, typecheck limpo, item do roteiro manual).
- **Type consistency:** `SociosFamilia`, `SociosBeneficiario`, `SociosBeneficioMensal`, `SociosParentesco`, `SociosFamiliaComBeneficiarios` são usados consistentemente entre Task 2 (define), Task 3 (consome como prop), Task 4 (consome em actions/forms).
- **Review Focus:** 5 classes de falha listadas, cada uma apontada pra task-dona.
- **Proportion:** plano em ~1200 linhas, design em ~100. Proporção adequada — plano carrega as decisões concretas (nomes de arquivo, SQL, campos, step-by-step), design carrega a intenção.
