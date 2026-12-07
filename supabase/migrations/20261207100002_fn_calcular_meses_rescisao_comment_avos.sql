-- Atualiza o COMMENT da RPC fn_calcular_meses_rescisao pra usar "avos"
-- (fração de 1/12, termo contábil correto) no lugar de "avós"/"avô" (grau
-- de parentesco). Mudança puramente ortográfica, sem efeito funcional.

COMMENT ON FUNCTION public.fn_calcular_meses_rescisao(uuid, date) IS
  'Calcula total de avos (meses de direito a férias) para rescisão. Regra dos avos (F12 em docs/modulos/rh/25-ferias.md §4.7): 12 avos por período aquisitivo completo; conta avo no mês de demissão se trabalhou >= 15 dias.';
