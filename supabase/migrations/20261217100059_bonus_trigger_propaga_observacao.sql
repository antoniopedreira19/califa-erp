-- Migration: 20261217100059_bonus_trigger_propaga_observacao.sql
--
-- Contexto (Task 10 do plano bonus-rh-financeiro, 2026-12-17):
--
--   A Task 1 (20261217100051) já fazia fn_folha_bonus_propaga_devolucao:
--   quando folhas_pagamento.status → 'pendente_correcao' (tipo='bonus'),
--   reverte bonus_linhas.status = 'rascunho' via bonus_linha_id.
--
--   Faltava propagar também o motivo: folhas_pagamento.motivo_pendencia →
--   bonus_linhas.observacao_financeiro. Sem isso, a UI do RH não tinha como
--   mostrar "por que esta linha foi devolvida".
--
-- Esta migration substitui apenas fn_folha_bonus_propaga_devolucao.
-- Não recria o trigger — o trigger já existe e aponta para a função.
-- Mudança aditiva: apenas escreve um campo que antes ficava NULL.

CREATE OR REPLACE FUNCTION public.fn_folha_bonus_propaga_devolucao()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF new.tipo = 'bonus'
     AND new.status = 'pendente_correcao'
     AND (old.status IS DISTINCT FROM 'pendente_correcao')
     AND new.bonus_linha_id IS NOT NULL
  THEN
    UPDATE public.bonus_linhas
       SET status               = 'rascunho',
           -- Copia o motivo registrado pelo Financeiro para que o RH
           -- veja a razão da devolução diretamente na planilha de bônus.
           observacao_financeiro = new.motivo_pendencia
     WHERE id = new.bonus_linha_id
       -- Aceita enviada OU aprovada (fix da Task 1 / 20261217100051).
       AND status IN ('enviada', 'aprovada');
  END IF;
  RETURN new;
END;
$$;
