-- Apaga a linha antiga da fatura do cartão de 07/12/2026 que sobrou da carga
-- anterior de "Previsões da planilha" (autorizado pelo Tiago em 23/12/2026:
-- "Trocar e apagar", sobre "trocar a fatura do cartão de 07/12 para as 35
-- linhas da planilha e apagar a linha antiga").
--
-- Por quê: na carga anterior a fatura era uma linha só ("Cartão Santander ·
-- Vários", -239.217,98, linha 10000007), ligada à linha do banco de 07/12. A
-- Fin (15) passou a detalhar a mesma fatura em 35 linhas (61022 a 61056), que
-- somam os mesmos -239.217,98. Na troca da carga a linha antiga ficou
-- "mantida" (não havia linha nova desse valor) e as 35 novas ficaram livres:
-- a mesma fatura contava duas vezes, uma conciliada e outra como previsão.
--
-- O que já foi feito pela tela (23/12): a conciliação da linha do banco foi
-- desfeita e refeita pelo histórico nas 35 linhas novas. Sobrou a linha
-- antiga, agora livre, que viraria previsão em aberto de -239.217,98. Não
-- existe ação de tela que apague uma linha da carga.
--
-- Trava: só apaga se a linha antiga estiver na carga ativa, livre (sem banco
-- e sem baixa presa) e se a linha do banco estiver ligada às 35 linhas novas
-- com a mesma soma.

do $$
declare
  v_tenant constant uuid := 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';
  v_carga  constant uuid := 'e97b1b7f-408a-4614-917e-e019bb092cff';
  v_antiga constant uuid := '1bdd86ea-e92a-4160-8413-d4ea6c88c918';
  v_banco  constant uuid := '8c7f5bbc-62dc-43b8-a99f-231f8ad2ff1a';
  v_valor  constant numeric := -239217.98;
  v_copia  jsonb;
  v_n      integer;
  v_soma   numeric;
  v_apagou integer;
begin
  select to_jsonb(h) into v_copia
    from historico_movimentos h
    join historico_cargas c on c.id = h.carga_id
   where h.id = v_antiga
     and h.tenant_id = v_tenant
     and h.carga_id = v_carga
     and c.situacao = 'ativa'
     and h.linha = 10000007
     and h.valor = v_valor
     and h.extrato_linha_id is null
     and h.lancamento_id is null
     and not exists (select 1 from historico_movimento_baixas b where b.historico_movimento_id = h.id);

  if v_copia is null then
    raise exception 'A linha antiga da fatura não está livre na carga ativa como esperado. Nada foi apagado.';
  end if;

  select count(*), coalesce(sum(h.valor), 0) into v_n, v_soma
    from historico_movimentos h
   where h.extrato_linha_id = v_banco
     and h.carga_id = v_carga
     and h.linha between 61022 and 61056;

  if v_n <> 35 or v_soma <> v_valor then
    raise exception 'A linha do banco devia estar ligada a 35 linhas novas somando %; achei % linhas somando %. Nada foi apagado.', v_valor, v_n, v_soma;
  end if;

  delete from historico_movimentos where id = v_antiga and tenant_id = v_tenant;
  get diagnostics v_apagou = row_count;

  if v_apagou <> 1 then
    raise exception 'Apagaria % linhas em vez de 1. Nada foi apagado.', v_apagou;
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (
    v_tenant,
    'historico_carga',
    v_carga::text,
    'historico.linha_antiga_apagada',
    '3a933b18-156d-48b3-b100-a8099292b1c2',
    jsonb_build_object(
      'origem', 'migration 20261223100002',
      'motivo', 'Fatura do cartão de 07/12: a linha única da carga anterior duplicava as 35 linhas da Fin (15)',
      'extrato_linha_id', v_banco,
      'linhas_novas', '61022 a 61056',
      'linha_apagada', v_copia
    )
  );
end $$;
