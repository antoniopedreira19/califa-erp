-- Migration: fn_progresso_folha_13
-- Racional: retorna contagens agregadas por parcela (1 e 2) para a faixa de
--   progresso da UI de envio parcial do 13º (Task 4 do plano 2026-12-17).
--
-- Semântica de cada coluna:
--   enviadas   : fp.status = 'enviada'
--   aprovadas  : fp.status = 'aprovada'
--   pagas      : fp.status = 'paga'
--   devolvidas : fp.status = 'pendente_correcao'
--   pendentes  : elegiveis - (enviadas + aprovadas + pagas + devolvidas)
--   elegiveis  : COUNT de linhas com avos > 0 na folha
--
-- Sempre retorna 2 linhas (parcela=1, parcela=2), mesmo que a folha tenha 0 linhas.
-- GRANT EXECUTE para 'authenticated'; nunca para 'anon'.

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
  -- Total de linhas elegíveis na folha (avos > 0)
  base AS (
    SELECT COUNT(*)::int AS total
    FROM public.decimo_terceiro_linhas
    WHERE folha_id = p_folha_id
      AND avos > 0
  ),
  -- Contagens por tipo/status via COUNT FILTER — uma passagem em folhas_pagamento
  contagens AS (
    SELECT
      CASE fp.tipo
        WHEN 'decimo_terceiro_1a_parcela' THEN 1::smallint
        WHEN 'decimo_terceiro_2a_parcela' THEN 2::smallint
      END AS parcela,
      COUNT(*) FILTER (WHERE fp.status = 'enviada')           ::int AS enviadas,
      COUNT(*) FILTER (WHERE fp.status = 'aprovada')          ::int AS aprovadas,
      COUNT(*) FILTER (WHERE fp.status = 'paga')              ::int AS pagas,
      COUNT(*) FILTER (WHERE fp.status = 'pendente_correcao') ::int AS devolvidas
    FROM public.folhas_pagamento fp
    JOIN public.decimo_terceiro_linhas dtl
      ON dtl.id = fp.decimo_terceiro_linha_id
    WHERE dtl.folha_id = p_folha_id
      AND dtl.avos > 0
      AND fp.tipo IN (
        'decimo_terceiro_1a_parcela',
        'decimo_terceiro_2a_parcela'
      )
    GROUP BY 1
  ),
  -- Garante que as 2 linhas existam mesmo sem nenhuma folha_pagamento
  parcelas AS (
    SELECT 1::smallint AS parcela
    UNION ALL
    SELECT 2::smallint
  )
  SELECT
    p.parcela,
    COALESCE(c.enviadas,   0) AS enviadas,
    COALESCE(c.aprovadas,  0) AS aprovadas,
    COALESCE(c.pagas,      0) AS pagas,
    COALESCE(c.devolvidas, 0) AS devolvidas,
    GREATEST(
      0,
      b.total
      - COALESCE(c.enviadas,   0)
      - COALESCE(c.aprovadas,  0)
      - COALESCE(c.pagas,      0)
      - COALESCE(c.devolvidas, 0)
    )                          AS pendentes,
    b.total                    AS elegiveis
  FROM parcelas p
  CROSS JOIN base b
  LEFT JOIN contagens c ON c.parcela = p.parcela
  ORDER BY p.parcela
$$;

GRANT EXECUTE ON FUNCTION public.progresso_folha_13(uuid) TO authenticated;
