-- Apaga duas linhas antigas da carga "Previsões da planilha" que duplicavam
-- linhas da Fin (15) (autorizado pelo Tiago em 23/12/2026: "Trocar as duas",
-- sobre "fazer a mesma troca no mútuo de R$ 120 mil e no IOF de R$ 2.610,77").
--
-- Por quê: é o mesmo caso da fatura do cartão de 07/12 (migration
-- 20261223100002). Na troca da carga, duas linhas da carga anterior ficaram
-- "mantidas" porque estavam ligadas ao banco e a linha nova da planilha tinha
-- o fornecedor escrito de outro jeito. A linha nova de cada uma ficou livre:
-- o mesmo movimento contava duas vezes, uma conciliado e outra como previsão.
--
--   10000000  Santander GoCrazy    23/11  +120.000,00  mútuo interno
--             linha nova 4192 (mesmo dia, mesmo valor, "Mútuo interno")
--   10000008  California Santander 10/12    -2.610,77  DARF do IOF do mútuo
--             linha nova 61596 (mesmo dia, mesmo valor, Receita Federal)
--
-- O que já foi feito pela tela (23/12): a conciliação de cada linha do banco
-- foi desfeita e refeita pelo histórico na linha nova. Sobraram as duas
-- linhas antigas, agora livres, que virariam previsão em aberto. Não existe
-- ação de tela que apague uma linha da carga.
--
-- Trava: só apaga se cada linha antiga estiver na carga ativa, livre (sem
-- banco e sem baixa presa), e se a linha do banco estiver ligada à linha nova
-- de mesmo valor.

do $$
declare
  v_tenant constant uuid := 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';
  v_carga  constant uuid := 'e97b1b7f-408a-4614-917e-e019bb092cff';
  v_copia  jsonb;
  v_n      integer;
  v_apagou integer;
begin
  create temporary table _trocas (antiga uuid, linha_antiga integer, nova uuid, banco uuid, valor numeric) on commit drop;
  insert into _trocas values
    ('7d4bce41-e3d6-4551-8eb9-74faa9edc616', 10000000, 'bb2dc358-1211-491c-bd62-f52e12e4908c', 'd9a02992-9f72-4406-b2d7-f9e3482bf83f', 120000.00),
    ('9999a0fe-4645-4a9b-a164-ef070a2ffdeb', 10000008, '385446ad-e8c7-4203-80ec-aea24ee5f4ef', '364c4694-819e-48c0-b9b8-77353480c904', -2610.77);

  -- As antigas: na carga ativa, livres.
  select count(*), jsonb_agg(to_jsonb(h)) into v_n, v_copia
    from historico_movimentos h
    join _trocas t on t.antiga = h.id
    join historico_cargas c on c.id = h.carga_id
   where h.tenant_id = v_tenant
     and h.carga_id = v_carga
     and c.situacao = 'ativa'
     and h.linha = t.linha_antiga
     and h.valor = t.valor
     and h.extrato_linha_id is null
     and h.lancamento_id is null
     and not exists (select 1 from historico_movimento_baixas b where b.historico_movimento_id = h.id);

  if v_n <> 2 then
    raise exception 'Esperava as 2 linhas antigas livres na carga ativa; achei %. Nada foi apagado.', v_n;
  end if;

  -- As novas: ligadas à linha do banco, sozinhas, com o mesmo valor.
  select count(*) into v_n
    from historico_movimentos h
    join _trocas t on t.nova = h.id
   where h.carga_id = v_carga
     and h.extrato_linha_id = t.banco
     and h.valor = t.valor
     and (select count(*) from historico_movimentos o where o.extrato_linha_id = t.banco) = 1;

  if v_n <> 2 then
    raise exception 'Esperava as 2 linhas do banco ligadas só à linha nova; achei %. Nada foi apagado.', v_n;
  end if;

  delete from historico_movimentos h using _trocas t
   where h.id = t.antiga and h.tenant_id = v_tenant;
  get diagnostics v_apagou = row_count;

  if v_apagou <> 2 then
    raise exception 'Apagaria % linhas em vez de 2. Nada foi apagado.', v_apagou;
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (
    v_tenant,
    'historico_carga',
    v_carga::text,
    'historico.linha_antiga_apagada',
    '3a933b18-156d-48b3-b100-a8099292b1c2',
    jsonb_build_object(
      'origem', 'migration 20261223100003',
      'motivo', 'Mútuo de 23/11 (GoCrazy) e IOF de 10/12: a linha da carga anterior duplicava a linha da Fin (15)',
      'trocas', (select jsonb_agg(jsonb_build_object('antiga', antiga, 'nova', nova, 'extrato_linha_id', banco, 'valor', valor)) from _trocas),
      'linhas_apagadas', v_copia
    )
  );
end $$;
