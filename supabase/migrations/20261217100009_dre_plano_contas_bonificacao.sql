-- Migration 9 — Conta DRE "Bonificação" em plano_contas_subtipos
--
-- Racional:
--   O módulo de bônus (Tasks 1–8) criou folhas_pagamento com tipo='bonus'.
--   Para que o DRE classifique esse gasto corretamente, a conta "Bonificação"
--   precisa existir em plano_contas_subtipos sob o tipo "Despesa com Pessoal",
--   em ambos os tenants ativos.
--
--   Na prática a conta já existe (inserida manualmente antes desta task).
--   Esta migration a documenta formalmente e garante idempotência para novos
--   ambientes / restaurações de banco.
--
--   Código: '003' (padrão do projeto para Bonificação em Despesa com Pessoal)
--   Constraint relevante: UNIQUE (tenant_id, tipo_id, codigo)
--     → ON CONFLICT DO NOTHING é suficiente.
--
-- Tenants ativos:
--   Agência California : d2a02c10-9c7e-4157-8dd5-84bbf5a7044c
--   California Sandbox : db9278e5-1293-407f-bd33-d71b7061a849

BEGIN;

-- Agência California
INSERT INTO public.plano_contas_subtipos (
  tenant_id,
  tipo_id,
  codigo,
  nome,
  ativo
)
SELECT
  'D2A02C10-9C7E-4157-8DD5-84BBF5A7044C'::uuid,
  pct.id,
  '003',
  'Bonificação',
  true
FROM public.plano_contas_tipos pct
WHERE pct.tenant_id = 'D2A02C10-9C7E-4157-8DD5-84BBF5A7044C'::uuid
  AND pct.nome = 'Despesa com Pessoal'
ON CONFLICT (tenant_id, tipo_id, codigo) DO NOTHING;

-- California Sandbox
INSERT INTO public.plano_contas_subtipos (
  tenant_id,
  tipo_id,
  codigo,
  nome,
  ativo
)
SELECT
  'DB9278E5-1293-407F-BD33-D71B7061A849'::uuid,
  pct.id,
  '003',
  'Bonificação',
  true
FROM public.plano_contas_tipos pct
WHERE pct.tenant_id = 'DB9278E5-1293-407F-BD33-D71B7061A849'::uuid
  AND pct.nome = 'Despesa com Pessoal'
ON CONFLICT (tenant_id, tipo_id, codigo) DO NOTHING;

COMMIT;
