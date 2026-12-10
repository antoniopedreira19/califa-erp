-- A Conciliação automática lê as linhas do banco um dia por vez
-- (10/12/2026, a lentidão da aba; caso 11 de docs/PERFORMANCE.md).
--
-- A aba carregava, a cada abertura e a cada clique, todas as linhas do
-- extrato desde o início da conta: na California Santander, 2.422 linhas
-- (1,9 MB dos 4,8 MB da resposta), ~1.700 novas por mês, para mostrar um dia.
-- Nenhuma conta tem mês fechado, e o Tiago descartou "fechar o mês" como
-- solução (a empresa cresce). A tela passa a receber as pendentes de qualquer
-- data, as linhas completas só do dia aberto e, do resto, o resumo por dia.
--
-- Três funções, só de leitura (STABLE) e SECURITY INVOKER: leem com o RLS de
-- quem chama, como as leituras de `vw_extrato_linhas` que substituem.
-- Aditiva: nenhuma tabela, view ou policy muda.
--
-- 1. `conciliacao_resumo_dos_dias`: de cada dia do período aberto, quantas
--    linhas o banco tem, quantas já estão resolvidas (conciliadas ou
--    ignoradas) e a soma delas. A barra de dias e a linha dos meses saem
--    daqui (o dia sem pendência continua com ✓), e o saldo depois de cada
--    linha do dia aberto parte do saldo do fim do dia, que a tela calcula
--    com a soma dos dias entre ele e o saldo conferido pelo fechamento. A
--    ignorada entra na soma: também mexeu no saldo do banco.
--
-- 2. `conciliacao_linhas_do_dia`: as pendentes de qualquer data e as linhas
--    do dia pedido. Sem dia (`p_dia` nulo), o primeiro dia do período aberto
--    com linha, que é onde a tela abre. A linha vai inteira, como a view a
--    devolve (`to_jsonb`), para a função não depender das colunas da view:
--    coluna nova na view chega à tela sem mexer aqui.
--
-- 3. `conciliacao_linhas_para_troca`: as linhas já resolvidas que o "Trocar
--    pela baixa" procura (08/12/2026, `planilha-da-baixa.ts`), para cada
--    baixa do sistema sem linha no banco: a linha conciliada só pela planilha
--    com o valor da baixa, e a devolução desse valor (o PIX que voltou tira a
--    linha da troca). Antes a tela procurava nas linhas de todos os dias, que
--    ela tinha na mão; agora o banco devolve só as que podem servir, e a
--    regra (o nome do favorecido, a PP citada, os 3 dias) continua na tela.
--    Os valores vão em centavos, com o sinal do sistema (a saída é negativa).

create or replace function public.conciliacao_resumo_dos_dias(
  p_tenant uuid,
  p_conta uuid,
  p_de date
)
returns table (
  data date,
  linhas integer,
  resolvidas integer,
  soma numeric
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    v.data,
    count(*)::integer as linhas,
    (count(*) filter (where v.conciliada or v.ignorada_em is not null))::integer as resolvidas,
    sum(v.valor) as soma
  from vw_extrato_linhas v
  where v.tenant_id = p_tenant
    and v.conta_bancaria_id = p_conta
    and v.data >= p_de
  group by v.data
  order by v.data
$$;

revoke all on function public.conciliacao_resumo_dos_dias(uuid, uuid, date) from public, anon;
grant execute on function public.conciliacao_resumo_dos_dias(uuid, uuid, date) to authenticated;

create or replace function public.conciliacao_linhas_do_dia(
  p_tenant uuid,
  p_conta uuid,
  p_de date,
  p_dia date default null
)
returns table (
  data date,
  ordem integer,
  id uuid,
  linha jsonb
)
language sql
stable
security invoker
set search_path = public
as $$
  select v.data, v.ordem, v.id, to_jsonb(v) as linha
  from vw_extrato_linhas v
  where v.tenant_id = p_tenant
    and v.conta_bancaria_id = p_conta
    and (
      (not v.conciliada and v.ignorada_em is null)
      or v.data = coalesce(
        p_dia,
        (
          select min(l.data)
          from extrato_linhas l
          where l.tenant_id = p_tenant
            and l.conta_bancaria_id = p_conta
            and l.data >= p_de
        )
      )
    )
$$;

revoke all on function public.conciliacao_linhas_do_dia(uuid, uuid, date, date) from public, anon;
grant execute on function public.conciliacao_linhas_do_dia(uuid, uuid, date, date) to authenticated;

create or replace function public.conciliacao_linhas_para_troca(
  p_tenant uuid,
  p_conta uuid,
  p_de date,
  p_centavos bigint[]
)
returns table (
  data date,
  ordem integer,
  id uuid,
  linha jsonb
)
language sql
stable
security invoker
set search_path = public
as $$
  select v.data, v.ordem, v.id, to_jsonb(v) as linha
  from vw_extrato_linhas v
  where v.tenant_id = p_tenant
    and v.conta_bancaria_id = p_conta
    and v.data >= p_de
    and (v.conciliada or v.ignorada_em is not null)
    and (
      (
        v.conciliada_como = 'historico'
        and v.grupo is null
        and round(v.valor * 100)::bigint = any (p_centavos)
      )
      or (
        v.historico ~* 'devolu'
        and round(-v.valor * 100)::bigint = any (p_centavos)
      )
    )
$$;

revoke all on function public.conciliacao_linhas_para_troca(uuid, uuid, date, bigint[]) from public, anon;
grant execute on function public.conciliacao_linhas_para_troca(uuid, uuid, date, bigint[]) to authenticated;
