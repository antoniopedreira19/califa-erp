-- Decisão 290, parte 1 (protótipo aprovado pelo Tiago em 30/11/2026): o saldo
-- do banco e o saldo CONCILIADO de cada conta, lado a lado, na faixa das três
-- abas da conta e na lista das contas da Conciliação.
--
-- Só leitura. Uma função, para a lista das contas não fazer uma consulta por
-- conta.
--
-- - Dia de referência: o último dia completo dos extratos importados da conta
--   (`_dia_completo_da_importacao`, o mesmo do dia a dia).
-- - Saldo do banco nesse dia: parte do último OFX que informa saldo (o
--   LEDGERBAL) e soma ou desconta as linhas do extrato até o dia de
--   referência: a mesma conta de `_condicoes_do_fechamento`. O R$ 0,00 dos OFX
--   diários do Santander é real: a conta tem resgate e aplicação automáticos
--   (Contamax) e as linhas de cada dia somam zero (17 a 25/11: 505 linhas,
--   soma R$ 0,00). Por isso o zero NÃO é tratado como "não informado".
-- - Saldo conciliado (regra do Tiago, 30/11): o saldo inicial da conta mais só
--   o que está ligado a uma linha do extrato importado, até o dia de
--   referência: as baixas do sistema (`lancamentos_financeiros`) e as linhas do
--   histórico da planilha (cauda e previsões) de carga ativa. Conta pela data
--   da linha do banco.
-- - A diferença se explica pelo que falta conciliar: as linhas do banco ainda
--   pendentes e as ignoradas; o resto é o saldo inicial da conta e baixas
--   conciliadas com valor diferente do banco. As baixas do sistema sem linha
--   no banco ficam fora do conciliado e vêm à parte.
--
-- Acesso: admin ou financeiro do tenant (`_exige_financeiro_conciliacao`),
-- como o `saldos_dos_dias_em_aberto`. SECURITY DEFINER pela mesma razão: lê
-- extrato e lançamentos da conta inteira sem pagar o RLS linha a linha.

create or replace function public.saldos_banco_e_conciliado(p_tenant_id uuid, p_conta_id uuid default null)
returns table (
  conta_bancaria_id uuid,
  ate date,
  saldo_banco numeric,
  saldo_banco_arquivo text,
  saldo_banco_em date,
  conciliado numeric,
  pendentes integer,
  pendentes_soma numeric,
  ignoradas integer,
  ignoradas_soma numeric,
  sem_linha integer,
  sem_linha_soma numeric
)
language plpgsql
stable
security definer
set search_path to 'public'
as $$
#variable_conflict use_column
begin
  perform public._exige_financeiro_conciliacao(p_tenant_id);

  return query
  with contas as (
    select c.id, c.saldo_inicial, c.saldo_inicial_data
      from public.contas_bancarias c
     where c.tenant_id = p_tenant_id
       and (p_conta_id is null or c.id = p_conta_id)
  ),
  dia_ref as (
    select i.conta_bancaria_id as conta_id,
           max(public._dia_completo_da_importacao(i.periodo_fim, i.gerado_em)) as dia
      from public.extrato_importacoes i
      join contas c on c.id = i.conta_bancaria_id
     group by i.conta_bancaria_id
  ),
  referencia as (
    select distinct on (i.conta_bancaria_id)
           i.conta_bancaria_id as conta_id, i.saldo_banco as saldo, i.saldo_em as em, i.arquivo_nome as arquivo
      from public.extrato_importacoes i
      join contas c on c.id = i.conta_bancaria_id
     where i.saldo_banco is not null and i.saldo_em is not null
     order by i.conta_bancaria_id, i.saldo_em desc, i.created_at desc
  ),
  linhas as (
    select l.id, l.conta_bancaria_id as conta_id, l.data, l.valor, l.ignorada_em,
           (exists (select 1 from public.lancamentos_financeiros f where f.extrato_linha_id = l.id)
            or exists (select 1 from public.historico_movimentos h where h.extrato_linha_id = l.id)) as ligada
      from public.extrato_linhas l
      join contas c on c.id = l.conta_bancaria_id
  ),
  ligados as (
    select f.conta_bancaria_id as conta_id, l.data,
           case when f.natureza = 'entrada' then f.valor else -f.valor end as valor
      from public.lancamentos_financeiros f
      join public.extrato_linhas l on l.id = f.extrato_linha_id
      join contas c on c.id = f.conta_bancaria_id
    union all
    select h.conta_bancaria_id, l.data, h.valor
      from public.historico_movimentos h
      join public.historico_cargas hc on hc.id = h.carga_id and hc.situacao = 'ativa'
      join public.extrato_linhas l on l.id = h.extrato_linha_id
      join contas c on c.id = h.conta_bancaria_id
  ),
  soltas as (
    select f.conta_bancaria_id as conta_id, f.data_movimento as data,
           case when f.natureza = 'entrada' then f.valor else -f.valor end as valor
      from public.lancamentos_financeiros f
      join contas c on c.id = f.conta_bancaria_id
     where f.extrato_linha_id is null
       and f.data_movimento >= c.saldo_inicial_data
  )
  select
    c.id,
    a.dia,
    case when r.saldo is null then null else round(
      r.saldo
      - coalesce((select sum(x.valor) from linhas x where x.conta_id = c.id and x.data > a.dia and x.data <= r.em), 0)
      + coalesce((select sum(x.valor) from linhas x where x.conta_id = c.id and x.data > r.em and x.data <= a.dia), 0), 2) end,
    r.arquivo,
    r.em,
    round(c.saldo_inicial + coalesce((select sum(x.valor) from ligados x where x.conta_id = c.id and x.data >= c.saldo_inicial_data and x.data <= a.dia), 0), 2),
    (select count(*)::int from linhas x where x.conta_id = c.id and x.data >= c.saldo_inicial_data and x.data <= a.dia and x.ignorada_em is null and not x.ligada),
    round(coalesce((select sum(x.valor) from linhas x where x.conta_id = c.id and x.data >= c.saldo_inicial_data and x.data <= a.dia and x.ignorada_em is null and not x.ligada), 0), 2),
    (select count(*)::int from linhas x where x.conta_id = c.id and x.data >= c.saldo_inicial_data and x.data <= a.dia and x.ignorada_em is not null),
    round(coalesce((select sum(x.valor) from linhas x where x.conta_id = c.id and x.data >= c.saldo_inicial_data and x.data <= a.dia and x.ignorada_em is not null), 0), 2),
    (select count(*)::int from soltas x where x.conta_id = c.id and x.data <= a.dia),
    round(coalesce((select sum(x.valor) from soltas x where x.conta_id = c.id and x.data <= a.dia), 0), 2)
  from contas c
  join dia_ref a on a.conta_id = c.id and a.dia is not null
  left join referencia r on r.conta_id = c.id;
end;
$$;

comment on function public.saldos_banco_e_conciliado(uuid, uuid) is
  'Decisão 290: por conta, o saldo do banco no último dia completo dos extratos (do último OFX que informa saldo, mais ou menos as linhas até o dia) e o saldo conciliado (saldo inicial + o que está ligado a linhas do extrato), com o que explica a diferença. Só admin ou financeiro.';

revoke all on function public.saldos_banco_e_conciliado(uuid, uuid) from public, anon;
grant execute on function public.saldos_banco_e_conciliado(uuid, uuid) to authenticated;
