-- =====================================================================
-- Compra no cartão: o parcelamento volta a funcionar e só se paga pela
-- fatura — 20/12/2026 (decisão 285, revisão)
-- =====================================================================
--
-- 1. `parcelar_compra_cartao` estava quebrada desde 20/09/2026.
--    Ela ancorava as parcelas 2..N na fatura da cabeça, mas desde a
--    20260920100001 (decisão 093, "intenção não é vínculo") a avulsa nasce SEM
--    fatura: a compra só entra numa fatura quando recebe a baixa no cartão.
--    Toda compra em 2x ou mais caía em "A compra ainda não entrou numa fatura.
--    Avise o suporte." A produção nunca teve avulso no cartão, por isso ninguém
--    viu; apareceu no teste do Sandbox de 12/12.
--    Agora: a parcela n tem a `data_compra` da cabeça mais (n-1) meses (como o
--    `lib/types.ts` já descrevia) e a data prevista é o vencimento da cabeça
--    mais (n-1) meses, no dia de vencimento do cartão. Cada parcela continua
--    sendo uma avulsa, que entra na fatura do mês dela na baixa no cartão.
--
-- 2. `baixar_conta_avulsa`: o lançamento avulso com cartão previsto só se paga
--    pela fatura (Tiago, 20/12/2026: "ele precisa sim entrar na fatura para que
--    seja pago na fatura do cartão, sem poder pagar um lançamento de maneira à
--    parte"). A baixa no cartão, que o leva à fatura, continua como está. A
--    baixa por conta bancária (a da Conciliação, ligando a linha do banco, ou a
--    escolhida no diálogo de baixa) passa a ser recusada. Para pagar de outro
--    jeito, troca-se antes a forma de pagamento no próprio lançamento.
--    Por ora só o lançamento avulso; PP e desembolso com cartão previsto
--    seguem como estavam.
--    A função é a do banco em 20/12/2026 (a versão viva), mais a trava.
--
-- Nenhum dado muda: em 20/12/2026 não há, em nenhum tenant, avulso com cartão
-- previsto pago por banco nem compra parcelada.

set local lock_timeout = '5s';

-- ---------------------------------------------------------------------
-- 1. O parcelamento
-- ---------------------------------------------------------------------
create or replace function public.parcelar_compra_cartao(p_cabeca_id uuid, p_parcelas smallint)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_cabeca   contas_avulsas%rowtype;
  v_cartao   cartoes_credito%rowtype;
  v_total    numeric;
  v_base     numeric;
  v_resto    numeric;
  v_venc1    date;
  v_mes      date;
  v_prevista date;
  v_compra   date;
  v_criadas  integer := 0;
  n          smallint;
begin
  if p_parcelas is null or p_parcelas < 2 then
    raise exception 'Parcelamento começa em 2 vezes.';
  end if;
  if p_parcelas > 36 then
    raise exception 'No máximo 36 parcelas.';
  end if;

  select * into v_cabeca from contas_avulsas where id = p_cabeca_id for update;
  if not found then raise exception 'Compra não encontrada.'; end if;

  if not is_tenant_member(v_cabeca.tenant_id) then
    raise exception 'Sem permissão nesta compra.';
  end if;

  if v_cabeca.forma_pagamento is distinct from 'cartao_credito' or v_cabeca.cartao_credito_id is null then
    raise exception 'Só compra no cartão se parcela por aqui.';
  end if;
  if v_cabeca.parcela_total <> 1 or v_cabeca.parcela_de_avulsa_id is not null then
    raise exception 'Esta compra já está parcelada.';
  end if;
  if v_cabeca.estorno_de_avulsa_id is not null then
    raise exception 'Estorno não se parcela.';
  end if;
  if v_cabeca.status <> 'aprovada' or v_cabeca.fatura_cartao_id is not null then
    raise exception 'Compra que já entrou na fatura não se parcela.';
  end if;

  select * into v_cartao from cartoes_credito where id = v_cabeca.cartao_credito_id;

  -- O vencimento da 1ª parcela: o que o gatilho da avulsa calculou ao criar.
  v_venc1 := coalesce(
    v_cabeca.data_prevista_pagamento,
    public.proxima_fatura_cartao(v_cabeca.cartao_credito_id,
                                 coalesce(v_cabeca.data_compra, (select public.hoje_em_sao_paulo()))));

  v_total := v_cabeca.valor;
  v_base  := trunc(v_total / p_parcelas, 2);
  v_resto := v_total - (v_base * p_parcelas);

  update contas_avulsas
     set valor = v_base + v_resto,
         parcela_numero = 1,
         parcela_total = p_parcelas
   where id = p_cabeca_id;

  for n in 2..p_parcelas loop
    -- O vencimento do mês da parcela, no dia de vencimento do cartão.
    v_mes := (date_trunc('month', v_venc1) + make_interval(months => n - 1))::date;
    v_prevista := make_date(
      extract(year from v_mes)::int, extract(month from v_mes)::int,
      least(v_cartao.dia_vencimento_fatura::int,
            extract(day from (v_mes + interval '1 month - 1 day'))::int));
    v_compra := (coalesce(v_cabeca.data_compra, v_venc1) + make_interval(months => n - 1))::date;

    insert into contas_avulsas (
      tenant_id, codigo, empresa_id, descricao, valor, natureza,
      data_prevista_pagamento, data_pagamento, data_pagamento_primeira,
      aprovada_em, aprovada_por, criado_por,
      fornecedor_id, cliente_id, job_id,
      plano_conta_tipo_id, plano_conta_subtipo_id,
      forma_pagamento, cartao_credito_id,
      data_compra,
      parcela_numero, parcela_total, parcela_de_avulsa_id
    ) values (
      v_cabeca.tenant_id, public.gerar_codigo_avulsa(v_cabeca.tenant_id),
      v_cabeca.empresa_id, v_cabeca.descricao, v_base, v_cabeca.natureza,
      v_prevista, v_prevista, v_prevista,
      v_cabeca.aprovada_em, v_cabeca.aprovada_por, v_cabeca.criado_por,
      v_cabeca.fornecedor_id, v_cabeca.cliente_id, v_cabeca.job_id,
      v_cabeca.plano_conta_tipo_id, v_cabeca.plano_conta_subtipo_id,
      'cartao_credito', v_cabeca.cartao_credito_id,
      v_compra,
      n, p_parcelas, p_cabeca_id
    );

    v_criadas := v_criadas + 1;
  end loop;

  insert into contas_avulsas_regionais (
    tenant_id, conta_avulsa_id, regional_id, percentual
  )
  select v_cabeca.tenant_id, filha.id, r.regional_id, r.percentual
    from contas_avulsas filha
    join contas_avulsas_regionais r on r.conta_avulsa_id = p_cabeca_id
   where filha.parcela_de_avulsa_id = p_cabeca_id;

  return v_criadas;
end;
$function$;

-- ---------------------------------------------------------------------
-- 2. A baixa do avulso: com cartão previsto, só pela fatura
-- ---------------------------------------------------------------------
create or replace function public.baixar_conta_avulsa(
  p_conta_avulsa_id uuid,
  p_pago_em date,
  p_conta_bancaria_id uuid,
  p_tipo_id uuid,
  p_subtipo_id uuid,
  p_forma_pagamento forma_pagamento default null::forma_pagamento,
  p_cartao_credito_id uuid default null::uuid,
  p_valor_baixa numeric default null::numeric,
  p_retencoes jsonb default '[]'::jsonb,
  p_juros numeric default 0,
  p_fatura_competencia date default null::date
)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid            uuid;
  v_avulsa         contas_avulsas%rowtype;
  v_conta          contas_bancarias%rowtype;
  v_subtipo_tipo   uuid;
  v_baixado        numeric;
  v_aberto         numeric;
  v_valor          numeric;
  v_retido         numeric;
  v_juros          numeric := round(coalesce(p_juros, 0), 2);
  v_fatura_id      uuid;
  v_descricao      text;
  v_lancamento_id  uuid;
  v_res            record;
  v_remessa        record;
  v_regime         text;
begin
  if p_pago_em is null then
    raise exception 'Informe a data da baixa.';
  end if;
  if p_forma_pagamento = 'cartao_credito' and p_cartao_credito_id is null then
    raise exception 'Cartão obrigatório quando forma = cartão de crédito.';
  end if;
  if p_forma_pagamento is distinct from 'cartao_credito' and p_cartao_credito_id is not null then
    raise exception 'Cartão só pode ser informado quando forma = cartão de crédito.';
  end if;
  if v_juros < 0 then
    raise exception 'Juros e multa não podem ser negativos.';
  end if;
  if v_juros > 0 and p_forma_pagamento = 'cartao_credito' then
    raise exception 'No cartão não há juros na baixa: o atraso vem na fatura.';
  end if;
  if p_fatura_competencia is not null and p_forma_pagamento is distinct from 'cartao_credito' then
    raise exception 'A fatura só se escolhe na baixa no cartão.';
  end if;

  select * into v_avulsa from public.contas_avulsas where id = p_conta_avulsa_id for update;
  if not found then raise exception 'Conta avulsa não encontrada.'; end if;

  v_uid := public._exige_financeiro_para_baixar(v_avulsa.tenant_id);

  if v_avulsa.status <> 'aprovada' then
    raise exception 'Só avulsa aprovada pode ser baixada (status atual: %).', v_avulsa.status;
  end if;
  if v_avulsa.fatura_cartao_id is not null then
    raise exception 'Item pago no cartão não se baixa sozinho: ele espera na aba Cartão e sai na baixa da fatura inteira.';
  end if;
  if v_avulsa.estorno_de_avulsa_id is not null then
    raise exception 'Estorno de compra não tem baixa própria: ele já entra na fatura quando é lançado.';
  end if;
  -- 20/12/2026: compra no cartão só se paga pela fatura.
  if v_avulsa.forma_pagamento = 'cartao_credito' and p_forma_pagamento is distinct from 'cartao_credito' then
    raise exception 'Compra no cartão só se paga pela fatura: dê a baixa no cartão, que a leva à fatura. Para pagar de outro jeito, troque antes a forma de pagamento no lançamento.';
  end if;
  if v_avulsa.folha_id is not null and p_forma_pagamento = 'cartao_credito' then
    raise exception 'Folha não se paga com cartão de crédito.';
  end if;
  if v_juros > 0 and v_avulsa.natureza = 'entrada' then
    raise exception 'Juros e multa só no pagamento.';
  end if;

  select tipo_id into v_subtipo_tipo from public.plano_contas_subtipos where id = p_subtipo_id;
  if not found then raise exception 'Subtipo não encontrado.'; end if;
  if v_subtipo_tipo <> p_tipo_id then
    raise exception 'Subtipo não pertence ao tipo escolhido.';
  end if;

  v_baixado := public._bruto_baixado('avulsa_baixa', p_conta_avulsa_id);
  v_aberto := v_avulsa.valor - v_baixado;
  if v_aberto <= 0.004 then
    raise exception 'Esta conta já está quitada.';
  end if;
  v_valor := public._valor_da_baixa(p_valor_baixa, v_aberto);
  v_retido := public._retencoes_total_do_avulso(p_conta_avulsa_id, p_retencoes, v_valor);

  if v_avulsa.folha_id is not null and v_retido > 0 then
    if public._nf_anexo_da_folha(v_avulsa.folha_id) is null then
      raise exception 'A retenção vem da NF: esta linha da folha não tem NF anexada.';
    end if;
    select case when c.tipo_contratacao = 'mei' then 'mei' else c.regime_tributario end
      into v_regime
      from public.folhas_pagamento f join public.colaboradores c on c.id = f.colaborador_id
     where f.id = v_avulsa.folha_id;
    if v_regime is null then
      raise exception 'Regime tributário do colaborador não consultado: consulte o CNPJ antes de reter.';
    end if;
    if v_regime = 'mei' then
      raise exception 'MEI não tem retenção na fonte.';
    end if;
    if v_regime = 'simples' and exists (
      select 1 from jsonb_array_elements(p_retencoes) x
       where upper(btrim(x->>'imposto')) not in ('ISS', 'NAO_DESTRINCHADO')
         and coalesce((x->>'valor')::numeric, 0) > 0
    ) then
      raise exception 'Colaborador do Simples: só o ISS é retido na fonte.';
    end if;
  end if;

  if v_valor < v_aberto - 0.004 or v_retido > 0 then
    if v_avulsa.tipo_entrada = 'rendimento' then
      raise exception 'Rendimento só aceita a baixa do valor inteiro, sem retenção.';
    end if;
    if p_forma_pagamento = 'cartao_credito' then
      raise exception 'No cartão, a baixa é sempre do valor inteiro: o item entra inteiro na fatura.';
    end if;
  end if;

  select * into v_remessa from public._item_da_remessa(p_conta_avulsa_id);
  if found then
    if v_valor < v_aberto - 0.004 then
      raise exception 'Pago pela remessa: esta conta só aceita a baixa do que falta.';
    end if;
    if v_remessa.retido <= 0 and v_retido > 0 then
      raise exception 'Pago pela remessa com o valor cheio: esta conta só aceita a baixa do que falta, sem retenção.';
    end if;
    if v_remessa.retido > 0 and abs((v_valor - v_retido) - v_remessa.valor) >= 0.005 then
      raise exception 'A remessa pagou R$ % ao fornecedor (o que faltava menos a retenção do lançamento): o líquido da baixa precisa ser esse valor.',
        translate(to_char(v_remessa.valor, 'FM999,999,990.00'), ',.', '.,');
    end if;
  end if;

  if p_forma_pagamento = 'cartao_credito' then
    if v_baixado > 0 then
      raise exception 'Esta conta já tem baixa parcial: o restante não vai para o cartão.';
    end if;

    if p_fatura_competencia is not null then
      v_fatura_id := public._fatura_da_competencia(p_cartao_credito_id, p_fatura_competencia, p_pago_em);
    end if;

    v_descricao := 'Cartão · ' || substring(v_avulsa.descricao, 1, 180);

    select * into v_res from public.cartao_lancar_item(
      v_avulsa.tenant_id, v_avulsa.empresa_id, p_cartao_credito_id, p_pago_em,
      v_avulsa.valor, v_avulsa.natureza, v_descricao,
      p_tipo_id, p_subtipo_id,
      v_avulsa.fornecedor_id, v_avulsa.cliente_id, v_avulsa.job_id,
      v_avulsa.id, null, null, null, null,
      'avulsa_baixa', 'item', v_uid, v_fatura_id
    );
    v_lancamento_id := v_res.lancamento_id;

    update public.contas_avulsas
       set status = 'baixada', pago_em = p_pago_em, pago_por = v_uid,
           conta_bancaria_baixa_id = v_res.conta_espelho_id,
           forma_pagamento = 'cartao_credito',
           cartao_credito_id = p_cartao_credito_id,
           fatura_cartao_id = v_res.fatura_id
     where id = p_conta_avulsa_id;

    return v_lancamento_id;
  end if;

  v_conta := public._conta_da_baixa(
    p_conta_bancaria_id, v_avulsa.tenant_id, p_pago_em,
    case when v_avulsa.natureza = 'entrada' then 'recebimento' else 'pagamento' end
  );

  v_descricao := 'Avulsa · ' || substring(v_avulsa.descricao, 1, 180);

  insert into public.lancamentos_financeiros (
    tenant_id, empresa_id, conta_bancaria_id, data_movimento, valor,
    natureza, descricao, plano_conta_tipo_id, plano_conta_subtipo_id,
    fornecedor_id, cliente_id, job_id, conta_avulsa_id,
    forma_pagamento, cartao_credito_id,
    origem, criado_por
  ) values (
    v_avulsa.tenant_id, v_avulsa.empresa_id, p_conta_bancaria_id, p_pago_em, v_valor - v_retido,
    v_avulsa.natureza, v_descricao, p_tipo_id, p_subtipo_id,
    v_avulsa.fornecedor_id, v_avulsa.cliente_id, v_avulsa.job_id, v_avulsa.id,
    p_forma_pagamento, null,
    'avulsa_baixa', v_uid
  )
  returning id into v_lancamento_id;

  perform public._retencoes_gravar(v_lancamento_id, v_avulsa.tenant_id, p_retencoes, v_uid);

  if v_juros > 0 then
    perform public._lancar_juros_da_baixa(v_lancamento_id, v_juros, v_uid);
  end if;

  if v_baixado + v_valor >= v_avulsa.valor - 0.004 then
    update public.contas_avulsas
       set status = 'baixada', pago_em = p_pago_em, pago_por = v_uid,
           conta_bancaria_baixa_id = p_conta_bancaria_id
     where id = p_conta_avulsa_id;
  end if;

  return v_lancamento_id;
end;
$function$;
