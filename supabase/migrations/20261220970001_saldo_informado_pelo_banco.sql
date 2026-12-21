-- =============================================================================
-- 20261220970001 — Saldo informado pelo banco, na conta de aplicação sem
-- extrato (decisão 336; Tiago, 20/12/2026, pelo protótipo
-- https://claude.ai/artifact/NobAH3JBV7VgY1QWUqMkpH)
-- =============================================================================
-- O financeiro não consegue o OFX da Santander ContaMax, da BB Rende Fácil nem
-- da XP. Essas contas se conciliavam só na mão (decisão 299), e nada conferia
-- o saldo delas com o banco. Agora o financeiro informa o saldo que o
-- aplicativo do banco mostra no fim de um dia, com o print ou o PDF, e a
-- diferença para o sistema vira um lançamento de ajuste, já conciliado na mão.
--
-- As regras, aprovadas no protótipo:
--   1. Diferença positiva = Rendimento de aplicação: o título de rendimento
--      de sempre (`criar_titulo_receber_avulso`, tipo 10 · 001, um por conta
--      e mês), baixado na própria conta e na data do saldo. Entra no DRE como
--      receita financeira, como a planilha lança.
--   2. Limite: a diferença só vira ajuste até 2% do saldo informado. Acima
--      disso é lançamento que falta (em 14/12, a XP GoCrazy daria um "ajuste"
--      de −1.674.719,02, que eram duas transferências não lançadas mais o
--      rendimento). A prévia lista as linhas da planilha do financeiro desta
--      conta que ainda não têm lançamento no sistema.
--   3. Diferença negativa (IR, IOF, rendimento negativo): lançamento de saída
--      `manual`, com o centro de custo escolhido (sem padrão), como o
--      lançamento pela regra do extrato.
--   4. O comprovante é obrigatório: na conta sem extrato, é a prova do saldo.
--      Fica no bucket `contas-avulsas`, em <tenant>/saldos-informados/.
--   5. Ao confirmar, a opção (ligada na tela) de conciliar na mão tudo o que
--      a conta ainda tem "A conciliar" até a data: o saldo batendo confirma.
--
-- Só conta de aplicação (tipo investimento), ativa e SEM extrato importado:
-- a que tem OFX se confere pelo extrato. Data entre o início da conta e hoje
-- (Brasília), fora de período de conciliação fechado.
--
-- O saldo do sistema num dia é o mesmo da `fc_saldos_por_conta`: o saldo
-- inicial, os lançamentos e a cauda da planilha (e a previsão ligada ao
-- extrato), a partir do início da conta.
--
-- Mudança ADITIVA: uma tabela e quatro funções novas; nenhuma tabela ou
-- função existente muda. GRANT para `authenticated`, nada para `anon`.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. A tabela
-- -----------------------------------------------------------------------------
create table if not exists public.saldos_informados (
  id                      uuid primary key default gen_random_uuid(),
  tenant_id               uuid not null references public.tenants(id) on delete restrict,
  conta_bancaria_id       uuid not null references public.contas_bancarias(id) on delete restrict,
  data                    date not null,
  valor                   numeric(14,2) not null,
  sistema_antes           numeric(14,2) not null,
  diferenca               numeric(14,2) not null,
  ajuste_lancamento_id    uuid references public.lancamentos_financeiros(id) on delete set null,
  ajuste_conta_avulsa_id  uuid references public.contas_avulsas(id) on delete set null,
  conciliados             integer not null default 0,
  comprovante_path        text not null,
  comprovante_nome        text not null,
  informado_por           uuid not null references public.profiles(id),
  informado_em            timestamptz not null default now()
);
comment on table public.saldos_informados is
  'Decisão 336: o saldo que o aplicativo do banco mostra no fim de um dia, na conta de aplicação sem extrato, com o comprovante. A diferença para o sistema virou o ajuste (ajuste_lancamento_id), já conciliado na mão. Grava só por informar_saldo_do_banco.';

create index if not exists idx_saldos_informados_conta_data on public.saldos_informados (conta_bancaria_id, data desc);
create index if not exists idx_saldos_informados_tenant on public.saldos_informados (tenant_id);
create index if not exists idx_saldos_informados_ajuste on public.saldos_informados (ajuste_lancamento_id);
create index if not exists idx_saldos_informados_avulsa on public.saldos_informados (ajuste_conta_avulsa_id);
create index if not exists idx_saldos_informados_por on public.saldos_informados (informado_por);

alter table public.saldos_informados enable row level security;

drop policy if exists saldos_informados_select on public.saldos_informados;
create policy saldos_informados_select on public.saldos_informados
  for select to authenticated
  using (
    tenant_id in (select public.current_tenant_ids())
    and (public.is_tenant_admin(tenant_id) or public.is_tenant_financeiro(tenant_id))
  );

revoke all on public.saldos_informados from anon, authenticated;
grant select on public.saldos_informados to authenticated;

-- -----------------------------------------------------------------------------
-- 2. O saldo do sistema num dia (o mesmo da fc_saldos_por_conta, de uma conta)
-- -----------------------------------------------------------------------------
create or replace function public._saldo_da_conta_no_dia(p_conta_id uuid, p_data date)
returns numeric
language sql
stable
set search_path to ''
as $$
  select (c.saldo_inicial + coalesce((
    select sum(m.valor) from (
      select case when l.natureza = 'entrada' then l.valor else -l.valor end as valor
        from public.lancamentos_financeiros l
       where l.conta_bancaria_id = c.id and l.data_movimento >= c.saldo_inicial_data and l.data_movimento <= p_data
      union all
      select h.valor
        from public.historico_movimentos h
        join public.historico_cargas hc on hc.id = h.carga_id and hc.situacao = 'ativa'
         and (hc.tipo = 'cauda' or (hc.tipo = 'previsao' and h.extrato_linha_id is not null))
       where h.conta_bancaria_id = c.id and h.data >= c.saldo_inicial_data and h.data <= p_data
    ) m
  ), 0))::numeric(14,2)
  from public.contas_bancarias c
  where c.id = p_conta_id;
$$;
revoke all on function public._saldo_da_conta_no_dia(uuid, date) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. A prévia (o diálogo, a cada mudança de data ou valor)
-- -----------------------------------------------------------------------------
create or replace function public.previa_do_saldo_informado(p_conta_id uuid, p_data date, p_valor numeric)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_c        contas_bancarias%rowtype;
  v_sistema  numeric;
  v_dif      numeric;
  v_limite   numeric;
  v_sit      text;
  v_desde    date;
  v_rend     text;
begin
  select * into v_c from public.contas_bancarias where id = p_conta_id;
  if not found then raise exception 'Conta não encontrada.'; end if;
  perform public._exige_financeiro_conciliacao(v_c.tenant_id);
  if p_data is null or p_valor is null then return null; end if;

  v_sistema := public._saldo_da_conta_no_dia(v_c.id, p_data);
  v_dif := round(p_valor - v_sistema, 2);
  v_limite := round(abs(p_valor) * 0.02, 2);
  v_sit := case when abs(v_dif) < 0.005 then 'bate'
                when abs(v_dif) > v_limite then 'grande'
                when v_dif > 0 then 'rendimento'
                else 'negativo' end;

  -- O rendimento do mês que já existe (um por conta e mês).
  select a.codigo into v_rend
    from public.contas_avulsas a
   where a.tipo_entrada = 'rendimento' and a.conta_bancaria_prevista_id = v_c.id
     and a.competencia = date_trunc('month', p_data)::date
   limit 1;

  -- A planilha desde o último saldo informado (ou o início da conta).
  select coalesce(max(s.data), v_c.saldo_inicial_data - 1) into v_desde
    from public.saldos_informados s where s.conta_bancaria_id = v_c.id and s.data < p_data;

  return jsonb_build_object(
    'sistema', v_sistema,
    'diferenca', v_dif,
    'limite', v_limite,
    'situacao', v_sit,
    'rendimento_do_mes', v_rend,
    'a_conciliar', (
      select jsonb_build_object('n', count(*), 'soma', coalesce(sum(case when l.natureza = 'entrada' then l.valor else -l.valor end), 0))
        from public.lancamentos_financeiros l
       where l.conta_bancaria_id = v_c.id
         and l.data_movimento >= v_c.saldo_inicial_data and l.data_movimento <= p_data
         and l.extrato_linha_id is null
         and not exists (select 1 from public.conciliacoes_manuais m where m.lancamento_id = l.id)
    ),
    -- O que a planilha do financeiro tem nesta conta e o sistema não: a
    -- linha sem baixa ligada e sem lançamento de mesmo valor perto da data.
    'na_planilha', coalesce((
      select jsonb_agg(jsonb_build_object('data', h.data, 'valor', h.valor, 'descricao', h.descricao, 'fornecedor', h.fornecedor) order by h.data)
        from public.historico_movimentos h
        join public.historico_cargas hc on hc.id = h.carga_id and hc.situacao = 'ativa'
       where h.conta_bancaria_id = v_c.id
         and h.data > v_desde and h.data <= p_data
         and not exists (select 1 from public.historico_movimento_baixas hb where hb.historico_movimento_id = h.id)
         and not exists (
           select 1 from public.lancamentos_financeiros l
            where l.conta_bancaria_id = v_c.id
              and abs(l.valor - abs(h.valor)) < 0.005
              and (l.natureza = 'entrada') = (h.valor > 0)
              and l.data_movimento between h.data - 5 and h.data + 5
         )
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.previa_do_saldo_informado(uuid, date, numeric) from public, anon;
grant execute on function public.previa_do_saldo_informado(uuid, date, numeric) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Informar o saldo (grava o saldo, o ajuste e as conciliações na mão)
-- -----------------------------------------------------------------------------
create or replace function public.informar_saldo_do_banco(
  p_conta_id         uuid,
  p_data             date,
  p_valor            numeric,
  p_comprovante_path text,
  p_comprovante_nome text,
  p_empresa_id       uuid,
  p_rateio           jsonb,
  p_regional_id      uuid,
  p_tipo_id          uuid,
  p_subtipo_id       uuid,
  p_conciliar_tudo   boolean
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid      uuid;
  v_c        contas_bancarias%rowtype;
  v_valor    numeric := round(p_valor, 2);
  v_hoje     date := (now() at time zone 'America/Sao_Paulo')::date;
  v_ate      date;
  v_sistema  numeric;
  v_dif      numeric;
  v_limite   numeric;
  v_av       uuid;
  v_lanc     uuid;
  v_tipo10   uuid;
  v_sub001   uuid;
  v_n        int := 0;
  v_id       uuid;
  v_l        record;
begin
  select * into v_c from public.contas_bancarias where id = p_conta_id for update;
  if not found then raise exception 'Conta não encontrada.'; end if;
  v_uid := public._exige_financeiro_conciliacao(v_c.tenant_id);

  if v_c.tipo <> 'investimento' or v_c.cartao_credito_id is not null then
    raise exception 'O saldo informado é só para conta de aplicação.';
  end if;
  if not v_c.ativo then raise exception 'A conta está inativa.'; end if;
  if exists (select 1 from public.extrato_importacoes i where i.conta_bancaria_id = v_c.id) then
    raise exception 'Esta conta tem extrato importado: o saldo se confere pelo extrato.';
  end if;
  if p_data is null then raise exception 'Informe a data do saldo.'; end if;
  if p_data < v_c.saldo_inicial_data then
    raise exception 'A data é anterior ao início da conta no sistema (%).', to_char(v_c.saldo_inicial_data, 'DD/MM/YYYY');
  end if;
  if p_data > v_hoje then raise exception 'A data do saldo não pode ser depois de hoje.'; end if;
  if v_valor is null then raise exception 'Informe o saldo do aplicativo do banco.'; end if;

  select f.ate into v_ate from public.conciliacao_fechamentos f where f.conta_bancaria_id = v_c.id and f.ativo;
  if v_ate is not null and p_data <= v_ate then
    raise exception 'A conciliação desta conta está fechada até %: reabra o mês para informar o saldo.', to_char(v_ate, 'DD/MM/YYYY');
  end if;

  if p_comprovante_path is null or p_comprovante_path not like v_c.tenant_id::text || '/saldos-informados/%' then
    raise exception 'Anexe o comprovante do saldo (print ou PDF do aplicativo).';
  end if;

  v_sistema := public._saldo_da_conta_no_dia(v_c.id, p_data);
  v_dif := round(v_valor - v_sistema, 2);
  v_limite := round(abs(v_valor) * 0.02, 2);
  if abs(v_dif) > v_limite then
    raise exception 'A diferença de % passa do limite do ajuste (2%% do saldo, %): lance o que falta antes.',
      to_char(v_dif, 'FM999G999G999G990D00'), to_char(v_limite, 'FM999G999G999G990D00');
  end if;

  if v_dif > 0.004 then
    -- O rendimento de sempre, baixado na própria conta e no dia do saldo.
    select t.id, s.id into v_tipo10, v_sub001
      from public.plano_contas_tipos t
      join public.plano_contas_subtipos s on s.tipo_id = t.id and s.codigo = '001'
     where t.tenant_id = v_c.tenant_id and t.codigo = '10';
    v_av := public.criar_titulo_receber_avulso(
      jsonb_build_object(
        'tipo_entrada', 'rendimento',
        'empresa_id', p_empresa_id,
        'valor', v_dif,
        'data_prevista', p_data,
        'conta_bancaria_prevista_id', v_c.id,
        'competencia', p_data
      ),
      coalesce(p_rateio, '[]'::jsonb)
    );
    v_lanc := public.baixar_conta_avulsa(v_av, p_data, v_c.id, v_tipo10, v_sub001);
  elsif v_dif < -0.004 then
    if p_empresa_id is null or not exists (select 1 from public.empresas e where e.id = p_empresa_id and e.tenant_id = v_c.tenant_id) then
      raise exception 'Escolha a empresa do ajuste.';
    end if;
    if p_tipo_id is null or p_subtipo_id is null or not exists (
      select 1 from public.plano_contas_subtipos s
        join public.plano_contas_tipos t on t.id = s.tipo_id
       where s.id = p_subtipo_id and s.tipo_id = p_tipo_id and s.ativo and t.ativo and s.tenant_id = v_c.tenant_id
    ) then
      raise exception 'Escolha o centro de custo do ajuste.';
    end if;
    if p_regional_id is not null and not exists (
      select 1 from public.regionais r where r.id = p_regional_id and r.empresa_id = p_empresa_id
    ) then
      raise exception 'A regional não é desta empresa.';
    end if;
    insert into public.lancamentos_financeiros (
      tenant_id, empresa_id, regional_id, conta_bancaria_id, data_movimento, valor, natureza, descricao,
      plano_conta_tipo_id, plano_conta_subtipo_id, origem, criado_por
    ) values (
      v_c.tenant_id, p_empresa_id, p_regional_id, v_c.id, p_data, abs(v_dif), 'saida',
      'Ajuste do saldo informado · ' || v_c.nome || ' · ' || to_char(p_data, 'DD/MM/YYYY'),
      p_tipo_id, p_subtipo_id, 'manual', v_uid
    ) returning id into v_lanc;
  end if;

  -- O ajuste já nasce conciliado na mão (decisão 299).
  if v_lanc is not null then
    insert into public.conciliacoes_manuais (lancamento_id, tenant_id, conta_bancaria_id, conciliado_por)
    values (v_lanc, v_c.tenant_id, v_c.id, v_uid)
    on conflict (lancamento_id) do nothing;
    insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
    values (v_c.tenant_id, 'lancamento_financeiro', v_lanc::text, 'lancamento.conciliado_na_mao', v_uid,
            jsonb_build_object('conta_bancaria_id', v_c.id, 'origem', 'saldo_informado'));
  end if;

  -- O que a conta ainda tem "A conciliar" até a data: o saldo batendo confirma.
  if coalesce(p_conciliar_tudo, false) then
    for v_l in
      select l.id from public.lancamentos_financeiros l
       where l.conta_bancaria_id = v_c.id
         and l.data_movimento >= v_c.saldo_inicial_data and l.data_movimento <= p_data
         and l.extrato_linha_id is null
         and not exists (select 1 from public.conciliacoes_manuais m where m.lancamento_id = l.id)
    loop
      insert into public.conciliacoes_manuais (lancamento_id, tenant_id, conta_bancaria_id, conciliado_por)
      values (v_l.id, v_c.tenant_id, v_c.id, v_uid);
      insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
      values (v_c.tenant_id, 'lancamento_financeiro', v_l.id::text, 'lancamento.conciliado_na_mao', v_uid,
              jsonb_build_object('conta_bancaria_id', v_c.id, 'origem', 'saldo_informado'));
      v_n := v_n + 1;
    end loop;
  end if;

  insert into public.saldos_informados (
    tenant_id, conta_bancaria_id, data, valor, sistema_antes, diferenca, ajuste_lancamento_id,
    ajuste_conta_avulsa_id, conciliados, comprovante_path, comprovante_nome, informado_por
  ) values (
    v_c.tenant_id, v_c.id, p_data, v_valor, v_sistema, v_dif, v_lanc, v_av, v_n,
    p_comprovante_path, coalesce(nullif(btrim(p_comprovante_nome), ''), 'comprovante'), v_uid
  ) returning id into v_id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_c.tenant_id, 'saldo_informado', v_id::text, 'conta.saldo_informado', v_uid,
          jsonb_build_object('conta_bancaria_id', v_c.id, 'data', p_data, 'valor', v_valor, 'sistema_antes', v_sistema,
                             'diferenca', v_dif, 'ajuste_lancamento_id', v_lanc, 'ajuste_conta_avulsa_id', v_av,
                             'conciliados', v_n, 'comprovante_path', p_comprovante_path));

  return jsonb_build_object('id', v_id, 'diferenca', v_dif, 'ajuste_lancamento_id', v_lanc, 'conciliados', v_n);
end;
$$;
revoke all on function public.informar_saldo_do_banco(uuid, date, numeric, text, text, uuid, jsonb, uuid, uuid, uuid, boolean) from public, anon;
grant execute on function public.informar_saldo_do_banco(uuid, date, numeric, text, text, uuid, jsonb, uuid, uuid, uuid, boolean) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. A faixa da conta: o último saldo informado e o sistema
-- -----------------------------------------------------------------------------
create or replace function public.saldo_informado_da_conta(p_conta_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_c     contas_bancarias%rowtype;
  v_s     saldos_informados%rowtype;
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into v_c from public.contas_bancarias where id = p_conta_id;
  if not found then return null; end if;
  perform public._exige_financeiro_conciliacao(v_c.tenant_id);

  select * into v_s from public.saldos_informados s
   where s.conta_bancaria_id = v_c.id
   order by s.data desc, s.informado_em desc
   limit 1;

  return jsonb_build_object(
    'hoje', v_hoje,
    'sistema_hoje', public._saldo_da_conta_no_dia(v_c.id, v_hoje),
    'ultimo', case when v_s.id is null then null else jsonb_build_object(
      'id', v_s.id,
      'data', v_s.data,
      'valor', v_s.valor,
      'diferenca', v_s.diferenca,
      'sistema_no_dia', public._saldo_da_conta_no_dia(v_c.id, v_s.data),
      'conciliados', v_s.conciliados,
      'comprovante_path', v_s.comprovante_path,
      'comprovante_nome', v_s.comprovante_nome,
      'informado_em', v_s.informado_em,
      'informado_por', (select p.nome from public.profiles p where p.id = v_s.informado_por),
      'ajuste', (select jsonb_build_object(
                   'valor', case when l.natureza = 'entrada' then l.valor else -l.valor end,
                   'codigo', (select a.codigo from public.contas_avulsas a where a.id = v_s.ajuste_conta_avulsa_id),
                   'descricao', l.descricao)
                   from public.lancamentos_financeiros l where l.id = v_s.ajuste_lancamento_id)
    ) end
  );
end;
$$;
revoke all on function public.saldo_informado_da_conta(uuid) from public, anon;
grant execute on function public.saldo_informado_da_conta(uuid) to authenticated;
