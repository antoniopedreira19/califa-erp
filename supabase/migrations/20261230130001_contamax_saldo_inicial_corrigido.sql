-- =============================================================================
-- Santander ContaMax California: saldo inicial de 03/11/2026
-- =============================================================================
-- Pedido do Gustavo em 30/12/2026: o saldo inicial da California Santander
-- passa de R$ 414.229,23 para R$ 413.479,15 (R$ 750,08 a menos).
--
-- O valor fica na aplicação automática (Santander ContaMax California): a
-- corrente começa em R$ 0,00, e a tela mostra as duas como uma conta só
-- (decisão 370). O valor antigo veio da migration 20261106900001 e bate com a
-- planilha financeira de 01/12 (docs/divergencias-sistema-planilha.md). O novo
-- foi informado pelo Gustavo; no sistema não há movimento de R$ 750,08 que
-- explique a diferença.
--
-- Efeito: o saldo da ContaMax, e o das duas somadas, cai R$ 750,08 em todos os
-- dias desde 03/11. Nenhum lançamento muda.
--
-- DESTRUTIVA (sobrescreve o saldo inicial de conta com lançamento, que a tela
-- não deixa trocar). Só muda se o valor atual ainda for o de antes, sem
-- fechamento ativo nem saldo informado em nenhuma das duas contas.
-- =============================================================================

do $$
declare
  c_antes  constant numeric := 414229.23;
  c_depois constant numeric := 413479.15;
  v_conta  public.contas_bancarias%rowtype;
begin
  select c.* into v_conta
    from public.contas_bancarias c
    join public.tenants t on t.id = c.tenant_id
   where t.slug = 'agencia-california'
     and c.id = '82ff921c-a54b-4844-af40-f6eedb88eb00'
     for update of c;
  if not found then
    raise exception 'Conta não encontrada. Nada mudou.';
  end if;
  if v_conta.saldo_inicial <> c_antes or v_conta.saldo_inicial_data <> date '2026-11-03' then
    raise exception 'O saldo inicial já não é o esperado (% em %). Nada mudou.', v_conta.saldo_inicial, v_conta.saldo_inicial_data;
  end if;
  if exists (select 1 from public.conciliacao_fechamentos f where f.conta_bancaria_id in (v_conta.id, v_conta.conta_corrente_id) and f.ativo)
     or exists (select 1 from public.saldos_informados s where s.conta_bancaria_id in (v_conta.id, v_conta.conta_corrente_id)) then
    raise exception 'A conta já tem fechamento ou saldo informado. Nada mudou.';
  end if;

  update public.contas_bancarias
     set saldo_inicial = c_depois, updated_at = now()
   where id = v_conta.id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (
    v_conta.tenant_id, 'conta_bancaria', v_conta.id::text, 'conta_bancaria.atualizada', '1545b5db-fefc-48d8-b906-41f18268cb08',
    jsonb_build_object(
      'nome', v_conta.nome,
      'saldo_inicial_antes', c_antes,
      'saldo_inicial_depois', c_depois,
      'motivo', 'Saldo inicial de 03/11/2026 informado pelo Gustavo em 30/12/2026 (R$ 750,08 a menos).',
      'migration', '20261230130001'
    )
  );
end
$$;
