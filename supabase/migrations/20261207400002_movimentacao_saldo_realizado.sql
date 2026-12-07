-- =============================================================================
-- 20261207400002 — Movimentação da conta: o saldo só do realizado e o
-- documento para editar, em cada linha (decisão 299, ajuste de 07/12/2026)
-- =============================================================================
-- Pedido do Gustavo, como no Omie: a grade troca Crédito e Débito por um
-- Valor só e mostra duas colunas de saldo, "Saldo" (só o realizado; o
-- previsto não o muda) e "Saldo previsto" (realizado + previsto, o "saldo"
-- que a função já devolvia).
--
-- `movimentacao_da_conta` passa a devolver também `saldo_realizado` em
-- cada linha: o saldo realizado na véspera do período mais o realizado até a
-- linha, na mesma ordem. Nada mais muda (mesma assinatura, mesmo resumo,
-- mesmos filtros).
--
-- Também devolve, por linha, o documento que o lápis abre para editar:
-- `avulsa_id` (a avulsa, também a de recorrência) e `desembolso_id` (o
-- desembolso da parcela), no previsto e na baixa realizada.
--
-- Mudança ADITIVA: três campos a mais no JSON.
-- =============================================================================

-- p_situacao: 'todas' | 'conciliado' | 'a_conciliar' | 'previsto' | 'atrasado'
-- p_tipo:     'todos' | 'entradas' | 'saidas'
-- Devolve o resumo do período (sem filtro), a contagem por situação (com o
-- tipo e a busca), o total filtrado e a página pedida, com o saldo de cada
-- linha calculado sobre o período inteiro, na ordem da data.
create or replace function public.movimentacao_da_conta(
  p_conta_id  uuid,
  p_de        date,
  p_ate       date,
  p_situacao  text default 'todas',
  p_tipo      text default 'todos',
  p_busca     text default null,
  p_limite    integer default 50,
  p_offset    integer default 0
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $function$
declare
  v_conta     public.contas_bancarias%rowtype;
  v_hoje      date := public.hoje_em_sao_paulo();
  v_busca     text := nullif(lower(public.unaccent(btrim(coalesce(p_busca, '')))), '');
  v_saldo_ant numeric := 0;
  v_res       jsonb;
begin
  select * into v_conta from public.contas_bancarias where id = p_conta_id;
  if not found then
    return null;
  end if;
  p_limite := least(greatest(coalesce(p_limite, 50), 1), 100);
  p_offset := greatest(coalesce(p_offset, 0), 0);

  -- O saldo realizado na véspera do período (como calcularSaldoAnterior).
  if p_de > v_conta.saldo_inicial_data then
    v_saldo_ant := v_conta.saldo_inicial
      + coalesce((
          select sum(case when l.natureza = 'entrada' then l.valor else -l.valor end)
            from public.lancamentos_financeiros l
           where l.tenant_id = v_conta.tenant_id and l.conta_bancaria_id = p_conta_id
             and l.data_movimento >= v_conta.saldo_inicial_data and l.data_movimento < p_de), 0)
      + coalesce((
          select sum(h.valor)
            from public.historico_movimentos h
            join public.historico_cargas c on c.id = h.carga_id and c.situacao = 'ativa' and c.tipo in ('cauda', 'previsao')
           where h.tenant_id = v_conta.tenant_id and h.conta_bancaria_id = p_conta_id
             and (c.tipo = 'cauda' or h.extrato_linha_id is not null)
             and h.data >= v_conta.saldo_inicial_data and h.data < p_de), 0);
  else
    v_saldo_ant := v_conta.saldo_inicial;
  end if;

  with
  padrao as (
    select p.conta_entrada_id, p.conta_saida_id
      from public.movimentacao_contas_padrao p
     where p.tenant_id = v_conta.tenant_id
  ),
  -- O previsto: um título por linha (a vw_fluxo_caixa abre o título pelo
  -- rateio das regionais; aqui ele volta a ser um).
  prev_bruto as (
    select f.origem_tipo, f.origem_id, f.natureza,
           min(f.data_evento) as data,
           sum(f.valor) as valor,
           min(f.descricao) as descricao,
           (array_agg(f.fornecedor_id) filter (where f.fornecedor_id is not null))[1] as fornecedor_id,
           (array_agg(f.cliente_id) filter (where f.cliente_id is not null))[1] as cliente_id,
           (array_agg(f.job_id) filter (where f.job_id is not null))[1] as job_id,
           (array_agg(f.empresa_id) filter (where f.empresa_id is not null))[1] as empresa_id,
           count(distinct f.regional_id) as n_regionais,
           (array_agg(f.regional_id) filter (where f.regional_id is not null))[1] as regional_id
      from public.vw_fluxo_caixa f
     where f.tenant_id = v_conta.tenant_id and f.situacao = 'previsto' and f.classe = 'titulo'
     group by f.origem_tipo, f.origem_id, f.natureza
  ),
  prev as (
    select b.*,
           coalesce(
             e.conta_bancaria_id,
             case when b.origem_tipo in ('avulsa', 'recorrente') then a.conta_bancaria_prevista_id end,
             case when b.natureza = 'entrada' then (select conta_entrada_id from padrao) else (select conta_saida_id from padrao) end
           ) as conta_id,
           (e.conta_bancaria_id is not null) as escolhida,
           case when b.origem_tipo in ('avulsa', 'recorrente') then a.plano_conta_tipo_id
                when b.origem_tipo = 'pp' then pc.plano_conta_tipo_id end as tipo_id,
           case when b.origem_tipo in ('avulsa', 'recorrente') then a.plano_conta_subtipo_id
                when b.origem_tipo = 'pp' then pc.plano_conta_subtipo_id end as subtipo_id,
           a.colaborador_id,
           dp.desembolso_id
      from prev_bruto b
      left join public.movimentacao_conta_prevista e on e.origem_tipo = b.origem_tipo and e.origem_id = b.origem_id
      left join public.contas_avulsas a on b.origem_tipo in ('avulsa', 'recorrente') and a.id = b.origem_id
      left join public.pedidos_compra_parcelas pp on b.origem_tipo = 'pp' and pp.id = b.origem_id
      left join public.pedidos_compra pc on pc.id = pp.pedido_compra_id
      left join public.desembolsos_parcelas dp on b.origem_tipo = 'desembolso' and dp.id = b.origem_id
     where b.valor > 0
  ),
  prev_da_conta as (
    select * from prev where conta_id = p_conta_id
  ),
  em_aberto_antes as (
    select coalesce(sum(case when natureza = 'entrada' then valor else -valor end) filter (where data < v_hoje), 0) as atrasados,
           coalesce(sum(case when natureza = 'entrada' then valor else -valor end) filter (where data >= v_hoje), 0) as previstos
      from prev_da_conta
     where data < p_de
  ),
  linhas as (
    -- Realizado: os lançamentos da conta.
    select 'lancamento:' || l.id as chave, l.data_movimento as data, 0 as ordem_dia, l.created_at as ordem,
           case when lx.ligado or cm.lancamento_id is not null then 'conciliado' else 'a_conciliar' end as situacao,
           l.natureza::text as natureza, l.valor,
           l.descricao,
           coalesce(fo.nome, fo.razao_social, cl.nome_fantasia, cl.razao_social) as contraparte,
           j.codigo as job,
           pt.nome as tipo_nome, ps.nome as subtipo_nome,
           coalesce(em.nome_fantasia, em.razao_social) as empresa,
           coalesce(rj.nome, rl.nome) as regional,
           false as rateada,
           null::text as conta_do_previsto,
           case when lx.ligado then 'extrato' when cm.lancamento_id is not null then 'manual' end as conciliado_como,
           case when cm.lancamento_id is not null
                then coalesce(pr.nome, 'Financeiro') || ' · ' || to_char(cm.conciliado_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') end as conciliado_por,
           (l.origem::text like '%estornad%') as estornada,
           l.conta_avulsa_id as avulsa_id,
           l.desembolso_id as desembolso_id
      from public.lancamentos_financeiros l
      cross join lateral (select (l.extrato_linha_id is not null or exists (select 1 from public.historico_movimento_baixas hb join public.historico_movimentos hh on hh.id = hb.historico_movimento_id where hb.lancamento_id = l.id and hh.extrato_linha_id is not null)) as ligado) lx
      left join public.conciliacoes_manuais cm on cm.lancamento_id = l.id
      left join public.profiles pr on pr.id = cm.conciliado_por
      left join public.fornecedores fo on fo.id = l.fornecedor_id
      left join public.clientes cl on cl.id = l.cliente_id
      left join public.jobs j on j.id = l.job_id
      left join public.regionais rj on rj.id = j.regional_id
      left join public.regionais rl on rl.id = l.regional_id
      left join public.plano_contas_tipos pt on pt.id = l.plano_conta_tipo_id
      left join public.plano_contas_subtipos ps on ps.id = l.plano_conta_subtipo_id
      left join public.empresas em on em.id = l.empresa_id
     where l.tenant_id = v_conta.tenant_id and l.conta_bancaria_id = p_conta_id
       and l.data_movimento between greatest(p_de, v_conta.saldo_inicial_data) and p_ate
    union all
    -- Realizado: a cauda da planilha (a mesma do Extrato).
    select 'historico:' || h.id, h.data, 0, h.created_at,
           case when h.extrato_linha_id is not null then 'conciliado' else 'a_conciliar' end,
           case when h.valor >= 0 then 'entrada' else 'saida' end, abs(h.valor),
           coalesce(h.descricao, ''),
           h.fornecedor,
           h.job_chave,
           pt.nome, ps.nome,
           h.empresa_nome,
           h.regional_nome,
           coalesce(h.regional_todas, false),
           null, case when h.extrato_linha_id is not null then 'extrato' end, null, false, null::uuid, null::uuid
      from public.historico_movimentos h
      join public.historico_cargas c on c.id = h.carga_id and c.situacao = 'ativa' and c.tipo in ('cauda', 'previsao')
      left join public.plano_contas_tipos pt on pt.id = h.plano_conta_tipo_id
      left join public.plano_contas_subtipos ps on ps.id = h.plano_conta_subtipo_id
     where h.tenant_id = v_conta.tenant_id and h.conta_bancaria_id = p_conta_id
       and (c.tipo = 'cauda' or h.extrato_linha_id is not null)
       and h.data between greatest(p_de, v_conta.saldo_inicial_data) and p_ate
    union all
    -- Previsto: os títulos em aberto que caem nesta conta.
    select p.origem_tipo || ':' || p.origem_id, p.data, 1, null::timestamptz,
           case when p.data < v_hoje then 'atrasado' else 'previsto' end,
           p.natureza::text, p.valor,
           p.descricao,
           coalesce(fo.nome, fo.razao_social, cl.nome_fantasia, cl.razao_social, co.nome),
           j.codigo,
           pt.nome, ps.nome,
           coalesce(em.nome_fantasia, em.razao_social),
           case when p.n_regionais > 1 then null else rg.nome end,
           p.n_regionais > 1,
           case when p.escolhida then 'financeiro' else 'padrao' end,
           null, null, false,
           case when p.origem_tipo in ('avulsa', 'recorrente') then p.origem_id end,
           p.desembolso_id
      from prev_da_conta p
      left join public.fornecedores fo on fo.id = p.fornecedor_id
      left join public.clientes cl on cl.id = p.cliente_id
      left join public.colaboradores co on co.id = p.colaborador_id
      left join public.jobs j on j.id = p.job_id
      left join public.regionais rg on rg.id = p.regional_id
      left join public.plano_contas_tipos pt on pt.id = p.tipo_id
      left join public.plano_contas_subtipos ps on ps.id = p.subtipo_id
      left join public.empresas em on em.id = p.empresa_id
     where p.data between p_de and p_ate
  ),
  com_saldo as (
    select x.*,
           (v_saldo_ant + (select atrasados + previstos from em_aberto_antes))
             + sum(case when x.natureza = 'entrada' then x.valor else -x.valor end)
               over (order by x.data, x.ordem_dia, x.ordem nulls last, x.chave rows between unbounded preceding and current row) as saldo,
           v_saldo_ant
             + sum(case when x.situacao in ('conciliado', 'a_conciliar')
                        then case when x.natureza = 'entrada' then x.valor else -x.valor end
                        else 0 end)
               over (order by x.data, x.ordem_dia, x.ordem nulls last, x.chave rows between unbounded preceding and current row) as saldo_realizado,
           row_number() over (order by x.data, x.ordem_dia, x.ordem nulls last, x.chave) as pos
      from linhas x
  ),
  do_tipo_e_busca as (
    select *
      from com_saldo s
     where (p_tipo = 'todos' or (p_tipo = 'entradas' and s.natureza = 'entrada') or (p_tipo = 'saidas' and s.natureza = 'saida'))
       and (v_busca is null or lower(public.unaccent(concat_ws(' ',
             s.descricao, s.contraparte, s.job, s.tipo_nome, s.subtipo_nome, s.empresa,
             replace(to_char(s.valor, 'FM999999999990.00'), '.', ',')))) like '%' || v_busca || '%')
  ),
  filtradas as (
    select * from do_tipo_e_busca where p_situacao = 'todas' or situacao = p_situacao
  )
  select jsonb_build_object(
    'saldo_anterior', v_saldo_ant,
    'atrasados_antes', (select atrasados from em_aberto_antes),
    'previstos_antes', (select previstos from em_aberto_antes),
    'entradas_realizadas', coalesce((select sum(valor) from com_saldo where natureza = 'entrada' and situacao in ('conciliado', 'a_conciliar')), 0),
    'saidas_realizadas', coalesce((select sum(valor) from com_saldo where natureza = 'saida' and situacao in ('conciliado', 'a_conciliar')), 0),
    'entradas_previstas', coalesce((select sum(valor) from com_saldo where natureza = 'entrada' and situacao in ('previsto', 'atrasado')), 0),
    'saidas_previstas', coalesce((select sum(valor) from com_saldo where natureza = 'saida' and situacao in ('previsto', 'atrasado')), 0),
    'contagem', jsonb_build_object(
      'todas', (select count(*) from do_tipo_e_busca),
      'conciliado', (select count(*) from do_tipo_e_busca where situacao = 'conciliado'),
      'a_conciliar', (select count(*) from do_tipo_e_busca where situacao = 'a_conciliar'),
      'previsto', (select count(*) from do_tipo_e_busca where situacao = 'previsto'),
      'atrasado', (select count(*) from do_tipo_e_busca where situacao = 'atrasado')),
    'total', (select count(*) from filtradas),
    'linhas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'chave', f.chave, 'data', f.data, 'situacao', f.situacao, 'natureza', f.natureza,
               'valor', f.valor, 'saldo', f.saldo, 'saldo_realizado', f.saldo_realizado, 'descricao', f.descricao, 'contraparte', f.contraparte,
               'job', f.job, 'tipo_nome', f.tipo_nome, 'subtipo_nome', f.subtipo_nome, 'empresa', f.empresa,
               'regional', f.regional, 'rateada', f.rateada, 'conta_do_previsto', f.conta_do_previsto,
               'conciliado_como', f.conciliado_como, 'conciliado_por', f.conciliado_por, 'estornada', f.estornada,
               'avulsa_id', f.avulsa_id, 'desembolso_id', f.desembolso_id)
             order by f.pos)
        from (select * from filtradas order by pos limit p_limite offset p_offset) f), '[]'::jsonb)
  ) into v_res;

  return v_res;
end;
$function$;
comment on function public.movimentacao_da_conta(uuid, date, date, text, text, text, integer, integer) is
  'Decisão 299: a Movimentação da conta no período (realizado e títulos previstos), com o saldo linha a linha, filtrada e paginada. Security invoker: vale o RLS (admin e financeiro).';
revoke all on function public.movimentacao_da_conta(uuid, date, date, text, text, text, integer, integer) from public, anon;
grant execute on function public.movimentacao_da_conta(uuid, date, date, text, text, text, integer, integer) to authenticated;
