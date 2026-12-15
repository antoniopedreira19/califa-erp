-- Decisão 318 (15/12/2026): só a troca do número nos comentários das colunas.
--
-- A previsão de impostos por tributo nasceu como "decisão 314", e a migration
-- 20261215950001 foi aplicada com esse número nos comentários das colunas e no
-- cabeçalho. Antes do push, o main publicou outra 314 (a trava da remessa na
-- reversão da PP) e as 315 a 317. A mais nova muda de número: esta virou 318.
--
-- A 20261215950001 fica como foi aplicada (o repositório não diverge do que
-- rodou no banco); esta só reescreve os quatro comentários, com o mesmo texto
-- e o número novo. Nada de estrutura, dado, RLS ou GRANT muda.

comment on column public.jobs_previsao_impostos.tributo is
  'Decisão 318: o tributo da linha (ISS, PIS, COFINS, IRPJ, CSLL; no internacional, IR_INT e IOF das int. taxes). Nulo nas linhas anteriores a 15/12/2026.';
comment on column public.jobs_previsao_impostos.cota is
  'Decisão 318: a cota (1 a 3) do IRPJ e da CSLL do trimestre. Nulo nos outros tributos.';
comment on column public.jobs_previsao_impostos.nota is
  'Decisão 318: de qual parcela de recebimento (nota prevista) a linha nasceu, 1 = R01.';
comment on column public.jobs_previsao_impostos.mes_faturamento is
  'Decisão 318: o mês de faturamento previsto da nota (dia 1), base dos vencimentos. Só previsão: o Faturar prevalece.';
