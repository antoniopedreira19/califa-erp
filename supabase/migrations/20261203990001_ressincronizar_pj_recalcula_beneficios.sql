-- Migration: ressincronizar_salarios_pj passa a RECALCULAR o desconto de
-- benefícios com os vínculos vigentes do colaborador, em vez de preservar
-- o valor gravado no snapshot inicial.
--
-- Contrato novo do botão "Atualizar folha PJ" (contrato ditado pelo RH em
-- 2026-12-03): "ao atualizar a folha deve recalcular os benefícios (se tiver
-- igual deixa, mas se tiver algo adicional, deve entrar na folha ainda).
-- Não deve mexer nos ajustes que são descontos extras."
--
-- Comportamento antigo (migration 20261202970001):
--   para cada linha PJ em status='rascunho':
--     v_alvo = bruto_mes - r.desconto_beneficios_SNAPSHOT - desc_ajustes + acr_ajustes
--     update salario_base = v_alvo
--   → preservava desconto_beneficios. Se colab adicionou dependente DEPOIS
--     do fechamento, o Atualizar não refletia.
--
-- Comportamento novo (este arquivo):
--   para cada linha PJ em status='rascunho':
--     v_desc_beneficios_atual = Σ(fn_beneficios_custo_mensal.valor_colaborador_folha_pj)
--     v_alvo = bruto_mes - v_desc_beneficios_atual - desc_ajustes + acr_ajustes
--     update salario_base = v_alvo, desconto_beneficios = v_desc_beneficios_atual
--   → recalcula desconto_beneficios lendo vínculos vigentes. Se os vínculos
--     não mudaram, o valor bate e a linha fica "inalterada". Se mudaram, a
--     linha absorve a mudança (adição/remoção de dependente, troca de plano,
--     mudança de regime_desconto).
--
-- Invariante nova:
--   salario_base = bruto_mes - benefícios_vigentes - Σdesc_ajuste + Σacr_ajuste
--
-- O que NÃO muda:
--   1. Snapshot `beneficio_fechamento_linha` segue congelado. Avulsas das
--      operadoras continuam baseadas no snapshot original — as faturas que
--      a empresa deve à SulAmerica/Bradesco não se recalculam quando um
--      colaborador atualiza seus deps depois do fechamento. A diferença
--      entre snapshot e soma dos descontos da folha PJ é intencional: ela
--      fica "entre empresa e colaborador" (empresa absorve se colab adicionou,
--      colaborador paga a menos se colab removeu).
--   2. Linhas fora de rascunho não são tocadas (travas de design: enviada
--      está em análise do financeiro; aprovada tem título criado; paga é
--      terminal; pendente_correcao é editada linha a linha pelo drawer).
--   3. Ajustes avulsos continuam sendo preservados (somados no cálculo,
--      nunca alterados ou apagados).
--
-- Aditiva ao esquema (CREATE OR REPLACE da função). SECURITY INVOKER.

begin;

create or replace function public.ressincronizar_salarios_pj(
  p_tenant_id uuid,
  p_ano int,
  p_mes int
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_atualizadas int := 0;
  v_inalteradas int := 0;
  v_puladas text[] := '{}';
  v_recalculadas_ferias int := 0;
  v_recalculadas_admissao int := 0;
  v_recalculadas_beneficios int := 0;
  r record;
  v_salario_contratual numeric;
  v_dias_ferias int;
  v_dias_trabalhados int;
  v_dias_pagos int;
  v_bruto_mes numeric;
  v_desc_ajustes numeric;
  v_acr_ajustes numeric;
  v_desc_beneficios_atual numeric;
  v_alvo numeric;
begin
  for r in
    select f.id,
           f.colaborador_id,
           f.salario_base,
           f.desconto_beneficios,
           c.nome,
           c.tipo_contratacao,
           s.valor,
           s.valor_recibo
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

    -- NOVO: recalcula desconto de benefícios a partir dos vínculos vigentes.
    -- fn_beneficios_custo_mensal devolve o valor que de fato desce na folha
    -- PJ por vínculo (já respeita regime_desconto: pj/clt/split). Soma por
    -- colaborador = total a descontar na linha.
    select coalesce(sum(valor_colaborador_folha_pj), 0)
      into v_desc_beneficios_atual
      from public.fn_beneficios_custo_mensal(p_ano, p_mes, r.colaborador_id);

    if v_desc_beneficios_atual <> r.desconto_beneficios then
      v_recalculadas_beneficios := v_recalculadas_beneficios + 1;
    end if;

    -- Ajustes avulsos vigentes da linha. São independentes de benefícios
    -- (apagar/alterar ajuste nunca acontece aqui — só leitura).
    select coalesce(sum(case when tipo = 'desconto' then valor else 0 end), 0),
           coalesce(sum(case when tipo = 'acrescimo' then valor else 0 end), 0)
      into v_desc_ajustes, v_acr_ajustes
      from public.folhas_pagamento_ajustes
     where folha_pagamento_id = r.id;

    -- Invariante: salario_base = bruto_mes - benefícios_vigentes - Σdesc + Σacr
    v_alvo := v_bruto_mes - v_desc_beneficios_atual - v_desc_ajustes + v_acr_ajustes;

    -- Pula se cairia negativo ou zero (férias/admissão + descontos > bruto).
    -- Deixa linha com valor atual; RH decide editar manualmente.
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
  end loop;

  return jsonb_build_object(
    'atualizadas', v_atualizadas,
    'inalteradas', v_inalteradas,
    'puladas_sem_vigente', to_jsonb(v_puladas),
    'recalculadas_ferias', v_recalculadas_ferias,
    'recalculadas_admissao', v_recalculadas_admissao,
    'recalculadas_beneficios', v_recalculadas_beneficios
  );
end;
$$;

grant execute on function public.ressincronizar_salarios_pj(uuid, int, int) to authenticated;

commit;
