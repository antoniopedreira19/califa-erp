-- Migration: ressincronizar_salarios_pj respeita ajustes avulsos +
-- backfill de linhas onde o botão "Atualizar folha" apagou o desconto
-- de ajuste do salario_base.
--
-- Bug encontrado em 2026-12-02 investigando ajustes "fantasma" em 11/2026:
--
-- ressincronizar_salarios_pj (migration 20261127800003) calcula:
--   v_alvo = contratual_pro_rata - desconto_beneficios
--   update folhas_pagamento set salario_base = v_alvo
--
-- Ela PRESERVA desconto_beneficios mas IGNORA folhas_pagamento_ajustes.
-- Fluxo quebrado:
--   1. Kika aplica benefícios → salario_base = contratual - benef
--   2. Kika adiciona ajuste desconto 500 pelo drawer → editarLinhaFolhaRh
--      grava: salario_base = (contratual - benef) - 500
--   3. Kika (ou qualquer um) clica em "Atualizar folha PJ" → ressincronizar
--      roda, salario_base volta pra (contratual - benef). Linha do ajuste
--      continua em folhas_pagamento_ajustes, mas o valor nunca sai do
--      bolso do colaborador.
--
-- Semântica (reafirmada pelo Daniel): benefícios e ajustes são descontos
-- INDEPENDENTES. Ambos reduzem salario_base. Nunca travar edição de
-- ajuste por causa de benefícios.
--
-- Invariante verdadeira:
--   salario_base = contratual_pro_rata - desconto_beneficios - Σdesc_ajuste + Σacr_ajuste
--
-- Correção:
-- 1. ressincronizar_salarios_pj passa a somar ajustes vigentes da linha
--    no cálculo de v_alvo.
-- 2. Backfill pontual de 3 linhas em 11/2026 (1 enviada + 2 rascunho) que
--    tinham `salario_base + desconto_beneficios = contratual` exato,
--    com ajuste de desconto cadastrado e não descontado. O backfill
--    subtrai o desconto do ajuste do salario_base das três. A linha em
--    status 'enviada' é corrigida porque o estado atual é
--    demonstravelmente inválido (financeiro pagaria mais que a Kika
--    cadastrou como desconto), então a correção vale pra qualquer
--    status < 'paga'.
--
-- Aditiva no esquema. CREATE OR REPLACE da função + UPDATE pontual.

begin;

-- =============================================================================
-- 1. ressincronizar_salarios_pj respeita ajustes
-- =============================================================================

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
  r record;
  v_salario_contratual numeric;
  v_dias_ferias int;
  v_dias_trabalhados int;
  v_dias_pagos int;
  v_bruto_mes numeric;
  v_desc_ajustes numeric;
  v_acr_ajustes numeric;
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

    -- Ajustes avulsos vigentes da linha. São independentes de benefícios
    -- (desaplicar benefícios não toca folhas_pagamento_ajustes, então o
    -- ajuste precisa sobreviver a ressincronizações).
    select coalesce(sum(case when tipo = 'desconto' then valor else 0 end), 0),
           coalesce(sum(case when tipo = 'acrescimo' then valor else 0 end), 0)
      into v_desc_ajustes, v_acr_ajustes
      from public.folhas_pagamento_ajustes
     where folha_pagamento_id = r.id;

    -- Invariante: salario_base = bruto_mes - benefícios - Σdesc + Σacr
    v_alvo := v_bruto_mes - r.desconto_beneficios - v_desc_ajustes + v_acr_ajustes;

    -- Pula se cairia negativo ou zero (férias/admissão + descontos > bruto).
    -- Deixa linha com valor atual; Kika decide editar manualmente.
    if v_alvo <= 0 then
      continue;
    end if;

    if v_alvo = r.salario_base then
      v_inalteradas := v_inalteradas + 1;
    else
      update public.folhas_pagamento
         set salario_base = v_alvo
       where id = r.id;
      v_atualizadas := v_atualizadas + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'atualizadas', v_atualizadas,
    'inalteradas', v_inalteradas,
    'puladas_sem_vigente', to_jsonb(v_puladas),
    'recalculadas_ferias', v_recalculadas_ferias,
    'recalculadas_admissao', v_recalculadas_admissao
  );
end;
$$;

grant execute on function public.ressincronizar_salarios_pj(uuid, int, int) to authenticated;

-- =============================================================================
-- 2. Backfill pontual das 3 linhas de 11/2026 identificadas
-- =============================================================================
--
-- Linhas investigadas em 2026-12-02: as 3 têm salario_base +
-- desconto_beneficios = contratual EXATAMENTE, e têm ajuste cadastrado
-- sem desconto no salario_base. Diagnóstico confirma que o botão
-- "Atualizar folha" apagou o desconto do ajuste.
--
-- Correção determinística: salario_base_novo = salario_base - Σdesc + Σacr.
-- Hardcode por ID pra evitar que o UPDATE afete outras linhas num futuro
-- em que o padrão não seja o diagnosticado.

update public.folhas_pagamento
   set salario_base = 11668.20    -- 12668.20 - 1000 (ajuste desconto)
 where id = 'd6792ba7-51a7-4dcc-971b-c6e29c6dc40b'  -- status enviada
   and salario_base = 12668.20;

update public.folhas_pagamento
   set salario_base = 6350.40     -- 6850.40 - 500 (ajuste desconto)
 where id = 'eef595e6-d025-443e-95c6-9ac3aa8ee51f'  -- rascunho
   and salario_base = 6850.40;

update public.folhas_pagamento
   set salario_base = 7168.93     -- 7187.48 - 18.55 (ajuste desconto)
 where id = '64515deb-d446-4aea-86b0-0c08c9665579'  -- rascunho
   and salario_base = 7187.48;

commit;
