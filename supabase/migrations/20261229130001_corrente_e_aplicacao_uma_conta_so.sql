-- Decisão 370: a corrente e a aplicação automática dela (Santander + ContaMax,
-- BB + Rende Fácil) são uma conta só na Conciliação, e a entrada por contas.
-- Protótipo aprovado pelo Gustavo e aceito pelo Tiago; duas regras escolhidas
-- pelo Gustavo em 29/12/2026:
--   - sem o extrato, ninguém mais lança a aplicação e o resgate automáticos.
--     Ao informar os DOIS saldos do banco, o sistema lança a transferência que
--     falta para a corrente ficar igual ao banco, já conciliada. Só quando a
--     soma das duas bate, ou sobra até 2% do saldo da aplicação;
--   - essa sobra é o rendimento. O título de rendimento é um por conta e mês:
--     do segundo em diante, entra um "Complemento do rendimento" no mesmo
--     centro, já conciliado.
--
-- Não altera nenhum dado: só funções. O par vem de
-- `contas_bancarias.conta_corrente_id` (decisão 249).
--
-- 1. `_aplicacao_automatica`: a aplicação ativa de uma corrente.
-- 2. `_a_conciliar_ate`: o movimento entre a corrente e a aplicação dela não
--    pede conciliação (o dinheiro não saiu da conta).
-- 3. `movimentacao_da_conta`: dois parâmetros novos, desligados por padrão
--    (drop + create, porque a assinatura muda; quem chama sem eles não muda):
--    `p_conta_inteira` junta a aplicação, `p_internas` mostra os automáticos.
-- 4. `conferencia_da_conta`: com aplicação, compara as duas no mesmo dia.
-- 5. `previa_dos_saldos_do_par` e `informar_saldos_do_par`.
-- 6. `fechar_conciliacao_pelo_saldo` e `reabrir_mes_da_conciliacao`: as duas
--    contas juntas.
-- 7. `conciliacao_entrada_das_contas`: uma linha por conta para a entrada.

-- ---------------------------------------------------------------------
-- 1. O par
-- ---------------------------------------------------------------------

create or replace function public._aplicacao_automatica(p_conta_id uuid)
returns uuid
language sql
stable
set search_path to 'public'
as $$
  -- Mais de uma aplicação na mesma corrente não acontece; se acontecer, cada
  -- conta segue sozinha.
  select (array_agg(a.id))[1]
    from public.contas_bancarias a
    join public.contas_bancarias c on c.id = a.conta_corrente_id and c.tenant_id = a.tenant_id and c.ativo
   where a.conta_corrente_id = p_conta_id and a.ativo and a.tipo = 'investimento'
  having count(*) = 1;
$$;
revoke all on function public._aplicacao_automatica(uuid) from public, anon;
-- A Movimentação roda com a permissão de quem abre: a leitura passa pelo RLS.
grant execute on function public._aplicacao_automatica(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2. O que está a conciliar
-- ---------------------------------------------------------------------

create or replace function public._a_conciliar_ate(p_conta_id uuid, p_ate date)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  with c as (select id, saldo_inicial_data from public.contas_bancarias where id = p_conta_id),
  x as (
    select case when l.natureza = 'entrada' then l.valor else -l.valor end as valor
      from public.lancamentos_financeiros l, c
     where l.conta_bancaria_id = c.id
       and l.data_movimento >= c.saldo_inicial_data and l.data_movimento <= p_ate
       and l.extrato_linha_id is null
       and not exists (select 1 from public.conciliacoes_manuais m where m.lancamento_id = l.id)
       and not exists (
         select 1 from public.historico_movimento_baixas hb
           join public.historico_movimentos hh on hh.id = hb.historico_movimento_id
          where hb.lancamento_id = l.id and hh.extrato_linha_id is not null)
       and not exists (
         select 1 from public.transferencias_contas t
          where t.id = l.transferencia_id and t.tipo = 'transferencia'
            and (public._aplicacao_automatica(t.conta_origem_id) = t.conta_destino_id
              or public._aplicacao_automatica(t.conta_destino_id) = t.conta_origem_id))
    union all
    select h.valor
      from public._historico_cauda_da_conta(p_conta_id, null, p_ate) h, c
     where h.extrato_linha_id is null and h.data >= c.saldo_inicial_data
  )
  select jsonb_build_object('n', count(*), 'soma', coalesce(round(sum(valor), 2), 0)) from x;
$$;
revoke all on function public._a_conciliar_ate(uuid, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. A Movimentação
-- ---------------------------------------------------------------------

drop function public.movimentacao_da_conta(uuid, date, date, text, text, text, integer, integer);
CREATE OR REPLACE FUNCTION public.movimentacao_da_conta(p_conta_id uuid, p_de date, p_ate date, p_situacao text DEFAULT 'todas'::text, p_tipo text DEFAULT 'todos'::text, p_busca text DEFAULT NULL::text, p_limite integer DEFAULT 50, p_offset integer DEFAULT 0, p_conta_inteira boolean DEFAULT false, p_internas boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare
  v_conta     public.contas_bancarias%rowtype;
  v_hoje      date := public.hoje_em_sao_paulo();
  v_busca     text := nullif(lower(public.unaccent(btrim(coalesce(p_busca, '')))), '');
  v_saldo_ant numeric := 0;
  -- A conta inteira (decisão 370): a corrente e a aplicação automática dela.
  v_ap        uuid := case when p_conta_inteira then public._aplicacao_automatica(p_conta_id) end;
  v_contas    uuid[] := array_remove(array[p_conta_id, v_ap], null);
  v_int_desde date;
  v_c         record;
  v_res       jsonb;
begin
  select * into v_conta from public.contas_bancarias where id = p_conta_id;
  if not found then
    return null;
  end if;
  p_limite := least(greatest(coalesce(p_limite, 50), 1), 100);
  p_offset := greatest(coalesce(p_offset, 0), 0);

  select max(c.saldo_inicial_data) into v_int_desde from public.contas_bancarias c where c.id = any (v_contas);

  -- O saldo realizado na véspera do período (como calcularSaldoAnterior), de
  -- cada conta. O movimento entre as duas soma zero.
  for v_c in select c.id, c.saldo_inicial, c.saldo_inicial_data from public.contas_bancarias c where c.id = any (v_contas) loop
    v_saldo_ant := v_saldo_ant + v_c.saldo_inicial;
    if p_de > v_c.saldo_inicial_data then
      v_saldo_ant := v_saldo_ant
        + coalesce((
            select sum(case when l.natureza = 'entrada' then l.valor else -l.valor end)
              from public.lancamentos_financeiros l
             where l.tenant_id = v_conta.tenant_id and l.conta_bancaria_id = v_c.id
               and l.data_movimento >= v_c.saldo_inicial_data and l.data_movimento < p_de), 0)
        + coalesce((
            select sum(h.valor)
              from public.historico_movimentos h
              join public.historico_cargas c on c.id = h.carga_id and c.situacao = 'ativa' and c.tipo in ('cauda', 'previsao')
             where h.tenant_id = v_conta.tenant_id and h.conta_bancaria_id = v_c.id
               and (c.tipo = 'cauda' or h.extrato_linha_id is not null)
               and h.data >= v_c.saldo_inicial_data and h.data < p_de), 0);
    end if;
  end loop;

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
             ce.conta_id,
             case when b.natureza = 'entrada' then (select conta_entrada_id from padrao) else (select conta_saida_id from padrao) end
           ) as conta_id,
           (e.conta_bancaria_id is not null) as escolhida,
           -- A sugestão do sistema, também quando o Financeiro escolheu outra
           -- (decisão 369): a tela diz de onde ela veio.
           coalesce(
             case when b.origem_tipo in ('avulsa', 'recorrente') then a.conta_bancaria_prevista_id end,
             ce.conta_id,
             case when b.natureza = 'entrada' then (select conta_entrada_id from padrao) else (select conta_saida_id from padrao) end
           ) as sugerida_id,
           case when b.origem_tipo in ('avulsa', 'recorrente') and a.conta_bancaria_prevista_id is not null then 'lancamento'
                when ce.conta_id is not null then 'empresa' else 'grupo' end as sugestao_de,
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
      -- A conta da empresa que valia no vencimento do título (decisão 369).
      -- Conta inativada depois não segura o título: ele volta à do grupo.
      left join lateral (
        select cb.id as conta_id
          from (select r.conta_entrada_id, r.conta_saida_id
                  from public.movimentacao_contas_da_empresa r
                 where r.tenant_id = v_conta.tenant_id and r.empresa_id = b.empresa_id and r.vale_desde <= b.data
                 order by r.vale_desde desc
                 limit 1) v
          join public.contas_bancarias cb
            on cb.id = case when b.natureza = 'entrada' then v.conta_entrada_id else v.conta_saida_id end and cb.ativo
      ) ce on true
     where b.valor > 0
  ),
  prev_da_conta as (
    select * from prev where conta_id = any (v_contas)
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
           l.desembolso_id as desembolso_id,
           null::uuid as sugerida_id,
           null::text as sugestao_de,
           -- O dinheiro que só foi da corrente para a aplicação, ou voltou.
           (tr.id is not null) as interna,
           (l.conta_bancaria_id = v_ap) is true as na_aplicacao
      from public.lancamentos_financeiros l
      cross join lateral (select (l.extrato_linha_id is not null or exists (select 1 from public.historico_movimento_baixas hb join public.historico_movimentos hh on hh.id = hb.historico_movimento_id where hb.lancamento_id = l.id and hh.extrato_linha_id is not null)) as ligado) lx
      join public.contas_bancarias cc on cc.id = l.conta_bancaria_id
      left join public.transferencias_contas tr
        on v_ap is not null and tr.id = l.transferencia_id and tr.tipo = 'transferencia' and l.data_movimento >= v_int_desde
       and ((tr.conta_origem_id = p_conta_id and tr.conta_destino_id = v_ap) or (tr.conta_origem_id = v_ap and tr.conta_destino_id = p_conta_id))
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
     where l.tenant_id = v_conta.tenant_id and l.conta_bancaria_id = any (v_contas)
       and l.data_movimento between greatest(p_de, cc.saldo_inicial_data) and p_ate
       -- Do movimento entre as duas, uma linha só: a da corrente.
       and (tr.id is null or l.conta_bancaria_id = p_conta_id)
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
           null, case when h.extrato_linha_id is not null then 'extrato' end, null, false, null::uuid, null::uuid, null::uuid, null::text,
           false, (h.conta_bancaria_id = v_ap) is true
      from public.historico_movimentos h
      join public.historico_cargas c on c.id = h.carga_id and c.situacao = 'ativa' and c.tipo in ('cauda', 'previsao')
      join public.contas_bancarias cc on cc.id = h.conta_bancaria_id
      left join public.plano_contas_tipos pt on pt.id = h.plano_conta_tipo_id
      left join public.plano_contas_subtipos ps on ps.id = h.plano_conta_subtipo_id
     where h.tenant_id = v_conta.tenant_id and h.conta_bancaria_id = any (v_contas)
       and (c.tipo = 'cauda' or h.extrato_linha_id is not null)
       and h.data between greatest(p_de, cc.saldo_inicial_data) and p_ate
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
           p.desembolso_id,
           p.sugerida_id, p.sugestao_de, false, false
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
             + sum(case when x.interna then 0 when x.natureza = 'entrada' then x.valor else -x.valor end)
               over (order by x.data, x.ordem_dia, x.ordem nulls last, x.chave rows between unbounded preceding and current row) as saldo,
           v_saldo_ant
             + sum(case when not x.interna and x.situacao in ('conciliado', 'a_conciliar')
                        then case when x.natureza = 'entrada' then x.valor else -x.valor end
                        else 0 end)
               over (order by x.data, x.ordem_dia, x.ordem nulls last, x.chave rows between unbounded preceding and current row) as saldo_realizado,
           row_number() over (order by x.data, x.ordem_dia, x.ordem nulls last, x.chave) as pos
      from linhas x
  ),
  do_tipo_e_busca as (
    select *
      from com_saldo s
     where (p_internas or not s.interna)
       and (p_tipo = 'todos' or (p_tipo = 'entradas' and s.natureza = 'entrada') or (p_tipo = 'saidas' and s.natureza = 'saida'))
       and (v_busca is null or lower(public.unaccent(concat_ws(' ',
             s.descricao, s.contraparte, s.job, s.tipo_nome, s.subtipo_nome, s.empresa,
             replace(to_char(s.valor, 'FM999999999990.00'), '.', ',')))) like '%' || v_busca || '%')
  ),
  filtradas as (
    select * from do_tipo_e_busca where p_situacao = 'todas' or (situacao = p_situacao and not interna)
  )
  select jsonb_build_object(
    'saldo_anterior', v_saldo_ant,
    'atrasados_antes', (select atrasados from em_aberto_antes),
    'previstos_antes', (select previstos from em_aberto_antes),
    'entradas_realizadas', coalesce((select sum(valor) from com_saldo where natureza = 'entrada' and not interna and situacao in ('conciliado', 'a_conciliar')), 0),
    'saidas_realizadas', coalesce((select sum(valor) from com_saldo where natureza = 'saida' and not interna and situacao in ('conciliado', 'a_conciliar')), 0),
    'entradas_previstas', coalesce((select sum(valor) from com_saldo where natureza = 'entrada' and situacao in ('previsto', 'atrasado')), 0),
    'saidas_previstas', coalesce((select sum(valor) from com_saldo where natureza = 'saida' and situacao in ('previsto', 'atrasado')), 0),
    'contagem', jsonb_build_object(
      'todas', (select count(*) from do_tipo_e_busca where not interna),
      'conciliado', (select count(*) from do_tipo_e_busca where not interna and situacao = 'conciliado'),
      'a_conciliar', (select count(*) from do_tipo_e_busca where not interna and situacao = 'a_conciliar'),
      'previsto', (select count(*) from do_tipo_e_busca where not interna and situacao = 'previsto'),
      'atrasado', (select count(*) from do_tipo_e_busca where not interna and situacao = 'atrasado')),
    'total', (select count(*) from filtradas),
    'internas', (select count(*) from com_saldo where interna),
    'linhas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'chave', f.chave, 'data', f.data, 'situacao', f.situacao, 'natureza', f.natureza,
               'valor', f.valor, 'saldo', f.saldo, 'saldo_realizado', f.saldo_realizado, 'descricao', f.descricao, 'contraparte', f.contraparte,
               'job', f.job, 'tipo_nome', f.tipo_nome, 'subtipo_nome', f.subtipo_nome, 'empresa', f.empresa,
               'regional', f.regional, 'rateada', f.rateada, 'conta_do_previsto', f.conta_do_previsto,
               'conciliado_como', f.conciliado_como, 'conciliado_por', f.conciliado_por, 'estornada', f.estornada,
               'avulsa_id', f.avulsa_id, 'desembolso_id', f.desembolso_id,
               'conta_sugerida', (select cs.nome from public.contas_bancarias cs where cs.id = f.sugerida_id), 'sugestao_de', f.sugestao_de,
               'interna', f.interna, 'na_aplicacao', f.na_aplicacao)
             order by f.pos)
        from (select * from filtradas order by pos limit p_limite offset p_offset) f), '[]'::jsonb)
  ) into v_res;

  return v_res;
end;
$function$;
revoke all on function public.movimentacao_da_conta(uuid, date, date, text, text, text, integer, integer, boolean, boolean) from public, anon;
grant execute on function public.movimentacao_da_conta(uuid, date, date, text, text, text, integer, integer, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 4. A conferência
-- ---------------------------------------------------------------------

-- O saldo informado de um dia: o último gravado.
create or replace function public._informado_no_dia(p_conta_id uuid, p_data date)
returns public.saldos_informados
language sql
stable
security definer
set search_path to 'public'
as $$
  select s.* from public.saldos_informados s
   where s.conta_bancaria_id = p_conta_id and s.data = p_data
   order by s.informado_em desc limit 1;
$$;
revoke all on function public._informado_no_dia(uuid, date) from public, anon, authenticated;

create or replace function public.conferencia_da_conta(p_conta_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_c        contas_bancarias%rowtype;
  v_s        saldos_informados%rowtype;
  v_sa       saldos_informados%rowtype;
  v_ap       uuid;
  v_dia      date;
  v_ate      date;
  v_hoje     date := (now() at time zone 'America/Sao_Paulo')::date;
  v_sis      numeric;
  v_sis_ap   numeric := 0;
  v_falta    jsonb;
  v_falta_ap jsonb := '{"n": 0, "soma": 0}';
  v_hj       jsonb;
  v_hj_ap    jsonb := '{"n": 0, "soma": 0}';
  v_ultimo   jsonb;
  v_fechavel jsonb;
begin
  select * into v_c from public.contas_bancarias where id = p_conta_id;
  if not found then return null; end if;
  perform public._exige_financeiro_conciliacao(v_c.tenant_id);

  v_ap := public._aplicacao_automatica(v_c.id);
  select f.ate into v_ate from public.conciliacao_fechamentos f where f.conta_bancaria_id = v_c.id and f.ativo;

  -- Do mais novo para o mais antigo. Com aplicação, só o dia em que o saldo
  -- das duas foi informado: antes disso não há o que comparar.
  for v_dia in
    select distinct s.data
      from public.saldos_informados s
     where s.conta_bancaria_id = v_c.id
       and (v_ap is null or exists (select 1 from public.saldos_informados a where a.conta_bancaria_id = v_ap and a.data = s.data))
     order by s.data desc
     limit 30
  loop
    exit when v_ultimo is not null and v_ate is not null and v_dia <= v_ate;
    v_s := public._informado_no_dia(v_c.id, v_dia);
    v_sis := public._saldo_da_conta_no_dia(v_c.id, v_dia);
    v_falta := public._a_conciliar_ate(v_c.id, v_dia);
    if v_ap is not null then
      v_sa := public._informado_no_dia(v_ap, v_dia);
      v_sis_ap := public._saldo_da_conta_no_dia(v_ap, v_dia);
      v_falta_ap := public._a_conciliar_ate(v_ap, v_dia);
    end if;

    if v_ultimo is null then
      v_ultimo := jsonb_build_object(
        'data', v_dia,
        'valor', v_s.valor + coalesce(v_sa.valor, 0),
        'sistema', v_sis + v_sis_ap,
        'diferenca', round(v_s.valor + coalesce(v_sa.valor, 0) - v_sis - v_sis_ap, 2),
        'a_conciliar', jsonb_build_object(
          'n', (v_falta->>'n')::int + (v_falta_ap->>'n')::int,
          'soma', (v_falta->>'soma')::numeric + (v_falta_ap->>'soma')::numeric),
        'comprovante_path', v_s.comprovante_path,
        'comprovante_nome', v_s.comprovante_nome,
        'informado_em', v_s.informado_em,
        'informado_por', (select p.nome from public.profiles p where p.id = v_s.informado_por),
        'partes', case when v_ap is not null then jsonb_build_object(
          'corrente', jsonb_build_object('sistema', v_sis, 'banco', v_s.valor),
          'aplicacao', jsonb_build_object('sistema', v_sis_ap, 'banco', v_sa.valor)) end);
    end if;

    if (v_ate is null or v_dia > v_ate)
       and abs(v_s.valor - v_sis) < 0.005
       and (v_ap is null or abs(v_sa.valor - v_sis_ap) < 0.005)
       and (v_falta->>'n')::int + (v_falta_ap->>'n')::int = 0 then
      v_fechavel := jsonb_build_object('data', v_dia, 'valor', v_s.valor + coalesce(v_sa.valor, 0));
      exit;
    end if;
  end loop;

  v_hj := public._a_conciliar_ate(v_c.id, v_hoje);
  if v_ap is not null then v_hj_ap := public._a_conciliar_ate(v_ap, v_hoje); end if;

  return jsonb_build_object(
    'hoje', v_hoje,
    'fechado_ate', v_ate,
    'a_conciliar_hoje', jsonb_build_object(
      'n', (v_hj->>'n')::int + (v_hj_ap->>'n')::int,
      'soma', (v_hj->>'soma')::numeric + (v_hj_ap->>'soma')::numeric),
    'aplicacao', (select jsonb_build_object('id', a.id, 'nome', a.nome, 'banco', a.banco)
                    from public.contas_bancarias a where a.id = v_ap),
    'fechavel', v_fechavel,
    'ultimo', v_ultimo
  );
end;
$$;
revoke all on function public.conferencia_da_conta(uuid) from public, anon;
grant execute on function public.conferencia_da_conta(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Informar os dois saldos
-- ---------------------------------------------------------------------

-- A mesma conta para a prévia e para a gravação.
create or replace function public._leitura_do_par(p_conta_id uuid, p_ap uuid, p_data date, p_corrente numeric, p_aplicacao numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_sc  numeric := public._saldo_da_conta_no_dia(p_conta_id, p_data);
  v_sa  numeric := public._saldo_da_conta_no_dia(p_ap, p_data);
  v_dif numeric := round(p_corrente + p_aplicacao - v_sc - v_sa, 2);
  v_fc  jsonb := public._a_conciliar_ate(p_conta_id, p_data);
  v_fa  jsonb := public._a_conciliar_ate(p_ap, p_data);
  v_sit text;
begin
  v_sit := case when abs(v_dif) < 0.005 then 'bate'
                when v_dif > 0 and v_dif <= round(abs(p_aplicacao) * 0.02, 2) then 'rendimento'
                else 'diferenca' end;
  return jsonb_build_object(
    'sistema_corrente', v_sc,
    'sistema_aplicacao', v_sa,
    'diferenca', v_dif,
    'situacao', v_sit,
    -- Da aplicação para a corrente (resgate); negativo é aplicação.
    'transferencia', case when v_sit = 'diferenca' then 0 else round(p_corrente - v_sc, 2) end,
    'rendimento', case when v_sit = 'rendimento' then v_dif else 0 end,
    'complemento', exists (
      select 1 from public.contas_avulsas a
       where a.tipo_entrada = 'rendimento' and a.conta_bancaria_prevista_id = p_ap
         and a.competencia = date_trunc('month', p_data)::date),
    'a_conciliar', jsonb_build_object(
      'n', (v_fc->>'n')::int + (v_fa->>'n')::int,
      'soma', (v_fc->>'soma')::numeric + (v_fa->>'soma')::numeric));
end;
$$;
revoke all on function public._leitura_do_par(uuid, uuid, date, numeric, numeric) from public, anon, authenticated;

create or replace function public.previa_dos_saldos_do_par(p_conta_id uuid, p_data date, p_corrente numeric, p_aplicacao numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_tenant uuid;
  v_ap     uuid;
begin
  select tenant_id into v_tenant from public.contas_bancarias where id = p_conta_id;
  if v_tenant is null then raise exception 'Conta não encontrada.'; end if;
  perform public._exige_financeiro_conciliacao(v_tenant);
  v_ap := public._aplicacao_automatica(p_conta_id);
  if v_ap is null then raise exception 'Esta conta não tem aplicação automática.'; end if;
  if p_data is null or p_corrente is null or p_aplicacao is null then return null; end if;
  return public._leitura_do_par(p_conta_id, v_ap, p_data, round(p_corrente, 2), round(p_aplicacao, 2));
end;
$$;
revoke all on function public.previa_dos_saldos_do_par(uuid, date, numeric, numeric) from public, anon;
grant execute on function public.previa_dos_saldos_do_par(uuid, date, numeric, numeric) to authenticated;

create or replace function public.informar_saldos_do_par(
  p_conta_id uuid,
  p_data date,
  p_corrente numeric,
  p_aplicacao numeric,
  p_comprovante_path text,
  p_comprovante_nome text,
  -- O rateio da regional do rendimento (vazio: sem a tabela da empresa, o
  -- rendimento entra como lançamento, sem o título).
  p_rateio jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid     uuid;
  v_c       contas_bancarias%rowtype;
  v_a       contas_bancarias%rowtype;
  v_ap      uuid;
  v_ate     date;
  v_corr    numeric := round(p_corrente, 2);
  v_apl     numeric := round(p_aplicacao, 2);
  v_r       jsonb;
  v_transf  numeric;
  v_rend    numeric;
  v_tr      uuid;
  v_emp     uuid;
  v_reg     uuid;
  v_tipo    uuid;
  v_sub     uuid;
  v_mes     text;
  v_av      uuid;
  v_lanc    uuid;
  v_id      uuid;
begin
  -- As duas contas travadas: dois cliques ao mesmo tempo não lançam em dobro.
  perform 1 from public.contas_bancarias where id = p_conta_id for update;
  select * into v_c from public.contas_bancarias where id = p_conta_id;
  if not found then raise exception 'Conta não encontrada.'; end if;
  v_uid := public._exige_financeiro_conciliacao(v_c.tenant_id);
  v_ap := public._aplicacao_automatica(v_c.id);
  if v_ap is null then raise exception 'Esta conta não tem aplicação automática.'; end if;
  select * into v_a from public.contas_bancarias where id = v_ap for update;

  if p_data is null then raise exception 'Informe a data do saldo.'; end if;
  if v_corr is null then raise exception 'Informe o saldo da conta corrente.'; end if;
  if v_apl is null then raise exception 'Informe o saldo da aplicação.'; end if;
  if p_data < greatest(v_c.saldo_inicial_data, v_a.saldo_inicial_data) then
    raise exception 'A data é anterior ao início da conta no sistema (%).',
      to_char(greatest(v_c.saldo_inicial_data, v_a.saldo_inicial_data), 'DD/MM/YYYY');
  end if;
  select max(f.ate) into v_ate from public.conciliacao_fechamentos f where f.conta_bancaria_id in (v_c.id, v_a.id) and f.ativo;
  if v_ate is not null and p_data <= v_ate then
    raise exception 'A conciliação desta conta está fechada até %: reabra o mês para informar o saldo.', to_char(v_ate, 'DD/MM/YYYY');
  end if;

  v_r := public._leitura_do_par(v_c.id, v_a.id, p_data, v_corr, v_apl);
  v_transf := (v_r->>'transferencia')::numeric;
  v_rend := (v_r->>'rendimento')::numeric;

  -- A aplicação ou o resgate automático que o banco fez e ninguém lançou.
  if abs(v_transf) >= 0.005 then
    v_tr := public.criar_transferencia(jsonb_build_object(
      'conta_origem_id', case when v_transf > 0 then v_a.id else v_c.id end,
      'conta_destino_id', case when v_transf > 0 then v_c.id else v_a.id end,
      'valor', abs(v_transf),
      'data_prevista', p_data,
      'descricao', case when v_transf > 0 then 'Resgate automático' else 'Aplicação automática' end || ' pelo saldo informado'
    ), true);
    insert into public.conciliacoes_manuais (lancamento_id, tenant_id, conta_bancaria_id, conciliado_por)
    select l.id, l.tenant_id, l.conta_bancaria_id, v_uid
      from public.lancamentos_financeiros l where l.transferencia_id = v_tr
    on conflict (lancamento_id) do nothing;
  end if;

  if v_rend > 0 then
    select ec.empresa_gerencial_id, ec.regional_padrao_id into v_emp, v_reg
      from public.empresas_contabeis ec where ec.id = v_a.empresa_contabil_id;
    if v_emp is null then raise exception 'O CNPJ da conta % não tem empresa gerencial: ajuste no cadastro.', v_a.nome; end if;
    select t.id, s.id into v_tipo, v_sub
      from public.plano_contas_tipos t
      join public.plano_contas_subtipos s on s.tipo_id = t.id and s.codigo = '001'
     where t.tenant_id = v_c.tenant_id and t.codigo = '10';
    if v_sub is null then raise exception 'Falta o subtipo Rendimento de aplicação no plano de contas.'; end if;

    if not (v_r->>'complemento')::boolean and jsonb_array_length(coalesce(p_rateio, '[]'::jsonb)) > 0 then
      v_av := public.criar_titulo_receber_avulso(
        jsonb_build_object('tipo_entrada', 'rendimento', 'empresa_id', v_emp, 'valor', v_rend, 'data_prevista', p_data,
                           'conta_bancaria_prevista_id', v_a.id, 'competencia', p_data),
        p_rateio);
      v_lanc := public.baixar_conta_avulsa(v_av, p_data, v_a.id, v_tipo, v_sub);
    else
      v_mes := (array['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'])
                 [extract(month from p_data)::int] || ' de ' || extract(year from p_data)::int;
      insert into public.lancamentos_financeiros (
        tenant_id, empresa_id, regional_id, conta_bancaria_id, data_movimento, valor, natureza, descricao,
        plano_conta_tipo_id, plano_conta_subtipo_id, origem, criado_por
      ) values (
        v_c.tenant_id, v_emp, v_reg, v_a.id, p_data, v_rend, 'entrada',
        case when (v_r->>'complemento')::boolean then 'Complemento do rendimento de ' else 'Rendimento de ' end || v_mes || ' · ' || v_a.nome,
        v_tipo, v_sub, 'manual', v_uid
      ) returning id into v_lanc;
    end if;
    insert into public.conciliacoes_manuais (lancamento_id, tenant_id, conta_bancaria_id, conciliado_por)
    values (v_lanc, v_c.tenant_id, v_a.id, v_uid)
    on conflict (lancamento_id) do nothing;
  end if;

  -- O saldo da corrente pela função de sempre: ela confere a data, o
  -- comprovante e a conta, e um erro dela desfaz tudo.
  perform public.informar_saldo_da_conta(v_c.id, p_data, v_corr, p_comprovante_path, p_comprovante_nome);

  insert into public.saldos_informados (
    tenant_id, conta_bancaria_id, data, valor, sistema_antes, diferenca, ajuste_lancamento_id,
    ajuste_conta_avulsa_id, conciliados, comprovante_path, comprovante_nome, informado_por
  ) values (
    v_c.tenant_id, v_a.id, p_data, v_apl, (v_r->>'sistema_aplicacao')::numeric - v_transf,
    round(v_apl - (v_r->>'sistema_aplicacao')::numeric + v_transf, 2), v_lanc, v_av, 0,
    p_comprovante_path, coalesce(nullif(btrim(p_comprovante_nome), ''), 'comprovante'), v_uid
  ) returning id into v_id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_c.tenant_id, 'saldo_informado', v_id::text, 'conta.saldo_informado', v_uid,
          jsonb_build_object('conta_bancaria_id', v_a.id, 'data', p_data, 'valor', v_apl, 'com_a_corrente', v_c.id,
                             'saldo_da_corrente', v_corr, 'antes', v_r, 'transferencia_id', v_tr, 'ajuste_lancamento_id', v_lanc,
                             'ajuste_conta_avulsa_id', v_av, 'comprovante_path', p_comprovante_path, 'sem_extrato', true));

  return jsonb_build_object('diferenca', case when v_r->>'situacao' = 'diferenca' then (v_r->>'diferenca')::numeric else 0 end,
                            'transferencia', v_transf, 'rendimento', v_rend);
end;
$$;
revoke all on function public.informar_saldos_do_par(uuid, date, numeric, numeric, text, text, jsonb) from public, anon;
grant execute on function public.informar_saldos_do_par(uuid, date, numeric, numeric, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Fechar e reabrir as duas juntas
-- ---------------------------------------------------------------------

create or replace function public.fechar_conciliacao_pelo_saldo(p_conta_id uuid, p_ate date)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid     uuid;
  v_c       contas_bancarias%rowtype;
  v_x       contas_bancarias%rowtype;
  v_ativo   conciliacao_fechamentos%rowtype;
  v_s       saldos_informados%rowtype;
  v_sistema numeric;
  v_n       integer;
  v_id      uuid;
  v_da_conta uuid;
begin
  select * into v_c from public.contas_bancarias where id = p_conta_id;
  if not found then raise exception 'Conta bancária não encontrada.'; end if;
  v_uid := public._exige_financeiro_conciliacao(v_c.tenant_id);
  if v_c.tipo = 'cartao_credito' or v_c.cartao_credito_id is not null then
    raise exception 'Cartão de crédito se confere pela fatura.';
  end if;
  if p_ate is null then raise exception 'Escolha até que dia fechar.'; end if;

  -- A conta e, quando tem, a aplicação automática dela: ou fecham as duas, ou
  -- nenhuma.
  for v_x in
    select * from public.contas_bancarias b
     where b.id in (p_conta_id, public._aplicacao_automatica(p_conta_id))
     order by (b.id = p_conta_id) desc
  loop
    select * into v_ativo from public.conciliacao_fechamentos
     where conta_bancaria_id = v_x.id and ativo
     for update;
    if found and p_ate <= v_ativo.ate then
      if v_x.id = p_conta_id then
        raise exception 'A conciliação desta conta já está fechada até %.', to_char(v_ativo.ate, 'DD/MM');
      end if;
      continue;
    end if;

    v_s := public._informado_no_dia(v_x.id, p_ate);
    if v_s.id is null then
      raise exception 'Informe o saldo do banco de % antes de fechar.', to_char(p_ate, 'DD/MM');
    end if;

    v_n := (public._a_conciliar_ate(v_x.id, p_ate)->>'n')::int;
    if v_n > 0 then
      raise exception '% a conciliar até %: concilie antes de fechar.',
        case when v_n = 1 then '1 lançamento' else v_n || ' lançamentos' end, to_char(p_ate, 'DD/MM');
    end if;

    v_sistema := public._saldo_da_conta_no_dia(v_x.id, p_ate);
    if abs(v_s.valor - v_sistema) >= 0.005 then
      raise exception 'O saldo de % não bate na %: banco %, sistema %.', to_char(p_ate, 'DD/MM'), v_x.nome,
        public._moeda_br(v_s.valor), public._moeda_br(v_sistema);
    end if;

    if v_ativo.id is not null then
      update public.conciliacao_fechamentos set ativo = false where id = v_ativo.id;
    end if;
    insert into public.conciliacao_fechamentos (tenant_id, conta_bancaria_id, ate, fechado_por)
    values (v_c.tenant_id, v_x.id, p_ate, v_uid)
    returning id into v_id;
    if v_x.id = p_conta_id then v_da_conta := v_id; end if;

    insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
    values (v_c.tenant_id, 'conciliacao_fechamento', v_id::text, 'conciliacao.fechada', v_uid,
            jsonb_build_object('conta_bancaria_id', v_x.id, 'ate', p_ate, 'antes_ate', v_ativo.ate,
                               'saldo', v_s.valor, 'pelo', 'saldo_informado', 'saldo_informado_id', v_s.id,
                               'com_a_corrente', case when v_x.id <> p_conta_id then p_conta_id end));
  end loop;
  return v_da_conta;
end;
$$;
revoke all on function public.fechar_conciliacao_pelo_saldo(uuid, date) from public, anon;
grant execute on function public.fechar_conciliacao_pelo_saldo(uuid, date) to authenticated;

create or replace function public.reabrir_mes_da_conciliacao(p_conta_id uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid     uuid;
  v_conta   contas_bancarias%rowtype;
  v_ativo   conciliacao_fechamentos%rowtype;
  v_motivo  text := btrim(coalesce(p_motivo, ''));
  v_antes   date;
  v_novo    uuid;
begin
  select * into v_conta from public.contas_bancarias where id = p_conta_id;
  if not found then raise exception 'Conta bancária não encontrada.'; end if;
  v_uid := public._exige_financeiro_conciliacao(v_conta.tenant_id);
  if length(v_motivo) < 10 then
    raise exception 'Explique o motivo (pelo menos 10 caracteres).';
  end if;
  if length(v_motivo) > 1000 then
    raise exception 'O motivo passa de 1.000 caracteres: resuma.';
  end if;

  select * into v_ativo from public.conciliacao_fechamentos
   where conta_bancaria_id = p_conta_id and ativo
   for update;
  if not found then
    raise exception 'A conciliação desta conta não está fechada.';
  end if;

  -- O fim do mês anterior ao do fechamento ativo.
  v_antes := (date_trunc('month', v_ativo.ate) - interval '1 day')::date;

  update public.conciliacao_fechamentos
     set ativo = false, reaberto_em = now(), reaberto_por = v_uid, motivo_reabertura = v_motivo
   where id = v_ativo.id;

  -- O mês anterior continua fechado se já tinha sido fechado alguma vez.
  if exists (
    select 1 from public.conciliacao_fechamentos
     where conta_bancaria_id = p_conta_id and id <> v_ativo.id and ate <= v_antes
  ) then
    insert into public.conciliacao_fechamentos (tenant_id, conta_bancaria_id, ate, fechado_por, reabertura_de)
    values (v_conta.tenant_id, p_conta_id, v_antes, v_uid, v_ativo.id)
    returning id into v_novo;
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_conta.tenant_id, 'conciliacao_fechamento', v_ativo.id::text, 'conciliacao.reaberta', v_uid,
          jsonb_build_object('conta_bancaria_id', p_conta_id, 'ate', v_ativo.ate, 'motivo', v_motivo,
                             'mes_a_mes', true,
                             'continua_fechada_ate', case when v_novo is not null then v_antes end,
                             'fechamento_mantido_id', v_novo));

  -- Decisão 370: a aplicação automática fechada junto reabre junto.
  if exists (
    select 1 from public.conciliacao_fechamentos x
     where x.conta_bancaria_id = public._aplicacao_automatica(p_conta_id) and x.ativo and x.ate >= v_ativo.ate
  ) then
    perform public.reabrir_mes_da_conciliacao(public._aplicacao_automatica(p_conta_id), v_motivo);
  end if;

  return jsonb_build_object('continua_fechada_ate', case when v_novo is not null then v_antes end);
end;
$$;

revoke all on function public.reabrir_mes_da_conciliacao(uuid, text) from public, anon;
grant execute on function public.reabrir_mes_da_conciliacao(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7. A entrada por contas
-- ---------------------------------------------------------------------

-- Uma linha por conta ativa que não é cartão: até quando está fechada, o que
-- falta conciliar até hoje (o mesmo número da Movimentação), o último saldo
-- informado e, na corrente com aplicação, a aplicação no último dia do extrato.
create or replace function public.conciliacao_entrada_das_contas(p_tenant_id uuid)
returns table (
  conta_id uuid,
  fechada_ate date,
  a_conciliar integer,
  informado_data date,
  informado_valor numeric,
  informado_sistema numeric,
  informado_a_conciliar integer,
  aplicacao_no_extrato jsonb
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
  select c.id,
         (select f.ate from public.conciliacao_fechamentos f where f.conta_bancaria_id = c.id and f.ativo),
         (public._a_conciliar_ate(c.id, public.hoje_em_sao_paulo())->>'n')::int,
         i.data, i.valor,
         case when i.data is not null then public._saldo_da_conta_no_dia(c.id, i.data) end,
         case when i.data is not null then (public._a_conciliar_ate(c.id, i.data)->>'n')::int end,
         case when public._aplicacao_automatica(c.id) is not null then public.saldo_da_aplicacao_do_par(c.id) end
    from public.contas_bancarias c
    left join lateral (
      select s.data, s.valor from public.saldos_informados s
       where s.conta_bancaria_id = c.id
       order by s.data desc, s.informado_em desc limit 1
    ) i on true
   where c.tenant_id = p_tenant_id and c.ativo and c.tipo <> 'cartao_credito' and c.cartao_credito_id is null;
end;
$$;
revoke all on function public.conciliacao_entrada_das_contas(uuid) from public, anon;
grant execute on function public.conciliacao_entrada_das_contas(uuid) to authenticated;
