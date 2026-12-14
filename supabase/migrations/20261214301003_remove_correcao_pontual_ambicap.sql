-- Remove a função pontual da 20261214301002, usada uma vez para as 2 PPs da
-- Ambicap (PP-01385 e PP-01386) em 14/12. A regra de sempre volta a valer:
-- PP não se baixa com retenção NAO_DESTRINCHADO.
drop function if exists public.corrigir_pp_paga_a_menos_pontual(uuid, date, uuid, uuid, uuid, forma_pagamento, numeric);
