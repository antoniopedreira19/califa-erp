# Benefícios: retroativos a descontar do colaborador — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Introduzir entidade própria para lançar retroativos de benefício (Bradesco, SulAmérica) a serem descontados numa competência de cobrança específica, com rastreabilidade de `competencia_origem`, respeitando o split por vínculo, caindo no `desconto_beneficios` da folha PJ (DRE correta via view existente).

**Architecture:** Nova tabela `beneficio_retroativos`. `fn_beneficios_custo_mensal` passa a devolver 3 colunas separadas (mensalidade, retro, total) pra não contaminar o snapshot `beneficio_fechamento_linha`. `aplicar_fechamento_beneficios` e `ressincronizar_salarios_pj` consomem o `_total` em `desconto_beneficios` e marcam `cobrado_em_folha_id` nos retros aplicados. Trigger protege retros já cobrados em folha enviada; reversão por rescisão zera a marca. UI: aba nova em `/rh/beneficios` + seção na página do colaborador + breakdown no drawer da folha PJ.

**Tech Stack:** Next.js App Router (Server Actions), TypeScript, Supabase (Postgres + RLS), shadcn/ui, lucide-react.

**Spec:** [docs/superpowers/specs/2026-12-13-beneficios-retroativos-design.md](../specs/2026-12-13-beneficios-retroativos-design.md)

## Global Constraints

- Migrations aditivas; nunca destrutivas. Aplicadas via `mcp__supabase-write__apply_migration` e commitadas junto do código que as consome.
- `tenant_id` em toda query operacional. Multi-tenant real: 2 tenants ativos (Agência California + Sandbox).
- RLS espelha `folhas_pagamento_ajustes`: admin + rh + financeiro em todas as operações; nada pra `anon`; colaborador não vê.
- Strings visíveis ao usuário em pt-BR correto (acento, cedilha, til).
- Nenhum dado pessoal real em código, teste, fixture, migration, commit. Hook `scripts/check-pii.sh` bloqueia.
- Sem testes unitários formais pra SQL — verificação via MCP (`execute_sql`) na sandbox. TypeScript valida com `npx tsc --noEmit` + `npx next lint` em arquivos tocados.
- Commits pequenos, 1 por task, mensagens em pt-BR imperativo curto. Nunca `git push` sem autorização explícita.
- `force-dynamic` preservado nas páginas tocadas; `<Link prefetch={false}>` em listas de 5+ itens navegáveis.
- Tabela `table-fixed` + `colgroup` em qualquer lista com texto livre (padrão `docs/09-identidade-visual-ui.md`).

## Review Focus

1. **Idempotência de "Atualizar folha PJ".** Dois cliques seguidos devem produzir o mesmo `salario_base` e `desconto_beneficios` quando há retro pendente. Coberto na Task 3, step "verificação idempotência".
2. **Vínculo encerrado entre origem e cobrança.** Vínculo com `data_fim=out/26`, retro ref. ago/26 cobrança dez/26 deve entrar na folha de dez. Coberto na Task 2 (CTE ignora `data_fim`) e Task 4 (server action valida ativo na `competencia_origem`, não na cobrança).
3. **Cancelamento por rescisão desfaz a marca.** Linha PJ virar `cancelada_rescisao` deve zerar `cobrado_em_folha_id` dos retros. Coberto na Task 3, step "verificação reversão rescisão".
4. **Split 100% CLT bloqueia desconto automático.** Vínculo com `desconto_titular_em='clt' AND desconto_deps_em='clt'` lança retro mas não cai na folha PJ. UI avisa; `cobrado_em_folha_id` permanece NULL. Coberto na Task 2 (CTE filtra `pj` em algum eixo) e Task 5 (preview no modal + Task 2 Step 5 verifica no banco).
5. **Edit de retro já cobrado em folha enviada é bloqueado pelo trigger.** Depois que a linha PJ sai pra `enviada`, UPDATE/DELETE em `beneficio_retroativos` retornam erro `retroativo_imutavel_folha_enviada`. Coberto na Task 1 (trigger) e Task 4 (server action mapeia erro).

---

## File Structure

**Criar:**
- `supabase/migrations/20261213100001_beneficios_retroativos_tabela.sql` — tabela, RLS, trigger
- `supabase/migrations/20261213100002_fn_beneficios_custo_mensal_com_retros.sql` — CTE retros + 3 colunas
- `supabase/migrations/20261213100003_aplicar_e_ressincronizar_com_retros.sql` — consumers + reversão rescisão
- `lib/actions/beneficios/retroativos.ts` — server actions
- `app/(app)/rh/beneficios/_components/tab-retroativos.tsx` — lista + filtros
- `app/(app)/rh/beneficios/_components/modal-lancar-retroativo.tsx` — modal lançar/editar
- `app/(app)/rh/beneficios/colaborador/[id]/_components/tab-retroativos-colab.tsx` — seção no colab

**Modificar:**
- `lib/types.ts` — `BeneficioRetroativo`, `BeneficioRetroativoRow`, atualizar `BeneficioCustoMensalLinha` com 3 campos novos
- `lib/queries/beneficios.ts` — `listarRetroativos`, `listarRetroativosDoColaborador`, `contarRetroativosPendentes`, `listarCompetenciasComLinhaPjEditavel`, `obterBreakdownDescontoBeneficios`; atualizar `custoMensalDoColaborador` pra tipo novo
- `app/(app)/rh/beneficios/page.tsx` — tipo `Tab` ganha `"retroativos"`; carrega lista e contadores
- `app/(app)/rh/beneficios/_components/nav-beneficios.tsx` — entrada "Retroativos" depois de "Fechamentos"
- `app/(app)/rh/beneficios/colaborador/[id]/page.tsx` — nova aba na `TabsNav`
- `app/(app)/rh/beneficios/colaborador/[id]/_components/tabs-nav.tsx` — adiciona aba `"retroativos"`
- `app/(app)/rh/folhas/[competencia]/editar-linha-folha-drawer.tsx` — breakdown do desconto_beneficios

---

## Task 1: Tabela, RLS, trigger e tipos base

**Files:**
- Create: `supabase/migrations/20261213100001_beneficios_retroativos_tabela.sql`
- Modify: `lib/types.ts`

**Interfaces:**
- Produces:
  - Tabela `beneficio_retroativos` com colunas listadas no design §7.1 (não repetir aqui).
  - Função `fn_retroativo_bloqueia_edit_se_folha_consolidada()` + trigger `trg_retroativo_bloqueia_edit_se_folha_consolidada` em `beneficio_retroativos BEFORE UPDATE OR DELETE`.
  - TS: `BeneficioRetroativo` (campos brutos da tabela) e `BeneficioRetroativoRow` (com joins resolvidos: `colaborador_nome`, `tipo_contratacao`, `beneficio_nome`, `operadora`, `created_by_nome`, `status: 'pendente' | 'cobrado'`).

- [ ] **Step 1: Escrever a migration**

Cabeçalho comentando o porquê (vazio de rastreabilidade pra retroativos de operadora), o modelo (entidade própria), RLS espelhando `folhas_pagamento_ajustes` e aditividade. Corpo:

- `create table public.beneficio_retroativos` com os campos, checks e constraint `retroativo_origem_antes_cobranca` do design §7.1.
- 4 `create index` do design §7.1.
- `comment on column` em `competencia_origem_*`, `competencia_cobranca_*`, `cobrado_em_folha_id`, `motivo`.
- `alter table ... enable row level security`.
- 4 `create policy` (select/insert/update/delete) com predicate `is_tenant_admin(tenant_id) OR is_tenant_rh(tenant_id) OR is_tenant_financeiro(tenant_id)`.
- `grant select, insert, update, delete on public.beneficio_retroativos to authenticated`.
- `create or replace function public.fn_retroativo_bloqueia_edit_se_folha_consolidada()` conforme design §7.3 — permite rascunho OU pendente_correcao, bloqueia o resto com `raise exception 'retroativo_imutavel_folha_% ...'`.
- `create trigger trg_retroativo_bloqueia_edit_se_folha_consolidada BEFORE UPDATE OR DELETE ON public.beneficio_retroativos FOR EACH ROW EXECUTE FUNCTION fn_retroativo_bloqueia_edit_se_folha_consolidada()`.

- [ ] **Step 2: Aplicar a migration no banco via MCP**

Rodar `mcp__supabase-write__apply_migration` com o arquivo criado.

- [ ] **Step 3: Verificar schema no banco via MCP**

Rodar via `mcp__supabase-write__execute_sql`:

```sql
select column_name, data_type, is_nullable
  from information_schema.columns
 where table_schema='public' and table_name='beneficio_retroativos'
 order by ordinal_position;

select policyname, cmd from pg_policies
 where schemaname='public' and tablename='beneficio_retroativos';

select has_table_privilege('authenticated','public.beneficio_retroativos','select,insert,update,delete');

select tgname from pg_trigger where tgrelid = 'public.beneficio_retroativos'::regclass;
```

Esperado: 15 colunas, 4 policies (admin+rh+financeiro em cada), privilégio t, 1 trigger.

- [ ] **Step 4: Adicionar tipos em `lib/types.ts`**

Adicionar (depois do bloco de tipos de benefícios):

```ts
export interface BeneficioRetroativo {
  id: string;
  tenant_id: string;
  colaborador_id: string;
  colaborador_beneficio_id: string;
  competencia_origem_ano: number;
  competencia_origem_mes: number;
  competencia_cobranca_ano: number;
  competencia_cobranca_mes: number;
  valor: number;
  motivo: string;
  cobrado_em_folha_id: string | null;
  created_at: string;
  created_by: string | null;
  updated_at: string | null;
  updated_by: string | null;
}

export type BeneficioRetroativoStatus = "pendente" | "cobrado";

export interface BeneficioRetroativoRow extends BeneficioRetroativo {
  colaborador_nome: string;
  tipo_contratacao: TipoContratacao;
  beneficio_nome: string;
  operadora: string;
  status: BeneficioRetroativoStatus;
  created_by_nome: string | null;
}
```

- [ ] **Step 5: Rodar `npx tsc --noEmit`**

Esperado: sem erros novos.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/20261213100001_beneficios_retroativos_tabela.sql lib/types.ts
git commit -m "feat(rh/beneficios): tabela beneficio_retroativos + trigger + tipos"
```

---

## Task 2: `fn_beneficios_custo_mensal` devolve 3 colunas (mensalidade/retro/total)

**Files:**
- Create: `supabase/migrations/20261213100002_fn_beneficios_custo_mensal_com_retros.sql`
- Modify: `lib/queries/beneficios.ts` (atualizar `custoMensalDoColaborador`), `lib/types.ts` (atualizar `BeneficioCustoMensalLinha`)

**Interfaces:**
- Consumes: tabela `beneficio_retroativos` (Task 1).
- Produces:
  - `fn_beneficios_custo_mensal(p_ano, p_mes, p_colaborador_id)` com colunas adicionais no retorno:
    - `valor_colaborador_folha_pj_mensalidade numeric` — valor antigo de `valor_colaborador_folha_pj`.
    - `valor_colaborador_folha_pj_retro numeric` — soma de retros pendentes.
    - `valor_colaborador_folha_pj_total numeric` — soma das duas.
  - A coluna antiga `valor_colaborador_folha_pj` é mantida (= mensalidade) por compat.
  - TS: `BeneficioCustoMensalLinha` ganha os 3 campos novos.

- [ ] **Step 1: Escrever a migration**

Cabeçalho comenta: por que 3 colunas (preservar snapshot limpo), por que CTE de retros ignora `data_fim` do vínculo, filtro split-aware (`pj` em algum eixo).

Corpo: `create or replace function public.fn_beneficios_custo_mensal(p_ano int, p_mes int, p_colaborador_id uuid) returns table (...)` reescrevendo o retorno com as 3 colunas novas + preserva `valor_colaborador_folha_pj` como alias de `_mensalidade`. Adiciona CTE `retros_pendentes` conforme design §7.2:

```sql
retros_pendentes as (
  select r.colaborador_beneficio_id as vinculo_id,
         sum(r.valor) as valor_retro
    from public.beneficio_retroativos r
    join public.colaborador_beneficio cb on cb.id = r.colaborador_beneficio_id
   where r.colaborador_id = p_colaborador_id
     and r.competencia_cobranca_ano = p_ano
     and r.competencia_cobranca_mes = p_mes
     and r.cobrado_em_folha_id is null
     and (cb.desconto_titular_em = 'pj' or cb.desconto_deps_em = 'pj')
   group by r.colaborador_beneficio_id
)
```

No SELECT final, LEFT JOIN em `retros_pendentes rp ON rp.vinculo_id = <id do vinculo nessa linha>` e `coalesce(rp.valor_retro, 0)` nas colunas `_retro` + `_total`.

`grant execute on function public.fn_beneficios_custo_mensal(int, int, uuid) to authenticated`.

- [ ] **Step 2: Aplicar a migration via MCP**

- [ ] **Step 3: Verificação funcional via MCP — sem retro**

Rodar no sandbox:

```sql
select vinculo_id, valor_colaborador_folha_pj, valor_colaborador_folha_pj_mensalidade,
       valor_colaborador_folha_pj_retro, valor_colaborador_folha_pj_total
  from public.fn_beneficios_custo_mensal(2026, 12, '<colab_id_com_beneficio>');
```

Esperado: `_retro = 0`, `_total = _mensalidade = valor_colaborador_folha_pj` em todas as linhas.

- [ ] **Step 4: Verificação funcional via MCP — com retro pendente**

Inserir 1 retro na sandbox (`insert into beneficio_retroativos (...) values (...)` respeitando RLS: fazer como admin+rh), chamar a fn de novo, confirmar `_retro > 0` e `_total = _mensalidade + _retro`.

- [ ] **Step 5: Verificação funcional via MCP — vínculo 100% CLT**

Inserir retro em um vínculo com `desconto_titular_em='clt' AND desconto_deps_em='clt'`, chamar fn, confirmar `_retro = 0` (filtrado pela CTE).

- [ ] **Step 6: Verificação funcional via MCP — vínculo encerrado antes da cobrança**

Inserir retro ref. mês anterior em um vínculo com `data_fim < primeiro_dia_cobranca`. CTE não filtra por vigência, então `_retro` deve refletir o valor. Confirmar.

- [ ] **Step 7: Limpar retros de teste do sandbox**

`delete from beneficio_retroativos where motivo like 'TESTE%'`.

- [ ] **Step 8: Atualizar `BeneficioCustoMensalLinha` em `lib/types.ts`**

Adicionar os 3 campos numéricos novos ao tipo existente, preservando os antigos.

- [ ] **Step 9: Atualizar `custoMensalDoColaborador` em `lib/queries/beneficios.ts`**

Nada estrutural — a RPC já é chamada; o cast `data as BeneficioCustoMensalLinha[]` passa a ter os 3 campos novos automaticamente. Confirmar que nenhum caller depende da assinatura antiga quebrar.

- [ ] **Step 10: `npx tsc --noEmit`**

- [ ] **Step 11: Commit**

```bash
git add supabase/migrations/20261213100002_fn_beneficios_custo_mensal_com_retros.sql lib/types.ts lib/queries/beneficios.ts
git commit -m "feat(rh/beneficios): fn_beneficios_custo_mensal devolve mensalidade+retro+total"
```

---

## Task 3: Consumers (`aplicar_fechamento_beneficios`, `ressincronizar_salarios_pj`) marcam `cobrado_em_folha_id` + reversão por rescisão

**Files:**
- Create: `supabase/migrations/20261213100003_aplicar_e_ressincronizar_com_retros.sql`

**Interfaces:**
- Consumes: fn novo da Task 2, tabela da Task 1.
- Produces: as 2 RPCs recalculam `desconto_beneficios` como `_mensalidade + _retro + retros_ja_marcados_nessa_linha`, marcam `cobrado_em_folha_id` nos novos, desmarcam quando linha é cancelada por rescisão.

- [ ] **Step 1: Escrever a migration — `aplicar_fechamento_beneficios`**

`create or replace function public.aplicar_fechamento_beneficios(...)` idêntico ao atual, mas:

- No loop que calcula o desconto por colaborador, soma `v_mensalidade + v_retro_pendente + v_retro_ja_marcado` (último via subquery em `beneficio_retroativos where cobrado_em_folha_id = v_folha_id`).
- Grava `desconto_beneficios = v_total` em `folhas_pagamento`.
- Grava `valor_colaborador_folha_pj = _mensalidade` (não `_total`) em `beneficio_fechamento_linha` — snapshot limpo.
- Depois do UPDATE em `folhas_pagamento`, roda:

```sql
update public.beneficio_retroativos
   set cobrado_em_folha_id = fp.id
  from public.folhas_pagamento fp
 where fp.competencia_ano = p_ano
   and fp.competencia_mes = p_mes
   and fp.tenant_id = p_tenant_id
   and fp.tipo = 'salario'
   and fp.origem = 'california'
   and fp.status = 'rascunho'
   and public.beneficio_retroativos.colaborador_id = fp.colaborador_id
   and public.beneficio_retroativos.competencia_cobranca_ano = p_ano
   and public.beneficio_retroativos.competencia_cobranca_mes = p_mes
   and public.beneficio_retroativos.cobrado_em_folha_id is null;
```

- [ ] **Step 2: Escrever na mesma migration — `ressincronizar_salarios_pj`**

`create or replace function public.ressincronizar_salarios_pj(...)` idêntico ao atual (migration `20261203990001` + `20261203995001`), mas:

- Trocar a soma de `fn_beneficios_custo_mensal.valor_colaborador_folha_pj` por `valor_colaborador_folha_pj_total` (fn já devolve com retro).
- Somar explicitamente os retros já marcados na linha corrente: `select coalesce(sum(valor), 0) from beneficio_retroativos where cobrado_em_folha_id = r.id` e adicionar ao total.
- No bloco Passo 0 (cancelamento por rescisão), antes do `update folhas_pagamento ... status='cancelada_rescisao'`, rodar:

```sql
update public.beneficio_retroativos
   set cobrado_em_folha_id = null
 where cobrado_em_folha_id = r.id;
```

- Depois do UPDATE que grava `salario_base` e `desconto_beneficios`, rodar o mesmo UPDATE de marcação usado em `aplicar_fechamento_beneficios` (filtrado por `r.id` da linha atual).

- [ ] **Step 3: Aplicar a migration via MCP**

- [ ] **Step 4: Verificação end-to-end — fluxo feliz na sandbox**

Escolher 1 colab PJ com linha de dez/26 em rascunho (ou gerar). Rodar via `execute_sql`:

```sql
insert into beneficio_retroativos (tenant_id, colaborador_id, colaborador_beneficio_id,
       competencia_origem_ano, competencia_origem_mes,
       competencia_cobranca_ano, competencia_cobranca_mes,
       valor, motivo)
values ('<sandbox_tenant>', '<colab>', '<vinculo>', 2026, 8, 2026, 12,
        142.30, 'TESTE: inclusão retroativa dep ago/26');

select ressincronizar_salarios_pj('<sandbox_tenant>', 2026, 12);

select salario_base, desconto_beneficios from folhas_pagamento
 where colaborador_id='<colab>' and competencia_ano=2026 and competencia_mes=12 and origem='california';

select cobrado_em_folha_id from beneficio_retroativos where motivo like 'TESTE%';
```

Esperado: `desconto_beneficios` subiu em 142.30; `cobrado_em_folha_id` aponta pra linha.

- [ ] **Step 5: Verificação idempotência — Review Focus §1**

Rodar `ressincronizar_salarios_pj` de novo. Confirmar:

- `salario_base` e `desconto_beneficios` permanecem iguais.
- `cobrado_em_folha_id` ainda aponta pra mesma linha.
- Retorno do JSON: `atualizadas=0`, `inalteradas=N`.

- [ ] **Step 6: Verificação reversão por rescisão — Review Focus §3**

Atualizar `colaboradores.data_encerramento` do colab de teste pra dentro da competência. Rodar `ressincronizar_salarios_pj` novamente. Confirmar:

- `folhas_pagamento.status = 'cancelada_rescisao'`.
- `beneficio_retroativos.cobrado_em_folha_id is null` pra retro de teste.

- [ ] **Step 7: Verificação trigger — Review Focus §5**

Lançar retro em colab com linha rascunho, aplicar via ressincronizar, mudar status da folha pra `enviada` direto no banco (simulando envio), tentar `update beneficio_retroativos set valor = 100 where motivo like 'TESTE%'`. Esperado: `ERROR: retroativo_imutavel_folha_enviada ...`.

- [ ] **Step 8: Limpar sandbox**

Reverter `data_encerramento` do colab, status da folha, deletar retros de teste.

- [ ] **Step 9: Commit**

```bash
git add supabase/migrations/20261213100003_aplicar_e_ressincronizar_com_retros.sql
git commit -m "feat(rh/beneficios): retroativos entram em desconto_beneficios via apply/ressincronizar"
```

---

## Task 4: Queries + server actions

**Files:**
- Modify: `lib/queries/beneficios.ts`
- Create: `lib/actions/beneficios/retroativos.ts`

**Interfaces:**
- Consumes: tabela + tipos da Task 1; fn da Task 2.
- Produces:
  - Queries: `listarRetroativos({tenantId, ano?, operadoraId?, colaboradorId?, status?}) → BeneficioRetroativoRow[]`, `listarRetroativosDoColaborador({tenantId, colaboradorId}) → BeneficioRetroativoRow[]`, `contarRetroativosPendentes({tenantId, ano, mes}) → number`, `listarCompetenciasComLinhaPjEditavel({tenantId, colaboradorId}) → Array<{ano: number, mes: number}>`, `obterBreakdownDescontoBeneficios({folhaPagamentoId}) → { mensalidade: number, retros: Array<{vinculo: string, beneficio: string, operadora: string, competencia_origem: {ano, mes}, valor: number}> }`.
  - Server actions: `lancarRetroativo(input) → {ok: true, id} | {ok: false, message}`, `editarRetroativo({id, ...}) → {ok: true} | {ok: false, message}`, `excluirRetroativo({id}) → {ok: true} | {ok: false, message}`.
  - Audit events: `beneficio.retroativo.lancado`, `.editado`, `.excluido` com metadata descrita no design §7.4.

- [ ] **Step 1: Implementar queries em `lib/queries/beneficios.ts`**

Cada query com JOIN pros campos derivados:
- `listarRetroativos`: join em `colaboradores`, `colaborador_beneficio`, `beneficios`, `profiles` (pro `created_by_nome`). Status derivado em TS: `cobrado_em_folha_id ? 'cobrado' : 'pendente'`. Filtros por `ano = competencia_cobranca_ano`, `operadoraId = beneficios.fornecedor_id` (ou `beneficios.operadora` se for mais simples), `colaboradorId`, `status`.
- `listarRetroativosDoColaborador`: igual acima, filtrado por `colaborador_id`, sem outros filtros.
- `contarRetroativosPendentes`: count simples com `competencia_cobranca_(ano,mes)` + `cobrado_em_folha_id is null` + `tenant_id`.
- `listarCompetenciasComLinhaPjEditavel`: `select distinct competencia_ano, competencia_mes from folhas_pagamento where colaborador_id = $1 and tenant_id = $2 and tipo='salario' and origem='california' and status in ('rascunho','pendente_correcao') order by ano, mes`.
- `obterBreakdownDescontoBeneficios`: lê a folha (pega `colaborador_id`, `competencia_ano`, `competencia_mes`), chama `fn_beneficios_custo_mensal` pra mensalidade agregada, lê `beneficio_retroativos` com `cobrado_em_folha_id = folhaPagamentoId` e join em beneficio/vinculo pra montar a lista de retros.

- [ ] **Step 2: Implementar `lancarRetroativo` em `lib/actions/beneficios/retroativos.ts`**

Validações conforme design §7.4:
- `requireSession()` + check role in ('administrador','rh','financeiro'), senão retorna `{ok:false, message:"Sem permissão..."}`.
- Query no vínculo: pertence ao colaborador + tenant ativo, e estava ativo na `competencia_origem` (data_inicio <= último dia da origem AND (data_fim is null OR data_fim >= primeiro dia da origem)).
- `competencia_origem <= competencia_cobranca` (ano*100+mes).
- Existe linha PJ do colab na `competencia_cobranca` com status in ('rascunho','pendente_correcao'); senão erro: "Não há folha PJ aberta pra MM/AAAA deste colaborador...".
- `valor > 0`, `motivo.trim().length > 0`.

INSERT em `beneficio_retroativos` com `created_by = user.id`. Loga audit `beneficio.retroativo.lancado` com metadata (`colaborador_id`, `vinculo_id`, `beneficio_nome`, `operadora`, `competencia_origem`, `competencia_cobranca`, `valor`).

Revalida: `/rh/beneficios?tab=retroativos`, `/rh/beneficios/colaborador/${colaborador_id}`, `/rh/folhas/${ano}-${pad(mes)}`.

Retorna `{ok: true, id}`.

- [ ] **Step 3: Implementar `editarRetroativo` em `lib/actions/beneficios/retroativos.ts`**

Campos opcionais: `valor`, `motivo`, `competenciaCobrancaAno`, `competenciaCobrancaMes`. Se mudar cobrança, re-valida que a nova competência tem folha aberta.

UPDATE em `beneficio_retroativos`. O trigger do banco bloqueia se a folha atual `cobrado_em_folha_id` está consolidada (status not in rascunho/pendente_correcao); server action **captura esse erro** e mapeia pra mensagem amigável: "Este retroativo já foi cobrado na folha de MM/AAAA que foi enviada. O Financeiro precisa reprovar a folha antes de editar.".

`updated_at = now()`, `updated_by = user.id`. Audit `beneficio.retroativo.editado` com antes/depois.

Revalida mesmas rotas.

- [ ] **Step 4: Implementar `excluirRetroativo` em `lib/actions/beneficios/retroativos.ts`**

DELETE. Trigger bloqueia se folha enviada (mesmo tratamento do editar).

Se o retro tinha `cobrado_em_folha_id` apontando pra uma linha que ainda está em rascunho/pendente_correcao: **após o DELETE**, chamar `ressincronizar_salarios_pj(tenant, ano, mes)` daquela cobrança. Isso recalcula `desconto_beneficios` sem o retro apagado. Comentar no código por quê (invariante `desconto_beneficios = mensalidade + Σ retros`).

Audit `beneficio.retroativo.excluido`. Revalida.

- [ ] **Step 5: Verificação — review focus §2 (vínculo encerrado entre origem e cobrança)**

Smoke test manual via MCP + server action mock: criar retro ref. ago/26 cobrança dez/26 em vínculo com `data_fim = out/26`. Confirmar que a server action aceita (vínculo ativo na origem, não na cobrança) e que a fn da Task 2 inclui na soma.

- [ ] **Step 6: `npx tsc --noEmit` + `npx next lint lib/actions/beneficios/retroativos.ts lib/queries/beneficios.ts`**

- [ ] **Step 7: Commit**

```bash
git add lib/queries/beneficios.ts lib/actions/beneficios/retroativos.ts
git commit -m "feat(rh/beneficios): server actions e queries de retroativos"
```

---

## Task 5: Aba "Retroativos" em `/rh/beneficios`

**Files:**
- Modify: `app/(app)/rh/beneficios/page.tsx`, `app/(app)/rh/beneficios/_components/nav-beneficios.tsx`
- Create: `app/(app)/rh/beneficios/_components/tab-retroativos.tsx`, `app/(app)/rh/beneficios/_components/modal-lancar-retroativo.tsx`

**Interfaces:**
- Consumes: queries e server actions da Task 4.
- Produces: UI pra listar, filtrar, lançar, editar e excluir retros.

- [ ] **Step 1: Atualizar `nav-beneficios.tsx`**

Adicionar entrada `"retroativos"` depois de `"fechamentos"`, label "Retroativos". Ícone: `ArrowUpFromLine` (lucide-react) ou similar.

- [ ] **Step 2: Atualizar `page.tsx`**

- Adicionar `"retroativos"` ao type `Tab` e à função `normalizarTab`.
- No `Promise.all`, adicionar query condicional pra retros quando `tab === 'retroativos'` (`listarRetroativos({ tenantId, ano })`) e `listarAnosComRetroativos` (se necessário; senão reusar `anosDisponiveis` dos fechamentos — mais simples: um `select distinct competencia_cobranca_ano`).
- Preservar `force-dynamic`.
- Renderizar `<TabRetroativos ... />` quando `tab === 'retroativos'`.

- [ ] **Step 3: Criar `tab-retroativos.tsx`**

Client component. Props: `retroativos: BeneficioRetroativoRow[]`, `ano: number`, `anosDisponiveis: number[]`, filtros opcionais atuais (operadora, colaborador, status).

Layout:
```tsx
<div className="space-y-4">
  <div className="flex items-center justify-between">
    <Filtros ano operadoras colaboradores status />
    <Button onClick={abrirModal}>Lançar retroativo</Button>
  </div>
  <div className="rounded-xl border bg-card shadow-soft overflow-x-auto">
    <table className="table-fixed w-full">
      <colgroup>{/* larguras calibradas pela maior string real */}</colgroup>
      <thead>
        <tr>
          <th>Colaborador</th>
          <th>Vínculo</th>
          <th>Ref. origem</th>
          <th>Cobrança</th>
          <th>Valor</th>
          <th>Status</th>
          <th>Lançado em</th>
        </tr>
      </thead>
      <tbody>{linhas.map(r => <LinhaClicavel ... />)}</tbody>
    </table>
  </div>
</div>
```

Linha clicável abre o modal (edição se editável, leitura se cobrado em folha enviada).

Empty state em pt-BR: "Nenhum retroativo lançado em {ano}. Use 'Lançar retroativo' para registrar uma cobrança retroativa de operadora."

- [ ] **Step 4: Criar `modal-lancar-retroativo.tsx`**

Client component. Dialog (shadcn). Props: `colaboradores: Array<{id,nome,tipo_contratacao}>`, `catalogoOperadoras?: ...`, `retroativoEdicao?: BeneficioRetroativoRow` (quando aberto pra edição).

Form usando React Hook Form + Zod schema local (`z.object({ colaboradorId, colaboradorBeneficioId, competenciaOrigem{Ano,Mes}, competenciaCobranca{Ano,Mes}, valor, motivo })`).

Campos na ordem do design §7.6:
1. **Colaborador** — Combobox com busca (padrão `BotaoAdicionarBeneficiario`).
2. **Vínculo** — Select que carrega `listarVinculosDoColaborador` ao mudar o colab (limita aos ativos ou que foram ativos na competência de origem).
3. **Competência de origem** — 2 Select (mes/ano).
4. **Competência de cobrança** — Select alimentado por `listarCompetenciasComLinhaPjEditavel(colab)`. Default: primeira. Empty state no Select: "Nenhuma folha PJ aberta pra este colaborador. Vá em /rh/folhas, gere/abra a folha da competência desejada, e volte.".
5. **Valor** — input numérico (R$).
6. **Motivo** — textarea, obrigatório.

**Preview na base do modal:** "Isso vai descontar R$ XX,XX na folha PJ de MM/AAAA do colaborador Fulano, em cima do vínculo Operadora · Plano." Se o vínculo for `titular=clt, deps=clt`, cor de aviso e mensagem: "Este vínculo tem desconto 100% na CLT. O retroativo **não** será cobrado automaticamente na folha PJ — encaminhe pra contabilidade." (bloqueia submit? Decisão: **não bloqueia** — a Kika pode querer registrar o histórico mesmo que não desconte; o `cobrado_em_folha_id` permanece NULL pra sempre.)

Submit chama `lancarRetroativo` ou `editarRetroativo`. Toast de sucesso/erro. Em sucesso, fecha modal e dá `router.refresh()`.

Em modo edição com retro já cobrado em folha enviada: campos todos readonly + botão "Fechar" só; alerta no topo "Este retroativo está imutável — folha de cobrança já foi enviada."

- [ ] **Step 5: `npx tsc --noEmit` + `npx next lint`**

- [ ] **Step 6: Smoke manual na sandbox**

Abrir `/rh/beneficios?tab=retroativos`, lançar retro de teste num colab PJ com folha aberta, confirmar que aparece na lista, editar, excluir. Depois rodar "Atualizar folha PJ" em `/rh/folhas/2026-12` e confirmar que o valor caiu em `desconto_beneficios` da linha.

- [ ] **Step 7: Commit**

```bash
git add app/\(app\)/rh/beneficios/page.tsx app/\(app\)/rh/beneficios/_components/nav-beneficios.tsx app/\(app\)/rh/beneficios/_components/tab-retroativos.tsx app/\(app\)/rh/beneficios/_components/modal-lancar-retroativo.tsx
git commit -m "feat(rh/beneficios): aba Retroativos com lista + modal lancar/editar"
```

---

## Task 6: Seção "Retroativos" na página do colaborador

**Files:**
- Modify: `app/(app)/rh/beneficios/colaborador/[id]/page.tsx`, `app/(app)/rh/beneficios/colaborador/[id]/_components/tabs-nav.tsx`
- Create: `app/(app)/rh/beneficios/colaborador/[id]/_components/tab-retroativos-colab.tsx`

**Interfaces:**
- Consumes: `listarRetroativosDoColaborador` da Task 4, `ModalLancarRetroativo` da Task 5.
- Produces: aba "Retroativos" dentro da página do colab, com lista focada + botão "Lançar retroativo" pré-preenchido com esse colaborador.

- [ ] **Step 1: Atualizar `tabs-nav.tsx`**

Adicionar `"retroativos"` ao tipo `AbaColaborador`, entrada na lista de abas. Label: "Retroativos".

- [ ] **Step 2: Atualizar `page.tsx`**

Adicionar `"retroativos"` ao `normalizarTab`, carregar `listarRetroativosDoColaborador` em paralelo quando a tab for ativa, renderizar `<TabRetroativosColab ... />`.

- [ ] **Step 3: Criar `tab-retroativos-colab.tsx`**

Componente server (ou client se precisar do modal). Lista cronológica (cobrança mais recente primeiro) dos retros desse colab, pendentes + cobrados. Mesmas colunas da aba global menos "Colaborador". Botão "Lançar retroativo" abre o `ModalLancarRetroativo` com `colaboradorId` pré-preenchido.

- [ ] **Step 4: `npx tsc --noEmit` + `npx next lint`**

- [ ] **Step 5: Smoke manual**

Abrir `/rh/beneficios/colaborador/<id>?tab=retroativos`, lançar retro pelo botão, confirmar que aparece na lista e também na aba global.

- [ ] **Step 6: Commit**

```bash
git add app/\(app\)/rh/beneficios/colaborador/\[id\]/page.tsx app/\(app\)/rh/beneficios/colaborador/\[id\]/_components/tabs-nav.tsx app/\(app\)/rh/beneficios/colaborador/\[id\]/_components/tab-retroativos-colab.tsx
git commit -m "feat(rh/beneficios): aba Retroativos na pagina do colaborador"
```

---

## Task 7: Breakdown de desconto_beneficios no drawer da folha PJ

**Files:**
- Modify: `app/(app)/rh/folhas/[competencia]/editar-linha-folha-drawer.tsx`

**Interfaces:**
- Consumes: `obterBreakdownDescontoBeneficios({folhaPagamentoId})` da Task 4.
- Produces: Tooltip na linha "Desconto de benefícios" do drawer mostrando mensalidade + retros com ref. origem.

- [ ] **Step 1: Carregar o breakdown**

No drawer, quando `linha.desconto_beneficios > 0`, chamar `obterBreakdownDescontoBeneficios({folhaPagamentoId: linha.id})` (useEffect + state, ou server component que já passa pré-carregado — avaliar o padrão existente do drawer).

- [ ] **Step 2: Renderizar tooltip/popover na linha de desconto de benefícios**

Substituir (ou adicionar ao lado de) o valor atual por um elemento com Tooltip (`@/components/ui/tooltip` padrão shadcn):

```
Desconto de benefícios: R$ 1.284,50 ⓘ
  Hover:
    Mensalidade:  R$ 1.142,20
    Retros:
      • Bradesco Dental · ref. ago/2026: R$ 142,30
```

Se não houver retros, tooltip só mostra "Mensalidade do mês".

- [ ] **Step 3: `npx tsc --noEmit` + `npx next lint`**

- [ ] **Step 4: Smoke manual**

Abrir uma linha PJ com retro aplicado (criada na Task 5 step 6), confirmar tooltip. Criar linha sem retro, confirmar tooltip simples.

- [ ] **Step 5: Commit**

```bash
git add app/\(app\)/rh/folhas/\[competencia\]/editar-linha-folha-drawer.tsx
git commit -m "feat(rh/folhas): drawer mostra breakdown de desconto_beneficios"
```

---

## Task 8: Atualizar docs do módulo

**Files:**
- Modify: `docs/modulos/rh/15-visao-integrada-do-fluxo.md`, `docs/modulos/rh/50-beneficios.md`, `docs/modulos/rh/54-beneficios-integracao-folha.md`

**Interfaces:** nenhuma de código.

- [ ] **Step 1: `15-visao-integrada-do-fluxo.md`**

Adicionar entrada no Changelog de design:

> 2026-12-13 — Retroativos de benefício: tabela `beneficio_retroativos` + aba `/rh/beneficios → Retroativos`. `fn_beneficios_custo_mensal` devolve 3 colunas (`_mensalidade`, `_retro`, `_total`); consumers (`aplicar_fechamento_beneficios`, `ressincronizar_salarios_pj`) marcam `cobrado_em_folha_id` ao aplicar e desmarcam ao cancelar por rescisão. Snapshot `beneficio_fechamento_linha` permanece só com mensalidade. Spec: `docs/superpowers/specs/2026-12-13-beneficios-retroativos-design.md`.

Adicionar linha no vocabulário canônico se fizer sentido ("Retroativo de benefício").

- [ ] **Step 2: `50-beneficios.md`**

Seção nova ou nota sobre o caminho pra discrepância fatura-vs-catálogo via retroativos.

- [ ] **Step 3: `54-beneficios-integracao-folha.md`**

Seção nova "Retroativos" descrevendo integração com `desconto_beneficios` e fluxo de marcação/reversão.

- [ ] **Step 4: Commit**

```bash
git add docs/modulos/rh/15-visao-integrada-do-fluxo.md docs/modulos/rh/50-beneficios.md docs/modulos/rh/54-beneficios-integracao-folha.md
git commit -m "docs(rh): documenta fluxo de retroativos de beneficio"
```

---

## Verificação final (depois da Task 8)

- [ ] `npx tsc --noEmit` limpo no repo inteiro.
- [ ] `npx next build` limpo.
- [ ] Teste end-to-end real na **sandbox**:
  1. Criar retro em colab PJ com vínculo split normal; confirmar desconto na folha + breakdown no drawer.
  2. Criar retro em colab 100% CLT; confirmar que fica pendente eterno (UI mostra, folha não desconta).
  3. Reprovar linha PJ depois de aplicar retro; editar retro; reaplicar; confirmar idempotência.
  4. Cancelar linha por rescisão; confirmar que retro volta a pendente.
  5. Tentar editar retro de folha enviada; confirmar erro amigável.
- [ ] Nenhum `git push` automático; commits locais em `main`.
