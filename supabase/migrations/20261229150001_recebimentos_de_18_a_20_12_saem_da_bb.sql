-- =============================================================================
-- Conta sugerida dos recebimentos em aberto de 18 a 20/12: sai a BB California,
-- entra a California Santander
-- =============================================================================
-- Pedido do Gustavo em 29/12/2026: a BB California não teve movimento nesses
-- dias, e os títulos apareciam nela como "atrasados" só porque a conta padrão
-- de recebimentos do grupo é a BB (decisão 299). São 22 títulos a receber
-- (R$ 1.158.766,46) e 1 recebimento avulso (R$ 3.419,19), sem conta escolhida.
--
-- É o mesmo que o ⇄ da Movimentação faz em cada linha, em lote. ADITIVA: só
-- cria a escolha onde não há nenhuma. Valor, vencimento, previsão, status e
-- saldo não mudam. Para voltar um título: ⇄, "Voltar à sugerida".
-- =============================================================================

do $$
declare
  c_quem    constant uuid := '1545b5db-fefc-48d8-b906-41f18268cb08';
  v_tenant  uuid;
  v_destino uuid;
  v_ids     uuid[];
  v_soma    numeric;
  v_avulsas uuid[];
begin
  select id into v_tenant from public.tenants where slug = 'agencia-california';
  select id into v_destino from public.contas_bancarias
   where tenant_id = v_tenant and nome = 'California Santander' and tipo = 'corrente' and ativo;
  if v_destino is null then raise exception 'Conta de destino não encontrada. Nada mudou.'; end if;

  select array_agg(t.id), sum(t.valor) into v_ids, v_soma
    from public.titulos_receber t
   where t.tenant_id = v_tenant and t.pago_em is null and t.cancelado_em is null
     and coalesce(t.data_previsao_recebimento, t.data_vencimento) between date '2026-12-18' and date '2026-12-20'
     and not exists (select 1 from public.movimentacao_conta_prevista m
                      where m.origem_tipo = 'titulo' and m.origem_id = t.id);
  if coalesce(cardinality(v_ids), 0) <> 22 or v_soma <> 1158766.46 then
    raise exception 'Esperava 22 títulos (R$ 1.158.766,46), achei % (%). Nada mudou.', coalesce(cardinality(v_ids), 0), v_soma;
  end if;

  select array_agg(a.id) into v_avulsas
    from public.contas_avulsas a
   where a.tenant_id = v_tenant and a.status = 'aprovada' and a.tipo_entrada = 'recebimento_avulso'
     and a.valor = 3419.19 and a.conta_bancaria_prevista_id is null
     and coalesce(a.data_pagamento, a.data_prevista_pagamento) between date '2026-12-18' and date '2026-12-20'
     and not exists (select 1 from public.movimentacao_conta_prevista m
                      where m.origem_tipo in ('avulsa', 'recorrente') and m.origem_id = a.id);
  if coalesce(cardinality(v_avulsas), 0) <> 1 then
    raise exception 'Esperava 1 recebimento avulso, achei %. Nada mudou.', coalesce(cardinality(v_avulsas), 0);
  end if;

  insert into public.movimentacao_conta_prevista (origem_tipo, origem_id, tenant_id, conta_bancaria_id, escolhida_por, escolhida_em)
  select 'titulo', x, v_tenant, v_destino, c_quem, now() from unnest(v_ids) x
  union all
  select 'avulsa', x, v_tenant, v_destino, c_quem, now() from unnest(v_avulsas) x;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  select v_tenant, o, x::text, 'movimentacao.conta_prevista_alterada', c_quem,
         jsonb_build_object('de', null, 'para', v_destino, 'origem', 'migration 20261229150001')
    from (select 'titulo' as o, unnest(v_ids) as x union all select 'avulsa', unnest(v_avulsas)) q;
end
$$;
