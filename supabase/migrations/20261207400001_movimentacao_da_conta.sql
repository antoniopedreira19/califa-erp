-- =============================================================================
-- 20261207400001 — Movimentação da conta: realizado e previsto, a conta padrão
-- do previsto e a conciliação na mão (decisão 299; Gustavo, 07/12/2026)
-- =============================================================================
-- A aba Movimentação da Conciliação mostra, por conta e período, o realizado
-- (lançamentos e a cauda da planilha) e o previsto (só os títulos da
-- vw_fluxo_caixa), com o saldo linha a linha. Tudo é filtrado e paginado
-- aqui: a tela recebe só a página aberta.
--
-- 1. `movimentacao_contas_padrao`: a conta em que o previsto sem conta cai,
--    por tenant. Por ora, entrada na BB California e saída na California
--    Santander; no Sandbox, entrada em "Teste" e saída em "Conta Teste".
--    Preenche só tenant vazio (on conflict do nothing).
-- 2. `movimentacao_conta_prevista`: a conta escolhida pelo Financeiro para um
--    previsto, antes da baixa. Sem campo novo na PP, no título ou na avulsa.
-- 3. `conciliacoes_manuais`: o lançamento conciliado na mão, sem extrato
--    (duplo clique), com quem e quando. Some com o lançamento (cascade).
-- 4. `movimentacao_da_conta`: a leitura (security invoker: vale o RLS de
--    cada tabela e o da vw_fluxo_caixa, que só abre para admin e financeiro).
-- 5. `trocar_conta_prevista` e `conciliar_na_mao`: a escrita (admin e
--    financeiro, auditadas). As tabelas só têm leitura direta.
--
-- Mudança ADITIVA: três tabelas e quatro funções novas; nenhuma tabela ou
-- função existente muda. GRANT para `authenticated`, nada para `anon`.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. As tabelas
-- -----------------------------------------------------------------------------
create table if not exists public.movimentacao_contas_padrao (
  tenant_id         uuid primary key references public.tenants(id) on delete restrict,
  conta_entrada_id  uuid not null references public.contas_bancarias(id) on delete restrict,
  conta_saida_id    uuid not null references public.contas_bancarias(id) on delete restrict,
  definido_em       timestamptz not null default now()
);
comment on table public.movimentacao_contas_padrao is
  'Decisão 299: a conta em que o previsto (título em aberto) sem conta escolhida cai na Movimentação: entrada e saída, por tenant.';
create index if not exists idx_mov_contas_padrao_entrada on public.movimentacao_contas_padrao (conta_entrada_id);
create index if not exists idx_mov_contas_padrao_saida on public.movimentacao_contas_padrao (conta_saida_id);

create table if not exists public.movimentacao_conta_prevista (
  origem_tipo        text not null check (origem_tipo in ('pp', 'avulsa', 'recorrente', 'desembolso', 'titulo', 'fatura_cartao', 'pp_devolucao_verba')),
  origem_id          uuid not null,
  tenant_id          uuid not null references public.tenants(id) on delete restrict,
  conta_bancaria_id  uuid not null references public.contas_bancarias(id) on delete restrict,
  escolhida_por      uuid not null references public.profiles(id),
  escolhida_em       timestamptz not null default now(),
  primary key (origem_tipo, origem_id)
);
comment on table public.movimentacao_conta_prevista is
  'Decisão 299: a conta em que o Financeiro prevê que o título em aberto vai cair, escolhida na Movimentação. Chave = origem da vw_fluxo_caixa. Grava por trocar_conta_prevista.';
create index if not exists idx_mov_conta_prevista_tenant on public.movimentacao_conta_prevista (tenant_id);
create index if not exists idx_mov_conta_prevista_conta on public.movimentacao_conta_prevista (conta_bancaria_id);
create index if not exists idx_mov_conta_prevista_por on public.movimentacao_conta_prevista (escolhida_por);

create table if not exists public.conciliacoes_manuais (
  lancamento_id      uuid primary key references public.lancamentos_financeiros(id) on delete cascade,
  tenant_id          uuid not null references public.tenants(id) on delete restrict,
  conta_bancaria_id  uuid not null references public.contas_bancarias(id) on delete restrict,
  conciliado_por     uuid not null references public.profiles(id),
  conciliado_em      timestamptz not null default now()
);
comment on table public.conciliacoes_manuais is
  'Decisão 299: o lançamento conciliado na mão pelo Financeiro, sem linha do extrato (duplo clique na Movimentação). Grava por conciliar_na_mao.';
create index if not exists idx_conciliacoes_manuais_tenant on public.conciliacoes_manuais (tenant_id);
create index if not exists idx_conciliacoes_manuais_conta on public.conciliacoes_manuais (conta_bancaria_id);
create index if not exists idx_conciliacoes_manuais_por on public.conciliacoes_manuais (conciliado_por);

alter table public.movimentacao_contas_padrao enable row level security;
alter table public.movimentacao_conta_prevista enable row level security;
alter table public.conciliacoes_manuais enable row level security;

drop policy if exists movimentacao_contas_padrao_select on public.movimentacao_contas_padrao;
create policy movimentacao_contas_padrao_select on public.movimentacao_contas_padrao
  for select to authenticated
  using (
    tenant_id in (select public.current_tenant_ids())
    and (public.is_tenant_admin(tenant_id) or public.is_tenant_financeiro(tenant_id))
  );
drop policy if exists movimentacao_conta_prevista_select on public.movimentacao_conta_prevista;
create policy movimentacao_conta_prevista_select on public.movimentacao_conta_prevista
  for select to authenticated
  using (
    tenant_id in (select public.current_tenant_ids())
    and (public.is_tenant_admin(tenant_id) or public.is_tenant_financeiro(tenant_id))
  );
drop policy if exists conciliacoes_manuais_select on public.conciliacoes_manuais;
create policy conciliacoes_manuais_select on public.conciliacoes_manuais
  for select to authenticated
  using (
    tenant_id in (select public.current_tenant_ids())
    and (public.is_tenant_admin(tenant_id) or public.is_tenant_financeiro(tenant_id))
  );

revoke all on public.movimentacao_contas_padrao from public, anon, authenticated;
revoke all on public.movimentacao_conta_prevista from public, anon, authenticated;
revoke all on public.conciliacoes_manuais from public, anon, authenticated;
grant select on public.movimentacao_contas_padrao to authenticated;
grant select on public.movimentacao_conta_prevista to authenticated;
grant select on public.conciliacoes_manuais to authenticated;

-- As contas padrão de hoje (só tenant ainda sem padrão).
insert into public.movimentacao_contas_padrao (tenant_id, conta_entrada_id, conta_saida_id)
select t.id, e.id, s.id
  from public.tenants t
  join public.contas_bancarias e on e.tenant_id = t.id and e.nome = 'BB California' and e.ativo
  join public.contas_bancarias s on s.tenant_id = t.id and s.nome = 'California Santander' and s.ativo
 where t.nome = 'Agência California'
on conflict (tenant_id) do nothing;

insert into public.movimentacao_contas_padrao (tenant_id, conta_entrada_id, conta_saida_id)
select t.id, e.id, s.id
  from public.tenants t
  join public.contas_bancarias e on e.tenant_id = t.id and e.nome = 'Teste' and e.ativo
  join public.contas_bancarias s on s.tenant_id = t.id and s.nome = 'Conta Teste' and s.ativo
 where t.nome = 'California Sandbox'
on conflict (tenant_id) do nothing;

-- -----------------------------------------------------------------------------
-- 2. O tenant do documento previsto (para a escrita conferir o tenant)
-- -----------------------------------------------------------------------------
create or replace function public._tenant_do_previsto(p_origem_tipo text, p_origem_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select case p_origem_tipo
    when 'pp'                 then (select tenant_id from public.pedidos_compra_parcelas where id = p_origem_id)
    when 'avulsa'             then (select tenant_id from public.contas_avulsas where id = p_origem_id)
    when 'recorrente'         then (select tenant_id from public.contas_avulsas where id = p_origem_id)
    when 'desembolso'         then (select tenant_id from public.desembolsos_parcelas where id = p_origem_id)
    when 'titulo'             then (select tenant_id from public.titulos_receber where id = p_origem_id)
    when 'fatura_cartao'      then (select tenant_id from public.faturas_cartao where id = p_origem_id)
    when 'pp_devolucao_verba' then (select tenant_id from public.pp_verba_devolucoes where id = p_origem_id)
  end;
$$;
revoke all on function public._tenant_do_previsto(text, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Trocar a conta do previsto (nula = volta ao padrão)
-- -----------------------------------------------------------------------------
create or replace function public.trocar_conta_prevista(p_origem_tipo text, p_origem_id uuid, p_conta_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_tenant uuid;
  v_uid    uuid;
  v_antes  uuid;
begin
  v_tenant := public._tenant_do_previsto(p_origem_tipo, p_origem_id);
  if v_tenant is null then
    raise exception 'O título não existe mais: recarregue a página.';
  end if;
  v_uid := public._exige_financeiro_conciliacao(v_tenant);

  select conta_bancaria_id into v_antes
    from public.movimentacao_conta_prevista
   where origem_tipo = p_origem_tipo and origem_id = p_origem_id;

  if p_conta_id is null then
    delete from public.movimentacao_conta_prevista
     where origem_tipo = p_origem_tipo and origem_id = p_origem_id;
  else
    if not exists (
      select 1 from public.contas_bancarias c
       where c.id = p_conta_id and c.tenant_id = v_tenant and c.ativo and c.tipo <> 'cartao_credito'
    ) then
      raise exception 'Escolha uma conta bancária ativa.';
    end if;
    insert into public.movimentacao_conta_prevista (origem_tipo, origem_id, tenant_id, conta_bancaria_id, escolhida_por, escolhida_em)
    values (p_origem_tipo, p_origem_id, v_tenant, p_conta_id, v_uid, now())
    on conflict (origem_tipo, origem_id) do update
       set conta_bancaria_id = excluded.conta_bancaria_id,
           escolhida_por = excluded.escolhida_por,
           escolhida_em = excluded.escolhida_em;
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_tenant, p_origem_tipo, p_origem_id::text, 'movimentacao.conta_prevista_alterada', v_uid,
          jsonb_build_object('de', v_antes, 'para', p_conta_id));
end;
$function$;
comment on function public.trocar_conta_prevista(text, uuid, uuid) is
  'Decisão 299: o Financeiro escolhe a conta em que o título em aberto vai cair (nula = volta ao padrão). Admin e financeiro; auditado.';
revoke all on function public.trocar_conta_prevista(text, uuid, uuid) from public, anon;
grant execute on function public.trocar_conta_prevista(text, uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Conciliar na mão (sem extrato) ou desfazer
-- -----------------------------------------------------------------------------
create or replace function public.conciliar_na_mao(p_lancamento_id uuid, p_conciliar boolean)
returns void
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_l    public.lancamentos_financeiros%rowtype;
  v_uid  uuid;
  v_ate  date;
begin
  select * into v_l from public.lancamentos_financeiros where id = p_lancamento_id;
  if not found then
    raise exception 'O lançamento não existe mais: recarregue a página.';
  end if;
  v_uid := public._exige_financeiro_conciliacao(v_l.tenant_id);

  -- Ligado ao extrato: direto, ou pela linha da planilha ligada ao banco.
  if v_l.extrato_linha_id is not null or exists (
    select 1 from public.historico_movimento_baixas hb
      join public.historico_movimentos hh on hh.id = hb.historico_movimento_id
     where hb.lancamento_id = v_l.id and hh.extrato_linha_id is not null
  ) then
    raise exception 'Este lançamento está ligado ao extrato do banco: desfaça na Conciliação automática.';
  end if;

  select f.ate into v_ate
    from public.conciliacao_fechamentos f
   where f.conta_bancaria_id = v_l.conta_bancaria_id and f.ativo;
  if v_ate is not null and v_l.data_movimento <= v_ate then
    raise exception 'A conciliação desta conta está fechada até %: reabra o mês para mudar.', to_char(v_ate, 'DD/MM/YYYY');
  end if;

  if p_conciliar then
    insert into public.conciliacoes_manuais (lancamento_id, tenant_id, conta_bancaria_id, conciliado_por, conciliado_em)
    values (v_l.id, v_l.tenant_id, v_l.conta_bancaria_id, v_uid, now())
    on conflict (lancamento_id) do nothing;
    if not found then
      return;
    end if;
  else
    delete from public.conciliacoes_manuais where lancamento_id = v_l.id;
    if not found then
      return;
    end if;
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_l.tenant_id, 'lancamento_financeiro', v_l.id::text,
          case when p_conciliar then 'lancamento.conciliado_na_mao' else 'lancamento.conciliacao_na_mao_desfeita' end,
          v_uid, jsonb_build_object('conta_bancaria_id', v_l.conta_bancaria_id, 'origem', 'movimentacao'));
end;
$function$;
comment on function public.conciliar_na_mao(uuid, boolean) is
  'Decisão 299: concilia na mão (sem extrato) o lançamento, ou desfaz. Recusa o ligado ao extrato e o período fechado. Admin e financeiro; auditado.';
revoke all on function public.conciliar_na_mao(uuid, boolean) from public, anon;
grant execute on function public.conciliar_na_mao(uuid, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. A leitura da Movimentação
-- -----------------------------------------------------------------------------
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
           a.colaborador_id
      from prev_bruto b
      left join public.movimentacao_conta_prevista e on e.origem_tipo = b.origem_tipo and e.origem_id = b.origem_id
      left join public.contas_avulsas a on b.origem_tipo in ('avulsa', 'recorrente') and a.id = b.origem_id
      left join public.pedidos_compra_parcelas pp on b.origem_tipo = 'pp' and pp.id = b.origem_id
      left join public.pedidos_compra pc on pc.id = pp.pedido_compra_id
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
           (l.origem::text like '%estornad%') as estornada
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
           null, case when h.extrato_linha_id is not null then 'extrato' end, null, false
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
           null, null, false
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
               'valor', f.valor, 'saldo', f.saldo, 'descricao', f.descricao, 'contraparte', f.contraparte,
               'job', f.job, 'tipo_nome', f.tipo_nome, 'subtipo_nome', f.subtipo_nome, 'empresa', f.empresa,
               'regional', f.regional, 'rateada', f.rateada, 'conta_do_previsto', f.conta_do_previsto,
               'conciliado_como', f.conciliado_como, 'conciliado_por', f.conciliado_por, 'estornada', f.estornada)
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
