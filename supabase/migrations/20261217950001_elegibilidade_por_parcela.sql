-- Migration: 20261217950001_elegibilidade_por_parcela
-- Racional: recalcular_status_folha_13 considerava elegível qualquer linha
-- com avos > 0, ignorando o valor da parcela. Isso falha nas 24 linhas da
-- folha 2026 da California onde primeira_parcela=0 (adiantou tudo) — elas
-- nunca iam gerar folha_pagamento de 1ª, e travavam a subida do status
-- global pra fechada_parcial_1.
--
-- Nova regra: elegibilidade é POR PARCELA.
--   Parcela 1 elegível = avos > 0 E (primeira_parcela > 0 OR tem fp 1ª histórica)
--   Parcela 2 elegível = avos > 0 E (segunda_parcela > 0 OR tem fp 2ª histórica)
-- O "OR tem fp" preserva dados históricos: se a linha já foi enviada antes
-- mesmo com valor 0, continua contando.

CREATE OR REPLACE FUNCTION public.recalcular_status_folha_13(p_folha_id uuid)
RETURNS decimo_terceiro_folha_status
LANGUAGE plpgsql
AS $$
DECLARE
  v_elegiveis_1a int;
  v_elegiveis_2a int;
  v_com_1a int;
  v_com_2a int;
  v_pagas_2a int;
  v_novo decimo_terceiro_folha_status;
  v_atual decimo_terceiro_folha_status;
BEGIN
  SELECT status INTO v_atual FROM public.decimo_terceiro_folhas WHERE id = p_folha_id;

  SELECT COUNT(DISTINCT dtl.id) INTO v_elegiveis_1a
  FROM public.decimo_terceiro_linhas dtl
  LEFT JOIN public.folhas_pagamento fp1
    ON fp1.decimo_terceiro_linha_id = dtl.id
   AND fp1.tipo = 'decimo_terceiro_1a_parcela'
  WHERE dtl.folha_id = p_folha_id
    AND dtl.avos > 0
    AND (dtl.primeira_parcela > 0 OR fp1.id IS NOT NULL);

  SELECT COUNT(DISTINCT dtl.id) INTO v_elegiveis_2a
  FROM public.decimo_terceiro_linhas dtl
  LEFT JOIN public.folhas_pagamento fp2
    ON fp2.decimo_terceiro_linha_id = dtl.id
   AND fp2.tipo = 'decimo_terceiro_2a_parcela'
  WHERE dtl.folha_id = p_folha_id
    AND dtl.avos > 0
    AND (dtl.segunda_parcela > 0 OR fp2.id IS NOT NULL);

  SELECT COUNT(DISTINCT dtl.id) INTO v_com_1a
  FROM public.decimo_terceiro_linhas dtl
  JOIN public.folhas_pagamento fp ON fp.decimo_terceiro_linha_id = dtl.id
  WHERE dtl.folha_id = p_folha_id
    AND dtl.avos > 0
    AND fp.tipo = 'decimo_terceiro_1a_parcela'
    AND fp.status IN ('enviada','aprovada','paga');

  SELECT COUNT(DISTINCT dtl.id) INTO v_com_2a
  FROM public.decimo_terceiro_linhas dtl
  JOIN public.folhas_pagamento fp ON fp.decimo_terceiro_linha_id = dtl.id
  WHERE dtl.folha_id = p_folha_id
    AND dtl.avos > 0
    AND fp.tipo = 'decimo_terceiro_2a_parcela'
    AND fp.status IN ('enviada','aprovada','paga');

  SELECT COUNT(DISTINCT dtl.id) INTO v_pagas_2a
  FROM public.decimo_terceiro_linhas dtl
  JOIN public.folhas_pagamento fp ON fp.decimo_terceiro_linha_id = dtl.id
  WHERE dtl.folha_id = p_folha_id
    AND dtl.avos > 0
    AND fp.tipo = 'decimo_terceiro_2a_parcela'
    AND fp.status = 'paga';

  IF v_elegiveis_2a > 0 AND v_pagas_2a = v_elegiveis_2a
     AND (v_elegiveis_1a = 0 OR v_com_1a = v_elegiveis_1a) THEN
    v_novo := 'concluida';
  ELSIF v_elegiveis_2a > 0 AND v_com_2a = v_elegiveis_2a
     AND (v_elegiveis_1a = 0 OR v_com_1a = v_elegiveis_1a) THEN
    v_novo := 'fechada_parcial_2';
  ELSIF v_elegiveis_1a > 0 AND v_com_1a = v_elegiveis_1a THEN
    v_novo := 'fechada_parcial_1';
  ELSE
    v_novo := 'rascunho';
  END IF;

  IF v_atual IS NOT NULL AND v_novo < v_atual THEN
    RETURN v_atual;
  END IF;

  UPDATE public.decimo_terceiro_folhas
  SET status = v_novo, updated_at = now()
  WHERE id = p_folha_id AND status <> v_novo;

  RETURN v_novo;
END$$;

GRANT EXECUTE ON FUNCTION public.recalcular_status_folha_13(uuid) TO authenticated;
