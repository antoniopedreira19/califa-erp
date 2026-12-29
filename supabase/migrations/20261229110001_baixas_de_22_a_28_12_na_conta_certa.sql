-- Passa para a California Santander os 74 pagamentos de 22 a 28/12/2026 que o
-- financeiro lançou em 29/12 na "Santander ContaMax California" (confirmado
-- pelo Gustavo em 29/12/2026: "todas são de fato da conta corrente, e não da
-- contamax/aplicação").
--
-- Por quê: a ContaMax é a aplicação automática da corrente (a varredura do fim
-- do dia, decisão 249); nenhum pagamento sai dela. É o mesmo engano corrigido
-- em 14/12 pela migration 20261214301001 (92 baixas). Prova no extrato: em
-- 22/12, o último dia importado, a soma das baixas de 13 fornecedores é igual,
-- ao centavo, a uma linha pendente do banco na California Santander.
--
-- Muda só a conta: valor, data, forma, retenção, juros e o vínculo com a PP
-- ficam como estão. O que muda junto: a conta guardada na avulsa AV-01495.
-- São 72 baixas de PP (326.418,42), 1 de avulsa (10,00) e 1 de juros (55,06),
-- que é de uma das 72. A ligação com as linhas do banco vem depois, pela
-- Conciliação.
--
-- Trava: só muda se achar exatamente os 74 (soma 326.483,48), lançados por uma
-- pessoa só em 29/12, sem linha do banco, sem conciliação na mão, sem estorno
-- e sem ligação com a planilha, e sem fechamento ativo nas duas contas.

do $$
declare
  v_tenant    uuid;
  v_contamax  uuid;
  v_corrente  uuid;
  v_ids       uuid[];
  v_n         integer;
  v_soma      numeric;
  v_quem      integer;
  v_avulsas   integer;
begin
  select id into v_tenant from public.tenants where slug = 'agencia-california';
  select id, conta_corrente_id into v_contamax, v_corrente
    from public.contas_bancarias
   where tenant_id = v_tenant and nome = 'Santander ContaMax California';
  if v_contamax is null
     or (select nome from public.contas_bancarias where id = v_corrente) is distinct from 'California Santander' then
    raise exception 'Contas não encontradas: nada mudado.';
  end if;
  if (select count(distinct empresa_contabil_id) from public.contas_bancarias where id in (v_contamax, v_corrente)) <> 1 then
    raise exception 'As contas não são da mesma empresa contábil: nada mudado.';
  end if;
  if exists (select 1 from public.conciliacao_fechamentos where ativo and conta_bancaria_id in (v_contamax, v_corrente)) then
    raise exception 'Uma das contas está fechada: nada mudado.';
  end if;

  select array_agg(f.id), count(*), sum(f.valor), count(distinct f.criado_por)
    into v_ids, v_n, v_soma, v_quem
    from public.lancamentos_financeiros f
   where f.tenant_id = v_tenant
     and f.conta_bancaria_id = v_contamax
     and f.origem in ('pp_baixa', 'avulsa_baixa', 'juros_baixa')
     and f.natureza = 'saida'
     and (f.created_at at time zone 'America/Sao_Paulo')::date = date '2026-12-29'
     and f.data_movimento between date '2026-12-22' and date '2026-12-28'
     and f.extrato_linha_id is null
     and f.estorno_de_lancamento_id is null;

  if v_n <> 74 or v_soma <> 326483.48 or v_quem <> 1 then
    raise exception 'As baixas na ContaMax não estão como esperado (achadas %, soma %): nada mudado.', v_n, v_soma;
  end if;
  if exists (select 1 from public.lancamentos_financeiros x where x.estorno_de_lancamento_id = any (v_ids))
     or exists (select 1 from public.lancamentos_financeiros j where j.juros_de_lancamento_id = any (v_ids) and not (j.id = any (v_ids)))
     or exists (select 1 from public.conciliacoes_manuais m where m.lancamento_id = any (v_ids))
     or exists (select 1 from public.historico_movimento_baixas b where b.lancamento_id = any (v_ids)) then
    raise exception 'Alguma baixa tem estorno, juros à parte, conciliação ou ligação com a planilha: nada mudado.';
  end if;

  update public.lancamentos_financeiros set conta_bancaria_id = v_corrente where id = any (v_ids);

  update public.contas_avulsas a
     set conta_bancaria_baixa_id = v_corrente
   where a.conta_bancaria_baixa_id = v_contamax
     and a.id in (select conta_avulsa_id from public.lancamentos_financeiros where id = any (v_ids) and origem = 'avulsa_baixa');
  get diagnostics v_avulsas = row_count;
  if v_avulsas <> 1 then
    raise exception 'A avulsa não está como esperado (% mudadas): nada mudado.', v_avulsas;
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_tenant, 'conta_bancaria', v_corrente::text, 'lancamento_financeiro.conta_corrigida', '1545b5db-fefc-48d8-b906-41f18268cb08',
          jsonb_build_object('origem', 'migration 20261229110001', 'de', v_contamax, 'para', v_corrente,
                             'quantidade', v_n, 'soma', v_soma, 'lancamentos', to_jsonb(v_ids)));
end $$;
