-- Benefícios: fn_beneficios_custo_mensal passa a devolver 3 colunas separadas
-- de desconto na folha PJ:
--   - valor_colaborador_folha_pj_mensalidade: só a mensalidade do mês (como antes)
--   - valor_colaborador_folha_pj_retro: soma de retros pendentes dessa competência
--   - valor_colaborador_folha_pj_total: mensalidade + retro
-- A coluna antiga `valor_colaborador_folha_pj` é preservada como alias de
-- `_mensalidade` para não quebrar consumers que ainda não migraram (Task 3
-- da spec atualiza aplicar_fechamento_beneficios e ressincronizar_salarios_pj
-- pra lerem `_total`).
--
-- CTE de retros é independente do filtro de vigência do vínculo — retro de
-- vínculo encerrado continua devido. Quando o vínculo NÃO está em
-- vinculos_ativos mas tem retro pendente, geramos linha "só-retro" via FULL
-- OUTER JOIN (mensalidade=0, retro=valor); campos derivados (beneficio_nome,
-- modo_custeio, eixos de desconto) vêm do JOIN em colaborador_beneficio +
-- beneficios. Campos calculados (idade, valor_integral, qtde_dependentes)
-- ficam NULL/0 pra linha só-retro — o cálculo da mensalidade pra vínculo
-- encerrado não faz sentido.
--
-- Filtro split-aware: só agrega retro na folha PJ se o vínculo tem
-- `desconto_titular_em='pj' OR desconto_deps_em='pj'`. Retro em vínculo 100%
-- CLT (`titular=clt, deps=clt`) fica pendente eterno — UI avisa no
-- lançamento; não cai em folha PJ do sistema.
--
-- Como o shape do RETURNS TABLE mudou (3 colunas adicionadas), precisamos
-- DROP + CREATE em vez de CREATE OR REPLACE. Não há dep rígida (plpgsql
-- resolve em runtime), então consumers continuam funcionando — a nova fn
-- preserva TODAS as colunas antigas.
--
-- 100% aditiva em semântica. Spec:
-- docs/superpowers/specs/2026-12-13-beneficios-retroativos-design.md

begin;

drop function public.fn_beneficios_custo_mensal(int, int, uuid);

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
  desconto_titular_em public.folha_desconto_lado,
  desconto_deps_em public.folha_desconto_lado,
  percentual_empresa_titular integer,
  idade_titular integer,
  valor_integral_titular numeric,
  valor_empresa_titular numeric,
  valor_colaborador_titular numeric,
  qtde_dependentes integer,
  valor_dependentes_total numeric,
  valor_desconto_folha_total numeric,
  valor_colaborador_folha_pj numeric,
  valor_desconto_padrao numeric,
  tem_override boolean,
  override_motivo text,
  -- NOVAS colunas (spec retroativos)
  valor_colaborador_folha_pj_mensalidade numeric,
  valor_colaborador_folha_pj_retro numeric,
  valor_colaborador_folha_pj_total numeric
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
      va.desconto_titular_em,
      va.desconto_deps_em,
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
      crt.desconto_titular_em,
      crt.desconto_deps_em,
      crt.percentual_empresa_titular,
      crt.idade_titular,
      crt.valor_integral_titular,
      coalesce(cd.qtde_dependentes, 0) as qtde_dependentes,
      coalesce(cd.valor_dependentes_total, 0) as valor_dependentes_total,
      crt.valor_empresa_titular_calculado,
      (crt.valor_integral_titular - crt.valor_empresa_titular_calculado) as parte_titular_colab,
      (crt.valor_integral_titular - crt.valor_empresa_titular_calculado)
        + coalesce(cd.valor_dependentes_total, 0) as valor_desconto_calculado,
      crt.valor_colaborador_override,
      crt.override_motivo
    from calc_rateio_titular crt
    left join calc_dependentes cd on cd.vinculo_id = crt.vinculo_id
  ),
  -- CTE nova: retros pendentes da competência (p_ano, p_mes) sendo cobrada.
  -- Ignora data_fim do vínculo (retro de vínculo encerrado continua devido).
  -- Filtra split: só vínculos com algum eixo 'pj' entram na folha PJ.
  retros_pendentes as (
    select
      r.colaborador_beneficio_id as vinculo_id,
      cb.beneficio_id,
      cb.desconto_titular_em,
      cb.desconto_deps_em,
      b.nome as beneficio_nome,
      b.tipo as beneficio_tipo,
      b.percentual_empresa_titular,
      cb.modo_custeio,
      sum(r.valor) as valor_retro
    from public.beneficio_retroativos r
    join public.colaborador_beneficio cb on cb.id = r.colaborador_beneficio_id
    join public.beneficios b on b.id = cb.beneficio_id
    where r.colaborador_id = p_colaborador_id
      and r.competencia_cobranca_ano = p_ano
      and r.competencia_cobranca_mes = p_mes
      and r.cobrado_em_folha_id is null
      and (cb.desconto_titular_em = 'pj' or cb.desconto_deps_em = 'pj')
    group by r.colaborador_beneficio_id, cb.beneficio_id, cb.desconto_titular_em,
             cb.desconto_deps_em, b.nome, b.tipo, b.percentual_empresa_titular,
             cb.modo_custeio
  )
  select
    coalesce(cs.vinculo_id, rp.vinculo_id) as vinculo_id,
    coalesce(cs.beneficio_id, rp.beneficio_id) as beneficio_id,
    coalesce(cs.beneficio_nome, rp.beneficio_nome) as beneficio_nome,
    coalesce(cs.beneficio_tipo, rp.beneficio_tipo) as beneficio_tipo,
    coalesce(cs.modo_custeio, rp.modo_custeio) as modo_custeio,
    coalesce(cs.desconto_titular_em, rp.desconto_titular_em) as desconto_titular_em,
    coalesce(cs.desconto_deps_em, rp.desconto_deps_em) as desconto_deps_em,
    coalesce(cs.percentual_empresa_titular, rp.percentual_empresa_titular) as percentual_empresa_titular,
    cs.idade_titular,
    coalesce(cs.valor_integral_titular, 0) as valor_integral_titular,
    case
      when cs.valor_colaborador_override is not null then
        greatest(
          (coalesce(cs.valor_integral_titular, 0) + coalesce(cs.valor_dependentes_total, 0) - cs.valor_colaborador_override)
          - coalesce(cs.valor_dependentes_total, 0),
          0
        )
      else coalesce(cs.valor_empresa_titular_calculado, 0)
    end as valor_empresa_titular,
    case
      when cs.valor_colaborador_override is not null then
        greatest(cs.valor_colaborador_override - coalesce(cs.valor_dependentes_total, 0), 0)
      else coalesce(cs.parte_titular_colab, 0)
    end as valor_colaborador_titular,
    coalesce(cs.qtde_dependentes, 0) as qtde_dependentes,
    coalesce(cs.valor_dependentes_total, 0) as valor_dependentes_total,
    coalesce(cs.valor_colaborador_override, cs.valor_desconto_calculado, 0) as valor_desconto_folha_total,
    -- valor_colaborador_folha_pj (COMPAT): só mensalidade; retros ficam em _retro/_total.
    case
      when cs.vinculo_id is null then 0::numeric
      when cs.valor_colaborador_override is not null then
        case
          when cs.desconto_titular_em = 'clt' and cs.desconto_deps_em = 'clt' then 0::numeric
          else cs.valor_colaborador_override
        end
      else
        (case when cs.desconto_titular_em = 'pj' then cs.parte_titular_colab else 0 end)
      + (case when cs.desconto_deps_em    = 'pj' then cs.valor_dependentes_total else 0 end)
    end as valor_colaborador_folha_pj,
    coalesce(cs.valor_desconto_calculado, 0) as valor_desconto_padrao,
    (cs.valor_colaborador_override is not null) as tem_override,
    cs.override_motivo,
    -- NOVAS: mensalidade = o mesmo cálculo de valor_colaborador_folha_pj (compat)
    case
      when cs.vinculo_id is null then 0::numeric
      when cs.valor_colaborador_override is not null then
        case
          when cs.desconto_titular_em = 'clt' and cs.desconto_deps_em = 'clt' then 0::numeric
          else cs.valor_colaborador_override
        end
      else
        (case when cs.desconto_titular_em = 'pj' then cs.parte_titular_colab else 0 end)
      + (case when cs.desconto_deps_em    = 'pj' then cs.valor_dependentes_total else 0 end)
    end as valor_colaborador_folha_pj_mensalidade,
    coalesce(rp.valor_retro, 0) as valor_colaborador_folha_pj_retro,
    (case
      when cs.vinculo_id is null then 0::numeric
      when cs.valor_colaborador_override is not null then
        case
          when cs.desconto_titular_em = 'clt' and cs.desconto_deps_em = 'clt' then 0::numeric
          else cs.valor_colaborador_override
        end
      else
        (case when cs.desconto_titular_em = 'pj' then cs.parte_titular_colab else 0 end)
      + (case when cs.desconto_deps_em    = 'pj' then cs.valor_dependentes_total else 0 end)
    end + coalesce(rp.valor_retro, 0)) as valor_colaborador_folha_pj_total
  from consolidado cs
  full outer join retros_pendentes rp on rp.vinculo_id = cs.vinculo_id;
end;
$$;

grant execute on function public.fn_beneficios_custo_mensal(int, int, uuid)
  to authenticated;

comment on function public.fn_beneficios_custo_mensal(int, int, uuid) is
  'Custo mensal de benefícios por vínculo na competência (p_ano, p_mes). Devolve mensalidade + retro + total de desconto na folha PJ. FULL OUTER JOIN com retros_pendentes permite retro em vínculo encerrado aparecer como linha só-retro. Spec: docs/superpowers/specs/2026-12-13-beneficios-retroativos-design.md';

commit;
