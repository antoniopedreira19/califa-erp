-- A leitura do Previsto x Realizado (decisão 317, entrega 2).
--
-- Por quê: o relatório soma, por categoria do plano novo, o que entrou e saiu
-- (Realizado) e o que ainda vence (Realizar). O dinheiro está em duas fontes
-- (o sistema e a planilha histórica) e os títulos abertos, em seis tabelas.
--
--   _previsto_realizado_itens      uma linha por pedaço de dinheiro, já com a
--                                  categoria nova, o mês em que conta e a
--                                  empresa e a regional. Interna.
--   previsto_realizado_do_ano      a grade: a soma por mês, categoria, empresa e
--                                  regional, com o orçamento da versão
--   previsto_realizado_titulos     o painel: os títulos por trás de um número
--
-- As duas leem a mesma função interna: é o que faz o painel somar o número
-- clicado.
--
-- Regras que não são óbvias:
--   - a baixa ligada a uma linha do período ou da cauda da planilha fica de
--     fora: é o mesmo dinheiro (decisões 261 e 270). A ligada a uma previsão
--     já conciliada conta junto: cada uma é uma parte da linha do banco;
--   - crédito de imposto e devolução reduzem a despesa, não viram receita;
--   - o item do cartão conta no pagamento da fatura; até lá, no vencimento;
--   - título sem data conta no mês corrente, sem atraso;
--   - sem destino único no de-para, o valor fica só no tipo ("A classificar");
--   - projeto proprietário: o job da planilha marcado COPA ou CMH, e o job do
--     sistema ligado a ele (decisão 304).
--
-- Conferido em 15/12/2026, contra o extrato do banco: novembro fecha; em
-- outubro sobram R$ 25 mil, de baixas de PP sem ligação com a planilha.
--
-- Fica de fora: "Com previsões", que vem em migration própria.
-- Só funções novas, de leitura: nenhum dado muda.

create or replace function public._previsto_realizado_itens(p_tenant_id uuid, p_ano integer)
returns table (
  situacao text, origem text, origem_id uuid, mes date, data date, vencimento date, atrasado boolean,
  dinheiro text, lado text, valor numeric, subtipo_id uuid, tipo_id uuid, empresa_id uuid, regional_id uuid
)
language sql
stable
security definer
set search_path = public
as $function$
with
hoje as (select public.hoje_em_sao_paulo() as d),
-- O plano novo pelo código ("04.001").
cod as (
  select t.codigo || '.' || s.codigo as cod, s.id as subtipo_id, s.tipo_id, s.natureza
    from public.plano_novo_subtipos s
    join public.plano_novo_tipos t on t.id = s.tipo_id
   where s.tenant_id = p_tenant_id
),
-- O de-para do plano atual: com um alvo, o subtipo; com mais de um, só o tipo.
depara as (
  select d.subtipo_atual_id,
         case when count(*) = 1 then (array_agg(s.id))[1] end as subtipo_id,
         (array_agg(s.tipo_id order by d.ordem))[1] as tipo_id
    from public.plano_depara_atual d
    join public.plano_novo_subtipos s on s.id = d.subtipo_novo_id
   where d.tenant_id = p_tenant_id
   group by d.subtipo_atual_id
),
atual as (
  select s.id, t.codigo || '.' || s.codigo as cod
    from public.plano_contas_subtipos s
    join public.plano_contas_tipos t on t.id = s.tipo_id
   where s.tenant_id = p_tenant_id
),
servico as (
  select c.id, case lower(public.unaccent(c.nome))
                 when 'ativacao' then '01.001' when 'conteudo' then '01.002' when 'midia' then '01.003'
                 when 'fee' then '01.004' when 'always on' then '01.005' end as cod
    from public.categorias_dominio c
   where c.tenant_id = p_tenant_id and c.escopo = 'projeto'
),
cargas as materialized (
  select id, tipo from public.historico_cargas where tenant_id = p_tenant_id and situacao = 'ativa'
),
-- Os jobs da planilha: o serviço e a marca de projeto proprietário (COPA, CMH).
hj as materialized (
  select h.carga_id, h.chave, h.job_id, h.created_at, s.cod as cod_servico,
         upper(btrim(coalesce(h.regional_planilha, ''))) in ('COPA', 'CMH') as proprietario
    from public.historico_jobs h
    join cargas c on c.id = h.carga_id
    left join servico s on s.id = h.servico_id
   where h.tenant_id = p_tenant_id
),
hj_ultimo as (
  select distinct on (chave) chave, cod_servico, proprietario from hj order by chave, created_at desc
),
jobs_rel as materialized (
  select j.id, j.regional_id, s.cod as cod_servico,
         exists (select 1 from hj where hj.job_id = j.id and hj.proprietario) as proprietario
    from public.jobs j
    left join servico s on s.id = j.servico_id
   where j.tenant_id = p_tenant_id
),
-- A nota aberta nas partes dela: cada job, BV ou save, com a categoria e a regional.
nota as materialized (
  select i.faturamento_id, i.job_id, i.cod, coalesce(i.regional_id, fr.regional_id) as regional_id,
         i.valor / nullif(i.da_nota, 0)
           * coalesce(fr.percentual / 100.0, 1) as fator
    from (
      select fi.faturamento_id, fi.valor, sum(fi.valor) over (partition by fi.faturamento_id) as da_nota,
             coalesce(jr.id, jb.id) as job_id,
             coalesce(jr.regional_id, jb.regional_id) as regional_id,
             case fi.origem_tipo
               when 'bv' then '04.002'
               when 'save' then '01.006'
               when 'job' then case when jr.proprietario then '01.008' else jr.cod_servico end
               else case when hu.proprietario then '01.008' else hu.cod_servico end
             end as cod
        from public.faturamento_itens fi
        left join jobs_rel jr on jr.id = fi.origem_id and fi.origem_tipo in ('job', 'save')
        left join public.itens_bv bv on bv.id = fi.origem_id and fi.origem_tipo = 'bv'
        left join public.jobs_itens_orcado io on io.id = bv.job_item_orcado_id
        left join jobs_rel jb on jb.id = io.job_id
        left join hj_ultimo hu on hu.chave = fi.job_planilha_chave
       where fi.tenant_id = p_tenant_id
    ) i
    left join public.faturamentos_regionais fr on fr.faturamento_id = i.faturamento_id and i.regional_id is null
),
avulsa_parte as (
  select r.conta_avulsa_id, r.regional_id, r.percentual / 100.0 as fator
    from public.contas_avulsas_regionais r
   where r.tenant_id = p_tenant_id
),
retido as (
  select lancamento_id, sum(valor) as v from public.baixas_retencoes where tenant_id = p_tenant_id group by 1
),
-- O que já quitou cada título: o líquido mais o retido (os juros não quitam).
baixado as materialized (
  select l.pedido_compra_parcela_id, l.conta_avulsa_id, l.titulo_receber_id, sum(l.valor + coalesce(r.v, 0)) as v
    from public.lancamentos_financeiros l
    left join retido r on r.lancamento_id = l.id
   where l.tenant_id = p_tenant_id and l.origem in ('pp_baixa', 'avulsa_baixa', 'titulo_baixa')
   group by 1, 2, 3
),
-- A baixa que a planilha já conta no período ou na cauda (decisões 261 e 270).
gemea as materialized (
  select distinct b.lancamento_id
    from public.historico_movimento_baixas b
    join public.historico_movimentos h on h.id = b.historico_movimento_id
    join cargas c on c.id = h.carga_id and c.tipo in ('periodo', 'cauda')
   where b.tenant_id = p_tenant_id
),
fatura as (
  select f.id, f.status::text as status, cc.empresa_id,
         case when f.status = 'paga' then pg.data else f.data_vencimento end as data
    from public.faturas_cartao f
    join public.cartoes_credito cc on cc.id = f.cartao_credito_id
    left join lateral (
      select max(l.data_movimento) as data
        from public.lancamentos_financeiros l
        join public.contas_bancarias cb on cb.id = l.conta_bancaria_id and cb.tipo <> 'cartao_credito'
       where l.fatura_cartao_id = f.id and l.origem = 'fatura_cartao_baixa') pg on true
   where f.tenant_id = p_tenant_id and f.status <> 'cancelada'
),
lanc as (
  -- Baixas nas contas do banco.
  select l.id, 'realizado' as situacao, l.data_movimento as data, l.natureza::text as natureza, l.valor, l.empresa_id,
         l.regional_id, l.job_id, l.conta_avulsa_id, l.titulo_receber_id, l.plano_conta_subtipo_id, l.desembolso_id
    from public.lancamentos_financeiros l
    join public.contas_bancarias cb on cb.id = l.conta_bancaria_id and cb.tipo <> 'cartao_credito'
   where l.tenant_id = p_tenant_id
     and l.data_movimento between make_date(p_ano, 1, 1) and make_date(p_ano, 12, 31)
     and l.origem not in ('transferencia_saida', 'transferencia_entrada', 'devolucao_bancaria', 'mutuo_saida', 'mutuo_entrada',
                          'fatura_cartao_baixa', 'fatura_cartao_baixa_estornada', 'fatura_cartao_estorno')
     and not exists (select 1 from gemea g where g.lancamento_id = l.id)
  union all
  -- Itens do cartão: contam quando a fatura é paga; até lá, no vencimento dela.
  select l.id, case when f.status = 'paga' then 'realizado' else 'aberto' end, f.data, l.natureza::text, l.valor,
         coalesce(l.empresa_id, f.empresa_id), l.regional_id, l.job_id, l.conta_avulsa_id, null, l.plano_conta_subtipo_id, l.desembolso_id
    from public.lancamentos_financeiros l
    join fatura f on f.id = l.fatura_cartao_id
   where l.tenant_id = p_tenant_id and l.papel_na_fatura in ('item', 'ajuste')
),
bruto as (
  select l.situacao, 'lancamento' as origem, l.id as origem_id, l.data, l.data as vencimento, l.natureza, l.valor as total,
         coalesce(n.fator, ap.fator, 1) as fator, l.empresa_id,
         coalesce(n.regional_id, jr.regional_id, ap.regional_id, l.regional_id) as regional_id,
         case when iof.lancamento_id is not null then '09.006'
              when l.titulo_receber_id is not null then n.cod
              when a.cod = '02.999' or (a.cod is null and l.job_id is not null)
                then case when jr.proprietario then '04.003' else '04.001' end
         end as cod,
         l.plano_conta_subtipo_id as atual_id, null::uuid as subtipo_id, null::uuid as tipo_id
    from lanc l
    left join atual a on a.id = l.plano_conta_subtipo_id
    left join public.titulos_receber tr on tr.id = l.titulo_receber_id
    left join nota n on n.faturamento_id = tr.faturamento_id
    left join jobs_rel jr on jr.id = l.job_id and l.titulo_receber_id is null
    left join avulsa_parte ap on ap.conta_avulsa_id = l.conta_avulsa_id and l.job_id is null
    left join public.mutuos_iof iof on iof.lancamento_id = l.id
  union all
  -- A planilha histórica: o período e a cauda, e a previsão já ligada ao banco.
  select 'realizado', 'historico', h.id, h.data, h.data, case when h.valor >= 0 then 'entrada' else 'saida' end, abs(h.valor), 1,
         h.empresa_id, h.regional_id,
         case when dp.como = 'servico' then case when j.proprietario then '01.008' else j.cod_servico end
              when dp.subtipo_novo_id = (select subtipo_id from cod where cod = '04.001') and j.proprietario then '04.003' end,
         h.plano_conta_subtipo_id, dp.subtipo_novo_id, dp.tipo_novo_id
    from public.historico_movimentos h
    join cargas c on c.id = h.carga_id and (c.tipo in ('periodo', 'cauda') or (c.tipo = 'previsao' and h.extrato_linha_id is not null))
    left join public.plano_depara_planilha dp
      on dp.tenant_id = h.tenant_id and dp.grupo = h.grupo and dp.cod = lower(btrim(coalesce(h.cod, '')))
    left join hj j on j.carga_id = h.carga_id and j.chave = h.job_chave
   where h.tenant_id = p_tenant_id and h.classe in ('dre', 'sem classificação') and h.valor <> 0
     and h.data between make_date(p_ano, 1, 1) and make_date(p_ano, 12, 31)
  union all
  select 'aberto', 'pp', par.id,
         case when f.id is not null then f.data
              when p.forma_pagamento = 'cartao_credito' and p.cartao_credito_id is not null then public.proxima_fatura_cartao(p.cartao_credito_id, par.data_pagamento)
              else par.data_pagamento end,
         coalesce(f.data, par.data_pagamento), 'saida', par.valor - coalesce(b.v, 0), 1, p.empresa_id, jr.regional_id,
         case when a.cod is null or a.cod = '02.999' then case when jr.proprietario then '04.003' else '04.001' end end,
         p.plano_conta_subtipo_id, null, null
    from public.pedidos_compra_parcelas par
    join public.pedidos_compra p on p.id = par.pedido_compra_id
    left join jobs_rel jr on jr.id = p.job_id
    left join atual a on a.id = p.plano_conta_subtipo_id
    left join fatura f on f.id = par.fatura_cartao_id
    left join baixado b on b.pedido_compra_parcela_id = par.id
   where p.tenant_id = p_tenant_id and p.status in ('aprovada', 'pago') and par.pago_em is null
  union all
  select 'aberto', 'avulsa', a.id,
         case when f.id is not null then f.data
              when a.forma_pagamento = 'cartao_credito' and a.cartao_credito_id is not null
                then public.proxima_fatura_cartao(a.cartao_credito_id, coalesce(a.data_compra, a.data_pagamento, a.data_prevista_pagamento))
              else coalesce(a.data_pagamento, a.data_prevista_pagamento) end,
         coalesce(f.data, a.data_pagamento, a.data_prevista_pagamento), a.natureza::text, a.valor - coalesce(b.v, 0),
         coalesce(ap.fator, 1), a.empresa_id, coalesce(jr.regional_id, ap.regional_id, a.regional_id),
         case when at.cod = '02.999' then case when jr.proprietario then '04.003' else '04.001' end end,
         a.plano_conta_subtipo_id, null, null
    from public.contas_avulsas a
    left join jobs_rel jr on jr.id = a.job_id
    left join atual at on at.id = a.plano_conta_subtipo_id
    left join avulsa_parte ap on ap.conta_avulsa_id = a.id and a.job_id is null
    left join fatura f on f.id = a.fatura_cartao_id
    left join baixado b on b.conta_avulsa_id = a.id
   where a.tenant_id = p_tenant_id and a.status = 'aprovada'
  union all
  select 'aberto', 'desembolso', par.id, par.data_pagamento, par.data_pagamento, 'saida', par.valor, coalesce(r.percentual / 100.0, 1),
         d.empresa_id, coalesce(jr.regional_id, r.regional_id),
         case when d.job_id is not null then case when jr.proprietario then '04.003' else '04.001' end end, null, null, null
    from public.desembolsos_parcelas par
    join public.desembolsos d on d.id = par.desembolso_id
    left join jobs_rel jr on jr.id = d.job_id
    left join public.desembolsos_regionais r on r.desembolso_id = d.id and d.job_id is null
   where d.tenant_id = p_tenant_id and d.status in ('aprovada', 'pago') and par.pago_em is null
  union all
  select 'aberto', 'titulo', t.id, coalesce(t.data_previsao_recebimento, t.data_vencimento), t.data_vencimento, 'entrada',
         t.valor - coalesce(b.v, 0), coalesce(n.fator, 1), t.empresa_id, coalesce(n.regional_id, t.regional_id), n.cod,
         f.plano_conta_subtipo_id, null, (select tipo_id from cod where cod = '01.001')
    from public.titulos_receber t
    join public.faturamentos f on f.id = t.faturamento_id
    left join nota n on n.faturamento_id = t.faturamento_id
    left join baixado b on b.titulo_receber_id = t.id
   where t.tenant_id = p_tenant_id and t.status = 'em_aberto'
  union all
  select 'aberto', 'imposto', i.id, i.vencimento, i.vencimento, 'saida', i.valor, coalesce(r.percentual / 100.0, 1), r.empresa_id, r.regional_id,
         case i.tributo when 'ISS' then '02.001' when 'ISS_RET' then '02.001' when 'PIS' then '02.002' when 'COFINS' then '02.003'
              when 'IRPJ' then '10.001' when 'CSLL' then '10.002' when 'IOF' then '09.006' else '06.028' end, null, null, null
    from public.impostos_a_pagar i
    left join public.impostos_a_pagar_rateio r on r.imposto_a_pagar_id = i.id
   where i.tenant_id = p_tenant_id and i.status = 'a_pagar'
  union all
  select 'aberto', 'devolucao', d.id, d.data_pagamento, d.data_pagamento, 'entrada', d.valor, 1, d.empresa_id, jr.regional_id,
         case when jr.proprietario then '04.003' else '04.001' end, null, null, null
    from public.pp_verba_devolucoes d
    join public.pedidos_compra p on p.id = d.pedido_compra_id
    left join jobs_rel jr on jr.id = p.job_id
   where d.tenant_id = p_tenant_id and d.pago_em is null
),
-- A categoria: a da regra, a do de-para da planilha, a do plano atual.
categoria as (
  select b.situacao, b.origem, b.origem_id, b.data, b.vencimento, b.natureza, b.total, b.fator, b.empresa_id, b.regional_id,
         coalesce(c.subtipo_id, b.subtipo_id, case when b.tipo_id is null or b.origem = 'titulo' then d.subtipo_id end) as subtipo_id,
         coalesce(c.tipo_id, case when b.origem = 'titulo' then coalesce(d.tipo_id, b.tipo_id) else coalesce(b.tipo_id, d.tipo_id) end) as tipo_id
    from bruto b
    left join cod c on c.cod = b.cod
    left join depara d on d.subtipo_atual_id = b.atual_id
   where b.total > 0.004
),
-- O rateio em centavos: a maior parte absorve a sobra, e as partes somam o título.
partes as (
  select c.*,
         round(c.total * c.fator, 2) as parte,
         sum(round(c.total * c.fator, 2)) over (partition by c.situacao, c.origem, c.origem_id) as soma,
         row_number() over (partition by c.situacao, c.origem, c.origem_id order by c.fator desc, c.regional_id, c.subtipo_id) as n
    from categoria c
)
select p.situacao, p.origem, p.origem_id,
       case when p.situacao = 'aberto' then greatest(date_trunc('month', p.data)::date, date_trunc('month', h.d)::date)
            else date_trunc('month', p.data)::date end as mes,
       p.data, p.vencimento,
       (p.situacao = 'aberto' and p.vencimento < h.d) as atrasado,
       p.natureza as dinheiro,
       x.lado,
       (case when x.lado = p.natureza then 1 else -1 end) * (p.parte + case when p.n = 1 then p.total - p.soma else 0 end) as valor,
       p.subtipo_id, p.tipo_id, p.empresa_id, p.regional_id
  from partes p
  cross join hoje h
  left join public.plano_novo_subtipos s on s.id = p.subtipo_id
  left join public.plano_novo_tipos t on t.id = coalesce(s.tipo_id, p.tipo_id)
  cross join lateral (
    select case
             when s.natureza in ('entrada', 'saida') then s.natureza
             when s.id is null and t.codigo = '01' then 'entrada'
             when s.id is null and t.codigo not in ('09', '11', '13') then 'saida'
             else p.natureza
           end as lado) x
 where coalesce(t.codigo || '.' || s.codigo, '') <> '13.998'
$function$;
revoke all on function public._previsto_realizado_itens(uuid, integer) from public, anon, authenticated;

-- A grade do ano. `tipo_id` sem `subtipo_id` é "A classificar"; sem os dois,
-- "Sem categoria". O cliente em atraso não soma no realizar: só em `atraso`.
create or replace function public.previsto_realizado_do_ano(p_tenant_id uuid, p_ano integer, p_versao_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_linhas  jsonb;
  v_valores jsonb;
begin
  if not (public.is_tenant_admin(p_tenant_id) or public.is_tenant_financeiro(p_tenant_id)) then
    return null;
  end if;
  select coalesce(jsonb_agg(to_jsonb(g)), '[]'::jsonb) into v_linhas
    from (
      select i.mes, i.subtipo_id, i.tipo_id, i.lado, i.empresa_id, i.regional_id,
             coalesce(sum(i.valor) filter (where i.situacao = 'realizado'), 0) as realizado,
             coalesce(sum(i.valor) filter (where i.situacao = 'aberto' and not (coalesce(i.atrasado, false) and i.dinheiro = 'entrada')), 0) as realizar,
             coalesce(sum(i.valor) filter (where i.atrasado), 0) as atraso
        from public._previsto_realizado_itens(p_tenant_id, p_ano) i
       where i.mes between make_date(p_ano, 1, 1) and make_date(p_ano, 12, 1)
       group by 1, 2, 3, 4, 5, 6
    ) g;
  select coalesce(jsonb_agg(jsonb_build_object(
           'mes', v.mes, 'subtipo_id', v.subtipo_id, 'lado', v.natureza,
           'empresa_id', v.empresa_id, 'regional_id', v.regional_id, 'valor', v.valor)), '[]'::jsonb)
    into v_valores
    from public.orcamento_financeiro_valores v
    join public.orcamento_financeiro_versoes o on o.id = v.versao_id
   where v.versao_id = p_versao_id and o.tenant_id = p_tenant_id and o.ano = p_ano;
  return jsonb_build_object('linhas', v_linhas, 'valores', v_valores);
end;
$function$;

-- Os títulos de um número: as categorias (ou os tipos, para "A classificar"; ou
-- nada, para "Sem categoria") nos meses pedidos. Cada título vem com as partes
-- por empresa e regional, para a tela aplicar o mesmo filtro da grade.
create or replace function public.previsto_realizado_titulos(
  p_tenant_id uuid, p_ano integer, p_meses date[], p_lado text, p_subtipos uuid[], p_tipos uuid[],
  p_situacao text, p_limite integer default 200, p_pular integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $function$
declare
  v_res jsonb;
begin
  if not (public.is_tenant_admin(p_tenant_id) or public.is_tenant_financeiro(p_tenant_id)) then
    return null;
  end if;
  with titulos as (
    select i.situacao, i.origem, i.origem_id, i.data, i.vencimento, i.atrasado, i.dinheiro, sum(i.valor) as valor,
           jsonb_agg(jsonb_build_object('empresa_id', i.empresa_id, 'regional_id', i.regional_id, 'valor', i.valor)) as partes
      from public._previsto_realizado_itens(p_tenant_id, p_ano) i
     where i.mes = any (p_meses)
       and (p_situacao = 'ambos' or i.situacao = p_situacao)
       and case
             when coalesce(cardinality(p_subtipos), 0) = 0 and coalesce(cardinality(p_tipos), 0) = 0
               then i.subtipo_id is null and i.tipo_id is null
             else i.lado = p_lado
              and (i.subtipo_id = any (p_subtipos) or (i.subtipo_id is null and i.tipo_id = any (p_tipos)))
           end
     group by 1, 2, 3, 4, 5, 6, 7
  ),
  pagina as (
    select * from titulos
     order by (situacao = 'aberto'), atrasado desc, data, origem_id
     limit least(greatest(coalesce(p_limite, 200), 1), 500) offset greatest(coalesce(p_pular, 0), 0)
  )
  select jsonb_build_object(
    'total', (select count(*) from titulos),
    'titulos', coalesce((
      select jsonb_agg(jsonb_build_object(
               'situacao', g.situacao, 'origem', g.origem, 'origem_id', g.origem_id, 'data', g.data, 'vencimento', g.vencimento,
               'atrasado', g.atrasado, 'dinheiro', g.dinheiro, 'valor', g.valor, 'partes', g.partes,
               'documento', coalesce(
                 pp.codigo || case when par.numero is not null then ' ' || par.numero else '' end,
                 'NF ' || fa.numero_nf || '/' || tr.numero_parcela, av.codigo, de.codigo, im.titulo, 'Planilha'),
               'parte', coalesce(fo.nome, fo.razao_social, cl.nome_fantasia, cl.razao_social, co.nome, nullif(h.fornecedor, ''),
                 nullif(h.descricao, ''), l.descricao, av.descricao, de.descricao, im.descricao),
               'job', coalesce(j.codigo, nullif(h.job_nome, '')),
               'titulo_id', coalesce(par.id, tr.id, av.id, dpar.id, im.id),
               'vencimento_original', coalesce(par.data_pagamento_primeira, av.data_pagamento_primeira),
               'titulo_valor', coalesce(tr.valor, par.valor, av.valor),
               'retido', (select sum(r.valor) from public.baixas_retencoes r where r.lancamento_id = l.id),
               'juros_de_baixa', l.origem = 'juros_baixa'
             ) order by (g.situacao = 'aberto'), g.atrasado desc, g.data, g.origem_id)
        from pagina g
        left join public.lancamentos_financeiros l on g.origem = 'lancamento' and l.id = g.origem_id
        left join public.historico_movimentos h on g.origem = 'historico' and h.id = g.origem_id
        left join public.pp_verba_devolucoes dv on dv.id = case when g.origem = 'devolucao' then g.origem_id else l.pp_verba_devolucao_id end
        left join public.pedidos_compra_parcelas par on par.id = case when g.origem = 'pp' then g.origem_id else l.pedido_compra_parcela_id end
        left join public.pedidos_compra pp on pp.id = coalesce(par.pedido_compra_id, l.pedido_compra_id, dv.pedido_compra_id)
        left join public.titulos_receber tr on tr.id = case when g.origem = 'titulo' then g.origem_id else l.titulo_receber_id end
        left join public.faturamentos fa on fa.id = tr.faturamento_id
        left join public.contas_avulsas av on av.id = case when g.origem = 'avulsa' then g.origem_id else l.conta_avulsa_id end
        left join public.desembolsos_parcelas dpar on dpar.id = case when g.origem = 'desembolso' then g.origem_id else l.desembolso_parcela_id end
        left join public.desembolsos de on de.id = dpar.desembolso_id
        left join public.impostos_a_pagar im on im.id = case when g.origem = 'imposto' then g.origem_id else l.imposto_a_pagar_id end
        left join public.fornecedores fo on fo.id = coalesce(l.fornecedor_id, pp.fornecedor_id, av.fornecedor_id, de.fornecedor_id, fa.fornecedor_id)
        left join public.clientes cl on cl.id = coalesce(l.cliente_id, fa.cliente_id, av.cliente_id)
        left join public.colaboradores co on co.id = av.colaborador_id
        left join public.jobs j on j.id = coalesce(l.job_id, pp.job_id, av.job_id, fa.job_referencia_id,
          (select case when count(distinct fi.origem_id) = 1 then (array_agg(fi.origem_id))[1] end
             from public.faturamento_itens fi where fi.faturamento_id = fa.id and fi.origem_tipo = 'job'))
    ), '[]'::jsonb))
    into v_res;
  return v_res;
end;
$function$;

comment on function public.previsto_realizado_do_ano(uuid, integer, uuid) is
  'Decisão 317: o realizado, o realizar e o atraso do ano por mês e categoria do plano novo, com o previsto da versão. Só administrador e financeiro.';
comment on function public.previsto_realizado_titulos(uuid, integer, date[], text, uuid[], uuid[], text, integer, integer) is
  'Decisão 317: os títulos por trás de um número do Previsto x Realizado. Só administrador e financeiro.';
revoke all on function public.previsto_realizado_do_ano(uuid, integer, uuid) from public, anon;
revoke all on function public.previsto_realizado_titulos(uuid, integer, date[], text, uuid[], uuid[], text, integer, integer) from public, anon;
grant execute on function public.previsto_realizado_do_ano(uuid, integer, uuid) to authenticated;
grant execute on function public.previsto_realizado_titulos(uuid, integer, date[], text, uuid[], uuid[], text, integer, integer) to authenticated;
