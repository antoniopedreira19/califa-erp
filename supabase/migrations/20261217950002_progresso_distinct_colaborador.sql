-- Migration: 20261217950002_progresso_distinct_colaborador
-- Racional: progresso_folha_13 contava FOLHAS DE PAGAMENTO (FPs) por status,
-- mas elegibilidade era por colaborador. Híbridos (clt_recibo) têm 2 FPs
-- por parcela (origem california + origem contabilidade), então somatório
-- dos buckets ultrapassava elegíveis.
--
-- Nova regra: cada COLABORADOR cai em UM único bucket por parcela, com
-- prioridade pessimista (menos avançado primeiro — RH quer ver o que falta):
--   devolvida > enviada > aprovada > paga
-- Se não tem nenhuma FP: entra em "pendentes".
-- Resultado: enviadas + aprovadas + pagas + devolvidas + pendentes = elegiveis.

CREATE OR REPLACE FUNCTION public.progresso_folha_13(p_folha_id uuid)
RETURNS TABLE(
  parcela    smallint,
  enviadas   int,
  aprovadas  int,
  pagas      int,
  devolvidas int,
  pendentes  int,
  elegiveis  int
)
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  WITH
  elegiveis_linhas AS (
    SELECT
      dtl.id,
      CASE WHEN dtl.primeira_parcela > 0 OR EXISTS (
        SELECT 1 FROM public.folhas_pagamento fp
        WHERE fp.decimo_terceiro_linha_id = dtl.id
          AND fp.tipo = 'decimo_terceiro_1a_parcela'
      ) THEN 1 ELSE 0 END AS elegivel_1a,
      CASE WHEN dtl.segunda_parcela > 0 OR EXISTS (
        SELECT 1 FROM public.folhas_pagamento fp
        WHERE fp.decimo_terceiro_linha_id = dtl.id
          AND fp.tipo = 'decimo_terceiro_2a_parcela'
      ) THEN 1 ELSE 0 END AS elegivel_2a
    FROM public.decimo_terceiro_linhas dtl
    WHERE dtl.folha_id = p_folha_id AND dtl.avos > 0
  ),
  resumo_linha AS (
    SELECT
      el.id AS linha_id,
      el.elegivel_1a,
      el.elegivel_2a,
      CASE
        WHEN bool_or(fp.status = 'pendente_correcao' AND fp.tipo = 'decimo_terceiro_1a_parcela') THEN 'devolvida'
        WHEN bool_or(fp.status = 'enviada'           AND fp.tipo = 'decimo_terceiro_1a_parcela') THEN 'enviada'
        WHEN bool_or(fp.status = 'aprovada'          AND fp.tipo = 'decimo_terceiro_1a_parcela') THEN 'aprovada'
        WHEN bool_or(fp.status = 'paga'              AND fp.tipo = 'decimo_terceiro_1a_parcela') THEN 'paga'
        ELSE NULL
      END AS estado_1a,
      CASE
        WHEN bool_or(fp.status = 'pendente_correcao' AND fp.tipo = 'decimo_terceiro_2a_parcela') THEN 'devolvida'
        WHEN bool_or(fp.status = 'enviada'           AND fp.tipo = 'decimo_terceiro_2a_parcela') THEN 'enviada'
        WHEN bool_or(fp.status = 'aprovada'          AND fp.tipo = 'decimo_terceiro_2a_parcela') THEN 'aprovada'
        WHEN bool_or(fp.status = 'paga'              AND fp.tipo = 'decimo_terceiro_2a_parcela') THEN 'paga'
        ELSE NULL
      END AS estado_2a
    FROM elegiveis_linhas el
    LEFT JOIN public.folhas_pagamento fp
      ON fp.decimo_terceiro_linha_id = el.id
     AND fp.tipo IN (
       'decimo_terceiro_1a_parcela',
       'decimo_terceiro_2a_parcela'
     )
    GROUP BY el.id, el.elegivel_1a, el.elegivel_2a
  ),
  contagem_1a AS (
    SELECT
      COUNT(*) FILTER (WHERE elegivel_1a = 1 AND estado_1a = 'enviada')   ::int AS enviadas,
      COUNT(*) FILTER (WHERE elegivel_1a = 1 AND estado_1a = 'aprovada')  ::int AS aprovadas,
      COUNT(*) FILTER (WHERE elegivel_1a = 1 AND estado_1a = 'paga')      ::int AS pagas,
      COUNT(*) FILTER (WHERE elegivel_1a = 1 AND estado_1a = 'devolvida') ::int AS devolvidas,
      COUNT(*) FILTER (WHERE elegivel_1a = 1 AND estado_1a IS NULL)       ::int AS pendentes,
      COUNT(*) FILTER (WHERE elegivel_1a = 1)                             ::int AS elegiveis
    FROM resumo_linha
  ),
  contagem_2a AS (
    SELECT
      COUNT(*) FILTER (WHERE elegivel_2a = 1 AND estado_2a = 'enviada')   ::int AS enviadas,
      COUNT(*) FILTER (WHERE elegivel_2a = 1 AND estado_2a = 'aprovada')  ::int AS aprovadas,
      COUNT(*) FILTER (WHERE elegivel_2a = 1 AND estado_2a = 'paga')      ::int AS pagas,
      COUNT(*) FILTER (WHERE elegivel_2a = 1 AND estado_2a = 'devolvida') ::int AS devolvidas,
      COUNT(*) FILTER (WHERE elegivel_2a = 1 AND estado_2a IS NULL)       ::int AS pendentes,
      COUNT(*) FILTER (WHERE elegivel_2a = 1)                             ::int AS elegiveis
    FROM resumo_linha
  )
  SELECT 1::smallint, enviadas, aprovadas, pagas, devolvidas, pendentes, elegiveis FROM contagem_1a
  UNION ALL
  SELECT 2::smallint, enviadas, aprovadas, pagas, devolvidas, pendentes, elegiveis FROM contagem_2a
  ORDER BY 1
$$;

GRANT EXECUTE ON FUNCTION public.progresso_folha_13(uuid) TO authenticated;
