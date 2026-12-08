-- Apaga as 3 linhas duplicadas de 16/11/2026 da California Santander
-- (decisão 301, autorizado pelo Tiago em 08/12/2026: "Sim, apague as 3").
--
-- Por quê: a importação de 02/12 ("extrato 30.11.ofx", 3aeda3d4) trouxe de
-- novo três saídas de 16/11 que já estavam na conta pela importação de 17/11,
-- com o histórico provisório ("TIT D - 000001"/"B - 000001"); o banco tinha
-- trocado o histórico pelo definitivo ("4682.4906997169"). Em 07/12 as três
-- cópias foram ignoradas. Mas, pela decisão 205 (regra 4), a linha ignorada
-- conta no saldo do banco: é um movimento que o banco teve e o sistema não.
-- Estas três o banco nunca teve, e o saldo de cada dia de 03/11 a 13/11
-- aparecia com R$ 209.685,34 de diferença. A importação já reconhece esse caso
-- desde c1649efd (revisão da decisão 198), então não se repete.
--
-- Trava: só apaga se as três ainda forem da conta, ignoradas, sem conciliação
-- e sem nada que aponte para elas; senão, para sem apagar nada.

do $$
declare
  v_ids   uuid[] := array[
    '38f76432-3181-4ca7-9f52-e42a96d5b4b6',  -- −200.000,00
    '523e219f-338b-4241-8f4a-5603a594cbce',  -- −5.000,00
    'c3049ec0-43a6-4e90-a446-404667351044'   -- −4.685,34
  ]::uuid[];
  v_conta uuid := '18f505b2-81ad-4076-83d7-6a020b6f79ae';
  v_n     integer;
  v_soma  numeric;
  v_linhas jsonb;
  v_tenant uuid;
begin
  select count(*), sum(valor), min(tenant_id::text)::uuid,
         jsonb_agg(jsonb_build_object('id', id, 'data', data, 'valor', valor, 'historico', historico, 'importacao_id', importacao_id, 'motivo_ignorada', motivo_ignorada))
    into v_n, v_soma, v_tenant, v_linhas
    from public.extrato_linhas
   where id = any (v_ids)
     and conta_bancaria_id = v_conta
     and data = date '2026-11-16'
     and ignorada_em is not null
     and conciliada_em is null;

  if v_n <> 3 or v_soma <> -209685.34 then
    raise exception 'As 3 linhas duplicadas de 16/11 não estão como esperado (achadas %, soma %): nada apagado.', v_n, v_soma;
  end if;

  if exists (select 1 from public.lancamentos_financeiros where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.historico_movimentos where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.baixa_correcoes where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.pagamentos_a_maior where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.mutuos_iof_historico where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.conciliacao_acertos where extrato_linha_id = any (v_ids)) then
    raise exception 'Alguma linha duplicada de 16/11 tem vínculo: nada apagado.';
  end if;

  delete from public.extrato_linhas where id = any (v_ids);

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_tenant, 'conta_bancaria', v_conta::text, 'extrato.linhas_duplicadas_apagadas',
          '3a933b18-156d-48b3-b100-a8099292b1c2',
          jsonb_build_object('origem', 'migration 20261208301001', 'decisao', 301, 'soma', v_soma, 'linhas', v_linhas));
end $$;
