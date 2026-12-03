-- Corrige as 3 folhas de férias do lançamento ac83eeaa (colaborador híbrido,
-- abono_combinado dez/2026) que ficaram congeladas com o salário antigo após
-- a correção de salário do dia 27/11/2026 (audit `colaborador.salario_corrigido`:
-- valor_recibo 5000 → 8000, parte CLT 5000 → 2000). A folha
-- contabilidade/usufruto já foi substituída pelo valor do recibo digitado
-- pelo RH quando anexou o PDF — não mexer.
--
-- Salário vigente do colaborador:
--   valor total R$ 10.000, parte PJ R$ 8.000, parte CLT R$ 2.000
-- Lançamento: 10 dias usufruto + 5 dias abono.
--
-- Cálculo (regra California: 1/3 incide sobre férias + abono, commit 586c2ad2):
--   Parte PJ, diário 266,67:
--     valor_ferias 2.666,67, valor_abono 1.333,33, valor_um_terco 1.333,33
--     umTercoFerias = 2.666,67 / 3 = 888,89
--     umTercoAbono  = 1.333,33 - 888,89 = 444,44
--     NF férias = 2.666,67 + 888,89 = 3.555,56
--     NF abono  = 1.333,33 + 444,44 = 1.777,77
--   Parte CLT, diário 66,67:
--     abono proporcional = 66,67 × 5 = 333,33

UPDATE folhas_pagamento
   SET salario_base = 3555.56,
       updated_at   = now()
 WHERE id = '3fea0560-0e6c-42b4-984e-b36d03bfcd11';

UPDATE folhas_pagamento
   SET salario_base = 1777.77,
       updated_at   = now()
 WHERE id = 'f9d16603-42d7-49d5-8fdb-95747466a6d2';

UPDATE folhas_pagamento
   SET salario_base = 333.33,
       updated_at   = now()
 WHERE id = '45f1fdd0-742f-40e8-91c5-414afd0b84cd';
