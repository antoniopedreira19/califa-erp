-- =============================================================================
-- Decisão 287, entrega C (Tiago, 29/11/2026): o digital da Mídia On no JOB
-- da planilha de mídia, e um conserto da entrega A.
--
-- 1. `vw_parametros_do_job` ganha `comissao_digital_base` (da versão
--    aprovada: o financeiro não a altera). Sem ela o job faria a conta do
--    digital sempre sobre a nota.
-- 2. `imposto_do_digital`: o imposto por fora de uma linha digital, a mesma
--    conta de `lib/calculos/midia-off.ts` (gross-up b/(1 − t) − b; b = os
--    honorários no A, nota + honorários no B; programática sem imposto).
-- 3. `vw_job_rentabilidade` (Relatórios de Rentabilidade e de
--    Faturamento):
--    - CONSERTO da entrega A (20261129960001): o imposto previsto e o
--      realizado ainda decidiam "é mídia?" pela categoria — num orçamento de
--      Mídia On na planilha de mídia, ou de Mídia Off na tradicional, o
--      imposto saía pela conta errada. Passam ao modelo efetivo. (Nenhum
--      orçamento tem `planilha_midia` gravada ainda: nada mudou de valor.)
--    - o imposto das linhas digitais é o por fora, linha a linha; o das
--      outras segue o fator de sempre sobre o negociado;
--    - "resultado sem custo" (job de mídia sem repasse) e o custo
--      realizado: o B das plataformas também tem custo (a PP do repasse),
--      como o A · Repasse; e o custo também decide pelo modelo efetivo.
-- 4. `registrar_alteracao_da_midia`: a linha da EXTENSÃO copia o % retido,
--    o CPM e o CTR da linha de origem (a conta vem do agrupamento, pelo
--    gatilho de 20261129960002).
--
-- As trocas nas views e na função são pontuais, no texto atual: cada trecho
-- tem de aparecer uma vez só, senão a migration para sem mudar nada. As
-- colunas da `vw_job_rentabilidade` não mudam.
-- =============================================================================

create function pg_temp.troca_unica(texto text, antigo text, novo text)
returns text
language plpgsql
as $f$
declare
  n integer := (length(texto) - length(replace(texto, antigo, ''))) / length(antigo);
begin
  if n <> 1 then
    raise exception 'Trecho esperado uma vez, achado % vezes: %', n, left(antigo, 120);
  end if;
  return replace(texto, antigo, novo);
end $f$;

-- 1. Os parâmetros do job ----------------------------------------------------
do $$
declare
  v text := pg_get_viewdef('public.vw_parametros_do_job'::regclass);
begin
  v := pg_temp.troca_unica(v,
    'END AS base_honorarios
   FROM',
    'END AS base_honorarios,
    v.comissao_digital_base
   FROM');
  execute 'create or replace view public.vw_parametros_do_job with (security_invoker = true) as ' || v;
end $$;

-- 2. O imposto por fora de uma linha digital -----------------------------------
create or replace function public.imposto_do_digital(
  p_nota numeric,
  p_conta text,
  p_tipo text,
  p_retido numeric,
  p_honorarios numeric,
  p_imposto numeric,
  p_base text
)
returns numeric
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
           when p_conta is distinct from 'plataforma' then 0::numeric
           when p_tipo = 'B' then (y.n + y.h) / (1 - y.t) - (y.n + y.h)
           else y.h / (1 - y.t) - y.h
         end
    from (
      select x.n, x.t,
             (case when p_base = 'veiculado' and p_retido is not null
                   then x.n * (1 - p_retido / 100) else x.n end)
             * coalesce(p_honorarios, 0) / 100 as h
        from (select coalesce(p_nota, 0) as n,
                     greatest(0, least(99.99, coalesce(p_imposto, 0))) / 100 as t) x
    ) y
$$;

comment on function public.imposto_do_digital(numeric, text, text, numeric, numeric, numeric, text) is
  'Decisão 287: o imposto por fora de uma linha digital da planilha de mídia (plataformas: A sobre os honorários, B sobre nota + honorários; programática: zero).';

revoke all on function public.imposto_do_digital(numeric, text, text, numeric, numeric, numeric, text) from public, anon;
grant execute on function public.imposto_do_digital(numeric, text, text, numeric, numeric, numeric, text) to authenticated;

-- 3. A rentabilidade -----------------------------------------------------------
do $$
declare
  v text := pg_get_viewdef('public.vw_job_rentabilidade'::regclass);
begin
  -- Imposto previsto: o modelo efetivo, e o digital linha a linha.
  v := pg_temp.troca_unica(v,
    'WHEN (cat.modelo_planilha = ''midia_off''::categoria_modelo_planilha) THEN (COALESCE(sum(jio.total_orcado), (0)::numeric) * imp_midia.fator)',
    'WHEN (modelo_efetivo_da_planilha(orc.planilha_midia, cat.modelo_planilha) = ''midia_off''::categoria_modelo_planilha) THEN COALESCE(sum(
                            CASE
                                WHEN (jc_prev.conta_midia IS NULL) THEN (jio.total_orcado * imp_midia.fator)
                                ELSE imposto_do_digital(jio.total_orcado, jc_prev.conta_midia, (jio.tipo_custo)::text, jc_prev.percentual_retido, v.percentual_honorarios, v.percentual_imposto, v.comissao_digital_base)
                            END), (0)::numeric)');
  v := pg_temp.troca_unica(v,
    'FROM vw_itens_orcado_financeiro jio
                  WHERE ((jio.job_id = j.id) AND (COALESCE(jio.em_save, false) = false))) imp_prev ON (true))',
    'FROM (vw_itens_orcado_financeiro jio
                     LEFT JOIN jobs_itens_orcado jc_prev ON ((jc_prev.id = jio.id)))
                  WHERE ((jio.job_id = j.id) AND (COALESCE(jio.em_save, false) = false))) imp_prev ON (true))');

  -- Imposto realizado: o mês enviado, pelo modelo efetivo e linha a linha.
  v := pg_temp.troca_unica(v,
    'SELECT (sum(COALESCE(neg.negociado, (0)::numeric)) * imp_midia.fator) AS imposto',
    'SELECT sum(COALESCE(neg.negociado, (0)::numeric)) AS imposto');
  v := pg_temp.troca_unica(v,
    'CROSS JOIN LATERAL ( SELECT sum(jio.total_orcado) AS negociado',
    'CROSS JOIN LATERAL ( SELECT sum(
                                CASE
                                    WHEN (jc.conta_midia IS NULL) THEN (jio.total_orcado * imp_midia.fator)
                                    ELSE imposto_do_digital(jio.total_orcado, jc.conta_midia, (jio.tipo_custo)::text, jc.percentual_retido, v.percentual_honorarios, v.percentual_imposto, v.comissao_digital_base)
                                END) AS negociado');
  v := pg_temp.troca_unica(v,
    'AND (cat.modelo_planilha = ''midia_off''::categoria_modelo_planilha))) imp_real_midia ON (true))',
    'AND (modelo_efetivo_da_planilha(orc.planilha_midia, cat.modelo_planilha) = ''midia_off''::categoria_modelo_planilha))) imp_real_midia ON (true))');

  -- Resultado sem custo: o B das plataformas também tem repasse.
  v := pg_temp.troca_unica(v,
    'WHERE ((x.job_id = j.id) AND (x.tipo_custo = ''AR''::tipo_custo)))))), false) AS resultado_sem_custo',
    'WHERE ((x.job_id = j.id) AND (x.tipo_custo = ANY (ARRAY[''AR''::tipo_custo, ''B''::tipo_custo]))))))), false) AS resultado_sem_custo');

  -- Custo realizado: o modelo efetivo, e o B das plataformas também vem das
  -- PPs do repasse (o A · Direto continua sem custo para a California).
  v := pg_temp.troca_unica(v,
    '(cat.modelo_planilha = ''midia_off''::categoria_modelo_planilha) THEN',
    '(modelo_efetivo_da_planilha(orc.planilha_midia, cat.modelo_planilha) = ''midia_off''::categoria_modelo_planilha) THEN');
  v := pg_temp.troca_unica(v,
    'WHEN (jio.tipo_custo = ''AR''::tipo_custo) THEN COALESCE(jir.total_realizado, (0)::numeric)',
    'WHEN (jio.tipo_custo = ANY (ARRAY[''AR''::tipo_custo, ''B''::tipo_custo])) THEN COALESCE(jir.total_realizado, (0)::numeric)');

  execute 'create or replace view public.vw_job_rentabilidade with (security_invoker = true) as ' || v;
end $$;

-- 4. A extensão copia os campos do digital --------------------------------------
do $$
declare
  f text := pg_get_functiondef('public.registrar_alteracao_da_midia'::regproc);
begin
  f := pg_temp.troca_unica(f,
    'valor_unitario_tabela, percentual_desconto,
      insercoes_por_dia, data_inicio, data_fim, midia_extensao_id',
    'valor_unitario_tabela, percentual_desconto, percentual_retido, cpm, ctr,
      insercoes_por_dia, data_inicio, data_fim, midia_extensao_id');
  f := pg_temp.troca_unica(f,
    'v_base.valor_unitario_tabela, v_base.percentual_desconto,
      case when',
    'v_base.valor_unitario_tabela, v_base.percentual_desconto, v_base.percentual_retido, v_base.cpm, v_base.ctr,
      case when');
  execute f;
end $$;
