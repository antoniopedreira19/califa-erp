-- Decisão 307 (protótipo "Valor pago diferente da PP", v5 aprovada pelo Tiago
-- em 13/12/2026): a diferença entre o que o título vale e o que foi pago mora
-- na BAIXA, nunca no documento. A PP (ou a avulsa) fica com o valor que foi
-- emitido; a baixa diz o que aconteceu.
--
-- Até aqui só havia dois jeitos de pagar diferente do título:
-- - a mais: juros e multa (boleto, 11 · Despesa com Juros) ou o pagamento a
--   maior por erro (decisão 290, valor a recuperar do fornecedor);
-- - a menos: a baixa parcial, que deixa o resto a pagar para sempre.
-- O arredondamento e o desconto do fornecedor não tinham caminho: a PP era
-- editada para o valor pago (PP-01100, PP-01130) ou a linha do banco não
-- conciliava.
--
-- O que entra (tudo aditivo):
-- 1. Três colunas em `lancamentos_financeiros`, só nas baixas de saída de PP e
--    de avulsa:
--    - `ajuste_valor`: o que a baixa quita além do dinheiro, com o sinal.
--      Positivo: o título foi quitado com menos (desconto ou arredondamento a
--      menos). Negativo: o banco pagou até R$ 2,00 a mais (arredondamento a
--      mais) e o lançamento leva o valor do banco.
--    - `diferenca_tipo`: desconto | arredondamento (com ajuste) ou
--      combinado | erro | outro (o motivo da baixa parcial, sem ajuste).
--    - `diferenca_motivo`: o motivo escrito (obrigatório no desconto, no erro
--      e no outro; automático no arredondamento).
-- 2. `_bruto_baixado` soma o ajuste: o título com desconto está quitado.
-- 3. `baixar_titulo_com_diferenca`: a baixa da tela (PP ou avulsa) com o
--    desconto do fornecedor ou o motivo da parcial, numa transação só.
-- 4. `arredondar_baixa_e_conciliar`: a linha do banco que difere do título em
--    até R$ 2,00, para mais ou para menos, concilia num clique.
-- 5. O Realizado do item (regra B, escolha do Tiago em 05/12): a soma das PPs
--    MENOS o ajuste das baixas delas. Os juros continuam fora (11); o que falta
--    pagar continua dentro. Um gatilho em `lancamentos_financeiros` recalcula o
--    item quando o ajuste muda (inserção, troca, cancelamento ou estorno).
-- 6. `pago_das_pps`: o que foi pago por PP (pago, juros, desconto,
--    arredondamento, o que falta) para a tela da PP, a aba de PPs e o painel do
--    item. O motivo só vai para admin e financeiro (a produção não vê o motivo
--    nem o "falta pagar", comentário do Tiago de 05/12).
--
-- O limite do arredondamento (R$ 2,00) mora em `_limite_do_arredondamento()` e
-- em `LIMITE_DO_ARREDONDAMENTO` (lib/financeiro/diferenca-na-baixa.ts).

-- ---------------------------------------------------------------------------
-- 1. As colunas
-- ---------------------------------------------------------------------------
alter table public.lancamentos_financeiros
  add column if not exists ajuste_valor numeric(14, 2),
  add column if not exists diferenca_tipo text,
  add column if not exists diferenca_motivo text;

alter table public.lancamentos_financeiros drop constraint if exists chk_lanc_diferenca_tipo;
alter table public.lancamentos_financeiros
  add constraint chk_lanc_diferenca_tipo
  check (diferenca_tipo is null or diferenca_tipo in ('desconto', 'arredondamento', 'combinado', 'erro', 'outro'));

alter table public.lancamentos_financeiros drop constraint if exists chk_lanc_ajuste_so_com_tipo;
alter table public.lancamentos_financeiros
  add constraint chk_lanc_ajuste_so_com_tipo
  check ((ajuste_valor is not null) = coalesce(diferenca_tipo in ('desconto', 'arredondamento'), false));

alter table public.lancamentos_financeiros drop constraint if exists chk_lanc_desconto;
alter table public.lancamentos_financeiros
  add constraint chk_lanc_desconto
  check (diferenca_tipo is distinct from 'desconto'
         or (ajuste_valor > 0 and length(btrim(coalesce(diferenca_motivo, ''))) >= 5));

alter table public.lancamentos_financeiros drop constraint if exists chk_lanc_arredondamento;
alter table public.lancamentos_financeiros
  add constraint chk_lanc_arredondamento
  check (diferenca_tipo is distinct from 'arredondamento'
         or (abs(ajuste_valor) >= 0.01 and abs(ajuste_valor) <= 2.00));

alter table public.lancamentos_financeiros drop constraint if exists chk_lanc_motivo_da_parcial;
alter table public.lancamentos_financeiros
  add constraint chk_lanc_motivo_da_parcial
  check (diferenca_tipo is null or diferenca_tipo not in ('erro', 'outro')
         or length(btrim(coalesce(diferenca_motivo, ''))) >= 5);

comment on column public.lancamentos_financeiros.ajuste_valor is
  'Decisão 307: o que a baixa quita além do dinheiro, com o sinal. Positivo: título quitado com menos (desconto do fornecedor ou arredondamento a menos). Negativo: o banco pagou até R$ 2,00 a mais (arredondamento a mais; o lançamento leva o valor do banco). Entra no Realizado do item (PP − ajuste).';
comment on column public.lancamentos_financeiros.diferenca_tipo is
  'Decisão 307: por que a baixa difere do título. desconto | arredondamento (com ajuste_valor); combinado | erro | outro (o motivo da baixa parcial, sem ajuste).';
comment on column public.lancamentos_financeiros.diferenca_motivo is
  'Decisão 307: o motivo da diferença. Obrigatório no desconto, no erro e no outro; automático no arredondamento. Só admin e financeiro veem.';

create index if not exists idx_lanc_ajuste_pp
  on public.lancamentos_financeiros (pedido_compra_id)
  where ajuste_valor is not null;

-- ---------------------------------------------------------------------------
-- 2. O título com desconto está quitado
-- ---------------------------------------------------------------------------
create or replace function public._bruto_baixado(p_origem origem_lancamento, p_documento_id uuid)
 returns numeric
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_total numeric;
begin
  -- Decisão 307: o ajuste da baixa (desconto, arredondamento) conta como quitado.
  select coalesce(sum(l.valor + coalesce(r.retido, 0) + coalesce(l.ajuste_valor, 0)), 0)
    into v_total
    from public.lancamentos_financeiros l
    left join lateral (
      select sum(rb.valor) as retido
        from public.baixas_retencoes rb
       where rb.lancamento_id = l.id
    ) r on true
   where l.origem = p_origem
     and (
       (p_origem = 'titulo_baixa' and l.titulo_receber_id = p_documento_id)
       or (p_origem = 'pp_baixa' and l.pedido_compra_parcela_id = p_documento_id)
       or (p_origem = 'avulsa_baixa' and l.conta_avulsa_id = p_documento_id)
     );
  return v_total;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 3. Ajudantes
-- ---------------------------------------------------------------------------

/** Até quanto, para mais ou para menos, a diferença é arredondamento. */
create or replace function public._limite_do_arredondamento()
returns numeric
language sql immutable
set search_path to 'public'
as $$ select 2.00::numeric $$;

/** O que falta quitar do documento da baixa (PP: a parcela; avulsa: a conta). */
create or replace function public._falta_do_documento_da_baixa(p_l public.lancamentos_financeiros)
returns numeric
language plpgsql stable security definer
set search_path to 'public'
as $$
begin
  if p_l.origem = 'pp_baixa' then
    return round((select valor from public.pedidos_compra_parcelas where id = p_l.pedido_compra_parcela_id)
                 - public._bruto_baixado('pp_baixa', p_l.pedido_compra_parcela_id), 2);
  end if;
  return round((select valor from public.contas_avulsas where id = p_l.conta_avulsa_id)
               - public._bruto_baixado('avulsa_baixa', p_l.conta_avulsa_id), 2);
end;
$$;

/** Quita o documento quando o que foi baixado (com o ajuste) cobre o valor. */
create or replace function public._quitar_documento_da_baixa(p_l public.lancamentos_financeiros, p_uid uuid)
returns void
language plpgsql security definer
set search_path to 'public'
as $$
begin
  if public._falta_do_documento_da_baixa(p_l) > 0.004 then
    return;
  end if;
  if p_l.origem = 'pp_baixa' then
    update public.pedidos_compra_parcelas
       set pago_em = p_l.data_movimento, pago_por = p_uid
     where id = p_l.pedido_compra_parcela_id and pago_em is null;
    if not exists (
      select 1 from public.pedidos_compra_parcelas
       where pedido_compra_id = p_l.pedido_compra_id and pago_em is null
    ) then
      update public.pedidos_compra
         set status = 'pago', pago_em = p_l.data_movimento, pago_por = p_uid
       where id = p_l.pedido_compra_id and status = 'aprovada';
    end if;
  else
    update public.contas_avulsas
       set status = 'baixada', pago_em = p_l.data_movimento, pago_por = p_uid,
           conta_bancaria_baixa_id = p_l.conta_bancaria_id
     where id = p_l.conta_avulsa_id and status = 'aprovada';
  end if;
end;
$$;

/**
 * Grava a diferença numa baixa de saída (PP ou avulsa) recém-feita, ainda sem
 * linha do banco.
 * - desconto: quita o que falta do título com o motivo (o ajuste é o que falta);
 * - arredondamento: `p_ajuste` com o sinal, até o limite (positivo: pago a menos,
 *   o ajuste quita o resto; negativo: pago a mais, o lançamento sobe ao valor do
 *   banco e o título já tem de estar quitado);
 * - combinado | erro | outro: só o motivo da baixa parcial (o resto fica a pagar).
 */
create or replace function public._registrar_diferenca_na_baixa(
  p_lancamento_id uuid, p_tipo text, p_motivo text, p_ajuste numeric, p_uid uuid
)
returns void
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_l      public.lancamentos_financeiros%rowtype;
  v_falta  numeric;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_ajuste numeric;
begin
  select * into v_l from public.lancamentos_financeiros where id = p_lancamento_id for update;
  if not found then raise exception 'Baixa não encontrada.'; end if;
  if v_l.origem not in ('pp_baixa', 'avulsa_baixa') or v_l.natureza <> 'saida' then
    raise exception 'A diferença na baixa vale só para o pagamento de PP ou de avulsa.';
  end if;
  if v_l.fatura_cartao_id is not null then
    raise exception 'No cartão, a baixa é sempre do valor inteiro: o item entra inteiro na fatura.';
  end if;
  if v_l.extrato_linha_id is not null then
    raise exception 'A baixa já está conciliada: desfaça a conciliação antes.';
  end if;
  if exists (select 1 from public.lancamentos_financeiros j where j.juros_de_lancamento_id = v_l.id) then
    raise exception 'A baixa com juros e multa não leva desconto nem arredondamento.';
  end if;
  if v_l.diferenca_tipo is not null then
    raise exception 'Esta baixa já tem a diferença registrada.';
  end if;

  v_falta := public._falta_do_documento_da_baixa(v_l);

  if p_tipo = 'desconto' then
    if v_falta <= 0.004 then
      raise exception 'O título já está quitado: não há desconto a registrar.';
    end if;
    if length(coalesce(v_motivo, '')) < 5 then
      raise exception 'Escreva o motivo do desconto.';
    end if;
    update public.lancamentos_financeiros
       set ajuste_valor = v_falta, diferenca_tipo = 'desconto', diferenca_motivo = v_motivo
     where id = v_l.id
    returning * into v_l;
    perform public._quitar_documento_da_baixa(v_l, p_uid);

  elsif p_tipo = 'arredondamento' then
    v_ajuste := round(coalesce(p_ajuste, 0), 2);
    if abs(v_ajuste) < 0.01 or abs(v_ajuste) > public._limite_do_arredondamento() then
      raise exception 'O arredondamento é de até R$ 2,00, para mais ou para menos.';
    end if;
    if v_ajuste > 0 and abs(v_falta - v_ajuste) >= 0.005 then
      raise exception 'O arredondamento não fecha o título: faltam R$ % depois da baixa.',
        translate(to_char(v_falta, 'FM999,999,990.00'), ',.', '.,');
    end if;
    if v_ajuste < 0 and v_falta > 0.004 then
      raise exception 'O banco pagou a mais, mas o título ainda não está quitado pela baixa.';
    end if;
    update public.lancamentos_financeiros
       set valor = case when v_ajuste < 0 then valor - v_ajuste else valor end,
           ajuste_valor = v_ajuste,
           diferenca_tipo = 'arredondamento',
           diferenca_motivo = coalesce(v_motivo,
             'Arredondamento de R$ ' || translate(to_char(abs(v_ajuste), 'FM990.00'), '.', ',')
             || case when v_ajuste > 0 then ' a menos' else ' a mais' end || ' na conciliação.')
     where id = v_l.id
    returning * into v_l;
    perform public._quitar_documento_da_baixa(v_l, p_uid);

  elsif p_tipo in ('combinado', 'erro', 'outro') then
    if v_falta <= 0.004 then
      raise exception 'A baixa cobre o título inteiro: não é parcial.';
    end if;
    if p_tipo <> 'combinado' and length(coalesce(v_motivo, '')) < 5 then
      raise exception 'Escreva o motivo da baixa parcial.';
    end if;
    update public.lancamentos_financeiros
       set diferenca_tipo = p_tipo,
           diferenca_motivo = coalesce(v_motivo, 'Pago em partes, como combinado com o fornecedor.')
     where id = v_l.id;
  else
    raise exception 'Tipo de diferença desconhecido.';
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (
    v_l.tenant_id,
    case when v_l.origem = 'pp_baixa' then 'pedido_compra' else 'conta_avulsa' end,
    coalesce(v_l.pedido_compra_id, v_l.conta_avulsa_id)::text,
    'financeiro.diferenca_na_baixa',
    p_uid,
    jsonb_build_object('lancamento_id', v_l.id, 'tipo', p_tipo,
                       'ajuste', (select ajuste_valor from public.lancamentos_financeiros where id = v_l.id),
                       'falta_antes', v_falta, 'motivo', v_motivo)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. A baixa da tela com a diferença (desconto ou motivo da parcial)
-- ---------------------------------------------------------------------------
create or replace function public.baixar_titulo_com_diferenca(
  p_origem text,
  p_documento_id uuid,
  p_pago_em date,
  p_conta_bancaria_id uuid,
  p_tipo_id uuid,
  p_subtipo_id uuid,
  p_forma_pagamento forma_pagamento,
  p_valor_baixa numeric,
  p_retencoes jsonb,
  p_diferenca_tipo text,
  p_motivo text
)
returns uuid
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_lanc uuid;
  v_uid  uuid;
begin
  if p_diferenca_tipo not in ('desconto', 'combinado', 'erro', 'outro') then
    raise exception 'Tipo de diferença desconhecido.';
  end if;
  if p_forma_pagamento = 'cartao_credito' then
    raise exception 'No cartão, a baixa é sempre do valor inteiro: o item entra inteiro na fatura.';
  end if;
  if p_valor_baixa is null then
    raise exception 'Informe quanto foi pago.';
  end if;

  if p_origem = 'pp' then
    v_lanc := public.baixar_parcela_pp(
      p_documento_id, p_pago_em, p_conta_bancaria_id, p_tipo_id, p_subtipo_id,
      p_forma_pagamento, null, p_valor_baixa, coalesce(p_retencoes, '[]'::jsonb), 0, null
    );
  elsif p_origem = 'avulsa' then
    if (select natureza from public.contas_avulsas where id = p_documento_id) <> 'saida' then
      raise exception 'O desconto e o motivo da parcial valem só para o pagamento.';
    end if;
    v_lanc := public.baixar_conta_avulsa(
      p_documento_id, p_pago_em, p_conta_bancaria_id, p_tipo_id, p_subtipo_id,
      p_forma_pagamento, null, p_valor_baixa, coalesce(p_retencoes, '[]'::jsonb), 0, null
    );
  else
    raise exception 'O desconto e o motivo da parcial valem para PP e avulsa.';
  end if;

  v_uid := public._exige_financeiro_para_baixar(
    (select tenant_id from public.lancamentos_financeiros where id = v_lanc)
  );
  perform public._registrar_diferenca_na_baixa(v_lanc, p_diferenca_tipo, p_motivo, null, v_uid);
  return v_lanc;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. O arredondamento pela linha do banco
-- ---------------------------------------------------------------------------

/** A baixa do título já foi feita pela linha (com o valor do banco, se a menos;
 *  com o que falta, se a mais): grava o arredondamento e concilia a linha. */
create or replace function public.arredondar_baixa_e_conciliar(p_linha_id uuid, p_lancamento_id uuid)
returns jsonb
language plpgsql security definer
set search_path to 'public'
as $$
declare
  v_linha extrato_linhas%rowtype;
  v_uid   uuid;
  v_l     public.lancamentos_financeiros%rowtype;
  v_dif   numeric;
begin
  v_linha := public._linha_pendente(p_linha_id);
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if v_linha.valor >= 0 then
    raise exception 'O arredondamento é de uma linha de saída do banco.';
  end if;

  select * into v_l from public.lancamentos_financeiros where id = p_lancamento_id;
  if not found or v_l.tenant_id <> v_linha.tenant_id or v_l.conta_bancaria_id <> v_linha.conta_bancaria_id then
    raise exception 'A baixa não é desta conta.';
  end if;

  v_dif := round(abs(v_linha.valor) - v_l.valor, 2);
  perform public._registrar_diferenca_na_baixa(v_l.id, 'arredondamento', null, -v_dif, v_uid);
  perform public.conciliar_linha(p_linha_id, array[v_l.id], 'baixa', null, null);

  return jsonb_build_object('ajuste', -v_dif);
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. O Realizado do item: PP − ajuste das baixas (regra B)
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
  -- baixas saem do Realizado (o arredondamento a mais entra). Juros ficam fora.
  select coalesce(sum(l.ajuste_valor), 0)
    into v_ajuste
    from public.lancamentos_financeiros l
    join public.pedidos_compra pp on pp.id = l.pedido_compra_id
   where pp.item_realizado_id = p_item_realizado_id
     and pp.status <> 'cancelada'
     and l.origem = 'pp_baixa'
     and l.ajuste_valor is not null;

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
  elsif v_ajuste <> 0 and v_qtd * v_dm > 0 then
    -- A PP única com ajuste: o unitário acompanha o total.
    v_unit := (v_total - v_ajuste) / (v_qtd * v_dm);
  end if;

  update public.jobs_itens_realizado
     set total_realizado          = round(v_total + v_total_socio - v_devolvido - v_ajuste, 2),
         quantidade_realizada     = v_qtd,
         dias_meses_realizado     = v_dm,
         valor_unitario_realizado = round(v_unit, 2)
   where id = p_item_realizado_id;
end;
$function$;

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
           ), 0),
           2)
    from public.jobs_itens_orcado o
   where o.id = any(p_ids)
     and public.is_tenant_member(o.tenant_id);
$function$;

/** O gatilho: o ajuste de uma baixa de PP mudou, o item da PP se recalcula. */
create or replace function public.lancamento_ajuste_recalcula_realizado()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
declare
  v_pp uuid := coalesce(new.pedido_compra_id, old.pedido_compra_id);
begin
  if v_pp is not null then
    perform public.recalcular_realizado_do_item(
      (select item_realizado_id from public.pedidos_compra where id = v_pp)
    );
  end if;
  return null;
end;
$$;

drop trigger if exists trg_lancamento_ajuste_ins on public.lancamentos_financeiros;
create trigger trg_lancamento_ajuste_ins
  after insert on public.lancamentos_financeiros
  for each row when (new.ajuste_valor is not null and new.pedido_compra_id is not null)
  execute function public.lancamento_ajuste_recalcula_realizado();

drop trigger if exists trg_lancamento_ajuste_upd on public.lancamentos_financeiros;
create trigger trg_lancamento_ajuste_upd
  after update of ajuste_valor, origem on public.lancamentos_financeiros
  for each row when (
    coalesce(new.pedido_compra_id, old.pedido_compra_id) is not null
    and coalesce(new.ajuste_valor, old.ajuste_valor) is not null
    and (old.ajuste_valor is distinct from new.ajuste_valor or old.origem is distinct from new.origem)
  )
  execute function public.lancamento_ajuste_recalcula_realizado();

drop trigger if exists trg_lancamento_ajuste_del on public.lancamentos_financeiros;
create trigger trg_lancamento_ajuste_del
  after delete on public.lancamentos_financeiros
  for each row when (old.ajuste_valor is not null and old.pedido_compra_id is not null)
  execute function public.lancamento_ajuste_recalcula_realizado();

-- ---------------------------------------------------------------------------
-- 7. O que foi pago por PP, para as telas
-- ---------------------------------------------------------------------------
create or replace function public.pago_das_pps(p_pp_ids uuid[])
returns table(
  pedido_compra_id uuid,
  valor numeric,
  principal numeric,
  juros numeric,
  desconto numeric,
  arredondamento numeric,
  baixas integer,
  motivos jsonb
)
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $$
  with pps as (
    select pc.id, pc.tenant_id, pc.valor,
           public.is_tenant_admin(pc.tenant_id) or public.is_tenant_financeiro(pc.tenant_id) as ve_motivo
      from public.pedidos_compra pc
     where pc.id = any(p_pp_ids)
       and pc.tenant_id in (select public.current_tenant_ids())
  ),
  b as (
    select l.*, coalesce((select sum(r.valor) from public.baixas_retencoes r where r.lancamento_id = l.id), 0) as retido
      from public.lancamentos_financeiros l
     where l.pedido_compra_id in (select id from pps)
       and l.origem = 'pp_baixa'
  )
  select p.id,
         p.valor,
         round(coalesce((select sum(b.valor + b.retido) from b where b.pedido_compra_id = p.id), 0), 2),
         round(coalesce((select sum(j.valor) from public.lancamentos_financeiros j
                          where j.origem = 'juros_baixa'
                            and j.juros_de_lancamento_id in (select b.id from b where b.pedido_compra_id = p.id)), 0), 2),
         round(coalesce((select sum(b.ajuste_valor) from b where b.pedido_compra_id = p.id and b.diferenca_tipo = 'desconto'), 0), 2),
         round(coalesce((select sum(b.ajuste_valor) from b where b.pedido_compra_id = p.id and b.diferenca_tipo = 'arredondamento'), 0), 2),
         (select count(*)::int from b where b.pedido_compra_id = p.id),
         case when p.ve_motivo then (
           select coalesce(jsonb_agg(jsonb_build_object(
                    'tipo', b.diferenca_tipo, 'motivo', b.diferenca_motivo,
                    'data', b.data_movimento, 'ajuste', b.ajuste_valor) order by b.data_movimento, b.created_at), '[]'::jsonb)
             from b where b.pedido_compra_id = p.id and b.diferenca_tipo is not null
         ) end
    from pps p;
$$;

revoke all on function public._limite_do_arredondamento() from public, anon;
revoke all on function public._falta_do_documento_da_baixa(public.lancamentos_financeiros) from public, anon, authenticated;
revoke all on function public._quitar_documento_da_baixa(public.lancamentos_financeiros, uuid) from public, anon, authenticated;
revoke all on function public._registrar_diferenca_na_baixa(uuid, text, text, numeric, uuid) from public, anon, authenticated;
revoke all on function public.baixar_titulo_com_diferenca(text, uuid, date, uuid, uuid, uuid, forma_pagamento, numeric, jsonb, text, text) from public, anon;
revoke all on function public.arredondar_baixa_e_conciliar(uuid, uuid) from public, anon;
revoke all on function public.pago_das_pps(uuid[]) from public, anon;
revoke all on function public.lancamento_ajuste_recalcula_realizado() from public, anon, authenticated;
grant execute on function public._limite_do_arredondamento() to authenticated;
grant execute on function public.baixar_titulo_com_diferenca(text, uuid, date, uuid, uuid, uuid, forma_pagamento, numeric, jsonb, text, text) to authenticated;
grant execute on function public.arredondar_baixa_e_conciliar(uuid, uuid) to authenticated;
grant execute on function public.pago_das_pps(uuid[]) to authenticated;
