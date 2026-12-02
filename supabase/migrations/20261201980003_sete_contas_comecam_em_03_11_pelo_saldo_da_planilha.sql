-- =============================================================================
-- 20261201980003 — As sete contas sem saldo do banco começam em 03/11, pelo
-- saldo da planilha de 02/11 (decisão 211; 01/12/2026)
-- =============================================================================
-- As oito contas do recomeço de 03/11 têm o saldo inicial do extrato do banco
-- (saldo_inicial_do_banco) e o Extrato antes do início. Sete contas ficaram de
-- fora, com saldo inicial R$ 0,00 sem conferir o banco e início em 11/09 ou
-- 01/10: XP California, XP GoCrazy, Bradesco California, Paypal California,
-- BB GoCrazy, BB Americas e Fundo Fixo California. Nenhuma tem extrato no
-- sistema; o saldo delas no sistema saía errado (XP California −1,65 mi, XP
-- GoCrazy −2,50 mi), porque as transferências de outubro entravam sem o saldo
-- de antes.
--
-- Conferência de 01/12: o saldo da própria planilha (Fin de 01/12, coluna
-- Saldo da aba) em 02/11 bate no centavo com o do sistema (abertura +
-- histórico + lançamentos até 02/11) em seis delas. No Paypal, a baixa da
-- parcela 3 da NF 6539 (16/09) conta junto com a linha da planilha do mesmo
-- dia; com o início em 03/11 ela passa a ser antes do início e é ligada à
-- linha pela tela (decisão 270), e o Paypal fecha em zero.
--
-- Decidido pelo Tiago em 01/12 ("Sim, com a planilha"): as sete começam em
-- 03/11, como as outras oito, com o saldo da planilha em 02/11. O valor vem da
-- planilha, não do extrato; a marca saldo_inicial_do_banco liga o Extrato
-- antes do início, e o extrato do banco, quando chegar, confirma o saldo (a
-- diferença, se houver, aparece no ajuste de abertura).
--
-- Trava: só muda a conta que ainda está com saldo inicial R$ 0,00, sem a
-- marca e com o início esperado; se não forem exatamente as sete, nada muda.
-- Auditoria igual à da tela de contas bancárias, com a marca da migration.
-- =============================================================================

do $$
declare
  c_migration constant text := '20261201980003';
  c_uid       constant uuid := '3a933b18-156d-48b3-b100-a8099292b1c2';
  v_tenant    uuid := 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';
  r           record;
  v_n         int := 0;
begin
  for r in
    select x.id, x.saldo, x.inicio_antes, c.nome, c.saldo_inicial, c.saldo_inicial_data
      from (values
        ('f2ba0be3-65a9-4199-9a69-9cc57d933811'::uuid,  214409.07::numeric, date '2026-09-11'), -- XP California
        ('b38bc278-8aa4-4169-97d0-da484abcd342'::uuid, 4686213.77::numeric, date '2026-09-11'), -- XP GoCrazy
        ('6afddd27-f3e7-4e2c-8a3f-32274d70cbde'::uuid,  215026.86::numeric, date '2026-10-01'), -- BB Americas
        ('2a1f111a-fb1f-425e-bb3f-2c96b3e1d894'::uuid,   48825.54::numeric, date '2026-09-11'), -- BB GoCrazy
        ('18591f4e-ff98-4d3e-a023-756d16d6ecdf'::uuid,   45177.39::numeric, date '2026-10-01'), -- Fundo Fixo California
        ('75daf648-4d9c-470b-b1b2-ccf93b164363'::uuid,    3849.79::numeric, date '2026-09-11'), -- Bradesco California
        ('4dde141e-3f87-4368-9771-d897f8203ed1'::uuid,       0.00::numeric, date '2026-09-11')  -- Paypal California
      ) as x(id, saldo, inicio_antes)
      join public.contas_bancarias c on c.id = x.id
     where c.tenant_id = v_tenant
       and c.saldo_inicial = 0
       and not c.saldo_inicial_do_banco
       and c.saldo_inicial_data = x.inicio_antes
  loop
    update public.contas_bancarias
       set saldo_inicial = r.saldo,
           saldo_inicial_data = date '2026-11-03',
           saldo_inicial_do_banco = true,
           updated_at = now()
     where id = r.id;

    insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
    values (v_tenant, 'conta_bancaria', r.id::text, 'conta_bancaria.atualizada', c_uid,
            jsonb_build_object(
              'campos', jsonb_build_array('saldo_inicial', 'saldo_inicial_data', 'saldo_inicial_do_banco'),
              'saldo_inicial_antes', r.saldo_inicial, 'saldo_inicial_depois', r.saldo,
              'inicio_antes', r.saldo_inicial_data, 'inicio_depois', date '2026-11-03',
              'origem_do_saldo', 'saldo da planilha financeira em 02/11/2026 (Fin de 01/12)',
              'migration', c_migration));
    v_n := v_n + 1;
  end loop;

  if v_n <> 7 then
    raise exception 'Esperava 7 contas para começar em 03/11, achei %. Nada mudou.', v_n;
  end if;
end;
$$;
