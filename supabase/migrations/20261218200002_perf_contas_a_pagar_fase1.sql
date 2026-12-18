-- =============================================================================
-- Performance /financeiro/contas-a-pagar — Fase 1
-- =============================================================================
--
-- Diagnóstico completo em conversa de 18/12/2026: a tela carrega ~35 queries
-- paralelas e já consome segundos no SSR mesmo com volume pequeno (pedidos_compra
-- 2.6k linhas, lancamentos_financeiros 2.9k). Em 1 ano a projeção coloca a
-- página perto do teto de 60s da Vercel.
--
-- Esta migration aplica as 3 correções aditivas da Fase 1, as que não mudam
-- comportamento de nenhuma funcionalidade existente:
--
-- 1. Índice composto em pedidos_compra pra query principal do financeiro.
--    Hoje a query (tenant_id + status<>'gerada' + enviada_financeiro_em IS NOT NULL
--    ORDER BY created_at DESC, id) usa idx_pp_tenant e filtra em memória. O
--    novo índice parcial cobre o filtro + a ordenação, eliminando o sort.
--
-- 2. Índices em FKs de tenant_id em 3 tabelas que o advisor acusou como
--    unindexed_foreign_keys: cnab_remessas_itens, contas_avulsas_retencoes,
--    folhas_pagamento_alocacoes. Aditivo puro — Postgres só passa a usar
--    quando o planner julgar vantajoso.
--
-- 3. Fundir as 2 policies SELECT de folhas_pagamento numa só com OR.
--    - folhas_select: tenant_id IN (admin|rh|financeiro)
--    - folhas_select_proprio: is_colaborador_proprio(colaborador_id)
--    O advisor acusa multiple_permissive_policies porque duas policies para
--    o mesmo role+action rodam em sequência por linha. A nova policy usa OR
--    com short-circuit: para admin/rh/financeiro, is_colaborador_proprio nem
--    é avaliada. Para colaborador vendo a própria linha, roda como hoje.
--
-- Nada é destrutivo: só CREATE INDEX IF NOT EXISTS e recriação de uma policy
-- que preserva a semântica original. Nenhuma coluna, linha ou tipo muda.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Índice composto em pedidos_compra pra a query principal do financeiro
-- -----------------------------------------------------------------------------
-- A query em app/(app)/financeiro/contas-a-pagar/page.tsx:184 lê TODAS as PPs
-- do tenant que já foram enviadas ao financeiro, ordenadas por created_at DESC.
-- Volume hoje: ~2.4k linhas. Projeção 1 ano: ~15k.

CREATE INDEX IF NOT EXISTS idx_pp_financeiro_ativas
  ON public.pedidos_compra (tenant_id, created_at DESC, id)
  WHERE status <> 'gerada'::pp_status AND enviada_financeiro_em IS NOT NULL;

COMMENT ON INDEX public.idx_pp_financeiro_ativas IS
  'Query principal da aba PPs em /financeiro/contas-a-pagar: tenant + sort por created_at. Volume cresce — índice parcial mantém tamanho enxuto.';

-- -----------------------------------------------------------------------------
-- 2. Índices em FKs de tenant_id (advisor: unindexed_foreign_keys)
-- -----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_cnab_remessas_itens_tenant
  ON public.cnab_remessas_itens (tenant_id);

CREATE INDEX IF NOT EXISTS idx_contas_avulsas_retencoes_tenant
  ON public.contas_avulsas_retencoes (tenant_id);

CREATE INDEX IF NOT EXISTS idx_folhas_pagamento_alocacoes_tenant
  ON public.folhas_pagamento_alocacoes (tenant_id);

-- -----------------------------------------------------------------------------
-- 3. Fundir as 2 policies SELECT de folhas_pagamento (advisor: multiple_permissive_policies)
-- -----------------------------------------------------------------------------
-- Semântica preservada 100%: OR das duas condições originais.
-- Para admin/rh/financeiro, is_colaborador_proprio nem é avaliada (short-circuit).

DROP POLICY IF EXISTS folhas_select_proprio ON public.folhas_pagamento;
DROP POLICY IF EXISTS folhas_select ON public.folhas_pagamento;

CREATE POLICY folhas_select ON public.folhas_pagamento
  FOR SELECT
  TO authenticated
  USING (
    tenant_id IN (SELECT current_tenant_ids_com_papel('administrador'::app_role))
    OR tenant_id IN (SELECT current_tenant_ids_com_papel('rh'::app_role))
    OR tenant_id IN (SELECT current_tenant_ids_com_papel('financeiro'::app_role))
    OR is_colaborador_proprio(colaborador_id)
  );

COMMENT ON POLICY folhas_select ON public.folhas_pagamento IS
  'Papéis admin/rh/financeiro veem a folha do tenant; colaborador vê a própria linha. Fundidas em 18/12/2026 (fase 1 de perf).';
