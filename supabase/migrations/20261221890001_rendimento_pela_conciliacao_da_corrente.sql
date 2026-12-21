-- =============================================================================
-- 20261221890001 — Rendimento pela Conciliação da corrente (decisão 340;
-- Tiago, 21/12/2026, pelo protótipo
-- https://claude.ai/artifact/TfvwbA57nESwSg4AzZfVRM). Revê a 336 e a 310.
-- =============================================================================
-- 1. informar_saldo_do_banco (336):
--    a. Recusa gravar se a conta tem lançamento "A conciliar" até a data: o
--       saldo só é informado com a conta em dia. Sai o "Conciliar também"
--       (conciliar em lote sem ver cada lançamento). p_conciliar_tudo fica na
--       assinatura e é ignorado: tirá-lo exigiria drop + create e o grant de
--       novo, e duas sobrecargas deixariam o PostgREST ambíguo.
--    b. O rendimento aceita o centro escolhido (a tela preenche 10 · 001 e
--       deixa trocar). O título continua nascendo como rendimento (trava de
--       um por conta e mês) e recebe o mesmo centro do lançamento.
--    A diferença negativa já aceitava qualquer centro coerente; a tela agora
--    preenche 10 · 001, abatendo o rendimento.
-- 2. saldos_dos_dias_da_conta (310): a aplicação de cada dia passa a trazer
--    conta_id e banco_da_conta (só quando o par tem uma aplicação, ativa, de
--    investimento e sem extrato: a que aceita saldo informado) e `informado`,
--    o último saldo informado dela até o dia ({data, valor}). A tela da
--    corrente mostra isso embaixo do "Saldo no fim do dia", com o botão
--    "Informar saldo".
--
-- Mudança aditiva: duas funções reescritas com a mesma assinatura, nenhuma
-- tabela muda. Os grants seguem (create or replace os mantém).
-- =============================================================================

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

  -- Decisão 340: o saldo só é informado com a conta em dia. O que a conta tem
  -- "A conciliar" até a data se concilia antes, um a um, pela tela da conta
  -- (p_conciliar_tudo continua na assinatura, mas é ignorado).
  select count(*) into v_n
    from public.lancamentos_financeiros l
   where l.conta_bancaria_id = v_c.id
     and l.data_movimento >= v_c.saldo_inicial_data and l.data_movimento <= p_data
     and l.extrato_linha_id is null
     and not exists (select 1 from public.conciliacoes_manuais m where m.lancamento_id = l.id);
  if v_n > 0 then
    raise exception '% a conciliar na % até %: concilie antes de informar o saldo.',
      case when v_n = 1 then '1 lançamento' else v_n || ' lançamentos' end, v_c.nome, to_char(p_data, 'DD/MM');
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
    -- Decisão 340: o centro vem preenchido com 10 · 001 e quem lança pode
    -- trocar. O título nasce como rendimento (a trava de um por conta e mês
    -- continua) e recebe o centro escolhido, igual ao do lançamento.
    if p_tipo_id is not null or p_subtipo_id is not null then
      if p_tipo_id is null or p_subtipo_id is null or not exists (
        select 1 from public.plano_contas_subtipos s
          join public.plano_contas_tipos t on t.id = s.tipo_id
         where s.id = p_subtipo_id and s.tipo_id = p_tipo_id and s.ativo and t.ativo and s.tenant_id = v_c.tenant_id
      ) then
        raise exception 'Escolha o centro de custo do rendimento.';
      end if;
      v_tipo10 := p_tipo_id;
      v_sub001 := p_subtipo_id;
    end if;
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
    update public.contas_avulsas
       set plano_conta_tipo_id = v_tipo10, plano_conta_subtipo_id = v_sub001
     where id = v_av
       and (plano_conta_tipo_id, plano_conta_subtipo_id) is distinct from (v_tipo10, v_sub001);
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

  -- O conciliar em lote da 336 saiu (decisão 340): a conta já está em dia.
  v_n := 0;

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
-- 2. saldos_dos_dias_da_conta: a aplicação do dia com a conta e o saldo informado
-- -----------------------------------------------------------------------------
create or replace function public.saldos_dos_dias_da_conta(p_conta_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_conta       contas_bancarias%rowtype;
  v_ultimo      date;
  v_saldo_banco numeric;
  v_saldo_em    date;
  v_banco_base  numeric;
  v_ap_id       uuid;
  v_ap_banco    text;
begin
  select * into v_conta from public.contas_bancarias where id = p_conta_id;
  if not found then raise exception 'Conta bancária não encontrada.'; end if;
  perform public._exige_financeiro_conciliacao(v_conta.tenant_id);

  select max(l.data) into v_ultimo
    from public.extrato_linhas l
   where l.conta_bancaria_id = p_conta_id;
  if v_ultimo is null then
    return '[]'::jsonb;
  end if;

  select i.saldo_banco, i.saldo_em into v_saldo_banco, v_saldo_em
    from public.extrato_importacoes i
   where i.conta_bancaria_id = p_conta_id and i.saldo_banco is not null and i.saldo_em is not null
   order by i.saldo_em desc, i.created_at desc
   limit 1;
  if v_saldo_banco is not null then
    v_banco_base := v_saldo_banco
      - coalesce((select sum(valor) from public.extrato_linhas
                   where conta_bancaria_id = p_conta_id and data <= v_saldo_em), 0);
  end if;

  -- A aplicação que aceita saldo informado (decisão 336): a única do par,
  -- ativa, de investimento e sem extrato importado. Com outra, sem botão.
  if (select count(*) from public.contas_bancarias a where a.conta_corrente_id = p_conta_id and a.tenant_id = v_conta.tenant_id) = 1 then
    select a.id, a.banco into v_ap_id, v_ap_banco
      from public.contas_bancarias a
     where a.conta_corrente_id = p_conta_id and a.tenant_id = v_conta.tenant_id
       and a.ativo and a.tipo = 'investimento' and a.cartao_credito_id is null
       and not exists (select 1 from public.extrato_importacoes i where i.conta_bancaria_id = a.id);
  end if;

  return coalesce((
    with dias as materialized (
      select distinct l.data
        from public.extrato_linhas l
       where l.conta_bancaria_id = p_conta_id
         and l.data >= v_conta.saldo_inicial_data
    ),
    extrato as materialized (
      select e.data, sum(e.valor) as v
        from public.extrato_linhas e
       where e.conta_bancaria_id = p_conta_id
       group by e.data
    ),
    lancamentos as materialized (
      select f.data_movimento as data,
             sum(case when f.natureza = 'entrada' then f.valor else -f.valor end) as v
        from public.lancamentos_financeiros f
       where f.conta_bancaria_id = p_conta_id
         and f.data_movimento >= v_conta.saldo_inicial_data
         and f.data_movimento <= v_ultimo
       group by f.data_movimento
    ),
    historico as materialized (
      select h.data, sum(h.valor) as v
        from public._historico_cauda_da_conta(p_conta_id, null, v_ultimo) h
       group by h.data
    ),
    aplicacao as materialized (
      select a.data, a.nome, a.banco, a.sistema
        from public._aplicacao_do_par_nos_dias(p_conta_id, (select array_agg(d.data) from dias d)) a
    ),
    informados as materialized (
      select s.data, s.valor, s.informado_em
        from public.saldos_informados s
       where s.conta_bancaria_id = v_ap_id
    ),
    por_dia as (
      select d.data,
             case when v_saldo_banco is null then null
                  else v_banco_base + coalesce((select sum(x.v) from extrato x where x.data <= d.data), 0)
             end as banco,
             v_conta.saldo_inicial
               + coalesce((select sum(x.v) from lancamentos x where x.data <= d.data), 0)
               + coalesce((select sum(x.v) from historico x where x.data <= d.data), 0) as sistema
        from dias d
    )
    select jsonb_agg(jsonb_build_object(
             'data', p.data,
             'saldo_banco', round(p.banco, 2),
             'saldo_sistema', round(p.sistema, 2),
             'diferenca', case when p.banco is null then null else round(p.banco - p.sistema, 2) end,
             'aplicacao', case when a.data is null then null
                               else jsonb_build_object(
                                 'nome', a.nome, 'banco', a.banco, 'sistema', a.sistema,
                                 'conta_id', v_ap_id, 'banco_da_conta', v_ap_banco,
                                 'informado', (select jsonb_build_object('data', i.data, 'valor', i.valor)
                                                 from informados i where i.data <= p.data
                                                order by i.data desc, i.informado_em desc limit 1)) end)
           order by p.data)
      from por_dia p
      left join aplicacao a on a.data = p.data
  ), '[]'::jsonb);
end;
$$;
