-- A previsão paga pela PP antes do valor (decisão 289, 30/11/2026; revisão da
-- regra (b) de `_historico_previsoes_pagas`, decisões 270 e 276).
--
-- O problema: a regra (b) dá a linha da planilha como paga quando há uma linha
-- do banco conciliada só com lançamentos do sistema (b1) ou uma baixa dela (b2)
-- de mesma conta, dia e valor, uma a uma, na ordem da planilha. Não olha a PP.
-- Em dia de muitos pagamentos de mesmo valor ela casa a linha da PP certa com a
-- baixa de outra PP: de 09 a 27/11, na California Santander, 108 pares em que a
-- planilha e a baixa citam PPs diferentes. Quando as duas linhas acabam pagas o
-- conjunto não muda; quando não, uma linha fica de fora e outra entra no lugar
-- dela. Ex.: o boleto de 23/11 (−10.700, PP-01178/79/80/81 da Hells Brindes)
-- deixava paga a linha "PP01412" de 10.700 da Cortina e soltas as 4 linhas da
-- Hells. A conta é a mesma, o job e o trimestre não.
--
-- A regra: antes do valor, o par pela PP.
--   (b) pela PP, a linha inteira: a linha do banco conciliada só com
--       lançamentos e a linha da planilha de mesma conta, dia e valor que cita
--       uma das PPs pagas por ela (o PIX de várias PPs lançado numa linha só).
--   (b) pela PP, baixa a baixa: a baixa de PP já conciliada com o banco (de
--       qualquer linha: a mista e a que já tem outro par também) e a linha da
--       planilha da mesma conta, do valor da baixa, que cita a PP, a até 31
--       dias da linha do banco; a mais próxima, uma a uma.
--   Depois, pelo valor, como antes (b1 e b2), com o que sobrou. Não há trava
--   de PP diferente no valor: a planilha erra o código da PP (PP-00735 no lugar
--   da PP-00737, 03/11; "PP01208" no lugar da PP-01028, 11/11), e a trava
--   deixaria essas linhas contando duas vezes.
-- "PP do sistema" = número de uma PP do tenant que não está cancelada nem
-- rejeitada. Nada é gravado: a regra é lida na hora.
--
-- Efeito em 30/11 (produção): 701 linhas pagas, eram 694; entram 39.194,00,
-- saem 36.694,00 — as que saem estavam pagas pela baixa de outra pessoa e têm o
-- PIX pendente ou ligado a outra linha na conciliação. O "Com previsões" do
-- DRE e do regional não muda (conta toda previsão); mudam o realizado, a
-- rentabilidade dos jobs e o fluxo. Tempo: 2,5 s (era 2,4 s).

create or replace function public._historico_previsoes_pagas(p_tenant_id uuid)
 returns setof uuid
 language sql
 stable
 security definer
 set search_path to 'public'
as $function$
  with nf_paga as (
    -- (c) As NFs emitidas com todos os títulos pagos.
    select f.id, f.tenant_id, ltrim(f.numero_nf, '0') as numero, f.valor_total,
           array_agg(distinct fi.job_planilha_chave) filter (where fi.job_planilha_chave is not null) as chaves,
           array_agg(distinct fi.origem_id) filter (where fi.origem_tipo in ('job', 'save') and fi.origem_id is not null) as jobs
      from public.faturamentos f
      join public.faturamento_itens fi on fi.faturamento_id = f.id
     where f.status = 'emitido'
       and (p_tenant_id is null or f.tenant_id = p_tenant_id)
       and exists (select 1 from public.titulos_receber t where t.faturamento_id = f.id and t.status <> 'cancelado')
       and not exists (select 1 from public.titulos_receber t where t.faturamento_id = f.id and t.status = 'em_aberto')
       and not exists (
         select 1 from public.faturamentos g
          where g.tenant_id = f.tenant_id
            and g.status = 'emitido'
            and g.id <> f.id
            and ltrim(g.numero_nf, '0') = ltrim(f.numero_nf, '0'))
     group by f.id
  ), prev_nf as (
    -- As previsões soltas que citam alguma NF.
    select m.id, m.tenant_id, m.carga_id, m.valor, m.grupo, m.job_chave, m.descricao,
           public._numeros_de_nf(concat_ws(' ', m.descricao, m.documento, m.observacao, m.parcela)) as nfs
      from public.historico_movimentos m
      join public.historico_cargas c on c.id = m.carga_id and c.situacao = 'ativa' and c.tipo = 'previsao'
     where (p_tenant_id is null or m.tenant_id = p_tenant_id)
       and m.extrato_linha_id is null
       and m.valor <> 0
       and concat_ws(' ', m.descricao, m.documento, m.observacao, m.parcela) ~* '(N\.?F|NOTA)'
       and not exists (select 1 from public.historico_movimento_baixas hb where hb.historico_movimento_id = m.id)
  ), casa as (
    select p.id as prev_id, n.id as fat_id, p.valor, (p.grupo = 'REC' and p.valor > 0) as rec
      from prev_nf p
      join nf_paga n on n.tenant_id = p.tenant_id and n.numero = any (p.nfs)
     where (
             p.grupo = 'REC' and p.valor > 0 and p.job_chave is not null
             and (
               p.job_chave = any (coalesce(n.chaves, array[]::text[]))
               or exists (
                 select 1 from public.historico_jobs hj
                  where hj.carga_id = p.carga_id
                    and hj.chave = p.job_chave
                    and hj.job_id = any (coalesce(n.jobs, array[]::uuid[])))
             )
           )
        or (p.valor < 0 and upper(unaccent(coalesce(p.descricao, ''))) ~ 'RETID[OA]S? NA FONTE')
  ), nf_ok as (
    select c.fat_id
      from casa c
      join nf_paga n on n.id = c.fat_id
     group by c.fat_id, n.valor_total
    having bool_or(c.rec)
       and coalesce(sum(c.valor) filter (where c.rec), 0) <= n.valor_total + 0.01
  ), pela_nf as (
    select distinct c.prev_id from casa c where c.fat_id in (select fat_id from nf_ok)
  ), prev as (
    -- As previsões ainda soltas: sem linha do banco e sem ligação.
    select m.id, m.tenant_id, m.conta_bancaria_id, m.data, m.valor, m.aba, m.linha,
           concat_ws(' ', m.descricao, m.documento, m.observacao) as texto
      from public.historico_movimentos m
      join public.historico_cargas c on c.id = m.carga_id and c.situacao = 'ativa' and c.tipo = 'previsao'
     where (p_tenant_id is null or m.tenant_id = p_tenant_id)
       and m.extrato_linha_id is null
       and m.valor <> 0
       and not exists (select 1 from public.historico_movimento_baixas hb where hb.historico_movimento_id = m.id)
       and m.id not in (select prev_id from pela_nf)
  ), pp_sistema as (
    -- Os números das PPs vivas do sistema (decisão 289).
    select distinct pc.tenant_id, ltrim(regexp_replace(pc.codigo, '\D', '', 'g'), '0') as numero
      from public.pedidos_compra pc
     where (p_tenant_id is null or pc.tenant_id = p_tenant_id)
       and pc.codigo ~ '[1-9]'
       and pc.status not in ('cancelada', 'rejeitada')
  ), prev_pp as (
    -- As PPs do sistema que a linha da planilha cita.
    select p.id, array_agg(distinct x.n) as pps
      from prev p
      cross join lateral (
        select ltrim(t[2], '0') as n
          from regexp_matches(p.texto, '(^|[^A-Za-z])PP[- ]?0*([0-9]+)', 'gi') as t
      ) x
      join pp_sistema s on s.tenant_id = p.tenant_id and s.numero = x.n
     group by p.id
  ), banco as (
    -- As linhas do banco conciliadas só com lançamentos do sistema (fora as
    -- das baixas das NFs da regra c).
    select e.id, e.conta_bancaria_id, e.data, e.valor
      from public.extrato_linhas e
      join public.contas_bancarias cb on cb.id = e.conta_bancaria_id and (p_tenant_id is null or cb.tenant_id = p_tenant_id)
     where e.data >= cb.saldo_inicial_data
       and e.ignorada_em is null
       and exists (select 1 from public.lancamentos_financeiros l where l.extrato_linha_id = e.id)
       and not exists (
         select 1 from public.historico_movimentos h
           join public.historico_cargas c on c.id = h.carga_id and c.situacao = 'ativa'
          where h.extrato_linha_id = e.id)
       and not exists (
         select 1 from public.historico_movimento_baixas hb
           join public.lancamentos_financeiros l on l.id = hb.lancamento_id
          where l.extrato_linha_id = e.id)
       and not exists (
         select 1 from public.lancamentos_financeiros l
           join public.titulos_receber t on t.id = l.titulo_receber_id
          where l.extrato_linha_id = e.id
            and t.faturamento_id in (select fat_id from nf_ok))
  ), lanc as (
    -- Os lançamentos dessas linhas, com o número da PP quando é baixa de PP.
    select l.id, b.id as banco_id, b.conta_bancaria_id, b.data,
           case when l.natureza = 'entrada' then l.valor else -l.valor end as v,
           case when l.origem = 'pp_baixa' and pc.codigo ~ '[1-9]'
                then ltrim(regexp_replace(pc.codigo, '\D', '', 'g'), '0') end as numero
      from banco b
      join public.lancamentos_financeiros l on l.extrato_linha_id = b.id
      left join public.pedidos_compra_parcelas pa on pa.id = l.pedido_compra_parcela_id
      left join public.pedidos_compra pc on pc.id = pa.pedido_compra_id
  ), lanc_pp as (
    -- Todas as baixas de PP já conciliadas com o banco e ainda sem par, para
    -- o par pela PP (as da linha mista e as da linha com outro par também).
    select l.id, e.id as banco_id, e.conta_bancaria_id, e.data,
           case when l.natureza = 'entrada' then l.valor else -l.valor end as v,
           ltrim(regexp_replace(pc.codigo, '\D', '', 'g'), '0') as numero
      from public.lancamentos_financeiros l
      join public.extrato_linhas e on e.id = l.extrato_linha_id and e.ignorada_em is null
      join public.contas_bancarias cb on cb.id = e.conta_bancaria_id and e.data >= cb.saldo_inicial_data
      join public.pedidos_compra_parcelas pa on pa.id = l.pedido_compra_parcela_id
      join public.pedidos_compra pc on pc.id = pa.pedido_compra_id
     where (p_tenant_id is null or l.tenant_id = p_tenant_id)
       and l.origem = 'pp_baixa'
       and pc.codigo ~ '[1-9]'
       and not exists (select 1 from public.historico_movimento_baixas hb where hb.lancamento_id = l.id)
  ), banco_pp as (
    select banco_id, array_agg(distinct numero) filter (where numero is not null) as pps
      from lanc group by banco_id
  ), p1c as (
    -- (b) pela PP, a linha inteira: mesma conta, dia e valor, e a linha da
    -- planilha cita uma das PPs pagas pela linha do banco.
    select p.id as prev_id, b.id as banco_id,
           row_number() over (partition by p.id order by b.id) as rp,
           row_number() over (partition by b.id order by p.aba, p.linha, p.id) as rb
      from prev p
      join prev_pp pp on pp.id = p.id
      join banco b on b.conta_bancaria_id = p.conta_bancaria_id and b.data = p.data and b.valor = p.valor
      join banco_pp bp on bp.banco_id = b.id and bp.pps && pp.pps
  ), p1 as (
    select prev_id, banco_id from p1c where rp = 1 and rb = 1
  ), p2c as (
    -- (b) pela PP, baixa a baixa: mesma conta, valor da baixa, a linha cita a
    -- PP, até 31 dias da linha do banco (a mais próxima).
    select p.id as prev_id, l.id as lanc_id,
           row_number() over (partition by p.id order by abs(p.data - l.data), l.id) as rp,
           row_number() over (partition by l.id order by abs(p.data - l.data), p.aba, p.linha, p.id) as rl
      from lanc_pp l
      join prev p on p.conta_bancaria_id = l.conta_bancaria_id and p.valor = l.v and abs(p.data - l.data) <= 31
      join prev_pp pp on pp.id = p.id and l.numero = any (pp.pps)
     where l.banco_id not in (select banco_id from p1)
       and p.id not in (select prev_id from p1)
  ), p2 as (
    select prev_id, lanc_id from p2c where rp = 1 and rl = 1
  ), resto as (
    -- O que sobrou da planilha.
    select p.* from prev p
     where p.id not in (select prev_id from p1)
       and p.id not in (select prev_id from p2)
  ), banco_resto as (
    -- O que sobrou do banco: a linha que teve uma baixa no par pela PP não
    -- casa mais inteira.
    select b.* from banco b
     where b.id not in (select banco_id from p1)
       and not exists (select 1 from p2 join lanc l on l.id = p2.lanc_id where l.banco_id = b.id)
  ), b1 as (
    -- Pelo valor, como antes: mesma conta, dia e valor, uma a uma.
    select p.id as prev_id, b.id as banco_id
      from (select r.*, row_number() over (partition by conta_bancaria_id, data, valor order by aba, linha, id) as k from resto r) p
      join (select r.*, row_number() over (partition by conta_bancaria_id, data, valor order by id) as k from banco_resto r) b
        on b.conta_bancaria_id = p.conta_bancaria_id and b.data = p.data and b.valor = p.valor and b.k = p.k
  ), lanc_resto as (
    -- As baixas que sobraram das linhas que não casaram inteiras.
    select l.* from lanc l
     where l.id not in (select lanc_id from p2)
       and l.banco_id not in (select banco_id from p1)
       and l.banco_id not in (select banco_id from b1)
  ), b2 as (
    -- Pelo valor, baixa a baixa: mesma conta, dia da linha do banco e valor da baixa.
    select p.id as prev_id
      from (select r.*, row_number() over (partition by conta_bancaria_id, data, valor order by aba, linha, id) as k
              from resto r where r.id not in (select prev_id from b1)) p
      join (select x.*, row_number() over (partition by conta_bancaria_id, data, v order by id) as k from lanc_resto x) x
        on x.conta_bancaria_id = p.conta_bancaria_id and x.data = p.data and x.v = p.valor and x.k = p.k
  )
  -- (a) ligada a uma baixa já conciliada com o banco.
  select b.historico_movimento_id
    from public.historico_movimento_baixas b
    join public.historico_movimentos m on m.id = b.historico_movimento_id
    join public.historico_cargas c on c.id = m.carga_id and c.situacao = 'ativa' and c.tipo = 'previsao'
    join public.lancamentos_financeiros l on l.id = b.lancamento_id
   where (p_tenant_id is null or b.tenant_id = p_tenant_id)
     and m.extrato_linha_id is null
     and l.extrato_linha_id is not null
  union select prev_id from p1
  union select prev_id from p2
  union select prev_id from b1
  union select prev_id from b2
  union
  -- (c) pela NF paga (decisão 276).
  select prev_id from pela_nf
$function$;

revoke all on function public._historico_previsoes_pagas(uuid) from public, anon;
grant execute on function public._historico_previsoes_pagas(uuid) to authenticated;

comment on function public._historico_previsoes_pagas(uuid) is
  'Decisões 270, 276 e 289: as previsões da planilha que contam como acontecidas — ligadas a uma baixa conciliada com o banco (a); pagas pela PP que citam (a linha do banco inteira ou a baixa, até 31 dias) e, no que sobra, pelo valor de uma linha do banco conciliada só com lançamentos ou de uma das baixas dela (b); e pela NF paga (c). Lida pelos relatórios do histórico e pela vw_fluxo_caixa (null = todos os tenants); nada é gravado.';
