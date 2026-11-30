-- Hotfix da S5 (20261130990008): a trigger
-- trg_ferias_lancamentos_recalc_periodo dispara fn_recalcular_status_periodo
-- em UPDATE de lançamento (status/dias/periodo_id) e sobrescreve o status
-- 'pago_rescisao' para 'regularizado' quando dias_usados >= dias_direito.
--
-- Status pago_rescisao é informação semântica (quitado em rescisão,
-- distinto de "férias normais totalmente gozadas"). Precisa ser sticky
-- — a UI usa esse status pra distinguir férias indenizadas das férias
-- comuns.
--
-- Reaplica direto na tabela de períodos — UPDATE em
-- colaboradores_ferias_periodos não dispara a trigger de recálculo (que
-- escuta só colaboradores_ferias_lancamentos).
--
-- Escopo: só o colaborador 6ca2d4cd-11ca-4d1e-aa60-4af180515b2c, aquisitivos
-- #1 a #5 (todos CLT). Os PJ #6 (vencido), #7 (apto) e #8-#10 (incompleto)
-- ficam com os status calculados pela trigger.
--
-- NOTA: existe uma dívida mais larga aqui — fn_recalcular_status_periodo
-- deveria preservar pago_rescisao em vez de sobrescrever. Isso vai pro
-- próximo passo/handoff, não é escopo deste hotfix.

begin;

update public.colaboradores_ferias_periodos
   set status = 'pago_rescisao'::public.ferias_periodo_status
 where colaborador_id = '6ca2d4cd-11ca-4d1e-aa60-4af180515b2c'
   and numero between 1 and 5;

commit;
