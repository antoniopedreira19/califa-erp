-- Reverte o envio ao financeiro do lançamento de férias ac83eeaa
-- (colaborador híbrido, dez/2026) porque as 2 NFs PJ foram emitidas antes
-- da correção de salário de 27/11/2026 e ficaram divergentes do valor
-- devido (NF usufruto R$ 2.222,23 vs esperado R$ 3.555,56; NF abono
-- R$ 1.111,10 vs esperado R$ 1.777,77).
--
-- Transições:
--   colaboradores_ferias_lancamentos.status: enviado_financeiro → nf_anexada
--   folhas_pagamento (4 folhas).status:      enviada → rascunho
--
-- Nenhuma folha estava em `paga` no momento desta correção — reversão segura.
-- O financeiro perde visibilidade do lançamento até o RH reenviar.

UPDATE colaboradores_ferias_lancamentos
   SET status = 'nf_anexada'
 WHERE id = 'ac83eeaa-4a83-4802-9f12-56f38302b675'
   AND status = 'enviado_financeiro';

UPDATE folhas_pagamento
   SET status = 'rascunho',
       updated_at = now()
 WHERE lancamento_ferias_id = 'ac83eeaa-4a83-4802-9f12-56f38302b675'
   AND status = 'enviada';

INSERT INTO audit_events (tenant_id, actor_user_id, acao, entidade_tipo, entidade_id, metadata)
VALUES (
  'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c',
  NULL,
  'ferias.lancamento.revertido_para_rh',
  'colaboradores_ferias_lancamentos',
  'ac83eeaa-4a83-4802-9f12-56f38302b675',
  jsonb_build_object(
    'motivo', 'NFs emitidas antes da correção de salário de 27/11 divergem do valor devido',
    'status_anterior', 'enviado_financeiro',
    'status_novo', 'nf_anexada',
    'folhas_revertidas', 4,
    'executado_por', 'ajuste manual via MCP (sessao 2026-12-03)'
  )
);
