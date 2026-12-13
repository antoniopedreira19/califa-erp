-- Fix: ressincronizar_salarios_pj — bloco de rescisão separa a desmarcação
-- de retros do UPDATE de status em statements distintos.
--
-- Bug encontrado no teste end-to-end da Task 3 (2026-12-13):
-- A CTE composta `alvo_rescisao/retros_desmarcados/resc` executava os dois
-- UPDATEs numa ordem indeterminada. Quando `resc` rodava primeiro, a folha
-- entrava em 'cancelada_rescisao' ANTES do UPDATE de beneficio_retroativos.
-- O trigger `trg_retroativo_bloqueia_edit_se_folha_consolidada` roda um
-- SELECT novo em folhas_pagamento (não vê o snapshot da CTE, vê o estado
-- atual da transação em READ COMMITTED), lê status='cancelada_rescisao' e
-- aborta com `retroativo_imutavel_folha_cancelada_rescisao`.
--
-- Fix: colher os ids numa variável, depois rodar UPDATE em retros e UPDATE
-- em folhas sequencialmente. Desmarca retros PRIMEIRO (folhas ainda em
-- rascunho, trigger permite), depois cancela as folhas.
--
-- 100% aditiva — CREATE OR REPLACE da fn já existente.

begin;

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
  v_ids_cancelar uuid[];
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

  -- Passo 0: cancelamento por rescisão. Desmarca retros ANTES de mudar
  -- status (trigger exige folha em rascunho/pendente_correcao).
  select array_agg(fp.id) into v_ids_cancelar
    from public.folhas_pagamento fp
    join public.colaboradores c on c.id = fp.colaborador_id
   where fp.tenant_id = p_tenant_id
     and fp.competencia_ano = p_ano
     and fp.competencia_mes = p_mes
     and fp.tipo = 'salario'
     and fp.origem = 'california'
     and fp.status = 'rascunho'
     and c.data_encerramento is not null
     and c.data_encerramento <= v_ultimo_dia;

  if v_ids_cancelar is not null and array_length(v_ids_cancelar, 1) > 0 then
    update public.beneficio_retroativos
       set cobrado_em_folha_id = null
     where cobrado_em_folha_id = any(v_ids_cancelar);

    update public.folhas_pagamento
       set status = 'cancelada_rescisao'
     where id = any(v_ids_cancelar);

    v_canceladas_rescisao := array_length(v_ids_cancelar, 1);
  end if;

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

    select coalesce(sum(valor_colaborador_folha_pj_mensalidade), 0),
           coalesce(sum(valor_colaborador_folha_pj_retro), 0)
      into v_mensalidade, v_retro_novo
      from public.fn_beneficios_custo_mensal(p_ano, p_mes, r.colaborador_id);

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
