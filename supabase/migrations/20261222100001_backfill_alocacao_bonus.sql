-- =====================================================================
-- Backfill: alocação das folhas de bônus já enviadas
-- =====================================================================
--
-- POR QUE
--
-- O fluxo `enviarLinhasBonus` (app/(app)/rh/bonus/[id]/actions.ts) INSERE
-- em `folhas_pagamento` com `tipo='bonus'` mas, até este commit, NÃO
-- chamava a RPC `replicar_alocacao_para_folha`. Resultado: as 72 linhas
-- de bônus de Dez/2026 chegaram em Contas a Pagar sem snapshot de rateio
-- por empresa/regional — a coluna de alocação na lista People mostra "—",
-- e DRE/fluxo de caixa por empresa/regional ignoram essas linhas.
--
-- Todos os outros fluxos (salário, férias, 13º 1ª/2ª parcela, 13º
-- adiantamento, rescisão) já chamam a RPC logo após o INSERT. O código
-- do bônus foi corrigido na mesma commit desta migration; aqui repõe o
-- que ficou pra trás.
--
-- O QUE
--
-- Para cada `folhas_pagamento` com `tipo='bonus'` que NÃO tem linhas em
-- `folhas_pagamento_alocacoes`, chama `replicar_alocacao_para_folha`.
--
-- A RPC é idempotente (se já tem alocação, retorna 0 sem inserir nada) e
-- retorna 0 quando o colaborador está sem pacote vigente — nesse caso
-- loga `WARNING` com a folha pra investigação manual, mas não falha a
-- migration.
-- =====================================================================

DO $$
DECLARE
  v_rec     record;
  v_result  integer;
  v_total   integer := 0;
  v_vazias  integer := 0;
BEGIN
  FOR v_rec IN
    SELECT fp.id, fp.colaborador_id, fp.competencia_ano, fp.competencia_mes
      FROM folhas_pagamento fp
     WHERE fp.tipo = 'bonus'
       AND NOT EXISTS (
         SELECT 1 FROM folhas_pagamento_alocacoes a
          WHERE a.folha_id = fp.id
       )
  LOOP
    v_result := public.replicar_alocacao_para_folha(v_rec.id);
    IF v_result > 0 THEN
      v_total := v_total + 1;
    ELSE
      v_vazias := v_vazias + 1;
      RAISE WARNING
        'backfill_alocacao_bonus: folha % (colab %, %/%) sem pacote vigente — alocação não replicada',
        v_rec.id, v_rec.colaborador_id, v_rec.competencia_mes, v_rec.competencia_ano;
    END IF;
  END LOOP;

  RAISE NOTICE 'backfill_alocacao_bonus: % folhas de bônus com alocação replicada; % sem pacote vigente',
    v_total, v_vazias;
END;
$$;
