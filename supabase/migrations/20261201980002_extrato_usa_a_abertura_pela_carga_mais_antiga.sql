-- =============================================================================
-- 20261201980002 — As funções do Extrato usam a abertura pela carga mais antiga
-- (decisão 211; 01/12/2026)
-- =============================================================================
-- Continuação da 20261201980001: extrato_antes_do_inicio e
-- historico_extrato_da_conta passam a pegar a abertura em
-- _historico_abertura_da_conta. O resto das duas funções não muda.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.extrato_antes_do_inicio(p_conta_bancaria_id uuid, p_de date, p_ate date, p_limite integer DEFAULT 4000)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_conta      public.contas_bancarias%rowtype;
  v_vespera    date;
  v_abertura   numeric;
  v_na_vespera numeric;
  v_de         date;
  v_ate        date;
  v_anterior   numeric;
  v_resumo     record;
  v_linhas     jsonb;
  v_ligados    jsonb;
  v_base       jsonb;
begin
  select * into v_conta from public.contas_bancarias where id = p_conta_bancaria_id;
  if not found or not v_conta.saldo_inicial_do_banco then
    return null;
  end if;
  if not (public.is_tenant_admin(v_conta.tenant_id) or public.is_tenant_financeiro(v_conta.tenant_id)) then
    return null;
  end if;

  v_vespera := v_conta.saldo_inicial_data - 1;

  -- O saldo da planilha na abertura da carga mais antiga em que a conta
  -- aparece; zero se ela começa do zero nessa carga (01/12/2026).
  v_abertura := public._historico_abertura_da_conta(v_conta.id, v_conta.tenant_id);

  -- O histórico que conta no saldo e as baixas do sistema que nenhuma linha
  -- dele registra, até a véspera do início.
  with hist as (
    select m.data, m.valor
      from public.historico_movimentos m
      join public.historico_cargas c on c.id = m.carga_id and c.situacao = 'ativa' and c.tenant_id = v_conta.tenant_id
     where m.conta_bancaria_id = v_conta.id
       and m.data <= v_vespera
       and (c.tipo in ('periodo', 'cauda') or (c.tipo = 'previsao' and m.extrato_linha_id is not null))
  ), sis as (
    select l.data_movimento as data,
           case when l.natureza = 'entrada' then l.valor else -l.valor end as valor
      from public.lancamentos_financeiros l
     where l.conta_bancaria_id = v_conta.id
       and l.tenant_id = v_conta.tenant_id
       and l.data_movimento <= v_vespera
       and not exists (
         select 1
           from public.historico_movimento_baixas b
           join public.historico_movimentos m on m.id = b.historico_movimento_id
           join public.historico_cargas c on c.id = m.carga_id and c.situacao = 'ativa'
          where b.lancamento_id = l.id
            and (c.tipo in ('periodo', 'cauda') or (c.tipo = 'previsao' and m.extrato_linha_id is not null)))
  ), tudo as (
    select data, valor from hist
    union all
    select data, valor from sis
  )
  select v_abertura + coalesce(sum(valor), 0),
         v_abertura + coalesce(sum(valor) filter (where data < p_de), 0)
    into v_na_vespera, v_anterior
    from tudo;

  v_base := jsonb_build_object(
    'corte', v_conta.saldo_inicial_data,
    'vespera', v_vespera,
    'saldo_inicial', v_conta.saldo_inicial,
    'historico_na_vespera', round(v_na_vespera, 2),
    'ajuste', round(v_conta.saldo_inicial - v_na_vespera, 2),
    'periodo', null);

  v_de := p_de;
  v_ate := least(p_ate, v_vespera);
  if v_de > v_ate then
    return v_base;
  end if;

  select coalesce(sum(m.valor) filter (where m.valor > 0), 0) as creditos,
         coalesce(-sum(m.valor) filter (where m.valor < 0), 0) as debitos,
         count(*) as total
    into v_resumo
    from public.historico_movimentos m
    join public.historico_cargas c on c.id = m.carga_id and c.situacao = 'ativa' and c.tenant_id = v_conta.tenant_id
   where m.conta_bancaria_id = v_conta.id
     and m.data between v_de and v_ate
     and (c.tipo in ('periodo', 'cauda') or (c.tipo = 'previsao' and m.extrato_linha_id is not null));

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'data', x.data, 'valor', x.valor, 'carga', x.tipo, 'classe', x.classe,
           'descricao', x.descricao, 'fornecedor', x.fornecedor, 'job', x.job_nome,
           'tipo_codigo', t.codigo, 'tipo_nome', t.nome, 'subtipo_nome', s.nome,
           'competencia_trimestre', x.competencia_trimestre, 'competencia_ano', x.competencia_ano,
           'empresa', x.empresa_nome, 'regional', x.regional_nome, 'todas', x.regional_todas,
           'pp_codigo', pp.codigos)
           order by x.data, x.ordem_carga, x.aba, x.linha), '[]'::jsonb)
    into v_linhas
    from (select m.*, c.tipo, case c.tipo when 'periodo' then 0 when 'cauda' then 1 else 2 end as ordem_carga
            from public.historico_movimentos m
            join public.historico_cargas c on c.id = m.carga_id and c.situacao = 'ativa' and c.tenant_id = v_conta.tenant_id
           where m.conta_bancaria_id = v_conta.id
             and m.data between v_de and v_ate
             and (c.tipo in ('periodo', 'cauda') or (c.tipo = 'previsao' and m.extrato_linha_id is not null))
           order by m.data, ordem_carga, m.aba, m.linha
           limit greatest(p_limite, 0)) x
    left join public.plano_contas_tipos t on t.id = x.plano_conta_tipo_id
    left join public.plano_contas_subtipos s on s.id = x.plano_conta_subtipo_id
    left join lateral (
      select string_agg(distinct pc.codigo, ', ' order by pc.codigo) as codigos
        from public.historico_movimento_baixas b
        join public.lancamentos_financeiros lf on lf.id = b.lancamento_id
        join public.pedidos_compra pc on pc.id = lf.pedido_compra_id
       where b.historico_movimento_id = x.id
    ) pp on true;

  select coalesce(jsonb_agg(distinct l.id), '[]'::jsonb)
    into v_ligados
    from public.lancamentos_financeiros l
   where l.conta_bancaria_id = v_conta.id
     and l.tenant_id = v_conta.tenant_id
     and l.data_movimento between v_de and v_ate
     and exists (
       select 1
         from public.historico_movimento_baixas b
         join public.historico_movimentos m on m.id = b.historico_movimento_id
         join public.historico_cargas c on c.id = m.carga_id and c.situacao = 'ativa'
        where b.lancamento_id = l.id
          and (c.tipo in ('periodo', 'cauda') or (c.tipo = 'previsao' and m.extrato_linha_id is not null)));

  return v_base || jsonb_build_object(
    'periodo', jsonb_build_object('de', v_de, 'ate', v_ate),
    'saldo_anterior', round(v_anterior, 2),
    'creditos', v_resumo.creditos,
    'debitos', v_resumo.debitos,
    'total', v_resumo.total,
    'linhas', v_linhas,
    'ligados', v_ligados);
end;
$function$;

CREATE OR REPLACE FUNCTION public.historico_extrato_da_conta(p_conta_bancaria_id uuid, p_de date, p_ate date, p_limite integer DEFAULT 3000)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_conta     public.contas_bancarias%rowtype;
  v_cargas    uuid[];
  v_primeiro  date;
  v_ultimo    date;
  v_abertura  numeric;
  v_de        date;
  v_ate       date;
  v_base      jsonb;
  v_resumo    record;
  v_linhas    jsonb;
begin
  select * into v_conta from public.contas_bancarias where id = p_conta_bancaria_id;
  if not found then return null; end if;
  if not (public.is_tenant_admin(v_conta.tenant_id) or public.is_tenant_financeiro(v_conta.tenant_id)) then
    return null;
  end if;

  select coalesce(array_agg(id), '{}') into v_cargas
    from public.historico_cargas
   where tenant_id = v_conta.tenant_id and situacao = 'ativa' and tipo = 'periodo';
  select min(data), max(data) into v_primeiro, v_ultimo
    from public.historico_movimentos
   where conta_bancaria_id = v_conta.id and carga_id = any(v_cargas);

  v_base := jsonb_build_object(
    'corte', v_conta.saldo_inicial_data,
    'cobertura', case when v_primeiro is null then null
                      else jsonb_build_object('de', v_primeiro, 'ate', v_ultimo) end,
    'periodo', null);
  if v_primeiro is null then return v_base; end if;

  v_de := greatest(p_de, v_primeiro);
  v_ate := least(p_ate, v_conta.saldo_inicial_data - 1);
  if v_de > v_ate then return v_base; end if;

  -- A abertura da carga mais antiga em que a conta aparece; zero se ela começa
  -- do zero nessa carga (01/12/2026).
  v_abertura := public._historico_abertura_da_conta(v_conta.id, v_conta.tenant_id);

  select coalesce(sum(m.valor) filter (where m.valor > 0), 0) as creditos,
         coalesce(-sum(m.valor) filter (where m.valor < 0), 0) as debitos,
         count(*) as total
    into v_resumo
    from public.historico_movimentos m
   where m.conta_bancaria_id = v_conta.id and m.carga_id = any(v_cargas)
     and m.data between v_de and v_ate;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'data', m.data, 'valor', m.valor, 'classe', m.classe,
           'descricao', m.descricao, 'fornecedor', m.fornecedor, 'job', m.job_nome,
           'tipo_codigo', t.codigo, 'tipo_nome', t.nome, 'subtipo_nome', s.nome,
           'competencia_trimestre', m.competencia_trimestre, 'competencia_ano', m.competencia_ano,
           'empresa', m.empresa_nome, 'regional', m.regional_nome, 'todas', m.regional_todas,
           'tipo_planilha', m.tipo_planilha, 'cod', m.cod, 'aba', m.aba, 'linha', m.linha,
           'lancamento_ids', coalesce(lig.ids, '[]'::jsonb), 'pp_codigo', lig.codigos)
           order by m.data, m.linha), '[]'::jsonb)
    into v_linhas
    from (select *
            from public.historico_movimentos
           where conta_bancaria_id = v_conta.id and carga_id = any(v_cargas)
             and data between v_de and v_ate
           order by data, linha
           limit greatest(p_limite, 0)) m
    left join public.plano_contas_tipos t on t.id = m.plano_conta_tipo_id
    left join public.plano_contas_subtipos s on s.id = m.plano_conta_subtipo_id
    left join lateral (
      select jsonb_agg(b.lancamento_id) as ids,
             string_agg(distinct pc.codigo, ', ' order by pc.codigo) as codigos
        from public.historico_movimento_baixas b
        join public.lancamentos_financeiros lf on lf.id = b.lancamento_id
        left join public.pedidos_compra pc on pc.id = lf.pedido_compra_id
       where b.historico_movimento_id = m.id
    ) lig on true;

  return v_base || jsonb_build_object(
    'periodo', jsonb_build_object('de', v_de, 'ate', v_ate),
    'saldo_anterior', coalesce(v_abertura, 0) + coalesce((
        select sum(m.valor) from public.historico_movimentos m
         where m.conta_bancaria_id = v_conta.id and m.carga_id = any(v_cargas) and m.data < v_de), 0),
    'creditos', v_resumo.creditos,
    'debitos', v_resumo.debitos,
    'total', v_resumo.total,
    'linhas', v_linhas);
end;
$function$;
