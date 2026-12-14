-- Correção pontual de 14/12/2026, aprovada pelo Tiago em 14/12 ("Sim, as duas").
-- Mesmo modelo da 20261214700005: função de uso único, com auditoria e motivo,
-- testada numa transação desfeita, chamada uma vez e removida pela 20261214700008.
--
-- Em 16/11, antes da decisão 307, as duas PPs do DEE-1001/26 foram editadas
-- para o valor que a planilha do financeiro registra como pago (não havia
-- como registrar a diferença na baixa). Com a 307, voltam ao valor da NF que
-- a produção emitiu, e a diferença fica na baixa:
--
-- 1. PP-01100 · Komma 8: NF 14 de 24.941,18, sem retenção. A planilha pagou
--    12.246,00 em 08/09 e 12.246,00 em 08/10 (24.492,00; "foi cobrado 35k").
--    A PP volta a 24.941,18 em 2 parcelas: 12.246,00 (paga inteira em 08/09)
--    e 12.695,18 (paga 12.246,00 em 08/10, com desconto de 449,18).
-- 2. PP-01130 · MD Transportes: NF 248 de 1.400,00, boleto com vencimento em
--    08/08. A planilha pagou 1.540,13 em 14/08. A PP volta a 1.400,00, e a
--    baixa de 14/08 leva 140,13 de juros e multa (decisão 196; centro do
--    título pela 309).
--
-- Os pagamentos são de antes do início da conta (03/11): a baixa pelo
-- histórico não aceita desconto nem juros, então as baixas são refeitas aqui
-- com as funções do banco (baixar_parcela_pp_pelo_historico, baixar_parcela_pp,
-- _registrar_diferenca_na_baixa) e as linhas da planilha voltam presas a elas.
-- O PDF da PP não é refeito (o sistema só refaz o da PP gerada).

create or replace function public.acerto_pontual_14_12_pp_01100_01130()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c_tenant   constant uuid := 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';
  c_cs       constant uuid := '18f505b2-81ad-4076-83d7-6a020b6f79ae';
  c_motivo   constant text := 'Correção pontual aprovada pelo Tiago em 14/12: PP volta ao valor da NF e a diferença fica na baixa (decisão 307)';
  -- Komma 8
  c_pp1      constant uuid := '44d822c7-5ad9-48d6-ac5b-b9588e6c72fd';
  c_p1a      constant uuid := '2045c1be-828b-497c-a0ee-646574a49f35';
  c_p1b      constant uuid := 'abc39b3f-6162-493c-b71c-481002f22d22';
  -- MD Transportes
  c_pp2      constant uuid := 'ff4579fb-0009-4fba-8bc7-b0d23f406428';
  c_p2       constant uuid := 'c74da963-92d7-4a71-ae66-a0e47f166b43';
  v_uid      uuid;
  v_old      lancamentos_financeiros%rowtype;
  v_l        uuid;
  v_juros    uuid;
  v_out      jsonb := '{}'::jsonb;
begin
  v_uid := public._exige_financeiro_para_baixar(c_tenant);

  if (select valor from public.pedidos_compra where id = c_pp1) <> 24492.00
     or (select valor from public.pedidos_compra where id = c_pp2) <> 1540.13 then
    raise exception 'As PPs não estão mais no valor editado em 16/11: pare e confira.';
  end if;

  -- 1. PP-01100
  select * into v_old from public.lancamentos_financeiros where id = '500b06d8-a513-4f46-aaee-10d878eb4cdd';
  if v_old.pedido_compra_parcela_id is distinct from c_p1a or v_old.valor <> 12246.00 then
    raise exception 'PP-01100: a baixa da parcela 1 não é a esperada.';
  end if;
  perform public.cancelar_baixa_lancamento('500b06d8-a513-4f46-aaee-10d878eb4cdd', c_motivo);
  perform public.cancelar_baixa_lancamento('2681e798-1299-420b-980c-c4db2d57580e', c_motivo);

  update public.pedidos_compra set valor = 24941.18, valor_unitario = 24941.18 where id = c_pp1;
  update public.pedidos_compra_parcelas set valor = 12695.18 where id = c_p1b;
  update public.pedidos_compra_anexos set nf_valor_na_pp = 24941.18 where id = '0ba6feb8-dd92-4307-8c82-8fa593537556';

  v_l := public.baixar_parcela_pp_pelo_historico(c_p1a, array['a61b74ef-30ee-4d8d-8262-5c7a2bd5e79c']::uuid[],
           v_old.plano_conta_tipo_id, v_old.plano_conta_subtipo_id, 'pix');
  v_out := v_out || jsonb_build_object('PP-01100 p1', v_l);
  v_l := public.baixar_parcela_pp_pelo_historico(c_p1b, array['d04f19c0-9485-4543-9cc4-77009b1a7876']::uuid[],
           v_old.plano_conta_tipo_id, v_old.plano_conta_subtipo_id, 'pix');
  perform public._registrar_diferenca_na_baixa(v_l, 'desconto',
    'NF 14 de 24.941,18; a planilha do financeiro pagou 24.492,00 (12.246,00 em 08/09 e 08/10; "foi cobrado 35k"): desconto do fornecedor.',
    null, v_uid);
  v_out := v_out || jsonb_build_object('PP-01100 p2', v_l);

  -- 2. PP-01130
  select * into v_old from public.lancamentos_financeiros where id = 'cde95183-00a0-460c-9f5b-bcfd1c3cfe60';
  if v_old.pedido_compra_parcela_id is distinct from c_p2 or v_old.valor <> 1540.13 then
    raise exception 'PP-01130: a baixa não é a esperada.';
  end if;
  perform public.cancelar_baixa_lancamento(v_old.id, c_motivo);

  update public.pedidos_compra set valor = 1400.00, valor_unitario = 1400.00 where id = c_pp2;
  update public.pedidos_compra_parcelas set valor = 1400.00 where id = c_p2;

  v_l := public.baixar_parcela_pp(c_p2, '2026-08-14', c_cs, v_old.plano_conta_tipo_id, v_old.plano_conta_subtipo_id,
           'pix', null, 1400.00, '[]'::jsonb, 140.13, null);
  select id into v_juros from public.lancamentos_financeiros where juros_de_lancamento_id = v_l;
  if v_juros is null then raise exception 'PP-01130: os juros não foram lançados.'; end if;
  insert into public.historico_movimento_baixas (historico_movimento_id, lancamento_id, tenant_id, ligado_por)
  values ('7535e83d-5b33-42c5-bebe-37d5280fbdc9', v_l, c_tenant, v_uid),
         ('7535e83d-5b33-42c5-bebe-37d5280fbdc9', v_juros, c_tenant, v_uid);
  v_out := v_out || jsonb_build_object('PP-01130', v_l, 'PP-01130 juros', v_juros);

  if (select status from public.pedidos_compra where id = c_pp1) <> 'pago'
     or (select status from public.pedidos_compra where id = c_pp2) <> 'pago' then
    raise exception 'As PPs não ficaram pagas.';
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (c_tenant, 'pedido_compra', c_pp1::text, 'pedido_compra.editada', v_uid,
          jsonb_build_object('pp_codigo', 'PP-01100', 'valor_antes', 24492.00, 'valor', 24941.18,
                             'parcelas', jsonb_build_array(12246.00, 12695.18), 'motivo', c_motivo, 'correcao_pontual', true)),
         (c_tenant, 'pedido_compra', c_pp2::text, 'pedido_compra.editada', v_uid,
          jsonb_build_object('pp_codigo', 'PP-01130', 'valor_antes', 1540.13, 'valor', 1400.00,
                             'parcelas', jsonb_build_array(1400.00), 'motivo', c_motivo, 'correcao_pontual', true)),
         (c_tenant, 'correcao_pontual', 'acerto_pontual_14_12_pp_01100_01130', 'financeiro.correcao_pontual', v_uid,
          v_out || jsonb_build_object('motivo', c_motivo, 'correcao_pontual', true));

  return v_out;
end;
$function$;

revoke all on function public.acerto_pontual_14_12_pp_01100_01130() from public, anon;
grant execute on function public.acerto_pontual_14_12_pp_01100_01130() to authenticated;
