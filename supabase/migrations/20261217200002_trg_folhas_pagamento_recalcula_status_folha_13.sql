-- Trigger que mantém decimo_terceiro_folhas.status sincronizado automaticamente
-- após qualquer INSERT/UPDATE/DELETE em folhas_pagamento que envolva uma linha de 13º.
--
-- PostgreSQL não permite referenciar NEW em trigger de DELETE nem OLD em INSERT,
-- então são necessários 3 triggers com condições WHEN separadas:
--   INSERT → WHEN (NEW.decimo_terceiro_linha_id IS NOT NULL)
--   UPDATE → WHEN (NEW.decimo_terceiro_linha_id IS NOT NULL
--                  OR OLD.decimo_terceiro_linha_id IS NOT NULL)
--   DELETE → WHEN (OLD.decimo_terceiro_linha_id IS NOT NULL)
--
-- Sem conflito com triggers existentes:
--   fn_rescisao_propaga_pagamento_folha: age apenas em tipo='rescisao', nunca em 13º.
--   aplicar_fechamento_beneficios: não escreve em folhas_pagamento com decimo_terceiro_linha_id.
--   Sem recursão: a função lê folhas_pagamento e atualiza decimo_terceiro_folhas.status;
--   nada reentra em folhas_pagamento.

CREATE OR REPLACE FUNCTION public.trg_fn_recalc_status_folha_13()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_linha_id uuid;
  v_folha_id uuid;
BEGIN
  v_linha_id := COALESCE(NEW.decimo_terceiro_linha_id, OLD.decimo_terceiro_linha_id);
  IF v_linha_id IS NULL THEN RETURN NULL; END IF;
  SELECT folha_id INTO v_folha_id FROM public.decimo_terceiro_linhas WHERE id = v_linha_id;
  IF v_folha_id IS NOT NULL THEN
    PERFORM public.recalcular_status_folha_13(v_folha_id);
  END IF;
  RETURN NULL;
END$$;

CREATE TRIGGER trg_folhas_pagamento_recalcula_status_folha_13_ins
AFTER INSERT ON public.folhas_pagamento
FOR EACH ROW
WHEN (NEW.decimo_terceiro_linha_id IS NOT NULL)
EXECUTE FUNCTION public.trg_fn_recalc_status_folha_13();

CREATE TRIGGER trg_folhas_pagamento_recalcula_status_folha_13_upd
AFTER UPDATE ON public.folhas_pagamento
FOR EACH ROW
WHEN (NEW.decimo_terceiro_linha_id IS NOT NULL OR OLD.decimo_terceiro_linha_id IS NOT NULL)
EXECUTE FUNCTION public.trg_fn_recalc_status_folha_13();

CREATE TRIGGER trg_folhas_pagamento_recalcula_status_folha_13_del
AFTER DELETE ON public.folhas_pagamento
FOR EACH ROW
WHEN (OLD.decimo_terceiro_linha_id IS NOT NULL)
EXECUTE FUNCTION public.trg_fn_recalc_status_folha_13();
