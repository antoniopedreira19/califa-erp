-- Migration 10 — Adiciona coluna valor_bonus à view vw_dre_despesa_pessoal_ajustada_mensal
--
-- Racional:
--   Após o módulo de bônus (Tasks 1–8), folhas_pagamento recebe linhas com
--   tipo='bonus'. Quando o Financeiro marca status='paga', o gasto deve aparecer
--   no DRE como "Bonificação" (plano_contas_subtipos codigo='003', tipo Despesa
--   com Pessoal), separado do salário mensal.
--
--   A view atual agrega beneficios por (tenant_id, ano, mes) em shape wide:
--     (tenant_id, ano, mes, valor_bruto_beneficios, valor_dre_beneficios,
--      valor_dre_pessoal_ajuste)
--
--   Esta migration estende o shape adicionando valor_bonus sem remover ou
--   renomear nenhuma coluna existente, preservando todos os consumidores atuais
--   (dashboard queries, tipos TypeScript, qualquer futura tela de DRE).
--
--   valor_bonus = SUM(fp.salario_base) de folhas_pagamento WHERE tipo='bonus'
--                 AND status='paga', agrupado por (tenant_id, competencia_ano,
--                 competencia_mes). Folhas canceladas ou pendentes não entram.
--
--   GRANT SELECT para authenticated (padrão do projeto).

BEGIN;

DROP VIEW IF EXISTS public.vw_dre_despesa_pessoal_ajustada_mensal;

CREATE VIEW public.vw_dre_despesa_pessoal_ajustada_mensal AS
SELECT
  f.tenant_id,
  f.ano,
  f.mes,
  COALESCE(SUM(l.valor_integral), 0::numeric) AS valor_bruto_beneficios,
  COALESCE(SUM(l.valor_empresa),  0::numeric) AS valor_dre_beneficios,
  COALESCE(SUM(l.valor_colaborador), 0::numeric) AS valor_dre_pessoal_ajuste,
  -- Coluna nova: total de bônus pagos na mesma competência/tenant
  COALESCE((
    SELECT SUM(fp.salario_base)
    FROM public.folhas_pagamento fp
    WHERE fp.tenant_id = f.tenant_id
      AND fp.competencia_ano = f.ano
      AND fp.competencia_mes = f.mes
      AND fp.tipo   = 'bonus'
      AND fp.status = 'paga'
  ), 0::numeric) AS valor_bonus
FROM public.beneficio_fechamento_mensal f
JOIN public.beneficio_fechamento_linha l
  ON l.fechamento_id = f.id
WHERE f.reaberto_em IS NULL
GROUP BY f.tenant_id, f.ano, f.mes;

GRANT SELECT ON public.vw_dre_despesa_pessoal_ajustada_mensal TO authenticated;

COMMIT;
