-- Correção pontual de 14/12/2026, aprovada pelo Tiago em 14/12 ("Sim, execute os 4").
-- Mesmo modelo da 20261212700001: função de uso único, com auditoria e motivo,
-- testada numa transação desfeita, chamada uma vez e removida pela 20261214700002.
--
-- Por que não pelas telas:
-- 1. Sefra PP-00236 (1.330,56, pago 1.330,55) e PP-01132 (2.537,76, pago 2.537,75)
--    foram pagas em 20–21/10, antes do início da conta (03/11). A baixa pelo
--    histórico aceita pagar a menos, mas o arredondamento da 307 só existe pela
--    linha do banco. Aqui: baixa pelo histórico + arredondamento de 0,01.
-- 2. Sefra PP-00226 (3.628,00, pago 3.628,80 em 21/10): a baixa pelo histórico
--    recusa pagar a mais. Aqui: baixa comum na data (decisão 270 aceita data
--    antes do início) + arredondamento a mais de 0,80 + a linha da planilha
--    presa à baixa.
-- 3. Ambicap PP-00203 parcela 2 (1.107,08): a planilha registra 144,79 pagos em
--    23/11 ("cobrado 23.750 e pagamos 12.375,42"), desconto do fornecedor. Aqui:
--    baixa de 144,79 com desconto (307); a linha mista do banco é refeita depois
--    pela tela.
-- 4. Lazaro PP-01349 + PP-01354: o PIX de −735 em 02/12 pagou de novo as duas
--    PPs já pagas em 18/11. O "pagamento em dobro" das telas aceita um título só;
--    aqui o mesmo par de avulsos (saída "Pagamento a maior" na linha + "A
--    recuperar" sem previsão), citando as duas PPs, e as linhas da planilha presas
--    à saída.

create or replace function public.acerto_pontual_14_12()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c_tenant   constant uuid := 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';
  c_cs       constant uuid := '18f505b2-81ad-4076-83d7-6a020b6f79ae';
  c_tipo     constant uuid := 'cbf3f38a-aa15-467e-9877-3082d3fc705a';
  c_subtipo  constant uuid := 'b5662bb7-eefc-4849-897b-d6d59745f52a';
  c_motivo   constant text := 'Correção pontual aprovada pelo Tiago em 14/12 (pagamentos de outubro e dobra do Lazaro)';
  v_uid      uuid;
  v_out      jsonb := '{}'::jsonb;
  v_l        uuid;
  -- Lazaro
  c_linha    constant uuid := '96445ae9-dab3-4dda-8049-da48206b2ec7';
  v_linha    extrato_linhas%rowtype;
  v_base     lancamentos_financeiros%rowtype;
  v_plano    record;
  v_rateio   jsonb;
  v_ref      constant text := 'PP-01349 e PP-01354';
  v_saida    uuid;
  v_recup    uuid;
  v_lanc     uuid;
  v_pam      uuid;
begin
  v_uid := public._exige_financeiro_para_baixar(c_tenant);

  -- 1a. Sefra PP-00236: histórico de 21/10 (1.330,55) + arredondamento 0,01.
  v_l := public.baixar_parcela_pp_pelo_historico(
    'e7d11826-afa6-47bd-89f9-128ec5cc6b58', array['762fc052-4598-4bd5-b5e3-c2c8a3913203']::uuid[],
    c_tipo, c_subtipo, 'pix');
  perform public._registrar_diferenca_na_baixa(v_l, 'arredondamento', null, 0.01, v_uid);
  v_out := v_out || jsonb_build_object('PP-00236', v_l);

  -- 1b. PP-01132: histórico de 20/10 (2.537,75) + arredondamento 0,01.
  v_l := public.baixar_parcela_pp_pelo_historico(
    'fa5df18a-29c5-44b0-85c9-25add9515c04', array['ed1fe852-7dec-49d7-9b41-dc91ce9d34cc']::uuid[],
    c_tipo, c_subtipo, 'pix');
  perform public._registrar_diferenca_na_baixa(v_l, 'arredondamento', null, 0.01, v_uid);
  v_out := v_out || jsonb_build_object('PP-01132', v_l);

  -- 2. Sefra PP-00226: baixa de 3.628,00 em 21/10, arredondamento a mais de 0,80
  --    (o lançamento sobe a 3.628,80) e a linha da planilha presa a ela.
  v_l := public.baixar_parcela_pp(
    'd023c24d-aac8-4b33-8fc1-e6917fed11ad', '2026-10-21', c_cs, c_tipo, c_subtipo,
    'pix', null, 3628.00, '[]'::jsonb, 0, null);
  perform public._registrar_diferenca_na_baixa(v_l, 'arredondamento', null, -0.80, v_uid);
  insert into public.historico_movimento_baixas (historico_movimento_id, lancamento_id, tenant_id, ligado_por)
  values ('94c5158d-ceb5-405c-91af-8c24b13eae22', v_l, c_tenant, v_uid);
  v_out := v_out || jsonb_build_object('PP-00226', v_l);

  -- 3. Ambicap PP-00203 parcela 2: 144,79 em 23/11 com desconto do fornecedor.
  v_l := public.baixar_titulo_com_diferenca(
    'pp', '3c785c20-2df7-4d1c-86cf-f433ccc1ea5a', '2026-11-23', c_cs, c_tipo, c_subtipo,
    'pix', 144.79, '[]'::jsonb, 'desconto',
    'Ambicap cobrou 23.750,00 e foi pago 12.375,42 (planilha de 23/11): desconto negociado com o fornecedor.');
  v_out := v_out || jsonb_build_object('PP-00203p2', v_l);

  -- 4. Lazaro: a linha de 02/12 sai da planilha e vira o par do pagamento a maior.
  perform public.desfazer_conciliacao(c_linha);
  v_linha := public._linha_pendente(c_linha);
  if v_linha.valor <> -735.00 then
    raise exception 'A linha do Lazaro mudou de valor (%): pare e confira.', v_linha.valor;
  end if;
  select * into v_base from public.lancamentos_financeiros
   where pedido_compra_parcela_id = '1f99b6a2-2f00-459d-8343-c0cced7453c8'
     and origem = 'pp_baixa' and estorno_de_lancamento_id is null
     and extrato_linha_id is not null
   limit 1;
  if not found then raise exception 'A baixa da PP-01349 não foi encontrada.'; end if;

  select * into v_plano from public._plano_do_pagamento_a_maior(c_tenant);
  v_rateio := public._rateio_do_pagamento_a_maior(v_base);
  v_saida := public._avulsa_do_pagamento_a_maior(v_base, 'saida', 'Pagamento a maior · ' || v_ref || ' (pago em dobro)', 735.00,
                                                 v_linha.data, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);
  v_lanc := public.baixar_conta_avulsa(v_saida, v_linha.data, v_linha.conta_bancaria_id, v_plano.tipo_id, v_plano.subtipo_id,
                                       (select forma_pagamento from public.contas_avulsas where id = v_saida));
  v_recup := public._avulsa_do_pagamento_a_maior(v_base, 'entrada', 'A recuperar · ' || v_ref || ' pago em dobro', 735.00,
                                                 null, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);
  insert into public.pagamentos_a_maior (
    tenant_id, empresa_id, fornecedor_id, extrato_linha_id, origem, titulo_ref, titulo_lancamento_id,
    saida_avulsa_id, recuperar_avulsa_id, valor, motivo, criado_por
  ) values (
    c_tenant, v_base.empresa_id, v_base.fornecedor_id, c_linha, 'pago_a_mais', v_ref, v_base.id,
    v_saida, v_recup, 735.00,
    'PIX de 02/12 pagou de novo a PP-01349 (450,00) e a PP-01354 (285,00), já pagas em 18/11. ' || c_motivo, v_uid
  )
  returning id into v_pam;
  perform public.conciliar_linha(c_linha, array[v_lanc], 'baixa', null, null);
  insert into public.historico_movimento_baixas (historico_movimento_id, lancamento_id, tenant_id, ligado_por)
  values ('3df98f58-df75-4775-a3dc-829cbe6bc79c', v_lanc, c_tenant, v_uid),
         ('63bc40d0-b9d9-417f-a67b-f35b567d7d61', v_lanc, c_tenant, v_uid);
  v_out := v_out || jsonb_build_object('lazaro_saida', v_saida, 'lazaro_recuperar', v_recup, 'lazaro_pagamento_a_maior', v_pam);

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (c_tenant, 'correcao_pontual', 'acerto_pontual_14_12', 'financeiro.correcao_pontual', v_uid,
          v_out || jsonb_build_object('motivo', c_motivo, 'correcao_pontual', true));

  return v_out;
end;
$function$;

revoke all on function public.acerto_pontual_14_12() from public, anon;
grant execute on function public.acerto_pontual_14_12() to authenticated;
