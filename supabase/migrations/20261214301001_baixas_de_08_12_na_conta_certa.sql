-- Passa para a California Santander as 92 baixas de PP de 04 a 08/12/2026 que
-- o financeiro lançou em 08/12 na "Santander ContaMax California" (decisão
-- 301; autorizado pelo Tiago em 14/12/2026: "Sim, os dois").
--
-- Por quê: a ContaMax é a conta da aplicação automática (a varredura do fim do
-- dia); nenhum pagamento a fornecedor sai dela. O banco pagou essas PPs pela
-- California Santander (as linhas "PAGFOR PIX" de 04, 07 e 08/12 estão lá, e a
-- planilha do financeiro de 13/12 cita as mesmas PPs nesses dias). Na conta
-- errada, as baixas não acham a linha do banco, as linhas ficam pendentes e o
-- saldo da ContaMax no sistema fica R$ 313.892,73 abaixo do real.
--
-- Muda só a conta: valor, data, forma, retenções e o vínculo com a PP ficam
-- como estão. As duas contas são da mesma empresa contábil. Sem fechamento da
-- conciliação ativo em nenhuma das duas. A ligação com as linhas do banco vem
-- depois, pela Conciliação (conciliarLinha), como sempre.
--
-- Trava: só muda se achar exatamente as 92 (soma 313.892,73), todas sem linha
-- do banco, sem juros, sem estorno e sem ligação com a planilha.

do $$
declare
  v_contamax uuid;
  v_santander uuid;
  v_tenant uuid := 'd2a02c10-9c7e-4157-8dd5-84bbf5a7044c';
  v_ids uuid[];
  v_n integer;
  v_soma numeric;
begin
  select id into v_contamax from public.contas_bancarias where tenant_id = v_tenant and nome = 'Santander ContaMax California';
  select id into v_santander from public.contas_bancarias where tenant_id = v_tenant and nome = 'California Santander';
  if v_contamax is null or v_santander is null then
    raise exception 'Contas não encontradas: nada mudado.';
  end if;
  if (select count(distinct empresa_contabil_id) from public.contas_bancarias where id in (v_contamax, v_santander)) <> 1 then
    raise exception 'As contas não são da mesma empresa contábil: nada mudado.';
  end if;

  select array_agg(f.id), count(*), sum(f.valor)
    into v_ids, v_n, v_soma
    from public.lancamentos_financeiros f
   where f.tenant_id = v_tenant
     and f.conta_bancaria_id = v_contamax
     and f.origem = 'pp_baixa'
     and f.criado_por::text like '0df449af%'
     and f.created_at::date = date '2026-12-08'
     and f.data_movimento between date '2026-12-04' and date '2026-12-08'
     and f.extrato_linha_id is null
     and f.estorno_de_lancamento_id is null;

  if v_n <> 92 or v_soma <> 313892.73 then
    raise exception 'As baixas na ContaMax não estão como esperado (achadas %, soma %): nada mudado.', v_n, v_soma;
  end if;
  if exists (select 1 from public.lancamentos_financeiros j where j.juros_de_lancamento_id = any (v_ids))
     or exists (select 1 from public.lancamentos_financeiros x where x.estorno_de_lancamento_id = any (v_ids))
     or exists (select 1 from public.historico_movimento_baixas b where b.lancamento_id = any (v_ids)) then
    raise exception 'Alguma baixa tem juros, estorno ou ligação com a planilha: nada mudado.';
  end if;

  update public.lancamentos_financeiros set conta_bancaria_id = v_santander where id = any (v_ids);

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_tenant, 'conta_bancaria', v_santander::text, 'lancamento_financeiro.conta_corrigida',
          '3a933b18-156d-48b3-b100-a8099292b1c2',
          jsonb_build_object('origem', 'migration 20261214301001', 'decisao', 301, 'de', v_contamax, 'para', v_santander,
                             'quantidade', v_n, 'soma', v_soma, 'lancamentos', to_jsonb(v_ids)));
end $$;
