-- Decisão 286 — a baixa do avulso com a retenção do lançamento.
--
-- Racional
-- --------
-- A decisão 285 pôs a retenção no lançamento avulso; a 286 faz a baixa
-- (pela conciliação, pelo lote e pela remessa) aplicá-la, e aceitou o
-- "ajuste sem NF" (`NAO_DESTRINCHADO`, migration 20261129950002): sem NF,
-- só o total retido e o motivo, fora do fiscal.
--
-- Duas travas da `baixar_conta_avulsa` ainda eram da época sem retenção:
--
-- 1. A conferência das retenções (`_retencoes_total`) só aceita os cinco
--    impostos, e é a mesma da PP e do título a receber. Em vez de abri-la
--    para todos, o avulso ganha a sua (`_retencoes_total_do_avulso`): o
--    ajuste sem NF entra só no avulso, sozinho, sem alíquota, e só quando
--    o lançamento o registrou (com o motivo); o resto continua na
--    `_retencoes_total`. A PP e o título a receber seguem recusando o ajuste.
--
-- 2. Avulso numa remessa CNAB só aceitava a baixa do valor cheio, sem
--    retenção ("pago pela remessa com o valor cheio"). Agora a remessa paga
--    o avulso com retenção pelo líquido (o que falta menos a retenção do
--    lançamento), como já paga a PP (migration 20261004100001). A regra da
--    baixa passa a ser a da PP: a remessa que pagou o valor cheio continua
--    sem retenção; a que descontou a retenção exige que o líquido da baixa
--    seja o que ela pagou.
--
-- O corpo da `baixar_conta_avulsa` é o vivo no banco (o de 20261021600002),
-- com essas duas trocas. Assinatura, dono e GRANTs ficam como estão.

-- ---------------------------------------------------------------------------
-- 1. A conferência das retenções do avulso
-- ---------------------------------------------------------------------------
create or replace function public._retencoes_total_do_avulso(
  p_conta_avulsa_id uuid,
  p_retencoes jsonb,
  p_valor_baixa numeric
)
returns numeric
language plpgsql
stable
set search_path to 'public'
as $function$
declare
  v_ajuste jsonb;
  v_valor  numeric;
begin
  if p_retencoes is null or p_retencoes = 'null'::jsonb or p_retencoes = '[]'::jsonb then
    return 0;
  end if;
  if jsonb_typeof(p_retencoes) <> 'array' then
    raise exception 'Impostos retidos em formato inválido.';
  end if;

  select value into v_ajuste
    from jsonb_array_elements(p_retencoes)
   where upper(btrim(value->>'imposto')) = 'NAO_DESTRINCHADO'
   limit 1;

  -- Sem o ajuste: a conferência de sempre (os cinco impostos).
  if v_ajuste is null then
    return public._retencoes_total(p_retencoes, p_valor_baixa);
  end if;

  if jsonb_array_length(p_retencoes) > 1 then
    raise exception 'O ajuste sem NF vai sozinho: não se soma a impostos destrinchados.';
  end if;
  if nullif(v_ajuste->>'aliquota', '') is not null then
    raise exception 'O ajuste sem NF não tem alíquota: só o valor retido.';
  end if;
  if not exists (
    select 1 from public.contas_avulsas_retencoes
     where conta_avulsa_id = p_conta_avulsa_id
       and imposto = 'NAO_DESTRINCHADO'
  ) then
    raise exception 'O ajuste sem NF só entra na baixa quando foi registrado no lançamento, com o motivo.';
  end if;

  v_valor := round((v_ajuste->>'valor')::numeric, 2);
  if v_valor is null or v_valor <= 0 then
    raise exception 'Informe o valor do ajuste sem NF.';
  end if;
  if v_valor >= p_valor_baixa then
    raise exception 'Os impostos retidos não podem ser maiores que o valor a dar baixa.';
  end if;
  return v_valor;
end;
$function$;

-- Só a `baixar_conta_avulsa` (security definer, dona postgres) a chama.
revoke all on function public._retencoes_total_do_avulso(uuid, jsonb, numeric) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. A baixa do avulso
-- ---------------------------------------------------------------------------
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
  -- Decisão 286: a conferência do avulso (aceita o ajuste sem NF do lançamento).
  v_retido := public._retencoes_total_do_avulso(p_conta_avulsa_id, p_retencoes, v_valor);

  if v_valor < v_aberto - 0.004 or v_retido > 0 then
    if v_avulsa.tipo_entrada = 'rendimento' then
      raise exception 'Rendimento só aceita a baixa do valor inteiro, sem retenção.';
    end if;
    if v_avulsa.folha_id is not null then
      raise exception 'Folha só aceita a baixa do valor inteiro, sem retenção.';
    end if;
    if p_forma_pagamento = 'cartao_credito' then
      raise exception 'No cartão, a baixa é sempre do valor inteiro: o item entra inteiro na fatura.';
    end if;
  end if;

  -- Decisão 286: a remessa, pela regra da PP (20261004100001). A que pagou o
  -- valor cheio não aceita retenção; a que descontou a retenção do
  -- lançamento exige que o líquido da baixa seja o que ela pagou.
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
