-- =============================================================================
-- BB Rende Fácil California: o rendimento de outubro entra no saldo inicial
-- =============================================================================
-- Pedido do Gustavo em 29/12/2026: o saldo inicial de 03/11 passa de
-- R$ 595.978,67 para R$ 595.999,84, com os R$ 21,17 de rendimento da aplicação
-- automática de outubro na base da conciliação.
--
-- Prova: a migration 20261106900001 montou o saldo com as aplicações e os
-- resgates de outubro e avisou que faltava o rendimento. A DIV-079 mostra os
-- R$ 21,17 de 31/10 na planilha; a linha foi para o "só DRE", que conta no
-- resultado e não no saldo. Por isso esta troca não cria lançamento: um
-- rendimento lançado contaria duas vezes no DRE.
--
-- Efeito: o saldo do Rende Fácil sobe R$ 21,17 em todos os dias desde 03/11.
-- A corrente (BB California) não muda.
--
-- DESTRUTIVA (sobrescreve o saldo inicial de conta com lançamento, que a tela
-- não deixa trocar). Só muda se o valor atual ainda for o de antes, sem
-- fechamento ativo nem saldo informado.
-- =============================================================================

do $$
declare
  c_antes  constant numeric := 595978.67;
  c_depois constant numeric := 595999.84;
  v_conta  public.contas_bancarias%rowtype;
begin
  select c.* into v_conta
    from public.contas_bancarias c
    join public.tenants t on t.id = c.tenant_id
   where t.slug = 'agencia-california'
     and c.id = '3b25fc6b-e48a-4616-9ead-fd98318ad7c2'
     for update of c;
  if not found then
    raise exception 'Conta não encontrada. Nada mudou.';
  end if;
  if v_conta.saldo_inicial <> c_antes or v_conta.saldo_inicial_data <> date '2026-11-03' then
    raise exception 'O saldo inicial já não é o esperado (% em %). Nada mudou.', v_conta.saldo_inicial, v_conta.saldo_inicial_data;
  end if;
  if exists (select 1 from public.conciliacao_fechamentos f where f.conta_bancaria_id = v_conta.id and f.ativo)
     or exists (select 1 from public.saldos_informados s where s.conta_bancaria_id = v_conta.id) then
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
      'motivo', 'Rendimento da aplicação automática de outubro (R$ 21,17, DIV-079) na base da conciliação. Pedido do Gustavo em 29/12/2026.',
      'migration', '20261229140001'
    )
  );
end
$$;
