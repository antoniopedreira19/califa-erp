-- Apaga as 23 linhas provisórias de lote de 21/12/2026 da California Santander
-- (decisões 301 e 327; autorizado pelo Tiago em 22/12/2026: "Aprovo, pode
-- executar", sobre "a importação dos extratos e a troca das 23 linhas de 21/12").
--
-- Por quê: o dia 21/12 entrou primeiro pelo extrato baixado no meio do dia, com
-- os pagamentos em lote, numa linha por remessa ("TIT D - 000004" e outras 22).
-- O extrato definitivo, importado em 22/12, trouxe os mesmos pagamentos linha a
-- linha (183 linhas novas no dia). A importação reconhece a linha reescrita uma
-- a uma, não o lote, e avisou as 23 como "linha a mais que o extrato do banco".
-- Com as duas versões o dia somava −1.266.762,11; sem os 23 lotes fecha em
-- zero (215 linhas, +2.474.526,03 e −2.474.526,03), como a Santander zera todo
-- dia pela ContaMax.
--
-- Trava: só apaga se as 23 ainda forem da conta, de 21/12, pendentes (sem
-- conciliação nem "ignorada"), somarem −1.266.762,11, não tiverem vínculo, e
-- se o dia fechar em zero depois.

do $$
declare
  v_ids    uuid[] := array[
    '5680be2c-5cf0-4fd8-9ce6-325a171d9d33',  -- D - 000004  −232.181,57
    '9cd3f050-d774-44fa-86c0-8bc0258b1f59',  -- D - 000003  −224.697,05
    '5e71216f-4e7a-4152-b186-d1b156951526',  -- D - 000016  −141.120,52
    '08b41171-827f-4986-a620-3d9261e85f2e',  -- D - 000011  −105.579,93
    'b3ad09be-cfe1-4bb3-8cdc-401b0c1aa337',  -- D - 000003  −99.067,64
    '8d7cfbbf-5142-40d4-bec6-39d757294499',  -- D - 000002  −88.753,52
    '2b0875de-0a2f-43ff-b096-c15d56ed4b0f',  -- D - 000002  −77.572,15
    '13c78c25-5d89-4f9c-aad7-1f59e82f750c',  -- D - 000007  −54.994,45
    '0a1cc3f1-4f06-4594-a318-56d2dba8a906',  -- D - 000032  −50.721,74
    '64ab1c6c-b143-49ff-90d1-6dc72449348f',  -- D - 000023  −33.758,76
    '2cfb5228-4935-4d99-b1cc-50d54e6be30f',  -- D - 000015  −31.019,45
    'af4a41c6-9b14-430d-bbec-0c73cd92a689',  -- D - 000002  −26.250,00
    '21270d02-771e-4949-b8da-017a729733b3',  -- D - 000008  −20.685,25
    '6b730479-d273-400b-97bc-e3be1411850b',  -- B - 000013  −18.542,58
    'ee7fe9ee-23dc-48e2-a058-6969f81215a3',  -- B - 000008  −14.646,59
    '7f9111f8-ead8-4724-8957-cb4942d2f46d',  -- D - 000009  −13.217,30
    '8e505066-8ba7-4396-b2a2-d3137dee12c5',  -- D - 000005  −11.166,67
    '122738a4-726b-4510-af94-78d9a9b8b25b',  -- D - 000002  −7.956,00
    '50d3140c-2d2c-47a4-b268-baa5c103c5fa',  -- D - 000004  −5.815,25
    '6e287822-5678-4b15-be7f-61506de3660f',  -- B - 000002  −3.845,00
    '08d9a81d-2a42-459b-9180-7ded34cf83fe',  -- B - 000002  −2.400,00
    '5e730449-e797-426f-8c1c-e7db28d0d359',  -- B - 000002  −2.014,34
    '91dc6089-36e0-4b3c-95ac-3a08c6100dea'   -- D - 000002  −756,35
  ]::uuid[];
  v_conta  uuid := '18f505b2-81ad-4076-83d7-6a020b6f79ae';
  v_n      integer;
  v_soma   numeric;
  v_linhas jsonb;
  v_tenant uuid;
  v_resto  numeric;
begin
  select count(*), sum(valor), min(tenant_id::text)::uuid,
         jsonb_agg(jsonb_build_object('id', id, 'data', data, 'valor', valor, 'historico', historico, 'importacao_id', importacao_id))
    into v_n, v_soma, v_tenant, v_linhas
    from public.extrato_linhas
   where id = any (v_ids)
     and conta_bancaria_id = v_conta
     and data = date '2026-12-21'
     and conciliada_em is null
     and ignorada_em is null;

  if v_n <> 23 or v_soma <> -1266762.11 then
    raise exception 'Os 23 lotes provisórios de 21/12 não estão como esperado (achados %, soma %): nada apagado.', v_n, v_soma;
  end if;

  if exists (select 1 from public.lancamentos_financeiros where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.historico_movimentos where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.baixa_correcoes where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.pagamentos_a_maior where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.mutuos_iof_historico where extrato_linha_id = any (v_ids))
     or exists (select 1 from public.conciliacao_acertos where extrato_linha_id = any (v_ids)) then
    raise exception 'Algum lote provisório de 21/12 tem vínculo: nada apagado.';
  end if;

  delete from public.extrato_linhas where id = any (v_ids);

  select coalesce(sum(valor), 0) into v_resto
    from public.extrato_linhas
   where conta_bancaria_id = v_conta and data = date '2026-12-21';
  if v_resto <> 0 then
    raise exception 'Sem os 23 lotes o dia 21/12 não fecha em zero (sobra %): nada apagado.', v_resto;
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_tenant, 'conta_bancaria', v_conta::text, 'extrato.linhas_duplicadas_apagadas',
          '3a933b18-156d-48b3-b100-a8099292b1c2',
          jsonb_build_object('origem', 'migration 20261222900013', 'decisao', 327, 'soma', v_soma, 'linhas', v_linhas));
end $$;
