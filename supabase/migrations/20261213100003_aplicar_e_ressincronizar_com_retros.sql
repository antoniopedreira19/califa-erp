-- Benefícios: aplicar_fechamento_beneficios e ressincronizar_salarios_pj
-- passam a considerar os retros pendentes da competência e marcar
-- beneficio_retroativos.cobrado_em_folha_id após aplicar.
--
-- Mudanças:
--
-- 1) aplicar_fechamento_beneficios: o UPDATE em folhas_pagamento que grava
--    desconto_beneficios passa a somar mensalidade (vindo do snapshot
--    beneficio_fechamento_linha, que já é só mensalidade por design) + soma
--    de retros pendentes do colab naquela competência. Depois do UPDATE,
--    marca os retros como cobrados (filtrando split-aware: só retros em
--    vínculos com algum eixo 'pj').
--    Snapshot beneficio_fechamento_linha permanece SÓ COM MENSALIDADE —
--    continua sendo a foto limpa do que a operadora cobra no mês.
--
-- 2) ressincronizar_salarios_pj:
--    - Lê `valor_colaborador_folha_pj_mensalidade` + `_retro` separadamente
--      da fn_beneficios_custo_mensal, e soma também os retros JÁ marcados
--      na linha atual (idempotência: segundo clique de "Atualizar folha PJ"
--      vê o retro marcado como cobrado e reaplica o mesmo valor).
--    - Antes do bloco de cancelamento por rescisão, desmarca
--      `cobrado_em_folha_id` dos retros que apontam pra linhas que vão
--      virar `cancelada_rescisao` — o retro volta a "pendente" e pode ser
--      casado com outra folha depois (ou ficar como pendente eterno pra
--      tratamento manual).
--    - Depois de atualizar cada linha, marca retros novos como cobrados
--      (filtrando split-aware, igual aplicar_fechamento_beneficios).
--
-- Reversão por rescisão: explícita e idempotente. Executada antes do
-- UPDATE que marca a folha como cancelada, numa CTE composta que identifica
-- as folhas alvo uma única vez.
--
-- Trigger trg_retroativo_bloqueia_edit_se_folha_consolidada: não dispara
-- aqui porque ambas as RPCs só mexem em `rascunho`, que o trigger permite.
--
-- CREATE OR REPLACE funciona pras duas (mesmo shape que antes).
-- 100% aditiva. Spec:
-- docs/superpowers/specs/2026-12-13-beneficios-retroativos-design.md

begin;

-- =============================================================================
-- 1) aplicar_fechamento_beneficios: soma retros pendentes + marca cobrado
-- =============================================================================
create or replace function public.aplicar_fechamento_beneficios(
  p_tenant_id uuid,
  p_ano integer,
  p_mes integer
)
returns table(
  fechamento_id uuid,
  qtd_vinculos integer,
  total_empresa numeric,
  total_colaborador numeric,
  folha_linhas_afetadas integer
)
language plpgsql
security definer
set search_path to 'public'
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

  -- Snapshot: só mensalidade (fn_beneficios_calcular_fechamento lê
  -- valor_colaborador_folha_pj da fn, que por COMPAT = mensalidade). O
  -- retro NÃO entra aqui — entra só no desconto_beneficios da folha.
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

  -- Zera resíduo em rascunhos antes de reaplicar (idempotência contra o bug
  -- do colab que mudou regime PJ→CLT — migration 20261203200001).
  update public.folhas_pagamento fp
     set desconto_beneficios = 0
   where fp.tenant_id = p_tenant_id
     and fp.competencia_ano = p_ano
     and fp.competencia_mes = p_mes
     and fp.tipo = 'salario'
     and fp.origem = 'california'
     and fp.status in ('rascunho', 'avaliacao')
     and fp.desconto_beneficios <> 0;

  -- UPDATE com mensalidade (do snapshot) + retro pendente (split-aware).
  -- A clausula de retros filtra vínculos com algum eixo 'pj'; retros 100%
  -- CLT ficam fora e seus cobrado_em_folha_id permanecem NULL.
  with desc_por_col as (
    select l.colaborador_id,
           sum(l.valor_colaborador_folha_pj) as desc_mensalidade
      from public.beneficio_fechamento_linha l
     where l.fechamento_id = v_fechamento_id
     group by l.colaborador_id
  ),
  retro_por_col as (
    select r.colaborador_id,
           sum(r.valor) as desc_retro
      from public.beneficio_retroativos r
      join public.colaborador_beneficio cb on cb.id = r.colaborador_beneficio_id
     where r.competencia_cobranca_ano = p_ano
       and r.competencia_cobranca_mes = p_mes
       and r.cobrado_em_folha_id is null
       and (cb.desconto_titular_em = 'pj' or cb.desconto_deps_em = 'pj')
       and exists (
         select 1 from public.colaboradores c
         where c.id = r.colaborador_id and c.tenant_id = p_tenant_id
       )
     group by r.colaborador_id
  ),
  total_por_col as (
    select coalesce(d.colaborador_id, rt.colaborador_id) as colaborador_id,
           coalesce(d.desc_mensalidade, 0) + coalesce(rt.desc_retro, 0) as desc_total
      from desc_por_col d
      full outer join retro_por_col rt on rt.colaborador_id = d.colaborador_id
  )
  update public.folhas_pagamento fp
     set salario_base = fp.salario_base - t.desc_total,
         desconto_beneficios = t.desc_total
    from total_por_col t
   where fp.tenant_id = p_tenant_id
     and fp.colaborador_id = t.colaborador_id
     and fp.competencia_ano = p_ano
     and fp.competencia_mes = p_mes
     and fp.tipo = 'salario'
     and fp.origem = 'california'
     and t.desc_total > 0;
  get diagnostics v_folha_linhas_afetadas = row_count;

  -- Marca retros como cobrados nas linhas PJ dessa competência (split-aware).
  update public.beneficio_retroativos
     set cobrado_em_folha_id = fp.id
    from public.folhas_pagamento fp
    join public.colaborador_beneficio cb
      on cb.id = public.beneficio_retroativos.colaborador_beneficio_id
   where fp.tenant_id = p_tenant_id
     and fp.competencia_ano = p_ano
     and fp.competencia_mes = p_mes
     and fp.tipo = 'salario'
     and fp.origem = 'california'
     and public.beneficio_retroativos.colaborador_id = fp.colaborador_id
     and public.beneficio_retroativos.competencia_cobranca_ano = p_ano
     and public.beneficio_retroativos.competencia_cobranca_mes = p_mes
     and public.beneficio_retroativos.cobrado_em_folha_id is null
     and (cb.desconto_titular_em = 'pj' or cb.desconto_deps_em = 'pj');

  return query select v_fechamento_id, v_qtd_vinculos, v_total_empresa,
                      v_total_colaborador, v_folha_linhas_afetadas;
end;
$$;

-- =============================================================================
-- 2) ressincronizar_salarios_pj: mensalidade+retro+retro_marcado + reversão rescisão + marca cobrado
-- =============================================================================
create or replace function public.ressincronizar_salarios_pj(
  p_tenant_id uuid,
  p_ano integer,
  p_mes integer
)
returns jsonb
language plpgsql
set search_path to 'public'
as $$
declare
  v_atualizadas int := 0;
  v_inalteradas int := 0;
  v_puladas text[] := '{}';
  v_recalculadas_ferias int := 0;
  v_recalculadas_admissao int := 0;
  v_recalculadas_beneficios int := 0;
  v_canceladas_rescisao int := 0;
  v_total_rascunho int;
  v_primeiro_dia date;
  v_ultimo_dia date;
  r record;
  v_salario_contratual numeric;
  v_dias_ferias int;
  v_dias_trabalhados int;
  v_dias_pagos int;
  v_bruto_mes numeric;
  v_desc_ajustes numeric;
  v_acr_ajustes numeric;
  v_mensalidade numeric;
  v_retro_novo numeric;
  v_retro_marcado numeric;
  v_desc_beneficios_atual numeric;
  v_alvo numeric;
begin
  v_primeiro_dia := make_date(p_ano, p_mes, 1);
  v_ultimo_dia   := (v_primeiro_dia + interval '1 month - 1 day')::date;

  select count(*) into v_total_rascunho
    from public.folhas_pagamento
   where tenant_id = p_tenant_id
     and competencia_ano = p_ano
     and competencia_mes = p_mes
     and tipo = 'salario'
     and origem = 'california'
     and status = 'rascunho';

  if v_total_rascunho = 0 then
    return jsonb_build_object(
      'atualizadas', 0,
      'inalteradas', 0,
      'puladas_sem_vigente', '[]'::jsonb,
      'recalculadas_ferias', 0,
      'recalculadas_admissao', 0,
      'recalculadas_beneficios', 0,
      'canceladas_rescisao', 0,
      'sem_rascunho', true
    );
  end if;

  -- Passo 0: cancelamento por rescisão + reversão de retros apontando pras
  -- linhas canceladas. CTE identifica alvos UMA VEZ; retros são desmarcados
  -- antes do UPDATE de status (não que a ordem importe pro resultado — a
  -- CTE roda no mesmo snapshot).
  with alvo_rescisao as (
    select fp.id as folha_id
      from public.folhas_pagamento fp
      join public.colaboradores c on c.id = fp.colaborador_id
     where fp.tenant_id = p_tenant_id
       and fp.competencia_ano = p_ano
       and fp.competencia_mes = p_mes
       and fp.tipo = 'salario'
       and fp.origem = 'california'
       and fp.status = 'rascunho'
       and c.data_encerramento is not null
       and c.data_encerramento <= v_ultimo_dia
  ),
  retros_desmarcados as (
    update public.beneficio_retroativos
       set cobrado_em_folha_id = null
     where cobrado_em_folha_id in (select folha_id from alvo_rescisao)
    returning 1
  ),
  resc as (
    update public.folhas_pagamento
       set status = 'cancelada_rescisao'
     where id in (select folha_id from alvo_rescisao)
    returning id
  )
  select count(*) into v_canceladas_rescisao from resc;

  for r in
    select f.id, f.colaborador_id, f.salario_base, f.desconto_beneficios,
           c.nome, c.tipo_contratacao, s.valor, s.valor_recibo
      from public.folhas_pagamento f
      join public.colaboradores c on c.id = f.colaborador_id
      left join public.colaboradores_salarios s
        on s.colaborador_id = f.colaborador_id
       and s.tenant_id = f.tenant_id
       and s.data_fim is null
     where f.tenant_id = p_tenant_id
       and f.competencia_ano = p_ano
       and f.competencia_mes = p_mes
       and f.tipo = 'salario'
       and f.origem = 'california'
       and f.status = 'rascunho'
  loop
    if r.valor is null then
      v_puladas := v_puladas || r.nome;
      continue;
    end if;

    v_salario_contratual := case
      when r.tipo_contratacao = 'clt_recibo'
        then coalesce(r.valor_recibo, r.valor / 2)
      else r.valor
    end;

    v_dias_ferias      := public.fn_dias_ferias_na_competencia(r.colaborador_id, p_ano, p_mes);
    v_dias_trabalhados := public.fn_dias_trabalhados_na_competencia(r.colaborador_id, p_ano, p_mes);
    v_dias_pagos       := greatest(0, v_dias_trabalhados - v_dias_ferias);

    if v_dias_pagos >= 30 then
      v_bruto_mes := v_salario_contratual;
    else
      v_bruto_mes := round(v_salario_contratual * v_dias_pagos / 30.0, 2);
      if v_dias_ferias > 0 then
        v_recalculadas_ferias := v_recalculadas_ferias + 1;
      end if;
      if v_dias_trabalhados < 30 then
        v_recalculadas_admissao := v_recalculadas_admissao + 1;
      end if;
    end if;

    -- Mensalidade + retro novo (pendente) vêm da fn, em colunas separadas.
    select coalesce(sum(valor_colaborador_folha_pj_mensalidade), 0),
           coalesce(sum(valor_colaborador_folha_pj_retro), 0)
      into v_mensalidade, v_retro_novo
      from public.fn_beneficios_custo_mensal(p_ano, p_mes, r.colaborador_id);

    -- Retro JÁ marcado nessa linha (idempotência: segundo clique encontra
    -- o retro cobrado_em_folha_id = r.id e precisa reaplicar o mesmo valor).
    select coalesce(sum(valor), 0)
      into v_retro_marcado
      from public.beneficio_retroativos
     where cobrado_em_folha_id = r.id;

    v_desc_beneficios_atual := v_mensalidade + v_retro_novo + v_retro_marcado;

    if v_desc_beneficios_atual <> r.desconto_beneficios then
      v_recalculadas_beneficios := v_recalculadas_beneficios + 1;
    end if;

    select coalesce(sum(case when tipo = 'desconto' then valor else 0 end), 0),
           coalesce(sum(case when tipo = 'acrescimo' then valor else 0 end), 0)
      into v_desc_ajustes, v_acr_ajustes
      from public.folhas_pagamento_ajustes
     where folha_pagamento_id = r.id;

    v_alvo := v_bruto_mes - v_desc_beneficios_atual - v_desc_ajustes + v_acr_ajustes;

    if v_alvo <= 0 then
      continue;
    end if;

    if v_alvo = r.salario_base
       and v_desc_beneficios_atual = r.desconto_beneficios then
      v_inalteradas := v_inalteradas + 1;
    else
      update public.folhas_pagamento
         set salario_base = v_alvo,
             desconto_beneficios = v_desc_beneficios_atual
       where id = r.id;
      v_atualizadas := v_atualizadas + 1;
    end if;

    -- Marca retros NOVOS (cobrado_em_folha_id IS NULL) desse colab nessa
    -- competência como cobrados nesta linha — split-aware. Executado mesmo
    -- quando a linha ficou "inalterada", pra garantir que a marca exista
    -- quando o retro foi contabilizado numa execução anterior em outra RPC.
    if v_retro_novo > 0 then
      update public.beneficio_retroativos br
         set cobrado_em_folha_id = r.id
        from public.colaborador_beneficio cb
       where cb.id = br.colaborador_beneficio_id
         and br.colaborador_id = r.colaborador_id
         and br.competencia_cobranca_ano = p_ano
         and br.competencia_cobranca_mes = p_mes
         and br.cobrado_em_folha_id is null
         and (cb.desconto_titular_em = 'pj' or cb.desconto_deps_em = 'pj');
    end if;
  end loop;

  return jsonb_build_object(
    'atualizadas', v_atualizadas,
    'inalteradas', v_inalteradas,
    'puladas_sem_vigente', to_jsonb(v_puladas),
    'recalculadas_ferias', v_recalculadas_ferias,
    'recalculadas_admissao', v_recalculadas_admissao,
    'recalculadas_beneficios', v_recalculadas_beneficios,
    'canceladas_rescisao', v_canceladas_rescisao,
    'sem_rascunho', false
  );
end;
$$;

commit;
