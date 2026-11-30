-- Regime de desconto POR VINCULO (colaborador x beneficio), nao mais so por
-- colaborador. Casos reais:
--   - Matthias (hibrido): Bradesco Dental -> clt (contabilidade desconta);
--                          SulAmerica Especial -> split (deps na PJ, titular
--                          na CLT). O mesmo colaborador tem regime diferente
--                          por beneficio.
--   - Hibridos "normais" no SulAmerica: tudo clt (contabilidade manda
--                          liquido ja descontado).
--   - PJ/MEI/Socio: sempre pj.
--
-- A coluna colaboradores.beneficios_descontam_em (ja existente) vira o
-- *default* pra novos vinculos (trigger). O que vale no calculo e aplicacao
-- e a coluna do VINCULO: cb.regime_desconto.
--
-- Mudancas:
--   1. Coluna colaborador_beneficio.regime_desconto (enum existente).
--   2. Backfill por regra: PJ/socio/estagio/mei -> pj; CLT -> clt;
--      hibrido Bradesco Dental -> clt (regra do RH); hibrido SulAmerica
--      herda de colaboradores.beneficios_descontam_em.
--   3. Trigger de default no INSERT de colaborador_beneficio: copia de
--      colaboradores.beneficios_descontam_em quando NULL.
--   4. fn_beneficios_custo_mensal: expor valor_colaborador_folha_pj
--      calculado pelo regime_desconto do VINCULO (com override).
--   5. fn_beneficios_calcular_fechamento: usar cb.regime_desconto em vez
--      de c.beneficios_descontam_em.
--   6. aplicar_fechamento_beneficios: nao muda (ja usa
--      valor_colaborador_folha_pj do snapshot).
--
-- 100% aditiva: a coluna em colaboradores fica como "padrao" e nao e
-- removida. Snapshots historicos nao sao tocados.

begin;

-- =============================================================================
-- 1. Coluna regime_desconto no vinculo
-- =============================================================================

alter table public.colaborador_beneficio
  add column regime_desconto public.beneficios_descontam_em;

comment on column public.colaborador_beneficio.regime_desconto is
  'Onde o desconto do colaborador DESTE beneficio e aplicado. pj=folha PJ do sistema; clt=contabilidade externa (sistema nao desconta); split_titular_clt_deps_pj=titular pela contabilidade, dependentes na folha PJ. Default herdado de colaboradores.beneficios_descontam_em quando NULL (trigger).';

-- =============================================================================
-- 2. Backfill
-- =============================================================================

-- PJ / MEI / Socio / Estagio: pj
update public.colaborador_beneficio cb
   set regime_desconto = 'pj'
  from public.colaboradores c
 where cb.colaborador_id = c.id
   and c.tipo_contratacao in ('pj','mei','socio','estagio')
   and cb.regime_desconto is null;

-- CLT puro: clt
update public.colaborador_beneficio cb
   set regime_desconto = 'clt'
  from public.colaboradores c
 where cb.colaborador_id = c.id
   and c.tipo_contratacao = 'clt'
   and cb.regime_desconto is null;

-- Hibrido Bradesco Dental: sempre clt (regra do RH informada 2026-11-30)
update public.colaborador_beneficio cb
   set regime_desconto = 'clt'
  from public.colaboradores c, public.beneficios b
 where cb.colaborador_id = c.id
   and b.id = cb.beneficio_id
   and c.tipo_contratacao = 'clt_recibo'
   and b.nome = 'Bradesco Dental'
   and cb.regime_desconto is null;

-- Hibrido SulAmerica: herda do colaborador (clt pra maioria,
-- split_titular_clt_deps_pj pros 2 colaboradores com familia grande).
update public.colaborador_beneficio cb
   set regime_desconto = c.beneficios_descontam_em
  from public.colaboradores c, public.beneficios b
 where cb.colaborador_id = c.id
   and b.id = cb.beneficio_id
   and c.tipo_contratacao = 'clt_recibo'
   and b.nome like 'SulAmerica%'
   and cb.regime_desconto is null;

-- Sanity: nenhum vinculo deve ficar sem regime depois do backfill.
-- Falha a migration se alguem escapar.
do $$
declare
  v_faltam int;
begin
  select count(*) into v_faltam
  from public.colaborador_beneficio
  where regime_desconto is null;

  if v_faltam > 0 then
    raise exception 'backfill nao cobriu % vinculos — revisar regras', v_faltam;
  end if;
end$$;

alter table public.colaborador_beneficio
  alter column regime_desconto set not null,
  alter column regime_desconto set default 'pj';

-- =============================================================================
-- 3. Trigger de default no INSERT: copia do colaborador quando NULL.
--    No app, criar() sempre vai mandar null (comportamento default) ou o
--    valor escolhido.
-- =============================================================================

create or replace function public.fn_cb_regime_desconto_default()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.regime_desconto is null then
    select c.beneficios_descontam_em into new.regime_desconto
      from public.colaboradores c where c.id = new.colaborador_id;
    if new.regime_desconto is null then
      new.regime_desconto := 'pj';
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_cb_regime_desconto_default
  before insert on public.colaborador_beneficio
  for each row execute function public.fn_cb_regime_desconto_default();

-- =============================================================================
-- 4. fn_beneficios_custo_mensal: expor valor_colaborador_folha_pj e
--    regime_desconto. Usa cb.regime_desconto pra decidir.
-- =============================================================================

drop function if exists public.fn_beneficios_custo_mensal(int, int, uuid);

create or replace function public.fn_beneficios_custo_mensal(
  p_ano int,
  p_mes int,
  p_colaborador_id uuid
)
returns table (
  vinculo_id uuid,
  beneficio_id uuid,
  beneficio_nome text,
  beneficio_tipo public.beneficio_tipo,
  modo_custeio public.beneficio_modo_custeio,
  regime_desconto public.beneficios_descontam_em,
  percentual_empresa_titular int,
  idade_titular int,
  valor_integral_titular numeric,
  valor_empresa_titular numeric,
  valor_colaborador_titular numeric,
  qtde_dependentes int,
  valor_dependentes_total numeric,
  valor_desconto_folha_total numeric,
  valor_colaborador_folha_pj numeric,
  valor_desconto_padrao numeric,
  tem_override boolean,
  override_motivo text
)
language plpgsql
stable
security invoker
set search_path to 'public'
as $$
declare
  v_data_competencia date;
begin
  v_data_competencia := make_date(p_ano, p_mes, 1);

  return query
  with vinculos_ativos as (
    select cb.*
      from public.colaborador_beneficio cb
     where cb.colaborador_id = p_colaborador_id
       and cb.data_inicio <= (v_data_competencia + interval '1 month' - interval '1 day')::date
       and (cb.data_fim is null or cb.data_fim >= v_data_competencia)
  ),
  calc_titular as (
    select
      va.id as vinculo_id,
      va.beneficio_id,
      va.modo_custeio,
      va.regime_desconto,
      va.valor_colaborador_override,
      va.override_motivo,
      b.nome as beneficio_nome,
      b.tipo as beneficio_tipo,
      b.modelo_preco,
      b.valor_flat,
      b.percentual_empresa_titular,
      b.iof_percentual,
      b.beneficio_base_id,
      extract(year from age(v_data_competencia, c.data_nascimento))::int as idade_titular,
      case
        when b.modelo_preco = 'flat' then
          round(b.valor_flat * (1 + b.iof_percentual), 2)
        else (
          select round(bfp.valor * (1 + b.iof_percentual), 2)
            from public.beneficio_faixas_preco bfp
           where bfp.beneficio_id = b.id
             and extract(year from age(v_data_competencia, c.data_nascimento))::int >= bfp.idade_min
             and (bfp.idade_max is null
                  or extract(year from age(v_data_competencia, c.data_nascimento))::int <= bfp.idade_max)
           limit 1
        )
      end as valor_integral_titular
    from vinculos_ativos va
    join public.beneficios b on b.id = va.beneficio_id
    join public.colaboradores c on c.id = p_colaborador_id
  ),
  calc_rateio_titular as (
    select
      ct.*,
      case
        when ct.modo_custeio = 'rateado' then
          round(ct.valor_integral_titular * ct.percentual_empresa_titular / 100.0, 2)
        when ct.modo_custeio = 'integral_empresa' then
          ct.valor_integral_titular
        when ct.modo_custeio = 'integral_empresa_com_upgrade' then
          coalesce((
            select round(bfp.valor * (1 + ct.iof_percentual), 2)
              from public.beneficio_faixas_preco bfp
             where bfp.beneficio_id = ct.beneficio_base_id
               and ct.idade_titular >= bfp.idade_min
               and (bfp.idade_max is null or ct.idade_titular <= bfp.idade_max)
             limit 1
          ), 0)
      end as valor_empresa_titular_calculado
    from calc_titular ct
  ),
  calc_dependentes as (
    select
      va.id as vinculo_id,
      count(d.id)::int as qtde_dependentes,
      coalesce(sum(
        case
          when d.id is null then 0
          when b.modelo_preco = 'flat' then
            round(b.valor_flat * (1 + b.iof_percentual), 2)
          else (
            select round(bfp.valor * (1 + b.iof_percentual), 2)
              from public.beneficio_faixas_preco bfp
             where bfp.beneficio_id = b.id
               and extract(year from age(v_data_competencia, d.data_nascimento))::int >= bfp.idade_min
               and (bfp.idade_max is null
                    or extract(year from age(v_data_competencia, d.data_nascimento))::int <= bfp.idade_max)
             limit 1
          )
        end
      ), 0) as valor_dependentes_total
    from vinculos_ativos va
    join public.beneficios b on b.id = va.beneficio_id
    left join public.colaborador_beneficio_dependente cbd
      on cbd.colaborador_beneficio_id = va.id
      and cbd.data_inicio <= (v_data_competencia + interval '1 month' - interval '1 day')::date
      and (cbd.data_fim is null or cbd.data_fim >= v_data_competencia)
    left join public.dependentes d on d.id = cbd.dependente_id and d.ativo
    group by va.id
  ),
  consolidado as (
    select
      crt.vinculo_id,
      crt.beneficio_id,
      crt.beneficio_nome,
      crt.beneficio_tipo,
      crt.modo_custeio,
      crt.regime_desconto,
      crt.percentual_empresa_titular,
      crt.idade_titular,
      crt.valor_integral_titular,
      coalesce(cd.qtde_dependentes, 0) as qtde_dependentes,
      coalesce(cd.valor_dependentes_total, 0) as valor_dependentes_total,
      crt.valor_empresa_titular_calculado,
      (crt.valor_integral_titular - crt.valor_empresa_titular_calculado)
        + coalesce(cd.valor_dependentes_total, 0) as valor_desconto_calculado,
      crt.valor_colaborador_override,
      crt.override_motivo
    from calc_rateio_titular crt
    left join calc_dependentes cd on cd.vinculo_id = crt.vinculo_id
  )
  select
    cs.vinculo_id,
    cs.beneficio_id,
    cs.beneficio_nome,
    cs.beneficio_tipo,
    cs.modo_custeio,
    cs.regime_desconto,
    cs.percentual_empresa_titular,
    cs.idade_titular,
    cs.valor_integral_titular,
    case
      when cs.valor_colaborador_override is not null then
        greatest(
          (cs.valor_integral_titular + cs.valor_dependentes_total - cs.valor_colaborador_override)
          - cs.valor_dependentes_total,
          0
        )
      else cs.valor_empresa_titular_calculado
    end as valor_empresa_titular,
    case
      when cs.valor_colaborador_override is not null then
        greatest(cs.valor_colaborador_override - cs.valor_dependentes_total, 0)
      else (cs.valor_integral_titular - cs.valor_empresa_titular_calculado)
    end as valor_colaborador_titular,
    cs.qtde_dependentes,
    cs.valor_dependentes_total,
    -- Valor CONCEITUAL do que o colaborador paga (independente de onde desce).
    -- Usado pelo DRE e pelos cards do colaborador.
    coalesce(cs.valor_colaborador_override, cs.valor_desconto_calculado) as valor_desconto_folha_total,
    -- Valor que desce de fato na folha PJ, aplicando regime_desconto do vinculo.
    case cs.regime_desconto
      when 'clt' then 0::numeric
      when 'pj' then
        coalesce(cs.valor_colaborador_override, cs.valor_desconto_calculado)
      when 'split_titular_clt_deps_pj' then
        -- Com override: assume override = o que desce no PJ (deps).
        -- Sem override: deps apenas (titular fica fora pela contabilidade).
        coalesce(cs.valor_colaborador_override, cs.valor_dependentes_total)
    end as valor_colaborador_folha_pj,
    cs.valor_desconto_calculado as valor_desconto_padrao,
    (cs.valor_colaborador_override is not null) as tem_override,
    cs.override_motivo
  from consolidado cs;
end;
$$;

grant execute on function public.fn_beneficios_custo_mensal(int, int, uuid)
  to authenticated;

-- =============================================================================
-- 5. fn_beneficios_calcular_fechamento: passa a usar cb.regime_desconto em
--    vez de c.beneficios_descontam_em. Mesmo retorno de antes.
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
begin
  for r_colab in
    select distinct c.id as col_id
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
        fn.valor_colaborador_folha_pj as folha_pj,
        fn.qtde_dependentes,
        b.operadora as b_operadora
      from public.fn_beneficios_custo_mensal(p_ano, p_mes, r_colab.col_id) fn
      join public.beneficios b on b.id = fn.beneficio_id
    loop
      colaborador_beneficio_id := r_fn.vinculo_id;
      colaborador_id := r_colab.col_id;
      beneficio_id := r_fn.b_id;
      beneficio_nome := r_fn.beneficio_nome;
      beneficio_operadora := r_fn.b_operadora;
      beneficio_tipo := r_fn.b_tipo;
      modo_custeio := r_fn.b_modo;
      valor_titular := r_fn.valor_integral_titular;
      valor_dependentes_total := r_fn.deps_total;
      valor_integral := r_fn.valor_integral_titular + r_fn.deps_total;
      valor_empresa := r_fn.valor_empresa_titular;
      valor_colaborador := r_fn.valor_desconto_folha_total;
      valor_colaborador_folha_pj := r_fn.folha_pj;
      qtd_dependentes_na_competencia := r_fn.qtde_dependentes;
      return next;
    end loop;
  end loop;
end;
$$;

grant execute on function public.fn_beneficios_calcular_fechamento(uuid, integer, integer)
  to authenticated;

commit;
