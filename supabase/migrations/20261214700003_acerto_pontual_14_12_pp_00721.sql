-- Correção pontual de 14/12/2026, aprovada pelo Tiago em 14/12 ("Sim, execute e commit").
-- Mesmo modelo da 20261214700001: uso único, com auditoria e motivo, testada numa
-- transação desfeita, chamada uma vez e removida pela 20261214700004.
--
-- A linha do Santander de 11/11 (−1.065,77) pagou a PP-00724 (918,91) e a
-- PP-00721, que a planilha registra como 146,86 (a PP vale 146,98). A baixa antiga
-- de 146,98 (sem linha) foi cancelada pela tela; aqui a PP-00721 recebe a baixa de
-- 146,86 com arredondamento de 0,12 (decisão 307), a linha é conciliada com as
-- duas baixas e as duas linhas da planilha ficam presas a elas.

create or replace function public.acerto_pontual_14_12_pp_00721()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c_tenant  constant uuid := 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';
  c_cs      constant uuid := '18f505b2-81ad-4076-83d7-6a020b6f79ae';
  c_linha   constant uuid := '3ef0fd5f-979b-445c-92ef-d555c6199a32';
  c_b724    constant uuid := '860f116b-3e13-48c2-9f76-0e723b7bb610';
  v_uid     uuid;
  v_l       uuid;
begin
  v_uid := public._exige_financeiro_para_baixar(c_tenant);
  v_l := public.baixar_parcela_pp('3f664129-498f-4651-ac6a-978d785e2aee', '2026-11-11', c_cs,
    'cbf3f38a-aa15-467e-9877-3082d3fc705a', 'b5662bb7-eefc-4849-897b-d6d59745f52a', 'pix', null, 146.86, '[]'::jsonb, 0, null);
  perform public._registrar_diferenca_na_baixa(v_l, 'arredondamento', null, 0.12, v_uid);
  perform public.conciliar_linha(c_linha, array[c_b724, v_l], 'baixa', null, null);
  insert into public.historico_movimento_baixas (historico_movimento_id, lancamento_id, tenant_id, ligado_por)
  values ('cc6c12a6-8199-4fcc-994c-bbb8d2d4ba70', c_b724, c_tenant, v_uid),
         ('ecd76939-b1a5-4bf1-95ba-606503cc7907', v_l, c_tenant, v_uid);
  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (c_tenant, 'correcao_pontual', 'acerto_pontual_14_12_pp_00721', 'financeiro.correcao_pontual', v_uid,
          jsonb_build_object('pp', 'PP-00721', 'lancamento_id', v_l, 'linha', c_linha, 'arredondamento', 0.12,
                             'motivo', 'Planilha registra 146,86 pagos em 11/11; correção pontual aprovada pelo Tiago em 14/12', 'correcao_pontual', true));
  return jsonb_build_object('PP-00721', v_l);
end;
$function$;

revoke all on function public.acerto_pontual_14_12_pp_00721() from public, anon;
grant execute on function public.acerto_pontual_14_12_pp_00721() to authenticated;
