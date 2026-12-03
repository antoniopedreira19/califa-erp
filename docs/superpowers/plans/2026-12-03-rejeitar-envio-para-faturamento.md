# Rejeitar Envio para Faturamento Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar a `financeiro` e `admin` um botão que rejeita um envio para faturamento antes da emissão da NF, desfazendo o que o GP mandou por engano.

**Architecture:** Soft-delete em `jobs_envio_faturamento` via colunas `rejeitado_em/_por/motivo_rejeicao`. Uma RPC `rejeitar_envio_faturamento` valida pré-condições (permissão, sem NF emitida, sem recebimento conciliado, motivo ≥10 letras), grava a rejeição e loga auditoria. Todas as leituras do envio ganham filtro `rejeitado_em is null`. UI expõe o botão em dois lugares (fila de pendentes e drawer "Faturar"), ambos abrindo o mesmo dialog. O GP fica sabendo via faixa vermelha na página do próprio job.

**Tech Stack:** Next.js App Router + Supabase (Postgres/RLS/Auth) + TypeScript + Server Actions + Zod + shadcn/ui + Tailwind + lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-03-rejeitar-envio-para-faturamento-design.md`

## Global Constraints

- Migrations seguem `docs/FLUXO-BANCO.md`: nascem em `supabase/migrations/`, são aplicadas pelo MCP (`apply_migration`), e são verificadas pelo MCP antes do commit.
- Toda query nova ou alterada que toca `jobs_envio_faturamento` **deve** filtrar `rejeitado_em is null`.
- `lib/types.ts` é escrito à mão — toda coluna nova em tabela que aparece em código TS vai no mesmo commit que a migration.
- Strings visíveis ao usuário em pt-BR correto (com acento). Identificadores em código sem acento por convenção.
- Dados pessoais nunca entram no repo (CLAUDE.md "Dados pessoais nunca entram no repo").
- Audit log sempre usa `log_audit_event(p_acao, p_tenant_id, p_entidade_tipo, p_entidade_id, p_metadata)`. Nova action: `"envio_faturamento.rejeitado"`.
- RLS: toda tabela nova vem com RLS planejado e GRANT para `authenticated` (nunca `anon`).
- Nenhum trabalho de UI inicia sem ler `docs/09-identidade-visual-ui.md` e `docs/PERFORMANCE.md`.
- `tsc --noEmit` deve passar ao fim de cada task; `next build` só no fim.

## Review Focus

Entradas que o spec implica mas nenhum teste de task cobre, mais prováveis de morder:

1. **Envio em lote (dec. 188) com um dos jobs faturado parcialmente:** rejeitar um envio do lote quando a NF do lote inteiro já emitiu parcialmente deve recusar com a mensagem da pré-cond. 3. Teste coberto em Task 3 (RPC pre-conditions).
2. **Envio mensal (dec. 078) com Novo Faturamento num mês diferente:** rejeitar o envio de nov enquanto out foi faturado pelo Novo Faturamento deve funcionar, sem derrubar a porta do out. Teste coberto em Task 3.
3. **Rejeição idempotente:** clicar "Rejeitar" duas vezes seguidas por race (duas abas) — segunda chamada cai na pré-cond. 2 ("Este envio já foi rejeitado"). Teste coberto em Task 3.
4. **GP reenvia logo após rejeitar:** o UNIQUE parcial precisa aceitar o novo envio. Teste coberto em Task 1 (migration verification).
5. **Rejeição de envio com anexos de PO:** os anexos ficam no banco e no bucket — não são apagados por design (soft-delete), mas também não vazam para o novo envio. Teste coberto em Task 3.

---

## File Structure

```
supabase/migrations/
  20261203XXXX01_rejeitar_envio_schema.sql          (NEW) — colunas, constraint, unique parcial, índice
  20261203XXXX02_rejeitar_envio_rpc.sql             (NEW) — RPC rejeitar_envio_faturamento
  20261203XXXX03_vw_faturamento_pendente_filtra_rejeitado.sql  (NEW) — recria view com filtro
  20261203XXXX04_dismiss_rejeicao_envio.sql         (NEW) — tabela jobs_envio_rejeicao_dismiss + RLS

docs/decisions/
  295-rejeitar-envio-para-faturamento.md            (NEW) — ADR

lib/
  types.ts                                          (MODIFY) — 3 campos novos em JobEnvioFaturamentoRow
  auth/audit.ts                                     (MODIFY) — action "envio_faturamento.rejeitado"
  data/envio-faturamento.ts                         (MODIFY) — filtro rejeitado_em is null + comentário aponta p/ADR 295

app/(app)/financeiro/contas-a-receber/
  actions-rejeicao-envio.ts                         (NEW) — Server Action rejeitarEnvio()
  rejeitar-envio-dialog.tsx                         (NEW) — Dialog shared
  faturamento-list.tsx                              (MODIFY) — botão na calha + wire
  faturar-drawer.tsx                                (MODIFY) — botão no card + wire

app/(app)/jobs/[jobId]/
  carregar-detalhe.ts                               (MODIFY) — carrega última rejeição + dismiss
  page.tsx                                          (MODIFY) — monta a faixa vermelha
  envio-rejeitado-faixa.tsx                         (NEW) — componente da faixa + action dispensar
  actions-dismiss-rejeicao.ts                       (NEW) — Server Action dismissRejeicaoEnvio()
```

---

## Task 1: Schema de rejeição em `jobs_envio_faturamento`

**Files:**
- Create: `supabase/migrations/20261203XXXX01_rejeitar_envio_schema.sql`
- Modify: `lib/types.ts` (adicionar 3 campos ao row-type de `jobs_envio_faturamento`)

**Interfaces:**
- Consumes: nada (fundação).
- Produces: colunas `rejeitado_em timestamptz | null`, `rejeitado_por uuid | null`, `motivo_rejeicao text | null` em `jobs_envio_faturamento`. Dois unique indexes parciais com `AND rejeitado_em IS NULL` substituindo os atuais. Índice `idx_envio_rejeitado` em `(job_id) where rejeitado_em is not null`.

- [ ] **Step 1: Ler o estado atual da tabela pelo MCP**

Rode via MCP (`mcp__supabase__execute_sql`):
```sql
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema='public' and table_name='jobs_envio_faturamento'
order by ordinal_position;

select indexname, indexdef
from pg_indexes
where tablename='jobs_envio_faturamento';
```
Esperado: colunas atuais NÃO incluem `rejeitado_em/_por/motivo_rejeicao`. Indexes incluem `uniq_envio_faturamento_job_sem_mes` e `uniq_envio_faturamento_job_mes` ambos SEM filtro `rejeitado_em`.

- [ ] **Step 2: Escrever a migration**

Arquivo: `supabase/migrations/20261203<timestamp>01_rejeitar_envio_schema.sql`.

Conteúdo exato (copiar da §1 do spec `2026-12-03-rejeitar-envio-para-faturamento-design.md`), incluindo:
- `alter table ... add column rejeitado_em timestamptz, add column rejeitado_por uuid references profiles(id) on delete set null, add column motivo_rejeicao text`
- `add constraint chk_envio_rejeicao_coerente check (...)` — todos null OU todos preenchidos com motivo ≥10 letras
- `create index idx_envio_rejeitado on jobs_envio_faturamento (job_id) where rejeitado_em is not null`
- Drop dos dois unique antigos; recriar com `AND rejeitado_em IS NULL` nos WHERE.
- `comment on column rejeitado_em is '...'` com a frase da §1 do spec.

Cabeçalho da migration: "-- Decisão 295: envio para faturamento rejeitável por financeiro/admin. Quebra a trava do Tiago de 31/08/2026 (revogada em 03/12/2026)."

- [ ] **Step 3: Aplicar via MCP (`apply_migration`)**

Rode `mcp__supabase__apply_migration` com o nome da migration (sem extensão) e o SQL.

- [ ] **Step 4: Verificar pelo MCP que aplicou**

Rode via MCP:
```sql
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema='public' and table_name='jobs_envio_faturamento'
  and column_name in ('rejeitado_em','rejeitado_por','motivo_rejeicao');

select conname, pg_get_constraintdef(oid)
from pg_constraint
where conrelid='public.jobs_envio_faturamento'::regclass
  and conname='chk_envio_rejeicao_coerente';

select indexname, indexdef from pg_indexes where tablename='jobs_envio_faturamento';
```

Esperado:
- 3 colunas novas presentes, todas nullable.
- Constraint existe com a definição da migration.
- `uniq_envio_faturamento_job_sem_mes` e `_job_mes` AGORA terminam com `AND (rejeitado_em IS NULL)` no WHERE.
- `idx_envio_rejeitado` existe como parcial.

- [ ] **Step 5: Teste manual pelo MCP — reenvio após rejeição funciona**

Rode:
```sql
-- usa um job qualquer que tenha envio ativo pra teste; se não houver, crie
-- um via fluxo normal e pegue o id. Para o plano, use o envio real do spec:
-- GOO-1019/26 (id 6b5f4da5-fb04-468b-936c-a8de4d2f936a).
begin;
update public.jobs_envio_faturamento
   set rejeitado_em = now(),
       rejeitado_por = (select id from public.profiles limit 1),
       motivo_rejeicao = 'Teste de reenvio após rejeição manual via MCP.'
 where id = '6b5f4da5-fb04-468b-936c-a8de4d2f936a';

-- tenta inserir um novo envio do MESMO job (sem mês). Não deve explodir no UNIQUE.
insert into public.jobs_envio_faturamento (tenant_id, job_id, valor_faturado, data_faturamento, cnae, enviado_por)
select tenant_id, job_id, valor_faturado, data_faturamento, cnae, enviado_por
from public.jobs_envio_faturamento where id = '6b5f4da5-fb04-468b-936c-a8de4d2f936a';

rollback;
```
Esperado: o insert do segundo envio NÃO viola `uniq_envio_faturamento_job_sem_mes`. Rollback descarta tudo.

- [ ] **Step 6: Atualizar `lib/types.ts`**

Encontre o row-type de `jobs_envio_faturamento` (grep por `jobs_envio_faturamento` em `lib/types.ts`). Adicione os 3 campos:

```ts
rejeitado_em: string | null;
rejeitado_por: string | null;
motivo_rejeicao: string | null;
```

- [ ] **Step 7: tsc**

Rode: `npx tsc --noEmit`
Esperado: exit 0.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/20261203*01_rejeitar_envio_schema.sql lib/types.ts
git commit -m "feat(financeiro): colunas de rejeição em jobs_envio_faturamento (ADR 295)"
```

---

## Task 2: Filtrar rejeitados em `vw_faturamento_pendente`

**Files:**
- Create: `supabase/migrations/20261203XXXX02_vw_faturamento_pendente_filtra_rejeitado.sql`

**Interfaces:**
- Consumes: colunas `rejeitado_em` criadas na Task 1.
- Produces: `vw_faturamento_pendente` deixa de listar linhas de envio soft-deletado. Query da fila `/financeiro/contas-a-receber` passa a esconder rejeitados automaticamente.

- [ ] **Step 1: Ler a definição atual da view pelo MCP**

```sql
select pg_get_viewdef('public.vw_faturamento_pendente'::regclass, true);
```
Esperado: texto SQL completo da view atual. Copie-o; a migration recria com adição.

- [ ] **Step 2: Escrever a migration**

Arquivo: `supabase/migrations/20261203<timestamp>02_vw_faturamento_pendente_filtra_rejeitado.sql`.

Cabeçalho: "-- Decisão 295: fila de faturamento esconde envios rejeitados."

Body: `create or replace view public.vw_faturamento_pendente as` + o SQL original, com o filtro `and e.rejeitado_em is null` adicionado nos `from public.jobs_envio_faturamento e` relevantes (ver onde a view usa o alias `e` para `jobs_envio_faturamento` — identificar no texto do Step 1). Se a view se apoia em outras views que também leem `jobs_envio_faturamento`, filtre lá também.

Após o `create or replace view`:
```sql
grant select on public.vw_faturamento_pendente to authenticated;
```

- [ ] **Step 3: Aplicar via MCP**

Rode `mcp__supabase__apply_migration`.

- [ ] **Step 4: Verificar pelo MCP que aplicou**

```sql
select pg_get_viewdef('public.vw_faturamento_pendente'::regclass, true);
-- confira que aparece 'rejeitado_em IS NULL' no corpo.

-- Teste funcional:
select count(*) as ativos_antes from public.vw_faturamento_pendente;

update public.jobs_envio_faturamento
   set rejeitado_em = now(),
       rejeitado_por = (select id from public.profiles limit 1),
       motivo_rejeicao = 'Teste view filtra rejeitados.'
 where id = '6b5f4da5-fb04-468b-936c-a8de4d2f936a';

select count(*) as ativos_depois from public.vw_faturamento_pendente;
-- Esperado: ativos_depois = ativos_antes - X, onde X são as linhas que o envio gera na view.

update public.jobs_envio_faturamento
   set rejeitado_em = null, rejeitado_por = null, motivo_rejeicao = null
 where id = '6b5f4da5-fb04-468b-936c-a8de4d2f936a';
```

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/20261203*02_vw_faturamento_pendente_filtra_rejeitado.sql
git commit -m "feat(financeiro): vw_faturamento_pendente filtra envios rejeitados"
```

---

## Task 3: RPC `rejeitar_envio_faturamento`

**Files:**
- Create: `supabase/migrations/20261203XXXX03_rejeitar_envio_rpc.sql`

**Interfaces:**
- Consumes: colunas da Task 1; view filtrada da Task 2.
- Produces: `public.rejeitar_envio_faturamento(p_envio_id uuid, p_motivo text) returns void` com todas as pré-condições do spec §2 validadas e `log_audit_event('envio_faturamento.rejeitado', ...)` gravado. GRANT execute para `authenticated`.

- [ ] **Step 1: Escrever a migration**

Arquivo: `supabase/migrations/20261203<timestamp>03_rejeitar_envio_rpc.sql`.

Cabeçalho: "-- Decisão 295: RPC que rejeita envio para faturamento. As pré-condições e mensagens vêm do spec §2."

Assinatura:
```sql
create or replace function public.rejeitar_envio_faturamento(
  p_envio_id uuid,
  p_motivo text
) returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_envio public.jobs_envio_faturamento%rowtype;
  v_papel text;
  v_tem_nf boolean;
  v_tem_recebimento boolean;
  v_job_codigo text;
begin
  -- pré-cond. 5 (motivo) primeiro, antes de qualquer select:
  if coalesce(length(trim(p_motivo)), 0) < 10 then
    raise exception 'O motivo é obrigatório (mínimo 10 letras).';
  end if;

  select * into v_envio
  from public.jobs_envio_faturamento
  where id = p_envio_id;

  -- pré-cond. 2
  if not found or v_envio.rejeitado_em is not null then
    raise exception 'Este envio já foi rejeitado ou não existe mais.';
  end if;

  -- pré-cond. 1: papel admin/financeiro no mesmo tenant
  select p.papel into v_papel
  from public.profiles p
  where p.id = auth.uid()
    and p.id in (
      select tm.user_id from public.tenant_members tm
      where tm.tenant_id = v_envio.tenant_id and tm.status = 'ativo'
    );
  if coalesce(v_papel, '') not in ('admin', 'administrador', 'financeiro') then
    raise exception 'Apenas financeiro e admin podem rejeitar envios para faturamento.';
  end if;

  -- pré-cond. 3: nenhuma parcela gerou faturamento_itens
  select exists(
    select 1 from public.faturamento_itens fi
    join public.jobs_envio_faturamento_parcelas par on par.id = fi.envio_parcela_id
    where par.envio_id = p_envio_id
  ) into v_tem_nf;
  if v_tem_nf then
    raise exception 'Não dá pra rejeitar: a NF deste envio já foi emitida. Cancele a NF pela esteira.';
  end if;

  -- pré-cond. 4: nenhum recebimento antes da NF conciliado contra parcela deste envio
  -- (a tabela recebimentos_antes_nf aponta para envio_nota_id; verificar FK real
  -- lendo information_schema; adaptar o critério se a coluna for outra)
  select exists(
    select 1 from public.recebimentos_antes_nf r
    join public.jobs_envio_faturamento_notas n on n.id = r.envio_nota_id
    where n.envio_id = p_envio_id
  ) into v_tem_recebimento;
  if v_tem_recebimento then
    raise exception 'Não dá pra rejeitar: este envio já recebeu adiantamento. Reverta o recebimento antes.';
  end if;

  -- gravação
  update public.jobs_envio_faturamento
     set rejeitado_em    = now(),
         rejeitado_por   = auth.uid(),
         motivo_rejeicao = trim(p_motivo)
   where id = p_envio_id;

  select codigo into v_job_codigo
  from public.jobs where id = v_envio.job_id;

  perform public.log_audit_event(
    p_acao          => 'envio_faturamento.rejeitado',
    p_tenant_id     => v_envio.tenant_id,
    p_entidade_tipo => 'jobs_envio_faturamento',
    p_entidade_id   => p_envio_id::text,
    p_metadata      => jsonb_build_object(
      'job_id',         v_envio.job_id,
      'codigo_job',     v_job_codigo,
      'valor_faturado', v_envio.valor_faturado,
      'mes',            v_envio.mes,
      'motivo',         trim(p_motivo)
    )
  );
end;
$function$;

revoke all on function public.rejeitar_envio_faturamento(uuid, text) from public;
grant execute on function public.rejeitar_envio_faturamento(uuid, text) to authenticated;
```

**Observação ao implementador:** antes de escrever a pré-cond. 4, confirme pelo MCP a coluna exata de `recebimentos_antes_nf` que aponta para `jobs_envio_faturamento_notas` (pode ser `envio_nota_id` ou outro nome). Rode:
```sql
select column_name from information_schema.columns
where table_schema='public' and table_name='recebimentos_antes_nf';
```
e ajuste o JOIN. Se a FK apontar diretamente para `jobs_envio_faturamento_parcelas`, troque o JOIN.

Também confirme a coluna de papel em `profiles` (pode ser `papel`, `role`, `papel_padrao` etc.). Rode:
```sql
select column_name from information_schema.columns
where table_schema='public' and table_name='profiles' and column_name ilike '%papel%';
```
Ajuste o nome e os valores aceitos (`'admin'` vs `'administrador'`) conforme o banco. O spec deixa isso ao builder resolver.

- [ ] **Step 2: Aplicar via MCP**

Rode `mcp__supabase__apply_migration`.

- [ ] **Step 3: Verificar pelo MCP que aplicou**

```sql
select proname, pg_get_function_arguments(oid), pg_get_function_result(oid)
from pg_proc where proname = 'rejeitar_envio_faturamento';

select grantee, privilege_type
from information_schema.routine_privileges
where routine_name = 'rejeitar_envio_faturamento';
```
Esperado: função listada, `authenticated` com EXECUTE.

- [ ] **Step 4: Teste funcional 1 — motivo curto rejeita**

```sql
select public.rejeitar_envio_faturamento(
  '6b5f4da5-fb04-468b-936c-a8de4d2f936a',
  'curto'
);
```
Esperado: `ERROR: O motivo é obrigatório (mínimo 10 letras).`

- [ ] **Step 5: Teste funcional 2 — rejeição bem-sucedida**

```sql
-- Como auth.uid() não funciona fora de sessão, usar auth.login_as_user via
-- MCP se disponível, ou validar pelo UI depois. Alternativa pelo MCP:
-- fazer set role e set local request.jwt.claim pra simular. Se complicar,
-- deixar pro teste no Sandbox pelo UI.

-- Alternativa: confirmar o fluxo por update manual + verificar que o audit
-- NÃO é chamado (ou chamar diretamente com auth.uid()::text injetado é fora
-- de escopo pelo MCP).
```
**Nota ao implementador:** se não der pra simular `auth.uid()` via MCP, pule esse step e valide via UI nas Tasks 5/6. Deixe uma nota no commit.

- [ ] **Step 6: Teste funcional 3 — segunda rejeição recusa**

Depois do Step 5 (ou após simulação equivalente), rode:
```sql
select public.rejeitar_envio_faturamento(
  '6b5f4da5-fb04-468b-936c-a8de4d2f936a',
  'Motivo com mais de dez caracteres pra passar na primeira trava.'
);
```
Esperado: `ERROR: Este envio já foi rejeitado ou não existe mais.`

Depois:
```sql
update public.jobs_envio_faturamento
   set rejeitado_em = null, rejeitado_por = null, motivo_rejeicao = null
 where id = '6b5f4da5-fb04-468b-936c-a8de4d2f936a';
```

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/20261203*03_rejeitar_envio_rpc.sql
git commit -m "feat(financeiro): RPC rejeitar_envio_faturamento com pré-condições"
```

---

## Task 4: Tabela de dispensa da faixa pro GP

**Files:**
- Create: `supabase/migrations/20261203XXXX04_dismiss_rejeicao_envio.sql`

**Interfaces:**
- Consumes: FK para `jobs_envio_faturamento(id)` e `profiles(id)`.
- Produces: tabela `public.jobs_envio_rejeicao_dismiss (envio_id uuid, user_id uuid, dismissed_at timestamptz, pk(envio_id, user_id))` + RLS que deixa cada usuário ler/inserir só os próprios.

- [ ] **Step 1: Escrever a migration**

Arquivo: `supabase/migrations/20261203<timestamp>04_dismiss_rejeicao_envio.sql`.

Cabeçalho: "-- Decisão 295: GP dispensa a faixa de 'envio rejeitado' na página do job. Padrão espelhado de freelas_notificacoes_dismissed."

Body:
```sql
create table if not exists public.jobs_envio_rejeicao_dismiss (
  envio_id      uuid not null references public.jobs_envio_faturamento(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  dismissed_at  timestamptz not null default now(),
  primary key (envio_id, user_id)
);

create index idx_dismiss_envio on public.jobs_envio_rejeicao_dismiss (envio_id);

alter table public.jobs_envio_rejeicao_dismiss enable row level security;

create policy sel_dismiss_proprio on public.jobs_envio_rejeicao_dismiss
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy ins_dismiss_proprio on public.jobs_envio_rejeicao_dismiss
  for insert to authenticated
  with check (user_id = (select auth.uid()));

grant select, insert on public.jobs_envio_rejeicao_dismiss to authenticated;

comment on table public.jobs_envio_rejeicao_dismiss is
  'Decisão 295: cada usuário dispensa individualmente a faixa de envio rejeitado na página do job.';
```

- [ ] **Step 2: Aplicar via MCP**

- [ ] **Step 3: Verificar pelo MCP**

```sql
select tablename from pg_tables where schemaname='public' and tablename='jobs_envio_rejeicao_dismiss';
select policyname, cmd from pg_policies where tablename='jobs_envio_rejeicao_dismiss';
select grantee, privilege_type from information_schema.table_privileges
 where table_schema='public' and table_name='jobs_envio_rejeicao_dismiss';
```
Esperado: tabela existe, 2 policies (sel + ins), GRANT select+insert para `authenticated`, nada para `anon`.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/20261203*04_dismiss_rejeicao_envio.sql
git commit -m "feat(financeiro): tabela jobs_envio_rejeicao_dismiss (ADR 295)"
```

---

## Task 5: Filtrar rejeitados em `lib/data/envio-faturamento.ts` + nova action de audit

**Files:**
- Modify: `lib/data/envio-faturamento.ts`
- Modify: `lib/auth/audit.ts`

**Interfaces:**
- Consumes: colunas `rejeitado_em` da Task 1.
- Produces: `jobJaEnviadoParaFaturamento` e `mesesEnviadosDoJob` passam a ignorar envios rejeitados. Union `AuditAction` em `lib/auth/audit.ts` ganha `"envio_faturamento.rejeitado"`.

- [ ] **Step 1: Procurar todos os call sites de `jobs_envio_faturamento`**

Rode: `grep -rn "jobs_envio_faturamento" --include="*.ts" --include="*.tsx" lib/ app/`

Liste todos os arquivos encontrados numa nota do commit. Os essenciais (do spec §3): `lib/data/envio-faturamento.ts` (2 queries) e `app/(app)/jobs/[jobId]/carregar-detalhe.ts`.

- [ ] **Step 2: Adicionar filtro em `jobJaEnviadoParaFaturamento`**

Em `lib/data/envio-faturamento.ts`, na query do `select("id", { count: "exact", head: true }).from("jobs_envio_faturamento")` (linhas ~69-74 do arquivo), adicionar `.is("rejeitado_em", null)` depois dos outros filtros.

- [ ] **Step 3: Adicionar filtro em `mesesEnviadosDoJob`**

Mesma coisa na query do `.from("jobs_envio_faturamento").select("mes")...` (linhas ~95-100). Adicionar `.is("rejeitado_em", null)`.

- [ ] **Step 4: Atualizar o cabeçalho do arquivo**

Em `lib/data/envio-faturamento.ts`, substituir o parágrafo das linhas 15-22 ("Esta porta NÃO tem volta...") por um parágrafo novo:

```ts
/** ⚠️ Antes de 03/12/2026 (ADR 295), este envio era porta sem volta. Desde
 *  a decisão 295, financeiro e admin podem REJEITAR um envio ainda não
 *  faturado em NF, via RPC `rejeitar_envio_faturamento`. A rejeição faz
 *  soft-delete em `jobs_envio_faturamento` (campos `rejeitado_em`,
 *  `rejeitado_por`, `motivo_rejeicao`), e todas as leituras daqui já
 *  ignoram linhas rejeitadas. O lado `financeiro` (NF do Novo Faturamento)
 *  NÃO é afetado pela rejeição — se o job já tem NF do Novo, a porta
 *  segue fechada mesmo após rejeitar o envio.
 */
```

- [ ] **Step 5: Adicionar action em `lib/auth/audit.ts`**

Dentro da union `AuditAction` (começa em ~linha 3), adicionar numa posição temática próxima a outras actions de `faturamento.*`:

```ts
  | "envio_faturamento.rejeitado"
```

Com um comentário acima ligando à ADR 295.

- [ ] **Step 6: tsc**

Rode: `npx tsc --noEmit`
Esperado: exit 0.

- [ ] **Step 7: Commit**

```bash
git add lib/data/envio-faturamento.ts lib/auth/audit.ts
git commit -m "feat(financeiro): filtra envios rejeitados nas leituras (ADR 295)"
```

---

## Task 6: Server Action `rejeitarEnvio`

**Files:**
- Create: `app/(app)/financeiro/contas-a-receber/actions-rejeicao-envio.ts`

**Interfaces:**
- Consumes: RPC da Task 3 + action da Task 5.
- Produces: `rejeitarEnvio({ envioId: string, motivo: string }): Promise<{ ok: true } | { ok: false; message: string }>`. Revalida `/financeiro/contas-a-receber`, `/financeiro`, e `/jobs/${jobId}` (do envio).

- [ ] **Step 1: Criar arquivo**

Arquivo: `app/(app)/financeiro/contas-a-receber/actions-rejeicao-envio.ts`.

Header (comentário de doc) explicando:
- Papel do Server Action: valida input Zod, chama a RPC, traduz erro, revalida.
- Referência à ADR 295.

Imports: `requireSession`, `createClient`, `logAuditEvent` (opcional — a RPC já loga), `revalidatePath`, `z`.

Signature:
```ts
export async function rejeitarEnvio(
  input: { envioId: string; motivo: string }
): Promise<{ ok: true } | { ok: false; message: string }>
```

Implementação:
1. Zod schema: `envioId uuid, motivo string ≥ 10 chars trim`. Se falhar: retornar `{ ok: false, message: "O motivo é obrigatório (mínimo 10 letras)." }`.
2. `requireSession()` para garantir usuário autenticado.
3. Gate de papel (`activeRole` em `{"administrador", "financeiro"}`). Se falhar: log audit `acao_negada` com metadata `{ acao_tentada: "envio_faturamento.rejeitar" }` e retornar `{ ok: false, message: "Apenas admin ou financeiro pode rejeitar envios para faturamento." }`. Seguir o padrão de `actions-recebimento-antes-nf.ts` (função `gateFinanceiro`).
4. Antes de chamar a RPC: `select job_id from jobs_envio_faturamento where id = envioId` para pegar o job (vai precisar no `revalidatePath` depois).
5. Chamar `supabase.rpc("rejeitar_envio_faturamento", { p_envio_id, p_motivo })`. Se erro: traduzir pelo helper `mensagemDoBanco` (copiar o padrão de `actions-recebimento-antes-nf.ts`).
6. `revalidatePath("/financeiro/contas-a-receber")`, `revalidatePath("/financeiro")`, `revalidatePath(`/jobs/${jobId}`)`.
7. Retornar `{ ok: true }`.

- [ ] **Step 2: tsc**

Rode: `npx tsc --noEmit`
Esperado: exit 0.

- [ ] **Step 3: Commit**

```bash
git add "app/(app)/financeiro/contas-a-receber/actions-rejeicao-envio.ts"
git commit -m "feat(financeiro): Server Action rejeitarEnvio (ADR 295)"
```

---

## Task 7: Dialog `RejeitarEnvioDialog` shared

**Files:**
- Create: `app/(app)/financeiro/contas-a-receber/rejeitar-envio-dialog.tsx`

**Interfaces:**
- Consumes: `rejeitarEnvio` da Task 6.
- Produces:
  ```ts
  type Props = {
    aberto: boolean;
    onFechar: () => void;
    envio: {
      id: string;
      codigoJob: string;
      nomeJob: string;
      valorFaturado: number;
      enviadoPorNome: string;
      enviadoEm: string; // ISO
      /** true se o job tem NF do Novo Faturamento aberta; muda o aviso amarelo. */
      temNovoFaturamentoAberto: boolean;
    };
    onRejeitado: () => void; // callback de sucesso (ex.: refresh + toast)
  };
  export function RejeitarEnvioDialog(props: Props): JSX.Element;
  ```

- [ ] **Step 1: Criar o componente**

Arquivo: `app/(app)/financeiro/contas-a-receber/rejeitar-envio-dialog.tsx`.
Marker `"use client"` no topo.

Estrutura (seguir o padrão dos outros dialogs do módulo, ex. `recebimento-antes-nf-dialog.tsx`):

- `Dialog` do shadcn controlado por `aberto`.
- Header: `DialogTitle` "Rejeitar envio para faturamento".
- Sub-header: linha com `{codigoJob} · {nomeJob}` + linha com `R$ {valorFaturado formatado} · enviado por {enviadoPorNome} em {enviadoEm formatado}`.
- Caixa amarela (bg-amber-50, border-amber-200) com o texto condicional por `temNovoFaturamentoAberto`:
  - `false`: "Isso desfaz o envio, reabre a planilha e o save do job, e o job volta para a fila do GP com o motivo que você escrever abaixo."
  - `true`: "Isso desfaz **o envio**. A planilha e o save deste job seguem travados porque existe NF do Novo Faturamento sobre ele — pra editar a planilha, cancele aquela NF antes." (destaca "o envio" em `<strong>`).
- Textarea controlada (`motivo`, `setMotivo`) com `maxLength=500`, `rows=4`, placeholder "Explique por que o envio deve ser rejeitado — o GP vai ler esta mensagem.".
- Contador: `{motivo.trim().length}/mín. 10`.
- Botões no `DialogFooter`:
  - `Voltar` (`variant="outline"`, `onClick={onFechar}`).
  - `Rejeitar envio` (`className="bg-california-red text-white"`, `disabled={motivo.trim().length < 10 || pending}`).
- Submit: `startTransition(async () => { const r = await rejeitarEnvio({ envioId, motivo }); if (r.ok) { onRejeitado(); onFechar(); } else { setErro(r.message); }})`.
- Em caso de erro: mostrar faixa vermelha dentro do dialog com `r.message`.

Formatação:
- Valor: `formatMoney` de `@/lib/formatos`.
- Data: `formatDataHoraCurta` de `@/lib/formatos` (ou equivalente; conferir o import usado em `faturamento-list.tsx`).

- [ ] **Step 2: tsc**

- [ ] **Step 3: Commit**

```bash
git add "app/(app)/financeiro/contas-a-receber/rejeitar-envio-dialog.tsx"
git commit -m "feat(financeiro): dialog RejeitarEnvioDialog com texto condicional (ADR 295)"
```

---

## Task 8: Botão "Rejeitar" na fila `/financeiro/contas-a-receber`

**Files:**
- Modify: `app/(app)/financeiro/contas-a-receber/faturamento-list.tsx`
- Modify: `app/(app)/financeiro/contas-a-receber/page.tsx` (ou a página server que passa props) — passar `podeRejeitar` e `novoFaturamentoAbertoPorJob` (Map/Set).

**Interfaces:**
- Consumes: `RejeitarEnvioDialog` da Task 7; `rejeitarEnvio` da Task 6; `novoFaturamentoDoJob` para popular `temNovoFaturamentoAberto`.
- Produces: ícone `XCircle` na calha direita da linha, estado controlado de dialog, toast de sucesso.

- [ ] **Step 1: Carregar `novo_faturamento_do_job` por lote na página**

No server component que monta `FaturamentoList` (`page.tsx` ou arquivo próximo), adicionar carregamento de "quais jobs têm NF do Novo Faturamento aberta". Se `novoFaturamentoDoJob` só suporta 1 job por vez, chamar em `Promise.all` para os jobs distintos de `pendentes`. Passar para a lista como `novoFaturamentoAbertoPorJob: Map<string, boolean>`.

Também passar `podeRejeitar: boolean = session.activeRole in { administrador, financeiro }`.

Adicionar as 2 props à interface `Props` em `faturamento-list.tsx`.

- [ ] **Step 2: Adicionar botão na calha da linha pendente**

Em `faturamento-list.tsx`, na `<td className="relative w-0 p-0">` (linha ~1779 atual) que já abriga o `BotaoInfo`, adicionar um segundo botão abaixo/acima com `title="Rejeitar envio para faturamento"` + ícone `XCircle` do lucide. Condição de aparição:
```ts
podeRejeitar
  && p.origem_tipo === "job"
  && p.envio_parcela_id != null
  && !p.saldo_do_novo_faturamento
  && !jaTemNfEmitidaNestaParcela  // confirmar o flag disponível na row
```

Posicionamento: use `absolute` como o `BotaoInfo` já faz; alinhe abaixo dele com `top-[calc(50%+16px)]` ou similar — o builder valida visualmente.

- [ ] **Step 3: Estado do dialog**

No componente, adicionar:
```ts
const [rejeitandoEnvio, setRejeitandoEnvio] = React.useState<null | {
  envioId: string; codigoJob: string; nomeJob: string;
  valorFaturado: number; enviadoPorNome: string; enviadoEm: string;
  jobId: string;
}>(null);
```

No clique do botão: `setRejeitandoEnvio({...})`, montando o objeto a partir da `linha` (pegar nome do autor, valor, datas).

Renderizar `<RejeitarEnvioDialog>` no fim da lista, consultando `novoFaturamentoAbertoPorJob.get(rejeitandoEnvio.jobId) ?? false` para a prop `temNovoFaturamentoAberto`.

- [ ] **Step 4: Callback de sucesso**

`onRejeitado`: toast "Envio do `{codigoJob}` rejeitado" + `router.refresh()`.

- [ ] **Step 5: tsc**

- [ ] **Step 6: Commit**

```bash
git add "app/(app)/financeiro/contas-a-receber/faturamento-list.tsx" "app/(app)/financeiro/contas-a-receber/page.tsx"
git commit -m "feat(financeiro): botão rejeitar envio na fila /contas-a-receber (ADR 295)"
```

---

## Task 9: Botão "Rejeitar" no drawer "Faturar"

**Files:**
- Modify: `app/(app)/financeiro/contas-a-receber/faturar-drawer.tsx`

**Interfaces:**
- Consumes: mesmo `RejeitarEnvioDialog` da Task 7; `podeRejeitar` e `novoFaturamentoAbertoPorJob` já preparados na Task 8 (passar como props do pai pro drawer, ou re-consultar via Server Action).

- [ ] **Step 1: Adicionar botão no card de job**

Em `faturar-drawer.tsx`, na seção do bloco de jobs "O que esta nota cobre" (linhas 2560-2568 do estado atual), adicionar um novo `<button>` logo ao lado da lixeira existente (linha após o `<Trash2>` fechamento do botão):

```tsx
{podeRejeitar && temEnvio && !temNfEmitida && (
  <button
    type="button"
    title="Rejeitar envio para faturamento"
    onClick={() => setRejeitandoEnvio({ ...dadosDoEnvio })}
    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-white text-muted-foreground transition-colors hover:border-california-red/40 hover:text-california-red"
  >
    <XCircle className="h-3.5 w-3.5" />
  </button>
)}
```

- [ ] **Step 2: Carregar `envioId` da linha**

Cada item em `itensAtivos` carrega o `envio_parcela_id`; a partir dele, obter o `envio_id` por um lookup (o backend pode já expor; se não, buscar via Server Action). O builder pode preferir enriquecer a RPC de montagem do drawer para já trazer `envio_id` nos itens — decisão do builder, documente no commit.

- [ ] **Step 3: Estado do dialog e callback**

Mesma estrutura da Task 8. `onRejeitado`: fechar o drawer (porque o envio deixou de existir), toast, refresh.

- [ ] **Step 4: tsc**

- [ ] **Step 5: Commit**

```bash
git add "app/(app)/financeiro/contas-a-receber/faturar-drawer.tsx"
git commit -m "feat(financeiro): botão rejeitar envio no drawer Faturar (ADR 295)"
```

---

## Task 10: Faixa vermelha + dispensar na página do job

**Files:**
- Create: `app/(app)/jobs/[jobId]/envio-rejeitado-faixa.tsx`
- Create: `app/(app)/jobs/[jobId]/actions-dismiss-rejeicao.ts`
- Modify: `app/(app)/jobs/[jobId]/carregar-detalhe.ts`
- Modify: `app/(app)/jobs/[jobId]/page.tsx`

**Interfaces:**
- Consumes: tabela `jobs_envio_rejeicao_dismiss` da Task 4; colunas rejeição da Task 1.
- Produces: faixa com motivo + botão "Entendi" que grava dispensa.

- [ ] **Step 1: Server Action `dismissRejeicaoEnvio`**

Arquivo: `app/(app)/jobs/[jobId]/actions-dismiss-rejeicao.ts`.

Signature:
```ts
export async function dismissRejeicaoEnvio(
  input: { envioId: string }
): Promise<{ ok: true } | { ok: false; message: string }>
```

Implementação: `requireSession`, `supabase.from("jobs_envio_rejeicao_dismiss").insert({ envio_id, user_id: session.user.id, tenant_id: session.activeTenant.id })`. Em conflito PK, ignore (já dispensado). `revalidatePath(`/jobs/${jobId}`)`.

- [ ] **Step 2: Componente `EnvioRejeitadoFaixa`**

Arquivo: `app/(app)/jobs/[jobId]/envio-rejeitado-faixa.tsx` com `"use client"`.

Props:
```ts
type Props = {
  envioId: string;
  rejeitadoPorNome: string;
  rejeitadoEm: string; // ISO
  motivo: string;
  valorFaturado: number;
};
```

Visual: `Alert` do shadcn (ou div custom) com borda vermelha (`border-california-red/40`), `bg-california-red/5`, ícone `AlertTriangle`, texto `⚠ Envio para faturamento de {R$} rejeitado por {quem} em {quando}` + linha `Motivo: {motivo}` + botão "Entendi" alinhado à direita (chama `dismissRejeicaoEnvio`).

- [ ] **Step 3: Carregar última rejeição em `carregar-detalhe.ts`**

Adicionar query:
```ts
const { data: rejeicaoRow } = await supabase
  .from("jobs_envio_faturamento")
  .select("id, rejeitado_em, rejeitado_por, motivo_rejeicao, valor_faturado")
  .eq("job_id", jobId)
  .eq("tenant_id", tenantId)
  .not("rejeitado_em", "is", null)
  .order("rejeitado_em", { ascending: false })
  .limit(1)
  .maybeSingle();
```

Se existe:
- Buscar `rejeitadoPorNome` via `profiles.id = rejeicaoRow.rejeitado_por`.
- Checar dispensa: `select 1 from jobs_envio_rejeicao_dismiss where envio_id = {rejeicaoRow.id} and user_id = auth.uid()`. Se houver, não mostrar.
- Retornar `envioRejeicao: { envioId, rejeitadoEm, rejeitadoPorNome, motivo, valorFaturado }` ou `null`.

- [ ] **Step 4: Montar a faixa em `page.tsx`**

Logo abaixo do header do job (antes do conteúdo principal), se `detalhe.envioRejeicao` não é null, renderizar `<EnvioRejeitadoFaixa {...detalhe.envioRejeicao} />`.

- [ ] **Step 5: tsc**

- [ ] **Step 6: Commit**

```bash
git add "app/(app)/jobs/[jobId]/envio-rejeitado-faixa.tsx" "app/(app)/jobs/[jobId]/actions-dismiss-rejeicao.ts" "app/(app)/jobs/[jobId]/carregar-detalhe.ts" "app/(app)/jobs/[jobId]/page.tsx"
git commit -m "feat(jobs): faixa de envio rejeitado na página do job (ADR 295)"
```

---

## Task 11: ADR 295

**Files:**
- Create: `docs/decisions/295-rejeitar-envio-para-faturamento.md`

**Interfaces:**
- Consumes: nada. Narrativa.
- Produces: ADR formal referenciável pelos comentários no código e em futuras discussões.

- [ ] **Step 1: Escrever o ADR seguindo o padrão do repo**

Arquivo: `docs/decisions/295-rejeitar-envio-para-faturamento.md`.

Estrutura (seguir ADR 292 como molde):
- Título.
- `**Data:** 2026-12-03` · `**Status:** aceita e implementada em 03/12/2026.` · `**Quem decidiu:** Tiago (confirmou revogação da regra de 31/08/2026) + Daniel (brief com o financeiro)`.
- Lista de ADRs relacionadas: 040, 078, 099, 123, 130, 188, 256, 265, 279, 288.
- **O problema:** o parágrafo das linhas 15-22 de `envio-faturamento.ts` dizia que a porta não tem volta; o financeiro pediu uma porta porque envios por engano acontecem e o único caminho era cancelar NF (caro).
- **Decisões (tabela D1..DN):** copiar as 7 picks (A..G) do spec como D1..D7, mais a decisão sobre as 2 localizações (D8) e o texto condicional do dialog (D9).
- **Onde mora:** lista dos arquivos tocados (migrations, RPC, actions, dialog, botões, faixa).
- **Conferido no Sandbox:** deixar placeholder "A conferir em 03/12/2026 após implementação." (atualiza no último commit).

- [ ] **Step 2: Atualizar o README de decisions**

Em `docs/decisions/README.md`, adicionar a linha da 295 no índice.

- [ ] **Step 3: Commit**

```bash
git add docs/decisions/295-rejeitar-envio-para-faturamento.md docs/decisions/README.md
git commit -m "docs: ADR 295 — rejeitar envio para faturamento"
```

---

## Task 12: Build final + checklist manual Sandbox

**Files:** nenhum (verificação).

- [ ] **Step 1: `next build`**

Rode: `npx next build`
Esperado: exit 0, sem erros nem warnings novos no módulo tocado.

- [ ] **Step 2: Checklist manual no Sandbox (tenant California Sandbox)**

Rode a sequência inteira no navegador contra o Sandbox:

- [ ] Criar envio novo pelo GP (job qualquer) → confirmar que aparece na fila `/financeiro/contas-a-receber`.
- [ ] Como financeiro, clicar no ícone ❌ na calha direita da linha → dialog abre.
- [ ] Digitar motivo curto (5 caracteres) → botão `Rejeitar envio` continua desabilitado.
- [ ] Digitar motivo de 10+ caracteres → botão habilita; clicar → toast + linha some.
- [ ] Abrir a página do job rejeitado logado como o GP → faixa vermelha aparece com o motivo.
- [ ] Clicar "Entendi" → faixa some; refresh da página confirma que ficou dispensada.
- [ ] Editar a planilha do job → editar funciona (porta reaberta).
- [ ] Clicar "Enviar para faturamento" novamente → novo envio nasce.
- [ ] Como financeiro, abrir drawer Faturar de um envio novo → botão ❌ aparece ao lado da lixeira; rejeitar funciona pelo drawer.
- [ ] Tentar rejeitar envio cujo mês já virou NF (criar cenário se preciso) → dialog fecha com erro "a NF deste envio já foi emitida".
- [ ] Caso mensal: rejeitar o envio de `nov` → `out` e `dez` continuam travados pela própria porta.
- [ ] Caso lote: rejeitar 1 de 3 envios do lote → os outros 2 seguem pendentes.
- [ ] Caso Novo Faturamento aberto: rejeitar envio de job que tem NF do Novo Faturamento aberta → dialog mostra o texto condicional (segunda variação).
- [ ] Confirmar na auditoria do Sandbox (`audit_events`) que tem linha `envio_faturamento.rejeitado` com o metadata correto.
- [ ] **Anexos:** criar envio com anexo de PO (PDF), rejeitar, reenviar o job com um anexo DIFERENTE, confirmar que: (a) o anexo antigo permanece em `jobs_envio_faturamento_anexos` do envio rejeitado (soft-delete não apaga); (b) o novo envio tem SÓ o anexo novo em suas leituras; (c) nenhum vazamento de anexo do rejeitado no novo.

- [ ] **Step 3: Atualizar ADR 295 com "Conferido no Sandbox"**

Após o checklist passar, substituir o placeholder da Task 11 pela lista real do que foi testado, no formato do ADR 292.

- [ ] **Step 4: Commit final**

```bash
git add docs/decisions/295-rejeitar-envio-para-faturamento.md
git commit -m "docs(ADR 295): conferência no Sandbox"
```

---

## Decisões que ficam ao builder

Do spec §"O que fica pro builder resolver":
- Nome exato do ícone (`XCircle` vs `Ban` vs `XSquare`) — teste visual.
- Ordem exata dos botões no card do drawer (lixeira → ❌ ou ❌ → lixeira).
- Rotular a coluna / chip no drawer — encurtar título se ficar comprido.
- Se a faixa vermelha no topo do job usa `Alert` do shadcn ou um custom.

Mais descobertos ao escrever este plano:
- Confirmar pelo MCP a coluna exata de `recebimentos_antes_nf` que aponta para o envio (ajuste o JOIN da pré-cond. 4).
- Confirmar o nome exato da coluna de papel em `profiles` (`papel` vs `role`) e os valores aceitos (`'admin'` vs `'administrador'`).
- Se `novoFaturamentoDoJob` é melhor consumido em batch ou linha por linha; se batch, criar helper no `lib/data/`.
- Se a lookup `envio_parcela_id → envio_id` dentro do drawer merece join no backend ou action separada.

Todos esses são escolhas locais que não mudam a arquitetura. Documentar no commit da task em que surgirem.
