-- Apaga as 7 linhas provisórias de lote de 08/12/2026 da California Santander
-- (decisão 301, autorizado pelo Tiago em 13/12/2026: "Sim, os dois").
--
-- Por quê: o dia 08/12 entrou por dois arquivos. O parcial ("extrato 01 a
-- 08.ofx", gerado 08/12 11:54) trouxe os pagamentos em lote, numa linha por
-- remessa ("TIT D - 000152" = 152 PIX, −848.075,36, e mais seis); o completo
-- ("extrato.ofx", gerado 09/12) trouxe os mesmos pagamentos linha a linha. A
-- importação reconhece a linha reescrita uma a uma (c1649efd), não o lote. Com
-- as duas versões, o dia somava −1.291.232,55; sem as 7 linhas de lote, fecha
-- em zero, como a Santander zera todo dia (ContaMax).
--
-- Trava: só apaga se as 7 ainda forem da conta, de 08/12, pendentes (sem
-- conciliação nem "ignorada"), somarem −1.291.232,55 e não tiverem vínculo.

do $$
declare
  v_ids    uuid[] := array[
    'd6310b58-2615-4e32-ba30-2a4c1e34abec',  -- D - 000152  −848.075,36
    '80d7ca39-5498-4784-bb17-8b644332a2c5',  -- D - 000015  −183.011,33
    '06a6fbf3-754a-4e5a-a4c7-d700d9b1c692',  -- D - 000002  −977,41
    '02f66be1-adaf-4a5b-a40f-798db67278cb',  -- D - 000005  −5.253,64
    'fe49d2c9-03ae-47a7-906a-3398002765f0',  -- B - 000022  −186.826,65
    'bef5bfe9-3424-47d5-b8da-9908759f1152',  -- B - 000004  −21.646,66
    'ddf761d5-388d-41b8-b850-9a86f46d68d4'   -- D - 000012  −45.441,50
  ]::uuid[];
  v_conta  uuid := '18f505b2-81ad-4076-83d7-6a020b6f79ae';
  v_n      integer;
  v_soma   numeric;
  v_linhas jsonb;
  v_tenant uuid;
begin
  select count(*), sum(valor), min(tenant_id::text)::uuid,
         jsonb_agg(jsonb_build_object('id', id, 'data', data, 'valor', valor, 'historico', historico, 'importacao_id', importacao_id))
    into v_n, v_soma, v_tenant, v_linhas
    from public.extrato_linhas
   where id = any (v_ids)
     and conta_bancaria_id = v_conta
     and data = date '2026-12-08'
     and conciliada_em is null
     and ignorada_em is null;

  if v_n <> 7 or v_soma <> -1291232.55 then
    raise exception 'Os 7 lotes duplicados de 08/12 não estão como esperado (achados %, soma %): nada apagado.', v_n, v_soma;
  end if;

  if exists (select 1 from public.lancamentos_financeiros where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.historico_movimentos where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.baixa_correcoes where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.pagamentos_a_maior where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.mutuos_iof_historico where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.conciliacao_acertos where extrato_linha_id = any (v_ids)) then
    raise exception 'Algum lote duplicado de 08/12 tem vínculo: nada apagado.';
  end if;

  delete from public.extrato_linhas where id = any (v_ids);

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_tenant, 'conta_bancaria', v_conta::text, 'extrato.linhas_duplicadas_apagadas',
          '3a933b18-156d-48b3-b100-a8099292b1c2',
          jsonb_build_object('origem', 'migration 20261213301001', 'decisao', 301, 'soma', v_soma, 'linhas', v_linhas));
end $$;
