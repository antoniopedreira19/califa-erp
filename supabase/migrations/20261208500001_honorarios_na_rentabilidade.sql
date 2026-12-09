-- Honorários do job na Rentabilidade (08/12/2026).
--
-- POR QUÊ
--   O Tiago juntou as duas telas de Rentabilidade numa só, com duas métricas
--   lado a lado: o Resultado (a margem total do job, honorários incluídos) e
--   a Rentabilidade sem honorários (o resultado menos os honorários: o que o
--   job rende só nas linhas). Nos jobs do histórico, o honorário é o FEE
--   LÍQUIDO da planilha (`lib/historico-financeiro/rentabilidade.ts`). Nos
--   jobs do sistema faltava o número: esta migration o põe na view que a tela
--   já lê.
--
-- A CONTA
--   A mesma do card de Totais do job (`calcularTotaisVersao`, lado "job"): a
--   soma dos itens orçados dos tipos que levam honorário (A, AR, B, D e F;
--   C e FI não levam), fora dos itens em save, vezes o percentual de
--   honorários do job (`vw_parametros_do_job`, que já considera a alteração
--   de parâmetros do job). No internacional, o "Fee" da tela é só o nome: a
--   conta é a mesma.
--
-- O QUE FICOU DE FORA
--   A Mídia Off (planilha de mídia) tem outra conta de honorários (base
--   negociada ou líquida, contas digitais). Nela a coluna fica nula, e a tela
--   mostra travessão, até a regra ser decidida.
--
-- COMO
--   Coluna nova no fim da view (`create or replace view` só aceita coluna
--   nova no fim), pela troca única de trechos da definição atual, como a
--   migration 20261129960001. A view continua security_invoker; os GRANTs se
--   mantêm no replace.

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

do $$
declare
  -- A definição no formato legível (pretty), o mesmo dos trechos abaixo.
  v text := pg_get_viewdef('public.vw_job_rentabilidade'::regclass, true);
begin
  -- A base dos honorários: os itens orçados fora do save, dos tipos com honorário.
  v := pg_temp.troca_unica(v,
    'LEFT JOIN save_consumido sc ON sc.job_id = j.id',
    'LEFT JOIN save_consumido sc ON sc.job_id = j.id
             LEFT JOIN LATERAL ( SELECT sum(hio.total_orcado) FILTER (WHERE hio.tipo_custo = ANY (ARRAY[''A''::tipo_custo, ''AR''::tipo_custo, ''B''::tipo_custo, ''D''::tipo_custo, ''F''::tipo_custo])) AS base
                   FROM vw_itens_orcado_financeiro hio
                  WHERE hio.job_id = j.id AND COALESCE(hio.em_save, false) = false) hon ON true');
  -- O honorário do job (nulo na Mídia Off).
  v := pg_temp.troca_unica(v,
    'AS resultado_sem_custo',
    'AS resultado_sem_custo,
                CASE
                    WHEN modelo_efetivo_da_planilha(orc.planilha_midia, cat.modelo_planilha) = ''midia_off''::categoria_modelo_planilha THEN NULL::numeric
                    ELSE round(COALESCE(hon.base, 0::numeric) * COALESCE(v.percentual_honorarios, 0::numeric) / 100.0, 2)
                END AS honorarios_previstos');
  v := pg_temp.troca_unica(v, 'FROM base b', ', honorarios_previstos FROM base b');
  execute 'create or replace view public.vw_job_rentabilidade with (security_invoker = true) as ' || v;
end $$;

comment on column public.vw_job_rentabilidade.honorarios_previstos is
  'Honorários do job: itens orçados dos tipos A, AR, B, D e F (fora do save) × percentual de honorários do job. Nulo na Mídia Off. Rentabilidade sem honorários = resultado − honorários (08/12/2026).';
