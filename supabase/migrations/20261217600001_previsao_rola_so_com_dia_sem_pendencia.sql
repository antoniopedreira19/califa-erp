-- ---------------------------------------------------------------------------
-- A previsão rola só com o dia sem pendência, no a receber e no a pagar
-- (decisão 326, 17/12/2026).
--
-- Antes: a rotina diária (`rolar_previsao_de_titulos_vencidos`, 31/08/2026)
-- rolava a previsão do título A RECEBER vencido para o mesmo dia da semana
-- seguinte, até cair em hoje ou depois. Não olhava o banco: o caso da NF 6446
-- (TNT-1001/26) recebeu a TED em 11/12, e como a linha ainda não estava
-- conciliada a previsão rolou de 14/12 para 21/12. O fluxo de caixa contava
-- de novo uma entrada que já estava no banco, e a lista da conciliação
-- perdia o título (fora dos ± 7 dias). O a pagar não rolava nunca.
--
-- Regra do Tiago (17/12/2026):
--   1. A previsão só rola depois que o DIA DELA estiver sem pendência no
--      banco: o extrato cobre o dia por inteiro e não sobrou linha do banco
--      pendente (sem lançamento e não ignorada) até ele. Aí o dinheiro não
--      entrou (ou não saiu) mesmo, e o título está atrasado de verdade.
--      Enquanto o dia não é conciliado, a previsão fica parada.
--   2. Vale para os dois lados: títulos a receber, parcelas de PP,
--      parcelas de desembolso e lançamentos avulsos.
--   3. As contas que contam: a conta prevista do título, quando ele tem; se
--      não tem (PP, desembolso e a receber não guardam), todas as contas da
--      empresa do título que já receberam extrato. O dia precisa estar sem
--      pendência em TODAS: o pagamento pode ter passado por qualquer uma.
--      Sem conta com extrato, a previsão não rola.
--   4. A forma de rolar é a de sempre: o mesmo dia da semana, semana a
--      semana, até cair em hoje ou depois. Previsão igual a hoje não rola.
--   5. Nada volta para trás: as previsões que já rolaram ficam como estão.
--
-- Fora da regra: o que vai para a fatura do cartão (sai na fatura, não no
-- banco), a fatura do cartão (não tem previsão, só vencimento), o estorno de
-- verba e as guias de imposto. E, até o Tiago decidir, a ocorrência de
-- RECORRÊNCIA (custo fixo): em 17/12/2026 eram 76 ocorrências de 08/11 a
-- 08/12 sem pagamento em dias já conciliados (R$ 186 mil). Rolar somaria cada
-- uma à ocorrência do mês seguinte no fluxo de caixa; a ocorrência passada
-- sem pagamento é mais provavelmente sobra ou erro de lançamento do que
-- atraso. Ficam como estão hoje (não rolam).
--
-- `inadimplente_desde` continua como era: marcado no dia seguinte ao
-- vencimento, independente da rolagem.
--
-- A rotina por tenant (`rolar_previsoes_vencidas(p_tenant)`) existe para
-- testar no Sandbox sem mexer na produção; o cron continua chamando
-- `rolar_previsao_de_titulos_vencidos()`, agora um envelope para todos.
--
-- Mudança: substitui a função da rotina (comportamento novo no a receber e
-- passa a escrever `data_pagamento` nas tabelas do a pagar, a partir do
-- próximo cron). Confirmada pelo Tiago em 17/12/2026 ("Pode implementar",
-- depois de escolher "dia sem pendência").
-- ---------------------------------------------------------------------------

-- Até onde a conta está sem pendência: o último dia completo dos extratos
-- importados (`_dia_completo_da_importacao`, a mesma do fechamento) ou a
-- véspera da primeira linha pendente, o que vier antes. Nula sem extrato.
create or replace function public._conta_sem_pendencia_ate(p_conta_id uuid)
returns date
language sql
stable
security definer
set search_path to 'public'
as $function$
  with completo as (
    select max(public._dia_completo_da_importacao(i.periodo_fim, i.gerado_em)) as d
      from public.extrato_importacoes i
     where i.conta_bancaria_id = p_conta_id
  ),
  pendente as (
    select min(l.data) as d
      from public.extrato_linhas l
      join public.contas_bancarias c on c.id = l.conta_bancaria_id
      cross join completo
     where l.conta_bancaria_id = p_conta_id
       and l.data >= coalesce(c.saldo_inicial_data, l.data)
       and l.data <= completo.d
       and l.ignorada_em is null
       and not exists (select 1 from public.lancamentos_financeiros f where f.extrato_linha_id = l.id)
       and not exists (select 1 from public.historico_movimentos h where h.extrato_linha_id = l.id)
  )
  select case
    when completo.d is null then null
    when pendente.d is null then completo.d
    else least(completo.d, pendente.d - 1)
  end
  from completo, pendente;
$function$;

comment on function public._conta_sem_pendencia_ate(uuid) is
  'Decisao 326: o ultimo dia da conta sem pendencia no banco (extrato completo e nenhuma linha pendente ate ele). Nula sem extrato. Usada pela rolagem da previsao.';

revoke all on function public._conta_sem_pendencia_ate(uuid) from public;
revoke all on function public._conta_sem_pendencia_ate(uuid) from anon;
revoke all on function public._conta_sem_pendencia_ate(uuid) from authenticated;

-- ---------------------------------------------------------------------------

create or replace function public.rolar_previsoes_vencidas(p_tenant uuid default null)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_hoje    date := current_date;
  v_tocados integer := 0;
  v_n       integer;
begin
  -- Até onde cada conta com extrato está sem pendência, e por empresa o dia
  -- mais antigo entre as contas dela (o pagamento pode ter passado por
  -- qualquer uma). Duas chamadas na mesma transação não colidem.
  drop table if exists _ate_da_conta;
  drop table if exists _ate_da_empresa;
  create temp table _ate_da_conta on commit drop as
    select c.id as conta_id, c.empresa_id, public._conta_sem_pendencia_ate(c.id) as ate
      from public.contas_bancarias c
     where (p_tenant is null or c.tenant_id = p_tenant)
       and exists (select 1 from public.extrato_importacoes i where i.conta_bancaria_id = c.id);

  create temp table _ate_da_empresa on commit drop as
    select empresa_id, case when bool_and(ate is not null) then min(ate) end as ate
      from _ate_da_conta
     where empresa_id is not null
     group by empresa_id;

  -- 1. A receber: a marca de inadimplência, como sempre (não depende do banco).
  update public.titulos_receber t
     set inadimplente_desde = t.data_vencimento + 1
   where t.status = 'em_aberto'
     and t.pago_em is null
     and t.data_vencimento < v_hoje
     and t.inadimplente_desde is null
     and (p_tenant is null or t.tenant_id = p_tenant);
  get diagnostics v_n = row_count;
  v_tocados := v_tocados + v_n;

  -- 2. A receber: a previsão rola só com o dia dela sem pendência.
  update public.titulos_receber t
     set data_previsao_recebimento =
           coalesce(t.data_previsao_recebimento, t.data_vencimento)
           + 7 * ((v_hoje - coalesce(t.data_previsao_recebimento, t.data_vencimento) + 6) / 7)
    from _ate_da_empresa e
   where e.empresa_id = t.empresa_id
     and t.status = 'em_aberto'
     and t.pago_em is null
     and t.data_vencimento < v_hoje
     and coalesce(t.data_previsao_recebimento, t.data_vencimento) < v_hoje
     and coalesce(t.data_previsao_recebimento, t.data_vencimento) <= e.ate
     and (p_tenant is null or t.tenant_id = p_tenant);
  get diagnostics v_n = row_count;
  v_tocados := v_tocados + v_n;

  -- 3. Parcelas de PP aprovada, fora do cartão.
  update public.pedidos_compra_parcelas par
     set data_pagamento =
           coalesce(par.data_pagamento, par.data_vencimento)
           + 7 * ((v_hoje - coalesce(par.data_pagamento, par.data_vencimento) + 6) / 7)
    from public.pedidos_compra pp
    join _ate_da_empresa e on e.empresa_id = pp.empresa_id
   where pp.id = par.pedido_compra_id
     and pp.status = 'aprovada'
     and pp.cartao_credito_id is null
     and pp.forma_pagamento is distinct from 'cartao_credito'
     and par.pago_em is null
     and par.fatura_cartao_id is null
     and par.data_vencimento < v_hoje
     and coalesce(par.data_pagamento, par.data_vencimento) < v_hoje
     and coalesce(par.data_pagamento, par.data_vencimento) <= e.ate
     and (p_tenant is null or pp.tenant_id = p_tenant);
  get diagnostics v_n = row_count;
  v_tocados := v_tocados + v_n;

  -- 4. Parcelas de desembolso aprovado, fora do cartão.
  update public.desembolsos_parcelas par
     set data_pagamento =
           coalesce(par.data_pagamento, par.data_vencimento)
           + 7 * ((v_hoje - coalesce(par.data_pagamento, par.data_vencimento) + 6) / 7)
    from public.desembolsos d
    join _ate_da_empresa e on e.empresa_id = d.empresa_id
   where d.id = par.desembolso_id
     and d.status = 'aprovada'
     and d.cartao_credito_id is null
     and par.pago_em is null
     and par.data_vencimento < v_hoje
     and coalesce(par.data_pagamento, par.data_vencimento) < v_hoje
     and coalesce(par.data_pagamento, par.data_vencimento) <= e.ate
     and (p_tenant is null or d.tenant_id = p_tenant);
  get diagnostics v_n = row_count;
  v_tocados := v_tocados + v_n;

  -- 5. Lançamentos avulsos aprovados, fora do cartão e fora das recorrências
  --    (até o Tiago decidir): a conta prevista, quando há; senão, as contas
  --    da empresa.
  update public.contas_avulsas a
     set data_pagamento =
           coalesce(a.data_pagamento, a.data_prevista_pagamento)
           + 7 * ((v_hoje - coalesce(a.data_pagamento, a.data_prevista_pagamento) + 6) / 7)
   where a.status = 'aprovada'
     and a.recorrente_id is null
     and a.pago_em is null
     and a.cartao_credito_id is null
     and a.fatura_cartao_id is null
     and a.data_prevista_pagamento < v_hoje
     and coalesce(a.data_pagamento, a.data_prevista_pagamento) < v_hoje
     and coalesce(a.data_pagamento, a.data_prevista_pagamento) <= (
       case
         when a.conta_bancaria_prevista_id is not null
           then (select x.ate from _ate_da_conta x where x.conta_id = a.conta_bancaria_prevista_id)
         else (select e.ate from _ate_da_empresa e where e.empresa_id = a.empresa_id)
       end)
     and (p_tenant is null or a.tenant_id = p_tenant);
  get diagnostics v_n = row_count;
  v_tocados := v_tocados + v_n;

  return v_tocados;
end;
$function$;

comment on function public.rolar_previsoes_vencidas(uuid) is
  'Decisao 326: rola a previsao vencida (a receber, parcelas de PP e de desembolso, avulsos) para o mesmo dia da semana seguinte so quando o dia dela esta sem pendencia no banco. Sem tenant, todos. Chamada pelo cron rolar-previsao-titulos-vencidos.';

revoke all on function public.rolar_previsoes_vencidas(uuid) from public;
revoke all on function public.rolar_previsoes_vencidas(uuid) from anon;
revoke all on function public.rolar_previsoes_vencidas(uuid) from authenticated;

-- O nome que o cron chama continua o mesmo.
create or replace function public.rolar_previsao_de_titulos_vencidos()
returns integer
language sql
security definer
set search_path to 'public'
as $function$
  select public.rolar_previsoes_vencidas(null);
$function$;

comment on function public.rolar_previsao_de_titulos_vencidos() is
  'Rotina diaria (cron rolar-previsao-titulos-vencidos): desde a decisao 326, envelope de rolar_previsoes_vencidas(null), que so rola a previsao com o dia dela sem pendencia no banco, no a receber e no a pagar.';

revoke all on function public.rolar_previsao_de_titulos_vencidos() from public;
revoke all on function public.rolar_previsao_de_titulos_vencidos() from anon;
revoke all on function public.rolar_previsao_de_titulos_vencidos() from authenticated;
