-- Decisão 358: a conferência da conta sem extrato (conciliação só pela
-- Movimentação). Combinado com o Tiago em 23/12/2026; regras escolhidas pelo
-- Gustavo no mesmo dia.
--
-- O financeiro concilia na mão (duplo clique, decisão 299), informa o saldo
-- que o aplicativo do banco mostra no fim de um dia, com o comprovante, e
-- fecha a conta até esse dia quando tudo bate. Três funções NOVAS; nada das
-- existentes muda:
--   - a conta de aplicação continua com `informar_saldo_do_banco` (336/339),
--     com o ajuste até 2%;
--   - o fechamento pelo extrato continua em `fechar_conciliacao` (205).
--
-- 1. `informar_saldo_da_conta`: grava o saldo do banco num dia, em qualquer
--    conta que não seja cartão nem aplicação, MESMO com lançamentos a
--    conciliar (regra do Gustavo: o saldo se informa a qualquer momento) e
--    mesmo com extrato importado. SEM ajuste automático: a diferença fica
--    registrada e só impede o fechamento.
-- 2. `conferencia_da_conta`: a leitura da faixa da Movimentação (o último
--    saldo informado, o sistema no dia HOJE, o que falta conciliar até ele, o
--    fechamento e se dá para fechar). Só lê.
-- 3. `fechar_conciliacao_pelo_saldo`: fecha até o dia do saldo informado,
--    quando (a) o saldo do sistema no dia é igual ao informado, ao centavo,
--    e (b) nada até o dia está "a conciliar" na Movimentação. As linhas do
--    extrato importado que sobraram pendentes não contam: sem extrato, a
--    prova é o saldo batendo. O registro é o mesmo de sempre
--    (`conciliacao_fechamentos`): a trava dos lançamentos e o "Reabrir"
--    valem igual.
--
-- "A conciliar" é a mesma conta da Movimentação (`movimentacao_da_conta`):
-- lançamento sem linha do extrato (direta ou pela planilha) e sem conciliação
-- na mão, e linha da cauda da planilha sem linha do extrato.

-- ---------------------------------------------------------------------
-- O que está a conciliar até um dia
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
    union all
    select h.valor
      from public._historico_cauda_da_conta(p_conta_id, null, p_ate) h, c
     where h.extrato_linha_id is null and h.data >= c.saldo_inicial_data
  )
  select jsonb_build_object('n', count(*), 'soma', coalesce(round(sum(valor), 2), 0)) from x;
$$;

revoke all on function public._a_conciliar_ate(uuid, date) from public, anon;

-- ---------------------------------------------------------------------
-- 1. Informar o saldo do banco
-- ---------------------------------------------------------------------

create or replace function public.informar_saldo_da_conta(
  p_conta_id uuid,
  p_data date,
  p_valor numeric,
  p_comprovante_path text,
  p_comprovante_nome text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid     uuid;
  v_c       contas_bancarias%rowtype;
  v_valor   numeric := round(p_valor, 2);
  v_hoje    date := (now() at time zone 'America/Sao_Paulo')::date;
  v_ate     date;
  v_sistema numeric;
  v_dif     numeric;
  v_id      uuid;
begin
  select * into v_c from public.contas_bancarias where id = p_conta_id;
  if not found then raise exception 'Conta não encontrada.'; end if;
  v_uid := public._exige_financeiro_conciliacao(v_c.tenant_id);

  if v_c.tipo = 'cartao_credito' or v_c.cartao_credito_id is not null then
    raise exception 'Cartão de crédito não tem saldo do banco: confira pela fatura.';
  end if;
  if v_c.tipo = 'investimento' then
    raise exception 'Na conta de aplicação, o saldo se informa pela faixa dela, com o ajuste do rendimento.';
  end if;
  if not v_c.ativo then raise exception 'A conta está inativa.'; end if;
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

  insert into public.saldos_informados (
    tenant_id, conta_bancaria_id, data, valor, sistema_antes, diferenca, ajuste_lancamento_id,
    ajuste_conta_avulsa_id, conciliados, comprovante_path, comprovante_nome, informado_por
  ) values (
    v_c.tenant_id, v_c.id, p_data, v_valor, v_sistema, v_dif, null, null, 0,
    p_comprovante_path, coalesce(nullif(btrim(p_comprovante_nome), ''), 'comprovante'), v_uid
  ) returning id into v_id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_c.tenant_id, 'saldo_informado', v_id::text, 'conta.saldo_informado', v_uid,
          jsonb_build_object('conta_bancaria_id', v_c.id, 'data', p_data, 'valor', v_valor, 'sistema_antes', v_sistema,
                             'diferenca', v_dif, 'comprovante_path', p_comprovante_path, 'sem_extrato', true));

  return jsonb_build_object('id', v_id, 'sistema', v_sistema, 'diferenca', v_dif);
end;
$$;

revoke all on function public.informar_saldo_da_conta(uuid, date, numeric, text, text) from public, anon;
grant execute on function public.informar_saldo_da_conta(uuid, date, numeric, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. A leitura da faixa
-- ---------------------------------------------------------------------

create or replace function public.conferencia_da_conta(p_conta_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_c       contas_bancarias%rowtype;
  v_s       saldos_informados%rowtype;
  v_ate     date;
  v_hoje    date := (now() at time zone 'America/Sao_Paulo')::date;
  v_sistema numeric;
  v_falta   jsonb;
begin
  select * into v_c from public.contas_bancarias where id = p_conta_id;
  if not found then return null; end if;
  perform public._exige_financeiro_conciliacao(v_c.tenant_id);

  select f.ate into v_ate from public.conciliacao_fechamentos f where f.conta_bancaria_id = v_c.id and f.ativo;

  -- O último saldo informado (o mais recente do dia mais recente).
  select * into v_s from public.saldos_informados s
   where s.conta_bancaria_id = v_c.id
   order by s.data desc, s.informado_em desc
   limit 1;

  if v_s.id is not null then
    v_sistema := public._saldo_da_conta_no_dia(v_c.id, v_s.data);
    v_falta := public._a_conciliar_ate(v_c.id, v_s.data);
  end if;

  return jsonb_build_object(
    'hoje', v_hoje,
    'fechado_ate', v_ate,
    'a_conciliar_hoje', public._a_conciliar_ate(v_c.id, v_hoje),
    'ultimo', case when v_s.id is null then null else jsonb_build_object(
      'data', v_s.data,
      'valor', v_s.valor,
      'sistema', v_sistema,
      'diferenca', round(v_s.valor - v_sistema, 2),
      'a_conciliar', v_falta,
      'comprovante_path', v_s.comprovante_path,
      'comprovante_nome', v_s.comprovante_nome,
      'informado_em', v_s.informado_em,
      'informado_por', (select p.nome from public.profiles p where p.id = v_s.informado_por)
    ) end
  );
end;
$$;

revoke all on function public.conferencia_da_conta(uuid) from public, anon;
grant execute on function public.conferencia_da_conta(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Fechar pelo saldo informado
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
  v_ativo   conciliacao_fechamentos%rowtype;
  v_s       saldos_informados%rowtype;
  v_sistema numeric;
  v_falta   jsonb;
  v_n       integer;
  v_id      uuid;
begin
  select * into v_c from public.contas_bancarias where id = p_conta_id;
  if not found then raise exception 'Conta bancária não encontrada.'; end if;
  v_uid := public._exige_financeiro_conciliacao(v_c.tenant_id);
  if v_c.tipo = 'cartao_credito' or v_c.cartao_credito_id is not null then
    raise exception 'Cartão de crédito se confere pela fatura.';
  end if;
  if p_ate is null then raise exception 'Escolha até que dia fechar.'; end if;

  select * into v_ativo from public.conciliacao_fechamentos
   where conta_bancaria_id = p_conta_id and ativo
   for update;
  if found and p_ate <= v_ativo.ate then
    raise exception 'A conciliação desta conta já está fechada até %.', to_char(v_ativo.ate, 'DD/MM');
  end if;

  select * into v_s from public.saldos_informados s
   where s.conta_bancaria_id = v_c.id and s.data = p_ate
   order by s.informado_em desc
   limit 1;
  if v_s.id is null then
    raise exception 'Informe o saldo do banco de % antes de fechar.', to_char(p_ate, 'DD/MM');
  end if;

  v_falta := public._a_conciliar_ate(v_c.id, p_ate);
  v_n := (v_falta->>'n')::int;
  if v_n > 0 then
    raise exception '% a conciliar até %: concilie antes de fechar.',
      case when v_n = 1 then '1 lançamento' else v_n || ' lançamentos' end, to_char(p_ate, 'DD/MM');
  end if;

  v_sistema := public._saldo_da_conta_no_dia(v_c.id, p_ate);
  if abs(v_s.valor - v_sistema) >= 0.005 then
    raise exception 'O saldo de % não bate: banco %, sistema %.', to_char(p_ate, 'DD/MM'),
      public._moeda_br(v_s.valor), public._moeda_br(v_sistema);
  end if;

  if v_ativo.id is not null then
    update public.conciliacao_fechamentos set ativo = false where id = v_ativo.id;
  end if;
  insert into public.conciliacao_fechamentos (tenant_id, conta_bancaria_id, ate, fechado_por)
  values (v_c.tenant_id, p_conta_id, p_ate, v_uid)
  returning id into v_id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_c.tenant_id, 'conciliacao_fechamento', v_id::text, 'conciliacao.fechada', v_uid,
          jsonb_build_object('conta_bancaria_id', p_conta_id, 'ate', p_ate, 'antes_ate', v_ativo.ate,
                             'saldo', v_s.valor, 'pelo', 'saldo_informado', 'saldo_informado_id', v_s.id));
  return v_id;
end;
$$;

revoke all on function public.fechar_conciliacao_pelo_saldo(uuid, date) from public, anon;
grant execute on function public.fechar_conciliacao_pelo_saldo(uuid, date) to authenticated;
