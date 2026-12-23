-- Solta 4 baixas presas à planilha antes da troca da carga "Previsões da
-- planilha" pela Fin (15) (autorizado pelo Tiago em 22/12/2026: "Aprova a
-- carga", sobre "soltar as 4 baixas presas por migration e carregar as
-- previsões da Fin (15)").
--
-- Por quê: a troca da carga (historico_concluir_carga) passa cada baixa presa
-- (historico_movimento_baixas) da linha antiga para a linha nova da planilha,
-- pela digital ou pelo conteúdo. Três baixas não acham a linha na versão nova
-- (o financeiro reescreveu o fornecedor em duas e apagou a terceira linha), e
-- a função recusa a troca inteira. Uma quarta acharia a linha errada: a 1ª
-- parcela de um 13º herdaria para a linha da 2ª parcela, porque só nela o
-- nome ficou idêntico. Não existe ação de tela que solte essa ligação sem
-- cancelar a baixa.
--
-- O que muda: só a ligação baixa × linha da planilha. As quatro baixas
-- continuam feitas e conciliadas com o banco. Três voltam a ser presas pela
-- tela (ligarBaixaAoHistorico) na linha certa da carga nova; a quarta
-- (AV-00810) fica sem ligação, porque a planilha não tem mais a linha.
--
--   AV-00702 (01/12)  -> depois da carga: Conta Santander Califórnia, linha 60588
--   PP-01388 (08/12)  -> linha 61200
--   AV-00397 (30/11)  -> linha 60419
--   AV-00810 (04/11)  -> sem linha na Fin (15)
--
-- Trava: só apaga se os 4 pares existirem, forem da carga ativa de previsões
-- e cada baixa seguir conciliada com o banco.

do $$
declare
  v_tenant constant uuid := 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';
  v_carga  constant uuid := '8921c6e6-319b-459a-ac64-643742586816';
  v_achou  integer;
  v_apagou integer;
begin
  create temporary table _pares (historico_movimento_id uuid, lancamento_id uuid) on commit drop;
  insert into _pares values
    ('9aa595a0-08b1-4d02-808c-3e4c120ddeaf', '4c536429-9790-4c5f-9ac7-b0ab6cd32d94'),
    ('c1711052-65ab-4b98-9d72-961a37eea27d', '497cc3e9-3a74-45ae-84a4-6c2180e59798'),
    ('17d57bee-49ef-42fc-9135-c0f0a97b9c1e', 'd0a12dce-4b42-446b-b51b-5e8a562be452'),
    ('9c079f80-c8b7-4127-956f-e9e6c84b7588', '2cf73cd2-592b-4bf4-8207-8d00e8ca50db');

  select count(*) into v_achou
    from historico_movimento_baixas b
    join _pares p using (historico_movimento_id, lancamento_id)
    join historico_movimentos o on o.id = b.historico_movimento_id
    join historico_cargas c on c.id = o.carga_id
    join lancamentos_financeiros l on l.id = b.lancamento_id
   where b.tenant_id = v_tenant
     and o.carga_id = v_carga
     and c.situacao = 'ativa'
     and l.extrato_linha_id is not null;

  if v_achou <> 4 then
    raise exception 'Esperava 4 baixas presas na carga ativa, conciliadas com o banco; achei %. Nada foi apagado.', v_achou;
  end if;

  delete from historico_movimento_baixas b
   using _pares p
   where b.historico_movimento_id = p.historico_movimento_id
     and b.lancamento_id = p.lancamento_id
     and b.tenant_id = v_tenant;
  get diagnostics v_apagou = row_count;

  if v_apagou <> 4 then
    raise exception 'Apagaria % ligações em vez de 4. Nada foi apagado.', v_apagou;
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (
    v_tenant,
    'historico_carga',
    v_carga::text,
    'historico.baixas_soltas_antes_da_carga',
    '3a933b18-156d-48b3-b100-a8099292b1c2',
    jsonb_build_object(
      'origem', 'migration 20261222990001',
      'motivo', 'Troca da carga de previsões pela Fin (15): 3 baixas sem herdeira e 1 com herança para a linha errada',
      'pares', (select jsonb_agg(jsonb_build_object('historico_movimento_id', historico_movimento_id, 'lancamento_id', lancamento_id)) from _pares),
      'religar_em', jsonb_build_object(
        '4c536429-9790-4c5f-9ac7-b0ab6cd32d94', 'Conta Santander Califórnia:60588',
        '497cc3e9-3a74-45ae-84a4-6c2180e59798', 'Conta Santander Califórnia:61200',
        'd0a12dce-4b42-446b-b51b-5e8a562be452', 'Conta Santander Califórnia:60419'
      )
    )
  );
end $$;
