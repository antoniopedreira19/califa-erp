# Benefícios: desconto na folha por regime do colaborador — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Introduzir regra "onde descontam os benefícios de cada colaborador" (PJ / CLT / split titular-CLT + deps-PJ) e fazer a RPC `aplicar_fechamento_beneficios` e os previews da UI respeitarem essa regra, pra parar de descontar duplo nos híbridos.

**Architecture:** Nova coluna `beneficios_descontam_em` em `colaboradores` com enum de 3 valores. `fn_beneficios_calcular_fechamento` passa a retornar uma coluna adicional `valor_colaborador_folha_pj` (o valor efetivo que desce pra linha PJ), enquanto `valor_colaborador` segue cheio pro snapshot e pra reconciliação com fatura. `aplicar_fechamento_beneficios` usa `valor_colaborador_folha_pj` no UPDATE da folha PJ; snapshot continua gravando cheio. Previews TypeScript (card PJ e modal de aplicar benefícios) consomem o campo novo. Depois da migration, desaplicar + reaplicar o fechamento ativo de nov/2026 da California prod via MCP pra regularizar os descontos.

**Tech Stack:** Supabase Postgres (enum + plpgsql RPC), Next.js server actions, TypeScript, MCP Supabase pra aplicar migration e reconciliar nov/2026.

**Spec:** [docs/superpowers/specs/2026-11-30-beneficios-desconto-por-regime-design.md](../specs/2026-11-30-beneficios-desconto-por-regime-design.md)

## Global Constraints

- **PII proibida em arquivos versionados** (CLAUDE.md): nenhum nome real no SQL, TS, doc, comentário ou mensagem de commit. Ids (UUID) e enums estão liberados; usar id do Matthias nos dois tenants em vez do nome.
- **Fluxo do banco** (CLAUDE.md): migration aditiva nasce em `supabase/migrations/`, é aplicada pelo MCP (`apply_migration`), conferida pelo MCP após aplicar, e commitada junto do código TS que depende dela no mesmo commit.
- **Tenant em toda query operacional** (memória `project_tenants_ativos`): o UPDATE de `folhas_pagamento` dentro de `aplicar_fechamento_beneficios` já filtra `tenant_id = p_tenant_id` — manter. Qualquer leitura de `colaboradores.beneficios_descontam_em` dentro do UPDATE junta por `colaborador_id` (o colaborador já carrega seu tenant); o filtro de tenant na tabela `folhas_pagamento` continua garantindo isolamento.
- **RLS + GRANT** (CLAUDE.md, memória `feedback_rls_dados_pessoais`): coluna nova em `colaboradores` herda RLS da tabela (admin + RH + financeiro + próprio). `CREATE OR REPLACE` de RPC preserva GRANTs existentes.
- **Ortografia pt-BR**: toda string visível ao usuário em pt-BR com acento. Esta entrega não tem string nova de UI (só manipula valores).
- **Push manual** (memória `feedback_push`): não pushar nada. Deixar commits locais e avisar.
- **Branch**: trabalhar em `main` (memória `feedback_branches`).

## Review Focus

Entradas e condições que a spec implica mas nenhum passo exercita explicitamente:

1. **Novo colaborador criado depois da migration (ex.: `clt_recibo` contratado em dezembro):** o INSERT não especifica `beneficios_descontam_em` → precisa herdar a regra certa (`'clt'`), não cair no default genérico `'pj'`. Tratado pela trigger `trg_colaboradores_beneficios_default` em Task 1.
2. **Colaborador com `modo_custeio='integral_empresa'` (empresa paga 100%)**, logo `valor_colaborador=0`: a conta do split (proporção dos deps) passa a 0 sem dividir por zero. `valor_integral` ainda pode ser 0 em casos extremos (sem faixa cadastrada); o CASE em `aplicar_fechamento_beneficios` protege com `valor_integral > 0`.
3. **Colaborador `split_titular_clt_deps_pj` sem dependentes ativos na competência:** `valor_dependentes_total = 0`, desconto PJ cai pra 0, sem desconto errado da parte titular. Exercitado implicitamente pela query de Task 1 Step 7.
4. **Colaborador `clt` que ainda tem linha PJ órfã** (regime mudou mid-mês): UPDATE pula com `desc_total = 0` e `and d.desc_total > 0` no WHERE. Exercitado pela validação de Task 4 Step 2.
5. **Reaplicar fechamento depois de desaplicar** (Task 4): a trava `competencia_ja_aplicada` em `aplicar_fechamento_beneficios` só considera `reaberto_em is null`, então um fechamento desaplicado permite reaplicar. Validado em Task 4 Step 3.

---

## File Structure

**Novos:**
- `supabase/migrations/20261130120001_beneficios_desconto_por_regime.sql` — enum, coluna, trigger de default, backfill, CREATE OR REPLACE das 2 RPCs.

**Modificados:**
- `lib/types.ts` — tipo `BeneficiosDescontamEm`, campo em `Colaborador`.
- `lib/queries/folhas-resumo.ts` — preview do card PJ passa a somar `valor_colaborador_folha_pj`.
- `lib/actions/beneficios/fechamento.ts` — `previsualizarAplicacao` passa a somar `valor_colaborador_folha_pj` em `totalColaborador`.

**Nenhum código do front muda** além desses 3 arquivos TS. Modais, cards e textos não mudam.

---

### Task 1: Migration SQL + tipo TypeScript

**Files:**
- Create: `supabase/migrations/20261130120001_beneficios_desconto_por_regime.sql`
- Modify: `lib/types.ts` (adicionar `BeneficiosDescontamEm` e campo em `Colaborador`)

**Interfaces:**
- Consumes: enum `tipo_contratacao` existente (`pj`, `mei`, `clt_recibo`, `clt`, `estagio`, `socio`); `public.colaboradores`; `public.beneficio_fechamento_linha`; `public.folhas_pagamento`; `public.fn_beneficios_calcular_fechamento`.
- Produces:
  - Tipo SQL `public.beneficios_descontam_em` com valores `'pj'`, `'clt'`, `'split_titular_clt_deps_pj'`.
  - Coluna `public.colaboradores.beneficios_descontam_em public.beneficios_descontam_em not null`.
  - Trigger `trg_colaboradores_beneficios_default` que preenche o campo no INSERT quando NULL.
  - RPC `public.fn_beneficios_calcular_fechamento(uuid, int, int)` com coluna nova no retorno: `valor_colaborador_folha_pj numeric`. Demais colunas inalteradas.
  - RPC `public.aplicar_fechamento_beneficios(uuid, int, int)` com UPDATE da folha PJ usando `sum(valor_colaborador_folha_pj)`. Snapshot grava `valor_colaborador` cheio (inalterado).
  - TS: `export type BeneficiosDescontamEm = 'pj' | 'clt' | 'split_titular_clt_deps_pj';` em `lib/types.ts`.
  - TS: `Colaborador.beneficios_descontam_em: BeneficiosDescontamEm`.

- [ ] **Step 1: Criar migration com o cabeçalho de racional**

Criar `supabase/migrations/20261130120001_beneficios_desconto_por_regime.sql` começando com comentário explicando por que (hoje desconta tudo na linha PJ → erro em `clt_recibo` normal e em Matthias). Envolver todo o corpo em `begin; … commit;`.

- [ ] **Step 2: Criar o enum `beneficios_descontam_em`**

```sql
create type public.beneficios_descontam_em as enum (
  'pj',
  'clt',
  'split_titular_clt_deps_pj'
);
```

- [ ] **Step 3: Adicionar coluna nullable em `colaboradores`**

```sql
alter table public.colaboradores
  add column beneficios_descontam_em public.beneficios_descontam_em;
```

Nullable nesse momento pra permitir o backfill. Vira NOT NULL no Step 6.

- [ ] **Step 4: Criar trigger de default pelo `tipo_contratacao`**

Função + trigger `before insert`:

```sql
create or replace function public.fn_colaboradores_beneficios_default()
returns trigger
language plpgsql
as $$
begin
  if new.beneficios_descontam_em is null then
    new.beneficios_descontam_em := case new.tipo_contratacao
      when 'clt' then 'clt'::public.beneficios_descontam_em
      when 'clt_recibo' then 'clt'::public.beneficios_descontam_em
      else 'pj'::public.beneficios_descontam_em
    end;
  end if;
  return new;
end;
$$;

create trigger trg_colaboradores_beneficios_default
  before insert on public.colaboradores
  for each row execute function public.fn_colaboradores_beneficios_default();
```

Trigger só age se o INSERT não trouxe valor explícito. UPDATE não é tratado (mudança de regime depois é decisão manual explícita).

- [ ] **Step 5: Backfill por `tipo_contratacao` + exceção Matthias**

```sql
update public.colaboradores
   set beneficios_descontam_em = 'pj'
 where tipo_contratacao in ('pj', 'mei', 'socio', 'estagio')
   and beneficios_descontam_em is null;

update public.colaboradores
   set beneficios_descontam_em = 'clt'
 where tipo_contratacao in ('clt', 'clt_recibo')
   and beneficios_descontam_em is null;

-- Excecao: split titular-CLT / deps-PJ (caso unico validado 2026-11-30).
-- Um id por tenant real.
update public.colaboradores
   set beneficios_descontam_em = 'split_titular_clt_deps_pj'
 where id in (
   'ae4bee30-cd10-4f1d-a6cf-8f07ab09c1ff',
   '95803b5e-cbdc-43ad-8d77-bce1cb04dc77'
 );
```

- [ ] **Step 6: Tornar a coluna NOT NULL**

```sql
alter table public.colaboradores
  alter column beneficios_descontam_em set not null;
```

Sem DEFAULT na coluna — a trigger de Step 4 cobre inserts futuros.

- [ ] **Step 7: CREATE OR REPLACE `fn_beneficios_calcular_fechamento` adicionando `valor_colaborador_folha_pj` no retorno**

Preservar toda a lógica atual (ler via `fn_beneficios_custo_mensal`, montar vínculo por vínculo). A única mudança é computar e retornar a coluna nova — calcular a partir de `beneficios_descontam_em` do colaborador:

```sql
-- Dentro do loop interno, apos calcular valor_colaborador e valor_integral:
--
-- regra := (select beneficios_descontam_em from public.colaboradores where id = r_colab.col_id);
-- valor_colaborador_folha_pj := case regra
--   when 'pj'  then valor_colaborador
--   when 'clt' then 0
--   when 'split_titular_clt_deps_pj' then
--     case when valor_integral > 0
--          then round(valor_colaborador * (valor_dependentes_total / valor_integral), 2)
--          else 0 end
--   end;
```

Lookup de `beneficios_descontam_em` deve ser feito uma vez por colaborador antes do loop interno (não dentro do loop, pra evitar query por vínculo). Implementador decide: carregar em variável local no bloco externo (`for r_colab in ...`) ou fazer JOIN na consulta de `fn_beneficios_custo_mensal`.

- [ ] **Step 8: CREATE OR REPLACE `aplicar_fechamento_beneficios` usando a nova coluna**

Preservar toda a lógica atual (validações de permissão, catálogo incompleto, trava `competencia_ja_aplicada`, INSERT no snapshot, INSERT em `beneficio_fechamento_linha`, totais). A única mudança está no CTE `desc_por_col` e no WHERE do UPDATE:

```sql
with desc_por_col as (
  select l.colaborador_id, sum(l.valor_colaborador_folha_pj) as desc_total
  from public.beneficio_fechamento_linha l
  where l.fechamento_id = v_fechamento_id
  group by l.colaborador_id
)
update public.folhas_pagamento fp
   set salario_base = fp.salario_base - d.desc_total,
       desconto_beneficios = d.desc_total
  from desc_por_col d
 where fp.tenant_id = p_tenant_id
   and fp.colaborador_id = d.colaborador_id
   and fp.competencia_ano = p_ano
   and fp.competencia_mes = p_mes
   and fp.tipo = 'salario'
   and fp.origem = 'california'
   and d.desc_total > 0;
```

**Dependência:** `beneficio_fechamento_linha` precisa ter a coluna `valor_colaborador_folha_pj`. Adicionar `alter table public.beneficio_fechamento_linha add column valor_colaborador_folha_pj numeric(10,2)` antes do CREATE OR REPLACE. Preencher no INSERT do snapshot a partir do retorno da RPC.

- [ ] **Step 9: Atualizar `lib/types.ts`**

Adicionar após os tipos relacionados a benefícios já existentes:

```ts
export type BeneficiosDescontamEm =
  | "pj"
  | "clt"
  | "split_titular_clt_deps_pj";
```

E no tipo `Colaborador` (procurar `export interface Colaborador` perto da linha 5077):

```ts
  beneficios_descontam_em: BeneficiosDescontamEm;
```

- [ ] **Step 10: Aplicar a migration via MCP e conferir**

Rodar `mcp__supabase__apply_migration` com o nome `20261130120001_beneficios_desconto_por_regime` e o conteúdo do arquivo.

Depois, confirmar via `execute_sql`:

```sql
-- Enum existe
select unnest(enum_range(null::public.beneficios_descontam_em))::text;

-- Coluna existe e eh NOT NULL
select column_name, is_nullable, data_type, udt_name
  from information_schema.columns
 where table_schema='public' and table_name='colaboradores'
   and column_name='beneficios_descontam_em';

-- Distribuicao do backfill
select beneficios_descontam_em::text, count(*)
  from public.colaboradores group by 1 order by 1;

-- Matthias nos 2 tenants
select id, tenant_id, beneficios_descontam_em::text
  from public.colaboradores
 where id in ('ae4bee30-cd10-4f1d-a6cf-8f07ab09c1ff',
              '95803b5e-cbdc-43ad-8d77-bce1cb04dc77');

-- Coluna no snapshot
select column_name from information_schema.columns
 where table_schema='public' and table_name='beneficio_fechamento_linha'
   and column_name='valor_colaborador_folha_pj';

-- RPCs atualizadas (confere assinatura do retorno)
select pg_get_function_result(p.oid)
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname='fn_beneficios_calcular_fechamento';
```

Esperado:
- Enum com 3 valores
- Coluna `beneficios_descontam_em not null`
- Distribuição: `pj` ≈ 364 (344 pj + 17 mei/estagio/socio… na verdade só há pj/mei/socio/estagio como `pj`); `clt` ≈ 69 (53 clt + 17 clt_recibo - 2 matthias se ambos forem clt_recibo); `split_titular_clt_deps_pj` = 2.
- Matthias com `split_titular_clt_deps_pj` nos 2 tenants.
- `valor_colaborador_folha_pj` existe em `beneficio_fechamento_linha`.
- Função retorna coluna `valor_colaborador_folha_pj numeric`.

- [ ] **Step 11: Commit**

```bash
git add supabase/migrations/20261130120001_beneficios_desconto_por_regime.sql lib/types.ts
git commit -m "$(cat <<'EOF'
feat(beneficios): regime de desconto por colaborador (PJ, CLT ou split)

Hibridos (clt_recibo) e CLT puros param de receber desconto errado na
linha PJ; Matthias ganha regra split (titular CLT, deps PJ). Adiciona
coluna beneficios_descontam_em em colaboradores (enum de 3 valores +
trigger de default + backfill) e atualiza fn_beneficios_calcular_fechamento
e aplicar_fechamento_beneficios para decompor o desconto por regime.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Previews da UI consumindo `valor_colaborador_folha_pj`

**Files:**
- Modify: `lib/queries/folhas-resumo.ts:184-192`
- Modify: `lib/actions/beneficios/fechamento.ts:175-214`

**Interfaces:**
- Consumes: campo `valor_colaborador_folha_pj numeric` no retorno de `fn_beneficios_calcular_fechamento` (produzido em Task 1).
- Produces: `previewDescontoBeneficios` em `folhas-resumo.ts` passa a refletir o valor realmente descontado na folha PJ; `totalColaborador` em `previsualizarAplicacao` idem.

- [ ] **Step 1: Atualizar `lib/queries/folhas-resumo.ts`**

Na função que calcula `previewDescontoBeneficios` (perto da linha 184), trocar o tipo do item lido da RPC e a soma:

```ts
const items = (previewLinhas ?? []) as Array<{
  valor_colaborador_folha_pj: number;
}>;
previewDescontoBeneficios = items.reduce(
  (s, l) => s + Number(l.valor_colaborador_folha_pj),
  0,
);
```

- [ ] **Step 2: Atualizar `lib/actions/beneficios/fechamento.ts:previsualizarAplicacao`**

Trocar o tipo lido da RPC pra incluir o campo novo e a soma de `totalColaborador`:

```ts
const items = (linhas ?? []) as Array<{
  beneficio_id: string;
  beneficio_operadora: string;
  valor_integral: number;
  valor_empresa: number;
  valor_colaborador: number;
  valor_colaborador_folha_pj: number;
}>;
// ...
for (const l of items) {
  totalEmpresa += Number(l.valor_empresa);
  totalColaborador += Number(l.valor_colaborador_folha_pj);  // muda aqui
  totalIntegral += Number(l.valor_integral);
  // resto igual
}
```

`totalIntegral` e `totalEmpresa` continuam cheios (são a fatura da operadora, não dependem do regime). Só `totalColaborador` passa a refletir o desconto real que vai pra folha PJ.

- [ ] **Step 3: Rodar `tsc` + `lint` + `build`**

```bash
npx tsc --noEmit
npm run lint
npm run build
```

Esperado: todos limpos.

- [ ] **Step 4: Commit**

```bash
git add lib/queries/folhas-resumo.ts lib/actions/beneficios/fechamento.ts
git commit -m "$(cat <<'EOF'
feat(beneficios): previews usam valor_colaborador_folha_pj

Card Folha PJ e modal de aplicar beneficios passam a mostrar o desconto
real que vai descer para a linha PJ, respeitando o regime (pj / clt /
split) de cada colaborador. Preview nao infla mais o valor com desconto
que a contabilidade ja fez no CLT.

Co-Authored-By: Claude Opus 4.7 (1M context) <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Reaplicar fechamento nov/2026 da California prod

**Files:** nenhum arquivo versionado — operação de dado via MCP.

**Interfaces:**
- Consumes: RPCs `desaplicar_fechamento_beneficios` e `aplicar_fechamento_beneficios` atualizadas em Task 1.
- Produces: 171 linhas PJ da California prod com `desconto_beneficios` correto pela regra nova.

- [ ] **Step 1: Confirmar estado pré-reaplicação**

Rodar via `mcp__supabase__execute_sql`:

```sql
-- Fechamento ativo esperado no tenant California (d2a02c10)
select id, ano, mes, fechado_em, reaberto_em
  from public.beneficio_fechamento_mensal
 where tenant_id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c'
   and ano = 2026 and mes = 11 and reaberto_em is null;

-- Nenhuma linha PJ enviada/aprovada/paga (precondicao da trava
-- desaplicar_fechamento_beneficios)
select status, count(*)
  from public.folhas_pagamento
 where tenant_id='d2a02c10-9c7e-4157-8dd5-84bbf5a7044c'
   and competencia_ano=2026 and competencia_mes=11
   and tipo='salario' and origem='california'
 group by 1;
```

Esperado: 1 fechamento aberto, linhas majoritariamente em `rascunho` (171 esperadas) e nenhuma em `enviada`/`aprovada`/`paga`.

Se alguma linha estiver em `enviada` ou superior, **parar** e consultar o usuário — a trava `folha_pj_ja_enviada` vai bloquear e precisa ser tratada à parte.

- [ ] **Step 2: Desaplicar o fechamento**

```sql
select public.desaplicar_fechamento_beneficios(
  (select id from public.beneficio_fechamento_mensal
    where tenant_id='d2a02c10-9c7e-4157-8dd5-84bbf5a7044c'
      and ano=2026 and mes=11 and reaberto_em is null)
);
```

Esperado: retorno vazio (void), fechamento marcado `reaberto_em = now()`, linhas PJ voltam ao bruto (`desconto_beneficios = 0`).

- [ ] **Step 3: Reaplicar com a regra nova**

```sql
select * from public.aplicar_fechamento_beneficios(
  'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c', 2026, 11
);
```

Esperado: retorna `fechamento_id`, `qtd_vinculos`, `total_empresa`, `total_colaborador` (agora menor que antes, porque só soma PJ + split proporcional), `folha_linhas_afetadas` < 171 (porque `clt`/`clt_recibo` não entram no UPDATE agora).

- [ ] **Step 4: Validar linhas específicas**

```sql
-- Luis Felipe California prod: desconto deve ser 0
select origem, status, salario_base, desconto_beneficios
  from public.folhas_pagamento
 where colaborador_id = '9546a783-e82a-4c18-805c-2b8d92bf80d4'
   and tipo = 'salario'
   and competencia_ano = 2026 and competencia_mes = 11;

-- Matthias California prod: desconto deve ser apenas a proporcao dos
-- deps nos 2 beneficios (SulAmerica + Bradesco Dental)
select origem, status, salario_base, desconto_beneficios
  from public.folhas_pagamento
 where colaborador_id = '95803b5e-cbdc-43ad-8d77-bce1cb04dc77'
   and tipo = 'salario'
   and competencia_ano = 2026 and competencia_mes = 11;

-- Spot check: 3 PJs puros aleatorios continuam com desconto > 0
select fp.colaborador_id, c.tipo_contratacao::text,
       fp.salario_base, fp.desconto_beneficios
  from public.folhas_pagamento fp
  join public.colaboradores c on c.id = fp.colaborador_id
 where fp.tenant_id = 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c'
   and fp.competencia_ano = 2026 and fp.competencia_mes = 11
   and fp.origem = 'california' and fp.tipo = 'salario'
   and c.tipo_contratacao = 'pj'
   and fp.desconto_beneficios > 0
 limit 3;
```

Esperado:
- Luis Felipe: `desconto_beneficios = 0`, `salario_base` igual ao bruto antes do desconto errado (soma anterior + R$ 331,80).
- Matthias: `desconto_beneficios` bem menor que R$ 2.403,25 (só a parte proporcional dos 3 deps × 2 benefícios).
- PJs puros: `desconto_beneficios > 0` com valor idêntico ao que tinham antes do ciclo (não deve haver diferença pra esse grupo).

- [ ] **Step 5: Confirmar com o usuário antes de qualquer ação adicional**

A reaplicação regularizou o rascunho — enviar ao financeiro (botão "Enviar PJ") fica a critério do Daniel/Kika pelo fluxo normal da UI `/rh/folhas/2026-11`. Não executar o envio pelo MCP.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-11-30-beneficios-desconto-por-regime.md`. Please review the plan. Which execution approach would you prefer?

- **Subagent-driven** — A fresh subagent implements each task and a fresh reviewer checks it before the next one starts, then a whole-branch review at the end. Most thorough; costs a fresh context per task and per review.
- **Native** — I implement every task myself in this session, the way this harness runs work, then one fresh reviewer on the most capable model checks the whole branch. Cheapest and fastest; no independent review until the end.

**For this plan I recommend Native**, because são só 3 tasks com forte dependência sequencial (Task 2 depende do retorno novo da RPC de Task 1; Task 3 depende dos dois commits anteriores), a mudança é cirúrgica (1 migration + 2 arquivos TS), e a verificação por MCP em Task 1 Step 10 e Task 3 Steps 1/4 já cobrem os riscos de regressão sem precisar de contexto separado. Does the plan capture what you want, and which approach should we use?
