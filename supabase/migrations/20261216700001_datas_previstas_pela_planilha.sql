-- Data prevista de pagamento de 30 títulos a pagar, pela planilha do financeiro.
--
-- Pedido do Gustavo em 16/12/2026: os títulos que o batimento com o Santander
-- achou "Programado na planilha" ficam com a data que está na planilha. Eram
-- 150: 105 já estavam certos, 12 foram ajustados pela tela, e 3 ficaram de
-- fora (a planilha não tem a parcela, ou a data é de outro título). Estes 30
-- vão por aqui porque cada data salva pela tela relê o Contas a Pagar
-- inteiro, e o banco reiniciou durante os ajustes (memória: decisão 278).
--
-- SOBRESCREVE dado existente (`data_pagamento`): só com o OK explícito.
--
-- Igual à tela (`repactuarDataPagamento`):
--   * só muda a data prevista; o vencimento não se toca, e a primeira data
--     fica congelada pelo gatilho `trg_congela_primeira_data`;
--   * título pago, ou que saiu de "aprovada", não muda;
--   * cada mudança grava `titulo_pagar.data_repactuada` na auditoria, com a
--     data anterior e a nova, e `via: migration`.
--
-- Trava: a linha só muda se ainda estiver com a data anterior listada aqui.
-- Se alguém mexer antes, vale a data dela, e o aviso no fim diz quantas
-- ficaram de fora. Rodar de novo não muda nada.

do $$
declare
  v_tenant uuid;
  v_ator   constant uuid := '1545b5db-fefc-48d8-b906-41f18268cb08'; -- quem pediu
  v_item   record;
  v_pp     uuid;
  v_numero int;
  v_desc   text;
  v_feitas int := 0;
  v_fora   int := 0;
begin
  select id into strict v_tenant from public.tenants where nome = 'Agência California';

  for v_item in
    select * from (values
    ('avulsa', '8f18e526-9511-4129-b3da-b9c3cebc53a2'::uuid, date '2026-12-20', date '2026-12-16'),  -- AV-00285 1/1
    ('pp', '7fad8d18-413c-4536-b699-518d9b6b74db'::uuid, date '2026-12-08', date '2026-12-16'),  -- PP-01577 1/1
    ('avulsa', '856e22c0-7c7d-4fbc-8cf8-b21d793f31df'::uuid, date '2026-12-08', date '2026-12-17'),  -- AV-00211 1/1
    ('avulsa', 'adc8d7a8-9b54-4293-9806-a2285c269330'::uuid, date '2026-12-20', date '2026-12-17'),  -- AV-00267 1/1
    ('avulsa', '5b320474-b478-4d53-9af1-20e26a6cfd21'::uuid, date '2026-12-20', date '2026-12-17'),  -- AV-00279 1/1
    ('avulsa', '24a6b336-38c0-4327-8a30-c63257742a6a'::uuid, date '2026-12-21', date '2026-12-20'),  -- AV-00304 1/1
    ('avulsa', 'a638e19c-a76f-4bf2-8410-bd7d25180b9c'::uuid, date '2026-12-08', date '2026-12-21'),  -- AV-00208 1/1
    ('avulsa', '52ecacf0-a77e-4594-96dc-53c6a78d8b16'::uuid, date '2026-12-20', date '2026-12-21'),  -- AV-00271 1/1
    ('avulsa', 'cc7d5ea5-f0a6-4f98-ba58-03432cf59605'::uuid, date '2026-12-20', date '2026-12-21'),  -- AV-00275 1/1
    ('avulsa', 'ae3a2cdc-61df-41a0-8773-99c662aed95f'::uuid, date '2026-12-20', date '2026-12-21'),  -- AV-00470 1/1
    ('avulsa', 'f7e286a4-deb8-4929-97c1-dc68a07bbbf4'::uuid, date '2026-12-20', date '2026-12-21'),  -- AV-00471 1/1
    ('pp', 'dd17e748-306f-4e35-b648-065420a16a96'::uuid, date '2027-01-11', date '2026-12-21'),  -- PP-01127 2/2
    ('pp', '6f21c9d9-910b-4034-9842-42b928315275'::uuid, date '2027-01-06', date '2026-12-21'),  -- PP-01684 2/2
    ('pp', '38cdfe45-c415-47c0-8355-aba882f8d85f'::uuid, date '2027-01-07', date '2026-12-21'),  -- PP-01858 2/2
    ('pp', 'fa4ff344-d96f-4eb1-80c7-9c7c6e7115a0'::uuid, date '2026-12-08', date '2026-12-21'),  -- PP-01874 1/1
    ('pp', 'acb5a6d2-a7a3-483b-954a-6d99b4e1df3f'::uuid, date '2026-12-08', date '2026-12-21'),  -- PP-01878 1/1
    ('pp', 'cd297820-72e3-4386-b361-8a27da62bcb1'::uuid, date '2026-12-08', date '2026-12-21'),  -- PP-01880 1/1
    ('pp', 'b8e3e72c-c15f-46d6-8efa-82c3df125616'::uuid, date '2026-12-08', date '2026-12-21'),  -- PP-01882 1/1
    ('pp', 'cbbb9d50-9c86-4cd3-92bd-6ecd8de93132'::uuid, date '2026-12-16', date '2026-12-21'),  -- PP-01905 1/1
    ('pp', 'd329f0bd-5e34-4496-a841-15ba49588a13'::uuid, date '2027-01-20', date '2026-12-21'),  -- PP-01943 2/2
    ('pp', 'f4cb2d2d-7fa9-4eb2-a820-c0569c78b209'::uuid, date '2026-12-16', date '2026-12-21'),  -- PP-01985 1/1
    ('avulsa', '9615d3b3-043f-43f4-9bc8-881c84322524'::uuid, date '2026-12-20', date '2026-12-29'),  -- AV-00287 1/1
    ('pp', '92b02c5a-1d50-46c9-b9f3-b0957f2e9443'::uuid, date '2027-01-07', date '2027-01-08'),  -- PP-01824 2/2
    ('pp', '50ebf1a2-107c-44ff-ae85-4bf47bde00ad'::uuid, date '2027-01-01', date '2027-01-08'),  -- PP-01862 2/3
    ('pp', '351ab1d8-3453-497d-8bc7-a207ba9015b2'::uuid, date '2026-12-21', date '2027-01-08'),  -- PP-02482 1/1
    ('pp', '458c17ad-6fb0-4c1b-b986-7e4d4e40eb8d'::uuid, date '2026-12-08', date '2027-01-08'),  -- PP-02490 1/1
    ('pp', 'e162b158-6936-4cef-8009-be4da7a7c427'::uuid, date '2027-01-06', date '2027-01-09'),  -- PP-01410 2/2
    ('pp', '273c3047-87d2-43b5-a60c-7f831a4f4161'::uuid, date '2027-01-12', date '2027-01-20'),  -- PP-01099 3/3
    ('pp', '35b936be-1759-405f-8d0f-a70dd1ffb16b'::uuid, date '2027-01-18', date '2027-01-20'),  -- PP-01313 2/2
    ('pp', '47f5e497-f49f-46f5-8f5e-91e2d85d2fb9'::uuid, date '2027-02-01', date '2027-02-08')  -- PP-01862 3/3
    ) as t(origem, id, de, para)
  loop
    if v_item.origem = 'pp' then
      update public.pedidos_compra_parcelas pa
         set data_pagamento = v_item.para
        from public.pedidos_compra p
       where pa.id = v_item.id
         and pa.tenant_id = v_tenant
         and p.id = pa.pedido_compra_id
         and p.status = 'aprovada'
         and pa.pago_em is null
         and pa.data_pagamento = v_item.de
      returning p.id, pa.numero into v_pp, v_numero;

      if found then
        insert into public.audit_events (tenant_id, actor_user_id, acao, entidade_tipo, entidade_id, metadata)
        values (v_tenant, v_ator, 'titulo_pagar.data_repactuada', 'pedido_compra', v_pp::text,
                jsonb_build_object('parcela_id', v_item.id, 'parcela_numero', v_numero,
                                   'data_anterior', v_item.de, 'data_nova', v_item.para,
                                   'via', 'migration'));
        v_feitas := v_feitas + 1;
      else
        v_fora := v_fora + 1;
      end if;
    else
      update public.contas_avulsas a
         set data_pagamento = v_item.para
       where a.id = v_item.id
         and a.tenant_id = v_tenant
         and a.status = 'aprovada'
         and a.data_pagamento = v_item.de
      returning a.descricao into v_desc;

      if found then
        insert into public.audit_events (tenant_id, actor_user_id, acao, entidade_tipo, entidade_id, metadata)
        values (v_tenant, v_ator, 'titulo_pagar.data_repactuada', 'conta_avulsa', v_item.id::text,
                jsonb_build_object('descricao', v_desc,
                                   'data_anterior', v_item.de, 'data_nova', v_item.para,
                                   'via', 'migration'));
        v_feitas := v_feitas + 1;
      else
        v_fora := v_fora + 1;
      end if;
    end if;
  end loop;

  raise notice 'Datas ajustadas: %. Fora (mudaram antes): %.', v_feitas, v_fora;
end $$;
