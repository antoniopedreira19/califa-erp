-- Função monotônica que deriva o status de decimo_terceiro_folhas a partir do estado
-- real das folhas_pagamento vinculadas.
--
-- Regra de derivação (maior marco atingido):
--   TODAS as linhas elegíveis (avos > 0) têm 2a parcela paga → concluida
--   TODAS com 2a parcela em enviada|aprovada|paga           → fechada_parcial_2
--   TODAS com 1a parcela em enviada|aprovada|paga           → fechada_parcial_1
--   senão                                                   → rascunho
--
-- Monotonicidade: se v_novo < v_atual, retorna v_atual sem UPDATE.
-- Suporte à comparação direta entre valores do enum graças ao enumsortorder:
--   rascunho(1) < fechada_parcial_1(2) < fechada_parcial_2(3) < concluida(4)

CREATE OR REPLACE FUNCTION public.recalcular_status_folha_13(p_folha_id uuid)
RETURNS decimo_terceiro_folha_status
LANGUAGE plpgsql
AS $$
DECLARE
  v_elegiveis int;
  v_com_1a    int;
  v_com_2a    int;
  v_pagas     int;
  v_novo      decimo_terceiro_folha_status;
  v_atual     decimo_terceiro_folha_status;
BEGIN
  SELECT status INTO v_atual FROM public.decimo_terceiro_folhas WHERE id = p_folha_id;

  SELECT COUNT(*) INTO v_elegiveis
  FROM public.decimo_terceiro_linhas
  WHERE folha_id = p_folha_id AND avos > 0;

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

  SELECT COUNT(DISTINCT dtl.id) INTO v_pagas
  FROM public.decimo_terceiro_linhas dtl
  JOIN public.folhas_pagamento fp ON fp.decimo_terceiro_linha_id = dtl.id
  WHERE dtl.folha_id = p_folha_id
    AND dtl.avos > 0
    AND fp.tipo = 'decimo_terceiro_2a_parcela'
    AND fp.status = 'paga';

  IF v_pagas = v_elegiveis AND v_elegiveis > 0 THEN
    v_novo := 'concluida';
  ELSIF v_com_2a = v_elegiveis AND v_elegiveis > 0 THEN
    v_novo := 'fechada_parcial_2';
  ELSIF v_com_1a = v_elegiveis AND v_elegiveis > 0 THEN
    v_novo := 'fechada_parcial_1';
  ELSE
    v_novo := 'rascunho';
  END IF;

  -- Monotônico: nunca volta atrás
  IF v_novo < v_atual THEN
    RETURN v_atual;
  END IF;

  UPDATE public.decimo_terceiro_folhas
  SET status = v_novo, updated_at = now()
  WHERE id = p_folha_id AND status <> v_novo;

  RETURN v_novo;
END$$;

GRANT EXECUTE ON FUNCTION public.recalcular_status_folha_13(uuid) TO authenticated;
