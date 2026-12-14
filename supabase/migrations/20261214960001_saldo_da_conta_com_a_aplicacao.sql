-- O saldo da conta inteira na Conciliação: a corrente mais a aplicação
-- automática do par, em todo dia do extrato (decisão 310, 14/12/2026).
--
-- Por quê:
--   * No Santander (e no BB), o banco varre a corrente para a aplicação
--     automática no fim de cada dia ("APLICACAO CONTAMAX" / "RESGATE CONTAMAX
--     AUTOMATICO", "BB RENDE FACIL"). A corrente fecha o dia em R$ 0,00 e a tela
--     mostrava "Saldo no banco R$ 0,00": o dinheiro está na aplicação, que é a
--     mesma conta na prática. O Tiago pediu o saldo da conta inteira, com a
--     divisão embaixo (opção 1 do protótipo de 14/12).
--   * O par já existe desde a decisão 249 (`contas_bancarias.conta_corrente_id`
--     na aplicação). A aplicação NÃO tem extrato importado (o financeiro não
--     consegue o OFX dela). O saldo dela "pelo banco" sai do próprio extrato da
--     corrente: as linhas que as regras de transferência para a aplicação
--     reconhecem (`extrato_regras.conta_destino_id`, o mesmo "começa com" do
--     motor). Conferido na California Santander de 01/12 a 09/12: a ContaMax
--     pelo extrato da corrente bate centavo a centavo com a ContaMax no sistema.
--   * O protótipo também mostra o saldo no fim de TODO dia, inclusive os dos
--     meses fechados (só consulta) e o dia em andamento, que é onde a tela abre.
--
-- O que nasce (só leitura, nada é gravado; as funções antigas ficam como estão):
--   * _aplicacao_do_par_nos_dias(conta, dias[]): por dia, a(s) aplicação(ões)
--     do par, pelo banco e pelo sistema. Interna (só as duas abaixo a chamam).
--       sistema(d) = saldo inicial da aplicação + lançamentos dela (do início
--                    dela até d) + cauda do histórico dela até d. É a mesma conta
--                    do _condicoes_do_fechamento.
--       banco(d)   = sistema(d) − as pernas das transferências entre a corrente e
--                    a aplicação + o oposto das linhas do extrato da corrente que
--                    as regras levam à aplicação. Ou seja: o que o sistema tem,
--                    com as varreduras trocadas pelo que o banco mostrou. O que
--                    não é varredura (rendimento lançado, transferência com outra
--                    conta) vale igual dos dois lados, porque não há outro
--                    extrato para comparar.
--   * saldos_dos_dias_da_conta(conta): o saldo de cada dia do extrato da conta,
--     do início dela até o último dia com linha (o em andamento entra), com a
--     aplicação do par em `aplicacao` ({nome, banco, sistema}, nulo sem par).
--     saldo_banco, saldo_sistema e diferenca continuam sendo os da corrente
--     sozinha: o fechamento e os avisos de saldo seguem olhando a corrente.
--     Mesma conta da saldos_dos_dias_em_aberto (numa passada, CTEs materialized,
--     caso 6 de docs/PERFORMANCE.md), sem o corte do período aberto.
--   * saldo_da_aplicacao_do_par(conta, ate): a aplicação num dia (sem dia, o
--     último dia completo dos extratos, o mesmo da saldos_banco_e_conciliado),
--     para a faixa "Saldo atual no banco / no sistema" das abas da conta.
--
-- Fica de fora: o rendimento da aplicação não vem no extrato da corrente. Até
-- ser lançado, o total fica abaixo do saldo do aplicativo do banco (pendência da
-- decisão 249). A diferença banco × sistema não acusa isso (não há outra fonte).

create or replace function public._aplicacao_do_par_nos_dias(p_conta_id uuid, p_dias date[])
returns table (data date, nome text, banco numeric, sistema numeric)
-- plpgsql, não sql: como função sql (security definer, sem inline) o plano
-- saía genérico e levava ~78 ms na Santander; a mesma consulta com plano
-- próprio leva ~13 ms.
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  return query
  with aps as materialized (
    select a.id, a.nome, a.saldo_inicial, a.saldo_inicial_data
      from public.contas_bancarias a
      join public.contas_bancarias c on c.id = p_conta_id and c.tenant_id = a.tenant_id
     where a.conta_corrente_id = p_conta_id
  ),
  ate as (select max(d) as d from unnest(p_dias) d),
  lancamentos as materialized (
    select f.data_movimento as data,
           sum(case when f.natureza = 'entrada' then f.valor else -f.valor end) as v,
           sum(case when t.id is null then 0
                    when f.natureza = 'entrada' then f.valor else -f.valor end) as pernas
      from public.lancamentos_financeiros f
      join aps a on a.id = f.conta_bancaria_id
      left join public.transferencias_contas t
        on t.id = f.transferencia_id
       and ((t.conta_origem_id = p_conta_id and t.conta_destino_id = a.id)
         or (t.conta_origem_id = a.id and t.conta_destino_id = p_conta_id))
     where f.data_movimento >= a.saldo_inicial_data
       and f.data_movimento <= (select d from ate)
     group by f.data_movimento
  ),
  historico as materialized (
    select h.data, sum(h.valor) as v
      from aps a
      cross join lateral public._historico_cauda_da_conta(a.id, null, (select d from ate)) h
     group by h.data
  ),
  -- As regras da corrente que levam à aplicação, já normalizadas como o
  -- "normalizar" do motor (lib/conciliacao/ofx.ts): sem acento, em
  -- maiúsculas, espaços juntos ("BB RENDE FÁCIL" casa com "BB RENDE FACIL").
  regras as materialized (
    select a.saldo_inicial_data as desde,
           translate(upper(regexp_replace(btrim(r.padrao), '\s+', ' ', 'g')), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'AAAAAEEEEIIIIOOOOOUUUUC') as padrao,
           translate(upper(left(btrim(r.padrao), 3)), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'AAAAAEEEEIIIIOOOOOUUUUC') as inicio
      from public.extrato_regras r
      join aps a on a.id = r.conta_destino_id
     where r.conta_bancaria_id = p_conta_id
       and r.ativa
  ),
  -- As varreduras: as linhas do extrato da corrente que começam como uma
  -- regra. As três primeiras letras filtram antes da comparação inteira
  -- (a expressão regular em toda linha custava ~100 ms na Santander).
  varreduras as materialized (
    select l.data, sum(l.valor) as v
      from public.extrato_linhas l
     where l.conta_bancaria_id = p_conta_id
       and l.data <= (select d from ate)
       and l.data >= (select min(g.desde) from regras g)
       and exists (
         select 1
           from regras g
          where l.data >= g.desde
            and translate(upper(left(btrim(coalesce(l.historico, '')), 3)), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'AAAAAEEEEIIIIOOOOOUUUUC') = g.inicio
            and starts_with(translate(upper(regexp_replace(btrim(coalesce(l.historico, '')), '\s+', ' ', 'g')), 'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ', 'AAAAAEEEEIIIIOOOOOUUUUC'), g.padrao)
       )
     group by l.data
  ),
  por_dia as (
    select d.d as data,
           (select sum(a.saldo_inicial) from aps a)
             + coalesce((select sum(x.v) from lancamentos x where x.data <= d.d), 0)
             + coalesce((select sum(x.v) from historico x where x.data <= d.d), 0) as sistema,
           coalesce((select sum(x.pernas) from lancamentos x where x.data <= d.d), 0) as pernas,
           coalesce((select sum(x.v) from varreduras x where x.data <= d.d), 0) as varrido
      from unnest(p_dias) d(d)
  )
  select p.data,
         (select string_agg(a.nome, ' + ' order by a.nome) from aps a),
         round(p.sistema - p.pernas - p.varrido, 2),
         round(p.sistema, 2)
    from por_dia p
   where exists (select 1 from aps);
end;
$$;

revoke all on function public._aplicacao_do_par_nos_dias(uuid, date[]) from public, anon, authenticated;

create or replace function public.saldos_dos_dias_da_conta(p_conta_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_conta       contas_bancarias%rowtype;
  v_ultimo      date;
  v_saldo_banco numeric;
  v_saldo_em    date;
  v_banco_base  numeric;
begin
  select * into v_conta from public.contas_bancarias where id = p_conta_id;
  if not found then raise exception 'Conta bancária não encontrada.'; end if;
  perform public._exige_financeiro_conciliacao(v_conta.tenant_id);

  select max(l.data) into v_ultimo
    from public.extrato_linhas l
   where l.conta_bancaria_id = p_conta_id;
  if v_ultimo is null then
    return '[]'::jsonb;
  end if;

  -- O saldo do banco parte do mesmo ponto do _condicoes_do_fechamento.
  select i.saldo_banco, i.saldo_em into v_saldo_banco, v_saldo_em
    from public.extrato_importacoes i
   where i.conta_bancaria_id = p_conta_id and i.saldo_banco is not null and i.saldo_em is not null
   order by i.saldo_em desc, i.created_at desc
   limit 1;
  if v_saldo_banco is not null then
    v_banco_base := v_saldo_banco
      - coalesce((select sum(valor) from public.extrato_linhas
                   where conta_bancaria_id = p_conta_id and data <= v_saldo_em), 0);
  end if;

  return coalesce((
    with dias as materialized (
      select distinct l.data
        from public.extrato_linhas l
       where l.conta_bancaria_id = p_conta_id
         and l.data >= v_conta.saldo_inicial_data
    ),
    extrato as materialized (
      select e.data, sum(e.valor) as v
        from public.extrato_linhas e
       where e.conta_bancaria_id = p_conta_id
       group by e.data
    ),
    lancamentos as materialized (
      select f.data_movimento as data,
             sum(case when f.natureza = 'entrada' then f.valor else -f.valor end) as v
        from public.lancamentos_financeiros f
       where f.conta_bancaria_id = p_conta_id
         and f.data_movimento >= v_conta.saldo_inicial_data
         and f.data_movimento <= v_ultimo
       group by f.data_movimento
    ),
    historico as materialized (
      select h.data, sum(h.valor) as v
        from public._historico_cauda_da_conta(p_conta_id, null, v_ultimo) h
       group by h.data
    ),
    aplicacao as materialized (
      select a.data, a.nome, a.banco, a.sistema
        from public._aplicacao_do_par_nos_dias(p_conta_id, (select array_agg(d.data) from dias d)) a
    ),
    por_dia as (
      select d.data,
             case when v_saldo_banco is null then null
                  else v_banco_base + coalesce((select sum(x.v) from extrato x where x.data <= d.data), 0)
             end as banco,
             v_conta.saldo_inicial
               + coalesce((select sum(x.v) from lancamentos x where x.data <= d.data), 0)
               + coalesce((select sum(x.v) from historico x where x.data <= d.data), 0) as sistema
        from dias d
    )
    select jsonb_agg(jsonb_build_object(
             'data', p.data,
             'saldo_banco', round(p.banco, 2),
             'saldo_sistema', round(p.sistema, 2),
             'diferenca', case when p.banco is null then null else round(p.banco - p.sistema, 2) end,
             'aplicacao', case when a.data is null then null
                               else jsonb_build_object('nome', a.nome, 'banco', a.banco, 'sistema', a.sistema) end)
           order by p.data)
      from por_dia p
      left join aplicacao a on a.data = p.data
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.saldos_dos_dias_da_conta(uuid) from public, anon;
grant execute on function public.saldos_dos_dias_da_conta(uuid) to authenticated;

create or replace function public.saldo_da_aplicacao_do_par(p_conta_id uuid, p_ate date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tenant uuid;
  v_ate    date := p_ate;
  v_r      jsonb;
begin
  select tenant_id into v_tenant from public.contas_bancarias where id = p_conta_id;
  if v_tenant is null then return null; end if;
  perform public._exige_financeiro_conciliacao(v_tenant);
  -- Sem dia: o último dia completo dos extratos, o mesmo da faixa
  -- (saldos_banco_e_conciliado), para a tela pedir as duas juntas.
  if v_ate is null then
    select max(public._dia_completo_da_importacao(i.periodo_fim, i.gerado_em)) into v_ate
      from public.extrato_importacoes i
     where i.conta_bancaria_id = p_conta_id;
  end if;
  if v_ate is null then return null; end if;
  select jsonb_build_object('ate', v_ate, 'nome', a.nome, 'banco', a.banco, 'sistema', a.sistema) into v_r
    from public._aplicacao_do_par_nos_dias(p_conta_id, array[v_ate]) a;
  return v_r;
end;
$$;

revoke all on function public.saldo_da_aplicacao_do_par(uuid, date) from public, anon;
grant execute on function public.saldo_da_aplicacao_do_par(uuid, date) to authenticated;

comment on function public.saldos_dos_dias_da_conta(uuid) is
  'Decisão 310: o saldo de cada dia do extrato da conta (banco e sistema da corrente), do início dela ao último dia com linha, com a aplicação automática do par em "aplicacao".';
comment on function public.saldo_da_aplicacao_do_par(uuid, date) is
  'Decisão 310: a aplicação automática do par (decisão 249) num dia, pelo banco (varreduras do extrato da corrente) e pelo sistema.';
