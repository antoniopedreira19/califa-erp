-- Remove a função de uso único da 20261212700001.
--
-- Ela quitou, em 12/12/2026, as 5 PPs pagas a menos por retenção antiga não
-- destrinchada (PP-00242, 00426, 00424, 00227 e 00232), com o Ajuste sem NF e
-- a auditoria com o motivo. Feito o uso, ela sai do banco: a regra de que o
-- ajuste sem NF é só do avulso (decisão 286) volta a valer sem exceção. As
-- baixas gravadas ficam (lancamentos_financeiros, baixas_retencoes,
-- audit_events).

drop function if exists public.corrigir_pp_paga_a_menos_pontual(uuid, date, uuid, uuid, uuid, forma_pagamento, numeric);
