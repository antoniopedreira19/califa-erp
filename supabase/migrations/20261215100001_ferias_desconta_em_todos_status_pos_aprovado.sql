-- =============================================================================
-- Férias: desconto proporcional considera os 4 status pós-aprovação
-- =============================================================================
-- Bug encontrado em 2026-12-15 na competência dez/26 (prod):
-- o selo "Férias · Nd" aparecia na UI mas o salário saía cheio pra 5
-- colaboradores PJ/híbrido (~R$ 33 mil não descontados). Causa raiz:
--
-- - Migration 20261113200001 criou fn_dias_ferias_na_competencia
--   filtrando status in ('aprovado', 'concluido').
-- - Migration 20261113300001 (um dia depois) introduziu os status
--   intermediários 'nf_anexada' e 'enviado_financeiro', mas não voltou
--   pra atualizar a função nem o trigger.
-- - UI (app/(app)/rh/folhas/[competencia]/page.tsx:276) considera os
--   4 status (aprovado, nf_anexada, enviado_financeiro, concluido)
--   pra mostrar o selo → selo ficava verdadeiro, salário ficava errado.
--
-- Esta migration:
--
-- 1. Atualiza fn_dias_ferias_na_competencia pra contar lançamentos em
--    qualquer um dos 4 status pós-aprovação. O lançamento está "ativo"
--    assim que o RH aprova — subir pra nf_anexada / enviado_financeiro /
--    concluido não deveria mudar o fato de que a pessoa ESTEVE de férias.
--
-- 2. Atualiza o trigger fn_trg_ferias_recalc_folhas_mensais pra reagir
--    às mesmas transições — assim mudar o status de aprovado → nf_anexada
--    (ou qualquer upgrade pra frente) continua recalculando a folha em
--    rascunho dos meses afetados.
--
-- 3. Roda ressincronizar_salarios_pj no tenant de produção pra
--    competência dez/26, corrigindo as 5 linhas rascunho identificadas
--    no diagnóstico (Ana Cristina, Bruno, Gabriela, George, Luis Felipe).
--    Comportamento idêntico ao botão "Atualizar folha PJ" do RH —
--    mexe só em linhas rascunho da competência.
--
-- Não há mudança destrutiva: só recalcula salario_base de linhas
-- rascunho (que o RH ainda pode editar manualmente se discordar).
-- =============================================================================

begin;

-- 1. Função pura: amplia o filtro de status
create or replace function public.fn_dias_ferias_na_competencia(
  p_colaborador_id uuid,
  p_ano            integer,
  p_mes            integer
)
returns integer
language sql
stable
security invoker
set search_path = public
as $$
  with mes as (
    select
      make_date(p_ano, p_mes, 1)                          as primeiro,
      (make_date(p_ano, p_mes, 1) + interval '1 month - 1 day')::date as ultimo
  ),
  lancs as (
    select
      l.tipo,
      l.dias,
      l.dias_abono,
      l.data_inicio,
      l.data_fim
    from colaboradores_ferias_lancamentos l
    where l.colaborador_id = p_colaborador_id
      and l.status in ('aprovado', 'nf_anexada', 'enviado_financeiro', 'concluido')
      and l.tipo in ('usufruto', 'abono_combinado')
  )
  select coalesce(sum(dias_no_mes), 0)::integer
    from (
      select
        case
          when l.tipo = 'abono_combinado' then l.dias - l.dias_abono
          else l.dias
        end as dias_folga_total,
        l.data_inicio as ini_lanc,
        l.data_fim    as fim_lanc,
        greatest(
          0,
          (least(l.data_fim, m.ultimo) - greatest(l.data_inicio, m.primeiro) + 1)
        ) as dias_no_mes_integral
      from lancs l
      cross join mes m
    ) x,
    lateral (
      select
        case
          when (x.fim_lanc - x.ini_lanc + 1) = 0 then 0
          else
            round(
              x.dias_no_mes_integral::numeric *
              x.dias_folga_total::numeric /
              (x.fim_lanc - x.ini_lanc + 1)::numeric
            )::integer
        end as dias_no_mes
    ) y;
$$;

comment on function public.fn_dias_ferias_na_competencia(uuid, integer, integer) is
  'Quantos dias de usufruto o colaborador teve dentro da competência (ano, mês). Soma de lançamentos em status pós-aprovação (aprovado, nf_anexada, enviado_financeiro, concluido), tipo usufruto ou abono_combinado (parte folga apenas). Abono puro não entra.';

-- 2. Trigger: reage aos mesmos 4 status
create or replace function public.fn_trg_ferias_recalc_folhas_mensais()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_colab_id    uuid;
  v_ini         date;
  v_fim         date;
  v_mes_atual   date;
  v_ano         integer;
  v_mes         integer;
begin
  if tg_op = 'DELETE' then
    if old.tipo not in ('usufruto', 'abono_combinado') then return old; end if;
    if old.status not in ('aprovado', 'nf_anexada', 'enviado_financeiro', 'concluido') then return old; end if;
    v_colab_id := old.colaborador_id;
    v_ini := old.data_inicio;
    v_fim := old.data_fim;
  else
    if new.tipo not in ('usufruto', 'abono_combinado') then return new; end if;
    if new.status not in ('aprovado', 'nf_anexada', 'enviado_financeiro', 'concluido') then return new; end if;
    v_colab_id := new.colaborador_id;
    v_ini := new.data_inicio;
    v_fim := new.data_fim;
  end if;

  v_mes_atual := date_trunc('month', v_ini)::date;
  while v_mes_atual <= v_fim loop
    v_ano := extract(year from v_mes_atual)::integer;
    v_mes := extract(month from v_mes_atual)::integer;
    perform public.fn_recalcular_folha_mensal_por_ferias(v_colab_id, v_ano, v_mes);
    v_mes_atual := (v_mes_atual + interval '1 month')::date;
  end loop;

  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;

-- 3. Backfill: recalcula as linhas rascunho afetadas no tenant de prod,
-- dez/26. ressincronizar_salarios_pj é idempotente e só mexe em rascunho.
do $$
declare
  v_tenant uuid := 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';
begin
  perform public.ressincronizar_salarios_pj(v_tenant, 2026, 12);
end $$;

commit;
