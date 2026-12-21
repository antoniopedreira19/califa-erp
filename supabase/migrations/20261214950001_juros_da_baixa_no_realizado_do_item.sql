-- Juros e multa da baixa da PP entram no Realizado do item (revisão da regra B
-- da decisão 307, Tiago, 14/12/2026).
--
-- Até aqui o Realizado do item era: PPs − desconto − arredondamento; os juros
-- ficavam fora porque iam para 11 · Despesa com Juros (resultado financeiro).
-- A decisão 309 passou os juros para o centro do próprio título (custo da
-- operação do job). O Realizado acompanha: o item passa a valer o que saiu do
-- banco pela PP. Conta nova:
--
--   PPs (não canceladas) + custo do sócio − verba devolvida
--   − desconto − arredondamento + juros e multa das baixas
--
-- Os juros contados são os lançamentos `juros_baixa` cuja baixa ainda é
-- `pp_baixa` (a mesma leitura de `pago_das_pps`): juros reclassificados como
-- pagamento a maior viram avulsa e saem sozinhos.
--
-- A produção passa a ver os juros no pago da PP (Tiago, 14/12/2026): o código
-- da tela acompanha no mesmo commit.
--
-- O gatilho: o lançamento de juros nasce, some (cancelamento da baixa, em
-- cascata), muda de valor ou de origem (reclassificação) → o item recalcula.
-- A baixa que deixa de ser `pp_baixa` (estorno antigo) também recalcula.
--
-- No fim, recalcula os itens que já têm juros (8 juros em 6 jobs em 14/12).

-- ---------------------------------------------------------------------------
-- 1. O Realizado do item
-- ---------------------------------------------------------------------------
create or replace function public.recalcular_realizado_do_item(p_item_realizado_id uuid)
returns void
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_total       numeric;
  v_qtd         numeric;
  v_unit        numeric;
  v_dm          numeric;
  v_n_pps       integer;
  v_devolvido   numeric;
  v_n_socio     integer;
  v_total_socio numeric;
  v_qtd_socio   numeric;
  v_unit_socio  numeric;
  v_dm_socio    numeric;
  v_ajuste      numeric;
  v_juros       numeric;
begin
  if p_item_realizado_id is null then
    return;
  end if;

  -- Toda PP que existe no item pesa; só o cancelamento tira (11/09/2026).
  select count(*),
         coalesce(sum(valor), 0),
         coalesce(sum(quantidade), 0),
         coalesce(sum(valor_unitario), 0),
         coalesce(sum(dias_meses), 0)
    into v_n_pps, v_total, v_qtd, v_unit, v_dm
    from public.pedidos_compra
   where item_realizado_id = p_item_realizado_id
     and status <> 'cancelada';

  -- Decisão 236: o custo pago pelo sócio (Robotech, nos jobs da Ventura)
  -- entra no realizado ao lado das PPs.
  select count(*),
         coalesce(sum(valor), 0),
         coalesce(sum(quantidade), 0),
         coalesce(sum(valor_unitario), 0),
         coalesce(sum(dias_meses), 0)
    into v_n_socio, v_total_socio, v_qtd_socio, v_unit_socio, v_dm_socio
    from public.jobs_custos_do_socio
   where item_realizado_id = p_item_realizado_id;

  -- Só a prestação APROVADA desconta o saldo (decisão 081): enviada ou
  -- reprovada, ninguém conferiu ainda o que foi gasto.
  select coalesce(sum(pv.valor_devolvido), 0)
    into v_devolvido
    from public.pp_verba_prestacoes pv
    join public.pedidos_compra pp on pp.id = pv.pedido_compra_id
   where pp.item_realizado_id = p_item_realizado_id
     and pp.status <> 'cancelada'
     and pv.status = 'aprovada';

  -- Decisão 307 (regra B): o desconto do fornecedor e o arredondamento das
  -- baixas saem do Realizado (o arredondamento a mais entra).
  select coalesce(sum(l.ajuste_valor), 0)
    into v_ajuste
    from public.lancamentos_financeiros l
    join public.pedidos_compra pp on pp.id = l.pedido_compra_id
   where pp.item_realizado_id = p_item_realizado_id
     and pp.status <> 'cancelada'
     and l.origem = 'pp_baixa'
     and l.ajuste_valor is not null;

  -- Revisão de 14/12/2026 (com a 309): juros e multa da baixa entram.
  select coalesce(sum(j.valor), 0)
    into v_juros
    from public.lancamentos_financeiros j
    join public.lancamentos_financeiros b on b.id = j.juros_de_lancamento_id
    join public.pedidos_compra pp on pp.id = b.pedido_compra_id
   where pp.item_realizado_id = p_item_realizado_id
     and pp.status <> 'cancelada'
     and j.origem = 'juros_baixa'
     and b.origem = 'pp_baixa';

  -- A decomposição (R$ Unit. · QT · D/M) só faz sentido com UM lançamento
  -- no item, PP ou custo do sócio: com dois, somar unitários seria ficção.
  if v_n_pps + v_n_socio <> 1 then
    v_unit := 0;
    v_qtd  := 0;
    v_dm   := 0;
  elsif v_n_socio = 1 then
    v_unit := v_unit_socio;
    v_qtd  := v_qtd_socio;
    v_dm   := v_dm_socio;
  elsif (v_ajuste <> 0 or v_juros <> 0) and v_qtd * v_dm > 0 then
    -- A PP única com ajuste ou juros: o unitário acompanha o total.
    v_unit := (v_total - v_ajuste + v_juros) / (v_qtd * v_dm);
  end if;

  update public.jobs_itens_realizado
     set total_realizado          = round(v_total + v_total_socio - v_devolvido - v_ajuste + v_juros, 2),
         quantidade_realizada     = v_qtd,
         dias_meses_realizado     = v_dm,
         valor_unitario_realizado = round(v_unit, 2)
   where id = p_item_realizado_id;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 2. O "em PPs" das linhas do job (errata): a mesma conta
-- ---------------------------------------------------------------------------
create or replace function public.realizado_em_pps_das_linhas_do_job(p_ids uuid[])
returns table(job_item_orcado_id uuid, em_pps numeric)
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select o.id,
         round(
           coalesce((
             select sum(pc.valor)
               from public.jobs_itens_realizado r
               join public.pedidos_compra pc on pc.item_realizado_id = r.id
              where r.job_item_orcado_id = o.id
                and r.tenant_id = o.tenant_id
                and pc.tenant_id = o.tenant_id
                and pc.status <> 'cancelada'
           ), 0)
           - coalesce((
             select sum(pv.valor_devolvido)
               from public.jobs_itens_realizado r
               join public.pedidos_compra pc on pc.item_realizado_id = r.id
               join public.pp_verba_prestacoes pv on pv.pedido_compra_id = pc.id
              where r.job_item_orcado_id = o.id
                and r.tenant_id = o.tenant_id
                and pc.tenant_id = o.tenant_id
                and pc.status <> 'cancelada'
                and pv.status = 'aprovada'
           ), 0)
           -- Decisão 307: o ajuste das baixas (desconto, arredondamento).
           - coalesce((
             select sum(l.ajuste_valor)
               from public.jobs_itens_realizado r
               join public.pedidos_compra pc on pc.item_realizado_id = r.id
               join public.lancamentos_financeiros l on l.pedido_compra_id = pc.id
              where r.job_item_orcado_id = o.id
                and r.tenant_id = o.tenant_id
                and pc.tenant_id = o.tenant_id
                and pc.status <> 'cancelada'
                and l.origem = 'pp_baixa'
                and l.ajuste_valor is not null
           ), 0)
           -- Revisão de 14/12/2026 (com a 309): juros e multa das baixas.
           + coalesce((
             select sum(j.valor)
               from public.jobs_itens_realizado r
               join public.pedidos_compra pc on pc.item_realizado_id = r.id
               join public.lancamentos_financeiros b on b.pedido_compra_id = pc.id
               join public.lancamentos_financeiros j on j.juros_de_lancamento_id = b.id
              where r.job_item_orcado_id = o.id
                and r.tenant_id = o.tenant_id
                and pc.tenant_id = o.tenant_id
                and pc.status <> 'cancelada'
                and b.origem = 'pp_baixa'
                and j.origem = 'juros_baixa'
           ), 0),
           2)
    from public.jobs_itens_orcado o
   where o.id = any(p_ids)
     and public.is_tenant_member(o.tenant_id);
$function$;

-- ---------------------------------------------------------------------------
-- 3. O gatilho: juros que mudam recalculam o item da PP
-- ---------------------------------------------------------------------------
create or replace function public.lancamento_juros_recalcula_realizado()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_item uuid;
begin
  for v_item in
    select distinct pc.item_realizado_id
      from public.pedidos_compra pc
     where pc.id in (
             case when tg_op in ('UPDATE', 'DELETE') then old.pedido_compra_id end,
             case when tg_op in ('UPDATE', 'INSERT') then new.pedido_compra_id end
           )
       and pc.item_realizado_id is not null
  loop
    perform public.recalcular_realizado_do_item(v_item);
  end loop;
  return null;
end;
$function$;

revoke all on function public.lancamento_juros_recalcula_realizado() from public, anon;

drop trigger if exists trg_lancamento_juros_ins on public.lancamentos_financeiros;
create trigger trg_lancamento_juros_ins
  after insert on public.lancamentos_financeiros
  for each row
  when (new.origem = 'juros_baixa' and new.pedido_compra_id is not null)
  execute function public.lancamento_juros_recalcula_realizado();

drop trigger if exists trg_lancamento_juros_del on public.lancamentos_financeiros;
create trigger trg_lancamento_juros_del
  after delete on public.lancamentos_financeiros
  for each row
  when (old.origem = 'juros_baixa' and old.pedido_compra_id is not null)
  execute function public.lancamento_juros_recalcula_realizado();

-- Juros que mudam de valor, de origem (reclassificação como pagamento a maior
-- e a volta) ou de PP; e a baixa de PP que deixa de ser `pp_baixa` (ou volta),
-- porque os juros dela deixam de contar.
drop trigger if exists trg_lancamento_juros_upd on public.lancamentos_financeiros;
create trigger trg_lancamento_juros_upd
  after update of valor, origem, pedido_compra_id, juros_de_lancamento_id on public.lancamentos_financeiros
  for each row
  when (
    coalesce(new.pedido_compra_id, old.pedido_compra_id) is not null
    and (
      ((old.origem = 'juros_baixa' or new.origem = 'juros_baixa')
        and (old.valor is distinct from new.valor
             or old.origem is distinct from new.origem
             or old.pedido_compra_id is distinct from new.pedido_compra_id
             or old.juros_de_lancamento_id is distinct from new.juros_de_lancamento_id))
      or ((old.origem = 'pp_baixa' or new.origem = 'pp_baixa') and old.origem is distinct from new.origem)
    )
  )
  execute function public.lancamento_juros_recalcula_realizado();

-- ---------------------------------------------------------------------------
-- 4. Os itens que já têm juros
-- ---------------------------------------------------------------------------
do $$
declare
  v_item uuid;
begin
  for v_item in
    select distinct pc.item_realizado_id
      from public.lancamentos_financeiros j
      join public.pedidos_compra pc on pc.id = j.pedido_compra_id
     where j.origem = 'juros_baixa'
       and pc.item_realizado_id is not null
  loop
    perform public.recalcular_realizado_do_item(v_item);
  end loop;
end;
$$;
