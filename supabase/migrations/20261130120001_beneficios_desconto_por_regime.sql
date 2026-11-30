-- Migration: regime de desconto de beneficios por colaborador
--
-- Problema: hoje `aplicar_fechamento_beneficios` desconta `valor_colaborador`
-- cheio de toda linha PJ (`origem='california'`). Isso infla o liquido Recibo
-- dos hibridos (`tipo_contratacao='clt_recibo'`) porque a contabilidade ja
-- desconta beneficios no arquivo CLT; o colaborador paga duas vezes no
-- sistema. Exemplo real em 2026-11: um colaborador hibrido apareceu com
-- "Desc. -R$ 331,80" na linha Recibo que nao devia existir.
--
-- Decisao (spec 2026-11-30): a regra de "onde desconta" nasce no colaborador
-- (uniforme pros beneficios dele). Enum de 3 valores:
--   - 'pj': desconta valor_colaborador cheio na linha PJ (comportamento
--     atual; cobre pj/mei/socio/estagio).
--   - 'clt': nao desconta nada na linha PJ (contabilidade ja fez no CLT;
--     cobre clt puro e todos os clt_recibo).
--   - 'split_titular_clt_deps_pj': desconta so a parte dos dependentes na
--     linha PJ (caso unico validado; titular desconta CLT).
--
-- Mudancas desta migration (aditivas):
--   1. Enum `beneficios_descontam_em`.
--   2. Coluna `colaboradores.beneficios_descontam_em` (nullable temporario,
--      viram NOT NULL depois do backfill).
--   3. Trigger `trg_colaboradores_beneficios_default` preenche a coluna no
--      INSERT quando NULL, inferindo de `tipo_contratacao`.
--   4. Backfill por tipo_contratacao + UPDATE explicito nos dois ids do
--      caso split (um por tenant).
--   5. Coluna `beneficio_fechamento_linha.valor_colaborador_folha_pj` guarda
--      o valor efetivo descontado na PJ (0 pra regime 'clt', proporcao dos
--      deps pra 'split'). Default 0 cobre snapshots historicos.
--   6. CREATE OR REPLACE `fn_beneficios_calcular_fechamento` passa a devolver
--      `valor_colaborador_folha_pj` calculado pela regra do colaborador.
--      `valor_colaborador` segue cheio (snapshot = fatura devida).
--   7. CREATE OR REPLACE `aplicar_fechamento_beneficios`: UPDATE usa
--      `sum(valor_colaborador_folha_pj)`; INSERT do snapshot salva
--      `valor_colaborador_folha_pj` junto. Snapshot grava `valor_colaborador`
--      cheio (inalterado) pra manter reconciliacao com fatura 1:1.
--
-- Ids de pessoa fisica usados na excecao (regra PII CLAUDE.md: sem nomes):
--   - ae4bee30-cd10-4f1d-a6cf-8f07ab09c1ff (California Sandbox)
--   - 95803b5e-cbdc-43ad-8d77-bce1cb04dc77 (Agencia California prod)
--
-- 100% aditiva: nenhuma coluna ou dado destruido.

begin;

-- =============================================================================
-- 1. Enum beneficios_descontam_em
-- =============================================================================

create type public.beneficios_descontam_em as enum (
  'pj',
  'clt',
  'split_titular_clt_deps_pj'
);

-- =============================================================================
-- 2. Coluna em colaboradores (nullable temporario, backfill depois)
-- =============================================================================

alter table public.colaboradores
  add column beneficios_descontam_em public.beneficios_descontam_em;

-- =============================================================================
-- 3. Trigger de default no INSERT (nao age no UPDATE: mudanca de regime
--    depois e decisao explicita do RH).
-- =============================================================================

create or replace function public.fn_colaboradores_beneficios_default()
returns trigger
language plpgsql
set search_path = public, pg_temp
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

-- =============================================================================
-- 4. Backfill
-- =============================================================================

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

alter table public.colaboradores
  alter column beneficios_descontam_em set not null;

-- =============================================================================
-- 5. Coluna no snapshot. Default 0 preenche snapshots historicos (ja
--    enviados, nao sao mais usados pelo UPDATE); linhas novas sempre
--    passam valor explicito via RPC.
-- =============================================================================

alter table public.beneficio_fechamento_linha
  add column valor_colaborador_folha_pj numeric(10, 2) not null default 0;

-- =============================================================================
-- 6. fn_beneficios_calcular_fechamento: adiciona valor_colaborador_folha_pj
--    no retorno, calculado a partir de beneficios_descontam_em do colab.
--    Precisa de DROP antes porque o TABLE do RETURNS ganhou coluna nova e
--    Postgres nao aceita CREATE OR REPLACE mudando o row type.
-- =============================================================================

drop function if exists public.fn_beneficios_calcular_fechamento(uuid, integer, integer);

create function public.fn_beneficios_calcular_fechamento(
  p_tenant_id uuid, p_ano integer, p_mes integer
)
returns table (
  colaborador_beneficio_id uuid,
  colaborador_id uuid,
  beneficio_id uuid,
  beneficio_nome text,
  beneficio_operadora text,
  beneficio_tipo public.beneficio_tipo,
  modo_custeio public.beneficio_modo_custeio,
  valor_titular numeric,
  valor_dependentes_total numeric,
  valor_integral numeric,
  valor_empresa numeric,
  valor_colaborador numeric,
  valor_colaborador_folha_pj numeric,
  qtd_dependentes_na_competencia integer
)
language plpgsql
stable
set search_path = public, pg_temp
as $$
declare
  r_colab record;
  r_fn record;
  v_integral numeric;
  v_colaborador numeric;
  v_deps_total numeric;
begin
  for r_colab in
    select distinct c.id as col_id, c.beneficios_descontam_em as regra
    from public.colaboradores c
    join public.colaborador_beneficio cb on cb.colaborador_id = c.id
    where c.tenant_id = p_tenant_id
      and cb.data_inicio <= (make_date(p_ano, p_mes, 1) + interval '1 month' - interval '1 day')::date
      and (cb.data_fim is null or cb.data_fim > make_date(p_ano, p_mes, 1))
  loop
    for r_fn in
      select
        fn.vinculo_id,
        fn.beneficio_id as b_id,
        fn.beneficio_nome,
        fn.beneficio_tipo as b_tipo,
        fn.modo_custeio as b_modo,
        fn.valor_integral_titular,
        fn.valor_empresa_titular,
        fn.valor_dependentes_total as deps_total,
        fn.valor_desconto_folha_total,
        fn.qtde_dependentes,
        b.operadora as b_operadora
      from public.fn_beneficios_custo_mensal(p_ano, p_mes, r_colab.col_id) fn
      join public.beneficios b on b.id = fn.beneficio_id
    loop
      v_integral := r_fn.valor_integral_titular + r_fn.deps_total;
      v_colaborador := r_fn.valor_desconto_folha_total;
      v_deps_total := r_fn.deps_total;

      colaborador_beneficio_id := r_fn.vinculo_id;
      colaborador_id := r_colab.col_id;
      beneficio_id := r_fn.b_id;
      beneficio_nome := r_fn.beneficio_nome;
      beneficio_operadora := r_fn.b_operadora;
      beneficio_tipo := r_fn.b_tipo;
      modo_custeio := r_fn.b_modo;
      valor_titular := r_fn.valor_integral_titular;
      valor_dependentes_total := v_deps_total;
      valor_integral := v_integral;
      valor_empresa := r_fn.valor_empresa_titular;
      valor_colaborador := v_colaborador;
      valor_colaborador_folha_pj := case r_colab.regra
        when 'pj'  then v_colaborador
        when 'clt' then 0
        when 'split_titular_clt_deps_pj' then
          case when v_integral > 0
               then round(v_colaborador * (v_deps_total / v_integral), 2)
               else 0
          end
      end;
      qtd_dependentes_na_competencia := r_fn.qtde_dependentes;
      return next;
    end loop;
  end loop;
end;
$$;

grant execute on function public.fn_beneficios_calcular_fechamento(uuid, integer, integer) to authenticated;

-- =============================================================================
-- 7. aplicar_fechamento_beneficios: UPDATE usa valor_colaborador_folha_pj;
--    INSERT grava a nova coluna no snapshot (valor_colaborador segue cheio).
-- =============================================================================

create or replace function public.aplicar_fechamento_beneficios(
  p_tenant_id uuid,
  p_ano int,
  p_mes int
)
returns table (
  fechamento_id uuid,
  qtd_vinculos int,
  total_empresa numeric,
  total_colaborador numeric,
  folha_linhas_afetadas int
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fechamento_id uuid;
  v_qtd_vinculos int;
  v_total_empresa numeric := 0;
  v_total_colaborador numeric := 0;
  v_folha_linhas_afetadas int := 0;
  r_bad record;
begin
  if not (public.is_tenant_admin(p_tenant_id) or public.is_tenant_rh(p_tenant_id)) then
    raise exception 'permissao_negada';
  end if;

  select nome into r_bad
  from public.beneficios
  where ativo = true
    and tenant_id = p_tenant_id
    and (fornecedor_id is null or empresa_id is null or dia_vencimento_fatura is null or regional_id is null)
  limit 1;
  if found then
    raise exception 'catalogo_incompleto: %', r_bad.nome;
  end if;

  if exists (
    select 1 from public.beneficio_fechamento_mensal
    where tenant_id = p_tenant_id and ano = p_ano and mes = p_mes
      and reaberto_em is null
  ) then
    raise exception 'competencia_ja_aplicada';
  end if;

  if not exists (
    select 1 from public.colaboradores c
    join public.colaborador_beneficio cb on cb.colaborador_id = c.id
    where c.tenant_id = p_tenant_id
      and cb.data_inicio <= (make_date(p_ano, p_mes, 1) + interval '1 month' - interval '1 day')::date
      and (cb.data_fim is null or cb.data_fim > make_date(p_ano, p_mes, 1))
  ) then
    raise exception 'nenhum_vinculo_ativo';
  end if;

  insert into public.beneficio_fechamento_mensal
    (tenant_id, ano, mes, fechado_em, fechado_por, reaberto_em, reaberto_por)
  values (p_tenant_id, p_ano, p_mes, now(), auth.uid(), null, null)
  returning id into v_fechamento_id;

  insert into public.beneficio_fechamento_linha (
    tenant_id, fechamento_id,
    colaborador_beneficio_id, colaborador_id, beneficio_id,
    beneficio_nome, beneficio_operadora, beneficio_tipo, modo_custeio,
    valor_titular, valor_dependentes_total, valor_integral, valor_empresa, valor_colaborador,
    valor_colaborador_folha_pj,
    qtd_dependentes_na_competencia
  )
  select
    p_tenant_id, v_fechamento_id,
    colaborador_beneficio_id, colaborador_id, beneficio_id,
    beneficio_nome, beneficio_operadora, beneficio_tipo, modo_custeio,
    valor_titular, valor_dependentes_total, valor_integral, valor_empresa, valor_colaborador,
    valor_colaborador_folha_pj,
    qtd_dependentes_na_competencia
  from public.fn_beneficios_calcular_fechamento(p_tenant_id, p_ano, p_mes);

  select count(*),
         coalesce(sum(l.valor_empresa), 0),
         coalesce(sum(l.valor_colaborador), 0)
    into v_qtd_vinculos, v_total_empresa, v_total_colaborador
    from public.beneficio_fechamento_linha l
   where l.fechamento_id = v_fechamento_id;

  -- UPDATE usa valor_colaborador_folha_pj (ja respeita regra do colaborador):
  -- - 'pj'   : soma cheia
  -- - 'clt'  : soma zero -> and d.desc_total > 0 filtra a linha fora
  -- - split  : soma so a parte proporcional dos deps
  -- Mantem filtros `tipo = 'salario'` e `origem = 'california'` do fluxo atual.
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
  get diagnostics v_folha_linhas_afetadas = row_count;

  return query select v_fechamento_id, v_qtd_vinculos, v_total_empresa,
                      v_total_colaborador, v_folha_linhas_afetadas;
end;
$$;

grant execute on function public.aplicar_fechamento_beneficios(uuid, int, int) to authenticated;

commit;
