-- O "como no Extrato" da Conciliação automática numa consulta só
-- (04/12/2026, a lentidão da conciliação, fase 2).
--
-- A aba Conciliação automática mostra, de cada lançamento ligado a uma linha
-- do banco (e de cada baixa ainda sem linha), sete campos do Extrato:
-- fornecedor, job (e quantos jobs), regional, tipo, trimestre do tipo e
-- subtipo. Eles saíam da leitura inteira do Extrato (`SELECT_LANCAMENTO_LINHA`
-- + `montarLinhasDeLancamentos`, em lib/data/lancamento-linha.ts), em lotes
-- de 150 lançamentos com ~20 embeds cada, mais a `vw_lancamento_origens` e
-- os jobs de cada lote: na California Santander eram 14 consultas pesadas
-- por abertura e por clique, ~1,5 s de CPU na máquina do banco. A mesma
-- resposta, numa consulta só, leva ~11 ms.
--
-- ⚠️ A REGRA ESTÁ EM DOIS LUGARES. Esta função repete, campo a campo, o que
-- `comoNoExtrato` (app/(app)/financeiro/conciliacao/banco-dados.ts) tirava de
-- `montarLinhasDeLancamentos`. Quem mudar no Extrato como se chega ao
-- fornecedor, ao job, à regional, ao tipo, ao trimestre ou ao subtipo de um
-- lançamento muda aqui também, senão a conciliação passa a mostrar outra
-- coisa. A comparação antiga × nova está descrita no case study 10 de
-- docs/PERFORMANCE.md.
--
-- SECURITY INVOKER: lê com o RLS de quem chama, como as leituras que ela
-- substitui. Só leitura (STABLE). Aditiva: nenhuma tabela muda.
--
-- Filtro: pelos ids dos lançamentos (`p_ids`) ou pelas linhas do banco a que
-- estão ligados (`p_linhas`), sempre no tenant.

create or replace function public.conciliacao_como_no_extrato(
  p_tenant uuid,
  p_ids uuid[] default null,
  p_linhas uuid[] default null
)
returns table (
  id uuid,
  extrato_linha_id uuid,
  descricao text,
  natureza text,
  valor numeric,
  origem text,
  fornecedor text,
  job_codigo text,
  job_nome text,
  jobs integer,
  reg text,
  tipo text,
  tri text,
  subtipo text
)
language sql
stable
security invoker
set search_path = public
as $$
  with l as (
    select lf.*
    from lancamentos_financeiros lf
    where lf.tenant_id = p_tenant
      and (
        (p_ids is not null and lf.id = any (p_ids))
        or (p_linhas is not null and lf.extrato_linha_id = any (p_linhas))
      )
  ),
  base as (
    select
      l.id,
      l.extrato_linha_id,
      l.descricao,
      l.natureza::text as natureza,
      l.valor,
      l.origem::text as origem,
      f.razao_social as f_razao,
      f.nome as f_nome,
      tr.id is not null as tem_tr,
      tr.tipo as tr_tipo,
      tr.trimestre as tr_tri,
      iof.trimestre as iof_tri,
      -- A outra ponta da transferência: o destino na saída, a origem na entrada.
      case when l.natureza = 'saida' then cd.nome else co.nome end as outra_nome,
      case when l.natureza = 'saida' then ecd.nome_fantasia else eco.nome_fantasia end as outra_empresa,
      j.codigo as job_cod,
      -- nomeDoJobNoFinanceiro: o nome do financeiro, aparado, ou o da produção.
      coalesce(nullif(regexp_replace(j.nome_financeiro, '^\s+|\s+$', '', 'g'), ''), j.nome) as job_nome_fin,
      rj.nome as job_reg,
      t.codigo as tipo_cod,
      st.codigo as sub_cod,
      st.nome as sub_nome
    from l
    left join fornecedores f on f.id = l.fornecedor_id
    left join transferencias_contas tr on tr.id = l.transferencia_id
    left join contas_bancarias co on co.id = tr.conta_origem_id
    left join contas_bancarias cd on cd.id = tr.conta_destino_id
    left join empresas_contabeis eco on eco.id = co.empresa_contabil_id
    left join empresas_contabeis ecd on ecd.id = cd.empresa_contabil_id
    left join mutuos_iof iof on iof.lancamento_id = l.id
    left join jobs j on j.id = l.job_id
    left join regionais rj on rj.id = j.regional_id
    left join plano_contas_tipos t on t.id = l.plano_conta_tipo_id
    left join plano_contas_subtipos st on st.id = l.plano_conta_subtipo_id
  ),
  -- O rateio do próprio documento (avulsa, desembolso, nota): uma linha por
  -- parte, com "—" na parte sem regional.
  rateio as (
    select x.id, count(*) as n, count(distinct x.nome) as distintas, min(x.nome) as nome
    from (
      select l.id, coalesce(r.nome, '—') as nome
      from l
      join contas_avulsas_regionais car on car.conta_avulsa_id = l.conta_avulsa_id
      left join regionais r on r.id = car.regional_id
      union all
      select l.id, coalesce(r.nome, '—')
      from l
      join desembolsos_regionais dr on dr.desembolso_id = l.desembolso_id
      left join regionais r on r.id = dr.regional_id
      union all
      select l.id, coalesce(r.nome, '—')
      from l
      join titulos_receber tit on tit.id = l.titulo_receber_id
      join faturamentos_regionais fr on fr.faturamento_id = tit.faturamento_id
      left join regionais r on r.id = fr.regional_id
    ) x
    group by x.id
  ),
  -- As origens da baixa de título (os jobs da nota e o save): o job de cada
  -- uma e a regional dele.
  origens as (
    select o.lancamento_id as id, jo.codigo, coalesce(nullif(regexp_replace(jo.nome_financeiro, '^\s+|\s+$', '', 'g'), ''), jo.nome) as nome,
      rjo.nome as regional, coalesce(o.valor, 0) as valor
    from vw_lancamento_origens o
    join l on l.id = o.lancamento_id
    left join jobs jo on jo.id = (case when o.tipo = 'save' then o.save_job_id else o.job_id end) and jo.tenant_id = p_tenant
    left join regionais rjo on rjo.id = jo.regional_id
    where o.tenant_id = p_tenant
  ),
  jobs_das_origens as (
    select o.id, count(distinct o.codigo) as n, min(o.codigo) as codigo, min(o.nome) as nome
    from origens o
    where o.codigo is not null and o.codigo <> ''
    group by o.id
  ),
  regionais_das_origens as (
    select o.id, count(*) as n, min(o.regional) as regional, sum(o.valor) as total
    from (
      select id, regional, sum(valor) as valor from origens where regional is not null group by id, regional
    ) o
    group by o.id
  ),
  montado as (
    select
      b.*,
      coalesce(ra.n, 0) as rateio_n,
      ra.distintas as rateio_distintas,
      ra.nome as rateio_nome,
      -- A regional da linha antes das origens: a do job, a do rateio de uma
      -- parte só, ou TD nas notas de sócio (decisão 231).
      coalesce(
        b.job_reg,
        case when ra.n = 1 then ra.nome end,
        case when b.tipo_cod = '15' and b.sub_cod = '001' then 'TD' end
      ) as regional_antes,
      jdo.n as jobs_n,
      jdo.codigo as jobs_codigo,
      jdo.nome as jobs_nome,
      rdo.n as origens_n,
      rdo.regional as origens_regional,
      rdo.total as origens_total
    from base b
    left join rateio ra on ra.id = b.id
    left join jobs_das_origens jdo on jdo.id = b.id
    left join regionais_das_origens rdo on rdo.id = b.id
  ),
  final as (
    select
      m.*,
      -- A baixa de título sem job e sem rateio tira a regional das origens.
      (m.regional_antes is null and m.rateio_n = 0 and m.origens_n is not null) as pelas_origens,
      coalesce(m.f_razao, m.f_nome, case when m.tr_tipo = 'mutuo' then m.outra_empresa end) as fornecedor_nome,
      (m.tr_tipo = 'mutuo' or coalesce(m.origem ~ '^mutuo', false)) as eh_mutuo,
      coalesce(m.origem ~ 'estorno', false) as eh_estorno,
      case when m.tem_tr then m.outra_nome end as outra_conta
    from montado m
  )
  select
    x.id,
    x.extrato_linha_id,
    x.descricao,
    x.natureza,
    x.valor,
    x.origem,
    case when x.fornecedor_nome <> '' and x.fornecedor_nome <> '—' then x.fornecedor_nome end as fornecedor,
    case when x.job_cod <> '' then x.job_cod when x.jobs_n = 1 then x.jobs_codigo end as job_codigo,
    case when x.job_cod <> '' then x.job_nome_fin when x.jobs_n = 1 then x.jobs_nome end as job_nome,
    case when x.job_cod <> '' then 1 else coalesce(x.jobs_n, 0)::integer end as jobs,
    case
      -- Com a regional da linha, ela.
      when (case when x.pelas_origens and x.origens_n = 1 then x.origens_regional else x.regional_antes end) <> ''
        then (case when x.pelas_origens and x.origens_n = 1 then x.origens_regional else x.regional_antes end)
      -- Mais de uma regional nas origens, com valor: rateada.
      when x.pelas_origens and x.origens_n > 1 and x.origens_total > 0 then 'TD'
      -- O rateio do documento: nenhuma parte, uma regional ou rateada.
      when coalesce(x.rateio_distintas, 0) = 0 then null
      when x.rateio_distintas = 1 then x.rateio_nome
      else 'TD'
    end as reg,
    case
      when x.eh_mutuo then 'MÚTUO INT'
      when x.eh_estorno then 'ESTORNO'
      when x.outra_conta <> '' then upper(x.outra_conta)
      else nullif(coalesce(x.tipo_cod, ''), '')
    end as tipo,
    case
      when coalesce(x.tr_tri, 0) <> 0 then 'T' || x.tr_tri
      when coalesce(x.iof_tri, 0) <> 0 then 'T' || x.iof_tri
    end as tri,
    case when x.sub_nome <> '' and x.sub_nome not in ('—', 'fora do DRE') then x.sub_nome end as subtipo
  from final x
$$;

comment on function public.conciliacao_como_no_extrato(uuid, uuid[], uuid[]) is
  'Os sete campos do Extrato (fornecedor, job, regional, tipo, trimestre, subtipo) dos lançamentos da Conciliação automática. Repete a regra de montarLinhasDeLancamentos (lib/data/lancamento-linha.ts): mudou lá, muda aqui.';

revoke all on function public.conciliacao_como_no_extrato(uuid, uuid[], uuid[]) from public, anon;
grant execute on function public.conciliacao_como_no_extrato(uuid, uuid[], uuid[]) to authenticated;
