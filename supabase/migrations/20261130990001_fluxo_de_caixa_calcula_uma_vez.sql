-- O fluxo de caixa calcula cada coisa uma vez (30/11/2026; diagnóstico da lentidão
-- de /financeiro/fluxo-caixa, ~40 s na produção).
--
-- Medido na produção (Agência California, 7.495 linhas na janela da página):
-- cada leitura da vw_fluxo_caixa custava ~5,0 s, e a página lê a view em 8
-- páginas de 1.000, uma depois da outra (o teto do PostgREST): ~40 s. Dos 5 s,
-- três trechos refaziam o mesmo cálculo muitas vezes:
--
-- 1. _historico_previsoes_pagas(NULL), 2,68 s. O CTE `prev_nf` era desdobrado
--    dentro do join com as NFs pagas, e a extração dos números de NF
--    (`_numeros_de_nf`, regex) rodava para cada PAR previsão × NF (722 × 78,
--    ~56 mil vezes) em vez de uma vez por previsão. Agora `prev_nf` é
--    `materialized` e já traz só as linhas que o `casa` pode casar (a recebida
--    do job ou a retenção na fonte: a mesma condição que o `casa` aplicava
--    depois). 2,68 s → ~0,2 s. Também ficam mais rápidos os relatórios que
--    chamam a função por tenant (historico_dre, historico_regional,
--    historico_rentabilidade_jobs).
--
-- 2. Os CTEs do centavo do rateio (`avulsa_ajuste`, `titulo_ajuste`… da
--    20261115950001) eram refeitos para cada linha do ramo: o das avulsas 217
--    vezes (~1,07 s), o dos títulos 221 vezes (~0,30 s). Agora `MATERIALIZED`:
--    calculados uma vez por leitura.
--
-- 3. `_previsao_de_nf_lancada` era chamada em todas as ~5 mil linhas da
--    planilha (~0,18 s), mas só pode dar verdadeiro na linha REC com job. A
--    view passa a perguntar isso antes (`grupo = 'REC' AND job_chave IS NOT
--    NULL AND ...`), o mesmo resultado em lógica de três valores (a função já
--    começa por essa mesma condição).
--
-- Nenhuma regra muda. Conferido antes de aplicar, em transações desfeitas:
--   - a função nova dá o mesmo conjunto da viva para NULL e para cada tenant
--     (749 ids, zero diferenças nos dois sentidos);
--   - a view inteira (as 7.905 linhas de todos os tenants e datas, todas as
--     colunas) é idêntica à viva com os itens 1 e 2, e de novo com os itens 2 e
--     3 (EXCEPT ALL nos dois sentidos, zero); as vw_fluxo_caixa_job_totais e
--     _job_datas, que leem esta view, seguem abrindo;
--   - com a migration inteira, a janela da página (7.495 linhas) tem o mesmo md5
--     das 8 páginas lidas antes como a página lê. Tempo: 4,80 s → 1,28 s (a
--     função 2,68 → 0,22 s).
--
-- A troca na view é feita sobre a definição viva (pg_get_viewdef), só nos
-- trechos, como nas 20261123950001 e 20261123950007: se um trecho não estiver
-- como esperado, a migration falha sem mudar nada. A função é reescrita
-- inteira a partir da 20261130970001 (decisão 289), igual à viva em 30/11
-- (mesmo md5), com só as duas mudanças do item 1. Quem reescrever a view ou a
-- função depois precisa manter o `materialized` e a pergunta antes da
-- `_previsao_de_nf_lancada`, senão a página volta a levar dezenas de segundos.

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
  ), prev_nf as materialized (
    -- As previsões soltas que citam alguma NF e que a regra (c) pode casar
    -- (a recebida do job ou a retenção na fonte). `materialized`: os números
    -- de NF de cada linha saem uma vez só (ver o topo da migration 990001).
    select m.id, m.tenant_id, m.carga_id, m.valor, m.grupo, m.job_chave, m.descricao,
           public._numeros_de_nf(concat_ws(' ', m.descricao, m.documento, m.observacao, m.parcela)) as nfs
      from public.historico_movimentos m
      join public.historico_cargas c on c.id = m.carga_id and c.situacao = 'ativa' and c.tipo = 'previsao'
     where (p_tenant_id is null or m.tenant_id = p_tenant_id)
       and m.extrato_linha_id is null
       and m.valor <> 0
       and concat_ws(' ', m.descricao, m.documento, m.observacao, m.parcela) ~* '(N\.?F|NOTA)'
       and (
             (m.grupo = 'REC' and m.valor > 0 and m.job_chave is not null)
             or (m.valor < 0 and upper(unaccent(coalesce(m.descricao, ''))) ~ 'RETID[OA]S? NA FONTE')
           )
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

do $migration$
declare
  v_def   text := pg_get_viewdef('public.vw_fluxo_caixa'::regclass);
  v_cte   text;
  v_nf    text := '_previsao_de_nf_lancada(h.tenant_id, h.grupo, h.job_chave, concat_ws('' ''::text, h.descricao, h.documento, h.observacao, h.parcela))';
begin
  -- 2. Os CTEs do centavo do rateio, uma vez por leitura.
  foreach v_cte in array array['lancamento_ajuste', 'avulsa_ajuste', 'desembolso_ajuste', 'titulo_ajuste', 'recorrente_ajuste'] loop
    if (length(v_def) - length(replace(v_def, v_cte || ' AS (', ''))) / length(v_cte || ' AS (') <> 1 then
      raise exception 'O CTE % não está como esperado na vw_fluxo_caixa.', v_cte;
    end if;
    v_def := replace(v_def, v_cte || ' AS (', v_cte || ' AS MATERIALIZED (');
  end loop;

  -- 3. A NF lançada só se pergunta na linha REC com job.
  if (length(v_def) - length(replace(v_def, v_nf, ''))) / length(v_nf) <> 1 then
    raise exception 'A chamada da _previsao_de_nf_lancada não está como esperado na vw_fluxo_caixa.';
  end if;
  v_def := replace(v_def, v_nf, '(h.grupo = ''REC''::text AND h.job_chave IS NOT NULL AND ' || v_nf || ')');

  execute 'create or replace view public.vw_fluxo_caixa as ' || v_def;
end
$migration$;

-- A view continua só de leitura para quem entra no sistema (create or replace mantém os grants).
grant select on public.vw_fluxo_caixa to authenticated;
revoke all on public.vw_fluxo_caixa from anon;

comment on function public._historico_previsoes_pagas(uuid) is
  'Decisões 270, 276 e 289: as previsões da planilha que contam como acontecidas — ligadas a uma baixa conciliada com o banco (a); pagas pela PP que citam (a linha do banco inteira ou a baixa, até 31 dias) e, no que sobra, pelo valor de uma linha do banco conciliada só com lançamentos ou de uma das baixas dela (b); e pela NF paga (c). Lida pelos relatórios do histórico e pela vw_fluxo_caixa (null = todos os tenants); nada é gravado. O prev_nf é materialized (20261130990001): sem isso, os números de NF saem para cada par previsão × NF e a função leva segundos.';
