-- Carteira Flash por carga (decisão 344).
--
-- O Flash é uma instituição de pagamento usada para repassar verbas de PP e
-- verbas administrativas. O dinheiro sai do banco num PIX só para o Flash e,
-- lá dentro, é distribuído para várias pessoas. O modelo:
--
--   * O Flash é MAIS UMA CONTA em contas_bancarias (tipo existente, sem
--     mudar chk_conta_tipo_valido), marcada com controla_por_carga = true.
--     Nenhum filtro por tipo de conta muda: saldo, fluxo de caixa e
--     movimentação tratam a conta como qualquer outra.
--   * A CARGA é a transferência (transferencias_contas) da conta do banco
--     para a conta Flash. Ela fica fora do DRE, como toda transferência, e é
--     a única coisa conciliada contra o extrato do banco (o PIX "FLASH APP").
--   * Cada título pago pelo Flash é uma BAIXA normal na conta Flash, ligada a
--     uma carga por carteira_alocacoes. A soma das baixas de uma carga nunca
--     passa do valor dela; o que falta alocar é a sobra da carga.
--   * As baixas da conta Flash nunca entram na conciliação do banco: elas
--     estão em outra conta. A conciliação da conta Flash, contra o extrato
--     do próprio Flash, é a fase 3 da decisão e não depende desta migration.
--
-- Por que uma tabela de ligação e não uma coluna em lancamentos_financeiros:
-- lancamentos_financeiros já tem uma FK para transferencias_contas
-- (transferencia_id). Uma segunda FK entre o mesmo par deixaria ambíguo todo
-- embed "transferencias_contas(...)" a partir de lancamentos e a consulta
-- voltaria vazia em silêncio (docs/FLUXO-BANCO.md, caso de 02/09/2026).
--
-- O que esta migration faz (tudo aditivo):
--   1. contas_bancarias.controla_por_carga boolean not null default false.
--   2. Tabela carteira_alocacoes (baixa -> carga), com tenant_id, RLS,
--      policies de leitura para administrador e financeiro, GRANT só para
--      authenticated e índice na carga.
--   3. Trava da soma: trigger em carteira_alocacoes confere conta, natureza
--      e que a soma das baixas vivas da carga não passa do valor dela.
--   4. Trava da origem: constraint trigger DIFERIDO em lancamentos_financeiros
--      exige que toda saída de baixa numa conta controla_por_carga termine a
--      transação ligada a uma carga. Só age em conta marcada; hoje não existe
--      nenhuma, então nada muda para os lançamentos atuais.
--   5. View vw_cargas_da_carteira: valor, alocado e sobra de cada carga.
--   6. carteira_baixar: a baixa na conta-carteira já ligada à carga.
--   7. carregar_no_flash: a carga (transferência) e as baixas numa transação.
--
-- O que fica de fora:
--   * O leitor do extrato do Flash (fase 3): depende de uma amostra real.
--   * O cadastro da conta Flash: é dado, feito pela tela de contas bancárias.
--   * Nenhum dado existente é tocado: as baixas antigas no Santander seguem
--     como estão.
--
-- ATENÇÃO, tabela de outro módulo: o item 4 cria um trigger em
-- lancamentos_financeiros (financeiro, frente do Tiago). Só aplicar com o
-- aval dele.

-- 1. A marca da conta ---------------------------------------------------------

alter table public.contas_bancarias
  add column if not exists controla_por_carga boolean not null default false;

comment on column public.contas_bancarias.controla_por_carga is
  'Decisão 344: conta-carteira (Flash). Toda saída de baixa nela sai de uma carga (transferência para a conta) e a soma das baixas de uma carga não passa do valor dela.';

-- 2. A ligação baixa -> carga -------------------------------------------------

create table if not exists public.carteira_alocacoes (
  lancamento_id    uuid primary key references public.lancamentos_financeiros(id) on delete cascade,
  tenant_id        uuid not null references public.tenants(id) on delete restrict,
  transferencia_id uuid not null references public.transferencias_contas(id) on delete restrict,
  criado_por       uuid,
  created_at       timestamptz not null default now()
);

comment on table public.carteira_alocacoes is
  'Decisão 344: de qual carga (transferência para a conta-carteira) sai cada baixa feita numa conta controla_por_carga.';

create index if not exists idx_carteira_alocacoes_transferencia
  on public.carteira_alocacoes (transferencia_id);
create index if not exists idx_carteira_alocacoes_tenant
  on public.carteira_alocacoes (tenant_id);

alter table public.carteira_alocacoes enable row level security;

drop policy if exists carteira_alocacoes_select on public.carteira_alocacoes;
create policy carteira_alocacoes_select on public.carteira_alocacoes
  for select to authenticated
  using (
    tenant_id in (select public.current_tenant_ids())
    and (
      tenant_id in (select public.current_tenant_ids_com_papel('administrador'::app_role))
      or tenant_id in (select public.current_tenant_ids_com_papel('financeiro'::app_role))
    )
  );
-- Escrita só pelas funções do banco (security definer), como em
-- transferencias_contas: sem policy de insert/update/delete.

revoke all on public.carteira_alocacoes from anon;
grant select on public.carteira_alocacoes to authenticated;

-- 3. Trava da soma ------------------------------------------------------------

create or replace function public.carteira_alocacao_valida()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lanc   record;
  v_transf record;
  v_conta  record;
  v_alocado numeric;
begin
  select id, tenant_id, conta_bancaria_id, natureza, valor
    into v_lanc
    from lancamentos_financeiros where id = new.lancamento_id;
  select id, tenant_id, conta_destino_id, valor
    into v_transf
    from transferencias_contas where id = new.transferencia_id
    for update;  -- serializa duas alocações na mesma carga
  select id, controla_por_carga into v_conta
    from contas_bancarias where id = v_lanc.conta_bancaria_id;

  if v_lanc.tenant_id <> new.tenant_id or v_transf.tenant_id <> new.tenant_id then
    raise exception 'A baixa e a carga precisam ser do mesmo tenant.';
  end if;
  if not coalesce(v_conta.controla_por_carga, false) then
    raise exception 'Só baixa numa conta-carteira (Flash) sai de uma carga.';
  end if;
  if v_lanc.natureza <> 'saida' then
    raise exception 'Só saída sai de uma carga.';
  end if;
  if v_transf.conta_destino_id <> v_lanc.conta_bancaria_id then
    raise exception 'A carga escolhida não é desta conta.';
  end if;

  -- Baixas vivas da carga: as estornadas não contam.
  select coalesce(sum(l.valor), 0) into v_alocado
    from carteira_alocacoes a
    join lancamentos_financeiros l on l.id = a.lancamento_id
   where a.transferencia_id = new.transferencia_id
     and a.lancamento_id <> new.lancamento_id
     and not exists (
       select 1 from lancamentos_financeiros e where e.estorno_de_lancamento_id = l.id
     );

  if v_alocado + v_lanc.valor > v_transf.valor then
    raise exception 'A sobra da carga (R$ %) não cobre esta baixa (R$ %).',
      to_char(v_transf.valor - v_alocado, 'FM999G999G990D00'),
      to_char(v_lanc.valor, 'FM999G999G990D00');
  end if;
  return new;
end;
$$;

revoke all on function public.carteira_alocacao_valida() from public, anon;

drop trigger if exists trg_carteira_alocacao_valida on public.carteira_alocacoes;
create trigger trg_carteira_alocacao_valida
  before insert or update on public.carteira_alocacoes
  for each row execute function public.carteira_alocacao_valida();

-- 4. Trava da origem (diferida) -----------------------------------------------

create or replace function public.lancamento_na_carteira_tem_carga()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.natureza = 'saida'
     and new.origem in ('pp_baixa', 'avulsa_baixa', 'titulo_baixa', 'desembolso_baixa', 'imposto_baixa', 'fatura_cartao_baixa')
     and exists (
       select 1 from contas_bancarias c
        where c.id = new.conta_bancaria_id and c.controla_por_carga
     )
     and not exists (
       select 1 from carteira_alocacoes a where a.lancamento_id = new.id
     )
  then
    raise exception 'Baixa na conta-carteira precisa sair de uma carga (decisão 344).';
  end if;
  return null;
end;
$$;

revoke all on function public.lancamento_na_carteira_tem_carga() from public, anon;

drop trigger if exists trg_lancamento_na_carteira_tem_carga on public.lancamentos_financeiros;
create constraint trigger trg_lancamento_na_carteira_tem_carga
  after insert on public.lancamentos_financeiros
  deferrable initially deferred
  for each row execute function public.lancamento_na_carteira_tem_carga();

-- 5. Valor, alocado e sobra de cada carga --------------------------------------

create or replace view public.vw_cargas_da_carteira
with (security_invoker = true) as
select
  t.id                 as transferencia_id,
  t.tenant_id,
  t.codigo,
  t.conta_origem_id,
  t.conta_destino_id,
  t.valor,
  coalesce(t.transferida_em, t.data_prevista) as data,
  t.status,
  coalesce(sum(l.valor) filter (
    where l.id is not null
      and not exists (select 1 from lancamentos_financeiros e where e.estorno_de_lancamento_id = l.id)
  ), 0)                as alocado,
  t.valor - coalesce(sum(l.valor) filter (
    where l.id is not null
      and not exists (select 1 from lancamentos_financeiros e where e.estorno_de_lancamento_id = l.id)
  ), 0)                as sobra
from transferencias_contas t
join contas_bancarias c on c.id = t.conta_destino_id and c.controla_por_carga
left join carteira_alocacoes a on a.transferencia_id = t.id
left join lancamentos_financeiros l on l.id = a.lancamento_id
group by t.id;

comment on view public.vw_cargas_da_carteira is
  'Decisão 344: cada carga (transferência para uma conta-carteira) com o valor, o alocado em baixas vivas e a sobra.';

revoke all on public.vw_cargas_da_carteira from anon;
grant select on public.vw_cargas_da_carteira to authenticated;

-- 6. Baixa na conta-carteira, já ligada à carga ---------------------------------
--
-- Uma transação só: a baixa de sempre (baixar_parcela_pp / baixar_conta_avulsa,
-- com as permissões e as travas delas, como "Esta parcela já está paga.") e a
-- ligação com a carga. A trava diferida do item 4 exige as duas juntas.
-- Só entram verba de PP e avulso (sem folha, recorrência nem benefício), pelo
-- valor em aberto, por PIX, com data de hoje ou passada.

create or replace function public.carteira_baixar(
  p_origem     text,      -- 'pp' (id da parcela) ou 'avulso' (id da conta avulsa)
  p_id         uuid,
  p_pago_em    date,
  p_conta_id   uuid,      -- a conta-carteira
  p_carga_id   uuid,      -- a transferência (carga) de onde sai
  p_tipo_id    uuid,
  p_subtipo_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_conta contas_bancarias%rowtype;
  v_lanc  uuid;
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if v_uid is null then raise exception 'Sessão inválida.'; end if;
  select * into v_conta from contas_bancarias where id = p_conta_id;
  if not found or not v_conta.controla_por_carga then
    raise exception 'Escolha a conta da Carteira Flash.';
  end if;
  if p_pago_em is null or p_pago_em > v_hoje then
    raise exception 'A data do pagamento pelo Flash não pode ser futura.';
  end if;

  if p_origem = 'pp' then
    if not exists (
      select 1 from pedidos_compra_parcelas pa
        join pedidos_compra pc on pc.id = pa.pedido_compra_id
       where pa.id = p_id and pc.verba_producao
    ) then
      raise exception 'Só verba de PP é paga pelo Flash.';
    end if;
    v_lanc := public.baixar_parcela_pp(
      p_id, p_pago_em, p_conta_id, p_tipo_id, p_subtipo_id, 'pix'::forma_pagamento,
      null, null, '[]'::jsonb, 0, null);
  elsif p_origem = 'avulso' then
    if not exists (
      select 1 from contas_avulsas a
       where a.id = p_id and a.folha_id is null and a.recorrente_id is null
         and a.beneficio_fechamento_id is null
    ) then
      raise exception 'Só avulso (sem folha, recorrência ou benefício) é pago pelo Flash.';
    end if;
    v_lanc := public.baixar_conta_avulsa(
      p_id, p_pago_em, p_conta_id, p_tipo_id, p_subtipo_id, 'pix'::forma_pagamento,
      null, null, '[]'::jsonb, 0, null);
  else
    raise exception 'Origem inválida para o Flash: %.', p_origem;
  end if;

  insert into carteira_alocacoes (lancamento_id, tenant_id, transferencia_id, criado_por)
  values (v_lanc, v_conta.tenant_id, p_carga_id, v_uid);

  return v_lanc;
end;
$$;

revoke all on function public.carteira_baixar(text, uuid, date, uuid, uuid, uuid, uuid) from public, anon;
grant execute on function public.carteira_baixar(text, uuid, date, uuid, uuid, uuid, uuid) to authenticated;

-- 7. Carregar no Flash: a carga e as baixas numa transação só --------------------
--
-- p_carga_id nulo: novo PIX. Cria a transferência já transferida
-- (criar_transferencia, com as permissões e travas dela: mesmo CNPJ, contas
-- ativas) na data do PIX. p_carga_id preenchido: paga com a sobra dela.
-- p_titulos: [{ "origem": "pp"|"avulso", "id": uuid, "tipo_id": uuid, "subtipo_id": uuid, "empresa_id": uuid }].
-- Os títulos de uma carga são de uma empresa só. A soma das baixas não passa
-- do valor da carga (item 3). Devolve o id da carga.

create or replace function public.carregar_no_flash(
  p_conta_origem_id uuid,
  p_conta_flash_id  uuid,
  p_data            date,
  p_valor           numeric,
  p_carga_id        uuid,
  p_titulos         jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_carga uuid := p_carga_id;
  v_t     jsonb;
begin
  if p_data is null or p_data > v_hoje then
    raise exception 'A data do PIX não pode ser futura: lance a carga depois que o PIX sair.';
  end if;
  if jsonb_typeof(p_titulos) <> 'array' or jsonb_array_length(p_titulos) = 0 then
    raise exception 'Marque os títulos que esta carga paga.';
  end if;
  if (select count(distinct t->>'empresa_id') from jsonb_array_elements(p_titulos) t) > 1 then
    raise exception 'Os títulos de uma carga precisam ser da mesma empresa.';
  end if;

  if v_carga is null then
    v_carga := public.criar_transferencia(
      jsonb_build_object(
        'conta_origem_id', p_conta_origem_id,
        'conta_destino_id', p_conta_flash_id,
        'valor', p_valor,
        'data_prevista', p_data,
        'descricao', 'Carga Flash'
      ),
      true
    );
  elsif not exists (
    select 1 from transferencias_contas where id = v_carga and conta_destino_id = p_conta_flash_id
  ) then
    raise exception 'A carga escolhida não é desta conta.';
  end if;

  for v_t in select * from jsonb_array_elements(p_titulos) loop
    perform public.carteira_baixar(
      v_t->>'origem', (v_t->>'id')::uuid, p_data, p_conta_flash_id, v_carga,
      nullif(v_t->>'tipo_id', '')::uuid, nullif(v_t->>'subtipo_id', '')::uuid);
  end loop;

  return v_carga;
end;
$$;

revoke all on function public.carregar_no_flash(uuid, uuid, date, numeric, uuid, jsonb) from public, anon;
grant execute on function public.carregar_no_flash(uuid, uuid, date, numeric, uuid, jsonb) to authenticated;
