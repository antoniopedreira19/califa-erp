-- =============================================================================
-- 20261202960002 — A previsão da devolução do pagamento a maior fica opcional
-- (revê a 290)
-- =============================================================================
-- Até aqui o pagamento a maior (290) exigia a previsão da devolução, e o valor
-- a recuperar entrava no fluxo de caixa naquela data. Na maior parte dos casos
-- ninguém combinou devolução: o pagamento a maior é só uma possibilidade de
-- recuperar. Escolha do Tiago em 02/12/2026 ("Sim, as duas"): a previsão passa
-- a ser OPCIONAL e vem vazia por padrão.
--
-- Sem data, o recebimento avulso a recuperar nasce sem data prevista: segue na
-- lista de valores a recuperar da conciliação (para baixar quando a devolução
-- vier, ou encerrar), mas não entra no fluxo de caixa (`vw_fluxo_caixa` usa
-- coalesce(data_pagamento, data_prevista_pagamento), que fica nulo) nem no
-- saldo previsto da aba Títulos (a tela marca a linha como fora do saldo).
-- Com data, tudo segue como antes.
--
-- Mudança aditiva: as três funções que gravam o pagamento a maior deixam de
-- recusar a previsão nula. O resto do corpo de cada uma é o que está no banco
-- hoje (a reclassificação dos juros já com a trava do período fechado).
-- =============================================================================

create or replace function public.registrar_pago_a_mais_pela_linha(p_linha_id uuid, p_lancamento_ids uuid[], p_motivo text, p_previsao date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_linha     extrato_linhas%rowtype;
  v_uid       uuid;
  v_base      lancamentos_financeiros%rowtype;
  v_n         integer;
  v_soma      numeric;
  v_excesso   numeric;
  v_plano     record;
  v_rateio    jsonb;
  v_ref       text;
  v_saida     uuid;
  v_recuperar uuid;
  v_lanc      uuid;
  v_id        uuid;
begin
  v_linha := public._linha_pendente(p_linha_id);
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if v_linha.valor >= 0 then
    raise exception 'O pagamento a maior é de uma linha de saída do banco.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Escreva o que aconteceu no pagamento.';
  end if;
  if coalesce(cardinality(p_lancamento_ids), 0) = 0 then
    raise exception 'Escolha o título que esta linha do banco pagou.';
  end if;

  select count(*)::int into v_n
    from public.lancamentos_financeiros
   where id = any (p_lancamento_ids)
     and tenant_id = v_linha.tenant_id
     and conta_bancaria_id = v_linha.conta_bancaria_id
     and extrato_linha_id is null;
  if v_n <> cardinality(p_lancamento_ids) then
    raise exception 'Algum lançamento não é desta conta ou já está conciliado com outra linha.';
  end if;
  select coalesce(sum(case when natureza = 'entrada' then valor else -valor end), 0) into v_soma
    from public.lancamentos_financeiros
   where id = any (p_lancamento_ids)
      or (origem = 'juros_baixa' and juros_de_lancamento_id = any (p_lancamento_ids));
  v_excesso := round(v_soma - v_linha.valor, 2);
  if v_excesso <= 0.004 then
    raise exception 'O banco não pagou a mais que o título nesta linha.';
  end if;

  select * into v_base from public.lancamentos_financeiros where id = p_lancamento_ids[1];
  select * into v_plano from public._plano_do_pagamento_a_maior(v_linha.tenant_id);
  v_ref := public._ref_do_titulo_pago(v_base);
  v_rateio := public._rateio_do_pagamento_a_maior(v_base);

  v_saida := public._avulsa_do_pagamento_a_maior(v_base, 'saida', 'Pagamento a maior · ' || v_ref, v_excesso,
                                                v_linha.data, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);
  v_lanc := public.baixar_conta_avulsa(v_saida, v_linha.data, v_linha.conta_bancaria_id, v_plano.tipo_id, v_plano.subtipo_id,
                                       (select forma_pagamento from public.contas_avulsas where id = v_saida));
  v_recuperar := public._avulsa_do_pagamento_a_maior(v_base, 'entrada', 'A recuperar · pagamento a maior na ' || v_ref, v_excesso,
                                                    p_previsao, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);

  insert into public.pagamentos_a_maior (
    tenant_id, empresa_id, fornecedor_id, extrato_linha_id, origem, titulo_ref, titulo_lancamento_id,
    saida_avulsa_id, recuperar_avulsa_id, valor, motivo, criado_por
  ) values (
    v_linha.tenant_id, v_base.empresa_id, v_base.fornecedor_id, v_linha.id, 'pago_a_mais', v_ref, v_base.id,
    v_saida, v_recuperar, v_excesso, trim(p_motivo), v_uid
  )
  returning id into v_id;

  perform public.conciliar_linha(p_linha_id, p_lancamento_ids || v_lanc, 'baixa', null, null);

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_linha.tenant_id, 'pagamento_a_maior', v_id::text, 'conciliacao.pagamento_a_maior_registrado', v_uid,
          jsonb_build_object('extrato_linha_id', v_linha.id, 'titulo', v_ref, 'valor', v_excesso, 'motivo', trim(p_motivo),
                             'saida_avulsa_id', v_saida, 'recuperar_avulsa_id', v_recuperar, 'previsao', p_previsao));

  return jsonb_build_object('id', v_id, 'valor', v_excesso, 'titulo', v_ref,
                            'codigo', (select codigo from public.contas_avulsas where id = v_recuperar));
end;
$function$;

create or replace function public.reclassificar_juros_como_pago_a_mais(p_linha_id uuid, p_motivo text, p_previsao date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_linha     extrato_linhas%rowtype;
  v_uid       uuid;
  v_juros     lancamentos_financeiros%rowtype;
  v_base      lancamentos_financeiros%rowtype;
  v_plano     record;
  v_rateio    jsonb;
  v_ref       text;
  v_saida     uuid;
  v_recuperar uuid;
  v_id        uuid;
begin
  select * into v_linha from public.extrato_linhas where id = p_linha_id for update;
  if not found then raise exception 'Linha do extrato não encontrada.'; end if;
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Escreva o que aconteceu no pagamento.';
  end if;

  select * into v_juros from public.lancamentos_financeiros
   where extrato_linha_id = v_linha.id and origem = 'juros_baixa'
   order by valor desc limit 1 for update;
  if not found then
    raise exception 'Esta linha não tem juros e multa lançados.';
  end if;
  perform public._exige_periodo_aberto(v_juros.conta_bancaria_id, v_juros.data_movimento);
  select * into v_base from public.lancamentos_financeiros where id = v_juros.juros_de_lancamento_id;

  select * into v_plano from public._plano_do_pagamento_a_maior(v_linha.tenant_id);
  v_ref := public._ref_do_titulo_pago(v_base);
  v_rateio := public._rateio_do_pagamento_a_maior(v_base);

  v_saida := public._avulsa_do_pagamento_a_maior(v_base, 'saida', 'Pagamento a maior · ' || v_ref, v_juros.valor,
                                                v_juros.data_movimento, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);
  update public.contas_avulsas
     set status = 'baixada', pago_em = v_juros.data_movimento, pago_por = v_uid,
         conta_bancaria_baixa_id = v_juros.conta_bancaria_id
   where id = v_saida;
  update public.lancamentos_financeiros
     set origem = 'avulsa_baixa', conta_avulsa_id = v_saida, juros_de_lancamento_id = null,
         pedido_compra_id = null, pedido_compra_parcela_id = null, job_id = null,
         plano_conta_tipo_id = v_plano.tipo_id, plano_conta_subtipo_id = v_plano.subtipo_id,
         descricao = 'Avulsa · Pagamento a maior · ' || v_ref
   where id = v_juros.id;

  v_recuperar := public._avulsa_do_pagamento_a_maior(v_base, 'entrada', 'A recuperar · pagamento a maior na ' || v_ref, v_juros.valor,
                                                    p_previsao, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);

  insert into public.pagamentos_a_maior (
    tenant_id, empresa_id, fornecedor_id, extrato_linha_id, origem, titulo_ref, titulo_lancamento_id,
    saida_avulsa_id, recuperar_avulsa_id, valor, motivo, juros_antes, criado_por
  ) values (
    v_linha.tenant_id, v_base.empresa_id, v_base.fornecedor_id, v_linha.id, 'juros_reclassificados', v_ref, v_base.id,
    v_saida, v_recuperar, v_juros.valor, trim(p_motivo),
    jsonb_build_object('lancamento_id', v_juros.id, 'juros_de_lancamento_id', v_juros.juros_de_lancamento_id,
                       'pedido_compra_id', v_juros.pedido_compra_id, 'pedido_compra_parcela_id', v_juros.pedido_compra_parcela_id,
                       'conta_avulsa_id', v_juros.conta_avulsa_id, 'job_id', v_juros.job_id,
                       'plano_conta_tipo_id', v_juros.plano_conta_tipo_id, 'plano_conta_subtipo_id', v_juros.plano_conta_subtipo_id,
                       'descricao', v_juros.descricao),
    v_uid
  )
  returning id into v_id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_linha.tenant_id, 'pagamento_a_maior', v_id::text, 'conciliacao.juros_reclassificados', v_uid,
          jsonb_build_object('extrato_linha_id', v_linha.id, 'titulo', v_ref, 'valor', v_juros.valor, 'motivo', trim(p_motivo),
                             'lancamento_id', v_juros.id, 'recuperar_avulsa_id', v_recuperar, 'previsao', p_previsao));

  return jsonb_build_object('id', v_id, 'valor', v_juros.valor, 'titulo', v_ref,
                            'codigo', (select codigo from public.contas_avulsas where id = v_recuperar));
end;
$function$;

create or replace function public.registrar_pago_em_dobro_pela_linha(p_linha_id uuid, p_lancamento_id uuid, p_motivo text, p_previsao date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_linha     extrato_linhas%rowtype;
  v_uid       uuid;
  v_base      lancamentos_financeiros%rowtype;
  v_valor     numeric;
  v_plano     record;
  v_rateio    jsonb;
  v_ref       text;
  v_saida     uuid;
  v_recuperar uuid;
  v_lanc      uuid;
  v_id        uuid;
begin
  v_linha := public._linha_pendente(p_linha_id);
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if v_linha.valor >= 0 then
    raise exception 'O pagamento em dobro é de uma linha de saída do banco.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Escreva o que aconteceu no pagamento.';
  end if;

  select * into v_base from public.lancamentos_financeiros where id = p_lancamento_id for update;
  if not found or v_base.tenant_id <> v_linha.tenant_id then
    raise exception 'O título pago não foi encontrado: recarregue a página.';
  end if;
  if v_base.natureza <> 'saida' or v_base.origem not in ('pp_baixa', 'avulsa_baixa') then
    raise exception 'Escolha a baixa de uma PP ou de uma conta avulsa.';
  end if;
  if exists (select 1 from public.pagamentos_a_maior p where p.saida_avulsa_id = v_base.conta_avulsa_id) then
    raise exception 'Esta baixa já é um pagamento a maior, não um título.';
  end if;
  if v_base.extrato_linha_id is null then
    raise exception 'O título ainda não está conciliado com o banco: se este PIX é o pagamento dele, concilie o título nesta linha.';
  end if;
  if v_base.extrato_linha_id = v_linha.id then
    raise exception 'O título já está nesta linha.';
  end if;
  v_valor := round(abs(v_linha.valor), 2);
  if abs(v_base.valor - v_valor) >= 0.005 then
    raise exception 'O PIX (%) e a baixa do título (%) não têm o mesmo valor: não é pagamento em dobro.',
      public._moeda_br(v_valor), public._moeda_br(v_base.valor);
  end if;

  select * into v_plano from public._plano_do_pagamento_a_maior(v_linha.tenant_id);
  v_ref := public._ref_do_titulo_pago(v_base);
  v_rateio := public._rateio_do_pagamento_a_maior(v_base);

  v_saida := public._avulsa_do_pagamento_a_maior(v_base, 'saida', 'Pagamento a maior · ' || v_ref || ' (pago em dobro)', v_valor,
                                                v_linha.data, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);
  v_lanc := public.baixar_conta_avulsa(v_saida, v_linha.data, v_linha.conta_bancaria_id, v_plano.tipo_id, v_plano.subtipo_id,
                                       (select forma_pagamento from public.contas_avulsas where id = v_saida));
  v_recuperar := public._avulsa_do_pagamento_a_maior(v_base, 'entrada', 'A recuperar · ' || v_ref || ' pago em dobro', v_valor,
                                                    p_previsao, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);

  insert into public.pagamentos_a_maior (
    tenant_id, empresa_id, fornecedor_id, extrato_linha_id, origem, titulo_ref, titulo_lancamento_id,
    saida_avulsa_id, recuperar_avulsa_id, valor, motivo, criado_por
  ) values (
    v_linha.tenant_id, v_base.empresa_id, v_base.fornecedor_id, v_linha.id, 'pago_a_mais', v_ref, v_base.id,
    v_saida, v_recuperar, v_valor, trim(p_motivo), v_uid
  )
  returning id into v_id;

  perform public.conciliar_linha(p_linha_id, array[v_lanc], 'baixa', null, null);

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_linha.tenant_id, 'pagamento_a_maior', v_id::text, 'conciliacao.pagamento_em_dobro_registrado', v_uid,
          jsonb_build_object('extrato_linha_id', v_linha.id, 'titulo', v_ref, 'titulo_lancamento_id', v_base.id,
                             'linha_do_titulo', v_base.extrato_linha_id, 'valor', v_valor, 'motivo', trim(p_motivo),
                             'saida_avulsa_id', v_saida, 'recuperar_avulsa_id', v_recuperar, 'previsao', p_previsao));

  return jsonb_build_object('id', v_id, 'valor', v_valor, 'titulo', v_ref,
                            'codigo', (select codigo from public.contas_avulsas where id = v_recuperar));
end;
$function$;

revoke all on function public.registrar_pago_a_mais_pela_linha(uuid, uuid[], text, date) from public, anon;
revoke all on function public.reclassificar_juros_como_pago_a_mais(uuid, text, date) from public, anon;
revoke all on function public.registrar_pago_em_dobro_pela_linha(uuid, uuid, text, date) from public, anon;
grant execute on function public.registrar_pago_a_mais_pela_linha(uuid, uuid[], text, date) to authenticated;
grant execute on function public.reclassificar_juros_como_pago_a_mais(uuid, text, date) to authenticated;
grant execute on function public.registrar_pago_em_dobro_pela_linha(uuid, uuid, text, date) to authenticated;
