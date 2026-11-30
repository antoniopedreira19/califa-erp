-- Decisão 290, parte 2 (protótipo aprovado pelo Tiago em 30/11/2026): o
-- pagamento a maior por erro, na conciliação com o banco.
--
-- O problema: quando o banco pagou mais que o título por ERRO (valor digitado
-- errado, pagamento em dobro), a única saída na linha era "Juros e multa", e a
-- diferença virava despesa de juros sem registro de que o fornecedor deve
-- devolver.
--
-- A regra (escolhas do Tiago, 30/11):
-- - O excesso entra como CUSTO OPERACIONAL na DRE, num subtipo novo,
--   "02 · Pagamento a maior", sempre SEM job. Ele nasce como uma conta avulsa
--   de saída já baixada na linha do banco (por isso fica sem job: avulso não
--   tem job, decisão 286).
-- - O mesmo valor fica "a recuperar" do fornecedor: um recebimento avulso em
--   aberto, no mesmo subtipo. Quando o dinheiro volta, a devolução reduz o
--   custo no mês em que volta. Volta por:
--     . devolução: a linha de entrada do banco, pela baixa (parcial ou total)
--       do recebimento avulso, como qualquer título a receber;
--     . abatimento: o fornecedor desconta do pagamento seguinte; a linha de
--       saída leva a baixa cheia do título e a baixa do valor a recuperar.
-- - "Encerrar" o valor a recuperar só fecha o saldo, com motivo, sem lançar
--   despesa nova: o custo já está na DRE desde o pagamento.
-- - Os juros e multa já lançados numa linha conciliada podem ser
--   reclassificados como pagamento a maior, sem desfazer a conciliação.
--
-- O subtipo novo NÃO conta para a regra do subtipo único (decisão 251): o 02
-- continua completando sozinho o centro de custo das PPs com "Geral
-- (provisório)". A marca é a coluna `uso_especifico`; ele aparece para
-- escolha nos formulários como qualquer subtipo (escolha do Tiago).
--
-- A tabela `pagamentos_a_maior` guarda o registro de cada um: a linha do
-- banco, o título pago a mais, a saída, o valor a recuperar, o motivo e o
-- encerramento. Só as funções escrevem nela (SECURITY DEFINER); admin e
-- financeiro leem.
--
-- O `desfazer_conciliacao` passa a desfazer o pagamento a maior da linha (a
-- saída e o valor a recuperar saem; os juros reclassificados voltam a ser
-- juros), e recusa quando o valor a recuperar já teve devolução ou
-- abatimento, ou foi encerrado.

-- ---------------------------------------------------------------------------
-- 1. O subtipo "02 · Pagamento a maior"
-- ---------------------------------------------------------------------------
alter table public.plano_contas_subtipos add column if not exists uso_especifico text;
alter table public.plano_contas_subtipos drop constraint if exists chk_subtipo_uso_especifico;
alter table public.plano_contas_subtipos
  add constraint chk_subtipo_uso_especifico check (uso_especifico is null or uso_especifico in ('pagamento_a_maior'));
create unique index if not exists uniq_subtipo_uso_especifico_por_tenant
  on public.plano_contas_subtipos (tenant_id, uso_especifico) where uso_especifico is not null;
comment on column public.plano_contas_subtipos.uso_especifico is
  'Decisão 290: o subtipo de um uso do sistema ("pagamento_a_maior"). Fica fora da regra do subtipo único (decisão 251) e aparece para escolha como os outros.';

insert into public.plano_contas_subtipos (tenant_id, tipo_id, codigo, nome, uso_especifico)
select t.tenant_id, t.id, '998', 'Pagamento a maior', 'pagamento_a_maior'
  from public.plano_contas_tipos t
 where t.codigo = '02'
   and not exists (
     select 1 from public.plano_contas_subtipos s
      where s.tenant_id = t.tenant_id and s.uso_especifico = 'pagamento_a_maior'
   );

-- ---------------------------------------------------------------------------
-- 2. O registro de cada pagamento a maior
-- ---------------------------------------------------------------------------
create table if not exists public.pagamentos_a_maior (
  id                   uuid primary key default gen_random_uuid(),
  tenant_id            uuid not null references public.tenants(id) on delete restrict,
  empresa_id           uuid not null references public.empresas(id) on delete restrict,
  fornecedor_id        uuid references public.fornecedores(id) on delete set null,
  extrato_linha_id     uuid references public.extrato_linhas(id) on delete set null,
  origem               text not null check (origem in ('pago_a_mais', 'juros_reclassificados')),
  -- O título pago a mais, como a tela mostra ("PP-00830", "AV-00412").
  titulo_ref           text not null,
  titulo_lancamento_id uuid references public.lancamentos_financeiros(id) on delete set null,
  saida_avulsa_id      uuid not null references public.contas_avulsas(id) on delete cascade,
  recuperar_avulsa_id  uuid references public.contas_avulsas(id) on delete set null,
  valor                numeric(14, 2) not null check (valor > 0),
  motivo               text not null check (length(trim(motivo)) >= 5),
  -- Juros reclassificados: como o lançamento era, para o Desfazer devolver.
  juros_antes          jsonb,
  encerrado_em         timestamptz,
  encerrado_por        uuid,
  motivo_encerramento  text,
  criado_por           uuid not null,
  created_at           timestamptz not null default now(),
  constraint chk_pagamento_a_maior_encerramento
    check ((encerrado_em is null) = (motivo_encerramento is null) and (encerrado_em is null) = (encerrado_por is null)),
  constraint chk_pagamento_a_maior_juros
    check ((origem = 'juros_reclassificados') = (juros_antes is not null))
);
comment on table public.pagamentos_a_maior is
  'Decisão 290: o pagamento a maior por erro registrado na conciliação: a saída "02 · Pagamento a maior" e o valor a recuperar do fornecedor. Só as funções escrevem.';

create index if not exists idx_pagamentos_a_maior_tenant on public.pagamentos_a_maior (tenant_id);
create index if not exists idx_pagamentos_a_maior_linha on public.pagamentos_a_maior (extrato_linha_id);
create index if not exists idx_pagamentos_a_maior_saida on public.pagamentos_a_maior (saida_avulsa_id);
create index if not exists idx_pagamentos_a_maior_recuperar on public.pagamentos_a_maior (recuperar_avulsa_id);

alter table public.pagamentos_a_maior enable row level security;
drop policy if exists pagamentos_a_maior_select on public.pagamentos_a_maior;
create policy pagamentos_a_maior_select on public.pagamentos_a_maior
  for select to authenticated
  using (
    tenant_id in (select public.current_tenant_ids())
    and (
      tenant_id in (select public.current_tenant_ids_com_papel('administrador'::app_role))
      or tenant_id in (select public.current_tenant_ids_com_papel('financeiro'::app_role))
    )
  );
revoke all on public.pagamentos_a_maior from public, anon;
grant select on public.pagamentos_a_maior to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Ajudantes
-- ---------------------------------------------------------------------------

/** O tipo e o subtipo "02 · Pagamento a maior" do tenant. */
create or replace function public._plano_do_pagamento_a_maior(p_tenant_id uuid, out tipo_id uuid, out subtipo_id uuid)
language plpgsql stable security definer set search_path to 'public'
as $$
begin
  select s.tipo_id, s.id into tipo_id, subtipo_id
    from public.plano_contas_subtipos s
   where s.tenant_id = p_tenant_id and s.uso_especifico = 'pagamento_a_maior' and s.ativo
   limit 1;
  if subtipo_id is null then
    raise exception 'O plano de contas não tem o subtipo "02 · Pagamento a maior" ativo.';
  end if;
end;
$$;

/** A regional do pagamento a maior: a do lançamento do título; senão a do job
 *  dele (PP); senão a da avulsa; senão o rateio TD da empresa. */
create or replace function public._rateio_do_pagamento_a_maior(p_l public.lancamentos_financeiros)
returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $$
declare
  v_regional uuid;
  v_rateio   jsonb;
begin
  v_regional := p_l.regional_id;
  if v_regional is null and p_l.job_id is not null then
    select j.regional_id into v_regional from public.jobs j where j.id = p_l.job_id;
  end if;
  if v_regional is null and p_l.pedido_compra_id is not null then
    select j.regional_id into v_regional
      from public.pedidos_compra pc join public.jobs j on j.id = pc.job_id
     where pc.id = p_l.pedido_compra_id;
  end if;
  if v_regional is not null then
    return jsonb_build_array(jsonb_build_object('regional_id', v_regional, 'percentual', 100));
  end if;
  if p_l.conta_avulsa_id is not null then
    select jsonb_agg(jsonb_build_object('regional_id', r.regional_id, 'percentual', r.percentual)) into v_rateio
      from public.contas_avulsas_regionais r where r.conta_avulsa_id = p_l.conta_avulsa_id;
    if v_rateio is not null then return v_rateio; end if;
  end if;
  select jsonb_agg(jsonb_build_object('regional_id', r.regional_id, 'percentual', r.percentual)) into v_rateio
    from public.empresas_rateios_regionais r
   where r.empresa_id = p_l.empresa_id
     and r.ano_vigencia = (
       select max(x.ano_vigencia) from public.empresas_rateios_regionais x
        where x.empresa_id = p_l.empresa_id and x.ano_vigencia <= extract(year from p_l.data_movimento)::int
     );
  if v_rateio is null then
    raise exception 'Não foi possível achar a regional do pagamento a maior: o título não tem regional nem job, e a empresa não tem rateio.';
  end if;
  return v_rateio;
end;
$$;

/** A conta avulsa do pagamento a maior (a saída, ou o recebimento a recuperar), aprovada. */
create or replace function public._avulsa_do_pagamento_a_maior(
  p_base public.lancamentos_financeiros, p_natureza natureza_lancamento, p_descricao text, p_valor numeric,
  p_data date, p_tipo_id uuid, p_subtipo_id uuid, p_rateio jsonb, p_uid uuid
)
returns uuid
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_id    uuid;
  v_forma forma_pagamento;
begin
  if p_natureza = 'saida' then
    v_forma := case when p_base.forma_pagamento is null or p_base.forma_pagamento = 'cartao_credito' then 'pix'::forma_pagamento else p_base.forma_pagamento end;
  end if;
  insert into public.contas_avulsas (
    tenant_id, empresa_id, codigo, descricao, valor, natureza, status,
    data_prevista_pagamento, data_pagamento, data_pagamento_primeira,
    fornecedor_id, plano_conta_tipo_id, plano_conta_subtipo_id, forma_pagamento,
    tipo_entrada, criado_por, aprovada_em, aprovada_por
  ) values (
    p_base.tenant_id, p_base.empresa_id, public.gerar_codigo_avulsa(p_base.tenant_id), p_descricao, round(p_valor, 2), p_natureza, 'aprovada',
    p_data, p_data, p_data,
    p_base.fornecedor_id, p_tipo_id, p_subtipo_id, v_forma,
    case when p_natureza = 'entrada' then 'recebimento_avulso' end, p_uid, now(), p_uid
  )
  returning id into v_id;

  insert into public.contas_avulsas_regionais (tenant_id, conta_avulsa_id, regional_id, percentual)
  select p_base.tenant_id, v_id, (r->>'regional_id')::uuid, (r->>'percentual')::numeric
    from jsonb_array_elements(p_rateio) r;

  return v_id;
end;
$$;

/** Como a tela chama o título do lançamento: o código da PP ou da avulsa. */
create or replace function public._ref_do_titulo_pago(p_l public.lancamentos_financeiros)
returns text
language sql stable security definer set search_path to 'public'
as $$
  select coalesce(
    (select pc.codigo from public.pedidos_compra pc where pc.id = p_l.pedido_compra_id),
    (select a.codigo from public.contas_avulsas a where a.id = p_l.conta_avulsa_id),
    left(p_l.descricao, 60)
  );
$$;

-- ---------------------------------------------------------------------------
-- 4. Registrar o pagamento a maior pela linha do banco
-- ---------------------------------------------------------------------------

/** A linha de saída do banco pagou mais que o título (já baixado pela tela,
 *  com os dados do banco): o excesso vira a saída "02 · Pagamento a maior",
 *  baixada na mesma linha, e o valor a recuperar do fornecedor. Concilia a
 *  linha como 'baixa' (o Desfazer cancela as baixas). */
create or replace function public.registrar_pago_a_mais_pela_linha(
  p_linha_id uuid, p_lancamento_ids uuid[], p_motivo text, p_previsao date
)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_linha     extrato_linhas%rowtype;
  v_uid       uuid;
  v_base      lancamentos_financeiros%rowtype;
  v_n         integer;
  v_soma      numeric;
  v_excesso   numeric;
  v_plano     record;
  v_rateio    jsonb;
  v_ref       text;
  v_saida     uuid;
  v_recuperar uuid;
  v_lanc      uuid;
  v_id        uuid;
begin
  v_linha := public._linha_pendente(p_linha_id);
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if v_linha.valor >= 0 then
    raise exception 'O pagamento a maior é de uma linha de saída do banco.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Escreva o que aconteceu no pagamento.';
  end if;
  if p_previsao is null then
    raise exception 'Informe a previsão da devolução.';
  end if;
  if coalesce(cardinality(p_lancamento_ids), 0) = 0 then
    raise exception 'Escolha o título que esta linha do banco pagou.';
  end if;

  select count(*)::int into v_n
    from public.lancamentos_financeiros
   where id = any (p_lancamento_ids)
     and tenant_id = v_linha.tenant_id
     and conta_bancaria_id = v_linha.conta_bancaria_id
     and extrato_linha_id is null;
  if v_n <> cardinality(p_lancamento_ids) then
    raise exception 'Algum lançamento não é desta conta ou já está conciliado com outra linha.';
  end if;
  select coalesce(sum(case when natureza = 'entrada' then valor else -valor end), 0) into v_soma
    from public.lancamentos_financeiros
   where id = any (p_lancamento_ids)
      or (origem = 'juros_baixa' and juros_de_lancamento_id = any (p_lancamento_ids));
  v_excesso := round(v_soma - v_linha.valor, 2);
  if v_excesso <= 0.004 then
    raise exception 'O banco não pagou a mais que o título nesta linha.';
  end if;

  select * into v_base from public.lancamentos_financeiros where id = p_lancamento_ids[1];
  select * into v_plano from public._plano_do_pagamento_a_maior(v_linha.tenant_id);
  v_ref := public._ref_do_titulo_pago(v_base);
  v_rateio := public._rateio_do_pagamento_a_maior(v_base);

  v_saida := public._avulsa_do_pagamento_a_maior(v_base, 'saida', 'Pagamento a maior · ' || v_ref, v_excesso,
                                                v_linha.data, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);
  v_lanc := public.baixar_conta_avulsa(v_saida, v_linha.data, v_linha.conta_bancaria_id, v_plano.tipo_id, v_plano.subtipo_id,
                                       (select forma_pagamento from public.contas_avulsas where id = v_saida));
  v_recuperar := public._avulsa_do_pagamento_a_maior(v_base, 'entrada', 'A recuperar · pagamento a maior na ' || v_ref, v_excesso,
                                                    p_previsao, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);

  insert into public.pagamentos_a_maior (
    tenant_id, empresa_id, fornecedor_id, extrato_linha_id, origem, titulo_ref, titulo_lancamento_id,
    saida_avulsa_id, recuperar_avulsa_id, valor, motivo, criado_por
  ) values (
    v_linha.tenant_id, v_base.empresa_id, v_base.fornecedor_id, v_linha.id, 'pago_a_mais', v_ref, v_base.id,
    v_saida, v_recuperar, v_excesso, trim(p_motivo), v_uid
  )
  returning id into v_id;

  perform public.conciliar_linha(p_linha_id, p_lancamento_ids || v_lanc, 'baixa', null, null);

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_linha.tenant_id, 'pagamento_a_maior', v_id::text, 'conciliacao.pagamento_a_maior_registrado', v_uid,
          jsonb_build_object('extrato_linha_id', v_linha.id, 'titulo', v_ref, 'valor', v_excesso, 'motivo', trim(p_motivo),
                             'saida_avulsa_id', v_saida, 'recuperar_avulsa_id', v_recuperar, 'previsao', p_previsao));

  return jsonb_build_object('id', v_id, 'valor', v_excesso, 'titulo', v_ref,
                            'codigo', (select codigo from public.contas_avulsas where id = v_recuperar));
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Abater do valor a recuperar no pagamento seguinte
-- ---------------------------------------------------------------------------

/** A linha de saída pagou menos que o título porque o fornecedor descontou o
 *  que tinha recebido a mais: o título já foi baixado pela tela pelo valor
 *  cheio; aqui os valores a recuperar são baixados pela diferença, na mesma
 *  linha, e a linha é conciliada. */
create or replace function public.abater_pago_a_mais_pela_linha(
  p_linha_id uuid, p_lancamento_ids uuid[], p_recuperar_ids uuid[]
)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_linha  extrato_linhas%rowtype;
  v_uid    uuid;
  v_soma   numeric;
  v_resta  numeric;
  v_usa    numeric;
  v_saldo  numeric;
  v_ids    uuid[] := '{}';
  v_ar     contas_avulsas%rowtype;
  v_id     uuid;
begin
  v_linha := public._linha_pendente(p_linha_id);
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if v_linha.valor >= 0 then
    raise exception 'O abatimento é numa linha de saída do banco.';
  end if;
  if coalesce(cardinality(p_lancamento_ids), 0) = 0 or coalesce(cardinality(p_recuperar_ids), 0) = 0 then
    raise exception 'Escolha o título pago e o valor a recuperar.';
  end if;
  select coalesce(sum(case when natureza = 'entrada' then valor else -valor end), 0) into v_soma
    from public.lancamentos_financeiros
   where (id = any (p_lancamento_ids) or (origem = 'juros_baixa' and juros_de_lancamento_id = any (p_lancamento_ids)))
     and tenant_id = v_linha.tenant_id and conta_bancaria_id = v_linha.conta_bancaria_id and extrato_linha_id is null;
  v_resta := round(v_linha.valor - v_soma, 2);
  if v_resta <= 0.004 then
    raise exception 'O banco não pagou menos que o título: não há o que abater.';
  end if;

  foreach v_id in array p_recuperar_ids loop
    exit when v_resta <= 0.004;
    select a.* into v_ar
      from public.contas_avulsas a
      join public.pagamentos_a_maior p on p.recuperar_avulsa_id = a.id and p.encerrado_em is null
     where a.id = v_id and a.tenant_id = v_linha.tenant_id and a.status = 'aprovada'
       for update of a;
    if not found then
      raise exception 'O valor a recuperar escolhido não está mais em aberto: recarregue a página.';
    end if;
    v_saldo := round(v_ar.valor - public._bruto_baixado('avulsa_baixa', v_ar.id), 2);
    v_usa := least(v_saldo, v_resta);
    if v_usa <= 0.004 then continue; end if;
    v_ids := v_ids || public.baixar_conta_avulsa(v_ar.id, v_linha.data, v_linha.conta_bancaria_id,
                                                 v_ar.plano_conta_tipo_id, v_ar.plano_conta_subtipo_id, null, null, v_usa);
    v_resta := round(v_resta - v_usa, 2);
  end loop;
  if v_resta > 0.004 then
    raise exception 'O valor a recuperar do fornecedor não cobre a diferença de %.', public._moeda_br(v_resta);
  end if;

  perform public.conciliar_linha(p_linha_id, p_lancamento_ids || v_ids, 'baixa', null, null);

  perform public._auditar_extrato(v_linha, 'conciliacao.pagamento_a_maior_abatido', v_uid,
    jsonb_build_object('recuperar_avulsa_ids', to_jsonb(p_recuperar_ids), 'lancamentos', to_jsonb(v_ids),
                       'abatido', round(v_linha.valor - v_soma, 2)));
  return jsonb_build_object('abatido', round(v_linha.valor - v_soma, 2));
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Os juros e multa já lançados eram pagamento a maior
-- ---------------------------------------------------------------------------
create or replace function public.reclassificar_juros_como_pago_a_mais(p_linha_id uuid, p_motivo text, p_previsao date)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_linha     extrato_linhas%rowtype;
  v_uid       uuid;
  v_juros     lancamentos_financeiros%rowtype;
  v_base      lancamentos_financeiros%rowtype;
  v_plano     record;
  v_rateio    jsonb;
  v_ref       text;
  v_saida     uuid;
  v_recuperar uuid;
  v_id        uuid;
begin
  select * into v_linha from public.extrato_linhas where id = p_linha_id for update;
  if not found then raise exception 'Linha do extrato não encontrada.'; end if;
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Escreva o que aconteceu no pagamento.';
  end if;
  if p_previsao is null then
    raise exception 'Informe a previsão da devolução.';
  end if;

  select * into v_juros from public.lancamentos_financeiros
   where extrato_linha_id = v_linha.id and origem = 'juros_baixa'
   order by valor desc limit 1 for update;
  if not found then
    raise exception 'Esta linha não tem juros e multa lançados.';
  end if;
  perform public._exige_periodo_aberto(v_juros.conta_bancaria_id, v_juros.data_movimento);
  select * into v_base from public.lancamentos_financeiros where id = v_juros.juros_de_lancamento_id;

  select * into v_plano from public._plano_do_pagamento_a_maior(v_linha.tenant_id);
  v_ref := public._ref_do_titulo_pago(v_base);
  v_rateio := public._rateio_do_pagamento_a_maior(v_base);

  v_saida := public._avulsa_do_pagamento_a_maior(v_base, 'saida', 'Pagamento a maior · ' || v_ref, v_juros.valor,
                                                v_juros.data_movimento, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);
  update public.contas_avulsas
     set status = 'baixada', pago_em = v_juros.data_movimento, pago_por = v_uid,
         conta_bancaria_baixa_id = v_juros.conta_bancaria_id
   where id = v_saida;
  -- O lançamento dos juros passa a ser a baixa da saída: o mesmo dinheiro, na mesma linha.
  update public.lancamentos_financeiros
     set origem = 'avulsa_baixa', conta_avulsa_id = v_saida, juros_de_lancamento_id = null,
         pedido_compra_id = null, pedido_compra_parcela_id = null, job_id = null,
         plano_conta_tipo_id = v_plano.tipo_id, plano_conta_subtipo_id = v_plano.subtipo_id,
         descricao = 'Avulsa · Pagamento a maior · ' || v_ref
   where id = v_juros.id;

  v_recuperar := public._avulsa_do_pagamento_a_maior(v_base, 'entrada', 'A recuperar · pagamento a maior na ' || v_ref, v_juros.valor,
                                                    p_previsao, v_plano.tipo_id, v_plano.subtipo_id, v_rateio, v_uid);

  insert into public.pagamentos_a_maior (
    tenant_id, empresa_id, fornecedor_id, extrato_linha_id, origem, titulo_ref, titulo_lancamento_id,
    saida_avulsa_id, recuperar_avulsa_id, valor, motivo, juros_antes, criado_por
  ) values (
    v_linha.tenant_id, v_base.empresa_id, v_base.fornecedor_id, v_linha.id, 'juros_reclassificados', v_ref, v_base.id,
    v_saida, v_recuperar, v_juros.valor, trim(p_motivo),
    jsonb_build_object('lancamento_id', v_juros.id, 'juros_de_lancamento_id', v_juros.juros_de_lancamento_id,
                       'pedido_compra_id', v_juros.pedido_compra_id, 'pedido_compra_parcela_id', v_juros.pedido_compra_parcela_id,
                       'conta_avulsa_id', v_juros.conta_avulsa_id, 'job_id', v_juros.job_id,
                       'plano_conta_tipo_id', v_juros.plano_conta_tipo_id, 'plano_conta_subtipo_id', v_juros.plano_conta_subtipo_id,
                       'descricao', v_juros.descricao),
    v_uid
  )
  returning id into v_id;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_linha.tenant_id, 'pagamento_a_maior', v_id::text, 'conciliacao.juros_reclassificados', v_uid,
          jsonb_build_object('extrato_linha_id', v_linha.id, 'titulo', v_ref, 'valor', v_juros.valor, 'motivo', trim(p_motivo),
                             'lancamento_id', v_juros.id, 'recuperar_avulsa_id', v_recuperar, 'previsao', p_previsao));

  return jsonb_build_object('id', v_id, 'valor', v_juros.valor, 'titulo', v_ref,
                            'codigo', (select codigo from public.contas_avulsas where id = v_recuperar));
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Encerrar o valor a recuperar (sem despesa nova)
-- ---------------------------------------------------------------------------
create or replace function public.encerrar_valor_a_recuperar(p_recuperar_avulsa_id uuid, p_motivo text)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_pm       pagamentos_a_maior%rowtype;
  v_ar       contas_avulsas%rowtype;
  v_uid      uuid;
  v_recebido numeric;
  v_ultima   record;
begin
  select * into v_pm from public.pagamentos_a_maior where recuperar_avulsa_id = p_recuperar_avulsa_id for update;
  if not found then raise exception 'Valor a recuperar não encontrado.'; end if;
  v_uid := public._exige_financeiro_conciliacao(v_pm.tenant_id);
  if v_pm.encerrado_em is not null then
    raise exception 'Este valor a recuperar já foi encerrado.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Escreva por que o valor não vai voltar.';
  end if;

  select * into v_ar from public.contas_avulsas where id = p_recuperar_avulsa_id for update;
  v_recebido := public._bruto_baixado('avulsa_baixa', v_ar.id);

  update public.pagamentos_a_maior
     set encerrado_em = now(), encerrado_por = v_uid, motivo_encerramento = trim(p_motivo),
         recuperar_avulsa_id = case when v_recebido > 0.004 then recuperar_avulsa_id end
   where id = v_pm.id;

  if v_recebido > 0.004 then
    -- Voltou uma parte: o título fica com o que voltou, quitado.
    select l.data_movimento, l.conta_bancaria_id into v_ultima
      from public.lancamentos_financeiros l
     where l.conta_avulsa_id = v_ar.id and l.origem = 'avulsa_baixa'
     order by l.data_movimento desc, l.created_at desc limit 1;
    update public.contas_avulsas
       set valor = round(v_recebido, 2), status = 'baixada', pago_em = v_ultima.data_movimento, pago_por = v_uid,
           conta_bancaria_baixa_id = v_ultima.conta_bancaria_id
     where id = v_ar.id;
  else
    -- Nada voltou: o título a recuperar sai.
    delete from public.contas_avulsas_regionais where conta_avulsa_id = v_ar.id;
    delete from public.contas_avulsas where id = v_ar.id;
  end if;

  insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
  values (v_pm.tenant_id, 'pagamento_a_maior', v_pm.id::text, 'conciliacao.valor_a_recuperar_encerrado', v_uid,
          jsonb_build_object('recuperar_avulsa_id', v_ar.id, 'codigo', v_ar.codigo, 'valor', v_pm.valor,
                             'recebido', round(v_recebido, 2), 'encerrado', round(v_ar.valor - v_recebido, 2), 'motivo', trim(p_motivo)));

  return jsonb_build_object('recebido', round(v_recebido, 2), 'encerrado', round(v_ar.valor - v_recebido, 2));
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Desfazer a conciliação: o pagamento a maior da linha sai junto
-- ---------------------------------------------------------------------------
/** Chamado pelo desfazer_conciliacao, linha a linha, antes de cancelar as baixas. */
create or replace function public._desfazer_pagamento_a_maior_da_linha(p_linha_id uuid)
returns void
language plpgsql security definer set search_path to 'public'
as $$
declare
  v_pm    pagamentos_a_maior%rowtype;
  v_lanc  uuid;
  v_j     jsonb;
begin
  for v_pm in select * from public.pagamentos_a_maior where extrato_linha_id = p_linha_id for update loop
    if v_pm.encerrado_em is not null then
      raise exception 'O valor a recuperar desta linha já foi encerrado: a conciliação não se desfaz.';
    end if;
    if v_pm.recuperar_avulsa_id is not null and public._bruto_baixado('avulsa_baixa', v_pm.recuperar_avulsa_id) > 0.004 then
      raise exception 'O valor a recuperar % já teve devolução ou abatimento: desfaça aquela linha antes.',
        (select codigo from public.contas_avulsas where id = v_pm.recuperar_avulsa_id);
    end if;

    if v_pm.origem = 'juros_reclassificados' then
      -- O lançamento volta a ser os juros e multa da baixa, como era.
      v_j := v_pm.juros_antes;
      update public.lancamentos_financeiros
         set origem = 'juros_baixa', conta_avulsa_id = (v_j->>'conta_avulsa_id')::uuid,
             juros_de_lancamento_id = (v_j->>'juros_de_lancamento_id')::uuid,
             pedido_compra_id = (v_j->>'pedido_compra_id')::uuid, pedido_compra_parcela_id = (v_j->>'pedido_compra_parcela_id')::uuid,
             job_id = (v_j->>'job_id')::uuid,
             plano_conta_tipo_id = (v_j->>'plano_conta_tipo_id')::uuid, plano_conta_subtipo_id = (v_j->>'plano_conta_subtipo_id')::uuid,
             descricao = v_j->>'descricao'
       where id = (v_j->>'lancamento_id')::uuid;
    else
      for v_lanc in select l.id from public.lancamentos_financeiros l where l.conta_avulsa_id = v_pm.saida_avulsa_id loop
        perform public._apagar_lancamento_de_baixa(v_lanc);
      end loop;
    end if;

    delete from public.pagamentos_a_maior where id = v_pm.id;
    if v_pm.recuperar_avulsa_id is not null then
      delete from public.contas_avulsas_regionais where conta_avulsa_id = v_pm.recuperar_avulsa_id;
      delete from public.contas_avulsas where id = v_pm.recuperar_avulsa_id;
    end if;
    delete from public.contas_avulsas_regionais where conta_avulsa_id = v_pm.saida_avulsa_id;
    delete from public.contas_avulsas where id = v_pm.saida_avulsa_id;
  end loop;
end;
$$;

create or replace function public.desfazer_conciliacao(p_linha_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_uid       uuid;
  v_linha     extrato_linhas%rowtype;
  r_linha     extrato_linhas%rowtype;
  r_l         lancamentos_financeiros%rowtype;
  d           jsonb;
  v_cancelar  jsonb := '[]'::jsonb;
  v_item      jsonb;
  v_linhas    uuid[] := '{}';
  v_cor       baixa_correcoes%rowtype;
  v_ret       numeric;
  v_tr        transferencias_contas%rowtype;
  v_perna     record;
begin
  select * into v_linha from public.extrato_linhas where id = p_linha_id for update;
  if not found then raise exception 'Linha do extrato não encontrada.'; end if;
  v_uid := public._exige_financeiro_conciliacao(v_linha.tenant_id);

  perform public._exige_periodo_aberto(l.conta_bancaria_id, l.data)
     from public.extrato_linhas l
    where l.id = v_linha.id or (v_linha.grupo is not null and l.grupo = v_linha.grupo);
  perform public._exige_periodo_aberto(f.conta_bancaria_id, f.data_movimento)
     from public.lancamentos_financeiros f
     join public.extrato_linhas l on l.id = f.extrato_linha_id
    where l.id = v_linha.id or (v_linha.grupo is not null and l.grupo = v_linha.grupo);

  for r_linha in
    select * from public.extrato_linhas
     where id = v_linha.id or (v_linha.grupo is not null and grupo = v_linha.grupo)
     order by ordem
     for update
  loop
    v_linhas := v_linhas || r_linha.id;

    if r_linha.ignorada_em is not null then
      update public.extrato_linhas
         set ignorada_em = null, ignorada_por = null, motivo_ignorada = null, sem_auto = true
       where id = r_linha.id;
      continue;
    end if;

    -- Decisão 290: o pagamento a maior registrado nesta linha sai antes (a
    -- saída e o valor a recuperar; os juros reclassificados voltam a ser juros).
    perform public._desfazer_pagamento_a_maior_da_linha(r_linha.id);

    -- A linha mista (decisão 281): solta os dois lados, devolve as datas e
    -- apaga os pares baixa × planilha que ela criou. Nada a cancelar.
    if r_linha.conciliada_como = 'misto' then
      delete from public.historico_movimento_baixas b
       using jsonb_array_elements(coalesce(r_linha.desfazer->'pares', '[]'::jsonb)) x
       where b.historico_movimento_id = (x->>'historico_movimento_id')::uuid
         and b.lancamento_id = (x->>'lancamento_id')::uuid;
      update public.historico_movimentos set extrato_linha_id = null where extrato_linha_id = r_linha.id;
      update public.lancamentos_financeiros set extrato_linha_id = null where extrato_linha_id = r_linha.id;
      for d in select value from jsonb_array_elements(coalesce(r_linha.desfazer->'datas', '[]'::jsonb)) loop
        if exists (select 1 from public.lancamentos_financeiros where id = (d->>'id')::uuid) then
          perform public._mudar_data_do_lancamento((d->>'id')::uuid, (d->>'de')::date);
        end if;
      end loop;
      update public.extrato_linhas
         set conciliada_como = null, conciliada_em = null, conciliada_por = null, desfazer = null,
             grupo = null, resolvida_sozinha = null, sem_auto = true
       where id = r_linha.id;
      continue;
    end if;

    -- A linha do histórico (A6): solta a cauda; nada a cancelar.
    if r_linha.conciliada_como = 'historico' then
      update public.historico_movimentos set extrato_linha_id = null where extrato_linha_id = r_linha.id;
      update public.extrato_linhas
         set conciliada_como = null, conciliada_em = null, conciliada_por = null, desfazer = null,
             grupo = null, resolvida_sozinha = null, sem_auto = true
       where id = r_linha.id;
      continue;
    end if;

    if not exists (select 1 from public.lancamentos_financeiros where extrato_linha_id = r_linha.id) then
      continue;
    end if;

    if r_linha.conciliada_como in ('baixa', 'avulso') then
      for r_l in
        select * from public.lancamentos_financeiros
         where extrato_linha_id = r_linha.id and origem <> 'juros_baixa'
      loop
        v_item := public._cancelamento_da_baixa(r_l);
        if v_item is not null and not v_cancelar @> jsonb_build_array(v_item) then
          v_cancelar := v_cancelar || jsonb_build_array(v_item);
        end if;
      end loop;
      update public.extrato_linhas set sem_auto = true where id = r_linha.id;
    elsif r_linha.conciliada_como in ('regra', 'par') then
      if r_linha.conciliada_como = 'regra' and r_linha.desfazer ? 'regra_id' then
        update public.extrato_regras set usos = greatest(usos - 1, 0) where id = (r_linha.desfazer->>'regra_id')::uuid;
      end if;
      if r_linha.conciliada_como = 'regra' and r_linha.desfazer ? 'transferencia_id' then
        -- A regra de transferência: as duas pernas e a transferência saem.
        select * into v_tr from public.transferencias_contas
         where id = (r_linha.desfazer->>'transferencia_id')::uuid for update;
        if found then
          perform public._exige_periodo_aberto(f.conta_bancaria_id, f.data_movimento)
             from public.lancamentos_financeiros f where f.transferencia_id = v_tr.id;
          for v_perna in
            select l.id from public.lancamentos_financeiros l where l.transferencia_id = v_tr.id for update
          loop
            perform public._apagar_lancamento_de_baixa(v_perna.id);
          end loop;
          delete from public.transferencias_contas where id = v_tr.id;
          insert into public.audit_events (tenant_id, entidade_tipo, entidade_id, acao, actor_user_id, metadata)
          values (v_tr.tenant_id, 'transferencia_contas', v_tr.id::text, 'transferencia.excluida', v_uid,
                  jsonb_build_object('codigo', v_tr.codigo, 'valor', v_tr.valor, 'data_prevista', v_tr.data_prevista,
                                     'conta_origem_id', v_tr.conta_origem_id, 'conta_destino_id', v_tr.conta_destino_id,
                                     'motivo', 'Conciliação pela regra desfeita', 'extrato_linha_id', r_linha.id));
        end if;
      end if;
      delete from public.lancamentos_financeiros
       where extrato_linha_id = r_linha.id and origem in ('manual', 'devolucao_bancaria');
    elsif r_linha.conciliada_como = 'correcao' then
      select * into v_cor from public.baixa_correcoes where id = (r_linha.desfazer->>'correcao_id')::uuid for update;
      if not found then raise exception 'A correção desta linha não foi achada.'; end if;
      perform public.cancelar_baixa_lancamento(v_cor.lancamento_id, 'Correção pela conciliação com o banco desfeita');
      select coalesce(sum((x->>'valor')::numeric), 0) into v_ret from jsonb_array_elements(v_cor.de->'retencoes') x;
      perform public._refazer_baixa(
        v_cor.documento_origem, v_cor.documento_id, (v_cor.de->>'data')::date, r_linha.conta_bancaria_id,
        (v_cor.de->>'tipo_id')::uuid, (v_cor.de->>'subtipo_id')::uuid, (v_cor.de->>'forma')::forma_pagamento,
        (v_cor.de->>'principal')::numeric + v_ret, v_cor.de->'retencoes', (v_cor.de->>'juros')::numeric);
      update public.baixa_correcoes set desfeita_em = now(), desfeita_por = v_uid where id = v_cor.id;
    else
      update public.lancamentos_financeiros set extrato_linha_id = null where extrato_linha_id = r_linha.id;
      for d in select value from jsonb_array_elements(coalesce(r_linha.desfazer->'datas', '[]'::jsonb)) loop
        if exists (select 1 from public.lancamentos_financeiros where id = (d->>'id')::uuid) then
          perform public._mudar_data_do_lancamento((d->>'id')::uuid, (d->>'de')::date);
        end if;
      end loop;
    end if;

    if r_linha.conciliada_como is distinct from 'baixa' and r_linha.conciliada_como is distinct from 'avulso' then
      update public.extrato_linhas
         set conciliada_como = null, conciliada_em = null, conciliada_por = null, desfazer = null,
             grupo = null, resolvida_sozinha = null, sem_auto = true
       where id = r_linha.id;
    end if;
  end loop;

  perform public._auditar_extrato(v_linha, 'extrato.conciliacao_desfeita', v_uid,
    jsonb_build_object('linhas', to_jsonb(v_linhas), 'como', v_linha.conciliada_como,
                       'ignorada', v_linha.ignorada_em is not null, 'cancelar', v_cancelar));
  return jsonb_build_object('linhas', to_jsonb(v_linhas), 'cancelar', v_cancelar);
end;
$function$;

-- ---------------------------------------------------------------------------
-- 9. Permissões: as funções públicas para quem entra; as internas, para ninguém
-- ---------------------------------------------------------------------------
revoke all on function public._plano_do_pagamento_a_maior(uuid) from public, anon, authenticated;
revoke all on function public._rateio_do_pagamento_a_maior(public.lancamentos_financeiros) from public, anon, authenticated;
revoke all on function public._avulsa_do_pagamento_a_maior(public.lancamentos_financeiros, natureza_lancamento, text, numeric, date, uuid, uuid, jsonb, uuid) from public, anon, authenticated;
revoke all on function public._ref_do_titulo_pago(public.lancamentos_financeiros) from public, anon, authenticated;
revoke all on function public._desfazer_pagamento_a_maior_da_linha(uuid) from public, anon, authenticated;

revoke all on function public.registrar_pago_a_mais_pela_linha(uuid, uuid[], text, date) from public, anon;
revoke all on function public.abater_pago_a_mais_pela_linha(uuid, uuid[], uuid[]) from public, anon;
revoke all on function public.reclassificar_juros_como_pago_a_mais(uuid, text, date) from public, anon;
revoke all on function public.encerrar_valor_a_recuperar(uuid, text) from public, anon;
grant execute on function public.registrar_pago_a_mais_pela_linha(uuid, uuid[], text, date) to authenticated;
grant execute on function public.abater_pago_a_mais_pela_linha(uuid, uuid[], uuid[]) to authenticated;
grant execute on function public.reclassificar_juros_como_pago_a_mais(uuid, text, date) to authenticated;
grant execute on function public.encerrar_valor_a_recuperar(uuid, text) to authenticated;
